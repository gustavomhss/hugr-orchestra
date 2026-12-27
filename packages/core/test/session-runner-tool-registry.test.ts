import { ContextBudget } from "../src/session/context-budget"
import { ToolDiscovery } from "../src/tool/discovery"
import { describe, expect } from "bun:test"
import { Tool } from "@orchestra/core/tool/tool"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { Location } from "@orchestra/core/location"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { ApplicationTools } from "@orchestra/core/tool/application-tools"
import { SessionV2 } from "@orchestra/core/session"
import { SessionMessage } from "@orchestra/core/session/message"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { PermissionV2 } from "@orchestra/core/permission"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionRecovery } from "@orchestra/core/session/recovery"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SessionScope, SessionStore } from "@orchestra/core/session/store"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { LLMClient, LLMEvent, Model, type LLMClientShape, type LLMRequest } from "@orchestra/llm"
import { route } from "@orchestra/llm/protocols/openai-chat"
import { ProcessProvenance } from "@orchestra/core/process-provenance"
import { executeTool, settleTool, toolDefinitions } from "./lib/tool"
import { Cause, DateTime, Deferred, Effect, Exit, Fiber, Layer, Option, Schema, SchemaGetter, SchemaIssue, Scope, Stream } from "effect"
import { testEffect } from "./lib/effect"
import { CapabilityPolicyFixture } from "./fixture/capability-policy"
import { Harness, sessionID as runnerSessionID } from "./session-runner-harness"

const bounds: ToolOutputStore.BoundInput[] = []
const retentionFailure = new ToolOutputStore.StorageError({ operation: "write", cause: new Error("disk full") })
const outputStore = Layer.mock(ToolOutputStore.Service, {
  limits: () => Effect.succeed({ maxBytes: 50_000, maxLines: 2_000 }),
  bound: (input) => {
    if (input.toolCallID === "call-retention-failure") return Effect.fail(retentionFailure)
    return Effect.sync(() => bounds.push(input)).pipe(
      Effect.as(
        input.toolCallID === "call-bounded"
          ? {
              output: { structured: {}, content: [{ type: "text" as const, text: "bounded reference" }] },
              outputPaths: ["/managed/generic"],
            }
          : { output: input.output, outputPaths: [] },
      ),
    )
  },
})
const registryLayer = AppNodeBuilder.build(ToolRegistry.node, [[ToolOutputStore.node, outputStore]])
const it = testEffect(registryLayer)
const integrated = testEffect(
  AppNodeBuilder.build(LayerNode.group([ApplicationTools.node, ToolRegistry.node]), [
    [ToolOutputStore.node, outputStore],
  ]),
)
const identity = {
  agent: AgentV2.ID.make("maestro"),
  assistantMessageID: SessionMessage.ID.make("msg_registry"),
}
const sessionID = SessionV2.ID.make("ses_registry")
const call = (name: string, id = `call-${name}`): ToolRegistry.ExecuteInput => ({
  sessionID,
  ...identity,
  call: { type: "tool-call", id, name, input: { text: name } },
})

const make = (permission?: string, description = "Echo text") => {
  const tool = Tool.make({
    description,
    input: Schema.Struct({ text: Schema.String }),
    output: Schema.Struct({ text: Schema.String }),
    execute: ({ text }) => Effect.succeed({ text }),
    toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
  })
  return permission ? Tool.withPermission(tool, permission) : tool
}

