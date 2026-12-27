export * as RequestAdmission from "./admission"

import { Context, Deferred, Effect, Layer, Schema, type Scope, Stream } from "effect"
import type { Headers } from "effect/unstable/http"
import { LLMError, TransportReason } from "../schema"
import { RequestMetrics } from "./metrics"

export interface Identity {
  readonly provider: string
  readonly url: string
  readonly headers: Headers.Headers | Readonly<Record<string, string>>
}

export interface Limits {
  readonly active: number
  readonly queued: number
  readonly totalQueued: number
  readonly queuedPerCaller?: number
}

export const DEFAULT_LIMITS: Limits = { active: 8, queued: 128, totalQueued: 1024, queuedPerCaller: 16 }

export interface Interface {
  /** Reserves a provider/credential slot until the current scope ends, including response consumption. */
  readonly acquire: (identity: Identity) => Effect.Effect<void, LLMError, Scope.Scope>
  /** Aggregate counts only; identities and credentials never enter diagnostics. */
  readonly counts: Effect.Effect<{ readonly active: number; readonly queued: number; readonly buckets: number }>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/LLM/RequestAdmission") {}

/** Host-owned fairness identity, independent of the credential quota and never sent to the provider. */
export const Caller = Context.Reference<string | undefined>("@orchestra/LLM/RequestAdmission/Caller", { defaultValue: () => undefined })

/** Host-only check after waiting for capacity, immediately before downstream dispatch. */
export const BeforeTransport=Context.Reference<Effect.Effect<void,LLMError>|undefined>("@orchestra/LLM/RequestAdmission/BeforeTransport",{defaultValue:()=>undefined})

type CallerID = string | symbol
type Waiter = { readonly ready: Deferred.Deferred<void>; status: "queued" | "admitted" | "cancelled" }
type Bucket = { active: number; queued: number; readonly callers: CallerID[]; readonly queues: Map<CallerID, Waiter[]> }

const encode = Schema.encodeSync(Schema.UnknownFromJsonString)
const credentialName = /authorization|api[-_]?key|access[-_]?token|security[-_]?token|credential|cookie/i

/** Per-request signatures do not split one AWS credential into unbounded independent buckets. */
const credentialValue = (name: string, value: string) =>
  name === "authorization" && value.startsWith("AWS4-HMAC-SHA256 ")
    ? value.match(/\bCredential=([^/,\s]+)/)?.[1] ?? value
    : value

const identityKey = (identity: Identity) => Effect.promise(async () => {
  const url = new URL(identity.url)
  if (url.protocol === "ws:") url.protocol = "http:"
  if (url.protocol === "wss:") url.protocol = "https:"
  const headers = Object.entries(identity.headers)
    .map(([name, value]) => [name.toLowerCase(), value] as const)
    .filter(([name]) => credentialName.test(name))
    .map(([name, value]) => [name, credentialValue(name, value)])
    .toSorted(([left], [right]) => (left ?? "").localeCompare(right ?? ""))
  const query = [...url.searchParams.entries()]
    .filter(([name]) => credentialName.test(name) || name === "key")
    .toSorted(([left], [right]) => left.localeCompare(right))
  const bytes = new TextEncoder().encode(encode([identity.provider, url.origin, headers, query]))
  const digest = await crypto.subtle.digest("SHA-256", bytes)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
})

export function make(limits: Limits = DEFAULT_LIMITS): Interface {
  const queuedPerCaller = limits.queuedPerCaller ?? limits.queued
  if (!Number.isSafeInteger(limits.active) || limits.active < 1 ||
    !Number.isSafeInteger(limits.queued) || limits.queued < 0 ||
    !Number.isSafeInteger(limits.totalQueued) || limits.totalQueued < 0 ||
    !Number.isSafeInteger(queuedPerCaller) || queuedPerCaller < 0)
    throw new RangeError("Provider admission limits must be finite non-negative integers with at least one active slot")
  const buckets = new Map<string, Bucket>()
  const total = { queued: 0 }
  const full = () => new LLMError({
    module: "RequestAdmission",
    method: "acquire",
    reason: new TransportReason({ message: "Provider request queue is full; retry after existing work settles", kind: "admission" }),
  })

  const advance = (key: string, bucket: Bucket) => {
    const caller = bucket.callers.shift()
    const queue = caller === undefined ? undefined : bucket.queues.get(caller)
    const next = queue?.shift()
    if (next) {
      bucket.queued--
      total.queued--
      next.status = "admitted"
      bucket.active++
    }
    if (caller !== undefined) {
      if (queue?.length) bucket.callers.push(caller)
      if (!queue?.length) bucket.queues.delete(caller)
    }
    if (bucket.active === 0 && bucket.queued === 0) buckets.delete(key)
    // Completing the Deferred can synchronously run and release the admitted waiter. Publish its caller's next
    // position first, so that reentrant release sees the entire remaining queue instead of stranding its backlog.
    if (next) Deferred.doneUnsafe(next.ready, Effect.void)
  }

  const reserve = (key: string, caller: CallerID) => Effect.uninterruptibleMask((restore) => Effect.suspend(() => {
    const bucket: Bucket = buckets.get(key) ?? { active: 0, queued: 0, callers: [], queues: new Map() }
    if (bucket.active >= limits.active && (bucket.queued >= limits.queued || total.queued >= limits.totalQueued ||
        (bucket.queues.get(caller)?.length ?? 0) >= queuedPerCaller))
      return Effect.fail(full())
    buckets.set(key, bucket)
    const waiter: Waiter = { ready: Deferred.makeUnsafe<void>(), status: bucket.active < limits.active ? "admitted" : "queued" }
    if (waiter.status === "admitted") bucket.active++
    if (waiter.status === "queued") {
      const queue = bucket.queues.get(caller) ?? []
      if (queue.length === 0) bucket.callers.push(caller)
      queue.push(waiter)
      bucket.queues.set(caller, queue)
      bucket.queued++
      total.queued++
    }
    const release = () => {
      if (waiter.status === "cancelled") return
      const previous = waiter.status
      waiter.status = "cancelled"
      if (previous === "admitted") {
        bucket.active--
        advance(key, bucket)
        return
      }
      const queue = bucket.queues.get(caller)
      const index = queue?.indexOf(waiter) ?? -1
      if (queue && index >= 0) {
        queue.splice(index, 1)
        bucket.queued--
        total.queued--
        if (queue.length === 0) {
          bucket.queues.delete(caller)
          const position = bucket.callers.indexOf(caller)
          if (position >= 0) bucket.callers.splice(position, 1)
        }
      }
      if (bucket.active === 0 && bucket.queued === 0) buckets.delete(key)
    }
    // Register cleanup before waiting. acquireRelease would mask its entire acquisition and therefore make a
    // queued wait uncancellable, even through this mask's restore (which restores its caller's status).
    return Effect.addFinalizer(() => Effect.sync(release)).pipe(Effect.andThen(
      waiter.status === "admitted" ? Effect.void
        : RequestMetrics.wait("capacity", restore(Deferred.await(waiter.ready)).pipe(
            Effect.onInterrupt(() => Effect.sync(release)),
          )),
    ))
  }))

  return {
    acquire: (identity) => Effect.gen(function* () {
      const caller = (yield* Caller) ?? Symbol()
      yield* reserve(yield* identityKey(identity), caller)
    }),
    counts: Effect.sync(() => ({
      active: [...buckets.values()].reduce((sum, bucket) => sum + bucket.active, 0),
      queued: total.queued,
      buckets: buckets.size,
    })),
  }
}

export const layer = Layer.sync(Service, () => make())

export function gate<A, E>(stream: Stream.Stream<A, E>, admission: Interface | undefined, identity: Identity | undefined) {
  if (!admission || !identity) return stream
  return Stream.unwrap(admission.acquire(identity).pipe(Effect.andThen(Effect.gen(function*(){const guard=yield* BeforeTransport;if(guard)yield* guard})),Effect.as(stream)))
}
