import { expect } from "bun:test"
import { LLMClient, LLMEvent, LLMRequest, Message, Model, ToolCallPart, ToolResultPart } from "@orchestra/llm"
import { route, type OpenAIChatBody } from "@orchestra/llm/protocols/openai-chat"
import { DateTime, Effect, Layer, Schema, Scope, Stream, Tracer } from "effect"
import { AgentV2 } from "../src/agent"
import { AgentPrompt } from "../src/agent/prompt"
import { Config } from "../src/config"
import { ConfigCompaction } from "../src/config/compaction"
import { Database } from "../src/database/database"
import { makeLocationNode } from "../src/effect/app-node"
import { EventV2 } from "../src/event"
import { PermissionV2, PermissionSaved } from "../src/permission"
import { Project } from "../src/project"
import { SessionV2 } from "../src/session"
import { SessionCompaction } from "../src/session/compaction"
import { SessionEvent } from "../src/session/event"
import type { FrontierContract } from "../src/session/frontier-contract"
import { SessionInput } from "../src/session/input"
import { SessionMessage } from "../src/session/message"
import { Prompt } from "../src/session/prompt"
import { SessionExecutionToolTable } from "../src/session/recovery.sql"
import { ExecutionHost, SessionRunner } from "../src/session/runner"
import { SessionRunnerModel } from "../src/session/runner/model"
import { VerificationHost } from "../src/session/runner/verification-host"
import { SessionStore } from "../src/session/store"
import { SkillGuidance } from "../src/skill/guidance"
import { SystemContext } from "../src/system-context"
import { ReadTool } from "../src/tool/read"
import { TaskGovernance } from "../src/tool/task-governance"
import { ToolRegistry } from "../src/tool/registry"
import { Tool } from "../src/tool/tool"
import { tmpdir } from "./fixture/tmpdir"
import { Harness, sessionID } from "./session-runner-harness"
import { testEffect } from "./lib/effect"

const it = testEffect(Layer.empty)
const model = Model.make({ id: "frontier-fixture", provider: "fixture",
  route: route.with({ limits: { context: 100_000, input: 80_000, output: 8_000 } }) })
const unknownInput = Model.make({ id: "frontier-unknown-limit", provider: "fixture",
  route: route.with({ limits: { context: 100_000, output: 8_000 } }) })
const done = Harness.fragmentFixture("text", "done", ["done"]).completeEvents
const call = (id: string, name: string, input: Readonly<Record<string, unknown>>) => [
  LLMEvent.stepStart({ index: 0 }), LLMEvent.toolCall({ id, name, input }),
  LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" }),
]
const prefix = "Rivet: records for this active input only;"
const facts = (request: LLMRequest) => request.system.filter((part) => part.text.startsWith(prefix)).map((part) => part.text)
const count = (spans: readonly Tracer.Span[], key: string) => spans.map((span) => span.attributes.get("orchestra.frontier." + key))
const recordTool = "maestro_record_admission"
const tickTool = "frontier_fixture_tick"
const names = Array.from({ length: 12 }, (_, i) => "frontier_fixture_schema_" + i)
const normal = Layer.succeed(Config.Service, Config.Service.of({
  entries: () => Effect.succeed([new Config.Document({ type: "document", info: new Config.Info({
    compaction: new ConfigCompaction.Info({ auto: false }),
  }) })]),
}))
const setFlag = (name: "ORCHESTRA_RIVET_DECISION_CONTEXT" | "ORCHESTRA_FRONTIER", mode: string | undefined) => {
  if (mode === undefined) delete process.env[name]
  else process.env[name] = mode
}
const flag = (mode: string | undefined, legacyMode: string | undefined) => Effect.acquireRelease(
  Effect.sync(() => {
    const before = { mode: process.env.ORCHESTRA_RIVET_DECISION_CONTEXT, legacy: process.env.ORCHESTRA_FRONTIER }
    setFlag("ORCHESTRA_RIVET_DECISION_CONTEXT", mode)
    setFlag("ORCHESTRA_FRONTIER", legacyMode)
    return before
  }),
  (before) => Effect.sync(() => {
    setFlag("ORCHESTRA_RIVET_DECISION_CONTEXT", before.mode)
    setFlag("ORCHESTRA_FRONTIER", before.legacy)
  }),
)