const withNativeRegistry = testEffect(
  AppNodeBuilder.build(LayerNode.group([ToolRegistry.nativeNode, Database.node]), [
    [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
    [Location.node, Layer.succeed(Location.Service, CapabilityPolicyFixture.placement)],
  ]),
)

describe("ToolRegistry", () => {
  withNativeRegistry.effect("captures persisted session provenance only inside the executing tool", () =>
    Effect.gen(function* () {
      yield* Harness.setup
      const registry = yield* ToolRegistry.Service
      yield* registry.register({
        observe_provenance: Tool.make({
          description: "Observe the executing invocation",
          input: Schema.Struct({}),
          output: Schema.Unknown,
          execute: () => Effect.gen(function* () {
            const current = yield* ProcessProvenance.Current
            const readOwner = yield* ProcessProvenance.Owner
            return current ? { ...current, owner: yield* readOwner } : null
          }),
        }),
      })
      expect(yield* ProcessProvenance.Current).toBeUndefined()
      const unknown = yield* settleTool(registry, call("observe_provenance", "call-provenance-unknown"))
      expect(unknown.output?.structured).toMatchObject({ owner: "", sessionID })
      const settlement = yield* settleTool(registry, {
        ...call("observe_provenance", "call-provenance"),
        sessionID: runnerSessionID,
      })
      expect(settlement.output?.structured).toEqual({
        owner: "test",
        sessionID: runnerSessionID,
        agentID: identity.agent,
        assistantMessageID: identity.assistantMessageID,
        tool: "observe_provenance",
        callID: "call-provenance",
      })
      expect(yield* ProcessProvenance.Current).toBeUndefined()
    }),
  )
  it.effect("filters disabled tools with edit aliases and ordered wildcard precedence", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      yield* service.register({
        question: make(),
        bash: make(),
        edit: make("edit"),
        write: make("edit"),
        apply_patch: make("edit"),
      })
      const names = (rules: Parameters<ToolRegistry.Interface["materialize"]>[0]) =>
        toolDefinitions(service, rules).pipe(Effect.map((definitions) => definitions.map((tool) => tool.name)))

      expect(yield* names([{ action: "question", resource: "*", effect: "deny" }])).toEqual([
        "bash",
        "edit",
        "write",
        "apply_patch",
      ])
      expect(
        yield* names([
          { action: "*", resource: "*", effect: "deny" },
          { action: "question", resource: "private", effect: "allow" },
        ]),
      ).toEqual(["question"])
      expect(
        yield* names([
          { action: "question", resource: "private", effect: "allow" },
          { action: "*", resource: "*", effect: "deny" },
        ]),
      ).toEqual([])
      expect(yield* names([{ action: "edit", resource: "*", effect: "deny" }])).toEqual(["question", "bash"])
    }),
  )

  it.effect("keeps permission decoration isolated between registrations", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      const shared = make()
      yield* service.register({ first: shared })
      yield* service.register({ second: Tool.withPermission(shared, "edit") })
      Tool.withPermission(shared, "question")

      expect(
        (yield* toolDefinitions(service, [{ action: "edit", resource: "*", effect: "deny" }])).map(
          (definition) => definition.name,
        ),
      ).toEqual(["first"])
    }),
  )

  it.effect("reuses model definitions across provider turns", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      yield* service.register({ echo: make() })
      const first = yield* toolDefinitions(service)
      const second = yield* toolDefinitions(service)

      expect(second[0]).toBe(first[0])
    }),
  )

  it.effect("removes a scoped registration", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      const scope = yield* Scope.make()
      yield* service.register({ echo: make() }).pipe(Scope.provide(scope))
      expect((yield* toolDefinitions(service)).map((tool) => tool.name)).toEqual(["echo"])
      yield* Scope.close(scope, Exit.void)
      expect(yield* toolDefinitions(service)).toEqual([])
    }),
  )

  it.effect("preserves an interrupted registration until its scope closes", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      const scope = yield* Scope.make()
      const registered = yield* Deferred.make<void>()
      const fiber = yield* service
        .register({ echo: make() })
        .pipe(
          Effect.andThen(Deferred.succeed(registered, undefined)),
          Effect.andThen(Effect.never),
          Scope.provide(scope),
          Effect.forkChild,
        )
      yield* Deferred.await(registered)
      yield* Fiber.interrupt(fiber)

      expect((yield* toolDefinitions(service)).map((tool) => tool.name)).toEqual(["echo"])
      yield* Scope.close(scope, Exit.void)
      expect(yield* toolDefinitions(service)).toEqual([])
    }),
  )

  it.effect("returns model errors without swallowing interruption or defects", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      yield* service.register({
        failed: Tool.make({
          description: "Failed",
          input: Schema.Struct({}),
          output: Schema.Struct({ ok: Schema.Boolean }),
          execute: () => Effect.fail(new Tool.Failure({ message: "Denied" })),
        }),
      })
      expect(
        yield* executeTool(service, {
          sessionID,
          ...identity,
          call: { type: "tool-call", id: "failed", name: "failed", input: {} },
        }),
      ).toEqual({ type: "error", value: "Denied" })
      expect(
        yield* executeTool(service, {
          sessionID,
          ...identity,
          call: { type: "tool-call", id: "missing", name: "missing", input: {} },
        }),
      ).toEqual({ type: "error", value: "Unknown tool: missing" })

      yield* service.register({
        defect: Tool.make({
          description: "Defect",
          input: Schema.Struct({}),
          output: Schema.Struct({}),
          execute: () => Effect.die("unexpected executor defect"),
        }),
      })
      expect(
        yield* service.materialize().pipe(
          Effect.flatMap((materialized) =>
            materialized.settle({
              sessionID,
              ...identity,
              call: { type: "tool-call", id: "defect", name: "defect", input: {} },
            }),
          ),
          Effect.catchDefect(Effect.succeed),
        ),
      ).toBe("unexpected executor defect")
    }),
  )

  it.effect("propagates retention failures through settlement", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      yield* service.register({ echo: make() })
      const materialized = yield* service.materialize()
      const exit = yield* materialized.settle(call("echo", "call-retention-failure")).pipe(Effect.exit)

      expect(Exit.isFailure(exit)).toBe(true)
      if (Exit.isFailure(exit)) expect(Option.getOrUndefined(Cause.findErrorOption(exit.cause))).toBe(retentionFailure)
      expect(retentionFailure.message).toBe("Failed to write tool output: disk full")
    }),
  )

  it.effect("exposes settlement only through materialization", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      expect("definitions" in service).toBe(false)
      expect("execute" in service).toBe(false)
      expect("settle" in service).toBe(false)
      expect(typeof service.materialize).toBe("function")
    }),
  )

  it.effect("passes complete invocation identity to the canonical handler", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      const contexts: Tool.Context[] = []
      yield* service.register({
        context: Tool.make({
          description: "Context",
          input: Schema.Struct({}),
          output: Schema.Struct({ ok: Schema.Boolean }),
          execute: (_, context) => Effect.sync(() => contexts.push(context)).pipe(Effect.as({ ok: true })),
        }),
      })
      yield* executeTool(service, {
        sessionID,
        ...identity,
        call: { type: "tool-call", id: "call-context", name: "context", input: {} },
      })
      expect(contexts).toEqual([{ sessionID, ...identity, toolCallID: "call-context" }])
    }),
  )

  it.effect("encodes output and applies generic settlement bounding", () =>
    Effect.gen(function* () {
      bounds.length = 0
      const service = yield* ToolRegistry.Service
      yield* service.register({ bounded: make() })
      const settlement = yield* settleTool(service, {
        sessionID,
        ...identity,
        call: { type: "tool-call", id: "call-bounded", name: "bounded", input: { text: "complete" } },
      })
      expect(settlement).toMatchObject({
        result: { type: "text" },
        output: { structured: {}, content: [{ type: "text" }] },
        outputPaths: ["/managed/generic"],
      })
      if (settlement.result.type !== "text") throw new Error("Expected bounded text settlement")
      const value = settlement.result.value
      if (typeof value !== "string") throw new Error("Expected bounded text value")
      expect(value).toContain("bounded reference")
      expect(value).toContain("/managed/generic")
      expect(value).toContain("Context pressure:")
      expect(Buffer.byteLength(value)).toBeLessThanOrEqual(50_000)
      expect(settlement.output?.content[0]).toEqual({ type: "text", text: value })
      expect(bounds).toHaveLength(1)
    }),
  )

  it.effect("enforces transformed codecs at execution and projection boundaries", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      const executed: string[] = []
      const Transformed = Schema.Boolean.pipe(
        Schema.decodeTo(Schema.String, {
          decode: SchemaGetter.transform((value) => (value ? "yes" : "no")),
          encode: SchemaGetter.transform((value) => value === "yes"),
        }),
      )
      yield* service.register({
        transformed: Tool.make({
          description: "Transform values",
          input: Schema.Struct({ value: Transformed }),
          output: Schema.Struct({ value: Transformed }),
          execute: ({ value }) => Effect.sync(() => executed.push(value)).pipe(Effect.as({ value })),
          toModelOutput: ({ output }) => [{ type: "text", text: String(output.value) }],
        }),
      })

      expect(
        yield* executeTool(service, {
          sessionID,
          ...identity,
          call: { type: "tool-call", id: "transformed", name: "transformed", input: { value: true } },
        }),
      ).toEqual({ type: "text", value: "true" })
      expect(executed).toEqual(["yes"])
      expect(
        yield* executeTool(service, {
          sessionID,
          ...identity,
          call: { type: "tool-call", id: "invalid-input", name: "transformed", input: { value: "yes" } },
        }),
      ).toMatchObject({ type: "error", value: expect.stringContaining("Invalid tool input") })
      expect(executed).toEqual(["yes"])

      yield* service.register({
        invalid_output: Tool.make({
          description: "Return invalid output",
          input: Schema.Struct({}),
          output: Schema.Struct({
            value: Schema.Boolean.pipe(
              Schema.decodeTo(Schema.String, {
                decode: SchemaGetter.transform((value) => String(value)),
                encode: SchemaGetter.transformOrFail((value) =>
                  value === "valid"
                    ? Effect.succeed(true)
                    : Effect.fail(new SchemaIssue.InvalidValue(Option.some(value), { message: "invalid output" })),
                ),
              }),
            ),
          }),
          execute: () => Effect.succeed({ value: "invalid" }),
        }),
      })
      expect(
        yield* executeTool(service, {
          sessionID,
          ...identity,
          call: { type: "tool-call", id: "invalid-output", name: "invalid_output", input: {} },
        }),
      ).toMatchObject({ type: "error", value: expect.stringContaining("invalid value for its output schema") })
    }),
  )

  it.effect("executes the unchanged registration advertised for a provider turn", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      yield* service.register({ echo: make() })
      const materialized = yield* service.materialize()

      expect((yield* materialized.settle(call("echo"))).result).toEqual({ type: "text", value: "echo" })
    }),
  )

  it.effect("rejects a call when its advertised registration was removed", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      const scope = yield* Scope.make()
      yield* service.register({ echo: make() }).pipe(Scope.provide(scope))
      const materialized = yield* service.materialize()
      yield* Scope.close(scope, Exit.void)

      expect((yield* materialized.settle(call("echo"))).result).toEqual({
        type: "error",
        value: "Stale tool call: echo",
      })
    }),
  )

  it.effect("rejects only the replaced name from a multi-tool provider turn", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      yield* service.register({ first: make(), second: make() })
      const materialized = yield* service.materialize()
      yield* service.register({ first: make() })

      expect((yield* materialized.settle(call("first"))).result).toEqual({
        type: "error",
        value: "Stale tool call: first",
      })
      expect((yield* materialized.settle(call("second"))).result).toEqual({ type: "text", value: "second" })
    }),
  )

  it.effect("treats revealing a previous overlay as stale", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      yield* service.register({ echo: make() })
      const overlay = yield* Scope.make()
      yield* service.register({ echo: make() }).pipe(Scope.provide(overlay))
      const materialized = yield* service.materialize()
      yield* Scope.close(overlay, Exit.void)

      expect((yield* materialized.settle(call("echo"))).result).toEqual({
        type: "error",
        value: "Stale tool call: echo",
      })
    }),
  )

  integrated.effect("rejects an application call after a Location override is registered", () =>
    Effect.gen(function* () {
      const applications = yield* ApplicationTools.Service
      const service = yield* ToolRegistry.Service
      yield* applications.register({ echo: make() })
      const materialized = yield* service.materialize()
      yield* service.register({ echo: make() })

      expect((yield* materialized.settle(call("echo"))).result).toEqual({
        type: "error",
        value: "Stale tool call: echo",
      })
    }),
  )

  integrated.effect("rejects a Location call after removal reveals an application registration", () =>
    Effect.gen(function* () {
      const applications = yield* ApplicationTools.Service
      const service = yield* ToolRegistry.Service
      yield* applications.register({ echo: make() })
      const scope = yield* Scope.make()
      yield* service.register({ echo: make() }).pipe(Scope.provide(scope))
      const materialized = yield* service.materialize()
      yield* Scope.close(scope, Exit.void)

      expect((yield* materialized.settle(call("echo"))).result).toEqual({
        type: "error",
        value: "Stale tool call: echo",
      })
    }),
  )

  it.effect("keeps captured execution running after registration mutation", () =>
    Effect.gen(function* () {
      const service = yield* ToolRegistry.Service
      const started = yield* Deferred.make<void>()
      const release = yield* Deferred.make<void>()
      const scope = yield* Scope.make()
      yield* service
        .register({
          echo: Tool.make({
            description: "Echo text",
            input: Schema.Struct({ text: Schema.String }),
            output: Schema.Struct({ text: Schema.String }),
            execute: ({ text }) =>
              Deferred.succeed(started, undefined).pipe(Effect.andThen(Deferred.await(release)), Effect.as({ text })),
            toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
          }),
        })
        .pipe(Scope.provide(scope))
      const materialized = yield* service.materialize()
      const settlement = yield* materialized.settle(call("echo")).pipe(Effect.forkChild)
      yield* Deferred.await(started)
      yield* Scope.close(scope, Exit.void)
      yield* service.register({ echo: make() })
      yield* Deferred.succeed(release, undefined)

      expect(yield* Fiber.join(settlement)).toMatchObject({ result: { type: "text", value: "echo" } })
    }),
  )
})

