import { expect } from "bun:test"
import { Deferred, Effect, Exit, Fiber, Stream } from "effect"
import { LLMError,TransportReason } from "../src"
import { RequestAdmission } from "../src/route/admission"
import { it } from "./lib/effect"

const identity = (token = "test-credential", url = "https://provider.test/v1/messages"): RequestAdmission.Identity => ({
  provider: "test-provider", url, headers: { authorization: `Bearer ${token}` },
})

const waitFor = (admission: RequestAdmission.Interface, predicate: (counts: Effect.Success<RequestAdmission.Interface["counts"]>) => boolean) =>
  Effect.gen(function* () {
    while (!predicate(yield* admission.counts)) yield* Effect.yieldNow
  })

it.live("one hundred streams never exceed eight active requests and release every queued slot", () => Effect.gen(function* () {
  const admission = RequestAdmission.make()
  const release = yield* Deferred.make<void>()
  const observed = { active: 0, peak: 0, total: 0 }
  const all = yield* Effect.forEach(Array.from({ length: 100 }), () =>
    RequestAdmission.gate(Stream.fromEffect(Effect.gen(function* () {
      observed.active++
      observed.total++
      observed.peak = Math.max(observed.peak, observed.active)
      yield* Deferred.await(release).pipe(Effect.ensuring(Effect.sync(() => { observed.active-- })))
    })), admission, identity()).pipe(Stream.runDrain), { concurrency: "unbounded" }).pipe(Effect.forkChild)
  yield* waitFor(admission, (counts) => counts.queued === 92)
  expect(yield* admission.counts).toEqual({ active: 8, queued: 92, buckets: 1 })
  expect(observed.total).toBe(8)
  yield* Deferred.succeed(release, undefined)
  yield* Fiber.join(all)
  expect(observed).toEqual({ active: 0, peak: 8, total: 100 })
  expect(yield* admission.counts).toEqual({ active: 0, queued: 0, buckets: 0 })
}))

it.live("queued requests are FIFO and cancellation removes only its own waiter", () => Effect.gen(function* () {
  const admission = RequestAdmission.make({ active: 1, queued: 3, totalQueued: 3 })
  const release = yield* Deferred.make<void>()
  const order: number[] = []
  const run = (index: number) => RequestAdmission.gate(Stream.fromEffect(Effect.sync(() => order.push(index)).pipe(
    Effect.andThen(index === 1 ? Deferred.await(release) : Effect.void),
  )), admission, identity()).pipe(Stream.provideService(RequestAdmission.Caller, "one-caller"), Stream.runDrain, Effect.forkChild)
  const first = yield* run(1)
  yield* waitFor(admission, (counts) => counts.active === 1)
  const second = yield* run(2)
  yield* waitFor(admission, (counts) => counts.queued === 1)
  const third = yield* run(3)
  yield* waitFor(admission, (counts) => counts.queued === 2)
  const fourth = yield* run(4)
  yield* waitFor(admission, (counts) => counts.queued === 3)
  yield* Fiber.interrupt(second)
  expect(yield* admission.counts).toEqual({ active: 1, queued: 2, buckets: 1 })
  yield* Deferred.succeed(release, undefined)
  yield* Fiber.join(first)
  yield* Fiber.join(third)
  yield* Fiber.join(fourth)
  expect(order).toEqual([1, 3, 4])
  expect(yield* admission.counts).toEqual({ active: 0, queued: 0, buckets: 0 })
}))

it.live("a noisy caller cannot reserve the whole queue or keep quieter callers behind its backlog", () => Effect.gen(function* () {
  const admission = RequestAdmission.make({ active: 1, queued: 6, totalQueued: 6, queuedPerCaller: 3 })
  const release = yield* Deferred.make<void>()
  const order: number[] = []
  const stream = (index: number, caller: string) => RequestAdmission.gate(Stream.fromEffect(
    Effect.sync(() => order.push(index)).pipe(Effect.andThen(index === 0 ? Deferred.await(release) : Effect.void)),
  ), admission, identity()).pipe(Stream.provideService(RequestAdmission.Caller, caller), Stream.runDrain)
  const first = yield* stream(0, "noisy").pipe(Effect.forkChild)
  yield* waitFor(admission, (counts) => counts.active === 1)
  const noisy = yield* Effect.forEach([1, 2, 3], (index) => Effect.gen(function* () {
    const pending = yield* stream(index, "noisy").pipe(Effect.forkChild)
    yield* waitFor(admission, (counts) => counts.queued === index)
    return pending
  }))
  expect(yield* stream(99, "noisy").pipe(Effect.flip)).toMatchObject({ reason: { kind: "admission" } })
  const quiet = yield* stream(4, "quiet").pipe(Effect.forkChild)
  yield* waitFor(admission, (counts) => counts.queued === 4)
  expect(yield* admission.counts).toEqual({ active: 1, queued: 4, buckets: 1 })
  yield* Deferred.succeed(release, undefined)
  yield* Fiber.join(first)
  yield* Effect.forEach(noisy, Fiber.join)
  yield* Fiber.join(quiet)
  expect(order).toEqual([0, 1, 4, 2, 3])
  expect(yield* admission.counts).toEqual({ active: 0, queued: 0, buckets: 0 })
}))

