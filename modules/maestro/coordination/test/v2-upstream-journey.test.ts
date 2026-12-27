import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { Deferred, Effect, Layer, LayerMap, Option, Schema, Stream } from "effect"
import { LLMClient, LLMEvent, type LLMRequest } from "@orchestra/llm"
import { AgentV2 } from "@orchestra/core/agent"
import { Catalog } from "@orchestra/core/catalog"
import { Config } from "@orchestra/core/config"
import { Credential } from "@orchestra/core/credential"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNodePlatform } from "@orchestra/core/effect/app-node-platform"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { Global } from "@orchestra/core/global"
import { Integration } from "@orchestra/core/integration"
import { Location } from "@orchestra/core/location"
import { LocationServiceMap } from "@orchestra/core/location-service-map"
import type { LocationServices } from "@orchestra/core/location-services"
import { ModelV2 } from "@orchestra/core/model"
import { ModelExecution } from "@orchestra/core/model-execution"
import { PermissionV2 } from "@orchestra/core/permission"
import { PermissionSaved } from "@orchestra/core/permission/saved"
import { ProjectV2 } from "@orchestra/core/project"
import { ProviderV2 } from "@orchestra/core/provider"
import { ReferenceGuidance } from "@orchestra/core/reference/guidance"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionRecoveryControl, SessionStore, SessionV2 } from "@orchestra/core/session"
import { SessionExecution } from "@orchestra/core/session/execution"
import { SessionRunCoordinator } from "@orchestra/core/session/run-coordinator"
import { SessionRunner } from "@orchestra/core/session/runner"
import { node } from "@orchestra/core/session/runner/llm"
import { SessionSubagentModels } from "@orchestra/core/session/subagent-models"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { Snapshot } from "@orchestra/core/snapshot"
import { SystemContext } from "@orchestra/core/system-context"
import { MaestroArsenal } from "@orchestra/core/tool/maestro-arsenal"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { TaskTool } from "@orchestra/core/tool/task"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { ArsenalNative } from "../src/arsenal-native"
import { WriteRootsV2 } from "../src/v2/governance/write-roots"
import { nativeProfiles, renderPrompt, roster } from "../src/roster"
import { Seats } from "../src/seats"
import { MaestroGovernanceV2 } from "../src/v2/governance"
import { GovernanceBackgroundV2 } from "../src/v2/governance/background"
import { LogicalTaskV2 } from "../src/v2/governance/logical-task"
import { MaestroSeatsV2 } from "../src/v2/seats"
import { MaestroSeats } from "../src/v2/seats-service"
import { MaestroToolsV2 } from "../src/v2/tools"
import { worktree } from "./fixture/v2-governance"

const planner = AgentV2.ID.make("archie")
const scenario = {
  graph: {
    coverage: "partial",
    nodes: [
      { id: "schema", depends_on: [] },
      { id: "export", depends_on: ["schema"] },
      { id: "billing", depends_on: [] },
    ],
  },
  scenarios: [{ id: "rename", seeds: ["schema"] }],
}
const owner = "What could a schema rename affect? Do not execute work. " + JSON.stringify(scenario)
const assignment = "Return an impact proposal only. " + owner
const card = {
  outcome: "blocked",
  artifacts: [{ kind: "plan" }],
  blockers: [{ kind: "context", reason: "Missing dependency coverage for billing." }],
  risks: ["A partial projection cannot prove independence."],
  nextActions: ["Verify billing dependencies before adoption."],
}
const summary = "Hypothesis: schema → export. Unknown: billing. Verify dependencies before adoption."