// Compare the physical OpenAI Chat JSON body from the actual runner request,
// without opening a transport or normalizing away tool call IDs or payloads.
const physicalBody = Effect.fnUntraced(function* (request: LLMRequest) {
  const prepared = yield* LLMClient.prepare<OpenAIChatBody>(request).pipe(Effect.orDie)
  const physical = yield* route.prepareTransport(prepared.body, request).pipe(Effect.orDie)
  if (physical.request.body._tag !== "Uint8Array") return yield* Effect.die("fixture serializer did not return bytes")
  return new TextDecoder("utf8", { fatal: true }).decode(physical.request.body.body)
})

type Scenario = {
  readonly mode?: string
  readonly legacyMode?: string
  readonly operation?: "tick" | "record" | "read"
  readonly protection?: "fixed" | "custom" | "scoped" | "verification" | "denied" | "hosted"
  readonly race?: "snapshot" | "permission" | "registry" | "steer" | "flag"
  readonly unknownLimit?: boolean
  readonly checkpoint?: boolean
  readonly noCapability?: boolean
  readonly unmarked?: boolean
  readonly readRace?: "permission" | "steer"
  readonly readFactRace?: "permission" | "steer"
  readonly maskRead?: boolean
  readonly savedOnly?: boolean
  readonly historicSwitch?: boolean
  readonly manyCalls?: boolean
  readonly directory?: string
}
function scenario(options: Scenario) {
  const requests: LLMRequest[] = [], spans: Tracer.Span[] = []
  const observations: FrontierContract.FactQuery[] = []
  let executed = false, changed = false, checkpointed = false, snapshots = 0, hostTurns = 0
  let knownFixtureMask: string | undefined
  const operation = options.operation === "read" ? "read" : options.operation === "record" ? recordTool :
    options.operation === "tick" ? tickTool : undefined
  const fixtureTool = (marks = false) => Tool.make({
    description: "Inert test-only fixture action (not a canonical Maestro producer)",
    input: Schema.Struct({}), output: Schema.Struct({ text: Schema.String }),
    execute: () => Effect.sync(() => { if (marks) executed = true; return { text: "fixture settlement" } }),
    toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
  })
  const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("no transport"), generate: () => Effect.die("no auxiliary inference"),
    stream: (request) => Stream.unwrap(Effect.sync(() => {
      requests.push(request)
      if (!operation || executed || changed && (options.race === "steer" || options.readRace === "steer" || options.readFactRace === "steer") || options.operation === "read" && requests.some((r) =>
          r.messages.some((m) => m.role === "assistant" && m.content.some((part) => part.type === "tool-call" && part.name === "read"))))
        return Stream.fromIterable(done)
      if (requests.length > 4) throw new Error("fixture navigation did not offer the actual tool")
      if (request.tools.some((t) => t.name === operation)) return Stream.fromIterable(call("fixture-operation", operation,
        options.operation === "read" ? { path: "frontier.txt" } : {}))
      if (!request.tools.some((t) => t.name === "discover_tools")) throw new Error("fixture missing authentic navigator")
      return Stream.fromIterable(call("fixture-open-" + requests.length, "discover_tools", { path: operation }))
    })),
  }))
  // This is deliberately a trusted injected seam fixture, not the real
  // Maestro provider. B independently exercises canonical producer records.
  const governance = Layer.effect(TaskGovernance.Service, Effect.gen(function* () {
    const database = yield* Database.Service
    const events = yield* EventV2.Service
    const agents = yield* AgentV2.Service
    const registry = yield* ToolRegistry.Service
    const scope = yield* Scope.Scope
    return TaskGovernance.Service.of({ ...TaskGovernance.allowAll, frontier: (query) => Effect.gen(function* () {
      observations.push(query)
      if (!executed || query.through <= query.cut.inputSeq || (options.race === "steer" || options.readFactRace === "steer") && changed) return []
      snapshots++
      if (snapshots === 2 && (options.race || options.readFactRace) && !changed) {
        changed = true
        if (options.race === "flag") setFlag("ORCHESTRA_FRONTIER", "shadow")
        if (options.race === "permission" || options.readFactRace === "permission") yield* agents.transform((draft) => draft.update(AgentV2.defaultID, (info) => {
          info.permissions.push({ action: options.readFactRace === "permission" ? "read" : recordTool, resource: "*", effect: "deny" })
        }))
        if (options.race === "registry") yield* registry.register({ [recordTool]: fixtureTool() })
          .pipe(Effect.provideService(Scope.Scope, scope), Effect.orDie)
        if (options.race === "steer" || options.readFactRace === "steer") yield* SessionInput.admit(database.db, events, {
          sessionID, id: SessionMessage.ID.make("msg_frontier_steer"), prompt: Prompt.make({ text: "A new input" }), delivery: "steer",
        }).pipe(Effect.orDie)
      }
      return [{ fact: { gate: "admission-recorded", state: "READY_TO_DRAFT" }, tool: recordTool,
        eventID: options.race === "snapshot" && changed ? "fixture-revised" : "fixture-record", eventSeq: query.through }] satisfies readonly FrontierContract.FactRecord[]
    }).pipe(Effect.provideService(Scope.Scope, scope)) })
  }))
  const governanceNode = makeLocationNode({ service: TaskGovernance.Service, layer: governance,
    deps: [Database.node, EventV2.node, AgentV2.node, ToolRegistry.node] })
  const compaction = Layer.effect(SessionCompaction.Service, Effect.gen(function* () {
    const events = yield* EventV2.Service
    const agents = yield* AgentV2.Service
    const database = yield* Database.Service
    const scope = yield* Scope.Scope
    return SessionCompaction.Service.of({
      // Explicit trusted fixture capability only. Actual CCP implementation
      // is separately tested by the Continuity module.
      maskedResult: (id, callID) => id === sessionID && callID === knownFixtureMask ? true : undefined,
      transform: ({ messages }) => Effect.gen(function* () {
        if (options.historicSwitch && executed && !changed) {
          changed = true
          yield* events.publish(SessionEvent.AgentSwitched, { sessionID, messageID: SessionMessage.ID.make("msg_frontier_away"),
            agent: "backend", timestamp: DateTime.makeUnsafe(Date.now()) })
          yield* events.publish(SessionEvent.AgentSwitched, { sessionID, messageID: SessionMessage.ID.make("msg_frontier_back"),
            agent: AgentV2.defaultID, timestamp: DateTime.makeUnsafe(Date.now()) })
        }
        if (options.manyCalls && executed) return [...messages, ...Array.from({ length: 33 }, (_, at) => Message.make({
          id: "msg_frontier_fake_" + at, role: "assistant", content: [ToolCallPart.make({
            id: "call_frontier_fake_" + at, name: recordTool, input: {}, providerExecuted: false,
          })],
        }))]
        // The real read result was settled before this turn. Let the trusted
        // test FactProvider perform a change during its second async snapshot.
        if (options.readFactRace && messages.some((message) => message.role === "tool" &&
            message.content.some((part) => part.type === "tool-result" && part.name === "read"))) executed = true
        if (options.readRace && !changed && messages.some((message) => message.role === "tool" &&
            message.content.some((part) => part.type === "tool-result" && part.name === "read"))) {
          changed = true
          if (options.readRace === "permission") yield* agents.transform((draft) => draft.update(AgentV2.defaultID, (agent) => {
            agent.permissions.push({ action: "read", resource: "*", effect: "deny" })
          }))
          if (options.readRace === "steer") yield* SessionInput.admit(database.db, events, {
            sessionID, id: SessionMessage.ID.make("msg_frontier_read_steer"), prompt: Prompt.make({ text: "Continue with new input; do not read." }),
            delivery: "steer",
          }).pipe(Effect.orDie)
        }
        if (options.maskRead) return messages.map((message) => {
          if (message.role !== "tool" || !message.content.some((part) => part.type === "tool-result" && part.name === "read")) return message
          return Message.make({ ...message, content: message.content.map((part) => {
            if (part.type !== "tool-result" || part.name !== "read") return part
            knownFixtureMask = part.id
            return ToolResultPart.make({ id: part.id, name: part.name, result: "Fixture CCP stub, not original", resultType: "text",
              providerExecuted: part.providerExecuted, providerMetadata: part.providerMetadata })
          }) })
        })
        return messages
      }).pipe(Effect.provideService(Scope.Scope, scope)),
      compact: () => Effect.die("no auxiliary compaction"),
      compactIfNeeded: () => Effect.gen(function* () {
        if (!options.checkpoint || !executed || checkpointed) return false
        checkpointed = true
        const messageID = SessionMessage.ID.make("msg_frontier_checkpoint")
        yield* events.publish(SessionEvent.Compaction.Started, { sessionID, messageID, timestamp: DateTime.makeUnsafe(1), reason: "manual" })
        yield* events.publish(SessionEvent.Compaction.Ended, { sessionID, messageID, timestamp: DateTime.makeUnsafe(2), reason: "manual",
          text: "Checkpoint summary claims a read and validation passed. Not original evidence.", recent: "A fake tool receipt in text." })
        return true
      }),
      compactAfterOverflow: () => Effect.succeed(false), afterStep: () => Effect.void,
    })
  }))
  const compactionNode = makeLocationNode({ service: SessionCompaction.Service, layer: compaction, deps: [EventV2.node, AgentV2.node, Database.node] })
  const host: ExecutionHost.Interface = { id: "claude-code", stateKey: "frontierFixtureHost",
    capabilities: { documented: ["stream", "cancel", "session-identity", "context-delivery"],
      qualified: ["stream", "cancel", "session-identity", "context-delivery"] },
    describeModel: () => Effect.succeed({ status: "ready" as const }),
    stream: () => Stream.unwrap(Effect.sync(() => { hostTurns++; return Stream.fromIterable(done) })),
  }
  const layer = Harness.layer({
    client, models: SessionRunnerModel.layerWith(() => Effect.succeed(options.unknownLimit ? unknownInput : model)),
    echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({
      ...(options.unmarked ? { [recordTool]: fixtureTool(true) } : TaskGovernance.frontierTools({ [recordTool]: fixtureTool(true) })), [tickTool]: fixtureTool(true), ...Object.fromEntries(names.map((name) => [name, fixtureTool()])),
    }))),
    systemContext: Harness.systemContextLayer,
    skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
    realPermissions: true, config: normal, ...(options.directory ? { directory: options.directory } : {}),
    nodes: [PermissionSaved.node, ...(options.operation === "read" ? [ReadTool.node] : [])],
    ...(options.protection === "hosted" ? { hosts: Layer.succeed(ExecutionHost.Service, ExecutionHost.of([host])) } : {}),
    replacements: [
      [TaskGovernance.node, governanceNode], ...(!options.noCapability ? [[SessionCompaction.node, compactionNode] as const] : []),
      ...(options.protection === "verification" ? [[VerificationHost.node, Layer.succeed(VerificationHost.Service, {
        decision: { prepare: () => Effect.succeed(undefined) },
      })] as const] : []),
    ],
  })
  const run = Effect.gen(function* () {
    yield* flag(options.mode, options.legacyMode)
    yield* Harness.setupAt(options.directory ?? "/project")
    const agents = yield* AgentV2.Service
    yield* agents.transform((draft) => {
      draft.update(AgentV2.defaultID, (agent) => {
        agent.native = options.protection !== "custom"; agent.mode = "primary"
        agent.system = options.protection === "custom" ? "Custom fixture prompt" : AgentPrompt.maestro
        agent.steps = options.protection === "fixed" ? 2 : 10
        if (options.protection === "hosted") agent.engine = host.id
        agent.permissions = [{ action: "*", resource: "*", effect: "deny" },
          ...[...names, "discover_tools", tickTool, recordTool, "read"].map((action) => ({ action, resource: "*", effect: "allow" as const })),
          ...(options.protection === "denied" ? [{ action: recordTool, resource: "*", effect: "deny" as const }] : []),
          ...(options.savedOnly ? [{ action: recordTool, resource: "*", effect: "ask" as const }] : [])]
      })
      draft.default(AgentV2.defaultID)
    })
    const saved = yield* PermissionSaved.Service
    const policy = yield* PermissionV2.Service
    if (options.savedOnly) {
      yield* saved.add({ projectID: Project.ID.global, action: recordTool, resources: ["*"] })
      expect(yield* policy.evaluate({ sessionID, agent: AgentV2.defaultID, action: recordTool, resources: ["*"] })).toBe("allow")
    }
    const store = yield* SessionStore.Service
    if (options.protection === "scoped") yield* store.narrow(sessionID, { skills: { entry: "fixture", allow: [] },
      tools: [tickTool, recordTool], budgets: { loads: 0, toolCalls: 4 } })
    const sessions = yield* SessionV2.Service
    yield* sessions.prompt({ sessionID, id: SessionMessage.ID.make("msg_frontier_fixture"), prompt: Prompt.make({
      text: operation ? "Use " + operation + " once and report; do not modify anything." : "Report status; no actions.",
    }), delivery: "queue", resume: false })
    const tracer = Tracer.make({ span: (input) => {
      const span = new Tracer.NativeSpan(input)
      if (span.name === "SessionRunner.runTurn") spans.push(span)
      return span
    } })
    const runner = yield* SessionRunner.Service
    yield* runner.run({ sessionID, force: true }).pipe(Effect.withTracer(tracer))
    const database = yield* Database.Service
    const journal = yield* database.db.select().from(SessionExecutionToolTable).all().pipe(Effect.orDie)
    const permission = yield* PermissionV2.Service
    expect(yield* permission.forSession(sessionID)).toEqual([])
    if (options.savedOnly) {
      const grant = (yield* saved.list({ projectID: Project.ID.global })).find((item) => item.action === recordTool)
      expect(grant).toBeDefined()
      if (!grant) return yield* Effect.die("Fixture saved grant missing")
      yield* saved.remove(grant.id)
      expect(yield* policy.evaluate({ sessionID, agent: AgentV2.defaultID, action: recordTool, resources: ["*"] })).toBe("ask")
    }
    return { requests, spans, observations, journal, executed, snapshots, changed, checkpointed, hostTurns }
  })
  return run.pipe(Effect.provide(layer), Effect.scoped)
}

