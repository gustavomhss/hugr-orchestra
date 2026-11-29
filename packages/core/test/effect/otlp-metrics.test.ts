import { expect } from "bun:test"
import { Effect, Exit, Layer, Metric, Scope } from "effect"
import { TestClock } from "effect/testing"
import { FetchHttpClient } from "effect/unstable/http"
import { metricsLayer } from "../../src/observability/otlp"
import { it } from "../lib/effect"

const isolated = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provideService(Metric.MetricRegistry, new Map()))

const exporterScope = Effect.acquireRelease(Scope.make(), (scope) => Scope.close(scope, Exit.void))

// Bun's fetch type also exposes preconnect; the exporter must use only request/abort through this reference.
const transport = (send: (input: Parameters<typeof fetch>[0], options?: Parameters<typeof fetch>[1]) => Promise<Response>) =>
  Object.assign(send, { preconnect: () => { throw new Error("Unexpected exporter preconnect") } })

it.effect("OTLP metrics export periodically, flush on close and stop their scoped worker", () => {
  const posts: string[] = []
  const send = transport(async (url) => {
    posts.push(String(url))
    return new Response("{}", { headers: { "content-type": "application/json" } })
  })
  return Effect.gen(function* () {
    const scope = yield* exporterScope
    yield* Layer.buildWithScope(metricsLayer({ endpoint: "http://collector.test/", exportInterval: "10 seconds" }), scope)
    yield* Metric.update(Metric.counter("export.lifecycle"), 1)
    yield* TestClock.adjust("10 seconds")
    expect(posts).toEqual(["http://collector.test/v1/metrics"])
    yield* Scope.close(scope, Exit.void)
    expect(posts).toEqual(["http://collector.test/v1/metrics", "http://collector.test/v1/metrics"])
    yield* TestClock.adjust("1 minute")
    expect(posts).toHaveLength(2)
  }).pipe(Effect.provideService(FetchHttpClient.Fetch, send), isolated)
})

it.effect("closing the exporter cancels an outstanding HTTP request and leaves no future exports", () => {
  const started = Promise.withResolvers<void>()
  const state = { requests: 0, aborted: 0 }
  const send = transport((_url, options) => {
    state.requests++
    // The first periodic request stays in flight; any shutdown flush can complete normally.
    if (state.requests > 1) return Promise.resolve(new Response("{}"))
    started.resolve()
    return new Promise<Response>((_resolve, reject) => {
      const aborted = () => {
        state.aborted++
        reject(new DOMException("Export interrupted", "AbortError"))
      }
      if (options?.signal?.aborted) return aborted()
      options?.signal?.addEventListener("abort", aborted, { once: true })
    })
  })
  return Effect.gen(function* () {
    const scope = yield* exporterScope
    yield* Layer.buildWithScope(metricsLayer({ endpoint: "http://collector.test", exportInterval: "10 seconds" }), scope)
    yield* TestClock.adjust("10 seconds")
    yield* Effect.promise(() => started.promise)
    expect(state.requests).toBe(1)
    yield* Scope.close(scope, Exit.void)
    expect(state.aborted).toBe(1)
    const requests = state.requests
    yield* TestClock.adjust("1 minute")
    expect(state.requests).toBe(requests)
  }).pipe(Effect.provideService(FetchHttpClient.Fetch, send), isolated)
})

it.effect("a failed application layer closes its exporter before a replacement root starts", () => {
  const posts: string[] = []
  const send = transport(async (url) => {
    posts.push(String(url))
    return new Response("{}")
  })
  return Effect.gen(function* () {
    const scope = yield* exporterScope
    const failed = Layer.effectDiscard(Effect.fail("startup failed")).pipe(
      Layer.provide(metricsLayer({ endpoint: "http://collector.test", exportInterval: "10 seconds" })),
    )
    expect(yield* Layer.buildWithScope(failed, scope).pipe(Effect.flip)).toBe("startup failed")
    expect(posts).toHaveLength(1)
    yield* TestClock.adjust("1 minute")
    expect(posts).toHaveLength(1)
    yield* Layer.buildWithScope(metricsLayer({ endpoint: "http://collector.test", exportInterval: "10 seconds" }), scope)
    yield* TestClock.adjust("10 seconds")
    expect(posts).toHaveLength(2)
    yield* Scope.close(scope, Exit.void)
    expect(posts).toHaveLength(3)
  }).pipe(Effect.provideService(FetchHttpClient.Fetch, send), isolated)
})

it.effect("without an OTLP endpoint no transport, periodic export or shutdown flush is started", () => {
  const state = { requests: 0 }
  const send = transport(async () => {
    state.requests++
    return new Response("{}")
  })
  return Effect.gen(function* () {
    const scope = yield* exporterScope
    yield* Layer.buildWithScope(metricsLayer({}), scope)
    yield* Metric.update(Metric.counter("export.disabled"), 1)
    yield* TestClock.adjust("1 minute")
    yield* Scope.close(scope, Exit.void)
    yield* TestClock.adjust("1 minute")
    expect(state.requests).toBe(0)
  }).pipe(Effect.provideService(FetchHttpClient.Fetch, send), isolated)
})