const wind = {
  owner, assignment, card, summary, name: "plan-wind-tunnel", input: scenario,
  description: "Plan a schema rename",
}
// Independent, literal acceptance fixture. The provider sees the pin and the inputs, not the expected bytes.
const artifact = `labels: Normalize labels
Goal: Preserve exports.
Excluded: No API changes.
Expected starting commit: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
Use the project root. Stop on baseline drift, missing inputs or unavailable checks. Proposed scopes and checks grant no permissions.
Read: ["labels.mjs"]
Write: ["export.mjs"]
Source AC-1: spec:1
[AC-1] Preserve café labels.
Proposed check for AC-1 (project-root command):
node labels.mjs
Produce rows: Normalized records
On failure: Report divergent labels.
Return changed paths, output and evidence by criterion. Separate observed results from checks not run.`
const demand = {
  target: "task", coverage: "complete", baselineSha: "a".repeat(40),
  expectedSha256: createHash("sha256").update(artifact).digest("hex"),
  goal: "Preserve exports.", exclusions: "No API changes.", reads: ["labels.mjs"], writes: ["export.mjs"],
  items: [{ id: "AC-1", source: "spec:1", instruction: "Preserve café labels.", test: "node labels.mjs" }],
  slices: [{
    id: "labels", title: "Normalize labels", reads: ["labels.mjs"], writes: ["export.mjs"], covers: ["AC-1"],
    inputs: [], output: { id: "rows", description: "Normalized records" }, stop: "Report divergent labels.",
  }],
}
const brief = "Draft a pinned Task only. Do not dispatch or run checks. " + JSON.stringify(demand)
const handoff = {
  owner: brief, assignment: "Return the exact proposal. " + brief, name: "plan-handoff", input: demand,
  description: "Plan export compatibility",
  card: {
    outcome: "done", artifacts: [{ kind: "task" }], blockers: [], risks: ["Checks not run."],
    nextActions: ["Review the proposed bounds before adoption."],
  },
  summary: "Proposal only: " + demand.expectedSha256 + "\n" + artifact,
}

function call(id: string, tool: string, input: Record<string, unknown>) {
  return Stream.fromIterable([
    LLMEvent.stepStart({ index: 0 }),
    LLMEvent.toolCall({ id, name: tool, input }),
    LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }),
    LLMEvent.finish({ reason: "tool-calls" }),
  ])
}

function answer(text: string) {
  return Stream.fromIterable([
    LLMEvent.stepStart({ index: 0 }),
    LLMEvent.textStart({ id: "reply" }),
    LLMEvent.textDelta({ id: "reply", text }),
    LLMEvent.textEnd({ id: "reply" }),
    LLMEvent.stepFinish({ index: 0, reason: "stop" }),
    LLMEvent.finish({ reason: "stop" }),
  ])
}

function result(request: LLMRequest, id: string) {
  return request.messages.flatMap((message) => message.role === "tool" ? message.content : [])
    .filter((part) => part.type === "tool-result")
    .find((part) => part.id === id)
}

function observed(request: LLMRequest, id: string) {
  const part = result(request, id)
  if (!part || part.result.type === "error") throw new Error("Missing successful " + id + ": " + JSON.stringify(part))
  return Schema.decodeUnknownSync(Schema.String)(part.result.value)
}

