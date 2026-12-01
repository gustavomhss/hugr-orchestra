import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { Otlp } from "../../src/observability/otlp"
import { SessionTrace } from "../../src/observability/session"

describe("OTLP traces configuration", () => {
  test("is opt-in and uses complete traces URLs without appending a second signal path", () => {
    expect(Otlp.tracingOptions({})).toBeUndefined()
    expect(Otlp.tracingOptions({ tracesEndpoint: "https://cloud.langfuse.com/api/public/otel/v1/traces" }))
      .toEqual({ url: "https://cloud.langfuse.com/api/public/otel/v1/traces", headers: undefined })
    expect(Otlp.tracingOptions({ endpoint: "http://collector:4318///" })?.url).toBe("http://collector:4318/v1/traces")
  })

  test("keeps trace credentials separate and supports explicit empty headers", () => {
    const options = { endpoint: "http://collector:4318", headers: "Authorization=common-secret", tracesEndpoint: "https://trace.example/v1/traces" }
    expect(Otlp.tracingOptions({ ...options, tracesHeaders: "Authorization=Basic key==,x-langfuse-ingestion-version=4" }))
      .toEqual({ url: options.tracesEndpoint, headers: { Authorization: "Basic key==", "x-langfuse-ingestion-version": "4" } })
    expect(Otlp.tracingOptions({ ...options, tracesHeaders: "" })?.headers).toEqual({})
    expect(Otlp.tracingOptions(options)?.headers).toEqual({ Authorization: "common-secret" })
  })

  test("annotates a real Effect span with bounded identities and measurements only", async () => {
    const attributes = SessionTrace.attributes({
      "session.id": "ses_parent", "orchestra.parent_session.id": "ses_root", "orchestra.tool.name": "read",
      "gen_ai.request.model": "provider/model-v1", "orchestra.usage.known": false,
      "gen_ai.usage.input_tokens": Number.NaN, "orchestra.usage.reasoning_tokens": -1,
      "orchestra.tool.call_id": "x".repeat(129), "orchestra.agent.id": "private prompt\ntext",
      "orchestra.cost.usd": 0.125, "orchestra.cost.source": { toString: () => "provider" },
    })
    const recorded = await Effect.runPromise(Effect.gen(function* () {
      yield* Effect.annotateCurrentSpan(attributes)
      const span = yield* Effect.currentSpan
      return Object.fromEntries(span.attributes)
    }).pipe(Effect.withSpan("diagnostics-test")))
    expect(recorded).toMatchObject({ "session.id": "ses_parent", "orchestra.parent_session.id": "ses_root",
      "orchestra.tool.name": "read", "gen_ai.request.model": "provider/model-v1",
      "orchestra.usage.known": false, "orchestra.cost.usd": 0.125 })
    expect(recorded).not.toHaveProperty("orchestra.agent.id")
    expect(recorded).not.toHaveProperty("orchestra.tool.call_id")
    expect(recorded).not.toHaveProperty("gen_ai.usage.input_tokens")
    expect(recorded).not.toHaveProperty("orchestra.cost.source")
  })
})
