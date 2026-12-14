import { expect, test } from "bun:test"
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
import { SessionStore, SessionV2 } from "@orchestra/core/session"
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
const name = "plan-wind-tunnel"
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

function observed(request: LLMRequest, id: string) {
  const part = request.messages.flatMap((message) => message.role === "tool" ? message.content : [])
    .filter((part) => part.type === "tool-result")
    .find((part) => part.id === id)
  if (!part || part.result.type === "error") throw new Error("Missing successful " + id + ": " + JSON.stringify(part))
  return Schema.decodeUnknownSync(Schema.String)(part.result.value)
}

// The provider is scripted. Each continuation must receive the actual preceding tool result;
// this proves a traversable route, not spontaneous model selection or a rendered UI.
function turn(request: LLMRequest, index: number): Stream.Stream<LLMEvent> {
  const advertised = request.tools.map((tool) => tool.name)
  const prompt = request.messages.filter((message) => message.role === "user").at(-1)?.content
    .flatMap((part) => part.type === "text" ? [part.text] : []).join("\n")
  if (index === 0) {
    expect(prompt).toContain(owner)
    expect(advertised).toContain(TaskTool.name)
    return call("delegate", TaskTool.name, {
      description: "Plan a schema rename", prompt: assignment, subagent_type: planner, writePaths: [],
    })
  }
  if (index === 4) {
    const returned = observed(request, "delegate")
    expect(returned).toContain("<task_result>")
    expect(returned).toContain(JSON.stringify(card))
    const line = returned.split("\n").find((line) => line.startsWith("Hypothesis:"))
    if (!line) throw new Error("Task did not return an inline proposal")
    return answer(line)
  }
  expect(prompt).toContain(assignment)
  expect(advertised).not.toContain("maestro_record_plan_revision")
  if (index === 1) {
    expect(advertised).toContain(MaestroArsenal.names.describe)
    return call("contract", MaestroArsenal.names.describe, { name })
  }
  if (index === 2) {
    const descriptor = Schema.decodeUnknownSync(Schema.UnknownFromJsonString)(observed(request, "contract"))
    expect(descriptor).toMatchObject({ name, effects: [] })
    expect(advertised).toContain(MaestroArsenal.names.execute)
    return call("simulate", MaestroArsenal.names.execute, { name, arguments: scenario })
  }
  if (index !== 3) throw new Error("Unexpected additional model turn")
  const response = Schema.decodeUnknownSync(
    Schema.fromJsonString(Schema.Struct({ content: Schema.Array(Schema.Struct({ text: Schema.String })) })),
  )(observed(request, "simulate"))
  expect(Schema.decodeUnknownSync(Schema.UnknownFromJsonString)(response.content[0].text)).toEqual({
    scope: "declared-graph",
    coverage: "partial",
    scenarios: [{
      id: "rename", direct: ["schema"], transitive: [{ id: "export", via: "schema", depth: 1 }],
      unaffected: [], unknown: ["billing"],
    }],
  })
  return answer([summary, "```upstream-result", JSON.stringify(card), "```"].join("\n"))
}

// Same binding strategy as Core's Task fixture: the production coordinator drains the
// matching registered runner even when the parent is waiting for a child to finish.
const journey = Effect.gen(function* () {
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
    stream: (request) => Stream.unwrap(Effect.sync(() => turn(request, requests.push(request) - 1))),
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
    yield* sessions.prompt({ sessionID: parent.id, prompt: { text: owner }, resume: false })
    yield* sessions.resume(parent.id)
    const children = (yield* sessions.list()).filter((session) => session.parentID === parent.id)
    expect(children).toHaveLength(1)
    const child = children[0]
    expect(child.agent).toBe(planner)
    expect(requests).toHaveLength(5)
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
      ["simulate", MaestroArsenal.names.execute, "completed"],
    ])
    const tasks = parentMessages.flatMap((message) => message.type === "assistant" ? message.content : [])
      .filter((part) => part.type === "tool")
    expect(tasks).toHaveLength(1)
    expect(tasks[0]).toMatchObject({
      id: "delegate", name: TaskTool.name,
      state: { status: "completed", structured: {
        agent: planner, sessionID: child.id, parentSessionId: parent.id,
        structured: { upstreamResult: card },
      } },
    })
    expect(parentMessages.at(-1)).toMatchObject({
      type: "assistant", finish: "stop", content: [expect.objectContaining({ type: "text", text: summary })],
    })
    expect((yield* coordinator.active).size).toBe(0)
  }).pipe(Effect.provide(host))
})

test("a native planning Task returns a partial wind-tunnel witness to Maestro without adoption", () =>
  Effect.runPromise(Effect.scoped(journey)))
