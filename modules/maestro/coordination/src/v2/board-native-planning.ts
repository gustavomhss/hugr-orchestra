import { EventV2 } from "@orchestra/core/event"
import { MaestroReviewRecords } from "./tools/review-records"
import { WorkflowRecordsV2 } from "./workflow/records"
import { WorkflowAdmissionV2 } from "./governance/workflow-admission"
export * as BoardNativePlanning from "./board-native-planning"
import { isDeepStrictEqual } from "node:util"
import { and, eq } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"
import { ToolFailure } from "@orchestra/llm"
import { Board as BoardSchema } from "@orchestra/schema/board"
import type { Model } from "@orchestra/schema/model"
import { Board } from "@orchestra/core/board/board"
import { BoardNative } from "@orchestra/core/board/native"
import { NativeSession } from "@orchestra/core/board/native-session"
import { BoardPlanningSession } from "@orchestra/core/board/planning-session"
import { SessionExecution } from "@orchestra/core/session/execution"
import { BoardNativeAdmission } from "./board-native-admission"
import { MaestroPlanningTools } from "./tools/planning"
import { BoardNativeEvidence } from "./board-native-evidence"
import { BoardNativeTaskPlan } from "./board-native-task-plan"
import { BoardNativeValidation } from "./board-native-validation"
import { GovernanceRecordsV2 } from "./governance/records"
import {
  BoardActivityTable,
  BoardIssueTable,
  BoardProjectTable,
  BoardQuestionTable,
  BoardDecisionTable,
} from "@orchestra/core/board/sql"
import { SessionV2, SessionSubagentModels, SessionInput } from "@orchestra/core/session"
import { SessionInputTable, SessionMessageTable } from "@orchestra/core/session/sql"
import { AgentV2 } from "@orchestra/core/agent"
import { LogicalTaskV2 } from "./governance/logical-task"
import { UpstreamProvenanceV2 } from "./workflow/upstream-provenance"

export type Services = Omit<LogicalTaskV2.Services, "canonical"> & {
  readonly board: Pick<Board.Interface, "nativeState" | "nativeCommandWithHost">
  readonly sessions: SessionV2.Interface
  readonly models: Pick<SessionSubagentModels.Interface, "assert" | "assertChild">
}
export type Input = {
  readonly boardProjectID: BoardSchema.ProjectID
  readonly issueID: BoardSchema.IssueID
  readonly captureActivityID: BoardSchema.ActivityID
  readonly authoritySessionID: SessionV2.ID
  readonly model: Model.Ref
  readonly experimentalStage?:true
  readonly expectedCampaignID?:BoardSchema.CampaignID|null
  readonly planningMethod?:BoardNative.PlanningMethod
}
const refuse = (message: string) => new ToolFailure({ message: "Board planning HOLD: " + message })
const same = (a: unknown, b: unknown) =>
  isDeepStrictEqual(JSON.parse(JSON.stringify(a ?? null)), JSON.parse(JSON.stringify(b ?? null)))
