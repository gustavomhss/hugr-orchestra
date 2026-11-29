import "./httpapi-exercise/environment"
import { expect } from "bun:test"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { requestExecutor } from "@orchestra/core/effect/app-node-platform"
import { Observability } from "@orchestra/core/observability"
import { it } from "@orchestra/core/test/lib/effect"
import { RequestExecutor } from "@orchestra/llm/route"
import { Context, Effect, Layer, Metric, Schema } from "effect"
import { HttpClient, HttpClientRequest, HttpClientResponse, HttpRouter, HttpServer } from "effect/unstable/http"
import { createRoutes } from "../src/routes"

const Attribute = Schema.Struct({ key: Schema.String, value: Schema.Struct({ stringValue: Schema.String }) })
const Payload = Schema.Struct({
  resourceMetrics: Schema.Array(Schema.Struct({
    resource: Schema.Struct({ attributes: Schema.Array(Attribute) }),
    scopeMetrics: Schema.Array(Schema.Struct({
      metrics: Schema.Array(Schema.Struct({
        name: Schema.String,
        unit: Schema.String,
        sum: Schema.optional(Schema.Struct({
          dataPoints: Schema.Array(Schema.Struct({ attributes: Schema.Array(Attribute), asDouble: Schema.Number })),
        })),
        histogram: Schema.optional(Schema.Struct({
          dataPoints: Schema.Array(Schema.Struct({
            attributes: Schema.Array(Attribute), count: Schema.Number, sum: Schema.Number,
          })),
        })),
      })),
    })),
  })),
})

it.live("production routes export their inherited LLM registry once over OTLP HTTP and flush when disposed", () => {
  const posts: { method: string; path: string; authorization: string | null; contentType: string | null; body: unknown }[] = []
  const state = { acquired: 0, released: 0, attempts: 0 }
  return Effect.gen(function* () {
    const registry = yield* Metric.MetricRegistry
    // A metric registered elsewhere must not be substituted for this root's inherited registry.
    yield* Metric.update(Metric.counter("private.other.registry"), 1).pipe(
      Effect.provideService(Metric.MetricRegistry, new Map()),
    )
    const collector = yield* Effect.acquireRelease(
      Effect.sync(() => Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        async fetch(request) {
          posts.push({
            method: request.method,
            path: new URL(request.url).pathname,
            authorization: request.headers.get("authorization"),
            contentType: request.headers.get("content-type"),
            body: await request.json(),
          })
          return Response.json({})
        },
      })),
      (server) => Effect.promise(() => server.stop(true)),
    )
    const exporter = Observability.metricsLayer({
      endpoint: collector.url.origin,
      headers: { authorization: "Bearer synthetic-collector-token" },
      // Closing the real root triggers the only export in this test; periodic behavior has its own clock test.
      exportInterval: "1 hour",
    }).pipe(Layer.provide(Layer.effectDiscard(Effect.acquireRelease(
      Effect.sync(() => { state.acquired++ }),
      () => Effect.sync(() => { state.released++ }),
    ))))
    const provider = RequestExecutor.layer.pipe(Layer.provide(Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request) => Effect.sync(() => {
        state.attempts++
        if (state.attempts > 2) throw new Error("Unexpected provider attempt")
        return HttpClientResponse.fromWeb(request, state.attempts === 1
          ? new Response("limited", { status: 429, headers: { "retry-after": "0" } })
          : new Response("ok"))
      })),
    )))
    const producer = makeGlobalNode({
      name: "otlp-llm-fixture",
      layer: Layer.effectDiscard(Effect.gen(function* () {
        const executor = yield* RequestExecutor.Service
        const response = yield* executor.execute(HttpClientRequest.post("https://private-provider.test/?api_key=secret-query").pipe(
          HttpClientRequest.setHeader("authorization", "Bearer secret-provider-header"),
        ))
        expect(response.status).toBe(200)
      }).pipe(Effect.provideService(Metric.CurrentMetricAttributes, {
        session: "private-session", credential: "private-credential", provider: "private-provider",
      }), Effect.orDie)),
      deps: [requestExecutor],
    })
    const server = yield* Effect.acquireRelease(
      Effect.sync(() => HttpRouter.toWebHandler(createRoutes({
        password: "synthetic-server-password",
        host: [{
          id: "otlp-metrics-fixture",
          nodes: [producer],
          replacements: [[Observability.metricsNode, exporter], [requestExecutor, provider]],
        }],
      }).pipe(
        Layer.provide(HttpServer.layerServices),
        Layer.provide(Layer.succeed(Metric.MetricRegistry, registry)),
      ), { disableLogger: true, memoMap: Layer.makeMemoMapUnsafe() })),
      (server) => Effect.promise(server.dispose),
    )
    for (let index = 0; index < 3; index++) {
      const response = yield* Effect.promise(() => server.handler(new Request("http://localhost/api/health", {
        headers: { authorization: `Basic ${Buffer.from("orchestra:synthetic-server-password").toString("base64")}` },
      }), Context.makeUnsafe<unknown>(new Map())))
      expect(response.status).toBe(200)
      yield* Effect.promise(() => response.text())
    }
    expect(state).toEqual({ acquired: 1, released: 0, attempts: 2 })
    expect(posts).toEqual([])
    yield* Effect.promise(server.dispose)
    expect(state).toEqual({ acquired: 1, released: 1, attempts: 2 })
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({
      method: "POST", path: "/v1/metrics", authorization: "Bearer synthetic-collector-token", contentType: "application/json",
    })
    const payload = Schema.decodeUnknownSync(Payload)(posts[0].body)
    expect(payload.resourceMetrics).toHaveLength(1)
    expect(payload.resourceMetrics[0].resource.attributes).toContainEqual({ key: "service.name", value: { stringValue: "orchestra" } })
    const metrics = payload.resourceMetrics.flatMap((resource) => resource.scopeMetrics.flatMap((scope) => scope.metrics))
    expect(metrics.map((metric) => metric.name).sort()).toEqual([
      "orchestra.llm.provider.errors", "orchestra.llm.request.wait.duration",
    ])
    expect(metrics.find((metric) => metric.name === "orchestra.llm.provider.errors")?.sum?.dataPoints).toEqual([{
      attributes: [{ key: "source", value: { stringValue: "http_status" } }], asDouble: 1,
    }])
    const waits = metrics.find((metric) => metric.name === "orchestra.llm.request.wait.duration")
    expect(waits?.unit).toBe("milliseconds")
    expect(waits?.histogram?.dataPoints).toHaveLength(1)
    expect(waits?.histogram?.dataPoints[0].count).toBe(1)
    expect(waits?.histogram?.dataPoints[0].sum).toBeGreaterThanOrEqual(0)
    expect(waits?.histogram?.dataPoints[0].attributes.map((attribute) => attribute.key).sort()).toEqual([
      "kind", "outcome", "time_unit",
    ])
    expect(waits?.histogram?.dataPoints[0].attributes).toEqual(expect.arrayContaining([
      { key: "kind", value: { stringValue: "rate_limit" } },
      { key: "outcome", value: { stringValue: "completed" } },
      { key: "time_unit", value: { stringValue: "milliseconds" } },
    ]))
    const serialized = JSON.stringify(posts[0].body)
    for (const secret of ["private-provider", "private-session", "private-credential", "secret-query", "secret-provider-header"])
      expect(serialized).not.toContain(secret)
  }).pipe(Effect.provideService(Metric.MetricRegistry, new Map()))
}, 30_000)
