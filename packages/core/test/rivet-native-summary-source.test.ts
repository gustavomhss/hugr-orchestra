import { describe, expect } from "bun:test"
import { LLMClient, LLMEvent, Model, type LLMRequest } from "@orchestra/llm"
import { OpenAIChat } from "@orchestra/llm/protocols/openai-chat"
import { Auth } from "@orchestra/llm/route"
import { AgentV2 } from "@orchestra/core/agent"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionV2 } from "@orchestra/core/session"
import { SessionCompaction } from "@orchestra/core/session/compaction"
import { Prompt } from "@orchestra/core/session/prompt"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Effect, Layer, Stream } from "effect"
import { Harness, sessionID } from "./session-runner-harness"

type Source = Parameters<SessionCompaction.Interface["afterStep"]>[0]["native"]
const sources: Source[] = []
const nativeRequests: LLMRequest[] = []
const hostedRequests: string[] = []
const first = Model.make({ id: "first", provider: "fake", route: OpenAIChat.route.with({
  id: "first-inert", auth: Auth.bearer(Auth.value("fixture-a")), headers: { "x-inert-connection": "connection-a" }, endpoint: { baseURL: "https://first.invalid" }, limits: { context: 100_000, output: 1_000 },
}) })
const rotated = Model.update(first, { route: first.route.with({ auth: Auth.bearer(Auth.value("fixture-b")), headers: { "x-inert-connection": "connection-b" } }) })
let currentFirst = first
const second = Model.update(first, { id: "second", route: first.route.with({
  id: "second-inert", endpoint: { baseURL: "https://second.invalid" },
}) })

const result = (text: string) => Stream.make(
  LLMEvent.stepStart({ index: 0 }), LLMEvent.textStart({ id: "answer" }),
  LLMEvent.textDelta({ id: "answer", text }), LLMEvent.textEnd({ id: "answer" }),
  LLMEvent.stepFinish({ index: 0, reason: "stop",
    usage: { nonCachedInputTokens: 40_000, cacheReadInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 1 } }),
  LLMEvent.finish({ reason: "stop" }),
)
const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
  prepare: () => Effect.die("no external provider"),
  generate: () => Effect.die("no external provider"),
  stream: (request) => Stream.unwrap(Effect.sync(() => {
    nativeRequests.push(request)
    return result(request.model.id)
  })),
}))
const host: ExecutionHost.Interface = {
  id: "claude-code",
  stateKey: "claudeCode",
  describeModel: () => Effect.succeed({ status: "ready" as const }),
  stream: (turn) => Stream.unwrap(Effect.sync(() => {
    hostedRequests.push(turn.session.id)
    return result("hosted")
  })),
}
const it = Harness.make({
  client, models: SessionRunnerModel.layerWith((session) => Effect.succeed(session.model?.id === "second" ? second : currentFirst)),
  echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({}))),
  systemContext: Harness.systemContextLayer,
  skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
  hosts: Layer.succeed(ExecutionHost.Service, ExecutionHost.of([host])),
  replacements: [[SessionCompaction.node, Layer.succeed(SessionCompaction.Service, SessionCompaction.Service.of({
    compact: () => Effect.succeed(false), compactIfNeeded: () => Effect.succeed(false),
    compactAfterOverflow: () => Effect.succeed(false), transform: (input) => Effect.succeed(input.messages),
    afterStep: (input) => Effect.sync(() => { sources.push(input.native) }),
  }))]],
})
describe("Rivet native summary source", () => {
  it.effect("binds successful native steps to their route, never hosted, and retires a changed selection", () =>
    Effect.gen(function* () {
      sources.length = nativeRequests.length = hostedRequests.length = 0
      currentFirst = first
      yield* Harness.setup
      const agents = yield* AgentV2.Service
      const sessions = yield* SessionV2.Service
      const send = (text: string) => sessions.prompt({ sessionID, prompt: Prompt.make({ text }), resume: false }).pipe(
        Effect.andThen(sessions.resume(sessionID)))
      yield* send("Native first")
      expect(nativeRequests).toHaveLength(1)
      expect(sources).toHaveLength(1)
      expect(sources[0]?.request.model).toBe(first)
      expect((yield* sources[0]!.current)?.model).toBe(first)
      currentFirst = rotated
      const replacement = yield* sources[0]!.current
      expect(replacement?.model).toBe(rotated)
      expect(replacement?.model.route.auth).toBe(rotated.route.auth)
      expect(replacement?.model.route.auth).not.toBe(first.route.auth)
      expect(replacement?.model.route.defaults.headers?.["x-inert-connection"]).toBe("connection-b")
      expect(replacement?.http?.headers?.["X-Session-Id"]).toBe(sessionID)
      currentFirst = Model.update(rotated, { route: rotated.route.with({ limits: { context: 10_000, output: 1_000 } }) })
      expect(yield* sources[0]!.current).toBeUndefined()
      currentFirst = rotated
      // The stored session selector stays absent; changing the effective default must retire the source.
      const alternate = AgentV2.ID.make("alternate")
      yield* agents.transform((draft) => {
        draft.update(alternate, (agent) => { agent.mode = "primary"; agent.engine = "orchestra" })
        draft.default(alternate)
      })
      expect((yield* agents.select(undefined)).id).toBe(alternate)
      expect(yield* sources[0]!.current).toBeUndefined()
      yield* agents.transform((draft) => draft.default(AgentV2.defaultID))
      yield* agents.transform((draft) => draft.update(AgentV2.defaultID, (agent) => {
        agent.engine = "claude-code"
        agent.mode = "primary"
      }))
      expect(yield* sources[0]!.current).toBeUndefined()
      yield* send("Hosted")
      expect(hostedRequests).toHaveLength(1)
      expect(nativeRequests).toHaveLength(1)
      expect(sources).toHaveLength(2)
      expect(sources[1]).toBeUndefined()
      yield* agents.transform((draft) => draft.update(AgentV2.defaultID, (agent) => {
        agent.engine = "orchestra"
      }))
      yield* sessions.switchModel({ sessionID, model: { id: ModelV2.ID.make("second"), providerID: ProviderV2.ID.make("fake") } })
      expect(yield* sources[0]!.current).toBeUndefined()
      yield* send("Native second")
      expect(nativeRequests).toHaveLength(2)
      expect(sources).toHaveLength(3)
      expect(sources[2]?.request.model).toBe(second)
      expect((yield* sources[2]!.current)?.model).toBe(second)
    }))
})
