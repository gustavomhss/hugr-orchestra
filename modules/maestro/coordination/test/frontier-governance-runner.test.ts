import { expect, test } from "bun:test"
import { eq } from "drizzle-orm"
import { Effect, Layer, Schema, Stream } from "effect"
import { LLMClient, LLMEvent, type LLMRequest, Message, Model, ToolResultPart } from "@orchestra/llm"
import { route } from "@orchestra/llm/protocols/openai-chat"
import { AgentV2 } from "@orchestra/core/agent"
import { AgentPrompt } from "@orchestra/core/agent/prompt"
import { Config } from "@orchestra/core/config"
import { ConfigCompaction } from "@orchestra/core/config/compaction"
import { Database } from "@orchestra/core/database/database"
import { makeLocationNode } from "@orchestra/core/effect/app-node"
import { EventV2 } from "@orchestra/core/event"
import { Location } from "@orchestra/core/location"
import { SessionCompaction, SessionStore, SessionV2 } from "@orchestra/core/session"
import { SessionMessage } from "@orchestra/core/session/message"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionRunner } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { Harness, sessionID } from "@orchestra/core/test/session-runner-harness"
import { TaskGovernance } from "@orchestra/core/tool/task-governance"
import { Tool } from "@orchestra/core/tool/tool"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { MaestroFrontierFacts } from "../src/v2/governance/frontier"
import { MaestroSeats } from "../src/v2/seats-service"
import { MaestroAdmissionTools } from "../src/v2/tools/admission"
import { MaestroToolGate } from "../src/v2/tools/gate"

const names = Array.from({ length: 12 }, (_, at) => "frontier_governance_fixture_schema_" + at)
const recordTool = MaestroAdmissionTools.name
const inputID = SessionMessage.ID.make("msg_frontier_governance_runner")
const model = Model.make({ id: "frontier-governance-fixture", provider: "fixture",
  route: route.with({ limits: { context: 100_000, input: 80_000, output: 8_000 } }) })
const prefix = "Rivet: records for this active input only;"
const marker = "Fixture CCP masked admission result (not original)"
const visibleFacts = (request: LLMRequest) => request.system.filter((part) => part.text.startsWith(prefix)).map((part) => part.text)
const assessment = { kind: "work", goal: "Export CSV", known: [], proposals: [], unknowns: [],
  uncertainty: "low", activeWorkEffect: "none", reason: "Private assessment must not enter Frontier facts." }

const done = Harness.fragmentFixture("text", "done", ["done"]).completeEvents
const call = (id: string, name: string, input: Readonly<Record<string, unknown>>) => [
  LLMEvent.stepStart({ index: 0 }), LLMEvent.toolCall({ id, name, input }),
  LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" }),
]

// Register the real native producer, using its real code/gate and marker;
// only unrelated catalog tools are inert fixtures to exercise native V5.
const admissionNode = makeLocationNode({
  name: "test/frontier-real-maestro-admission",
  deps: [Database.node, EventV2.node, SessionStore.node, AgentV2.node, ToolRegistry.node],
  layer: Layer.effectDiscard(Effect.gen(function* () {
    const database = yield* Database.Service
    const events = yield* EventV2.Service
    const store = yield* SessionStore.Service
    const agents = yield* AgentV2.Service
    const registry = yield* ToolRegistry.Service
    const gate = MaestroToolGate.make(agents, MaestroSeats.make([]))
    yield* registry.register(TaskGovernance.frontierTools(MaestroAdmissionTools.tools({ db: database.db, events, store, gate })))
  })),
})
const governanceNode = makeLocationNode({
  service: TaskGovernance.Service, deps: [Database.node, Location.node],
  layer: Layer.effect(TaskGovernance.Service, Effect.gen(function* () {
    const database = yield* Database.Service
    const location = yield* Location.Service
    return TaskGovernance.Service.of({ ...TaskGovernance.allowAll, frontier: MaestroFrontierFacts.make({ db: database.db, location }) })
  })),
})

