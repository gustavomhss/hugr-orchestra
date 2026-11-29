/// <reference path="./undici-direct.d.ts" />
export * as HttpGuardedClient from "./http-guarded-client"

import dns from "node:dns/promises"
import net from "node:net"
import { Context, Effect, Layer } from "effect"
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/unstable/http"
import { HttpClientError, TransportError } from "effect/unstable/http/HttpClientError"
import { makeGlobalNode } from "./app-node"
import { reach, type Reach } from "../tool/http-reach"

export type HopPolicy = Reach | "direct"

export interface Resolution {
  readonly address: string
  readonly family: 4 | 6
}

export type LookupAll = (hostname: string) => Promise<ReadonlyArray<Resolution>>

const defaultLookup: LookupAll = async (hostname) =>
  (await dns.lookup(hostname, { all: true, verbatim: true })).map((entry) => ({
    address: entry.address,
    family: entry.family === 6 ? 6 : 4,
  }))

/**
 * Picks the one address the socket will actually dial, from the addresses returned at connect time (never from a
 * separate preflight). `direct` (the initial fetch) keeps the caller's permission semantics; redirect hops refuse
 * link-local always and non-public from a public origin. Mixed answers with a forbidden address are refused.
 */
export function selectApprovedAddress(
  hostname: string,
  fromReach: HopPolicy,
  addresses: ReadonlyArray<Resolution>,
): { readonly ok: true; readonly address: string } | { readonly ok: false; readonly reason: string } {
  const clean = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "")
  const literal = net.isIP(clean)
  const candidates = literal !== 0 ? [{ address: clean, family: literal }] : addresses
  if (candidates.length === 0) return { ok: false, reason: "the host does not resolve" }
  if (candidates.some((entry) => net.isIP(entry.address) !== entry.family))
    return { ok: false, reason: "the host returned an invalid IP address" }
  if (fromReach === "direct") return { ok: true, address: candidates[0]!.address }
  const reaches = candidates.map((entry) => reach(entry.address))
  if (reaches.includes("link-local")) {
    return { ok: false, reason: "the target is a link-local address" }
  }
  const worst = (["loopback", "private"] as const).find((value) => reaches.includes(value)) ?? "public"
  if (fromReach === "public" && worst !== "public") {
    return { ok: false, reason: `a public host may not redirect to a ${worst} address` }
  }
  const approved = candidates.filter((entry) => {
    const entryReach = reach(entry.address)
    return !(fromReach === "public" && entryReach !== "public")
  })
  if (approved.length === 0) return { ok: false, reason: "no address is allowed for this origin" }
  return { ok: true, address: approved[0]!.address }
}

export interface GuardedSessionDeps {
  readonly lookup?: LookupAll | undefined
  readonly responseBudget?: GuardedResponseBudget | undefined
  /**
   * Test seam: replaces the pinned client wholesale. Production callers never pass this; a caller-supplied client
   * carries no dial-time guarantee, by construction.
   */
  readonly client?: HttpClient.HttpClient | undefined
}

export interface GuardedResponseBudget {
  readonly maximumBytes: number
  readonly tooLarge?: (() => Error) | undefined
  /** Shared admission budget, debited before retaining each successful-response chunk. */
  readonly charge?: ((bytes: number) => Error | undefined) | undefined
}

function encodeBody(request: HttpClientRequest.HttpClientRequest): Uint8Array | string | undefined {
  // WebFetch and skill downloads are GETs with no body; other body kinds are encoded as text if they carry any.
  const body = request.body as { readonly _tag: string; readonly body?: unknown }
  if (body._tag === "Empty") return undefined
  if (body.body instanceof Uint8Array) return body.body
  if (typeof body.body === "string") return body.body
  return undefined
}

/** Guarded downloads retain at most this many bytes, including chunked responses. */
export const GUARDED_RESPONSE_MAX_BYTES = 5 * 1024 * 1024

/**
 * Each request owns a direct Undici connector. It dials only the approved IP while retaining the
 * URL hostname for HTTP and TLS. No global dispatcher or process environment is changed, including
 * under Bun 1.3 where node:http implicitly consults the process-wide proxy configuration.
 */
