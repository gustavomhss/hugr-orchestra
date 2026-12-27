import {AbsolutePath} from "@orchestra/core/schema"
import {WriteRootsV2} from "../governance/write-roots"
import type {RelayArm} from "@orchestra/schema/relay-arm"
import {BoardNativeTaskPlan} from "../board-native-task-plan"
export * as MaestroPlanningTools from "./planning"

import { isDeepStrictEqual } from "node:util"
import {and,eq,sql} from "drizzle-orm"
import { Effect, Schema } from "effect"
import type { Board } from "@orchestra/core/board/board"
import { NativeSession } from "@orchestra/core/board/native-session"
import { BoardNative } from "@orchestra/core/board/native"
import { BoardNativeAdmission } from "../board-native-admission"
import type { SessionSchema } from "@orchestra/core/session"
import { UpstreamResult } from "../../upstream-result"
import { validateWorkContract } from "../../work-contract"
import { AgentV2 } from "@orchestra/core/agent"
import { EventV2 } from "@orchestra/core/event"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { Tool } from "@orchestra/core/tool/tool"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { MaestroToolResult } from "@orchestra/schema/maestro-tool-result"
import type { ProjectID } from "@orchestra/schema/project-id"
import { UpstreamAttribution } from "@orchestra/schema/upstream-attribution"
import { MaestroAtlasSourceV2 } from "../atlas-source"
import { GovernanceEvidenceV2 } from "../governance/evidence"
import { GovernanceRecordsV2 } from "../governance/records"
import { UpstreamProvenanceV2 } from "../workflow/upstream-provenance"
import type { WorkflowRelayV2 } from "../workflow/relay"
import { MaestroAdmissionTools } from "./admission"
import { MaestroChainTools } from "./chain"
import { MaestroToolGate } from "./gate"
import { MaestroToolOutput } from "./output"

export const names = {
  catalog: "maestro_catalog_context",
  plan: "maestro_record_plan_revision",
  context: "maestro_record_context",
} as const

const Field = MaestroEvent.PlanRevision.RecordedV3.data.fields.goal
const WorkflowPlan = BoardNativeTaskPlan.WorkflowInput
const PlanInput = Schema.Struct({
  admissionMessageID: Schema.String,
  methodVersion: Schema.String,
  goal: Field,
  acceptance: Schema.Array(Field),
  scope: Schema.Array(Field),
  units: Schema.Array(Schema.NonEmptyString).check(Schema.isMinLength(1)),
  constraints: Schema.Array(Field),
  reviewRequirement: Field,
  assumptions: Schema.Array(Field),
  risks: Schema.Array(Field),
  upstream: Schema.optional(
    Schema.Struct({
      parentMessageID: UpstreamAttribution.V1.fields.parentMessageID,
      parentCallID: UpstreamAttribution.V1.fields.parentCallID,
      authorSessionID: UpstreamAttribution.V1.fields.authorSessionID,
      authorMessageID: UpstreamAttribution.V1.fields.authorMessageID,
      logicalTaskID: UpstreamAttribution.V1.fields.logicalTaskID,
      dispatchKind: Schema.optional(Schema.Literals(["orchestra-task", "claude-code-agent"])),
    }),
  ),
  workflow: Schema.optional(WorkflowPlan).annotate({
    description:
      "A published Relay workflow this plan runs: its id from `maestro_workflows` as `documentID`, its `parameters`, and the `writePaths` the workflow Task will pass, in the same order.",
  }),
})

const { upstream: _, ...boardFields } = PlanInput.fields
const BoardPlanInput = Schema.Struct({ ...boardFields,admissionMessageID:Schema.optional(Schema.String),workCard:Schema.optional(Schema.NonEmptyString),tasks:Schema.optional(BoardNativeTaskPlan.Inputs),workflow: WorkflowPlan })

const PlanConflict = (admissionMessageID: string) =>
  new Tool.Failure({
    message: `MaestroPlanRevisionConflict: admission message ${admissionMessageID} has no READY_TO_DRAFT admission recorded under admit-request-v1 in this Session. Plan only from the admission message ID of a READY_TO_DRAFT maestro_record_admission result with methodVersion "admit-request-v1".`,
  })

const ContextConflict = (planRevisionID: string) =>
  new Tool.Failure({
    message: `MaestroContextConflict: plan revision ${planRevisionID} cannot take this context (not a plan revision of this Session, unreadable Git state, or HEAD or the tree changed since its context was recorded). Record a new plan revision (change any field, such as methodVersion), rerun the checks, then record a new context and a new validation.`,
  })