// A scoped Session (SessionScope) on either engine: the runner's `settle` and `authorize` are where Orchestra
// executes or decides every call, so the tool allow-list and the call budget hold the same on both.
const scope: SessionScope.Scope = {
  skills: { entry: "lucy-review", allow: [] },
  tools: ["echo", "read"],
  budgets: { loads: 0, toolCalls: 2 },
}
const requests: LLMRequest[] = []
let responses: LLMEvent[][] = []
const toolCallTurn = (...calls: ReadonlyArray<readonly [string, string]>) => [
  LLMEvent.stepStart({ index: 0 }),
  ...calls.map(([id, name]) => LLMEvent.toolCall({ id, name, input: { text: id } })),
  LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }),
  LLMEvent.finish({ reason: "tool-calls" }),
]
const finalTurn = [
  LLMEvent.stepStart({ index: 0 }),
  LLMEvent.textStart({ id: "final" }),
  LLMEvent.textDelta({ id: "final", text: "Done" }),
  LLMEvent.textEnd({ id: "final" }),
  LLMEvent.stepFinish({ index: 0, reason: "stop" }),
  LLMEvent.finish({ reason: "stop" }),
]
const runnerShared = {
  client: Layer.succeed(
    LLMClient.Service,
    LLMClient.Service.of({
      prepare: () => Effect.die("unused"),
      generate: () => Effect.die("unused"),
      stream: ((request: LLMRequest) => {
        requests.push(request)
        return Stream.fromIterable(responses.shift() ?? finalTurn)
      }) as unknown as LLMClientShape["stream"],
    }),
  ),
  models: SessionRunnerModel.layerWith(() => Effect.succeed(Model.make({ id: "fake-model", provider: "fake", route }))),
  echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({ echo: make(), other: make() }))),
  systemContext: Harness.systemContextLayer,
  skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
}
const native = Harness.make(runnerShared)

