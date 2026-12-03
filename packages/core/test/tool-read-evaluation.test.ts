import { describe, expect, test } from "bun:test"
import { Effect, Layer } from "effect"
import { LLMClient, Message } from "@orchestra/llm"
import { FetchHttpClient } from "effect/unstable/http"
import { RequestExecutor } from "@orchestra/llm/route"
import { it } from "./lib/effect"
import { expectSpawn } from "./fixture/omni-expect"
import { ReadEvaluationFixture } from "./fixture/read-evaluation"
import { ReadEvaluationCases } from "./fixture/read-evaluation-cases"
import { ReadEvaluationSurface } from "./fixture/read-evaluation-surface"
import { ReadEvaluationConfig } from "./fixture/read-evaluation-config"
import { ReadEvaluationBudget } from "./fixture/read-evaluation-budget"
import { ReadEvaluationTransport } from "./fixture/read-evaluation-transport"
import { ReadEvaluationDriver } from "./fixture/read-evaluation-driver"

describe("read model evaluation qualification", () => {
  it.live("freezes actual C2, restricts controls, and uses the same canonical grep", () => {
    expectSpawn(import.meta.path)
    return ReadEvaluationFixture.withFixture({ "small.ts": "export const retryLimit = 7\n" },
      ({ registry, call }) => Effect.gen(function* () {
        const materialized = yield* registry.materialize()
        const shipped = materialized.definitions.find((item) => item.name === "read")!
        for (const variant of ReadEvaluationSurface.variants) {
          const definitions = ReadEvaluationSurface.definitions(materialized.definitions, variant)
          const read = definitions.find((item) => item.name === "read")!
          const properties = read.inputSchema.properties as Record<string, unknown>
          expect(Object.keys(properties).sort()).toEqual(variant === "C0" ? ["limit", "offset", "path"]
            : variant === "C1" ? ["limit", "offset", "path", "ref"] : ["limit", "offset", "path", "ref", "select"])
          if (variant === "C2") expect(read).toBe(shipped)
          expect(definitions.find((item) => item.name === "grep")).toBe(materialized.definitions.find((item) => item.name === "grep"))
          const result = yield* call("grep", { pattern: "retryLimit", path: "small.ts" }, "grep-" + variant)
          expect(ReadEvaluationSurface.resultText(result.result)).toContain("retryLimit = 7")
        }
      }))
  })

  it.live("C0 recovery aliases replay through the registry and retain source authorization", () =>
    ReadEvaluationFixture.withFixture({ "lines.txt": Array.from({ length: 30 }, (_, i) => "line " + i).join("\n") },
      ({ controls, call }) => Effect.gen(function* () {
        const surface = ReadEvaluationSurface.surface("C0")
        const first = surface.project((yield* call("read", { path: "lines.txt", limit: 2 }, "first")).result)
        expect(ReadEvaluationSurface.resultText(first)).toContain("@read-recovery/")
        expect(ReadEvaluationSurface.resultText(first)).not.toContain("readref_")
        const alias = [...surface.aliases.keys()][0]
        const translated = surface.translate("read", { path: alias })
        expect(translated.error).toBeUndefined()
        controls.denied = true
        const blocked = yield* call("read", translated.input, "blocked")
        expect(blocked.result.type).toBe("error")
        controls.denied = false
        const next = yield* call("read", translated.input, "next")
        expect(next.result.type).not.toBe("error")
        expect(ReadEvaluationSurface.resultText(next.result)).toContain("line 2")
        expect(surface.translate("read", { path: alias, limit: 100 }).error).toBeDefined()
        expect(surface.translate("read", { path: "@read-recovery/" + "f".repeat(32) }).error).toBeDefined()
        expect(surface.translate("read", { ref: "readref_" + "f".repeat(32) }).error).toBeDefined()
        expect(surface.translate("read", { path: "lines.txt", select: { outline: true } }).error).toBeDefined()
      }), { maxLines: 8, maxBytes: 1024 }))

  test("charges unmetered attempts conservatively and enforces the global shard allocation", async () => {
    const profile = ReadEvaluationConfig.profiles[0]
    const saves: ReadEvaluationBudget.Ledger[] = []
    const budget = ReadEvaluationBudget.budget(profile, {
      model: profile.id, limit: 0.2, charged: 0, entries: [],
    }, async (value) => { saves.push(structuredClone(value)) })
    const first = await budget.reserve("one", 1000)
    expect(saves[0].charged).toBe(first.reserved)
    await budget.settle(first)
    expect(first.accounting).toBe("reserved-upper-bound")
    const next = await budget.reserve("two", 1000)
    await budget.settle(next, { inputTokens: 100, outputTokens: 20, cost: 0.001 })
    expect(next.accounting).toBe("provider-cost")
    expect(budget.ledger.charged).toBeCloseTo(first.reserved + 0.001)
    await expect(budget.reserve("large", 40_000)).rejects.toThrow("budget-exhausted")
    await expect(budget.reserve("bytes", 100_000)).rejects.toThrow("input-byte-cap")
  })

  it.live("records actual normalized bodies and raw provider responses without authorization headers", () =>
    Effect.gen(function* () {
      const profile = ReadEvaluationConfig.profiles[0]
      const secret = "fixture-private-key"
      const attempts: ReadEvaluationTransport.Attempt[] = []
      const budget = ReadEvaluationBudget.budget(profile, { model: profile.id, limit: 1, charged: 0, entries: [] }, async () => {})
      const fake = Object.assign(async (request: RequestInfo | URL) => {
        const value = new Request(request)
        expect(value.headers.get("authorization")).toBe("Bearer " + secret)
        return response("ok", { prompt_tokens: 12, completion_tokens: 2, cost: 0.00012 })
      }, { preconnect: fetch.preconnect })
      const recorder = ReadEvaluationTransport.transport({ episode: "transport", profile, budget, attempts, secret, fetch: fake })
      const prompt = ReadEvaluationDriver.request(profile, secret, [], [Message.user("Say ok")])
      const prepared = yield* LLMClient.prepare(prompt)
      const result = yield* LLMClient.generate(prompt).pipe(
        Effect.provide(LLMClient.layer.pipe(Layer.provide(RequestExecutor.fetchLayer))),
        Effect.provideService(FetchHttpClient.Fetch, recorder),
      )
      expect(result.text).toBe("ok")
      expect(attempts).toHaveLength(1)
      expect(attempts[0].request).toEqual(prepared.body)
      expect(attempts[0].response).toContain('"prompt_tokens":12')
      expect(JSON.stringify(attempts)).not.toContain(secret)
      expect(JSON.stringify(attempts)).not.toContain("authorization")
      expect(attempts[0].charge?.accounting).toBe("provider-cost")
      expect(ReadEvaluationTransport.usage(attempts[0].response!)).toEqual({ inputTokens: 12, outputTokens: 2, cost: 0.00012 })
    }))

  test("scores exact JSON and does not accept an answer without actual source evidence", () => {
    expect(ReadEvaluationCases.score('{"answer":{"flag":false,"absent":false,"value":null}}',
      { value: null, absent: false, flag: false })).toBe(true)
    expect(ReadEvaluationCases.score('{"answer":0}', null)).toBe(false)
    const scenario = ReadEvaluationCases.scenarios[0]
    expect(ReadEvaluationDriver.evidence(scenario, { calls: [], denialObserved: false, compactionVerified: true })).toBe(false)
    const compact = ReadEvaluationCases.scenarios.find((item) => item.id === "R10")!
    expect(ReadEvaluationDriver.evidence(compact, {
      calls: [{ phase: 0, id: "old", name: "read", input: { path: "memory.txt" },
        result: { type: "text", value: "CONTEXT_CODE=orchid-b83e" }, milliseconds: 1, denied: false, surfaceInvalid: false }],
      denialObserved: false, compactionVerified: false,
    })).toBe(false)
  })

  test("refuses live evaluation without both opt-in and key", async () => {
    const profile = ReadEvaluationConfig.profiles[0]
    await expect(ReadEvaluationDriver.run({
      profile, variant: "C2", repetition: 0, scenario: ReadEvaluationCases.scenarios[0], sourceSha: "test",
      secret: "", budget: ReadEvaluationBudget.budget(profile, { model: profile.id, limit: 1, charged: 0, entries: [] }, async () => {}),
    })).rejects.toThrow("RECORD=true")
  })
})

function response(text: string, usage: Record<string, number>) {
  const rows = [
    { id: "chatcmpl-fixture", object: "chat.completion.chunk", created: 1, model: "openai/gpt-5.5",
      choices: [{ index: 0, delta: { role: "assistant", content: text }, finish_reason: null }] },
    { id: "chatcmpl-fixture", object: "chat.completion.chunk", created: 1, model: "openai/gpt-5.5",
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage },
  ]
  return new Response(rows.map((item) => "data: " + JSON.stringify(item) + "\n\n").join("") + "data: [DONE]\n\n",
    { status: 200, headers: { "content-type": "text/event-stream" } })
}