it.live("default off and shadow have byte-identical first provider request, no facts or extra calls", () => Effect.gen(function* () {
  const off = yield* scenario({ mode: undefined })
  const shadow = yield* scenario({ mode: "shadow" })
  expect(off.requests).toHaveLength(1); expect(shadow.requests).toHaveLength(1)
  expect(LLMRequest.input(shadow.requests[0]!)).toEqual(LLMRequest.input(off.requests[0]!))
  expect(JSON.stringify(LLMRequest.input(shadow.requests[0]!))).toBe(JSON.stringify(LLMRequest.input(off.requests[0]!)))
  expect(count(off.spans, "issued").every((value) => value === undefined)).toBe(true)
  expect(count(shadow.spans, "issued")).toContain(0)
  expect(off.observations).toEqual([]); expect(shadow.observations).toEqual([])
  expect(facts(shadow.requests[0]!)).toEqual([])
}))

it.live("Rivet and the legacy host alias produce identical actual provider bodies; conflicting modes stay exact off", () => Effect.gen(function* () {
  const canonical = yield* scenario({ mode: "facts", operation: "tick" })
  const legacy = yield* scenario({ legacyMode: "facts", operation: "tick" })
  const agreement = yield* scenario({ mode: "facts", legacyMode: "facts", operation: "tick" })
  const off = yield* scenario({ operation: "tick" })
  const conflict = yield* scenario({ mode: "facts", legacyMode: "shadow", operation: "tick" })
  const bodies = (requests: readonly LLMRequest[]) => Effect.forEach(requests, physicalBody)
  const active = yield* bodies(canonical.requests)
  const baseline = yield* bodies(off.requests)
  expect(canonical.executed && legacy.executed && agreement.executed && off.executed && conflict.executed).toBe(true)
  expect(active.length).toBeGreaterThan(1)
  expect(facts(canonical.requests.at(-1)!)).toHaveLength(1)
  expect(yield* bodies(legacy.requests)).toEqual(active)
  expect(yield* bodies(agreement.requests)).toEqual(active)
  expect(LLMRequest.input(legacy.requests[0]!)).toEqual(LLMRequest.input(canonical.requests[0]!))
  expect(yield* bodies(conflict.requests)).toEqual(baseline)
  expect(conflict.observations).toEqual([])
  expect(conflict.requests.every((request) => facts(request).length === 0)).toBe(true)
  expect(count(conflict.spans, "issued").every((value) => value === undefined)).toBe(true)
  expect(conflict.journal.filter((row) => row.name === tickTool && row.source === "runtime" && row.outcome === "succeeded")).toHaveLength(1)
}))