// A stand-in for the Claude Code host: it calls Orchestra tools through `execute` and its own built-ins through
// `authorize`, as the real host does, and records what the runner offered it.
const hosted: { tools: string[][]; scopes: unknown[]; settled: unknown[]; refused: unknown[] } = { tools: [], scopes: [], settled: [], refused: [] }
const engine: ExecutionHost.Interface = {
  id: "claude-code",
  stateKey: "claudeCode",
  describeModel: () => Effect.succeed({ status: "ready" as const }),
  stream: (turn) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const completed: LLMEvent[] = []
        hosted.tools.push(turn.tools.map((tool) => tool.name))
        hosted.scopes.push(turn.scope)
        for (const [id, name] of [["h1", "echo"], ["h2", "other"]] as const)
          hosted.settled.push((yield* turn.execute({ id, name, input: { text: id } })).result)
        for (const [id, tool] of [["h3", "grep"], ["h4", "read"], ["h5", "read"]] as const) {
          const decision = yield* turn
            .authorize({ callID: id, tool, action: tool, resources: ["*"], safety: { tool, args: {} } })
            .pipe(Effect.result)
          if (decision._tag === "Failure") {
            hosted.refused.push("feedback" in decision.failure ? decision.failure.feedback : decision.failure._tag)
            continue
          }
          hosted.refused.push("allowed")
          // A scripted built-in reports its result as the real engine does. Authorization alone is not a receipt.
          completed.push(
            LLMEvent.toolCall({ id, name: tool, input: {}, providerExecuted: true }),
            LLMEvent.toolResult({ id, name: tool, result: { type: "text", value: "Scripted built-in completed" } }),
          )
        }
        return Stream.make(LLMEvent.stepStart({ index: 0 }), ...completed, LLMEvent.stepFinish({ index: 0, reason: "stop" }))
      }),
    ),
}
const claude = Harness.make({
  ...runnerShared,
  permissions: Layer.mock(PermissionV2.Service, { authorize: () => Effect.void }),
  hosts: Layer.succeed(ExecutionHost.Service, ExecutionHost.of([engine])),
})

const narrowed = Effect.gen(function* () {
  requests.length = 0
  yield* Harness.setup
  const store = yield* SessionStore.Service
  yield* store.narrow(runnerSessionID, scope)
  return store
})

