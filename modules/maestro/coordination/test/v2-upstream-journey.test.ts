import {BoardNativeTaskPlan} from "../src/v2/board-native-task-plan"
import {BoardNativePlanRead} from "../src/v2/board-native-plan-read"
import { MaestroBoardPlanningHost } from "../src/v2/board-planning-host"
import { BoardDependencyTable } from "@orchestra/core/board/sql"
import { SessionTable, SessionInputTable } from "@orchestra/core/session/sql"
import { ProjectTable } from "@orchestra/core/project/sql"
import { SessionMessage } from "@orchestra/schema/session-message"
import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { Deferred, Effect, Exit, Layer, LayerMap, Option, Schema, Stream } from "effect"
import { LLMClient, LLMEvent, LLMError, TransportReason, type LLMRequest } from "@orchestra/llm"
import { AgentV2 } from "@orchestra/core/agent"
import { Board } from "@orchestra/core/board/board"
import { BoardNative } from "@orchestra/core/board/native"
import { BoardMetricFacts } from "@orchestra/core/board/metric-facts"
import { NativeSession } from "@orchestra/core/board/native-session"
import {BoardPlanningSession} from "@orchestra/core/board/planning-session"
import { atlas,units } from "./fixture/native-board-atlas"
import fs from "node:fs/promises"
import path from "node:path"
import { GitCli } from "@orchestra/core/git-cli"
import { FSUtil } from "@orchestra/core/fs-util"
import { SkillV2 } from "@orchestra/core/skill"
import { TaskGovernance } from "@orchestra/core/tool/task-governance"
import { AuthoringStore } from "@orchestra/relay/authoring/store"
import { AuthoringGraph } from "@orchestra/relay/authoring/graph"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { WorkflowRelayV2 } from "../src/v2/workflow/relay"
import { GovernanceRecordsV2 } from "../src/v2/governance/records"
import { WorkflowAdmissionV2 } from "../src/v2/governance/workflow-admission"
import type { Writer } from "@orchestra/schema/board"
import { Board as BoardSchema } from "@orchestra/schema/board"

import { BoardNativePlanning } from "../src/v2/board-native-planning"
import { ReviewResultV2 } from "../src/v2/governance/review-result"
import { BoardNativeReview } from "../src/v2/board-native-review"
import { BoardNativeEvidence } from "../src/v2/board-native-evidence"
import { MaestroReviewTools } from "../src/v2/tools/review"
import { HOST_FACTS,HOST_OUTCOMES,line,eligibleEntry,fenced } from "./fixture/lucy-governed-data"