/**
 * The catalog, plan revision and context steps. A
 * plan revision is always grounded (`units` is required), so it records `maestro.plan_revision.recorded` v2 and its
 * context `maestro.context.recorded` v2, the versions `GovernanceRecordsV2` reads. An upstream-authored plan records
 * v3 with the attribution `UpstreamProvenanceV2` observes from the archie Task; a workflow plan is always upstream-authored
 * and also records the published workflow it binds, materialized through the Location's publication port.
 */
export function tools(input: {
  readonly services: MaestroChainTools.Services
  readonly gate: MaestroToolGate.Gate
  readonly publication: (placement: { readonly projectID: ProjectID }) => ReturnType<typeof WorkflowRelayV2.publication>
}) {
  const services = input.services
  return {
    [names.catalog]: Tool.make({
      description:
        "Read verified project-bound Atlas territory names and static Own availability. Maestro only. No scope inference or runtime retrieval. Tier is criticality: T0 (must be right) and T1 (load-bearing) are ratified and binding; T2 is the unratified default and only advisory.",
      input: Schema.Struct({}),
      ...MaestroToolOutput.projection(MaestroToolResult.Catalog),
      execute: (_params, context) =>
        Effect.gen(function* () {
          yield* input.gate(context, AgentV2.defaultID, "Atlas context catalog requires Maestro")
          const session = yield* MaestroChainTools.placement(services, context.sessionID)
            const source = yield* MaestroChainTools.fromAtlas(MaestroAtlasSourceV2.read(services.atlas, session))
          return {
            record: {
              schema: "maestro-catalog-result-v1" as const,
              catalogVersion: source.context.catalogVersion,
              snapshot: source.context.snapshot,
              projectID: source.context.projectId,
            },
            text: JSON.stringify({
              projectID: source.context.projectId,
              catalogVersion: source.context.catalogVersion,
              snapshot: source.context.snapshot,
              territories: source.context.territories.map((territory) => ({
                name: territory.name,
                owner: territory.owner,
                tier: territory.tier,
              })),
              units: source.context.units.map((unit) => ({
                unit: unit.unit,
                skillName: unit.skillName,
                tokenEstimate: unit.tokenEstimate,
                drillUnits: unit.receipt.drillUnits,
                manifest: unit.pointers,
                pullReachable: unit.pullReachable,
                advisoryDropped: unit.advisoryDropped,
                truncated: unit.truncated,
              })),
            }),
          }
        }),
    }),
    [names.plan]: Tool.make({
      description:
        "Persist one immutable grounded PlanRevision using exact catalog territory names in scope and verified Own unit IDs in units. Maestro only. With upstream, call it in the Session that dispatched the archie Task: that calling Session is recorded as the dispatch parent.",
      input: PlanInput,
      ...MaestroToolOutput.projection(MaestroToolResult.Plan),
      execute: (params, context) =>
        Effect.gen(function* () {
          yield* input.gate(context, AgentV2.defaultID, "Plan revision requires Maestro")
          return yield* recordPlan(services, input.publication, params, context.sessionID).pipe(Effect.mapError(e=>e instanceof Tool.Failure?e:e instanceof RelayWorkflowBinding.Held?held(e.reason,e.detail):held("PLAN_NATIVE_EVIDENCE_ACQUISITION",e.message)))
        }),
    }),
    [names.context]: Tool.make({
      description:
        "Load exact verified static Own skills and record GROUNDED context bound to one current PlanRevision and clean Git worktree. Maestro only.",
      input: Schema.Struct({ planRevisionID: Schema.String }),
      ...MaestroToolOutput.projection(MaestroToolResult.Context),
      execute: (params, context) =>
        Effect.gen(function* () {
          yield* input.gate(context, AgentV2.defaultID, "Context recording requires Maestro")
          const record = yield* recordContext(services, params.planRevisionID, context.sessionID)
          const bindings = { contextRecordID: record.id, contextHash: record.contextHash, mode: record.mode }
          return {
            record: {
              schema: "maestro-context-result-v1" as const,
              ...bindings,
              skillCount: record.skills.length,
            },
            text: [
              `${record.mode}: ${record.id}`,
              `Bindings: ${JSON.stringify(bindings)}`,
              ...record.skills.map(
                (skill) => `<skill_content name="${skill.name}">\n${skill.content}\n</skill_content>`,
              ),
            ].join("\n\n"),
          }
        }),
    }),
  }
}