describe("SessionRunner with a scoped Session", () => {
  claude.effect("an unscoped hosted terminal turn refuses built-ins before permission or tool charging", () =>
    Effect.gen(function* () {
      yield* Harness.setup
      hosted.tools.length = 0
      hosted.scopes.length = 0
      hosted.settled.length = 0
      hosted.refused.length = 0
      const agents = yield* AgentV2.Service
      yield* agents.transform((draft) => draft.update(AgentV2.defaultID, (agent) => {
        agent.engine = "claude-code"
        agent.mode = "primary"
        agent.steps = 1
      }))
      const session = yield* SessionV2.Service
      yield* session.prompt({ sessionID: runnerSessionID, prompt: Prompt.make({ text: "Finish" }), resume: false })
      yield* session.resume(runnerSessionID)
      expect(hosted.tools).toEqual([[]])
      expect(hosted.scopes).toEqual([undefined])
      expect(hosted.settled).toEqual([
        { type: "error", value: "Tools are disabled after the maximum agent steps" },
        { type: "error", value: "Tools are disabled after the maximum agent steps" },
      ])
      expect(hosted.refused).toEqual(["ToolSafety.Denied", "ToolSafety.Denied", "ToolSafety.Denied"])
      const store = yield* SessionStore.Service
      expect(yield* store.scope(runnerSessionID)).toBeUndefined()
      hosted.tools.length = 0
      hosted.scopes.length = 0
      hosted.settled.length = 0
      hosted.refused.length = 0
    }),
  )

  native.effect("advertises only scoped tools, refuses the rest, and makes the turn after the budget its last", () =>
    Effect.gen(function* () {
      const store = yield* narrowed
      responses = [toolCallTurn(["c1", "echo"], ["c2", "other"]), toolCallTurn(["c3", "echo"], ["c4", "echo"])]
      const session = yield* SessionV2.Service
      yield* session.prompt({ sessionID: runnerSessionID, prompt: Prompt.make({ text: "Review" }), resume: false })
      yield* session.resume(runnerSessionID)

      expect(requests[0]?.tools.map((tool) => tool.name)).toEqual(["echo"])
      // Two calls admitted; c2 is off the scope and one of the concurrent c3 and c4 is past the budget, so the third
      // turn is the last.
      expect(requests).toHaveLength(3)
      expect(requests[2]?.tools).toEqual([])
      expect(requests[2]?.toolChoice).toMatchObject({ type: "none" })
      const results = (yield* session.context(runnerSessionID)).flatMap((message) =>
        message.type === "assistant"
          ? message.content.flatMap((part) => (part.type === "tool" ? [{ id: part.id, state: part.state.status }] : []))
          : [],
      )
      expect(results.slice(0, 2)).toEqual([
        { id: "c1", state: "completed" },
        { id: "c2", state: "error" },
      ])
      expect(results.slice(2).map((result) => result.state).toSorted()).toEqual(["completed", "error"])
      expect(yield* store.scope(runnerSessionID)).toMatchObject({
        toolCalls: 2,
        deviations: [
          { kind: "tool-outside-scope", name: "other", detail: "The tool other is outside this Session's scope." },
          { kind: "tool-budget", name: "echo" },
        ],
      })
    }),
  )

  native.effect("leaves an unscoped Session as it was", () =>
    Effect.gen(function* () {
      requests.length = 0
      yield* Harness.setup
      responses = [toolCallTurn(["u1", "other"])]
      const session = yield* SessionV2.Service
      yield* session.prompt({ sessionID: runnerSessionID, prompt: Prompt.make({ text: "Work" }), resume: false })
      yield* session.resume(runnerSessionID)

      expect(requests[0]?.tools.map((tool) => tool.name).toSorted()).toEqual(["echo", "other"])
      expect(requests).toHaveLength(2)
      expect(requests[1]?.toolChoice).toBeUndefined()
      const store = yield* SessionStore.Service
      expect(yield* store.scope(runnerSessionID)).toBeUndefined()
    }),
  )

  claude.effect("holds the same scope for a hosted engine's Orchestra tools and its own built-ins", () =>
    Effect.gen(function* () {
      const store = yield* narrowed
      const agents = yield* AgentV2.Service
      yield* agents.transform((draft) =>
        draft.update(AgentV2.defaultID, (agent) => {
          agent.engine = "claude-code"
          agent.mode = "primary"
        }),
      )
      const session = yield* SessionV2.Service
      yield* session.prompt({ sessionID: runnerSessionID, prompt: Prompt.make({ text: "Review" }), resume: false })
      yield* session.resume(runnerSessionID)

      expect(hosted.tools[0]).toEqual(["echo"])
      expect(hosted.scopes[0]).toEqual(scope)
      expect(hosted.settled).toEqual([
        { type: "text", value: "h1" },
        { type: "error", value: "The tool other is outside this Session's scope." },
      ])
      expect(hosted.refused).toEqual([
        "The tool grep is outside this Session's scope.",
        "allowed",
        "This Session's tool call budget (2) is spent. Finish in your next reply without tools.",
      ])
      const database = yield* Database.Service
      const recovery = yield* SessionRecovery.status(database.db, runnerSessionID)
      expect(recovery.state).toBe("idle")
      expect(recovery.attempt?.tools.find((tool) => tool.callID === "h4")).toEqual({
        callID: "h4", name: "read", executor: "host", outcome: "succeeded", source: "runtime",
      })
      expect(yield* store.scope(runnerSessionID)).toMatchObject({
        toolCalls: 2,
        deviations: [
          { kind: "tool-outside-scope", name: "other" },
          { kind: "tool-outside-scope", name: "grep" },
          { kind: "tool-budget", name: "read" },
        ],
      })
    }),
  )
})

const inventory = [
  "skill", "task", "read", "grep", "apply_patch", "bash", "board_read", "board_issue", "board_project",
  "maestro_request_review", "maestro_read_review_evidence", "document_edit", "sheet_read", "sheet_edit",
]
const wide = Object.fromEntries(inventory.map((id) => [id, make()]))
const surface = (view: ToolRegistry.Materialization) => view.definitions.map((tool) => tool.name)
const navigate = (view: ToolRegistry.Materialization, path: string) => view.settle({
  ...call(ToolDiscovery.name),
  call: { type: "tool-call", name: ToolDiscovery.name, id: "open-" + path, input: { path } },
})