import { BoardNativeAdmission } from "../src/v2/board-native-admission"
import { BoardNativeInsights } from "../src/v2/board-native-insights"
import { BoardNativeValidation } from "../src/v2/board-native-validation"
import { MaestroReviewRecords } from "../src/v2/tools/review-records"
import { MaestroPlanningTools } from "../src/v2/tools/planning"
import { eq } from "drizzle-orm"
import { Catalog } from "@orchestra/core/catalog"
import { Config } from "@orchestra/core/config"
import { Credential } from "@orchestra/core/credential"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNodePlatform } from "@orchestra/core/effect/app-node-platform"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { AppProcess } from "@orchestra/core/process"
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
import { SessionRecoveryControl, SessionStore, SessionV2, SessionInput } from "@orchestra/core/session"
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
const nativeBoardCase={boardNative:true as const,owner:"Prepare a CSV export; preserve original line breaks.\nShow the acceptance requirement.",second:"Second capture: missing access.",lost:"Third card: accepted transport then acknowledgment lost."}
type JourneyCase=Case|typeof nativeBoardCase
const isBoard=(s:JourneyCase):s is typeof nativeBoardCase=>"boardNative" in s
const fixtureTasks=[
 {key:'schema',title:'Specify CSV schema',goal:'Define accepted column order',workCard:"## Completeness Criteria\nSpecify every column.\n## Success Criteria\nColumn order exact.\n## Invariants\nExisting API preserved.\n## Quality Standards\nExplicit typed schema.\n## Definition of Done\nSchema reviewed.",dependsOn:[]},
 {key:'export',title:'Implement CSV export',goal:'Export using accepted schema',workCard:"## Completeness Criteria\nExport all rows.\n## Success Criteria\nCSV matches schema.\n## Invariants\nNo API regressions.\n## Quality Standards\nDeterministic output.\n## Definition of Done\nExport tests pass.",dependsOn:['schema']}
]
const readyAssessment={kind:"work",goal:"CSV export",known:[{text:"CSV requested",source:"stakeholder"}],proposals:[],unknowns:[],uncertainty:"Bounded fixture",activeWorkEffect:"none",reason:"Goal clear"}
const nativePlanText=["Draft proposal only.","```board-plan",JSON.stringify({goal:"CSV export",acceptance:["CSV downloads"]}),"```","```upstream-result",JSON.stringify({outcome:"done",artifacts:[{kind:"plan"}],blockers:[],risks:[],nextActions:["Validate planned scope"]}),"```"].join("\n")
function coldTurn(req:LLMRequest,data:{validationID:string;workCard:string}){
 const text=req.messages.filter(m=>m.role==='user').at(-1)?.content.flatMap(p=>p.type==='text'?[p.text]:[]).join('\n')??''
 const recorded=result(req,'board-cold-record');if(recorded){expect(recorded.name).toBe(MaestroReviewTools.names.review);expect(recorded.result.type).not.toBe('error');expect(JSON.stringify(recorded.result)).toContain('APPROVE');return answer('Native review receipt recorded.')}
 if(text.includes('Stage: entry.'))return answer(eligibleEntry())
 if(text.includes('artifact JSON:')&&!text.includes('entry stage returned no eligible record')){
  if(data.workCard.includes('Task decomposition (host-bound)')){expect(text).toContain('Task decomposition (host-bound)');expect(text).toContain('Specify CSV schema')}
  const start=text.indexOf(HOST_FACTS);if(start<0)throw Error('Actual host check facts absent');const facts=JSON.parse(text.slice(start+HOST_FACTS.length).split('\n')[0]);if(facts.blockers.length){
    const jsonAfter=(marker:string)=>{const n=text.indexOf(marker);if(n<0)throw Error('Missing '+marker);return JSON.parse(text.slice(n+marker.length).split('\n')[0])}
    const routing=jsonAfter("Routing record (embed it verbatim as the card's routing):\n")
    const scope=JSON.parse(line(text,'Scope: ')!)
    const coverage=text.includes('Coverage the host recorded:\n')?jsonAfter('Coverage the host recorded:\n'):{examined:[],notExamined:[{item:'required scanner',reason:'check-unavailable'}]}
    return answer(fenced('review-result',{outcome:'blocked',profile:routing.profile.id,tier:routing.tier.raise?.id??routing.tier.id,overlays:[],routing,scope,findings:[],questions:[],checks:facts.checks,coverage,handoffs:[],blockers:facts.blockers,risks:[],nextActions:['Provide the required analyzer sandbox dependencies in the authorized host.']}))
  }
  if(!req.tools.some(t=>t.name===MaestroReviewTools.names.review)){if(req.tools.some(t=>t.name==='discover_tools')&&!result(req,'board-review-discovery'))return call('board-review-discovery','discover_tools',{path:MaestroReviewTools.names.review});throw Error('Exact finish review tool not advertised')}
  const outcomes=text.indexOf(HOST_OUTCOMES);if(outcomes<0)throw Error('Actual host outcomes absent');const reviewInput={validationRecordID:data.validationID,workCard:data.workCard,stage:'plan',verdict:'APPROVE',findings:[],reviewMethodVersion:line(text,'reviewMethodVersion: '),routingDigest:line(text,'routingDigest: '),catalogDigest:line(text,'catalogDigest: '),items:JSON.parse(text.slice(outcomes+HOST_OUTCOMES.length).split('\n')[0]),artifact:JSON.parse(line(text,'artifact JSON: ')!),checks:JSON.parse(line(text,'checks JSON: ')!)};return call('board-cold-record',MaestroReviewTools.names.review,reviewInput)
 }
 throw Error('Unexpected actual cold review stage: '+text.slice(0,240))
}
function nativeTurn(spec:typeof nativeBoardCase,req:LLMRequest,position:number,planResponse:string){
  expect(req.tools).toHaveLength(0)
  const text=req.messages.filter(m=>m.role==="user").at(-1)?.content.flatMap(p=>p.type==="text"?[p.text]:[]).join("\n")
  if(position===0){expect(text).toContain("Board-host context");expect(text).toContain(JSON.stringify(spec.owner).slice(1,-1));return answer(["```board-admission",JSON.stringify(readyAssessment),"```"].join("\n"))}
  if(position===1){expect(text).toContain("tasks-v2");expect(text).toContain("Board-host assigned planning context");expect(text).toContain(JSON.stringify(spec.owner).slice(1,-1));return answer(planResponse)}
  if(position===2){expect(text).toContain(spec.second);return answer(["```board-admission",JSON.stringify({...readyAssessment,unknowns:["Missing access"],reason:"Material blocker"}),"```"].join("\n"))}
  if(position===3){expect(text).toContain(spec.lost);return answer(["```board-admission",JSON.stringify(readyAssessment),"```"].join("\n"))}
  if(position===4){expect(text).toContain(spec.lost);expect(text).toContain("Board-host assigned planning context");return Stream.fail(new LLMError({module:"fixture",method:"stream",reason:new TransportReason({message:"Accepted request; response acknowledgment deliberately lost"})}))}
  throw Error("Unexpected provider request in Board-native controlled journey")
}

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
const journey = (spec: JourneyCase) => Effect.gen(function* () {
  const directory = AbsolutePath.make(yield* worktree)
  const coreProjectID=isBoard(spec)?ProjectV2.ID.make('board-runner-fixture'):ProjectV2.ID.global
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
  let planResponse=nativePlanText
  let coldFixture:{validationID:string;workCard:string}|undefined
  const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("Unexpected provider metadata request"),
    generate: () => Effect.die("Unexpected provider generation"),
    stream: (request) => Stream.unwrap(Effect.sync(() => {
      const position = requests.push(request) - 1
      if(isBoard(spec)){if(position>=5){if(!coldFixture)throw Error("Cold fixture missing");return coldTurn(request,coldFixture)}return nativeTurn(spec,request,position,planResponse)}
      return turn(spec, request, position, !requests[0].tools.some((tool) => tool.name === TaskTool.name))
    })),
  }))
  const host = AppNodeBuilder.build(
    LayerNode.group([
      Board.node,GitCli.node,FSUtil.node,SkillV2.node,TaskGovernance.node,Config.node, Database.node, EventV2.node, AgentV2.node, Catalog.node, Integration.node,
      PermissionV2.node, PermissionSaved.node, SessionSubagentModels.node, SessionExecution.node,
      SessionV2.node, SessionStore.node, Credential.node, ModelExecution.node, ToolRegistry.node,
      ToolRegistry.toolsNode, TaskTool.node, MaestroSeats.node, MaestroToolsV2.node, node,
    ]),
    [
      ...ArsenalNative.nativeRegistryReplacements,
      ...MaestroGovernanceV2.replacements,
      [GovernanceBackgroundV2.sessionsNode, Layer.succeed(GovernanceBackgroundV2.Sessions, Option.none())],
      [Database.node, Database.layerFromPath(isBoard(spec)&&process.env.ORCHESTRA_LOCAL_TESTS==="1"&&process.env.BOARD_NATIVE_PLAN_FIXTURE_DB?process.env.BOARD_NATIVE_PLAN_FIXTURE_DB:":memory:")],
      [Board.node,makeGlobalNode({service:Board.Service,layer:Board.layerWith({poll:false}),deps:[Database.node,EventV2.node,Credential.node,AppProcess.node,Global.node]})],
      [Global.node, Global.layerWith({ data })],
      [Location.node, Layer.succeed(Location.Service, {
        directory, project: { id: coreProjectID, directory },
      })],
      [ProjectV2.node, Layer.succeed(ProjectV2.Service, ProjectV2.Service.of({
        resolve: (directory) => Effect.succeed({ id: coreProjectID, directory }),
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
      [Config.node, Layer.succeed(Config.Service, { entries: () => Effect.succeed(isBoard(spec)?[new Config.Document({type:"document",info:new Config.Info({maestro:{atlas:{projectID:coreProjectID,directory:"."}}})})]:[]) })],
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
        agent.native = true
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
    if(isBoard(spec)){
      const lucy=AgentV2.ID.make("lucy"),reviewer=roster.find(entry=>entry.memberId===lucy)
      if(!reviewer||!seats.has(lucy))return yield* Effect.die("Native review seat unavailable")
      yield* agents.transform(draft=>{draft.update(lucy,agent=>{agent.mode="subagent";agent.native=true;agent.system=renderPrompt(reviewer,reviewer.displayName);agent.description=Seats.all.lucy.description;agent.permissions=[...MaestroSeatsV2.floor(nativeProfiles[lucy]),...MaestroSeatsV2.visibility(lucy)]})})
      const shippedSkills=yield* SkillV2.Service
      yield* shippedSkills.transform(d=>d.source(SkillV2.DirectorySource.make({type:"directory",path:AbsolutePath.make(path.resolve(import.meta.dir,"../../../specialists/lucy/skills"))}),{first:true}))
    }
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
      if(isBoard(spec)){
        const reviewID=ModelV2.ID.make("cold-review-fixture")
        draft.model.update(providerID,reviewID,model=>{model.enabled=true;model.status="active";model.api={type:"aisdk",package:"@ai-sdk/openai",id:reviewID};model.limit={context:100_000,output:2_000}})
      }

    })
    const sessions = yield* SessionV2.Service
    const parent = yield* sessions.create({
      location: { directory }, agent: AgentV2.defaultID, model: ModelV2.Ref.make({ providerID, id }),
    })
if(isBoard(spec)){
  const {db}=yield* Database.Service,events=yield* EventV2.Service,store=yield* SessionStore.Service,board=yield* Board.Service,models=yield* SessionSubagentModels.Service,exec=yield* SessionExecution.Service
  const model=ModelV2.Ref.make({providerID,id})
const cli=yield* GitCli.Service,filesystem=yield* FSUtil.Service,config=yield* Config.Service,skills=yield* SkillV2.Service,governance=yield* TaskGovernance.Service
yield* atlas(directory,coreProjectID)
yield* Effect.promise(async()=>{await fs.mkdir(path.join(directory,"docs"),{recursive:true});await fs.writeFile(path.join(directory,"docs/plan.md"),"Controlled CSV plan with acceptance\n")})
for(const args of [["branch","-M","main"],["checkout","-b","board-native-plan"],["add","."],["commit","-m","Own context and plan fixture"]]){
  const r=yield* cli.run(["-c","user.email=fixture@example.com","-c","user.name=Fixture","-c","commit.gpgsign=false",...args],{cwd:directory})
  if(r.exitCode!==0)return yield* Effect.die(r.stderr.toString())
}
const authoringRoot=yield* worktree
const authoring=yield* AuthoringStore.open(authoringRoot,coreProjectID)
const saved=yield* authoring.save({body:yield* AuthoringGraph.project("Native runner CSV",{
  retry_budget:3,work_packages:[{id:"first",instructions:"Implement CSV",checklist:[{id:"check",cmd:"true"}]}],
})})
yield* authoring.publish(saved.id,saved.versionId)
const port:RelayWorkflowBinding.PublicationPort&{readonly knowledge:NonNullable<RelayWorkflowBinding.PublicationPort["knowledge"]>;readonly acceptance:typeof WorkflowRelayV2.ACCEPTANCE_CONTROLS}={
  projectID:coreProjectID,acceptance:WorkflowRelayV2.ACCEPTANCE_CONTROLS,use:read=>read(authoring),
  skills:()=>Effect.die("No skill selected"),knowledge:()=>Effect.die("No knowledge selected")
}
const publication=()=>Effect.succeed(port)
const field=(value:string)=>({value,source:"upstream" as const})
const proposal={tasks:fixtureTasks,workCard:"## Completeness Criteria\nCSV export included.\n## Success Criteria\nCSV matches accepted columns.\n## Invariants\nExisting API preserved.\n## Quality Standards\nTyped deterministic output.\n## Definition of Done\nRequired tests and receipts pass.",methodVersion:"plan-v1",goal:field("CSV export"),acceptance:[field("CSV downloads")],scope:[field("backend")],units:[units[0]],constraints:[],reviewRequirement:field("cold review"),assumptions:[],risks:[],workflow:{documentID:saved.id,parameters:{},writePaths:["src"]}}
planResponse=["Draft only.","```board-plan",JSON.stringify(proposal),"```","```upstream-result",JSON.stringify({outcome:"done",artifacts:[{kind:"plan",path:"docs/plan.md"}],blockers:[],risks:[],nextActions:["Validate planned scope"]}),"```"].join("\n")
const planServices={db,events,store,board,governance,atlas:{git:cli,fs:filesystem,config,skills},workflow:{
  observeHeld:()=>Effect.fail(new RelayWorkflowBinding.Held({reason:"No backend workflow in this test"})),
  verifyResolvedHeld:()=>Effect.fail(new RelayWorkflowBinding.Held({reason:"No backend workflow in this test"})),
  verifyIntegratedCandidate:()=>Effect.fail(new RelayWorkflowBinding.Held({reason:"No backend workflow in this test"})),
}}

  expect(parent.projectID).toBe(coreProjectID)
  yield* board.project({key:"PLN",name:"Native runner",repo:coreProjectID,reason:"Controlled fixture"})
  const snap=yield* board.snapshot("PLN")
  const cap=yield* board.nativeCapture(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:"CSV plan",body:spec.owner,epic:null})
  if(!cap.issue)return yield* Effect.die("Missing actual Board capture")
  const svc={db,events,store,board,sessions,models,execution:exec}
  const input={boardProjectID:snap.project.id,issueID:cap.issue.id,captureActivityID:cap.activity,authoritySessionID:parent.id,model}
  const stageFlag=process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE,taskFlag=process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PLAN
  const stageReceipt=yield* Effect.acquireUseRelease(Effect.sync(()=>{process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE='1';process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PLAN='1'}),()=>Effect.gen(function*(){
    const location=Location.Service.of({directory,project:{id:coreProjectID,directory}})
    const withLocation:Parameters<typeof MaestroBoardPlanningHost.make>[0]['withLocation']=(ref,use)=>ref.directory!==location.directory?Effect.fail('Unexpected fixture location'):use.pipe(Effect.provideService(Location.Service,location),Effect.provideService(AgentV2.Service,agents),Effect.provideService(Catalog.Service,catalog),Effect.provideService(MaestroSeats.Service,seats))
    const stageHost=MaestroBoardPlanningHost.make({...svc,withLocation})
    const rejected=(op:Effect.Effect<unknown,unknown>)=>Effect.exit(op).pipe(Effect.map(Exit.isFailure))
    const payload={projectID:snap.project.id,authoritySessionID:parent.id}
    const second=yield* sessions.create({location:{directory},agent:AgentV2.defaultID,model})
    const foreign=yield* sessions.create({location:{directory},agent:AgentV2.defaultID,model})
    const noModel=yield* sessions.create({location:{directory},agent:AgentV2.defaultID,model})
    yield* db.update(SessionTable).set({model:null}).where(eq(SessionTable.id,noModel.id)).run().pipe(Effect.orDie)
    expect(yield* rejected(stageHost.stage(coreProjectID,cap.issue!.id,{...payload,authoritySessionID:noModel.id}))).toBe(true)

    const foreignProject=ProjectV2.ID.make('fixture-foreign-stage')
    yield* db.insert(ProjectTable).values({id:foreignProject,worktree:directory,sandboxes:[]}).run().pipe(Effect.orDie)
    yield* db.update(SessionTable).set({project_id:foreignProject}).where(eq(SessionTable.id,foreign.id)).run().pipe(Effect.orDie)
    const a=yield* stageHost.options(coreProjectID,cap.issue!.id)
    expect(a.availability).toBe('available');expect(a.authorities.map(v=>v.sessionID).sort()).toEqual([parent.id,second.id].sort());expect(a.authorities.every(v=>v.model.id===model.id)).toBe(true)
    expect(yield* rejected(stageHost.stage(coreProjectID,cap.issue!.id,{...payload,authoritySessionID:foreign.id}))).toBe(true)
    expect(yield* rejected(stageHost.stage(foreignProject,cap.issue!.id,payload))).toBe(true)
    const legacy=(yield* board.issue({project:'PLN',title:'Existing legacy backlog',reason:'Fixture'})).issue!;expect((yield* stageHost.options(coreProjectID,legacy.id)).availability).toBe('unavailable')
    expect(yield* rejected(stageHost.stage(coreProjectID,legacy.id,payload))).toBe(true)
    yield* models.set(parent.id,{mode:'allowlist',models:[]})
    expect((yield* stageHost.options(coreProjectID,cap.issue!.id)).authorities.map(v=>v.sessionID)).toEqual([second.id]);expect(yield* rejected(stageHost.stage(coreProjectID,cap.issue!.id,payload))).toBe(true)
    yield* models.set(parent.id,{mode:'inherit'})
    yield* db.insert(BoardDependencyTable).values({issue_id:cap.issue!.id,depends_on_id:legacy.id}).run().pipe(Effect.orDie)
    expect(yield* rejected(stageHost.stage(coreProjectID,cap.issue!.id,payload))).toBe(true);expect(yield* board.nativeState('PLN',cap.issue!.number)).toBeUndefined()
    yield* db.delete(BoardDependencyTable).where(eq(BoardDependencyTable.issue_id,cap.issue!.id)).run().pipe(Effect.orDie)
    yield* board.settings('PLN',{budget_usd:0,reason:'Fixture resource policy'},'owner');expect((yield* stageHost.options(coreProjectID,cap.issue!.id)).availability).toBe('unavailable');expect(yield* rejected(stageHost.stage(coreProjectID,cap.issue!.id,payload))).toBe(true)
    yield* board.settings('PLN',{budget_usd:null,reason:'Fixture resource policy restored'},'owner')
    yield* board.hold('PLN',cap.issue!.number,{hold:true});expect(yield* rejected(stageHost.stage(coreProjectID,cap.issue!.id,payload))).toBe(true);yield* board.hold('PLN',cap.issue!.number,{hold:false})
    expect(yield* board.nativeState('PLN',cap.issue!.number)).toBeUndefined();expect(requests).toHaveLength(0)
    const interrupted=MaestroBoardPlanningHost.make({...svc,withLocation,sessions:{...sessions,prompt:(input,options)=>board.settings('PLN',{budget_usd:0,reason:'Fixture interruption before input'},'owner').pipe(Effect.orDie,Effect.andThen(sessions.prompt(input,options)))}})
    expect(yield* rejected(interrupted.stage(coreProjectID,cap.issue!.id,payload))).toBe(true)
    const partial=yield* board.nativeState('PLN',cap.issue!.number)
    const expectedChild=BoardNative.planningSessionID(snap.project.id,cap.issue!.id,parent.id)
    expect(partial?.revision).toBe(2);expect(partial?.bindings.archie).toBe(expectedChild)
    expect(yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,SessionV2.ID.make(expectedChild))).all().pipe(Effect.orDie)).toHaveLength(0)
    expect((yield* board.nativeJournal(coreProjectID,cap.issue!.id)).entries.map(v=>v.kind)).toEqual(['adopt','reserve-seat','bind'])
    expect(requests).toHaveLength(0)
    const partialJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
    const boundEvent=partialJournal.entries.at(-1)!
    const rawRoute=yield* NativeSession.committedDelivery(db,board,store,boundEvent.id)
    expect(rawRoute.intent.body).toBe(BoardNative.planningPrompt("CSV plan",spec.owner,"tasks-v2"))
    expect(yield* rejected(sessions.prompt({sessionID:SessionV2.ID.make(expectedChild),id:NativeSession.promptID(rawRoute.intent),prompt:{text:rawRoute.intent.body},delivery:"queue",resume:false}))).toBe(true)
    expect(yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,SessionV2.ID.make(expectedChild))).all().pipe(Effect.orDie)).toHaveLength(0)
    yield* board.settings('PLN',{budget_usd:null,reason:'Resource policy restored'},'owner')
    yield* db.update(SessionTable).set({model:{providerID:model.providerID,id:ModelV2.ID.make('cold-review-fixture')}}).where(eq(SessionTable.id,parent.id)).run().pipe(Effect.orDie)
    expect((yield* stageHost.options(coreProjectID,cap.issue!.id)).availability).toBe('unavailable')
    expect(yield* rejected(stageHost.stage(coreProjectID,cap.issue!.id,payload))).toBe(true)
    expect(yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,SessionV2.ID.make(expectedChild))).all().pipe(Effect.orDie)).toHaveLength(0)
    yield* db.update(SessionTable).set({model}).where(eq(SessionTable.id,parent.id)).run().pipe(Effect.orDie)
    const frameInterrupted=MaestroBoardPlanningHost.make({...svc,withLocation,sessions:{...sessions,prompt:(input,opts)=>input.id?.startsWith("msg_board_frame_")?Effect.die("Fixture interrupted after durable frame request before input"):sessions.prompt(input,opts)}})
    expect(yield* rejected(frameInterrupted.stage(coreProjectID,cap.issue!.id,payload))).toBe(true)
    const partialFrame=(yield* stageHost.options(coreProjectID,cap.issue!.id)).preparation!
    expect(partialFrame.planningStatus).toBe("queued");expect(partialFrame.planningInputID).not.toBeNull();expect(partialFrame.authorityStatus).toBe("request-recorded");expect(partialFrame.authorityInputID).toBeNull();expect(partialFrame.admissionOutcome).toBeNull()
    expect((yield* board.nativeJournal(coreProjectID,cap.issue!.id)).entries.map(v=>v.kind)).toEqual(['adopt','reserve-seat','bind']);expect(requests).toHaveLength(0)
    const partialBind=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).entries.find(e=>e.kind==="bind")!
    expect((yield* BoardNativeAdmission.inspectPreparation(svc,partialBind.id)).status).toBe("request-recorded")
    const receipt=yield* stageHost.stage(coreProjectID,cap.issue!.id,payload)
    expect(receipt.inputID).toBe(partialFrame.planningInputID);expect(receipt.authorityStatus).toBe("queued");expect(receipt.admissionOutcome).toBeNull()
    const authorityInput=yield* SessionInput.find(db,SessionMessage.ID.make(receipt.authorityInputID));expect(authorityInput?.sessionID).toBe(parent.id);expect(authorityInput?.promotedSeq).toBeUndefined()
    const authorityRow=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id,SessionMessage.ID.make(receipt.authorityInputID))).get().pipe(Effect.orDie);expect(authorityRow?.wake_requested).toBe(false)
    expect((yield* stageHost.options(coreProjectID,cap.issue!.id)).preparation).toEqual({planningInputID:receipt.inputID,planningStatus:"queued",authorityInputID:receipt.authorityInputID,authorityStatus:"queued",admissionOutcome:null})
    expect(receipt.status).toBe('queued');expect(receipt.authoritySessionID).toBe(parent.id);expect(receipt.sessionID).toBe(BoardNative.planningSessionID(snap.project.id,cap.issue!.id,parent.id));expect((yield* SessionInput.find(db,SessionMessage.ID.make(receipt.inputID)))?.promotedSeq).toBeUndefined()
    expect((yield* stageHost.options(coreProjectID,cap.issue!.id)).authorities.map(v=>v.sessionID)).toEqual([parent.id]);expect(yield* rejected(stageHost.stage(coreProjectID,cap.issue!.id,{...payload,authoritySessionID:second.id}))).toBe(true)
    delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PLAN
    expect(yield* stageHost.stage(coreProjectID,cap.issue!.id,payload)).toEqual(receipt)
    expect((yield* board.nativeState('PLN',cap.issue!.number))?.reservedSeats.archie?.prompt).toBe(rawRoute.intent.body)
    expect((yield* board.nativeJournal(coreProjectID,cap.issue!.id)).entries.map(v=>v.kind)).toEqual(['adopt','reserve-seat','bind']);expect(requests).toHaveLength(0)
    const admitted=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id,SessionMessage.ID.make(receipt.inputID))).get().pipe(Effect.orDie);expect(admitted?.wake_requested).toBe(false)
    const fifoCap=yield* board.nativeCapture(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:"FIFO staging fixture",body:"Additional planning scope, same FIFO",epic:null})
    const campaign=yield* board.nativeScope(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:"campaign-create",title:"FIFO campaign",authoritySessionID:second.id,memberWPIDs:[fifoCap.issue!.id,cap.issue!.id],acquiredWPIDs:[fifoCap.issue!.id],budgetUsd:null}})
    expect(campaign.kind).toBe("campaign")
    expect((yield* stageHost.options(coreProjectID,fifoCap.issue!.id)).authorities.map(v=>v.sessionID)).toEqual([second.id])
    expect(yield* rejected(stageHost.stage(coreProjectID,fifoCap.issue!.id,payload))).toBe(true)
    const capped=yield* board.nativeCapture(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:"Capped stage fixture",body:"Resource-held captured intention",epic:null})
    yield* board.nativeScope(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:"campaign-create",title:"Capped fixture",authoritySessionID:second.id,memberWPIDs:[capped.issue!.id],acquiredWPIDs:[capped.issue!.id],budgetUsd:10}})
    expect((yield* stageHost.options(coreProjectID,capped.issue!.id)).availability).toBe("unavailable")
    expect(yield* rejected(stageHost.stage(coreProjectID,capped.issue!.id,{...payload,authoritySessionID:second.id}))).toBe(true)
    expect(yield* board.nativeState("PLN",capped.issue!.number)).toBeUndefined()
    const edited=yield* board.nativeCapture(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:"Changed captured intention",body:"Original",epic:null})
    yield* board.issue({project:"PLN",number:edited.issue!.number,body:"Changed legacy text",reason:"Controlled fixture"})
    expect((yield* stageHost.options(coreProjectID,edited.issue!.id)).availability).toBe("unavailable")
    expect(yield* rejected(stageHost.stage(coreProjectID,edited.issue!.id,{...payload,authoritySessionID:second.id}))).toBe(true)
    expect(yield* rejected(board.nativeScope(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:"campaign-create",title:"Edited capture",authoritySessionID:second.id,memberWPIDs:[edited.issue!.id],acquiredWPIDs:[edited.issue!.id],budgetUsd:null}}))).toBe(true)
    const ordinaryID=SessionMessage.ID.create()
    yield* sessions.prompt({sessionID:second.id,id:ordinaryID,prompt:{text:"Previously queued owner message"},delivery:"queue",resume:false})
    const fifo=yield* stageHost.stage(coreProjectID,fifoCap.issue!.id,{...payload,authoritySessionID:second.id})
    const ordinary=yield* SessionInput.find(db,ordinaryID),queuedFrame=yield* SessionInput.find(db,SessionMessage.ID.make(fifo.authorityInputID))
    expect(ordinary?.promotedSeq).toBeUndefined();expect(queuedFrame?.promotedSeq).toBeUndefined();expect(ordinary!.admittedSeq).toBeLessThan(queuedFrame!.admittedSeq);expect(requests).toHaveLength(0)
    expect(yield* BoardNativeAdmission.metricFrame(svc,fifo.dispatchEventID)).toBeNull()
    // Controlled interruption after queue promotion: no provider or decision is asserted.
    expect(yield* SessionInput.promoteNextQueued(db,events,second.id)).toBe(true)
    expect(yield* SessionInput.promoteNextQueued(db,events,second.id)).toBe(true)
    expect(yield* BoardNativeAdmission.inspectPreparation(svc,fifo.dispatchEventID)).toMatchObject({inputID:fifo.authorityInputID,status:"promoted",outcome:null})
    expect(yield* BoardNativeAdmission.metricFrame(svc,fifo.dispatchEventID)).toMatchObject({sessionID:second.id,issueID:fifoCap.issue!.id,fromSeq:expect.any(Number),toSeq:null})
    expect(requests).toHaveLength(0)

    const policyFlag=process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_EXECUTION_PLAN
    yield* Effect.acquireUseRelease(Effect.sync(()=>{delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_EXECUTION_PLAN}),()=>Effect.gen(function*(){
     const policyCap=yield* board.nativeCapture(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:'Owner configured planning',body:'Named case policy fixture',epic:null})
     if(!policyCap.issue)return yield* Effect.die('Expected policy fixture capture')
     const policyRoot=yield* sessions.create({location:{directory},agent:AgentV2.defaultID,model}),policyPayload={projectID:snap.project.id,authoritySessionID:policyRoot.id}
     const policy=yield* board.nativeScope(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:'wp-acceptance-policy-set',issueID:policyCap.issue.id,expectedRevision:-1,selection:{mode:'local-maestro-linear-named-v1',requiredCases:[{file:'test/policy.test.ts',name:'fixture case',minAssertions:1}]}}})
     expect(policy.policyRevision).toBe(0)
     expect(yield* stageHost.options(coreProjectID,policyCap.issue.id)).toMatchObject({availability:'unavailable',reason:'Owner WP acceptance policy requires the tasks-v3 planning method.',authorities:[],preparation:null})
     const denied=yield* Effect.exit(stageHost.stage(coreProjectID,policyCap.issue.id,policyPayload));expect(Exit.isFailure(denied)).toBe(true);if(Exit.isFailure(denied))expect(String(denied.cause)).toContain('Owner WP acceptance policy requires the tasks-v3 planning method.')
     expect(yield* board.nativeState('PLN',policyCap.issue.number)).toBeUndefined();expect((yield* board.nativeJournal(coreProjectID,policyCap.issue.id)).entries).toEqual([]);expect(requests).toHaveLength(0)
     process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_EXECUTION_PLAN='1'
     expect((yield* stageHost.options(coreProjectID,policyCap.issue.id)).availability).toBe('available')
     const policyStage=yield* stageHost.stage(coreProjectID,policyCap.issue.id,policyPayload)
     const policyState=yield* board.nativeState('PLN',policyCap.issue.number)
     expect(BoardNative.planningMethod(policyCap.issue.title,policyCap.issue.body,policyState!.reservedSeats.archie!.prompt)).toBe('tasks-v3')
     expect(policyStage.status).toBe('queued');expect(policyStage.authorityStatus).toBe('queued')
     for(const id of [policyStage.inputID,policyStage.authorityInputID]){const q=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id,SessionMessage.ID.make(id))).get().pipe(Effect.orDie);expect(q?.promoted_seq).toBeNull();expect(q?.wake_requested).toBe(false)}
     delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_EXECUTION_PLAN
     expect((yield* stageHost.options(coreProjectID,policyCap.issue.id)).availability).toBe('available');expect(yield* stageHost.stage(coreProjectID,policyCap.issue.id,policyPayload)).toEqual(policyStage);expect(requests).toHaveLength(0)
    }),()=>Effect.sync(()=>{if(policyFlag===undefined)delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_EXECUTION_PLAN;else process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_EXECUTION_PLAN=policyFlag}))
    return receipt
  }),()=>Effect.sync(()=>{if(stageFlag===undefined)delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE;else process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE=stageFlag;if(taskFlag===undefined)delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PLAN;else process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PLAN=taskFlag}))
  const prepared=yield* BoardNativePlanning.stage(svc,input)
  expect(prepared.child.id).toBe(stageReceipt.sessionID);expect(prepared.route.intent.eventID).toBe(stageReceipt.dispatchEventID)
  const frame=yield* BoardNativeAdmission.stageAuthority(svc,prepared.route.intent.eventID)
  expect(frame.messageID).toBe(stageReceipt.authorityInputID)
  const refused=(op:Effect.Effect<unknown,unknown,never>)=>Effect.exit(op).pipe(Effect.map(Exit.isFailure))
  expect(yield* refused(BoardNativePlanning.run(svc,input))).toBe(true)
  expect(yield* refused(sessions.resume(prepared.child.id))).toBe(true)
  expect(yield* refused(runner.run({sessionID:prepared.child.id,force:false}))).toBe(true)
  expect(yield* refused(runner.run({sessionID:parent.id,force:false}))).toBe(true)
  expect(requests).toHaveLength(0)
  expect((yield* sessions.context(prepared.child.id))).toHaveLength(0)
  expect((yield* sessions.context(parent.id))).toHaveLength(0)
  // Second independent card is genuinely assessed, but material blocker never opens its planning provider.
  const cap2=yield* board.nativeCapture(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:"Blocked plan",body:spec.second,epic:null})
  if(!cap2.issue)return yield* Effect.die("Second capture missing")
  const input2={...input,issueID:cap2.issue.id,captureActivityID:cap2.activity}
  const p2=yield* BoardNativePlanning.stage(svc,input2)
  const frame2=yield* BoardNativeAdmission.stageAuthority(svc,p2.route.intent.eventID)
  expect(yield* refused(BoardNativeAdmission.runAuthority(svc,p2.route.intent.eventID))).toBe(true)
  expect(requests).toHaveLength(0)
  const checkpointHost=MaestroBoardPlanningHost.make({...svc,withLocation:()=>Effect.die('Recorded checkpoint must not acquire model catalog'),withSettlement:(p,use)=>p.id===parent.id?use(planServices,publication):Effect.fail('Wrong fixture parent')})
  const checkpointInput={projectID:snap.project.id,dispatchEventID:prepared.route.intent.eventID,expectedRevision:prepared.route.scope.revision,checkpoint:'admission' as const}
  const withReconcile=<A,E>(operation:Effect.Effect<A,E>)=>Effect.acquireUseRelease(Effect.sync(()=>{const previous=[process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE,process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE] as const;process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE='1';process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE='1';return previous}),()=>operation,previous=>Effect.sync(()=>{for(const [i,key] of ['ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE','ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE'].entries()){const value=previous[i];if(value===undefined)delete process.env[key];else process.env[key]=value}}))
  const reconcile=(issueID:string,input:Parameters<typeof checkpointHost.reconcile>[2])=>withReconcile(checkpointHost.reconcile(coreProjectID,issueID,input))
  expect(yield* refused(Effect.acquireUseRelease(Effect.sync(()=>{const prior=process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE;delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE;return prior}),()=>checkpointHost.reconcile(coreProjectID,cap.issue!.id,checkpointInput),prior=>Effect.sync(()=>{if(prior!==undefined)process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE=prior})))).toBe(true)
  expect(yield* refused(reconcile(cap.issue.id,checkpointInput))).toBe(true)
  expect(yield* refused(reconcile(cap.issue.id,{...checkpointInput,expectedRevision:checkpointInput.expectedRevision+1}))).toBe(true)
  expect(yield* refused(reconcile(cap2.issue.id,checkpointInput))).toBe(true)
  expect(yield* refused(reconcile(cap.issue.id,{...checkpointInput,checkpoint:'plan'}))).toBe(true);expect(requests).toHaveLength(0)
  const drained=yield* exec.exclusive(parent.id,exec.withRunner(parent.id,r=>BoardPlanningSession.withFrameRun(db,parent.id,frame.messageID,r.run({sessionID:parent.id,force:false}))),{discardPending:false})
  expect(Option.isSome(drained)).toBe(true)
  expect(yield* BoardNativeAdmission.readRecorded(svc,prepared.route.intent.eventID)).toBeUndefined()
  const modelRace=yield* Effect.exit(BoardNativeAdmission.settle(svc,prepared.route.intent.eventID,db.update(SessionTable).set({model:{providerID:model.providerID,id:ModelV2.ID.make('cold-review-fixture')}}).where(eq(SessionTable.id,parent.id)).run().pipe(Effect.orDie,Effect.asVoid)))
  expect(Exit.isFailure(modelRace)).toBe(true);expect((yield* store.get(parent.id))?.model).toEqual(model)
  expect(yield* BoardNativeAdmission.readRecorded(svc,prepared.route.intent.eventID)).toBeUndefined();expect(requests).toHaveLength(1)
  const beforeAdmissionInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforeAdmissionFacts=yield* BoardMetricFacts.read(db,[parent.id,prepared.child.id])
  yield* board.settings('PLN',{budget_usd:0,reason:'Checkpoint cap'},'owner')
  expect(yield* refused(reconcile(cap.issue.id,checkpointInput))).toBe(true)
  expect(yield* BoardNativeAdmission.readRecorded(svc,prepared.route.intent.eventID)).toBeUndefined()
  yield* board.settings('PLN',{budget_usd:null,reason:'Restore checkpoint cap'},'owner')
  const ready=yield* reconcile(cap.issue.id,checkpointInput)
  expect(ready).toMatchObject({kind:'admission-recorded',outcome:'READY_TO_DRAFT',receiptID:frame.receiptID})
  expect(yield* reconcile(cap.issue.id,checkpointInput)).toEqual(ready)
  expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(beforeAdmissionInputs)
  expect(yield* BoardMetricFacts.read(db,[parent.id,prepared.child.id])).toEqual(beforeAdmissionFacts)
  const readyReceipt=yield* BoardNativeAdmission.verify(svc,prepared.route.intent.eventID)

  expect(readyReceipt.record.outcome).toBe("READY_TO_DRAFT")
  expect(yield* BoardNativeAdmission.inspectPreparation(svc,prepared.route.intent.eventID)).toMatchObject({inputID:frame.messageID,status:"promoted",outcome:"READY_TO_DRAFT"})
  expect(readyReceipt.record.messageID).toBe(frame.messageID)
  expect((yield* SessionInput.find(db,frame.messageID))?.promotedSeq).not.toBeUndefined()
  expect((yield* BoardNativeAdmission.runAuthority(svc,prepared.route.intent.eventID)).id).toBe(readyReceipt.id)
  expect(requests).toHaveLength(1)
  expect((yield* SessionInput.find(db,frame2.messageID))?.promotedSeq).toBeUndefined()
  expect(yield* BoardNativeAdmission.metricFrame(svc,p2.route.intent.eventID)).toBeNull()
  // An actual owner hold blocks a valid previously staged dispatch before provider.
  yield* board.hold("PLN",cap.issue.number,{hold:true})
  expect(yield* refused(BoardNativePlanning.run(svc,input))).toBe(true)
  expect(requests).toHaveLength(1)
  yield* board.hold("PLN",cap.issue.number,{hold:false})
  const executed=yield* BoardNativePlanning.run(svc,input)
  expect(executed.admission.id).toBe(readyReceipt.id)
  expect(executed.reply.reply.agent).toBe("archie")
  expect(executed.reply.reply.model).toEqual(model)
  expect(executed.reply.reply.content).toEqual([expect.objectContaining({type:"text",text:planResponse})])
  expect((yield* SessionInput.find(db,executed.reply.promptID))?.promotedSeq).not.toBeUndefined()
  expect((yield* BoardNativePlanning.run(svc,input)).reply.replyID).toBe(executed.reply.replyID)
  expect(requests).toHaveLength(2)
  expect((yield* board.nativeState("PLN",cap.issue.number))?.column).toBe("archie-plan")
