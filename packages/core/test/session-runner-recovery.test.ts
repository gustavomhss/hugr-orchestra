import { expect } from "bun:test"
import { Effect, Layer, Schema, Stream } from "effect"
import { LLMClient, LLMEvent, type LLMRequest } from "@orchestra/llm"
import { Database } from "../src/database/database"
import { SessionV2 } from "../src/session"
import { SessionMessage } from "../src/session/message"
import { Prompt } from "../src/session/prompt"
import { SessionRecovery } from "../src/session/recovery"
import { SessionRecoveryControl } from "../src/session/recovery-control"
import { SessionRunnerModel } from "../src/session/runner/model"
import { SkillGuidance } from "../src/skill/guidance"
import { SystemContext } from "../src/system-context"
import { ToolRegistry } from "../src/tool/registry"
import { Tool } from "../src/tool/tool"
import { Harness, sessionID } from "./session-runner-harness"

const requests: LLMRequest[] = []
const effects = { calls: 0 }
const it = Harness.make({
  client: Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("unused"), generate: () => Effect.die("unused"),
    stream: (request) => Stream.unwrap(Effect.sync(() => {
      requests.push(request)
      return Stream.make(LLMEvent.stepStart({ index: 0 }),
        // A noncompliant provider must still be unable to execute a tool during the recovery summary.
        LLMEvent.toolCall({ id: "forbidden-replay", name: "echo", input: { text: "do not execute" } }),
        LLMEvent.stepFinish({ index: 0, reason: "stop" }))
    })),
  })),
  models: SessionRunnerModel.layerWith(() => Effect.succeed(Harness.recoveryModel)),
  echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({ echo: Tool.make({
    description: "Count a side effect", input: Schema.Struct({ text: Schema.String }), output: Schema.Struct({ text: Schema.String }),
    execute: (input) => Effect.sync(() => { effects.calls++; return input }), toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
  }) }))),
  systemContext: Harness.systemContextLayer,
  skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
  nodes: [SessionRecoveryControl.node],
})

it.effect("review summary runs exactly one terminal provider turn without replaying tools or promoting the inbox", () => Effect.gen(function* () {
  yield* Harness.setup
  requests.length = 0
  effects.calls = 0
  const database = yield* Database.Service
  const sessions = yield* SessionV2.Service
  const control = yield* SessionRecoveryControl.Service
  const attempt = yield* SessionRecovery.begin(database.db, sessionID, 4)
  yield* SessionRecovery.dispatch(database.db, attempt)
  yield* SessionRecovery.tool(database.db, attempt, { callID: "original", name: "echo", executor: "orchestra" })
  yield* SessionRecovery.recover(database.db)
  yield* sessions.prompt({ sessionID, id: SessionMessage.ID.make("msg_still_pending"), prompt: Prompt.make({ text: "Queued while held" }), resume: false })
  expect(yield* sessions.resume(sessionID).pipe(Effect.flip)).toBeInstanceOf(SessionRecovery.RequiredError)
  expect(requests).toHaveLength(0)
  yield* control.reconcile(sessionID, { attemptID: attempt.id, action: "summarize", note: "External effect could not be verified",
    tools: [{ callID: "original", outcome: "unknown", evidence: "No conclusive receipt" }] })
  yield* sessions.wait(sessionID)
  expect(requests).toHaveLength(1)
  expect(requests[0]?.tools).toEqual([])
  expect(requests[0]?.toolChoice).toMatchObject({ type: "none" })
  expect(effects.calls).toBe(0)
  expect((yield* sessions.context(sessionID)).filter((message) => message.type === "user")).toEqual([])
  expect(yield* control.get(sessionID)).toMatchObject({ state: "idle", review: { id: attempt.id, resolution: "summarize",
    tools: [{ callID: "original", outcome: "unknown", source: "operator" }] } })
}))