type PlanPublication = (placement: { readonly projectID: ProjectID }) => ReturnType<typeof WorkflowRelayV2.publication>
export type WPPolicyScope={coreProjectID:string;boardProjectID:string;issueID:string;authoritySessionID:string;dispatchEventID:string}
/** Trusted project policy lookup, read-only/DB-bound; never model authored or an approval request. */
export type WPPolicySource=(scope:WPPolicyScope)=>Effect.Effect<BoardNative.WPCoveragePolicy|undefined,Tool.Failure>
type WPPolicyPort=Pick<MaestroChainTools.Services,'db'>&{readonly wpAcceptancePolicy?:WPPolicySource}
const readWPPolicyPin=Effect.fnUntraced(function*(s:WPPolicyPort,scope:WPPolicyScope){
 const value=yield* s.db.transaction(()=>BoardNative.readOwnerWPPolicy(s.db,scope)).pipe(Effect.mapError(()=>held('WORKFLOW_WP_POLICY_SOURCE_UNAVAILABLE')))
 const pin=yield* Effect.try({try:()=>value===undefined?undefined:BoardNative.makeWPAcceptancePin(value),catch:()=>held('WORKFLOW_WP_POLICY_INVALID')})
 if(s.wpAcceptancePolicy){const extra=yield* s.wpAcceptancePolicy(scope);const asserted=yield* Effect.try({try:()=>extra===undefined?undefined:BoardNative.makeWPAcceptancePin(extra),catch:()=>held('WORKFLOW_WP_POLICY_INVALID')});if(!isDeepStrictEqual(asserted,pin))return yield* held('WORKFLOW_WP_POLICY_PIN_CHANGED')}
 return pin
})
export const verifyCurrentWPPolicyPin=Effect.fnUntraced(function*(s:WPPolicyPort,plan:typeof MaestroEvent.PlanRevision.RecordedV4.data.Type){
 const d=plan.upstreamAttribution.dispatch,scope={coreProjectID:plan.upstreamAttribution.projectID,boardProjectID:d.boardProjectID,issueID:d.issueID,authoritySessionID:plan.sessionID,dispatchEventID:d.eventID},observed=yield* readWPPolicyPin(s,scope)
 if(!plan.taskWorkflowBindings){if(plan.wpAcceptancePin||observed)return yield* held('WORKFLOW_WP_POLICY_METHOD_MISMATCH');return}
 if(!isDeepStrictEqual(observed,plan.wpAcceptancePin))return yield* held('WORKFLOW_WP_POLICY_PIN_CHANGED')
})
const recordPlan = Effect.fn("MaestroPlanningTools.recordPlan")(function* (
  services: MaestroChainTools.Services,
  publication: PlanPublication,
  params: Schema.Schema.Type<typeof PlanInput>,
  sessionID: SessionSchema.ID,
  boardOrigin?: UpstreamAttribution.BoardNative,
  guard?: Effect.Effect<void, Tool.Failure>,
  taskDefinitions?:readonly BoardNativeTaskPlan.Definition[],
  wpAcceptancePin?:BoardNative.WPAcceptancePin,
) {
  if (params.workflow && !params.upstream && !boardOrigin)
    return yield* held(
      "UPSTREAM_ATTRIBUTION_MISSING",
      "A workflow plan is authored upstream: dispatch archie with task for the plan, then record this revision in this Session with upstream naming that Task.",
    )
  const reservedBoard=boardOrigin&&BoardNative.isPlanningSession(boardOrigin.authorSessionID)
  if(wpAcceptancePin&&(!reservedBoard||!taskDefinitions?.length))return yield* held('WORKFLOW_WP_POLICY_METHOD_MISMATCH')
  const admissionGuard=reservedBoard?BoardNativeAdmission.verifyForDispatch(services,boardOrigin.dispatch.eventID,params.admissionMessageID).pipe(Effect.flatMap(r=>r.record.sessionID===sessionID?Effect.void:Effect.fail(PlanConflict(params.admissionMessageID)))):Effect.gen(function*(){const a=yield* MaestroAdmissionTools.read(services.db,{sessionID,messageID:params.admissionMessageID,methodVersion:MaestroAdmissionTools.methodVersion});if(a?.outcome!=="READY_TO_DRAFT")return yield* PlanConflict(params.admissionMessageID)})
  yield* admissionGuard
  const fields = [
    params.goal,
    params.reviewRequirement,
    ...params.acceptance,
    ...params.scope,
    ...params.constraints,
    ...params.assumptions,
    ...params.risks,
  ]
  if (!params.upstream && !boardOrigin && fields.some((field) => field.source === "upstream"))
    return yield* held("UPSTREAM_ATTRIBUTION_MISSING")
  const session = yield* MaestroChainTools.placement(services, sessionID)
  // The earlier runtime observes the archie Task behind an upstream plan before it reads Atlas; this calling Session is always
  // the dispatch parent, never a payload field.
  const upstreamAttribution =
    boardOrigin ??
    (params.upstream
      ? yield* UpstreamProvenanceV2.observe(services, {
          ...params.upstream,
          parentSessionID: sessionID,
          projectID: session.projectID,
        }).pipe(Effect.mapError((error) => held(error.code, error.message)))
      : undefined)
  // A workflow plan binds the immutable published version it materializes now; the owner approves those bytes.
  const workflow = params.workflow
  const workflowBinding = workflow
    ? yield* Effect.gen(function* () {
        const materialized = yield* RelayWorkflowBinding.acquire({
          ...workflow,
          port: yield* publication(session),
          projectID: session.projectID,
          authorSessionID: upstreamAttribution?.authorSessionID,
        })
        if (materialized.definition.publication.projectID !== session.projectID)
          return yield* new RelayWorkflowBinding.Held({ reason: "WORKFLOW_PUBLICATION_PROJECT_MISMATCH" })
        return materialized.definition
      }).pipe(Effect.mapError((error) => held(error.reason, error.detail)))
    : undefined
  let taskWorkflowBindings:{taskID:string;definition:RelayArm.WorkflowDefinition}[]|undefined
  if(taskDefinitions){
    if(!boardOrigin||!workflowBinding||!taskDefinitions.length)return yield* held('TASK_WORKFLOW_BINDING_MISSING')
    const top=yield* services.atlas.git.run(['rev-parse','--show-toplevel'],{cwd:session.directory})
    if(top.exitCode!==0||top.truncated||!top.text().trim())return yield* held('TASK_WORKTREE_ACQUISITION')
    const directory=AbsolutePath.make(top.text().trim()),location={directory:AbsolutePath.make(session.directory),project:{id:session.projectID,directory}}
    const port=yield* publication(session)
    taskWorkflowBindings=[]
    for(const task of taskDefinitions){
      if(!task.workflow)return yield* held('TASK_WORKFLOW_BINDING_MISSING')
      yield* WriteRootsV2.verifySubset(services.atlas.fs,location,workflowBinding.writePaths,task.workflow.writePaths)
      const materialized=yield* RelayWorkflowBinding.acquire({...task.workflow,port,projectID:session.projectID,authorSessionID:boardOrigin.authorSessionID}).pipe(Effect.mapError(e=>held(e.reason,e.detail)))
      if(materialized.definition.publication.projectID!==session.projectID)return yield* held('TASK_WORKFLOW_PROJECT_MISMATCH')
      taskWorkflowBindings.push({taskID:task.id,definition:materialized.definition})
    }
    yield* BoardNativeTaskPlan.attachExecutions('tasks-v3',session.projectID,taskDefinitions,taskWorkflowBindings)
  }
  const source = yield* MaestroChainTools.fromAtlas(MaestroAtlasSourceV2.read(services.atlas, session))
  const body = {
    sessionID: sessionID,
    admissionMessageID: params.admissionMessageID,
    methodVersion: params.methodVersion,
    goal: params.goal,
    acceptance: params.acceptance,
    scope: params.scope,
    constraints: params.constraints,
    reviewRequirement: params.reviewRequirement,
    contextRequirement: "PENDING" as const,
    assumptions: params.assumptions,
    risks: params.risks,
    status: "PROPOSED" as const,
    grounding: {
      catalogVersion: source.context.catalogVersion,
      snapshot: source.context.snapshot,
      sourceRevision: source.context.sourceRevision,
      sourceIdentityHash: source.identityHash,
      units: [...params.units],
    },
  }
  if (boardOrigin && !workflowBinding) return yield* held("WORKFLOW_PLAN_BINDING_MISSING")
  const revision =
    boardOrigin && workflowBinding
      ? { ...body, revision: "v4" as const, upstreamAttribution: boardOrigin, workflowBinding, ...(taskWorkflowBindings?{taskWorkflowBindings}:{}), ...(wpAcceptancePin?{wpAcceptancePin}:{}) }
      : upstreamAttribution && upstreamAttribution.schema !== "maestro-upstream-board-v1"
        ? { ...body, revision: "v3" as const, upstreamAttribution, ...(workflowBinding ? { workflowBinding } : {}) }
        : { ...body, revision: "v2" as const }
  const revisionHash = GovernanceRecordsV2.hash(revision)
  const proposed = {
    ...revision,
    id: `evt_maestro_plan_revision_${revisionHash}`,
    revisionHash,
    createdAt: Date.now(),
  }
  const next =
    proposed.revision === "v4"
      ? Schema.decodeUnknownSync(MaestroEvent.PlanRevision.RecordedV4.data)(proposed)
      : proposed.revision === "v3"
        ? Schema.decodeUnknownSync(MaestroEvent.PlanRevision.RecordedV3.data)(proposed)
        : Schema.decodeUnknownSync(MaestroEvent.PlanRevision.RecordedV2.data)(proposed)
  yield* MaestroChainTools.compile({
    session,
    revision: { id: next.id, hash: next.revisionHash },
    territories: next.scope.map((field) => field.value),
    units: body.grounding.units,
    context: source.context,
  })
  const persist = Effect.gen(function* () {
    if (guard) yield* guard
    if(reservedBoard)yield* admissionGuard
    if(next.revision==='v4'&&reservedBoard){
      const prior=yield* services.db.select({id:EventV2.EventTable.id,data:EventV2.EventTable.data}).from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,sessionID),eq(EventV2.EventTable.type,EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type,4)),sql`json_extract(${EventV2.EventTable.data},'$.upstreamAttribution.dispatch.eventID') = ${next.upstreamAttribution.dispatch.eventID}`,...(next.wpAcceptancePin?[]:[sql`json_type(${EventV2.EventTable.data},'$.wpAcceptancePin') IS NOT NULL`]))).limit(2).all().pipe(Effect.orDie)
      if(prior.length>1||(prior.length===1&&prior[0]!.id!==next.id))return yield* held('WORKFLOW_WP_POLICY_PIN_CONFLICT')
    }
    const existing = yield* GovernanceRecordsV2.readPlanRevision(services.db, next.id)
    return existing
      ? isDeepStrictEqual({ ...existing, createdAt: 0 }, { ...next, createdAt: 0 })
        ? existing
        : yield* PlanConflict(params.admissionMessageID)
      : next.revision === "v4"
        ? (yield* services.events.publish(MaestroEvent.PlanRevision.RecordedV4, next, { id: EventV2.ID.make(next.id) }))
            .data
        : next.revision === "v3"
          ? (yield* services.events.publish(MaestroEvent.PlanRevision.RecordedV3, next, {
              id: EventV2.ID.make(next.id),
            })).data
          : (yield* services.events.publish(MaestroEvent.PlanRevision.RecordedV2, next, {
              id: EventV2.ID.make(next.id),
            })).data
  })
  const record = yield* next.revision === "v4" ? services.events.transact(persist) : persist
  const bindings = { planRevisionID: record.id, revisionHash: record.revisionHash }
  return {
    record: {
      schema: "maestro-plan-result-v1" as const,
      ...bindings,
      plan: {
        goal: record.goal.value,
        acceptance: record.acceptance.map((field) => field.value),
        scope: record.scope.map((field) => field.value),
        constraints: record.constraints.map((field) => field.value),
        assumptions: record.assumptions.map((field) => field.value),
        risks: record.risks.map((field) => field.value),
      },
    },
    text: `${record.status}: ${record.id}\n\nBindings: ${JSON.stringify(bindings)}`,
  }
})