const writer:Writer={kind:"seat",seat:"archie",sessionID:prepared.child.id,messageID:executed.reply.replyID,callID:null,model}
const bogus={kind:"result" as const,outcome:"plan-ready" as const,sessionID:prepared.child.id,receiptRef:"evt_missing_plan",candidateRef:"evt_missing_plan",requiresMandate:true}
expect(yield* refused(board.nativeCommandWithHost({project:"PLN",number:cap.issue.number,commandID:"negative-unproven-plan",expectedRevision:prepared.route.scope.revision,action:bogus},writer,{verify:()=>Effect.succeed(bogus)}))).toBe(true)
const dirtyPath=path.join(directory,"dirty-native-validation.txt")
yield* Effect.promise(()=>fs.writeFile(dirtyPath,"Dirty readiness control."))
expect(yield* refused(reconcile(cap.issue.id,{...checkpointInput,checkpoint:'plan'}))).toBe(true)
expect((yield* board.nativeState("PLN",cap.issue.number))?.column).toBe("archie-plan")
expect((yield* board.nativeJournal(coreProjectID,cap.issue.id)).entries.filter(e=>e.kind==="result")).toHaveLength(0)
yield* Effect.promise(()=>fs.rm(dirtyPath))
const actualPlan=yield* MaestroPlanningTools.recordBoardPlan(planServices,publication,{eventID:prepared.route.intent.eventID,authorMessageID:executed.reply.replyID})
const unqualified={...bogus,receiptRef:actualPlan.record.planRevisionID,candidateRef:actualPlan.record.planRevisionID}
expect(yield* refused(board.nativeCommandWithHost({project:"PLN",number:cap.issue.number,commandID:"negative-unqualified-plan",expectedRevision:prepared.route.scope.revision,action:unqualified},writer,{verify:()=>Effect.succeed(unqualified)}))).toBe(true)
const beforeGraphValidation=yield* BoardNativeValidation.qualify(planServices,actualPlan.record.planRevisionID,prepared.route.guard)
const graph=BoardNative.taskGraphFromWorkCard(snap.project.id,cap.issue.id,beforeGraphValidation.id,beforeGraphValidation.workCard)
if(!graph)return yield* Effect.die("Task graph proof missing")
const rootID=BoardNative.taskID(snap.project.id,cap.issue.id,"schema"),dependentID=BoardNative.taskID(snap.project.id,cap.issue.id,"export")
expect(graph).toMatchObject({validationRef:beforeGraphValidation.id,workCardHash:beforeGraphValidation.workCardHash,tasks:[{id:rootID,dependsOn:[]},{id:dependentID,dependsOn:[rootID]}]})
expect(graph.tasks[0]!.definitionHash).not.toBe(graph.tasks[1]!.definitionHash)
for(const [index,action] of [unqualified,{...unqualified,taskGraph:{...graph,tasks:graph.tasks.map((t,i)=>i===0?{...t,definitionHash:"0".repeat(64)}:t)}},{...unqualified,taskGraph:{...graph,tasks:graph.tasks.map((t,i)=>i===1?{...t,dependsOn:[]}:t)}}].entries()){
 expect(yield* refused(board.nativeCommandWithHost({project:"PLN",number:cap.issue.number,commandID:"negative-graph-"+index,expectedRevision:prepared.route.scope.revision,action},writer,{verify:()=>Effect.succeed(action)}))).toBe(true)
}
expect((yield* board.nativeState("PLN",cap.issue.number))?.column).toBe("archie-plan")
const beforeSettleInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforeSettleFacts=yield* BoardMetricFacts.read(db,[parent.id,prepared.child.id])
const planCheckpoint=yield* reconcile(cap.issue.id,{...checkpointInput,checkpoint:'plan'})
expect(planCheckpoint.kind).toBe('plan-ready')
const settlement=yield* BoardNativePlanning.readSettledPlanning(planServices,prepared.route.intent.eventID)
if(!settlement)return yield* Effect.die('Expected actual reconciled plan-ready receipt')
expect(planCheckpoint).toMatchObject({planRef:settlement.planRef,eventID:settlement.eventID})
expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(beforeSettleInputs)
expect(yield* BoardMetricFacts.read(db,[parent.id,prepared.child.id])).toEqual(beforeSettleFacts)
yield* board.settings('PLN',{budget_usd:0,reason:'Historical replay cap'},'owner')
expect(yield* reconcile(cap.issue.id,{...checkpointInput,checkpoint:'plan'})).toEqual(planCheckpoint)
expect(yield* reconcile(cap.issue.id,checkpointInput)).toEqual(ready)
yield* board.settings('PLN',{budget_usd:null,reason:'Restore cap'},'owner')
expect(settlement.state.column).toBe("lucy-plan")
expect(settlement.state.planRef).toBe(settlement.planRef)
expect(settlement.state.mandateRequired).toBe(true)
expect(settlement.state.taskGraph).toEqual(graph)
expect(settlement.replayed).toBe(true)
const replayed=yield* BoardNativePlanning.settlePlanning(planServices,publication,prepared.route.intent.eventID)
expect(replayed.replayed).toBe(true)
expect(replayed.planRef).toBe(settlement.planRef)
expect(replayed.eventID).toBe(settlement.eventID)
expect(replayed.state.taskGraph).toEqual(graph)
const plan=yield* GovernanceRecordsV2.readWorkflowRevision(db,settlement.planRef)
const validationID="evt_maestro_validation_"+MaestroReviewRecords.hash([parent.id,"board-wp-"+plan.revisionHash])
expect(settlement.state.taskGraph?.validationRef).toBe(validationID)
const qualified=yield* BoardNativeValidation.verify(planServices,plan.id,validationID,true)
expect(qualified.outcome).toBe("VALID")
expect(qualified.checks.map(c=>[c.id,c.status])).toEqual(["admission","atlas-context","author-provenance","contract-sections","task-contracts","workflow-binding"].map(id=>[id,"PASS"]))
const definition=yield* MaestroPlanningTools.readBoardDefinition(planServices,plan);expect(definition.tasks?.map(t=>t.key)).toEqual(["schema","export"]);expect(qualified.workCardHash).toBe(MaestroReviewRecords.workCardHash(definition.workCard));expect(qualified.workCard).toContain("Task decomposition (host-bound)");expect(qualified.workCard).toContain("Specify CSV schema")
expect(qualified.contextRecordID).toBeTruthy()
expect(qualified.reviewBaseSHA).toBeTruthy()
const readyJournal=yield* board.nativeJournal(coreProjectID,cap.issue.id)
const readySeq=readyJournal.entries.find(e=>e.id===settlement.eventID)!.seq
const reader={db,store,board,events:{...events,publish:()=>Effect.die("Plan read must not publish")}}
const publicPlan=yield* BoardNativePlanRead.read(reader,coreProjectID,cap.issue.id,readySeq)
if(publicPlan.kind!=="verified")return yield* Effect.die("Expected actual verified plan")
expect(publicPlan.planRef).toBe(plan.id);expect(publicPlan.readiness.validationID).toBe(validationID);expect(publicPlan.sections).toHaveLength(5)
expect(publicPlan.sections.map(s=>s.title).sort()).toEqual(["Completeness Criteria","Definition of Done","Invariants","Quality Standards","Success Criteria"])
expect(publicPlan.review.status).toBe("pending");expect(publicPlan.goal).toEqual(plan.goal)
const schemaID=BoardNativeTaskPlan.taskID(snap.project.id,cap.issue.id,"schema"),exportID=BoardNativeTaskPlan.taskID(snap.project.id,cap.issue.id,"export")
expect(publicPlan.tasks).toHaveLength(2)
expect(publicPlan.tasks).toMatchObject([{id:schemaID,key:"schema",definitionStatus:"proposed",dependsOn:[]},{id:exportID,key:"export",definitionStatus:"proposed",dependsOn:[schemaID]}])
expect(publicPlan.tasks?.every(t=>t.sections.length===5&&t.executionReadiness==="awaiting-plan-review")).toBe(true)