it.live("queue overflow is explicit and a cancelled active stream hands its slot to the next request", () => Effect.gen(function* () {
  const admission = RequestAdmission.make({ active: 1, queued: 1, totalQueued: 1 })
  const pending = yield* RequestAdmission.gate(Stream.never, admission, identity()).pipe(Stream.runDrain, Effect.forkChild)
  yield* waitFor(admission, (counts) => counts.active === 1)
  const next = yield* RequestAdmission.gate(Stream.make("next"), admission, identity()).pipe(Stream.runCollect, Effect.forkChild)
  yield* waitFor(admission, (counts) => counts.queued === 1)
  const error = yield* RequestAdmission.gate(Stream.make("overflow"), admission, identity()).pipe(Stream.runCollect, Effect.flip)
  expect(error).toMatchObject({ reason: { kind: "admission" } })
  expect(String(error)).not.toContain("test-credential")
  yield* Fiber.interrupt(pending)
  expect(yield* Fiber.join(next)).toEqual(["next"])
  expect(yield* admission.counts).toEqual({ active: 0, queued: 0, buckets: 0 })
}))

it.live("credentials are isolated while session headers and HTTP versus WebSocket do not split an account", () => Effect.gen(function* () {
  const admission = RequestAdmission.make({ active: 1, queued: 4, totalQueued: 4 })
  const pending = yield* RequestAdmission.gate(Stream.never, admission, identity()).pipe(Stream.runDrain, Effect.forkChild)
  yield* waitFor(admission, (counts) => counts.active === 1)
  expect(yield* RequestAdmission.gate(Stream.make("other account"), admission, identity("other")).pipe(Stream.runCollect)).toEqual(["other account"])
  const same = identity("test-credential", "wss://provider.test/v1/responses")
  const waiting = yield* RequestAdmission.gate(Stream.make("same account"), admission, {
    ...same, headers: { ...same.headers, "x-session-affinity": "a-different-session" },
  }).pipe(Stream.runCollect, Effect.forkChild)
  yield* waitFor(admission, (counts) => counts.queued === 1)
  yield* Fiber.interrupt(pending)
  expect(yield* Fiber.join(waiting)).toEqual(["same account"])
}))

it.live("changing an AWS signature cannot bypass the credential limit", () => Effect.gen(function* () {
  const admission = RequestAdmission.make({ active: 1, queued: 2, totalQueued: 2 })
  const signed = (signature: string) => ({ ...identity(), headers: {
    authorization: `AWS4-HMAC-SHA256 Credential=key/20261128/region/bedrock/aws4_request, SignedHeaders=host, Signature=${signature}`,
  } })
  const pending = yield* RequestAdmission.gate(Stream.never, admission, signed("first")).pipe(Stream.runDrain, Effect.forkChild)
  yield* waitFor(admission, (counts) => counts.active === 1)
  const next = yield* RequestAdmission.gate(Stream.make("next"), admission, signed("second")).pipe(Stream.runCollect, Effect.forkChild)
  yield* waitFor(admission, (counts) => counts.queued === 1)
  yield* Fiber.interrupt(pending)
  expect(yield* Fiber.join(next)).toEqual(["next"])
}))

it.live('host fence is checked after capacity admission and refuses downstream dispatch',()=>Effect.gen(function*(){
 const admission=RequestAdmission.make({active:1,queued:2,totalQueued:2}),release=yield* Deferred.make<void>()
 let allowed=true,dispatches=0
 const first=yield* RequestAdmission.gate(Stream.fromEffect(Deferred.await(release)),admission,identity()).pipe(Stream.runDrain,Effect.forkChild)
 yield* waitFor(admission,c=>c.active===1)
 const guard=Effect.suspend(()=>allowed?Effect.void:Effect.fail(new LLMError({module:'fixture',method:'transport',reason:new TransportReason({message:'revoked',kind:'admission'})})))
 const second=yield* RequestAdmission.gate(Stream.fromEffect(Effect.sync(()=>{dispatches++})),admission,identity()).pipe(Stream.provideService(RequestAdmission.BeforeTransport,guard),Stream.runDrain,Effect.exit,Effect.forkChild)
 yield* waitFor(admission,c=>c.queued===1);allowed=false;yield* Deferred.succeed(release,undefined)
 yield* Fiber.join(first);expect(Exit.isFailure(yield* Fiber.join(second))).toBe(true);expect(dispatches).toBe(0)
 expect(yield* admission.counts).toEqual({active:0,queued:0,buckets:0})
 yield* RequestAdmission.gate(Stream.fromEffect(Effect.sync(()=>{dispatches++})),admission,identity()).pipe(Stream.runDrain)
 expect(dispatches).toBe(1)
}))
