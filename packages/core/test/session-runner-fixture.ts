import { expect } from "bun:test"
import {
  LLMClient,
  LLMError,
  LLMEvent,
  Model,
  TransportReason,
  type LLMClientShape,
  type LLMRequest,
} from "@orchestra/llm"
import { route } from "@orchestra/llm/protocols/openai-chat"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { SessionV2 } from "@orchestra/core/session"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionRecoveryControl } from "@orchestra/core/session/recovery-control"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { AgentV2 } from "@orchestra/core/agent"
import { Tool } from "@orchestra/core/tool/tool"
import { SystemContext } from "@orchestra/core/system-context"
import { SystemContextRegistry } from "@orchestra/core/system-context/registry"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { Deferred, Effect, Layer, Schema, Stream } from "effect"
import {
  Harness,
  fragmentFixture,
  recoveryModel,
  sessionID,
} from "./session-runner-harness"

export namespace SessionRunnerFixture {
  export function create(options?: { readonly capture?: (request: LLMRequest) => void; readonly harness?: Pick<Parameters<typeof Harness.make>[0], "nodes" | "replacements"> }) {
    const requests: LLMRequest[] = []
    let response: LLMEvent[] = []
    let responses: LLMEvent[][] | undefined
    let responseStream: Stream.Stream<LLMEvent, LLMError> | undefined
    let streamGate: Deferred.Deferred<void> | undefined
    let streamStarted: Deferred.Deferred<void> | undefined
    let streamFailure: LLMError | undefined
    let toolExecutionGate: Deferred.Deferred<void> | undefined
    let toolExecutionsStarted: Deferred.Deferred<void> | undefined
    let toolExecutionsReady = 5
    let activeToolExecutions = 0
    let maxActiveToolExecutions = 0
    const client = Layer.succeed(
      LLMClient.Service,
      LLMClient.Service.of({
        prepare: () => Effect.die("unused"),
        stream: ((request: LLMRequest) => {
          if (options?.capture) options.capture(request)
          else requests.push(request)
          if (responseStream) {
            const stream = responseStream
            responseStream = undefined
            return stream
          }
          const events = streamFailure
            ? Stream.fail(streamFailure)
            : Stream.fromIterable(responses === undefined ? response : (responses.shift() ?? []))
          if (!streamGate) return events
          return Stream.unwrap(
            (streamStarted ? Deferred.succeed(streamStarted, undefined) : Effect.void).pipe(
              Effect.andThen(Deferred.await(streamGate)),
              Effect.as(events),
            ),
          )
        }) as unknown as LLMClientShape["stream"],
        generate: () => Effect.die("unused"),
      }),
    )
    const model = Model.make({ id: "fake-model", provider: "fake", route: route })
    const replacementModel = Model.make({ id: "replacement", provider: "fake", route: route })
    const compactModel = Model.make({
      id: "compact",
      provider: "fake",
      route: route.with({ limits: { context: 4_000, output: 50 } }),
    })
    const authorizations: Tool.Context[] = []
    const executions: string[] = []
    const echo = Layer.effectDiscard(
      ToolRegistry.Service.use((registry) =>
        registry.register({
          echo: Tool.make({
            description: "Echo text",
            input: Schema.Struct({ text: Schema.String }),
            output: Schema.Struct({ text: Schema.String }),
            toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
            execute: ({ text }, context) =>
              Effect.gen(function* () {
                authorizations.push(context)
                executions.push(text)
                activeToolExecutions++
                maxActiveToolExecutions = Math.max(maxActiveToolExecutions, activeToolExecutions)
                if (activeToolExecutions === toolExecutionsReady && toolExecutionsStarted) {
                  yield* Deferred.succeed(toolExecutionsStarted, undefined)
                }
                if (toolExecutionGate) yield* Deferred.await(toolExecutionGate)
                return { text }
              }).pipe(Effect.ensuring(Effect.sync(() => activeToolExecutions--))),
          }),
          defect: Tool.make({
            description: "Fail unexpectedly",
            input: Schema.Struct({}),
            output: Schema.Struct({}),
            execute: () => Effect.die("unexpected tool defect"),
          }),
        }),
      ),
    )
    let modelResolveHook = Effect.void
    let currentModel = model
    const models = SessionRunnerModel.layerWith((session) =>
      modelResolveHook.pipe(Effect.as(session.model?.id === "replacement" ? replacementModel : currentModel)),
    )
    const systemContextKey = SystemContext.Key.make("test/context")
    let systemBaseline = "Initial context"
    let systemRemoved = false
    let systemUnavailable = false
    let systemLoadHook = Effect.void
    const skillBaselines = new Map<AgentV2.ID, string>()
    const systemContext = Layer.effectDiscard(
      SystemContextRegistry.Service.pipe(
        Effect.flatMap((registry) =>
          registry.register({
            key: systemContextKey,
            load: Effect.sync(() =>
              SystemContext.combine(
                systemRemoved
                  ? []
                  : [
                      SystemContext.make({
                        key: systemContextKey,
                        codec: Schema.toCodecJson(Schema.String),
                        load: systemLoadHook.pipe(
                          Effect.andThen(
                            Effect.sync(() => (systemUnavailable ? SystemContext.unavailable : systemBaseline)),
                          ),
                        ),
                        baseline: String,
                        update: (_previous, current) => current,
                        removed: () => "System context source removed: test/context",
                      }),
                    ],
              ),
            ),
          }),
        ),
      ),
    ).pipe(Layer.provideMerge(AppNodeBuilder.build(SystemContextRegistry.node)))
    const skillGuidance = Layer.mock(SkillGuidance.Service, {
      load: (agent) =>
        Effect.succeed(
          skillBaselines.has(agent.id)
            ? SystemContext.make({
                key: SystemContext.Key.make("test/skill-guidance"),
                codec: Schema.toCodecJson(Schema.String),
                load: Effect.succeed(skillBaselines.get(agent.id)!),
                baseline: String,
                update: (_previous, current) => current,
                removed: () => "Skill guidance removed",
              })
            : SystemContext.empty,
        ),
    })
    const it = Harness.make({ client, models, echo, systemContext, skillGuidance, ...options?.harness, nodes: [SessionRecoveryControl.node, ...(options?.harness?.nodes ?? [])] })

    const setup = Effect.gen(function* () {
      response = []
      systemBaseline = "Initial context"
      systemRemoved = false
      systemUnavailable = false
      systemLoadHook = Effect.void
      modelResolveHook = Effect.void
      currentModel = model
      skillBaselines.clear()
      responses = undefined
      streamFailure = undefined
      responseStream = undefined
      streamGate = undefined
      streamStarted = undefined
      toolExecutionGate = undefined
      toolExecutionsStarted = undefined
      toolExecutionsReady = 5
      activeToolExecutions = 0
      maxActiveToolExecutions = 0
      yield* Harness.setup
    })

    const providerUnavailable = () =>
      new LLMError({
        module: "test",
        method: "stream",
        reason: new TransportReason({ message: "Provider unavailable" }),
      })

    const expectUnknownToolHold = Effect.fnUntraced(function* (callID: string) {
      const session = yield* SessionV2.Service
      const control = yield* SessionRecoveryControl.Service
      const recovery = yield* control.get(sessionID)
      expect(recovery).toMatchObject({ state: "held", attempt: { phase: "held", reason: "tool-outcome-unknown" } })
      if (!recovery.attempt) return yield* Effect.die("Missing held execution attempt")
      const tool = recovery.attempt.tools.find((tool) => tool.callID === callID)
      expect(tool).toMatchObject({ callID, outcome: "unknown" })
      expect(tool?.source).toBeUndefined()
      const count = requests.length
      expect(yield* session.resume(sessionID).pipe(Effect.flip)).toMatchObject({
        _tag: "SessionRecovery.RequiredError", sessionID, attemptID: recovery.attempt.id,
      })
      expect(requests).toHaveLength(count)
      expect(yield* control.get(sessionID)).toEqual(recovery)
      return recovery.attempt
    })

    const setupOverflowRecovery = Effect.gen(function* () {
      yield* setup
      const session = yield* SessionV2.Service
      response = fragmentFixture("text", "text-earlier", ["Earlier answer"]).completeEvents
      yield* session.prompt({
        sessionID,
        prompt: Prompt.make({ text: "Earlier question ".repeat(700) }),
        resume: false,
      })
      yield* session.resume(sessionID)
      currentModel = recoveryModel
      requests.length = 0
      return session
    })

    const messageTexts = (request: LLMRequest, role: "user" | "system") =>
      request.messages.flatMap((message) =>
        message.role === role ? message.content.flatMap((content) => (content.type === "text" ? [content.text] : [])) : [],
      )
    const userTexts = (request: LLMRequest) => messageTexts(request, "user")
    const systemTexts = (request: LLMRequest) => messageTexts(request, "system")

    return {
      requests,
      model,
      replacementModel,
      compactModel,
      authorizations,
      executions,
      skillBaselines,
      it,
      setup,
      providerUnavailable,
      expectUnknownToolHold,
      setupOverflowRecovery,
      userTexts,
      systemTexts,
      get response() {
        return response
      },
      set response(value: typeof response) {
        response = value
      },
      get responses() {
        return responses
      },
      set responses(value: typeof responses) {
        responses = value
      },
      get responseStream() {
        return responseStream
      },
      set responseStream(value: typeof responseStream) {
        responseStream = value
      },
      get streamGate() {
        return streamGate
      },
      set streamGate(value: typeof streamGate) {
        streamGate = value
      },
      get streamStarted() {
        return streamStarted
      },
      set streamStarted(value: typeof streamStarted) {
        streamStarted = value
      },
      get streamFailure() {
        return streamFailure
      },
      set streamFailure(value: typeof streamFailure) {
        streamFailure = value
      },
      get toolExecutionGate() {
        return toolExecutionGate
      },
      set toolExecutionGate(value: typeof toolExecutionGate) {
        toolExecutionGate = value
      },
      get toolExecutionsStarted() {
        return toolExecutionsStarted
      },
      set toolExecutionsStarted(value: typeof toolExecutionsStarted) {
        toolExecutionsStarted = value
      },
      get toolExecutionsReady() {
        return toolExecutionsReady
      },
      set toolExecutionsReady(value: typeof toolExecutionsReady) {
        toolExecutionsReady = value
      },
      get activeToolExecutions() {
        return activeToolExecutions
      },
      set activeToolExecutions(value: typeof activeToolExecutions) {
        activeToolExecutions = value
      },
      get maxActiveToolExecutions() {
        return maxActiveToolExecutions
      },
      set maxActiveToolExecutions(value: typeof maxActiveToolExecutions) {
        maxActiveToolExecutions = value
      },
      get modelResolveHook() {
        return modelResolveHook
      },
      set modelResolveHook(value: typeof modelResolveHook) {
        modelResolveHook = value
      },
      get currentModel() {
        return currentModel
      },
      set currentModel(value: typeof currentModel) {
        currentModel = value
      },
      get systemBaseline() {
        return systemBaseline
      },
      set systemBaseline(value: typeof systemBaseline) {
        systemBaseline = value
      },
      get systemRemoved() {
        return systemRemoved
      },
      set systemRemoved(value: typeof systemRemoved) {
        systemRemoved = value
      },
      get systemUnavailable() {
        return systemUnavailable
      },
      set systemUnavailable(value: typeof systemUnavailable) {
        systemUnavailable = value
      },
      get systemLoadHook() {
        return systemLoadHook
      },
      set systemLoadHook(value: typeof systemLoadHook) {
        systemLoadHook = value
      },
    }
  }
}
