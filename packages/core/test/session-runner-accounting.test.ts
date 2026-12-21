import { describe, expect } from "bun:test"
import { Effect } from "effect"
import { LLMEvent, Usage } from "@orchestra/llm"
import { SessionV2 } from "@orchestra/core/session"
import { SessionDiagnostics } from "@orchestra/core/session/diagnostics"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionRunnerFixture } from "./session-runner-fixture"
import { sessionID } from "./session-runner-harness"

const fixture = SessionRunnerFixture.create()
const run = (cost?: number, overrides: ConstructorParameters<typeof Usage>[0] = {}) => Effect.gen(function* () {
  yield* fixture.setup
  // The fixture's embedded resolver has no catalog prices.
  fixture.response = [LLMEvent.stepStart({ index: 0 }), LLMEvent.stepFinish({ index: 0, reason: "stop",
    usage: { inputTokens: 10, nonCachedInputTokens: 10, outputTokens: 5, cacheReadInputTokens: 0, cacheWriteInputTokens: 0,
      ...overrides, ...(cost === undefined ? {} : { cost }) } })]
  const sessions = yield* SessionV2.Service
  yield* sessions.prompt({ sessionID, prompt: Prompt.make({ text: "Count a settled turn" }), resume: false })
  yield* sessions.resume(sessionID)
  const session = yield* sessions.get(sessionID)
  return { session, assistant: (yield* sessions.messages({ sessionID })).find((message) => message.type === "assistant"),
    diagnostics: yield* SessionDiagnostics.collect({ sessionID,
      scope: { projectID: session.projectID, ...session.location } }) }
})

describe("provider turn accounting", () => {
  fixture.it.effect("preserves inclusive attribution alongside disjoint session counters", () => Effect.gen(function* () {
    const attribution = [
      { component: "tools" as const, input: 4, output: 0, cacheRead: 1, cacheWrite: 1 },
      { component: "messages" as const, input: 6, output: 3, cacheRead: 2, cacheWrite: 0 },
      { component: "reasoning" as const, input: 0, output: 2, cacheRead: 0, cacheWrite: 0 },
    ]
    const result = yield* run(undefined, { nonCachedInputTokens: 6, cacheReadInputTokens: 3,
      cacheWriteInputTokens: 1, reasoningTokens: 2, totalTokens: 15, attribution })
    const tokens = { input: 6, output: 3, reasoning: 2, cache: { read: 3, write: 1 } }
    expect(result.assistant).toMatchObject({ usageKnown: true, attribution, tokens })
    expect(result.session.tokens).toEqual(tokens)
    expect(result.diagnostics?.accounting.attribution).toEqual(attribution)
    expect(result.diagnostics?.models[0]?.accounting.attribution).toEqual(attribution)
  }))

  for (const [label, overrides] of Object.entries({
    missing: { cacheWriteInputTokens: undefined },
    overlap: { cacheReadInputTokens: 1 },
    inconsistent: { totalTokens: 16 },
    reasoning: { reasoningTokens: 6 },
    negative: { cacheWriteInputTokens: -1 },
    fractional: { outputTokens: 1.5 },
  })) {
    fixture.it.effect("excludes invalid usage from totals: " + label, () => Effect.gen(function* () {
      const result = yield* run(undefined, overrides)
      expect(result.assistant).toMatchObject({ usageKnown: false, costSource: "unavailable" })
      expect(result.diagnostics?.accounting.unknownUsageTurns).toBe(1)
      expect(result.session.tokens).toEqual({ input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } })
    }))
  }
})

describe("settled cost provenance", () => {
  fixture.it.effect("known usage without a catalog price remains unknown cost in native diagnostics", () => Effect.gen(function* () {
    const result = yield* run()
    expect(result.assistant).toMatchObject({ type: "assistant", usageKnown: true, cost: 0, costSource: "unavailable" })
    expect(result.diagnostics?.accounting.knownUsageTurns).toBe(1)
    expect(result.diagnostics?.accounting.costUSD).toEqual({ provider: 0, catalog: 0, unknownTurns: 1 })
  }))

  fixture.it.effect("an explicit provider-reported zero remains known without catalog prices", () => Effect.gen(function* () {
    const result = yield* run(0)
    expect(result.assistant).toMatchObject({ type: "assistant", usageKnown: true, cost: 0, costSource: "provider" })
    expect(result.diagnostics?.accounting.costUSD).toEqual({ provider: 0, catalog: 0, unknownTurns: 0 })
  }))
})
