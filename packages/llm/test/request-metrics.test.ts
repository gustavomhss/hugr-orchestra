import { expect } from "bun:test"
import { Effect, Fiber, Layer, Metric, Stream } from "effect"
import { TestClock } from "effect/testing"
import { HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/unstable/http"
import { RequestAdmission, RequestExecutor } from "../src/route"
import { it } from "./lib/effect"

const identity: RequestAdmission.Identity = {
  provider: "private-provider",
  url: "https://private-provider.test/v1/messages?api_key=secret-query",
  headers: { authorization: "Bearer secret-header" },
}
const request = HttpClientRequest.post(identity.url).pipe(HttpClientRequest.setHeaders(identity.headers))

const isolated = <A, E, R>(effect: Effect.Effect<A, E, R>) => effect.pipe(
  Effect.provideService(Metric.MetricRegistry, new Map()),
  Effect.provideService(Metric.CurrentMetricAttributes, { session: "private-session", credential: "private-credential" }),
)

const metrics = Metric.snapshot.pipe(Effect.map((entries) => ({
  waits: entries.flatMap((entry) => entry.id === "orchestra.llm.request.wait.duration" && entry.type === "Histogram"
    ? [{ attributes: entry.attributes, count: entry.state.count, sum: entry.state.sum }] : []),
  errors: entries.flatMap((entry) => entry.id === "orchestra.llm.provider.errors" && entry.type === "Counter"
    ? [{ attributes: entry.attributes, count: entry.state.count, incremental: entry.state.incremental }] : []),
})))

const waitFor = (condition: Effect.Effect<boolean>) => Effect.gen(function* () {
  while (!(yield* condition)) yield* Effect.yieldNow
})

const responsesLayer = (state: { attempts: number }, responses: readonly Response[]) => RequestExecutor.layer.pipe(
  Layer.provide(Layer.succeed(HttpClient.HttpClient, HttpClient.make((input) => Effect.sync(() => {
    const response = responses[state.attempts++]
    if (!response) throw new Error("Unexpected provider attempt")
    return HttpClientResponse.fromWeb(input, response)
  })))),
)

it.effect("capacity metrics end at admission or cancellation and do not label identities or count queue rejection as a provider error", () =>
  Effect.gen(function* () {
    const admission = RequestAdmission.make({ active: 1, queued: 2, totalQueued: 2 })
    const active = yield* RequestAdmission.gate(Stream.never, admission, identity).pipe(Stream.runDrain, Effect.forkChild)
    yield* waitFor(admission.counts.pipe(Effect.map((counts) => counts.active === 1)))
    const admitted = yield* RequestAdmission.gate(Stream.fail("downstream failed"), admission, identity).pipe(
      Stream.runDrain, Effect.flip, Effect.forkChild,
    )
    yield* waitFor(admission.counts.pipe(Effect.map((counts) => counts.queued === 1)))
    yield* TestClock.adjust(75)
    const cancelled = yield* RequestAdmission.gate(Stream.never, admission, identity).pipe(Stream.runDrain, Effect.forkChild)
    yield* waitFor(admission.counts.pipe(Effect.map((counts) => counts.queued === 2)))
    const rejected = yield* RequestAdmission.gate(Stream.empty, admission, identity).pipe(Stream.runDrain, Effect.flip)
    expect(rejected.reason).toMatchObject({ kind: "admission" })
    expect(yield* metrics).toEqual({ waits: [], errors: [] })
    yield* TestClock.adjust(25)
    yield* Fiber.interrupt(cancelled)
    expect(yield* admission.counts).toEqual({ active: 1, queued: 1, buckets: 1 })
    yield* Fiber.interrupt(active)
    expect(yield* Fiber.join(admitted)).toBe("downstream failed")
    expect(yield* admission.counts).toEqual({ active: 0, queued: 0, buckets: 0 })
    expect(yield* metrics).toEqual({
      waits: [
        { attributes: { kind: "capacity", outcome: "cancelled", time_unit: "milliseconds" }, count: 1, sum: 25 },
        { attributes: { kind: "capacity", outcome: "completed", time_unit: "milliseconds" }, count: 1, sum: 100 },
      ],
      errors: [],
    })
  }).pipe(isolated),
)

it.effect("rate-limit metrics report actual completed waits and each HTTP failure without double counting retries", () => {
  const state = { attempts: 0 }
  return Effect.gen(function* () {
    const executor = yield* RequestExecutor.Service
    const pending = yield* executor.execute(request).pipe(Effect.forkChild)
    yield* TestClock.adjust(1_999)
    expect(state.attempts).toBe(1)
    expect(yield* metrics).toEqual({ waits: [], errors: [{ attributes: { source: "http_status" }, count: 1, incremental: true }] })
    yield* TestClock.adjust(1)
    expect(state.attempts).toBe(2)
    yield* TestClock.adjust(3_000)
    expect((yield* Fiber.join(pending)).status).toBe(200)
    expect(state.attempts).toBe(3)
    expect(yield* metrics).toEqual({
      waits: [{ attributes: { kind: "rate_limit", outcome: "completed", time_unit: "milliseconds" }, count: 2, sum: 5_000 }],
      errors: [{ attributes: { source: "http_status" }, count: 2, incremental: true }],
    })
  }).pipe(
    Effect.provide(responsesLayer(state, [
      new Response("rate limited", { status: 429, headers: { "retry-after": "2" } }),
      new Response("rate limited again", { status: 429, headers: { "retry-after": "3" } }),
      new Response("ok"),
    ])),
    isolated,
  )
})

it.effect("cancelling a provider wait records only elapsed time and never sends the scheduled retry", () => {
  const state = { attempts: 0 }
  return Effect.gen(function* () {
    const executor = yield* RequestExecutor.Service
    const pending = yield* executor.execute(request).pipe(Effect.forkChild)
    yield* TestClock.adjust(125)
    expect(state.attempts).toBe(1)
    yield* Fiber.interrupt(pending)
    yield* TestClock.adjust(60_000)
    expect(state.attempts).toBe(1)
    expect(yield* metrics).toEqual({
      waits: [{ attributes: { kind: "rate_limit", outcome: "cancelled", time_unit: "milliseconds" }, count: 1, sum: 125 }],
      errors: [{ attributes: { source: "http_status" }, count: 1, incremental: true }],
    })
  }).pipe(
    Effect.provide(responsesLayer(state, [new Response("rate limited", { status: 429, headers: { "retry-after": "60" } })])),
    isolated,
  )
})

it.effect("exhausted provider retries stay distinct from rate limits and count the final failed attempt", () => {
  const state = { attempts: 0 }
  return Effect.gen(function* () {
    const executor = yield* RequestExecutor.Service
    const error = yield* executor.execute(request).pipe(Effect.flip)
    expect(error.reason._tag).toBe("ProviderInternal")
    expect(state.attempts).toBe(3)
    expect(yield* metrics).toEqual({
      waits: [{ attributes: { kind: "provider_retry", outcome: "completed", time_unit: "milliseconds" }, count: 2, sum: 0 }],
      errors: [{ attributes: { source: "http_status" }, count: 3, incremental: true }],
    })
  }).pipe(
    Effect.provide(responsesLayer(state, Array.from({ length: 3 }, () =>
      new Response("unavailable", { status: 503, headers: { "retry-after-ms": "0" } })))),
    isolated,
  )
})

it.effect("a non-retryable provider response increments errors without inventing a wait", () => {
  const state = { attempts: 0 }
  return Effect.gen(function* () {
    const executor = yield* RequestExecutor.Service
    const error = yield* executor.execute(request).pipe(Effect.flip)
    expect(error.reason._tag).toBe("Authentication")
    expect(state.attempts).toBe(1)
    expect(yield* metrics).toEqual({ waits: [], errors: [{ attributes: { source: "http_status" }, count: 1, incremental: true }] })
  }).pipe(Effect.provide(responsesLayer(state, [new Response("unauthorized", { status: 401 })])), isolated)
})

it.effect("transport failure and in-flight cancellation do not count as provider responses or cause retries", () => {
  const state = { attempts: 0 }
  return Effect.gen(function* () {
    const executor = yield* RequestExecutor.Service
    const error = yield* executor.execute(request).pipe(Effect.flip)
    expect(error.reason._tag).toBe("Transport")
    expect(state.attempts).toBe(1)
    const pending = yield* executor.execute(request).pipe(Effect.forkChild)
    yield* waitFor(Effect.sync(() => state.attempts === 2))
    yield* Fiber.interrupt(pending)
    expect(state.attempts).toBe(2)
    expect(yield* metrics).toEqual({ waits: [], errors: [] })
  }).pipe(
    Effect.provide(RequestExecutor.layer.pipe(Layer.provide(Layer.succeed(HttpClient.HttpClient,
      HttpClient.make((input) => Effect.suspend(() => {
        state.attempts++
        if (state.attempts !== 1) return Effect.never
        return Effect.fail(new HttpClientError.HttpClientError({
          reason: new HttpClientError.TransportError({ request: input, description: "Connection closed" }),
        }))
      })),
    )))),
    isolated,
  )
})