describe("seat tool discovery", () => {
  it.effect("budgets a custom seat against the admitted catalog and restores the full history without granting a tool", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const detail = "Consulta o inventário do armazém; lista quantidades por produto."
      yield* registry.register({ ...wide, extension_inventory: make(undefined, detail), extension_denied: make(undefined, detail),
        extension_deferred: Tool.withOnDemand(make(undefined, detail)) })
      const actualMcp = yield* registry.registerMcp({ kind: "provided", name: "budget", key: "catalog" }, "stock_snapshot", () => make(undefined, detail))
      const cursor = ToolDiscovery.create()
      const budget = ContextBudget.plan([SessionMessage.User.make({ id: SessionMessage.ID.make("msg_stock"), type: "user",
        text: "Consultar o inventário do armazém", time: { created: DateTime.makeUnsafe(0) } })], 4)
      expect(budget.terms.has(actualMcp)).toBe(false)
      const project = () => registry.materialize([{ action: "extension_denied", resource: "*", effect: "deny" }], {
        discovery: { seat: "installed-seat", cursor, accepts: () => true, instructions: false, budget },
      })
      const change = yield* registry.materialize([], { discovery: { seat: "installed-seat", cursor: ToolDiscovery.create(),
        accepts: () => true, budget: { ...budget, terms: new Set(["change"]) } } })
      expect(surface(change)).toContain("apply_patch")
      const first = yield* project()
      expect(surface(first)).toContain("extension_inventory")
      expect(surface(first)).toContain(actualMcp)
      const label = yield* registry.materialize([], { discovery: { seat: "installed-seat", cursor: ToolDiscovery.create(),
        accepts: () => true, budget: { ...budget, terms: new Set(["stock_snapshot"]) } } })
      expect(surface(label)).toContain(actualMcp)
      expect(surface(first).filter((id) => id !== "discover_tools").length).toBeLessThanOrEqual(5)
      expect(surface(first)).not.toContain("extension_denied")
      expect(surface(first)).not.toContain("extension_deferred")
      expect((yield* navigate(first, "/instructions")).result.type).toBe("error")
      expect((yield* navigate(first, "extension_deferred")).result.type).toBe("error")
      expect((yield* navigate(first, "extension_denied")).result.type).toBe("error")
      expect(cursor.projecting()).toBe(true)
      const receipt = yield* navigate(first, "/history")
      expect(receipt.output?.structured).toMatchObject({ notice: expect.stringContaining("current window") })
      const full = yield* project()
      expect(cursor.projecting()).toBe(false)
      expect(full.definition("extension_denied")).toBeUndefined()
      yield* full.settle(call("read"))
      yield* project()
      expect(cursor.projecting()).toBe(true)
      yield* navigate(yield* project(), "/content/sheets")
      const chosen = yield* project()
      expect(surface(chosen)).toContain("sheet_read")
      expect(surface(chosen)).toContain("sheet_edit")
      expect(chosen.definition("sheet_edit")).toBe(first.definition("sheet_edit"))
    }),
  )

  it.effect("a wide explicit group gets one full action and can then be reprioritized without stranding a member", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const flow = ["board_move", "board_request_move", "board_steps", "board_queue", "board_dequeue", "board_bundle"]
      yield* registry.register({ ...wide, ...Object.fromEntries(flow.map((name) => [name, make()])) })
      const cursor = ToolDiscovery.create()
      const budget = ContextBudget.plan([], 3)
      const project = () => registry.materialize([], { discovery: { seat: "maestro", cursor, accepts: () => true, instructions: true, budget } })
      yield* navigate(yield* project(), "/board/flow")
      const group = yield* project()
      expect(surface(group).filter((name) => name !== "discover_tools").toSorted()).toEqual(flow.toSorted())
      yield* group.settle(call("board_move"))
      const after = yield* project()
      expect(surface(after)).toContain("board_move")
      expect(surface(after)).toContain("skill")
      expect(surface(after)).not.toContain("board_bundle")
      yield* navigate(after, "board_bundle")
      expect(surface(yield* project())).toContain("board_bundle")
      expect(cursor.instructionNames()).toContain("board_bundle")
      cursor.reset()
      expect(cursor.instructionNames()).toBeUndefined()
    }),
  )

  it.effect("opening full instructions preserves wide explicit groups and admits the original loader even at a tiny target", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const flow = ["board_move", "board_request_move", "board_steps", "board_queue", "board_dequeue", "board_bundle"]
      yield* registry.register({ ...wide, ...Object.fromEntries(flow.map((name) => [name, make()])) })
      const cursor = ToolDiscovery.create()
      const budget = ContextBudget.plan([], 3, { input: 0 })
      const project = (denySkill = false) => registry.materialize(denySkill ? [{ action: "skill", resource: "*", effect: "deny" }] : [], {
        discovery: { seat: "maestro", cursor, instructions: true, accepts: () => true, budget },
      })
      const first = yield* project()
      expect(surface(first)).toEqual([ToolDiscovery.name])
      const original = first.definition("skill")
      expect(original).toBeDefined()
      expect((yield* navigate(first, "/board/flow")).result.type).not.toBe("error")
      const group = yield* project()
      expect(surface(group).filter((name) => name !== ToolDiscovery.name).toSorted()).toEqual(flow.toSorted())
      expect((yield* navigate(group, "/instructions")).result.type).not.toBe("error")
      const expanded = yield* project()
      expect(cursor.guidance()).toBe("expanded")
      expect(surface(expanded).filter((name) => name !== ToolDiscovery.name).toSorted()).toEqual([...flow, "skill"].toSorted())
      expect(expanded.definitions.find((tool) => tool.name === "skill")).toBe(original)
      const denied = yield* project(true)
      expect(surface(denied).filter((name) => name !== ToolDiscovery.name).toSorted()).toEqual(flow.toSorted())
      expect(denied.definition("skill")).toBeUndefined()
      yield* registry.register({ skill: Tool.withOnDemand(make()) })
      const deferred = yield* project()
      expect(surface(deferred)).not.toContain("skill")
    }),
  )

  it.effect("native skill intent and an observed Maestro load favor the next admitted dependency without displacing natural MCP intent", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const distractors = Array.from({ length: 7 }, (_, i) => "board_project_review_" + i)
      yield* registry.register({ ...wide, ...Object.fromEntries(distractors.map((name) => [name, make()])) })
      const mcp = yield* registry.registerMcp({ kind: "provided", name: "budget", key: "native" }, "inventory_snapshot",
        () => make(undefined, "Warehouse inventory stock quantities"))
      const budget = ContextBudget.plan([SessionMessage.User.make({ id: SessionMessage.ID.make("msg_intent_native"), type: "user",
        text: "Load review-procedure for board project review and warehouse inventory", time: { created: DateTime.makeUnsafe(0) } })], 4)
      const cursor = ToolDiscovery.create()
      const project = (deny?: string) => registry.materialize(deny ? [{ action: deny, resource: "*", effect: "deny" }] : [], {
        discovery: { seat: "maestro", cursor, instructions: true, accepts: () => true, budget },
      })
      const first = yield* project()
      expect(cursor.guidance()).toBe("initial")
      expect(surface(first)).toContain("skill")
      expect(surface(first)).toContain(mcp)
      expect(surface(first).filter((name) => name !== ToolDiscovery.name).length).toBeLessThanOrEqual(5)
      expect((yield* first.settle(call("skill"))).result.type).not.toBe("error")
      const following = yield* project()
      expect(cursor.guidance()).toBe("working")
      expect(surface(following)).toContain("board_read")
      expect(surface(following)).toContain(mcp)
      expect(surface(yield* project("board_read"))).not.toContain("board_read")
      expect((yield* navigate(yield* project(), "task")).result.type).not.toBe("error")
      const dispatch = yield* project()
      expect(surface(dispatch)).toContain("task")
      expect((yield* dispatch.settle(call("task"))).result.type).not.toBe("error")
      expect(cursor.guidance()).toBe("verification")
      const after = yield* project()
      expect(surface(after).filter((name) => name !== ToolDiscovery.name).length).toBeLessThanOrEqual(5)
      cursor.reset()
      expect(surface(yield* project("skill"))).not.toContain("skill")
    }),
  )

  it.effect("opens instructions without granting tools, retaining phase only within the current seat and input", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      yield* registry.register(wide)
      const cursor = ToolDiscovery.create()
      const project = (seat = "maestro", instructions = true) =>
        registry.materialize([], { discovery: { seat, cursor, instructions, accepts: (id) => id !== "sheet_edit" } })
      const custom = yield* project("maestro", false)
      expect((yield* navigate(custom, "/instructions")).result.type).toBe("error")
      expect(cursor.guidance()).toBeUndefined()
      const first = yield* project()
      expect(cursor.guidance()).toBe("initial")
      expect((yield* navigate(first, "/instructions/other")).result.type).toBe("error")
      expect(cursor.guidance()).toBe("initial")
      yield* navigate(first, "sheet_read")
      const focused = yield* project()
      expect(cursor.guidance()).toBe("working")
      yield* navigate(focused, "/instructions")
      const detailed = yield* project()
      expect(surface(detailed)).toEqual(surface(focused))
      expect(surface(detailed)).not.toContain("sheet_edit")
      expect(cursor.guidance()).toBe("expanded")
      yield* detailed.settle(call("task"))
      const verify = yield* project()
      expect(cursor.guidance()).toBe("verification")
      yield* verify.settle(call("maestro_request_review"))
      expect(cursor.guidance()).toBe("decision")
      const backend = yield* project("backend")
      expect(cursor.guidance()).toBe("initial")
      yield* backend.settle(call("read"))
      expect(cursor.guidance()).toBe("working")
      yield* backend.settle(call("bash"))
      expect(cursor.guidance()).toBe("verification")
      cursor.reset()
      expect(cursor.guidance()).toBeUndefined()
    }))

  it.effect("walks every eligible branch, including large extension catalogs, without opening deferred or denied tools", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      // Ordinary extensions must not claim the reserved MCP namespace.
      const ids = Array.from({ length: 81 }, (_, i) => "extension_example_" + i)
      yield* registry.register({
        ...wide,
        ...Object.fromEntries(ids.map((id) => [id, make()])),
        reserved: Tool.withOnDemand(make()),
        secret: Tool.withPermission(make(), "private"),
        outside: make(),
      })
      const discovery = { seat: "maestro", cursor: ToolDiscovery.create(), accepts: (id: string) => id !== "outside" }
      const project = () => registry.materialize([{ action: "private", resource: "*", effect: "deny" }], { discovery })
      const first = yield* project()
      expect(surface(first).toSorted()).toEqual(["board_issue", "board_project", "board_read", "discover_tools", "skill", "task"])
      expect(first.definition("reserved")).toBeDefined()
      expect(first.definition("secret")).toBeUndefined()
      for (const invalid of ["secret", "outside", "reserved", "/../", "constructor", "extension_example_999"]) {
        expect((yield* navigate(first, invalid)).result.type).toBe("error")
      }
      const pending = ["/"]
      const leaves: string[] = []
      while (pending.length) {
        const before = yield* project()
        const result = yield* navigate(before, pending.shift()!)
        expect(result.result.type).not.toBe("error")
        const page = result.output?.structured as { children: string[]; tools: string[] }
        pending.push(...page.children)
        expect(page.tools.length).toBeLessThanOrEqual(8)
        const after = yield* project()
        for (const id of page.tools) {
          leaves.push(id)
          expect(surface(after)).toContain(id)
          expect(after.definition(id)).toBe(first.definition(id))
        }
      }
      expect(leaves.toSorted()).toEqual([...inventory, ...ids].toSorted())
    }),
  )

  it.effect("keeps parallel opens together, replaces focus, and forgets revoked, rebound or cross-seat selections", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      yield* registry.register(wide)
      const cursor = ToolDiscovery.create()
      const project = (seat = "maestro", deny = "") =>
        registry.materialize([], { discovery: { seat, cursor, accepts: (id) => id !== deny } })
      const first = yield* project()
      yield* Effect.all([navigate(first, "document_edit"), navigate(first, "sheet_edit")], { concurrency: "unbounded" })
      const next = yield* project()
      expect(surface(next)).toContain("document_edit")
      expect(surface(next)).toContain("sheet_edit")
      expect(surface(yield* project("maestro", "sheet_edit"))).not.toContain("sheet_edit")
      expect(surface(yield* project())).not.toContain("sheet_edit")
      const before = yield* project()
      yield* registry.register({ document_edit: make() })
      expect((yield* before.settle(call("document_edit"))).result.type).toBe("error")
      expect(surface(yield* project())).not.toContain("document_edit")
      yield* navigate(yield* project(), "/content/sheets")
      expect(surface(yield* project())).toContain("sheet_edit")
      yield* navigate(yield* project(), "/review/decision")
      expect(surface(yield* project())).not.toContain("sheet_edit")
      expect(surface(yield* project("backend")).toSorted()).toEqual(["apply_patch", "bash", "discover_tools", "grep", "read", "skill"])
      expect(surface(yield* project())).not.toContain("maestro_request_review")
      const dispatch = yield* project()
      yield* dispatch.settle(call("task"))
      expect(surface(yield* project())).toContain("maestro_request_review")
      cursor.reset()
      expect(surface(yield* project())).not.toContain("maestro_request_review")
    }),
  )

  it.effect("preserves exact projections, tool denies and live registration precedence", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      yield* registry.register(wide)
      const discovery = { seat: "maestro", cursor: ToolDiscovery.create(), accepts: () => true }
      const exact = yield* registry.materialize([], { discovery, advertisedNames: ["sheet_read"] })
      expect(surface(exact)).toEqual(["sheet_read"])
      const denied = yield* registry.materialize([{ action: "discover_tools", resource: "*", effect: "deny" }], { discovery })
      expect(surface(denied)).toEqual(inventory)
      const before = yield* registry.materialize([], { discovery })
      yield* registry.register({ discover_tools: make() })
      expect((yield* navigate(before, "sheet_edit")).result.type).toBe("error")
      const after = yield* registry.materialize([], { discovery })
      expect(surface(after)).toEqual([...inventory, "discover_tools"])
      expect(after.definition("discover_tools")?.description).toBe("Echo text")
    }),
  )
})