/** Host only: takes fields from the exact completed Board Archie reply, not a caller-created plan. */
export const recordBoardPlan = Effect.fn("MaestroPlanningTools.recordBoardPlan")(function* (
  services: MaestroChainTools.Services & { readonly board: Pick<Board.Interface, "nativeState"> } & WPPolicyPort,
  publication: PlanPublication,
  input: { eventID: string; authorMessageID: string },
  before:Effect.Effect<void>=Effect.void,
) {
  const refusal = (message: string) => new Tool.Failure({ message })
  const route = yield* NativeSession.committedDelivery(services.db, services.board, services.store, input.eventID).pipe(
    Effect.catchDefect(() => Effect.fail(refusal("Board author dispatch stale"))),
  )
  const b = route.intent.binding
  const guard = route.guard.pipe(Effect.andThen(before),
    Effect.catchDefect(() => Effect.fail(refusal("Board author dispatch no longer current"))),
  )
  const reply = yield* NativeSession.completed(services.db, services.store, route.intent, route.guard).pipe(
    Effect.mapError((error) => refusal(String(error))),
    Effect.catchDefect(() => Effect.fail(refusal("Board author reply unavailable"))),
  )
  if (b.agent !== "archie" || !reply || reply.replyID !== input.authorMessageID)
    return yield* refusal("Exact Board Archie reply required")
  const attribution = yield* UpstreamProvenanceV2.observeBoard(services, {
    eventID: input.eventID,
    parentSessionID: b.parentID,
    projectID: b.projectID,
    authorMessageID: input.authorMessageID,
  }).pipe(Effect.mapError((error) => held(error.code, error.message)))
  const text = reply.reply.content.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("\n")
  const raw = UpstreamResult.taggedBlock(text, "board-plan", false)
  if (!raw) return yield* refusal("Missing unique completed board-plan proposal")
  const proposal = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(BoardPlanInput))(raw, {
    onExcessProperty: "error",
  }).pipe(Effect.mapError(() => refusal("Malformed board-plan proposal")))
  if (
    [
      proposal.goal,
      proposal.reviewRequirement,
      ...proposal.acceptance,
      ...proposal.scope,
      ...proposal.constraints,
      ...proposal.assumptions,
      ...proposal.risks,
    ].some((field) => field.source !== "upstream")
  )
    return yield* refusal("Board plan must record Archie attribution, not impersonate stakeholder/Maestro")
  if(BoardNative.isPlanningSession(b.id)&&(!proposal.workCard||validateWorkContract({kind:"work-package",body:proposal.workCard}).status!=="VALID"))return yield* refusal("Native planning proposal must supply all five work-contract axioms")
  let taskDefinitions:readonly BoardNativeTaskPlan.Definition[]|undefined
  let wpAcceptancePin:BoardNative.WPAcceptancePin|undefined
  let policyGuard:Effect.Effect<void,Tool.Failure>=Effect.void
  if(BoardNative.isPlanningSession(b.id)){
    const method=yield* BoardNativeTaskPlan.methodAt(services,input.eventID,route.scope.projectID,route.scope.issueID,b.id)
    const policyScope={coreProjectID:b.projectID,boardProjectID:route.scope.projectID,issueID:route.scope.issueID,authoritySessionID:b.parentID,dispatchEventID:input.eventID}
    if(method!=='tasks-v3'&&(yield* readWPPolicyPin(services,policyScope)))return yield* held('WORKFLOW_WP_POLICY_METHOD_MISMATCH')
    if(method!=="legacy-v1"&&proposal.workCard?.includes(BoardNativeTaskPlan.reservedHeading))return yield* refusal("Native WorkCard contains reserved host decomposition heading")
    const normalized=yield* BoardNativeTaskPlan.normalize(method,route.scope.projectID,route.scope.issueID,proposal.tasks)
    if(method==="tasks-v3"&&normalized){
      taskDefinitions=normalized
      if(proposal.workCard?.includes(BoardNative.wpAcceptanceHeading)||normalized.some(t=>t.workCard.includes(BoardNative.wpAcceptanceHeading)))return yield* refusal("Native WorkCard contains reserved host WP acceptance heading")
      const read=readWPPolicyPin(services,policyScope)
      wpAcceptancePin=yield* read
      policyGuard=Effect.gen(function*(){if(!isDeepStrictEqual(yield* read,wpAcceptancePin))return yield* held('WORKFLOW_WP_POLICY_PIN_CHANGED')})
    }
  }else if(proposal.tasks!==undefined)return yield* refusal("Native Task contracts require retained planning method")
  const admissionRef=BoardNative.isPlanningSession(b.id)?(yield* BoardNativeAdmission.verifyForDispatch(services,input.eventID)).id:proposal.admissionMessageID
  if(!admissionRef||(BoardNative.isPlanningSession(b.id)&&proposal.admissionMessageID!==undefined&&proposal.admissionMessageID!==admissionRef))return yield* refusal("Exact applicable Board admission reference required")
  const currentGuard = Effect.gen(function* () {
    yield* guard
    const observed = yield* UpstreamProvenanceV2.observeBoard(services, {
      eventID: input.eventID,
      parentSessionID: b.parentID,
      projectID: b.projectID,
      authorMessageID: input.authorMessageID,
    }).pipe(Effect.mapError((e) => held(e.code, e.message)))
    if (!isDeepStrictEqual(observed, attribution)) return yield* refusal("Board author proof changed")
    yield* policyGuard
  })
  return yield* recordPlan(services,publication,{...proposal,admissionMessageID:admissionRef},b.parentID,attribution,currentGuard,taskDefinitions,wpAcceptancePin)
})