// The provider is scripted. Each continuation must receive the actual preceding tool result;
// this proves a traversable route, not spontaneous model selection or a rendered UI.
type Case = typeof wind | typeof handoff
function turn(spec: Case, request: LLMRequest, position: number, discover: boolean): Stream.Stream<LLMEvent> {
  const index = position - Number(discover)
  const { name } = spec
  const last = spec === handoff ? 5 : 4
  const advertised = request.tools.map((tool) => tool.name)
  const prompt = request.messages.filter((message) => message.role === "user").at(-1)?.content
    .flatMap((part) => part.type === "text" ? [part.text] : []).join("\n")
  // The initial advisory shortlist may omit an admitted Task. Open that exact
  // name once through the native navigator; this is a real provider turn.
  if (index === -1) {
    expect(prompt).toContain(spec.owner)
    expect(advertised).not.toContain(TaskTool.name)
    expect(advertised).toContain("discover_tools")
    return call("discover-task", "discover_tools", { path: TaskTool.name })
  }
  if (index === 0) {
    expect(prompt).toContain(spec.owner)
    if (discover) {
      expect(result(request, "discover-task")?.name).toBe("discover_tools")
      const page = Schema.decodeUnknownSync(Schema.UnknownFromJsonString)(observed(request, "discover-task"))
      expect(page).toEqual({ children: [], tools: [TaskTool.name] })
    }
    expect(advertised).toContain(TaskTool.name)
    return call("delegate", TaskTool.name, {
      description: spec.description, prompt: spec.assignment, subagent_type: planner, writePaths: [],
    })
  }
  if (index === last) {
    const returned = observed(request, "delegate")
    expect(returned).toContain("<task_result>")
    expect(returned).toContain(JSON.stringify(spec.card))
    const start = returned.indexOf(spec.summary)
    if (start < 0) throw new Error("Task did not return the complete inline proposal")
    return answer(returned.slice(start, start + spec.summary.length))
  }
  expect(prompt).toContain(spec.assignment)
  expect(advertised).not.toContain("maestro_record_plan_revision")
  if (index === 1) {
    expect(advertised).toContain(MaestroArsenal.names.describe)
    return call("contract", MaestroArsenal.names.describe, { name })
  }
  if (index === 2) {
    const descriptor = Schema.decodeUnknownSync(Schema.UnknownFromJsonString)(observed(request, "contract"))
    expect(descriptor).toMatchObject({ name, effects: [] })
    expect(advertised).toContain(MaestroArsenal.names.execute)
    if (spec === handoff) return call("drift", MaestroArsenal.names.execute, {
      name, arguments: { ...demand, goal: "Replace exports." },
    })
    return call("simulate", MaestroArsenal.names.execute, { name, arguments: spec.input })
  }
  if (spec === handoff && index === 3) {
    const denial = result(request, "drift")?.result
    expect(denial?.type).toBe("error")
    expect(JSON.stringify(denial)).toContain("stale_artifact")
    expect(JSON.stringify(denial)).not.toContain("Normalize labels")
    return call("compose", MaestroArsenal.names.execute, { name, arguments: demand })
  }
  if (index !== last - 1) throw new Error("Unexpected additional model turn")
  const response = Schema.decodeUnknownSync(
    Schema.fromJsonString(Schema.Struct({ content: Schema.Array(Schema.Struct({ text: Schema.String })) })),
  )(observed(request, spec === handoff ? "compose" : "simulate"))
  const proposal = Schema.decodeUnknownSync(Schema.UnknownFromJsonString)(response.content[0].text)
  if (spec === handoff) {
    expect(proposal).toEqual({
      scope: "proposal-only", target: "task", artifact, sha256: demand.expectedSha256, identity: "matched",
      links: [{ item: "AC-1", instruction: "[AC-1] Preserve café labels." }],
      rows: [{ id: "AC-1", instruction: "quoted", oracle: "quoted" }],
    })
    const actual = Schema.decodeUnknownSync(Schema.Struct({ artifact: Schema.String, sha256: Schema.String }))(proposal)
    return answer(["Proposal only: " + actual.sha256, actual.artifact, "```upstream-result", JSON.stringify(spec.card), "```"].join("\n"))
  }
  expect(proposal).toEqual({
    scope: "declared-graph",
    coverage: "partial",
    scenarios: [{
      id: "rename", direct: ["schema"], transitive: [{ id: "export", via: "schema", depth: 1 }],
      unaffected: [], unknown: ["billing"],
    }],
  })
  return answer([spec.summary, "```upstream-result", JSON.stringify(spec.card), "```"].join("\n"))
}