expect(JSON.stringify(publicPlan)).not.toContain("Board-host assigned planning context")
expect(yield* refused(BoardNativePlanRead.read(reader,coreProjectID,"bis_unrelated",readySeq))).toBe(true)
expect(yield* refused(BoardNativePlanRead.read(reader,coreProjectID,cap.issue.id,readyJournal.through!+1))).toBe(true)
expect((yield* BoardNativePlanRead.read(reader,coreProjectID,cap.issue.id,readySeq-1)).kind).toBe("not-planned")

const valRow=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(validationID))).get().pipe(Effect.orDie)
if(!valRow||!valRow.data||typeof valRow.data!=="object")return yield* Effect.die("Native validation row missing")
yield* db.update(EventV2.EventTable).set({data:{...valRow.data,workCard:"forged"}}).where(eq(EventV2.EventTable.id,valRow.id)).run().pipe(Effect.orDie)
expect(yield* refused(BoardNativeValidation.verify(planServices,plan.id,validationID,true))).toBe(true)
expect(yield* refused(BoardNativePlanRead.read(reader,coreProjectID,cap.issue.id,readySeq))).toBe(true)
yield* db.update(EventV2.EventTable).set({data:valRow.data}).where(eq(EventV2.EventTable.id,valRow.id)).run().pipe(Effect.orDie)
yield* db.insert(EventV2.EventSequenceTable).values({aggregate_id:"fixture_wrong_validation_aggregate",seq:valRow.seq}).run().pipe(Effect.orDie)
yield* db.update(EventV2.EventTable).set({aggregate_id:"fixture_wrong_validation_aggregate"}).where(eq(EventV2.EventTable.id,valRow.id)).run().pipe(Effect.orDie)
expect(yield* refused(BoardNativePlanRead.read(reader,coreProjectID,cap.issue.id,readySeq))).toBe(true)
yield* db.update(EventV2.EventTable).set({aggregate_id:valRow.aggregate_id}).where(eq(EventV2.EventTable.id,valRow.id)).run().pipe(Effect.orDie)
yield* db.delete(EventV2.EventSequenceTable).where(eq(EventV2.EventSequenceTable.aggregate_id,"fixture_wrong_validation_aggregate")).run().pipe(Effect.orDie)