export function makePinnedClient(
  currentFromReach: () => HopPolicy,
  lookup: LookupAll = defaultLookup,
  budget: number | GuardedResponseBudget = GUARDED_RESPONSE_MAX_BYTES,
  closeBag?: Set<AbortController>,
) {
  const limits = typeof budget === "number" ? { maximumBytes: budget } : budget
  const maxBytes = Math.min(limits.maximumBytes, GUARDED_RESPONSE_MAX_BYTES)
  const tooLarge = limits.tooLarge ?? (() => new Error("the response body exceeds the limit"))
  return HttpClient.make((request, url) => Effect.callback<HttpClientResponse.HttpClientResponse, HttpClientError>((resume) => {
    const controller = new AbortController()
    closeBag?.add(controller)
    const fail = (cause: unknown) => resume(Effect.fail(new HttpClientError({
      reason: new TransportError({ request, cause }),
    })))
    const abort = () => fail(new Error("the guarded request was cancelled"))
    controller.signal.addEventListener("abort", abort, { once: true })
    const policy = currentFromReach()
    void (async () => {
      const hostname = url.hostname.replace(/^\[|\]$/g, "")
      const addresses = net.isIP(hostname) ? [] : await lookup(hostname)
      controller.signal.throwIfAborted()
      const selected = selectApprovedAddress(hostname, policy, addresses)
      if (!selected.ok) throw new Error(selected.reason)
      // Lazy: importing the HTTP implementation is unnecessary for ordinary application startup.
      // The alias avoids Bun's bare-module stub. Load only the pinned transport: Undici's root also
      // initializes browser APIs that require worker_threads.markAsUncloneable, absent in Bun 1.3.
      // The request entry is bound directly; no global dispatcher or shared prototype is patched.
      const [dispatcher, connector, transport] = await Promise.all([
        import("undici-runtime/lib/dispatcher/agent.js"),
        import("undici-runtime/lib/core/connect.js"),
        import("undici-runtime/lib/api/api-request.js"),
      ])
      controller.signal.throwIfAborted()
      const connect = connector.default({ rejectUnauthorized: true, maxCachedSessions: 0, timeout: 30_000 })
      const agent = new dispatcher.default({ connections: 1, connect: (options, callback) => connect({
        ...options, hostname: selected.address, servername: hostname,
      }, callback) })
      try {
        const response = await transport.default.call(agent, {
          origin: url.origin,
          path: url.pathname + url.search,
          method: request.method,
          headers: request.headers,
          body: encodeBody(request),
          signal: controller.signal,
          headersTimeout: 30_000,
          bodyTimeout: 30_000,
        })
        const length = response.headers["content-length"]
        if (typeof length === "string" && Number(length) > maxBytes) {
          response.body.destroy()
          throw tooLarge()
        }
        const chunks: Uint8Array[] = []
        let received = 0
        for await (const chunk of response.body) {
          const bytes = typeof chunk === "string" ? Buffer.from(chunk) : chunk
          if (received + bytes.byteLength > maxBytes) {
            response.body.destroy()
            throw tooLarge()
          }
          // Discovery's file/pull limits must apply here, before this transport buffers the response.
          const refused = response.statusCode >= 200 && response.statusCode < 300
            ? limits.charge?.(bytes.byteLength) : undefined
          if (refused) { response.body.destroy(); throw refused }
          chunks.push(bytes)
          received += bytes.byteLength
        }
        controller.signal.throwIfAborted()
        const headers = Object.fromEntries(Object.entries(response.headers).flatMap(([name, value]) =>
          value === undefined ? [] : [[name, Array.isArray(value) ? value.join(", ") : value]]))
        resume(Effect.succeed(HttpClientResponse.fromWeb(request, new Response(
          request.method === "HEAD" || [204, 205, 304].includes(response.statusCode) ? null : Buffer.concat(chunks),
          { status: response.statusCode, headers },
        ))))
      } finally {
        await agent.destroy()
      }
    })().catch(fail).finally(() => {
      controller.signal.removeEventListener("abort", abort)
      closeBag?.delete(controller)
    })
    return Effect.sync(() => controller.abort())
  }))
}

export interface GuardedSession {
  readonly setPolicy: (fromReach: HopPolicy) => void
  readonly client: HttpClient.HttpClient
  readonly close: Effect.Effect<void>
  /** Present only when the native transport already applied the supplied responseBudget. */
  readonly bodyAdmission?: "transport" | undefined
}

/**
 * One guarded session per redirect-following execution. The hop policy is installed immediately before each execute;
 * hops are sequential and the socket is dialed before the next policy is installed. Callers must run this inside a
 * scope and keep the scope open until the response body is consumed.
 */
export function makeSessionValue(deps: GuardedSessionDeps = {}): GuardedSession {
  let fromReach: HopPolicy = "direct"
  const openRequests = new Set<AbortController>()
  return {
    setPolicy: (next: HopPolicy) => {
      fromReach = next
    },
    client: deps.client ?? makePinnedClient(() => fromReach, deps.lookup ?? defaultLookup,
      deps.responseBudget ?? GUARDED_RESPONSE_MAX_BYTES, openRequests),
    bodyAdmission: deps.client ? undefined : "transport",
    // Destroy every still-open request. The session is scoped to one execution; this aborts in-flight sockets so a
    // cancelled or timed-out fetch does not keep a response streaming into a closed page.
    close: deps.client
      ? Effect.void
      : Effect.sync(() => {
          for (const request of openRequests) request.abort()
          openRequests.clear()
        }),
  }
}

export const makeGuardedSession = (deps: GuardedSessionDeps = {}) => Effect.sync(() => makeSessionValue(deps))

/**
 * The guarded-transport seam: production resolves a pinned session per execution; tests replace this node with a
 * fake client session (see `tool-webfetch.test.ts`), which never performs I/O beyond the test double.
 */
export class GuardedFetch extends Context.Service<GuardedFetch, {
  readonly makeSession: (deps?: GuardedSessionDeps) => GuardedSession
}>()("@orchestra/v2/GuardedFetch") {}

export const layer = Layer.succeed(
  GuardedFetch,
  GuardedFetch.of({ makeSession: (deps) => makeSessionValue(deps) }),
)

export const node = makeGlobalNode({ service: GuardedFetch, layer, deps: [] })