/** The earlier runtime's `recordContext(planRevisionID, sessionID, true)`: only a grounded plan revision takes a context. */
export const recordContext = Effect.fn("MaestroPlanningTools.recordContext")(function* (
  services: MaestroChainTools.Services,
  planRevisionID: string,
  sessionID: Tool.Context["sessionID"],
) {
  const plan = yield* GovernanceRecordsV2.readPlanRevision(services.db, planRevisionID)
  if (!plan || plan.sessionID !== sessionID) return yield* ContextConflict(planRevisionID)
  const session = yield* MaestroChainTools.placement(services, sessionID)
  const grounding =
    plan.revision === "v2" || plan.revision === "v3" || plan.revision === "v4" ? plan.grounding : undefined
  if (grounding === undefined) return yield* MaestroChainTools.atlasHeld("grounded-plan-required", [plan.id])
  const evidence = yield* GovernanceEvidenceV2.current(services.atlas.git, session.directory)
  if (!evidence) return yield* ContextConflict(planRevisionID)
  if (evidence.changedPaths.length) return yield* MaestroChainTools.atlasHeld("context-dirty", evidence.changedPaths)
  const source = yield* MaestroChainTools.fromAtlas(MaestroAtlasSourceV2.read(services.atlas, session))
  if (
    source.identityHash !== grounding.sourceIdentityHash ||
    source.context.catalogVersion !== grounding.catalogVersion ||
    source.context.snapshot !== grounding.snapshot ||
    source.context.sourceRevision !== grounding.sourceRevision
  )
    return yield* MaestroChainTools.atlasHeld("plan-grounding-stale", [plan.id, source.identityHash])
  const toolPlan = yield* MaestroChainTools.compile({
    session,
    revision: { id: plan.id, hash: plan.revisionHash },
    territories: plan.scope.map((field) => field.value),
    units: grounding.units,
    context: source.context,
  })
  const skills = yield* MaestroChainTools.fromAtlas(loadSkills(services, session, source, toolPlan))
  const after = yield* GovernanceEvidenceV2.current(services.atlas.git, session.directory)
  if (!after || !isDeepStrictEqual(evidence, after))
    return yield* MaestroChainTools.atlasHeld("git-changed-during-context-load", [session.directory])
  const next = Schema.decodeUnknownSync(MaestroEvent.Context.RecordedV2.data)({
    id: `evt_maestro_context_${GovernanceRecordsV2.hash({ sessionID, planRevisionID })}`,
    sessionID,
    planRevisionID,
    projectID: session.projectID,
    directory: session.directory,
    mode: "GROUNDED",
    branch: evidence.branch,
    headSHA: evidence.headSHA,
    changedPaths: evidence.changedPaths,
    currentEvidenceIdentityHash: GovernanceRecordsV2.hash(evidence),
    contextHash: GovernanceRecordsV2.hash({
      planRevisionID,
      revisionHash: plan.revisionHash,
      evidence,
      sourceIdentityHash: source.identityHash,
      toolPlan,
      skills,
    }),
    status: "CURRENT",
    createdAt: Date.now(),
    planRevisionHash: plan.revisionHash,
    sourceIdentityHash: source.identityHash,
    toolPlan,
    skills,
  })
  const existing = yield* GovernanceRecordsV2.readContext(services.db, next.id)
  if (existing) {
    if (existing.mode === "GROUNDED" && isDeepStrictEqual({ ...existing, createdAt: 0 }, { ...next, createdAt: 0 }))
      return existing
    return yield* ContextConflict(planRevisionID)
  }
  return (yield* services.events.publish(MaestroEvent.Context.RecordedV2, next, { id: EventV2.ID.make(next.id) })).data
})