yield* Effect.promise(()=>fs.writeFile(dirtyPath,"Post-validation dirtiness control."))
expect(yield* refused(BoardNativeValidation.verify(planServices,plan.id,validationID,true))).toBe(true)
expect((yield* BoardNativeValidation.verify(planServices,plan.id,validationID,false)).id).toBe(validationID)
expect(yield* BoardNativePlanRead.read(reader,coreProjectID,cap.issue.id,readySeq)).toEqual(publicPlan)
yield* Effect.promise(()=>fs.rm(dirtyPath))
expect((yield* BoardNativeValidation.verify(planServices,plan.id,validationID,true)).id).toBe(validationID)

expect(plan.revision).toBe("v4")
expect(plan.admissionMessageID).toBe(readyReceipt.id)
expect(plan.upstreamAttribution).toMatchObject({schema:"maestro-upstream-board-v1",authorSessionID:prepared.child.id,authorMessageID:executed.reply.replyID,dispatch:{eventID:prepared.route.intent.eventID,issueID:cap.issue.id}})
yield* WorkflowAdmissionV2.upstream(planServices,plan)
expect((yield* board.nativeJournal(coreProjectID,cap.issue.id)).entries.filter(e=>e.kind==="result")).toMatchObject([{id:settlement.eventID,outcome:"plan-ready",to:"lucy-plan",receiptRef:settlement.planRef}])
expect(requests).toHaveLength(2)

  // Second independent queued frame is assessed next, but material blocker never opens its planning provider.
  const drain2=yield* exec.exclusive(parent.id,exec.withRunner(parent.id,r=>BoardPlanningSession.withFrameRun(db,parent.id,frame2.messageID,r.run({sessionID:parent.id,force:false}))),{discardPending:false})
  expect(Option.isSome(drain2)).toBe(true)
  const secondCheckpoint={projectID:snap.project.id,dispatchEventID:p2.route.intent.eventID,expectedRevision:p2.route.scope.revision,checkpoint:'admission' as const}
  const clarify=yield* reconcile(cap2.issue.id,secondCheckpoint)
  expect(clarify).toMatchObject({kind:'admission-recorded',outcome:'CLARIFY'})
  const r2=yield* BoardNativeAdmission.readRecorded(svc,p2.route.intent.eventID)
  expect(r2?.record.outcome).toBe("CLARIFY")
  expect(yield* reconcile(cap2.issue.id,secondCheckpoint)).toEqual(clarify)
  expect(yield* refused(reconcile(cap2.issue.id,{...secondCheckpoint,checkpoint:'plan'}))).toBe(true)
  expect(yield* BoardNativeAdmission.inspectPreparation(svc,p2.route.intent.eventID)).toMatchObject({inputID:frame2.messageID,status:"promoted",outcome:"CLARIFY"})
  expect((yield* SessionInput.find(db,frame2.messageID))?.promotedSeq).not.toBeUndefined()
  expect(yield* refused(BoardNativePlanning.run(svc,input2))).toBe(true)
  expect(yield* refused(BoardNativePlanning.settlePlanning(planServices,publication,p2.route.intent.eventID))).toBe(true)
  expect((yield* board.nativeState("PLN",cap2.issue.number))?.column).toBe("archie-plan")
  expect(yield* refused(BoardNativeAdmission.verify(svc,p2.route.intent.eventID,readyReceipt.id))).toBe(true)
  expect(requests).toHaveLength(3)
  const metricFirst=yield* BoardNativeAdmission.metricFrame(svc,prepared.route.intent.eventID)
  const metricSecond=yield* BoardNativeAdmission.metricFrame(svc,p2.route.intent.eventID)
  if(!metricFirst||!metricSecond)return yield* Effect.die("Expected actual promoted frame boundaries")
  expect(metricFirst.fromSeq).toBeLessThan(metricSecond.fromSeq)
  expect(metricFirst.toSeq).toBe(metricSecond.fromSeq)
  const metadata=yield* BoardMetricFacts.read(db,[parent.id,prepared.child.id,parent.id])
  expect(metadata).toHaveLength(6)
  expect(metadata.every(r=>!("prompt" in r)&&!("text" in r)&&!("error" in r)&&!("toolInput" in r))).toBe(true)
  const measured=BoardMetricFacts.facts(metadata,{direct:new Map([[prepared.child.id,new Set([cap.issue.id])]]),windows:[metricFirst,metricSecond]})
  expect(measured.invalid).toBe(0)
  expect(measured.facts).toHaveLength(3)
  expect(measured.facts.filter(f=>f.sessionID===parent.id).map(f=>[f.seat,f.model,f.allocation])).toEqual([["maestro",model.id,{kind:"owned",issueID:cap.issue.id}],["maestro",model.id,{kind:"owned",issueID:cap2.issue.id}]])
  expect(measured.facts.find(f=>f.sessionID===prepared.child.id)).toMatchObject({seat:"archie",model:model.id,allocation:{kind:"owned",issueID:cap.issue.id}})
  expect(measured.facts.every(f=>f.usd===null)).toBe(true)
  const metricDates=metadata.flatMap(r=>r.at===null?[]:[r.at]).sort((a,b)=>a-b)
  const metricQuery={period:"custom",timezone:"UTC",fromDate:new Date(metricDates[0]!).toISOString().slice(0,10),toDate:new Date(metricDates.at(-1)!).toISOString().slice(0,10),scope:"project"} as const
  const insights=yield* BoardNativeInsights.read(svc,coreProjectID,metricQuery)
  if(insights.kind!=="bound")return yield* Effect.die("Actual project insights unsupported")
  expect(insights.totals).toMatchObject({started:3,settled:3,usd:null,knownCost:0,unknownCost:3})
  expect(insights.byWP.find(x=>x.issueID===cap.issue!.id)?.metrics.started).toBe(2)
  expect(insights.byWP.find(x=>x.issueID===cap2.issue!.id)?.metrics.started).toBe(1)
  expect(insights.byModel.map(x=>[x.seat,x.provider,x.model,x.variant,x.metrics.started])).toEqual([["archie",model.providerID,model.id,model.variant??null,1],["maestro",model.providerID,model.id,model.variant??null,2]])
  expect(insights.unallocatedRootActivity).toMatchObject({started:0,usd:null})
  expect(insights.coverage).toMatchObject({invalidMetadata:0,unavailableAttribution:0,ambiguousFacts:0,taskExecution:"unqualified",budgetEnforcement:"unqualified"})
  const nativeProject=yield* board.nativeProject(coreProjectID)
  if(nativeProject.kind!=="bound")return yield* Effect.die("Expected project")
  const fifoCampaign=nativeProject.campaigns.find(c=>c.title==="FIFO campaign")!
  const campaignInsights=yield* BoardNativeInsights.read(svc,coreProjectID,{...metricQuery,scope:"campaign",scopeID:fifoCampaign.campaignID})
  expect(campaignInsights).toMatchObject({kind:"bound",memberCount:2,sharedWPCount:1,membership:"campaign-acquired",totals:{started:0,usd:null},byWP:[{issueID:fifoCampaign.acquiredWPIDs[0]}],unallocatedRootActivity:null})
  const wpInsights=yield* BoardNativeInsights.read(svc,coreProjectID,{...metricQuery,scope:"wp",scopeID:cap.issue.id})
  expect(wpInsights).toMatchObject({kind:"bound",totals:{started:2},byWP:[{issueID:cap.issue.id}]})
  expect(yield* refused(BoardNativeInsights.read(svc,coreProjectID,{...metricQuery,scope:"wp",scopeID:"foreign"}))).toBe(true)
  expect(yield* refused(BoardNativeInsights.read(svc,coreProjectID,{...metricQuery,timezone:"invalid"}))).toBe(true)
  expect(yield* refused(BoardNativeInsights.read(svc,coreProjectID,{...metricQuery,fromDate:"2027-02-02",toDate:"2027-02-01"}))).toBe(true)
  const metricSprint=yield* board.nativeScope(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:"sprint-set",sprintID:null,expectedRevision:-1,title:"Metric test grouping",memberWPIDs:[cap.issue.id,cap2.issue.id]}})
  expect(yield* BoardNativeInsights.read(svc,coreProjectID,{...metricQuery,scope:"sprint",scopeID:metricSprint.scopeID})).toMatchObject({kind:"bound",totals:{started:3},membership:"current-membership"})
  yield* board.nativeScope(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:"sprint-set",sprintID:BoardSchema.SprintID.make(metricSprint.scopeID),expectedRevision:0,title:"Metric test grouping",memberWPIDs:[cap2.issue.id]}})
  expect(yield* BoardNativeInsights.read(svc,coreProjectID,{...metricQuery,scope:"sprint",scopeID:metricSprint.scopeID})).toMatchObject({kind:"bound",totals:{started:1},membership:"current-membership"})
  expect(yield* BoardNativeInsights.read(svc,coreProjectID,metricQuery)).toMatchObject({kind:"bound",totals:{started:3}})
  const directProof=yield* BoardMetricFacts.lineage(db,coreProjectID,snap.project.id,new Map([[prepared.child.id,new Set([cap.issue.id,cap2.issue.id])],[p2.child.id,new Set([cap2.issue.id])],["missing",new Set([cap.issue.id])]]),new Set([parent.id,"missing-root"]))
  expect(directProof.unavailable).toBe(2)
  expect(directProof.roots).toEqual(new Set([parent.id]))
  expect(BoardMetricFacts.allocation({direct:directProof.direct,windows:[]},prepared.child.id,100)).toEqual({kind:"ambiguous",issueID:null})

  expect((yield* sessions.context(p2.child.id))).toHaveLength(0)
  expect((yield* sessions.list()).filter(s=>s.parentID===prepared.child.id)).toHaveLength(0)

  const cap3=yield* board.nativeCapture(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:"Lost result",body:spec.lost,epic:null})
  if(!cap3.issue)return yield* Effect.die("Third capture missing")
  const input3={...input,issueID:cap3.issue.id,captureActivityID:cap3.activity}
  const p3=yield* BoardNativePlanning.stage(svc,input3)
  expect((yield* BoardNativeAdmission.runAuthority(svc,p3.route.intent.eventID)).record.outcome).toBe("READY_TO_DRAFT")
  expect(requests).toHaveLength(4)
  expect(yield* refused(BoardNativePlanning.run(svc,input3))).toBe(true)
  expect(requests).toHaveLength(5)
  expect((yield* SessionInput.find(db,NativeSession.promptID(p3.route.intent)))?.promotedSeq).not.toBeUndefined()
  expect(yield* refused(BoardNativePlanning.run(svc,input3))).toBe(true)
  expect(requests).toHaveLength(5)
  expect((yield* board.nativeState("PLN",cap3.issue.number))?.column).toBe("archie-plan")
  expect(yield* NativeSession.completed(db,store,p3.route.intent,p3.route.guard)).toBeUndefined()
  expect(yield* refused(BoardNativePlanning.settlePlanning(planServices,publication,p3.route.intent.eventID))).toBe(true)
  expect(requests).toHaveLength(5)