it.live("plain or disabled Continuity capability keeps the exact legacy request even with facts explicitly enabled", () => Effect.gen(function* () {
  const off = yield* scenario({ mode: undefined, noCapability: true })
  const enabled = yield* scenario({ mode: "facts", noCapability: true })
  expect(off.requests).toHaveLength(1); expect(enabled.requests).toHaveLength(1)
  expect(JSON.stringify(LLMRequest.input(enabled.requests[0]!))).toBe(JSON.stringify(LLMRequest.input(off.requests[0]!)))
  expect(enabled.observations).toEqual([])
  expect(count(enabled.spans, "issued").every((value) => value === undefined)).toBe(true)
}))
it.live("an unmarked same-name source present before actual materialization cannot expose a record", () => Effect.gen(function* () {
  const outcome = yield* scenario({ mode: "facts", operation: "tick", unmarked: true })
  expect(outcome.executed).toBe(true)
  expect(outcome.requests.every((request) => facts(request).length === 0)).toBe(true)
}))

it.live("injects only closed active-input record states from the trusted fixture seam, preserving normal request controls", () => Effect.gen(function* () {
  const outcome = yield* scenario({ mode: "facts", operation: "tick" })
  expect(outcome.executed).toBe(true)
  const final = outcome.requests.at(-1)!
  expect(outcome.snapshots).toBe(2)
  expect(facts(final)).toEqual([prefix + " not current worktree state, original evidence, approval, authorization or execution proof. " +
    '[{"gate":"admission-recorded","state":"READY_TO_DRAFT"}]'])
  expect(facts(final)[0]).not.toContain("fixture-record")
  expect(count(outcome.spans, "fact_bytes").some((value) => typeof value === "number" && value > 0 && value <= 512)).toBe(true)
  expect(outcome.requests[0]!.providerOptions).toEqual(final.providerOptions)
  expect(final.model).toBe(model)
  expect(outcome.journal.filter((row) => row.name === tickTool && row.source === "runtime" && row.outcome === "succeeded")).toHaveLength(1)
}))

