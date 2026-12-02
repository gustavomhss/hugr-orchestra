import { describe, expect } from "bun:test"
import { Effect } from "effect"
import { LLMEvent } from "@orchestra/llm"
import { Location } from "@orchestra/core/location"
import { SessionV2 } from "@orchestra/core/session"
import { SessionDiagnostics } from "@orchestra/core/session/diagnostics"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionRunnerFixture } from "./session-runner-fixture"
import { sessionID } from "./session-runner-harness"

const fixture = SessionRunnerFixture.create()
const run = (cost?: number) => Effect.gen(function* () {
  yield* fixture.setup
  // The fixture's embedded resolver has no catalog prices.
  fixture.response = [LLMEvent.stepStart({ index: 0 }), LLMEvent.stepFinish({ index: 0, reason: "stop",
    usage: { inputTokens: 10, nonCachedInputTokens: 10, outputTokens: 5, cacheReadInputTokens: 0, cacheWriteInputTokens: 0,
      ...(cost === undefined ? {} : { cost }) } })]
  const sessions = yield* SessionV2.Service
  yield* sessions.prompt({ sessionID, prompt: Prompt.make({ text: "Count a settled turn" }), resume: false })
  yield* sessions.resume(sessionID)
  const location = yield* Location.Service
  return { assistant: (yield* sessions.messages({ sessionID })).find((message) => message.type === "assistant"),
    diagnostics: yield* SessionDiagnostics.collect({ sessionID,
      scope: { projectID: location.project.id, directory: location.directory, workspaceID: location.workspaceID } }) }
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