/**
 * The earlier runtime's `loadAtlasSkills`: the plan still compiles the same against a fresh read, each action loads the exact bytes it
 * names, and the source is unchanged across the whole load.
 */
const loadSkills = Effect.fn("MaestroPlanningTools.loadSkills")(function* (
  services: MaestroChainTools.Services,
  session: { readonly id: string; readonly projectID: string; readonly directory: string },
  source: MaestroAtlasSourceV2.Source,
  toolPlan: MaestroChainTools.ToolPlan,
) {
  const fresh = yield* MaestroAtlasSourceV2.read(services.atlas, session)
  if (fresh.directory !== source.directory || fresh.identityHash !== source.identityHash)
    return yield* new MaestroAtlasSourceV2.Held({
      reason: "source-identity-changed",
      evidence: [source.identityHash, fresh.identityHash],
    })
  const recompiled = yield* MaestroChainTools.compile({
    session,
    revision: toolPlan.planRevision,
    territories: toolPlan.territories,
    units: toolPlan.actions.map((action) => action.unit),
    context: fresh.context,
  })
  if (!isDeepStrictEqual(recompiled, toolPlan))
    return yield* new MaestroAtlasSourceV2.Held({
      reason: "context-tool-plan-changed",
      evidence: [toolPlan.hash, recompiled.hash],
    })
  const skills = yield* Effect.forEach(toolPlan.actions, (action) =>
    Effect.gen(function* () {
      const loaded = yield* MaestroAtlasSourceV2.unit(services.atlas, session, action.unit)
      if (
        loaded.sourceIdentity !== fresh.identityHash ||
        loaded.name !== action.skillName ||
        loaded.contentHash !== action.contentHash ||
        loaded.receiptHash !== action.receiptHash
      )
        return yield* new MaestroAtlasSourceV2.Held({ reason: "loaded-action-mismatch", evidence: [action.unit] })
      return {
        unit: loaded.unit,
        name: loaded.name,
        content: loaded.content,
        contentHash: loaded.contentHash,
        receiptHash: loaded.receiptHash,
      }
    }),
  )
  const after = yield* MaestroAtlasSourceV2.read(services.atlas, session)
  if (after.directory !== fresh.directory || after.identityHash !== fresh.identityHash)
    return yield* new MaestroAtlasSourceV2.Held({
      reason: "source-changed-during-load",
      evidence: [fresh.identityHash, after.identityHash],
    })
  return skills
})