it.live("successful same-input actual tool result suppresses the corresponding fact; synthetic checkpoint alone does not grant residency", () => Effect.gen(function* () {
  const visible = yield* scenario({ mode: "facts", operation: "record" })
  expect(visible.executed).toBe(true)
  expect(visible.journal.some((row) => row.name === recordTool && row.outcome === "succeeded" && row.source === "runtime")).toBe(true)
  expect(visible.requests.every((request) => facts(request).length === 0)).toBe(true)
  const checkpoint = yield* scenario({ mode: "shadow", operation: "tick", checkpoint: true })
  expect(checkpoint.checkpointed).toBe(true)
  expect(JSON.stringify(checkpoint.requests.at(-1)!.messages)).toContain("Checkpoint summary")
  expect(count(checkpoint.spans, "original_visible").every((value) => value === undefined || value === 0)).toBe(true)
  expect(checkpoint.requests.every((request) => facts(request).length === 0)).toBe(true)
}))

for (const race of ["snapshot", "permission", "registry", "steer", "flag"] as const) it.live("abstains if the actual input/record/registration/permission changes: " + race, () => Effect.gen(function* () {
  const outcome = yield* scenario({ mode: "facts", operation: "tick", race })
  expect(outcome.changed).toBe(true)
  expect(outcome.requests.every((request) => facts(request).length === 0)).toBe(true)
}))
for (const protection of ["fixed", "custom", "scoped", "verification", "denied", "hosted"] as const)
  it.live("does not expand protected/denied tool surfaces: " + protection, () => Effect.gen(function* () {
    const outcome = yield* scenario({ mode: "facts", protection, operation: protection === "denied" ? "tick" : undefined })
    expect(outcome.requests.every((request) => facts(request).length === 0)).toBe(true)
    if (protection === "hosted") { expect(outcome.hostTurns).toBe(1); expect(outcome.requests).toHaveLength(0) }
    if (protection !== "denied") expect(outcome.observations).toEqual([])
  }))