const capture = Effect.fn("BoardNativePlanning.capture")(function* (s: Services, input: Input) {
  const row = yield* s.db
    .select()
    .from(BoardActivityTable)
    .where(eq(BoardActivityTable.id, input.captureActivityID))
    .get()
    .pipe(Effect.orDie)
  const data = row?.after,
    meta = data?.nativeIntent
  if (
    !row ||
    row.project_id !== input.boardProjectID ||
    row.issue_id !== input.issueID ||
    row.actor !== "owner" ||
    row.action !== "issue.create" ||
    row.undone_by !== null ||
    typeof data?.title !== "string" ||
    typeof data.body !== "string" ||
    typeof meta !== "object" ||
    meta === null ||
    !("commandID" in meta) ||
    typeof meta.commandID !== "string"
  )
    return yield* refuse("Exact non-reverted native intention required")
  return { title: data.title, body: data.body }
})
const scope = Effect.fn("BoardNativePlanning.scope")(function* (s: Services, input: Input) {
  const project = yield* s.db
    .select()
    .from(BoardProjectTable)
    .where(eq(BoardProjectTable.id, input.boardProjectID))
    .get()
    .pipe(Effect.orDie)
  const issue = yield* s.db
    .select()
    .from(BoardIssueTable)
    .where(and(eq(BoardIssueTable.id, input.issueID), eq(BoardIssueTable.project_id, input.boardProjectID)))
    .get()
    .pipe(Effect.orDie)
  const parent = yield* s.store.get(input.authoritySessionID)
  if (
    !project ||
    !issue ||
    project.status !== "active" ||
    project.github_repo !== null ||
    !project.repo_project_id ||
    issue.paused ||
    issue.hold_before_merge ||
    ["intake", "queue", "shipped", "cut"].includes(issue.stage) ||
    !parent ||
    parent.parentID ||
    parent.agent !== "maestro" ||
    parent.time.archived !== undefined ||
    project.repo_project_id !== parent.projectID
  )
    return yield* refuse("Active exact Maestro project authority required")
  if(input.experimentalStage){
    if(!parent.model)return yield* refuse("Recorded Maestro authority model required")
    if(project.budget_usd!==null)return yield* refuse("Native budget accounting is not yet qualified for this capped project")
    const associations=yield* s.db.select({id:BoardProjectTable.id}).from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id,project.repo_project_id)).limit(2).all().pipe(Effect.orDie)
    if(associations.length!==1||associations[0]!.id!==project.id)return yield* refuse("Selected Board association changed")
    const history=yield* BoardNative.readProjectJournalEntries(s.db,project.id)
    const projection=BoardNative.projectedProject(history),claim=projection.claims.get(issue.id)
    if((claim??null)!==(input.expectedCampaignID??null))return yield* refuse("Campaign planning scope changed")
    if(claim){const campaign=projection.campaigns.get(claim);if(!campaign||campaign.authoritySessionID!==parent.id||campaign.budgetUsd!==null)return yield* refuse("Campaign authority or resource gate refuses planning")}
    const initial=BoardNative.cardJournalEntries(history).find(r=>r.event.issueID===issue.id&&r.event.action.kind==="adopt")
    if(initial&&(initial.event.actor.sessionID!==parent.id||!same(initial.event.actor.model,parent.model)))return yield* refuse("Original Maestro authority model changed")
  }
  const blocking = yield* s.db
    .select()
    .from(BoardQuestionTable)
    .where(
      and(
        eq(BoardQuestionTable.project_id, project.id),
        eq(BoardQuestionTable.issue_id, issue.id),
        eq(BoardQuestionTable.status, "open"),
        eq(BoardQuestionTable.blocking, true),
      ),
    )
    .get()
    .pipe(Effect.orDie)
  if (blocking) return yield* refuse("Owner decision pending")
  return { project, issue, parent }
})
/** Host-only. Stage an actual retained planning seat, without engaging model/provider. */
export const prepare = Effect.fn("BoardNativePlanning.prepare")(function* (s: Services, input: Input) {
  const { project, issue, parent } = yield* scope(s, input)
  const original = yield* capture(s, input)
  if(input.experimentalStage&&(original.title!==issue.title||original.body!==issue.body))return yield* refuse("Current work package differs from original captured intention")
  yield* s.models.assertChild(parent.id, input.model).pipe(Effect.mapError((e) => refuse(String(e))))
  const initial=yield* s.board.nativeState(project.key,issue.number).pipe(Effect.mapError(e=>refuse(e.message)))
  const reframe=initial?.admissionReframe
  if(reframe&&!input.experimentalStage)return yield* refuse('Dedicated reframe planning stage required')
  const id = SessionV2.ID.make(BoardNative.planningSessionID(project.id, issue.id, parent.id,reframe?.rounds.at(-1)?.commandID))
  const existing=initial?.reservedSeats.archie??reframe?.base
  const frozenMethod=existing?BoardNative.planningMethod(original.title,original.body,existing.prompt):undefined
  if(existing&&(!frozenMethod||(input.planningMethod!==undefined&&frozenMethod!==input.planningMethod)))return yield* refuse("Original planning method differs")
  const method=frozenMethod??input.planningMethod??"legacy-v1"
  if(method!=='tasks-v3'&&BoardNative.ownerWPAcceptancePolicy(BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(s.db,project.id)),issue.id))return yield* refuse('Owner WP acceptance policy requires tasks-v3 planning')
  const prompt = BoardNative.planningPrompt(original.title, original.body, method)
  const reservation = { sessionID: id, model: input.model, captureActivityID: input.captureActivityID, prompt }
  if(reframe&&!same(reframe.base,{model:input.model,captureActivityID:input.captureActivityID,prompt}))return yield* refuse('Clarified planning reservation differs')
  const delivery=BoardNative.clarifiedPlanningPrompt(prompt,reframe?.rounds)
  const writer: BoardSchema.Writer = {
    kind: "seat",
    seat: "maestro",
    sessionID: parent.id,
    messageID: null,
    callID: null,
    model: parent.model ?? null,
  }
  const commandID = (part: string) => "planning-" + id + "-" + part
  const command = (action: BoardSchema.NativeAction, expectedRevision: number, part: string) =>
    s.board
      .nativeCommandWithHost(
        { project: project.key, number: issue.number, action, expectedRevision, commandID: commandID(part) },
        writer,
        { verify: () => Effect.fail(new Board.RefusedError({ message: "Planning assembly cannot settle evidence" })), ...(input.experimentalStage?{planningStage:{coreProjectID:parent.projectID,captureActivityID:input.captureActivityID,campaignID:input.expectedCampaignID??null}}:{}) },
      )
      .pipe(Effect.mapError((e) => refuse(e.message)))
  const read = () => s.board.nativeState(project.key, issue.number).pipe(Effect.mapError((e) => refuse(e.message)))
  let state = yield* read()
  if (!state) state = yield* command({ kind: "adopt", template: "standard" }, -1, "adopt")
  if (
    state.authoritySessionID !== parent.id ||
    state.column !== "archie-plan" ||
    state.decisionID ||
    state.template !== "standard"
  )
    return yield* refuse("Card is not in ordinary planning under this authority")
  if (!state.reservedSeats.archie)
    state = yield* command({ kind: "reserve-seat", seat: "archie", ...reservation }, state.revision, "reserve")
  if (!same(state.reservedSeats.archie, reservation)) return yield* refuse("Original reservation differs")
  const current = Effect.gen(function* () {
    const live = yield* scope(s, input)
    const captured = yield* capture(s, input)
    if(input.experimentalStage&&(captured.title!==live.issue.title||captured.body!==live.issue.body))return yield* refuse("Current work package differs from original captured intention")
    const now = yield* read()
    if (
      !same(live.parent.location, parent.location) ||
      !same(live.parent.model, parent.model) ||
      !same(captured, original) ||
      !now ||
      now.column !== "archie-plan" ||
      now.template !== "standard" ||
      now.authoritySessionID !== parent.id ||
      now.decisionID ||
      !same(now.admissionReframe,reframe) ||
      !same(now.reservedSeats.archie, reservation) ||
      (now.bindings.archie && now.bindings.archie !== id)
    )
      return yield* refuse("Reservation no longer current")
    for (const decisionID of [now.resolvedDecisionID, now.policyDecisionID]) {
      if (!decisionID) continue
      const d = yield* s.db
        .select()
        .from(BoardDecisionTable)
        .where(eq(BoardDecisionTable.id, decisionID))
        .get()
        .pipe(Effect.orDie)
      if (
        !d ||
        d.project_id !== project.id ||
        d.issue_id !== issue.id ||
        d.overturned_by_id !== null ||
        d.answered_by !== "owner"
      )
        return yield* refuse("Decision superseded")
    }
    return now
  })
  const guard = current.pipe(Effect.asVoid, Effect.orDie)
  state = yield* current
  if (state.bindings.archie && !(yield* s.store.get(id)))
    return yield* refuse("Retained planning Session missing; cannot recreate history")
  if (!state.bindings.archie) {
    const pending = yield* s.db
      .select({ id: SessionInputTable.id })
      .from(SessionInputTable)
      .where(eq(SessionInputTable.session_id, id))
      .limit(1)
      .get()
      .pipe(Effect.orDie)
    const message = yield* s.db
      .select({ id: SessionMessageTable.id })
      .from(SessionMessageTable)
      .where(eq(SessionMessageTable.session_id, id))
      .limit(1)
      .get()
      .pipe(Effect.orDie)
    if (pending || message) return yield* refuse("Seat used before exact Board binding")
  }
  yield* guard
  const child = yield* s.sessions
    .create(
      { id, parentID: parent.id, agent: AgentV2.ID.make("archie"), model: input.model, location: parent.location },
      { inheritParentPlacement: true, beforeCommit: guard },
    )
    .pipe(Effect.mapError((e) => refuse(String(e))))
  if (
    child.id !== id ||
    child.parentID !== parent.id ||
    child.projectID !== parent.projectID ||
    child.agent !== "archie" ||
    !same(child.model, input.model) ||
    !same(child.location, parent.location) ||
    child.time.archived !== undefined
  )
    return yield* refuse("Actual retained Session differs from reservation")
  yield* s.models.assert(child.id, input.model).pipe(Effect.mapError((e) => refuse(String(e))))
  state = yield* current
  if (!state.bindings.archie)
    state = yield* command({ kind: "bind", seat: "archie", sessionID: id, model: input.model }, state.revision, "bind")
  const entries = yield* BoardNative.readJournalEntries(s.db, project.id)
  const binds = entries.filter(
    (r) =>
      r.event.commandID === commandID("bind") &&
      r.event.issueID === issue.id &&
      r.event.action.kind === "bind" &&
      r.event.action.sessionID === id,
  )
  if (binds.length !== 1) return yield* refuse("Unique committed bind required")
  const route = yield* NativeSession.committedDelivery(s.db, s.board, s.store, binds[0]!.id).pipe(
    Effect.catchDefect(() => Effect.fail(refuse("Original planning bind is stale"))),
  )
  if (route.intent.binding.id !== id || route.intent.body !== delivery)
    return yield* refuse("Frozen Board dispatch differs")
  const logical = yield* UpstreamProvenanceV2.prepareBoardAuthor(s, binds[0]!.id).pipe(
    Effect.mapError((e) => refuse(e.message)),
  )
  return { child, route, logical }
})
export const stage = Effect.fn("BoardNativePlanning.stage")(function* (s: Services, input: Input) {
  const prepared = yield* prepare(s, input)
  const admitted = yield* NativeSession.admit(s.sessions, s.store, prepared.route.intent, prepared.route.guard, {
    resume: false,
    before:input.experimentalStage?Effect.gen(function*(){const live=yield* scope(s,input);const cap=yield* capture(s,input);const native=yield* s.board.nativeState(live.project.key,live.issue.number);const r=native?.reservedSeats.archie;if(cap.title!==live.issue.title||cap.body!==live.issue.body||!r||!BoardNative.planningMethod(cap.title,cap.body,r.prompt)||prepared.route.intent.body!==BoardNative.clarifiedPlanningPrompt(r.prompt,native?.admissionReframe?.rounds))return yield* refuse("Captured intention changed before input admission")}).pipe(Effect.asVoid,Effect.orDie):undefined,
  }).pipe(Effect.mapError((e) => refuse(String(e))))
  return { ...prepared, admitted }
})