function scenario(masked: boolean) {
  const requests: LLMRequest[] = []
  let issued = false
  let actualMask: string | undefined
  const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("No real transport in this fixture"),
    generate: () => Effect.die("No auxiliary inference in this fixture"),
    stream: (request) => Stream.unwrap(Effect.sync(() => {
      requests.push(request)
      if (issued) return Stream.fromIterable(done)
      if (requests.length > 5) throw new Error("Native discovery did not offer the real admission tool")
      if (request.tools.some((tool) => tool.name === recordTool)) {
        issued = true
        return Stream.fromIterable(call("call_real_admission", recordTool, { methodVersion: MaestroAdmissionTools.methodVersion, assessment }))
      }
      if (!request.tools.some((tool) => tool.name === "discover_tools")) throw new Error("Missing real native navigator")
      return Stream.fromIterable(call("call_discover_" + requests.length, "discover_tools", { path: recordTool }))
    })),
  }))
  // Explicit controlled CCP fixture capability, not a real archive. The
  // Continuity module separately qualifies its actual hard-pressure masks.
  // Here the actual stored native result is unchanged, while its actual
  // final normalized provider view is either untouched or masked on purpose.
  const compactionNode = makeLocationNode({
    service: SessionCompaction.Service, deps: [],
    layer: Layer.succeed(SessionCompaction.Service, SessionCompaction.Service.of({
      maskedResult: (id, callID) => id === sessionID && callID === actualMask ? true : undefined,
      transform: ({ messages }) => Effect.sync(() => !masked ? messages : messages.map((message) => {
        if (message.role !== "tool" || !message.content.some((part) => part.type === "tool-result" && part.name === recordTool))
          return message
        return Message.make({ ...message, content: message.content.map((part) => {
          if (part.type !== "tool-result" || part.name !== recordTool) return part
          actualMask = part.id
          return ToolResultPart.make({ id: part.id, name: part.name, resultType: "text", result: marker,
            providerExecuted: part.providerExecuted, providerMetadata: part.providerMetadata })
        }) })
      })),
      compact: () => Effect.die("No auxiliary compaction"),
      compactIfNeeded: () => Effect.succeed(false),
      compactAfterOverflow: () => Effect.succeed(false),
      afterStep: () => Effect.void,
    })),
  })
  const config = Layer.succeed(Config.Service, Config.Service.of({
    entries: () => Effect.succeed([new Config.Document({ type: "document", info: new Config.Info({
      compaction: new ConfigCompaction.Info({ auto: false }),
    }) })]),
  }))
  const layer = Harness.layer({
    client, models: SessionRunnerModel.layerWith(() => Effect.succeed(model)),
    echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register(
      Object.fromEntries(names.map((name) => [name, Tool.make({
        description: "Inert catalog test fixture", input: Schema.Struct({}), output: Schema.String, execute: () => Effect.succeed("none"),
      })])),
    ))),
    systemContext: Harness.systemContextLayer,
    skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
    realPermissions: true, config, nodes: [admissionNode],
    replacements: [[Database.node, Database.layerFromPath(":memory:")], [TaskGovernance.node, governanceNode], [SessionCompaction.node, compactionNode]],
  })
  return Effect.gen(function* () {
    yield* Harness.setup
    const agents = yield* AgentV2.Service
    yield* agents.transform((draft) => {
      draft.update(AgentV2.defaultID, (agent) => {
        agent.native = true
        agent.mode = "primary"
        agent.system = AgentPrompt.maestro
        agent.steps = 10
        agent.permissions = [{ action: "*", resource: "*", effect: "deny" },
          ...[...names, "discover_tools", recordTool].map((action) => ({ action, resource: "*", effect: "allow" as const }))]
      })
      draft.default(AgentV2.defaultID)
    })
    const registry = yield* ToolRegistry.Service
    expect(registry.currentFrontierRegistration?.(recordTool)).toBeDefined()
    const sessions = yield* SessionV2.Service
    yield* sessions.prompt({ sessionID, id: inputID, prompt: Prompt.make({
      text: "Record the governing admission for the CSV export once, then report.",
    }), delivery: "queue", resume: false })
    const runner = yield* SessionRunner.Service
    yield* runner.run({ sessionID, force: true })
    const database = yield* Database.Service
    const eventID = MaestroAdmissionTools.eventID({ sessionID, messageID: inputID, methodVersion: MaestroAdmissionTools.methodVersion })
    const row = yield* database.db.select({ type: EventV2.EventTable.type, aggregate: EventV2.EventTable.aggregate_id,
      data: EventV2.EventTable.data }).from(EventV2.EventTable).where(eq(EventV2.EventTable.id, eventID)).get().pipe(Effect.orDie)
    expect(issued).toBe(true)
    expect(row?.type).toBe(EventV2.versionedType(MaestroEvent.Admission.Decided.type, 1))
    expect(row?.aggregate).toBe(sessionID)
    expect(row?.data.outcome).toBe("READY_TO_DRAFT")
    const store = yield* SessionStore.Service
    const persisted = yield* store.context(sessionID).pipe(Effect.orDie)
    // The real native tool was settled and still has its original result.
    expect(JSON.stringify(persisted)).toContain("READY_TO_DRAFT: admission message")
    expect(JSON.stringify(persisted)).not.toContain(marker)
    return { requests, actualMask, eventID }
  }).pipe(Effect.provide(layer), Effect.scoped)
}

test("actual canonical Maestro admission through SessionRunner: visible result is silent, known hidden result gets one closed recorded fact", async () => {
  const previous = process.env.ORCHESTRA_RIVET_DECISION_CONTEXT
  const legacy = process.env.ORCHESTRA_FRONTIER
  try {
    delete process.env.ORCHESTRA_FRONTIER
    process.env.ORCHESTRA_RIVET_DECISION_CONTEXT = "facts"
    const full = await Effect.runPromise(scenario(false))
    expect(full.requests.at(-1)?.messages.some((message) => message.role === "tool" &&
      message.content.some((part) => part.type === "tool-result" && part.name === recordTool))).toBe(true)
    expect(full.requests.every((request) => visibleFacts(request).length === 0)).toBe(true)
    const masked = await Effect.runPromise(scenario(true))
    expect(masked.requests.length).toBe(full.requests.length)
    expect(masked.actualMask).toBe("call_real_admission")
    const final = masked.requests.at(-1)!
    expect(JSON.stringify(final.messages)).toContain(marker)
    expect(JSON.stringify(final.messages)).not.toContain("READY_TO_DRAFT: admission message")
    expect(visibleFacts(final)).toEqual([prefix + " not current worktree state, original evidence, approval, authorization or execution proof. " +
      '[{"gate":"admission-recorded","state":"READY_TO_DRAFT"}]'])
    expect(visibleFacts(final)[0]).not.toContain(masked.eventID)
    expect(visibleFacts(final)[0]).not.toContain(assessment.reason)
    expect(masked.requests.slice(0, -1).every((request) => visibleFacts(request).length === 0)).toBe(true)
  } finally {
    if (previous === undefined) delete process.env.ORCHESTRA_RIVET_DECISION_CONTEXT
    else process.env.ORCHESTRA_RIVET_DECISION_CONTEXT = previous
    if (legacy === undefined) delete process.env.ORCHESTRA_FRONTIER
    else process.env.ORCHESTRA_FRONTIER = legacy
  }
})