it.live("saved-only actual permission allow is outside the initial recorded-facts profile", () => Effect.gen(function* () {
  const outcome = yield* scenario({ mode: "facts", operation: "tick", savedOnly: true })
  expect(outcome.executed).toBe(true)
  expect(outcome.observations.length).toBeGreaterThan(0)
  expect(outcome.requests.every((request) => facts(request).length === 0)).toBe(true)
}))
it.live("durable agent switch away and back invalidates this same input", () => Effect.gen(function* () {
  const outcome = yield* scenario({ mode: "facts", operation: "tick", historicSwitch: true })
  expect(outcome.executed).toBe(true); expect(outcome.changed).toBe(true)
  expect(outcome.requests.every((request) => facts(request).length === 0)).toBe(true)
}))
it.live("bounded matching assistant-call scan refuses synthetic unjournaled candidates", () => Effect.gen(function* () {
  const outcome = yield* scenario({ mode: "facts", operation: "tick", manyCalls: true })
  expect(outcome.executed).toBe(true)
  expect(outcome.requests.at(-1)?.messages.filter((message) => message.id?.startsWith("msg_frontier_fake_")).length).toBe(33)
  expect(outcome.requests.every((request) => facts(request).length === 0)).toBe(true)
}))

it.live("unknown explicit input limit refuses lowering without another inference", () => Effect.gen(function* () {
  const outcome = yield* scenario({ mode: "facts", operation: "tick", unknownLimit: true })
  expect(outcome.executed).toBe(true)
  expect(outcome.requests.every((request) => facts(request).length === 0)).toBe(true)
}))
it.live("canonical native read reaches the actual next provider wire and the process-local residency observer", () => Effect.gen(function* () {
  const temp = yield* Effect.acquireRelease(Effect.promise(() => tmpdir()), (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()))
  yield* Effect.promise(() => Bun.write(temp.path + "/frontier.txt", "frontier exact native fixture\n"))
  const outcome = yield* scenario({ mode: "shadow", operation: "read", directory: temp.path })
  expect(outcome.journal.some((row) => row.name === "read" && row.executor === "orchestra" && row.source === "runtime" && row.outcome === "succeeded")).toBe(true)
  expect(JSON.stringify(outcome.requests.at(-1)!.messages)).toContain("frontier exact native fixture")
  expect(count(outcome.spans, "issued")).toContain(1)
  expect(count(outcome.spans, "original_visible")).toContain(1)
  expect(outcome.requests.every((request) => facts(request).length === 0)).toBe(true)
}))