// Same binding strategy as Core's Task fixture: the production coordinator drains the
// matching registered runner even when the parent is waiting for a child to finish.
const journey = (spec: Case) => Effect.gen(function* () {
  const directory = AbsolutePath.make(yield* worktree)
  const data = yield* worktree
  const ready = yield* Deferred.make<SessionRunner.Interface>()
  const coordinator = yield* SessionRunCoordinator.make<SessionV2.ID, SessionRunner.RunError>({
    drain: (sessionID, force) => Deferred.await(ready).pipe(
      Effect.flatMap((runner) => runner.run({ sessionID, force })),
    ),
  })
  const execution = Layer.succeed(SessionExecution.Service, SessionExecution.Service.of({
    active: coordinator.active,
    resume: (sessionID, options) => coordinator.run(sessionID, options),
    wake: coordinator.wake,
    interrupt: coordinator.interrupt,
    exclusive: coordinator.exclusive,
    withRunner: (_, use) => Deferred.await(ready).pipe(Effect.flatMap(use)),
  }))
  const requests: LLMRequest[] = []
  const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("Unexpected provider metadata request"),
    generate: () => Effect.die("Unexpected provider generation"),
    stream: (request) => Stream.unwrap(Effect.sync(() => {
      const position = requests.push(request) - 1
      return turn(spec, request, position, !requests[0].tools.some((tool) => tool.name === TaskTool.name))
    })),
  }))
  const host = AppNodeBuilder.build(
    LayerNode.group([
      Database.node, EventV2.node, AgentV2.node, Catalog.node, Integration.node,
      PermissionV2.node, PermissionSaved.node, SessionSubagentModels.node, SessionExecution.node,
      SessionV2.node, SessionStore.node, Credential.node, ModelExecution.node, ToolRegistry.node,
      ToolRegistry.toolsNode, TaskTool.node, MaestroSeats.node, MaestroToolsV2.node, node,
    ]),
    [
      ...ArsenalNative.nativeRegistryReplacements,
      ...MaestroGovernanceV2.replacements,
      [GovernanceBackgroundV2.sessionsNode, Layer.succeed(GovernanceBackgroundV2.Sessions, Option.none())],
      [Database.node, Database.layerFromPath(":memory:")],
      [Global.node, Global.layerWith({ data })],
      [Location.node, Layer.succeed(Location.Service, {
        directory, project: { id: ProjectV2.ID.global, directory },
      })],
      [ProjectV2.node, Layer.succeed(ProjectV2.Service, ProjectV2.Service.of({
        resolve: (directory) => Effect.succeed({ id: ProjectV2.ID.global, directory }),
        list: () => Effect.succeed([]),
        directories: () => Effect.die("Unexpected directory lookup"),
        commit: () => Effect.die("Unexpected project commit"),
      }))],
      [LocationServiceMap.node, Layer.effect(LocationServiceMap.Service,
        LayerMap.make((_ref: Location.Ref) =>
          Layer.effectContext<LocationServices, never, never>(Effect.die("Unexpected hook Location acquisition"))))],
      [SessionExecution.node, execution],
      [LayerNodePlatform.llmClient, client],
      [Snapshot.node, Snapshot.noopLayer],
      [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
      [Config.node, Layer.succeed(Config.Service, { entries: () => Effect.succeed([]) })],
      [SkillGuidance.node, Layer.succeed(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) })],
      [ReferenceGuidance.node, Layer.succeed(ReferenceGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) })],
    ],
  )
  yield* Effect.gen(function* () {
    const runner = yield* SessionRunner.Service
    yield* Deferred.succeed(ready, runner)
    const seats = yield* MaestroSeats.Service
    const member = roster.find((entry) => entry.memberId === planner)
    if (!member || !seats.has(planner) || Seats.planner()?.id !== planner) throw new Error("No native planner")
    // Install just the two participants, using the actual roster floor and visibility.
    // This is not a test of desktop plugin installation or provider credentials.
    const agents = yield* AgentV2.Service
    yield* agents.transform((draft) => {
      draft.update(AgentV2.defaultID, (agent) => {
        agent.mode = "primary"
        agent.permissions = [
          { action: TaskTool.name, resource: "*", effect: "allow" },
          ...MaestroSeatsV2.visibility(AgentV2.defaultID),
        ]
      })
      draft.update(planner, (agent) => {
        agent.mode = "subagent"
        agent.native = true
        agent.system = renderPrompt(member, member.displayName)
        agent.description = Seats.all.archie.description
        agent.permissions = [...MaestroSeatsV2.floor(nativeProfiles[planner]), ...MaestroSeatsV2.visibility(planner)]
      })
    })
    const catalog = yield* Catalog.Service
    const providerID = ProviderV2.ID.make("journey-provider")
    const id = ModelV2.ID.make("planner-fixture")
    yield* catalog.transform((draft) => {
      draft.model.update(providerID, id, (model) => {
        model.enabled = true
        model.status = "active"
        model.api = { type: "aisdk", package: "@ai-sdk/openai", id }
        model.limit = { context: 100_000, output: 2_000 }
      })
      draft.model.default.set(providerID, id)
    })
    const sessions = yield* SessionV2.Service
    const parent = yield* sessions.create({
      location: { directory }, agent: AgentV2.defaultID, model: ModelV2.Ref.make({ providerID, id }),
    })
    yield* sessions.prompt({ sessionID: parent.id, prompt: { text: spec.owner }, resume: false })
    yield* sessions.resume(parent.id)
    const listed = yield* sessions.list()
    const children = listed.filter((session) => session.parentID === parent.id)
    expect(children).toHaveLength(1)
    const child = children[0]
    expect(child.agent).toBe(planner)
    expect(listed.some((session) => session.parentID === child.id)).toBe(false)
    const discover = !requests[0].tools.some((tool) => tool.name === TaskTool.name)
    expect(requests).toHaveLength((spec === handoff ? 6 : 5) + Number(discover))
    const database = yield* Database.Service
    const store = yield* SessionStore.Service
    expect(WriteRootsV2.read(yield* store.permissions(child.id))).toEqual([])
    const binding = yield* LogicalTaskV2.read({
      db: database.db, events: yield* EventV2.Service, store, canonical: (id) => id,
    }, child.id)
    expect(binding).toMatchObject({
      memberID: planner, executionSessionID: child.id, authoritySessionID: parent.id,
    })
    const parentMessages = yield* sessions.context(parent.id)
    const childMessages = yield* sessions.context(child.id)
    const parts = childMessages.flatMap((message) => message.type === "assistant" ? message.content : [])
      .filter((part) => part.type === "tool")
    expect(parts.map((part) => [part.id, part.name, part.state.status])).toEqual([
      ["contract", MaestroArsenal.names.describe, "completed"],
      ...(spec === handoff ? [
        ["drift", MaestroArsenal.names.execute, "error"],
        ["compose", MaestroArsenal.names.execute, "completed"],
      ] : [["simulate", MaestroArsenal.names.execute, "completed"]]),
    ])
    const parentTools = parentMessages.flatMap((message) =>
      message.type === "assistant" ? message.content.flatMap((part) => part.type === "tool" ? [{ messageID: message.id, part }] : []) : [])
    expect(parentTools.map(({ part }) => [part.id, part.name, part.state.status])).toEqual([
      ...(discover ? [["discover-task", "discover_tools", "completed"]] : []),
      ["delegate", TaskTool.name, "completed"],
    ])
    if (discover) {
      expect(parentTools[0].part).toMatchObject({
        state: {
          input: { path: TaskTool.name },
          structured: { children: [], tools: [TaskTool.name] },
          content: [{ type: "text", text: JSON.stringify({ children: [], tools: [TaskTool.name] }) }],
        },
      })
    }
    expect(yield* SessionRecoveryControl.recentToolReceipts(database.db, parent.id, "discover_tools", 3))
      .toEqual(discover ? [{ messageID: parentTools[0].messageID, callID: "discover-task" }] : [])
    const tasks = parentTools.filter(({ part }) => part.name === TaskTool.name)
    expect(tasks).toHaveLength(1)
    expect(yield* SessionRecoveryControl.recentToolReceipts(database.db, parent.id, TaskTool.name, 3))
      .toEqual([{ messageID: tasks[0].messageID, callID: "delegate" }])
    expect(tasks[0].part).toMatchObject({
      id: "delegate", name: TaskTool.name,
      state: { status: "completed", structured: {
        agent: planner, sessionID: child.id, parentSessionId: parent.id,
        structured: { upstreamResult: spec.card },
      } },
    })
    expect(parentMessages.at(-1)).toMatchObject({
      type: "assistant", finish: "stop", content: [expect.objectContaining({ type: "text", text: spec.summary })],
    })
    expect((yield* coordinator.active).size).toBe(0)
  }).pipe(Effect.provide(host))
})

test("a native planning Task returns a partial wind-tunnel witness to Maestro without adoption", () =>
  Effect.runPromise(Effect.scoped(journey(wind))))

test("a native planning Task rejects stale bytes and returns the pinned Task proposal without dispatch", () =>
  Effect.runPromise(Effect.scoped(journey(handoff))))