const actualReviewRuntime=yield* MaestroToolsV2.ReviewRuntime
const reviewModel=ModelV2.Ref.make({providerID,id:ModelV2.ID.make('cold-review-fixture')})
const currentPlan=yield* GovernanceRecordsV2.readWorkflowRevision(db,settlement.planRef)
const reviewValidationID='evt_maestro_validation_'+MaestroReviewRecords.hash([parent.id,'board-wp-'+currentPlan.revisionHash])
const validated=yield* BoardNativeValidation.verify(planServices,currentPlan.id,reviewValidationID,true)
coldFixture={validationID:validated.id,workCard:validated.workCard}
const reviewerServices={...planServices,sessions,models,review:actualReviewRuntime,host:{sessions,execution:exec}}
const reviewReq={eventID:settlement.eventID,validationRecordID:validated.id,model:reviewModel,tier:'quick'}
const beforeReview=requests.length
expect(yield* refused(BoardNativeReview.request(reviewerServices,{...reviewReq,validationRecordID:'evt_wrong'}))).toBe(true);expect(requests).toHaveLength(beforeReview)
const reviewCheckpoint={projectID:snap.project.id,dispatchEventID:settlement.eventID,expectedRevision:settlement.state.revision,checkpoint:'plan-review' as const}
const sessionsBefore=yield* sessions.list()
expect(yield* refused(reconcile(cap.issue!.id,reviewCheckpoint))).toBe(true)
expect(requests).toHaveLength(beforeReview)
expect(yield* sessions.list()).toEqual(sessionsBefore)
expect(yield* refused(reconcile(cap2.issue!.id,reviewCheckpoint))).toBe(true)
expect(yield* refused(reconcile(cap.issue!.id,{...reviewCheckpoint,expectedRevision:reviewCheckpoint.expectedRevision+1}))).toBe(true)
const cold=yield* BoardNativeReview.request(reviewerServices,reviewReq);
if(cold.disposition==='blocked'){
  console.log('Actual host blockers:',JSON.stringify(cold.blockers))
  expect(cold.blockers.some(b=>b.ref?.includes('gitleaks')&&['check-unavailable','acquisition-error'].includes(b.kind))).toBe(true)
  expect(cold.actor.seat).toBe('lucy');expect(cold.actor.callID).toBeNull();expect(cold.actor.model).toEqual(reviewModel)
  const retained=yield* sessions.messages({sessionID:SessionV2.ID.make(cold.actor.sessionID!),order:'asc'})
  const reply=TaskTool.completedReply(retained,SessionMessage.ID.make(cold.promptID))!
  expect(reply.id).toBe(cold.sourceReplyID)
  const result=ReviewResultV2.parse(reply.content.flatMap(p=>p.type==='text'?[p.text]:[]).join('\n'))
  expect(result?.outcome).toBe('blocked');expect(result?.verdict).toBeUndefined()
  expect(retained.some(m=>m.type==='assistant'&&m.content.some(p=>p.type==='tool'&&p.state.status==='completed'&&p.state.structured?.reviewReceiptID))).toBe(false)
  const afterReview=requests.length;expect(afterReview).toBeGreaterThan(beforeReview)
  expect(yield* BoardNativeReview.request(reviewerServices,reviewReq)).toEqual(cold);expect(requests).toHaveLength(afterReview)
  const beforeHold=(yield* BoardNative.readJournalEntries(db,snap.project.id)).length
  const inputBefore=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),factsBefore=yield* BoardMetricFacts.read(db,[parent.id,prepared.child.id,cold.actor.sessionID!]),seatsBefore=yield* sessions.list()
  yield* board.settings('PLN',{budget_usd:0,reason:'Recorded review cap'},'owner')
  expect(yield* refused(reconcile(cap.issue!.id,reviewCheckpoint))).toBe(true)
  expect((yield* BoardNative.readJournalEntries(db,snap.project.id))).toHaveLength(beforeHold)
  yield* board.settings('PLN',{budget_usd:null,reason:'Restore recorded review cap'},'owner')
  const hold=yield* reconcile(cap.issue!.id,reviewCheckpoint)
  expect(hold).toMatchObject({kind:'plan-review-recorded',disposition:'blocked',sourceReplyID:cold.sourceReplyID,planRef:settlement.planRef})
  if(hold.kind!=='plan-review-recorded')return yield* Effect.die('Exact review result missing')
  expect(yield* refused(BoardNativePlanning.stageRework(svc,hold.eventID))).toBe(true)
  expect(yield* reconcile(cap.issue!.id,reviewCheckpoint)).toEqual(hold)
  yield* board.settings('PLN',{budget_usd:0,reason:'Historical review replay cap'},'owner')
  expect(yield* reconcile(cap.issue!.id,reviewCheckpoint)).toEqual(hold)
  yield* board.settings('PLN',{budget_usd:null,reason:'Restore recorded review cap'},'owner')
  expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(inputBefore)
  expect(yield* BoardMetricFacts.read(db,[parent.id,prepared.child.id,cold.actor.sessionID!])).toEqual(factsBefore)
  expect(yield* sessions.list()).toEqual(seatsBefore)
  const journal=yield* BoardNative.readJournalEntries(db,snap.project.id);expect(journal).toHaveLength(beforeHold+1)
  expect(journal.at(-1)?.event.action).toMatchObject({kind:'message',toSeat:'maestro'});expect(journal.at(-1)?.event.actor).toEqual(cold.actor)
  expect(requests).toHaveLength(afterReview)
  expect(yield* BoardNativePlanRead.read(reader,coreProjectID,cap.issue.id,readySeq)).toEqual(publicPlan)
  const blockedSeq=journal.find(r=>r.id===hold.eventID)!.seq
  const blockedPlan=yield* BoardNativePlanRead.read(reader,coreProjectID,cap.issue.id,blockedSeq)
  expect(blockedPlan).toMatchObject({kind:"verified",planRef:publicPlan.planRef,review:{status:"blocked",receiptID:null,eventID:hold.eventID,blockers:cold.blockers.map(b=>({kind:b.kind,reason:b.reason,ref:b.ref??null}))}})

  const held=yield* board.nativeState('PLN',cap.issue.number);expect(held?.column).toBe('lucy-plan');expect(held?.planReviewRef).toBeUndefined();expect(held?.mandate).toBeUndefined();expect(held?.decisionID).toBeUndefined()
  expect((yield* coordinator.active).size).toBe(0)
  return
}
expect(cold.disposition).toBe('pass');if(cold.disposition!=='pass')return yield* Effect.die('Actual scripted cold plan verdict not approved')
expect(cold.actor.model).toEqual(reviewModel);expect(cold.actor.sessionID).not.toBe(prepared.child.id);expect(cold.actor.seat).toBe('lucy')
const nativeSidecar=yield* MaestroReviewRecords.boardOrigin(db,cold.receiptID)
expect(nativeSidecar).toMatchObject({boardProjectID:snap.project.id,issueID:cap.issue.id,dispatchEventID:settlement.eventID,validationRecordID:validated.id,model:reviewModel})
const reviewedSession=yield* sessions.get(SessionV2.ID.make(cold.actor.sessionID!));expect(reviewedSession.parentID).toBe(parent.id);expect(reviewedSession.agent).toBe('lucy');expect(reviewedSession.model).toEqual(reviewModel)
const reviewMessages=yield* sessions.messages({sessionID:reviewedSession.id,order:'asc'});expect(reviewMessages.some(m=>m.type==='assistant'&&m.id===cold.actor.messageID&&m.content.some(p=>p.type==='tool'&&p.id===cold.actor.callID&&p.state.status==='completed'&&p.state.structured?.reviewReceiptID===cold.receiptID))).toBe(true)
expect(requests.length).toBeGreaterThan(beforeReview);const afterReview=requests.length;expect(yield* BoardNativeReview.request(reviewerServices,reviewReq)).toEqual(cold);expect(requests).toHaveLength(afterReview)
const cur=yield* board.nativeState('PLN',cap.issue.number);if(!cur||cur.column!=='lucy-plan')return yield* Effect.die('Review receipt must not advance uncommitted card')
const reviewInputBefore=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
const actual=yield* reconcile(cap.issue!.id,reviewCheckpoint)
expect(actual).toMatchObject({kind:'plan-review-recorded',disposition:'pass',receiptID:cold.receiptID,planRef:settlement.planRef})
const resultState=yield* board.nativeState('PLN',cap.issue.number);if(!resultState)return yield* Effect.die('Missing actual review settlement')
expect(yield* reconcile(cap.issue!.id,reviewCheckpoint)).toEqual(actual)
expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(reviewInputBefore)
expect(resultState.column).toBe('backend');expect(resultState.planReviewRef).toBe(cold.receiptID);expect(resultState.mandateRequired).toBe(true);expect(resultState.mandate).toBeUndefined();expect(requests).toHaveLength(afterReview)
  expect((yield* coordinator.active).size).toBe(0)
  return
}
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

test('native Board executes exact authority frame and retained planning turn with real runner and scripted no-tool provider',()=>Effect.runPromise(Effect.scoped(journey(nativeBoardCase))),30000)