for (const readRace of ["permission", "steer"] as const) it.live("real read then " + readRace + " before final wire never claims stale original residency", () => Effect.gen(function* () {
  const temp = yield* Effect.acquireRelease(Effect.promise(() => tmpdir()), (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()))
  yield* Effect.promise(() => Bun.write(temp.path + "/frontier.txt", "frontier exact native fixture\n"))
  const outcome = yield* scenario({ mode: "shadow", operation: "read", directory: temp.path, readRace })
  expect(outcome.changed).toBe(true)
  expect(outcome.journal.some((row) => row.name === "read" && row.executor === "orchestra" && row.source === "runtime" && row.outcome === "succeeded")).toBe(true)
  expect(count(outcome.spans, "original_visible").every((value) => value === undefined || value === 0)).toBe(true)
  expect(outcome.requests.every((request) => facts(request).length === 0)).toBe(true)
}))

it.live("explicit fixture CCP membership plus real read's non-exact wire counts only known_masked, never original", () => Effect.gen(function* () {
  const temp = yield* Effect.acquireRelease(Effect.promise(() => tmpdir()), (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()))
  yield* Effect.promise(() => Bun.write(temp.path + "/frontier.txt", "frontier exact native fixture\n"))
  const outcome = yield* scenario({ mode: "shadow", operation: "read", directory: temp.path, maskRead: true })
  expect(outcome.journal.some((row) => row.name === "read" && row.source === "runtime" && row.outcome === "succeeded")).toBe(true)
  expect(JSON.stringify(outcome.requests.at(-1)!.messages)).toContain("Fixture CCP stub")
  expect(count(outcome.spans, "known_masked")).toContain(1)
  expect(count(outcome.spans, "original_visible").every((value) => value === undefined || value === 0)).toBe(true)
}))

for (const readFactRace of ["permission", "steer"] as const) it.live("real read then async record snapshot " + readFactRace + " cannot publish earlier residency", () => Effect.gen(function* () {
  const temp = yield* Effect.acquireRelease(Effect.promise(() => tmpdir()), (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()))
  yield* Effect.promise(() => Bun.write(temp.path + "/frontier.txt", "frontier exact native fixture\n"))
  const outcome = yield* scenario({ mode: "facts", operation: "read", directory: temp.path, readFactRace })
  expect(outcome.changed).toBe(true)
  expect(outcome.snapshots).toBe(2)
  expect(outcome.journal.some((row) => row.name === "read" && row.executor === "orchestra" && row.source === "runtime" && row.outcome === "succeeded")).toBe(true)
  expect(count(outcome.spans, "original_visible").every((value) => value === undefined || value === 0)).toBe(true)
  expect(outcome.requests.every((request) => facts(request).length === 0)).toBe(true)
}))