function held(reason: string, detail?: string) {
  const error = new RelayWorkflowBinding.Held({ reason, ...(detail === undefined ? {} : { detail }) })
  return new Tool.Failure({ message: error.message, metadata: { status: "HOLD", reason } })
}
/** Read the exact five-axiom WorkCard from the immutable retained author reply, not a new caller payload. */
export const readBoardDefinition=Effect.fn("MaestroPlanningTools.readBoardDefinition")(function*(s:Pick<MaestroChainTools.Services,"db"|"store">,plan:typeof MaestroEvent.PlanRevision.RecordedV4.data.Type){
  const a=plan.upstreamAttribution
  if(!BoardNative.isPlanningSession(a.authorSessionID))return yield* new Tool.Failure({message:"Reserved native WorkCard required"})
  const h=yield* NativeSession.historicalDelivery(s.db,s.store,a.dispatch.eventID).pipe(Effect.mapError(e=>new Tool.Failure({message:String(e)})),Effect.catchDefect(()=>Effect.fail(new Tool.Failure({message:"Native WorkCard source missing"}))))
  if(!h.reply||h.reply.replyID!==a.authorMessageID||h.intent.binding.id!==a.authorSessionID||h.intent.binding.parentID!==a.parentSessionID||h.scope.projectID!==a.dispatch.boardProjectID||h.scope.issueID!==a.dispatch.issueID)return yield* new Tool.Failure({message:"Native WorkCard source mismatch"})
  const text=h.reply.reply.content.flatMap(p=>p.type==="text"?[p.text]:[]).join("\n"),card=UpstreamResult.parse(text)
  if(!card||card.outcome!=="done"||card.blockers.length||GovernanceRecordsV2.hash({text,card})!==a.dispatch.proposalHash)return yield* new Tool.Failure({message:"Native WorkCard proposal hash mismatch"})
  const raw=UpstreamResult.taggedBlock(text,"board-plan",false)
  if(!raw)return yield* new Tool.Failure({message:"Exact native plan proposal missing"})
  const proposal=yield* Schema.decodeUnknownEffect(Schema.fromJsonString(BoardPlanInput))(raw,{onExcessProperty:"error"}).pipe(Effect.mapError(()=>new Tool.Failure({message:"Malformed native plan proposal"})))
  if(!proposal.workCard||validateWorkContract({kind:"work-package",body:proposal.workCard}).status!=="VALID")return yield* new Tool.Failure({message:"Native five-axiom WorkCard required"})
  const method=yield* BoardNativeTaskPlan.methodAt(s,a.dispatch.eventID,h.scope.projectID,h.scope.issueID,a.authorSessionID)
  if(method!=="legacy-v1"&&proposal.workCard.includes(BoardNativeTaskPlan.reservedHeading))return yield* new Tool.Failure({message:"Native WorkCard contains reserved host decomposition heading"})
  const normalized=yield* BoardNativeTaskPlan.normalize(method,h.scope.projectID,h.scope.issueID,proposal.tasks)
  const tasks=yield* BoardNativeTaskPlan.attachExecutions(method,plan.workflowBinding.publication.projectID,normalized,plan.taskWorkflowBindings)
  if(plan.wpAcceptancePin&&(method!=='tasks-v3'||normalized?.some(t=>t.workCard.includes(BoardNative.wpAcceptanceHeading))))return yield* held('WORKFLOW_WP_POLICY_METHOD_MISMATCH')
  const workCard=yield* Effect.try({try:()=>BoardNative.withWPAcceptancePin(proposal.workCard!,plan.wpAcceptancePin),catch:()=>held('WORKFLOW_WP_POLICY_INVALID')})
  return {workCard:BoardNativeTaskPlan.composite(workCard,tasks),tasks}
})
export const readBoardWorkCard=Effect.fn("MaestroPlanningTools.readBoardWorkCard")(function*(s:Pick<MaestroChainTools.Services,"db"|"store">,plan:typeof MaestroEvent.PlanRevision.RecordedV4.data.Type){
  return (yield* readBoardDefinition(s,plan)).workCard
})