const runPrepared = Effect.fn("BoardNativePlanning.runPrepared")(function* (
  s: Services & { readonly execution: SessionExecution.Interface },
  prepared: Effect.Success<ReturnType<typeof stage>>,
  transport?:Effect.Effect<void,import('@orchestra/core/relay-workflow-binding').RelayWorkflowBinding.Held>,
) {
  const { route, child } = prepared
  const admission = yield* BoardNativeAdmission.verifyForDispatch(s, route.intent.eventID)
  const previous = yield* NativeSession.completed(s.db, s.store, route.intent, route.guard).pipe(
    Effect.mapError((e) => refuse(String(e))),
  )
  if (previous) return { prepared, admission, reply: previous }
  const ran = yield* s.execution
    .exclusive(
      child.id,
      s.execution.withRunner(child.id, (runner) =>
        BoardPlanningSession.withRun(s.db, child.id, admission.id, runner.run({ sessionID: child.id, force: false }),transport),
      ),
      { discardPending: true },
    )
    .pipe(Effect.mapError((e) => refuse(String(e))))
  if (Option.isNone(ran)) return yield* refuse("Planning seat busy")
  yield* route.guard
  yield* BoardNativeAdmission.verifyForDispatch(s, route.intent.eventID, admission.id)
  const reply = yield* NativeSession.completed(s.db, s.store, route.intent, route.guard).pipe(
    Effect.mapError((e) => refuse(String(e))),
  )
  if (!reply) return yield* refuse("No exact completed planning reply")
  return { prepared, admission, reply }
})
export const run = Effect.fn("BoardNativePlanning.run")(function*(s:Services&{execution:SessionExecution.Interface},input:Input,transport?:Effect.Effect<void,import('@orchestra/core/relay-workflow-binding').RelayWorkflowBinding.Held>){
  if(transport)yield* transport.pipe(Effect.mapError(e=>refuse(e.reason)))
  return yield* runPrepared(s,yield* stage(s,input),transport)
})
export const inspectRework=Effect.fn("BoardNativePlanning.inspectRework")(function*(s:Services,eventID:string){
 const row=yield* GovernanceRecordsV2.row(s.db,eventID)
 if(!row||row.type!==EventV2.versionedType(BoardSchema.Event.NativeEvent.type,1))return yield* refuse("Missing plan repair dispatch")
 const e=Schema.decodeUnknownSync(BoardSchema.Event.NativeEvent.data)(row.data),a=e.action
 if(row.aggregate_id!=="board-native:"+e.projectID||e.from!=="lucy-plan"||e.to!=="archie-plan"||a.kind!=="result"||a.outcome!=="review-fix"||!a.feedback||!a.candidateRef||!e.actor.sessionID||!e.actor.model||e.actor.seat!=="lucy")return yield* refuse("Exact committed plan FIX_FIRST required")
 const route=yield* NativeSession.committedDelivery(s.db,s.board,s.store,eventID).pipe(Effect.catchDefect(()=>Effect.fail(refuse("Repair dispatch stale"))));const b=route.intent.binding
 if(b.agent!=="archie"||!BoardNative.isPlanningSession(b.id))return yield* refuse("Retained planning seat required")
 const previousPlan=yield* GovernanceRecordsV2.readWorkflowRevision(s.db,a.candidateRef).pipe(Effect.mapError(x=>refuse(x.reason)))
 if(previousPlan.revision!=="v4"||previousPlan.upstreamAttribution.authorSessionID!==b.id||previousPlan.sessionID!==b.parentID)return yield* refuse("Repair plan differs from retained seat")
 const review=yield* WorkflowRecordsV2.review(s.db,a.receiptRef)
 if(!review||review.stage!=="plan"||review.verdict!=="FIX_FIRST"||review.sessionID!==b.parentID||a.feedback!==MaestroReviewRecords.planFeedback(review))return yield* refuse("Exact recorded Lucy repair required")
 const origin=yield* MaestroReviewRecords.verifyBoardOrigin(s,a.receiptRef,{sessionID:b.parentID,boardProjectID:e.projectID,issueID:e.issueID,stage:"plan",validationRecordID:review.validationRecordID,candidateRef:a.candidateRef,reviewerSessionID:e.actor.sessionID,model:e.actor.model})
 if(origin.assistantMessageID!==e.actor.messageID||origin.toolCallID!==e.actor.callID)return yield* refuse("Review actor differs")
 yield* WorkflowAdmissionV2.upstream(s,previousPlan)
 const admission=yield* BoardNativeAdmission.verifyForDispatch(s,eventID,previousPlan.admissionMessageID)
 const child=yield* s.store.get(b.id);if(!child)return yield* refuse("Retained seat missing; no context recreation")
 yield* s.models.assert(child.id,b.model).pipe(Effect.mapError(x=>refuse(String(x))))
 yield* route.guard
 return {child,route,admission}
})
export const stageRework=Effect.fn("BoardNativePlanning.stageRework")(function*(s:Services,eventID:string,before?:Effect.Effect<void>){
 const {child,route}=yield* inspectRework(s,eventID)
 if(before)yield* before
 const logical=yield* UpstreamProvenanceV2.prepareBoardAuthor(s,eventID).pipe(Effect.mapError(x=>refuse(x.message)))
 yield* route.guard
 const admitted=yield* NativeSession.admit(s.sessions,s.store,route.intent,route.guard,{resume:false,before}).pipe(Effect.mapError(x=>refuse(String(x))))
 return {child,route,logical,admitted}
})
export const resumeRework=Effect.fn("BoardNativePlanning.resumeRework")(function*(s:Services&{execution:SessionExecution.Interface},eventID:string,transport?:Effect.Effect<void,import('@orchestra/core/relay-workflow-binding').RelayWorkflowBinding.Held>){
 if(transport)yield* transport.pipe(Effect.mapError(e=>refuse(e.reason)))
 const prepared=yield* stageRework(s,eventID,transport?.pipe(Effect.orDie))
 const input=yield* SessionInput.find(s.db,NativeSession.promptID(prepared.route.intent))
 if(!input||input.promotedSeq!==undefined)return yield* refuse("Repair outcome is unknown; recover the exact recorded reply without automatic retry.")
 return yield* runPrepared(s,prepared,transport)
})
type SettleServices = BoardNativeEvidence.Services & {
  readonly board: Pick<Board.Interface, "nativeState" | "nativeCommandWithHost">
  readonly wpAcceptancePolicy?:MaestroPlanningTools.WPPolicySource
}
/** Settle the exact retained planning proposal into one native plan-ready receipt; never approves it. */
type RecordedPlanningServices=Pick<SettleServices,'db'|'events'|'store'>
const recordedPlanningSource=Effect.fnUntraced(function*(s:RecordedPlanningServices,eventID:string){
  const original = yield* NativeSession.historicalDelivery(s.db, s.store, eventID).pipe(
    Effect.mapError((e) => refuse(String(e))),
    Effect.catchDefect(() => Effect.fail(refuse("Original planning dispatch missing"))),
  )
  const b = original.intent.binding,
    reply = original.reply
  if (b.agent !== "archie" || !BoardNative.isPlanningSession(b.id) || !reply)
    return yield* refuse("Exact completed reserved planning reply required")
  const writer: BoardSchema.Writer = {
    kind: "seat",
    seat: "archie",
    sessionID: b.id,
    messageID: reply.replyID,
    callID: null,
    model: b.model,
  }
  const commandID = "board-plan-ready-" + eventID
  return {original,b,reply,writer,commandID}
})
const readSettledAt=Effect.fnUntraced(function*(s:RecordedPlanningServices,eventID:string,source:Effect.Success<ReturnType<typeof recordedPlanningSource>>){
 const {original,b,reply,writer,commandID}=source
  const prior = (yield* BoardNative.readJournalEntries(s.db, original.scope.projectID)).filter(
    (r) => r.event.commandID === commandID,
  )
  if (prior.length) {
    const found = prior[0]!,
      e = found.event,
      a = e.action
    if (
      prior.length !== 1 ||
      e.issueID !== original.scope.issueID ||
      e.revision !== original.scope.revision + 1 ||
      e.from !== "archie-plan" ||
      e.to !== "lucy-plan" ||
      !same(e.actor, writer) ||
      a.kind !== "result" ||
      a.outcome !== "plan-ready" ||
      a.sessionID !== b.id ||
      !a.candidateRef ||
      a.receiptRef !== a.candidateRef ||
      a.requiresMandate !== true
    )
      return yield* refuse("Conflicting plan settlement receipt")
    const plan = yield* GovernanceRecordsV2.readWorkflowRevision(s.db, a.candidateRef).pipe(
      Effect.mapError((e) => refuse(e.reason)),
    )
    if (
      plan.revision !== "v4" ||
      plan.upstreamAttribution.dispatch.eventID !== eventID ||
      plan.upstreamAttribution.authorMessageID !== reply.replyID ||
      plan.upstreamAttribution.authorSessionID !== b.id ||
      plan.sessionID !== b.parentID
    )
      return yield* refuse("Historical plan settlement differs")
    const p=BoardNative.projectedProject((yield* BoardNative.readProjectJournalEntries(s.db,e.projectID,found.seq)).filter(r=>r.seq<found.seq))
    if((plan.wpAcceptancePin&&BoardNative.isOwnerWPPolicyRef(plan.wpAcceptancePin.policy.policyRef)||p.wpPolicies.has(e.issueID))&&!BoardNative.ownerWPPolicyPinMatches(p,e.issueID,plan.wpAcceptancePin))return yield* refuse('Historical owner WP acceptance policy differs')

    const { state } = yield* BoardNative.readStateAt(s.db, e.projectID, e.issueID, found.seq)
    if (!state || state.column !== "lucy-plan" || state.planRef !== plan.id)
      return yield* refuse("Historical settlement projection differs")
    const validation=yield* BoardNativeValidation.verifyHistorical(s,plan.id,'evt_maestro_validation_'+MaestroReviewRecords.hash([b.parentID,'board-wp-'+plan.revisionHash]))
    if(a.taskGraph){
      if(a.taskGraph.validationRef!==validation.id)return yield* refuse('Historical validation differs')
      const taskGraph=yield* BoardNativeTaskPlan.commitment(s,{dispatchEventID:eventID,projectID:e.projectID,issueID:e.issueID,authorSessionID:b.id,validation})
      if(!same(taskGraph,a.taskGraph)||!same(state.taskGraph,a.taskGraph))return yield* refuse("Historical committed Task graph differs")
    }
    return { planRef: plan.id, eventID: found.id, state, replayed: true }
  }
 return undefined
})
export const readSettledPlanning=Effect.fn('BoardNativePlanning.readSettledPlanning')(function*(s:RecordedPlanningServices,eventID:string){return yield* readSettledAt(s,eventID,yield* recordedPlanningSource(s,eventID))})
export const settlePlanning = Effect.fn("BoardNativePlanning.settlePlanning")(function* (
  s: SettleServices,
  publication: Parameters<typeof MaestroPlanningTools.recordBoardPlan>[1],
  eventID: string,
  before:Effect.Effect<void>=Effect.void,
) {
  const source=yield* recordedPlanningSource(s,eventID),{original,b,reply,writer,commandID}=source
  const prior=yield* readSettledAt(s,eventID,source);if(prior)return prior
  const route = yield* NativeSession.committedDelivery(s.db, s.board, s.store, eventID).pipe(
    Effect.catchDefect(() => Effect.fail(refuse("Planning dispatch no longer current"))),
  )
  if (
    route.intent.binding.id !== b.id ||
    route.scope.issueID !== original.scope.issueID ||
    route.scope.revision !== original.scope.revision
  )
    return yield* refuse("Current dispatch differs")
  const guard=route.guard.pipe(Effect.andThen(before));yield* guard
  const planned = yield* MaestroPlanningTools.recordBoardPlan(s, publication, {
    eventID,
    authorMessageID: reply.replyID,
  },before)
  const planRef = planned.record.planRevisionID
  const pinnedPlan=yield* GovernanceRecordsV2.readWorkflowRevision(s.db,planRef).pipe(Effect.mapError(e=>refuse(e.reason)))
  if(pinnedPlan.revision!=='v4')return yield* refuse("Exact native reviewed policy revision missing")
  yield* MaestroPlanningTools.verifyCurrentWPPolicyPin(s,pinnedPlan)
  const validation = yield* BoardNativeValidation.qualify(s, planRef, guard)
  yield* MaestroPlanningTools.verifyCurrentWPPolicyPin(s,pinnedPlan)
  const taskGraph=yield* BoardNativeTaskPlan.commitment(s,{dispatchEventID:eventID,projectID:original.scope.projectID,issueID:original.scope.issueID,authorSessionID:b.id,validation})
  const action: Extract<BoardSchema.NativeAction, { kind: "result" }> = {
    kind: "result",
    outcome: "plan-ready",
    sessionID: b.id,
    receiptRef: planRef,
    candidateRef: planRef,
    requiresMandate: true,
    ...(taskGraph?{taskGraph}:{}),
  }
  yield* guard
  yield* MaestroPlanningTools.verifyCurrentWPPolicyPin(s,pinnedPlan)
  const state = yield* s.board
    .nativeCommandWithHost(
      {
        project: route.scope.project,
        number: route.scope.number,
        commandID,
        expectedRevision: route.scope.revision,
        action,
      },
      writer,
      {
        verify: (input, actor) =>
          guard.pipe(Effect.andThen(MaestroPlanningTools.verifyCurrentWPPolicyPin(s,pinnedPlan)),
            Effect.andThen(BoardNativeEvidence.verify(s,input,actor)),
            Effect.mapError((e) => new Board.RefusedError({ message: e.message })),
          ),
      },
    )
    .pipe(Effect.mapError((e) => refuse(e.message)))
  if (state.column !== "lucy-plan" || state.planRef !== planRef || !state.mandateRequired)
    return yield* refuse("Native plan settlement did not reach review")
  const rows = (yield* BoardNative.readJournalEntries(s.db, original.scope.projectID)).filter(
    (r) => r.event.commandID === commandID && r.event.issueID === original.scope.issueID,
  )
  if (rows.length !== 1) return yield* refuse("Unique plan-ready journal receipt missing")
  return { planRef, validationRef: validation.id, eventID: rows[0]!.id, state, replayed: false }
})