const browsing = Harness.make({
  ...runnerShared,
  echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register(wide))),
})
const openTurn = (id: string, path: string) => [
  LLMEvent.stepStart({ index: 0 }),
  LLMEvent.toolCall({ id, name: "discover_tools", input: { path } }),
  LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }),
  LLMEvent.finish({ reason: "tool-calls" }),
]
const offered = (i: number) => requests[i]!.tools.map((tool) => tool.name)

browsing.effect("native runner discloses original functions only in the selected branch, then resets on a new prompt", () =>
  Effect.gen(function* () {
    requests.length = 0
    yield* Harness.setup
    responses = [openTurn("root", "/content"), openTurn("group", "/content/sheets"),
      toolCallTurn(["use", "sheet_edit"]), finalTurn]
    const session = yield* SessionV2.Service
    yield* session.prompt({ sessionID: runnerSessionID, prompt: Prompt.make({ text: "Work" }), resume: false })
    yield* session.resume(runnerSessionID)
    expect(requests).toHaveLength(4)
    expect(offered(0)).toContain("discover_tools")
    expect(offered(1)).not.toContain("sheet_edit")
    expect(offered(2)).toContain("sheet_edit")
    expect(offered(2)).not.toContain("document_edit")
    expect(offered(3)).toContain("sheet_read")
    const messages = yield* session.context(runnerSessionID)
    expect(messages.flatMap((m) => m.type === "assistant" ? m.content.flatMap((part) =>
      part.type === "tool" && part.state.status === "completed" ? [part.name] : []) : []))
      .toEqual(["discover_tools", "discover_tools", "sheet_edit"])
    yield* session.prompt({ sessionID: runnerSessionID, prompt: Prompt.make({ text: "New" }), resume: false })
    yield* session.resume(runnerSessionID)
    expect(offered(4)).toEqual(offered(0))
  }),
)

browsing.effect("charges navigation against an explicitly scoped session and never exposes an off-scope tool", () =>
  Effect.gen(function* () {
    requests.length = 0
    yield* Harness.setup
    const store = yield* SessionStore.Service
    const tools = [...inventory.filter((id) => id !== "document_edit"), "discover_tools"]
    yield* store.narrow(runnerSessionID, { ...scope, tools, budgets: { loads: 1, toolCalls: 3 } })
    responses = [openTurn("refuse", "document_edit"), openTurn("allow", "sheet_read"),
      toolCallTurn(["use", "sheet_read"]), finalTurn]
    const session = yield* SessionV2.Service
    yield* session.prompt({ sessionID: runnerSessionID, prompt: Prompt.make({ text: "Work" }), resume: false })
    yield* session.resume(runnerSessionID)
    expect(offered(0)).toContain("discover_tools")
    expect(offered(1)).not.toContain("sheet_read")
    expect(offered(2)).toContain("sheet_read")
    expect(offered(3)).toEqual([])
    expect(requests.every((r) => r.tools.every((t) => t.name !== "document_edit"))).toBe(true)
    expect((yield* store.scope(runnerSessionID))?.toolCalls).toBe(3)
  }),
)
