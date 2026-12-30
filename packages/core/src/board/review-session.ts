export * as BoardReviewSession from "./review-session"
import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { and, desc, eq, sql,inArray } from "drizzle-orm"
import { Effect, Schema } from "effect"
import { Board } from "@orchestra/schema/board"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import type { Database } from "../database/database"
import { EventV2 } from "../event"
import { RelayWorkflowBinding } from "../relay-workflow-binding"
import { Prompt } from "../session/prompt"
import { SessionSchema } from "../session/schema"
import type {SessionInput} from "../session/input"
import {SessionEvent} from "@orchestra/schema/session-event"
import { SessionMessage } from "../session/message"
import {SessionSubagentModels} from "../session/subagent-models"
import { SessionInputTable, SessionMessageTable, SessionTable } from "../session/sql"
import { BoardTaskWorkflowMandate } from "./task-workflow-mandate"
import { BoardNative } from "./native"
import { BoardIssueTable, BoardProjectTable, BoardQuestionTable, BoardDecisionTable } from "./sql"
type Db = Database.Interface["db"]
export type Reservation = typeof MaestroEvent.Review.BoardSessionReserved.data.Type
type Turn = typeof MaestroEvent.Review.BoardTurnAuthorized.data.Type
const held = (reason = "BOARD_REVIEW_AUTHORITY_MISMATCH") => new RelayWorkflowBinding.Held({ reason })
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex")
const reservationID = (sessionID: string) => EventV2.ID.make("evt_board_review_session_" + hash(sessionID))
const turnID = (sessionID: string, promptID: string) =>
  EventV2.ID.make("evt_board_review_turn_" + hash([sessionID, promptID]))
export const promptID = (sessionID: string, key: string) =>
  SessionMessage.ID.make("msg_lucy_review_" + createHash("sha256").update(`${sessionID}\0${key}`).digest("hex"))
const equal = (a: unknown, b: unknown) =>
  isDeepStrictEqual(JSON.parse(JSON.stringify(a ?? null)), JSON.parse(JSON.stringify(b ?? null)))
const row = (db: Db, id: string) =>
  db
    .select()
    .from(EventV2.EventTable)
    .where(eq(EventV2.EventTable.id, EventV2.ID.make(id)))
    .get()
    .pipe(Effect.orDie)
const session = (db: Db, id: string) =>
  db
    .select()
    .from(SessionTable)
    .where(eq(SessionTable.id, SessionSchema.ID.make(id)))
    .get()
    .pipe(Effect.orDie)
const type = <D extends { type: string }>(d: D) => EventV2.versionedType(d.type, 1)
const existing = Effect.fn("BoardReviewSession.existing")(function* (db: Db, id: string) {
  const r = yield* row(db, reservationID(id))
  if (!r) return undefined
  if (r.type !== type(MaestroEvent.Review.BoardSessionReserved) || r.aggregate_id !== id) return yield* held()
  const data = Schema.decodeUnknownSync(MaestroEvent.Review.BoardSessionReserved.data)(r.data)
  if (data.sessionID !== id) return yield* held()
  return { id: r.id, data }
})
export const taskLeadReservation=Effect.fnUntraced(function*(db:Db,x:{boardProjectID:string;issueID:string;taskID:string;mandateID:string;candidateEventID:string}){
 const rows=yield* db.select().from(EventV2.EventTable).where(and(
  eq(EventV2.EventTable.type,type(MaestroEvent.Review.BoardSessionReserved)),
  sql`json_extract(${EventV2.EventTable.data},'$.task.candidateEventID')=${x.candidateEventID}`,
  sql`json_extract(${EventV2.EventTable.data},'$.sessionID')=json_extract(${EventV2.EventTable.data},'$.leadSessionID')`
 )).limit(2).all().pipe(Effect.orDie)
 if(rows.length>1)return yield* held('BOARD_TASK_REVIEW_LEAD_AMBIGUOUS')
 const r=rows[0];if(!r)return undefined
 const data=Schema.decodeUnknownSync(MaestroEvent.Review.BoardSessionReserved.data)(r.data)
 if(!data.task||data.sessionID!==data.leadSessionID||r.aggregate_id!==data.sessionID||r.id!==reservationID(data.sessionID)||data.boardProjectID!==x.boardProjectID||data.issueID!==x.issueID||data.task.taskID!==x.taskID||data.task.mandateID!==x.mandateID||data.task.candidateEventID!==x.candidateEventID||data.dispatchEventID!==x.candidateEventID||data.stage!=='code'||data.sessionID!==BoardNative.taskReviewSessionID(x.candidateEventID,data.model))return yield* held('BOARD_TASK_REVIEW_LEAD_IDENTITY_DIFFERS')
 return {id:r.id,data}
},Effect.catchDefect(()=>Effect.fail(held('BOARD_TASK_REVIEW_LEAD_ACQUISITION'))))
const live = Effect.fn("BoardReviewSession.live")(function* (
  db: Db,
  r: Reservation,
  requireBound = true,
  requireSession = true,
) {
  const p = yield* db
      .select()
      .from(BoardProjectTable)
      .where(eq(BoardProjectTable.id, Board.ProjectID.make(r.boardProjectID)))
      .get()
      .pipe(Effect.orDie),
    i = yield* db
      .select()
      .from(BoardIssueTable)
      .where(
        and(
          eq(BoardIssueTable.id, Board.IssueID.make(r.issueID)),
          eq(BoardIssueTable.project_id, Board.ProjectID.make(r.boardProjectID)),
        ),
      )
      .get()
      .pipe(Effect.orDie)
  if (
    !p ||
    !i ||
    p.status !== "active" ||
    p.github_repo !== null ||
    i.paused ||
    i.hold_before_merge ||
    ["intake", "queue", "shipped", "cut"].includes(i.stage)
  )
    return yield* held("BOARD_REVIEW_CARD_HELD")
  const aggregate = `board-native:${p.id}`,
    last = yield* db
      .select({ seq: EventV2.EventTable.seq })
      .from(EventV2.EventTable)
      .where(eq(EventV2.EventTable.aggregate_id, aggregate))
      .orderBy(desc(EventV2.EventTable.seq))
      .limit(1)
      .get()
      .pipe(Effect.orDie)
  if (!last) return yield* held()
  const { state: s } = yield* BoardNative.readStateAt(db, p.id, i.id, last.seq)
  const dispatch = yield* row(db, r.dispatchEventID)
  if (!dispatch || dispatch.aggregate_id !== aggregate || dispatch.type !== type(Board.Event.NativeEvent))
    return yield* held()
  const d = Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(dispatch.data),
    column = r.stage === "plan" ? "lucy-plan" : "lucy-code"
  if(r.task){
   const t=r.task,run=s?.taskRuns?.[t.taskID],action=d.action
   if(!s||!run||s.column!=='backend'||s.authoritySessionID!==r.authoritySessionID||s.decisionID||s.planRef!==run.planRef||s.taskGraph?.validationRef!==r.validationRecordID||run.mandateID!==t.mandateID||run.definitionHash!==t.definitionHash||!run.sessionID||!run.candidate||!run.candidateRevision||r.stage!=='code'||r.dispatchEventID!==t.candidateEventID||d.projectID!==p.id||d.issueID!==i.id||d.from!=='backend'||d.to!=='backend'||action.kind!=='task-candidate-recorded'||action.taskID!==t.taskID||action.mandateID!==t.mandateID||action.sessionID!==run.sessionID||action.planRef!==run.planRef||action.expectedTaskRevision+1!==run.candidateRevision||!equal(action.receipt,run.candidate.receipt)||action.position!==run.candidate.position||r.candidateRef!==action.receipt.artifactRef||r.leadSessionID!==BoardNative.taskReviewSessionID(t.candidateEventID,r.model)||!BoardNative.isTaskReviewSession(r.sessionID))return yield* held('BOARD_TASK_REVIEW_SCOPE')
   const bound=yield* BoardTaskWorkflowMandate.readTaskBound(db,run.sessionID),witness=yield* BoardTaskWorkflowMandate.current(db,bound)
   if(witness.state.revision!==s.revision||witness.run.mandateID!==t.mandateID)return yield* held('BOARD_TASK_REVIEW_SCOPE')
   if(run.reviewBlocked)return yield* held('BOARD_TASK_REVIEW_ALREADY_BLOCKED')
   if(requireBound||run.phase==='review-bound'){
    if(run.phase!=='review-bound'||!run.review||run.review.candidateEventID!==t.candidateEventID||run.review.reviewerSessionID!==r.leadSessionID||!equal(run.review.model,r.model))return yield* held('BOARD_TASK_REVIEW_BINDING')
   }else if(run.phase!=='candidate-recorded'||r.sessionID!==r.leadSessionID)return yield* held('BOARD_TASK_REVIEW_BINDING')
  }else{
  if (
    !s ||
    s.authoritySessionID !== r.authoritySessionID ||
    s.decisionID ||
    s.column !== column ||
    d.projectID !== p.id ||
    d.issueID !== i.id ||
    d.to !== column ||
    d.action.kind !== "result" ||
    d.action.outcome !== (r.stage === "plan" ? "plan-ready" : "backend-ready") ||
    d.action.candidateRef !== r.candidateRef ||
    (r.stage === "plan"
      ? s.planRef !== r.candidateRef
      : s.candidateRef !== r.candidateRef ||
        s.backendRef !== d.action.receiptRef ||
        !s.mandate ||
        s.mandate.revoked ||
        !s.mandate.authorizationID ||
        s.mandate.validationRef !== r.validationRecordID)
  )
    return yield* held()
  if (requireBound) {
    if (
      s.bindings.lucy !== r.leadSessionID ||
      s.reviewCandidate !== r.candidateRef ||
      !equal(s.bindingModels.lucy, r.model)
    )
      return yield* held()
  } else if (
    r.sessionID !== r.leadSessionID ||
    (s.reviewCandidate === r.candidateRef && s.bindings.lucy !== r.leadSessionID)
  )
    return yield* held()
  }
  const q = yield* db
    .select()
    .from(BoardQuestionTable)
    .where(
      and(
        eq(BoardQuestionTable.issue_id, i.id),
        eq(BoardQuestionTable.project_id, p.id),
        eq(BoardQuestionTable.status, "open"),
        eq(BoardQuestionTable.blocking, true),
      ),
    )
    .get()
    .pipe(Effect.orDie)
  if (q) return yield* held("BOARD_REVIEW_OWNER_DECISION_PENDING")
  if (s.resolvedDecisionID) {
    const answer = yield* db
      .select()
      .from(BoardDecisionTable)
      .where(eq(BoardDecisionTable.id, s.resolvedDecisionID))
      .get()
      .pipe(Effect.orDie)
    if (!answer || answer.overturned_by_id !== null) return yield* held("BOARD_REVIEW_DECISION_SUPERSEDED")
  }
  const authority = yield* session(db, r.authoritySessionID),
    child = yield* session(db, r.sessionID)
  if (
    !authority ||
    authority.agent !== "maestro" ||
    authority.project_id !== r.projectID ||
    authority.time_archived !== null ||
    r.parentSessionID !== (r.sessionID === r.leadSessionID ? r.authoritySessionID : r.leadSessionID) ||
    ((requireSession || child) &&
      (!child ||
        child.agent !== "lucy" ||
        child.parent_id !== r.parentSessionID ||
        child.project_id !== r.projectID ||
        child.time_archived !== null ||
        child.directory !== authority.directory ||
        child.workspace_id !== authority.workspace_id ||
        !child.model ||
        !equal(child.model, r.model)))
  )
    return yield* held()
  if (r.sessionID !== r.leadSessionID) {
    const lead = yield* session(db, r.leadSessionID)
    if (
      !lead ||
      lead.agent !== "lucy" ||
      lead.parent_id !== authority.id ||
      lead.project_id !== r.projectID ||
      lead.time_archived !== null ||
      lead.directory !== authority.directory ||
      lead.workspace_id !== authority.workspace_id ||
      !equal(lead.model, r.model)
    )
      return yield* held()
  }
  if(r.task){
    const policy=yield* Effect.try({try:()=>SessionSubagentModels.fromStorage(authority.id,authority.subagent_models),catch:()=>held('BOARD_TASK_REVIEW_MODEL_POLICY_INVALID')})
    if(!SessionSubagentModels.permits(policy?[policy]:[],r.model))return yield* held('BOARD_TASK_REVIEW_MODEL_POLICY_DENIED')
  }
  const plan = s.planRef ? yield* row(db, s.planRef) : undefined,
    validation = yield* row(db, r.validationRecordID)
  if (
    !plan ||
    plan.type !== EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type, 4) ||
    !validation ||
    validation.type !== EventV2.versionedType(MaestroEvent.Validation.RecordedV3.type, 3)
  )
    return yield* held()
  if(r.stage==='plan'&&s.bindings.archie&&BoardNative.isPlanningSession(s.bindings.archie)){
   const revision=Schema.decodeUnknownSync(MaestroEvent.PlanRevision.RecordedV4.data)(plan.data),projection=BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(db,p.id))
   if(revision.id!==s.planRef||revision.sessionID!==r.authoritySessionID||plan.aggregate_id!==r.authoritySessionID||revision.upstreamAttribution.dispatch.boardProjectID!==p.id||revision.upstreamAttribution.dispatch.issueID!==i.id||!BoardNative.ownerWPPolicyPinMatches(projection,i.id,revision.wpAcceptancePin))return yield* held('BOARD_REVIEW_WP_POLICY_PIN_STALE')
  }
  const v = Schema.decodeUnknownSync(MaestroEvent.Validation.RecordedV3.data)(validation.data)
  if (
    v.sessionID !== r.authoritySessionID ||
    v.projectID !== r.projectID ||
    v.planRevisionID !== s.planRef ||
    v.outcome !== "VALID"
  )
    return yield* held()
  return s
})
export const reserve = Effect.fn("BoardReviewSession.reserve")(function* (
  db: Db,
  events: EventV2.Interface,
  r: Reservation,
) {
  return yield* events.transact(
    Effect.gen(function* () {
      const found = yield* existing(db, r.sessionID)
      if (found && !equal(found.data, r)) return yield* held()
if(r.task&&r.sessionID===r.leadSessionID){
 const prior=yield* taskLeadReservation(db,{boardProjectID:r.boardProjectID,issueID:r.issueID,taskID:r.task.taskID,mandateID:r.task.mandateID,candidateEventID:r.task.candidateEventID})
 if(prior&&!equal(prior.data,r))return yield* held('BOARD_TASK_REVIEW_LEAD_ALREADY_RESERVED')
}

      yield* live(db, r, r.sessionID !== r.leadSessionID, false)
      if (found) return found.id
      const inputs = yield* db
          .select({ id: SessionInputTable.id })
          .from(SessionInputTable)
          .where(eq(SessionInputTable.session_id, SessionSchema.ID.make(r.sessionID)))
          .limit(1)
          .all()
          .pipe(Effect.orDie),
        messages = yield* db
          .select({ id: SessionMessageTable.id })
          .from(SessionMessageTable)
          .where(eq(SessionMessageTable.session_id, SessionSchema.ID.make(r.sessionID)))
          .limit(1)
          .all()
          .pipe(Effect.orDie)
      if (inputs.length || messages.length) return yield* held("BOARD_REVIEW_SESSION_ALREADY_USED")
      const id = reservationID(r.sessionID)
      yield* events.publish(MaestroEvent.Review.BoardSessionReserved, r, { id })
      return id
    }),
  )
})
const bornFromBoard = Effect.fn("BoardReviewSession.bornFromBoard")(function* (db: Db, id: string) {
  const binds = yield* db
    .select()
    .from(EventV2.EventTable)
    .where(
      and(
        eq(EventV2.EventTable.type, type(Board.Event.NativeEvent)),
        sql`json_extract(${EventV2.EventTable.data},'$.action.kind')='bind'`,
        sql`json_extract(${EventV2.EventTable.data},'$.action.seat')='lucy'`,
        sql`json_extract(${EventV2.EventTable.data},'$.action.sessionID')=${id}`,
      ),
    )
    .all()
    .pipe(Effect.orDie)
  for (const b of binds) {
    const e = Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(b.data),
      at = yield* BoardNative.readStateAt(db, e.projectID, e.issueID, b.seq)
    if (at.state?.planRef?.startsWith("evt_")) {
      const p = yield* row(db, at.state.planRef)
      if (p?.type === EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type, 4)) return true
    }
  }
  return false
})
const reservation = Effect.fn("BoardReviewSession.reservation")(function* (db: Db, id: string) {
  const r = yield* existing(db, id)
  if (r) return r
  if(BoardNative.isTaskReviewSession(id))return yield* held("BOARD_REVIEW_RESERVATION_REQUIRED")
  const child = yield* session(db, id)
  if (child?.agent === "lucy" && (yield* bornFromBoard(db, id))) return yield* held("BOARD_REVIEW_RESERVATION_REQUIRED")
  if (child?.parent_id) {
    if(BoardNative.isTaskReviewSession(child.parent_id))return yield* held("BOARD_REVIEW_RESERVATION_REQUIRED")
    const parent = yield* session(db, child.parent_id)
    if (
      parent?.agent === "lucy" &&
      ((yield* existing(db, child.parent_id)) || (yield* bornFromBoard(db, child.parent_id)))
    )
      return yield* held("BOARD_REVIEW_RESERVATION_REQUIRED")
  }
  return undefined
})
export const checkTaskCreation=Effect.fnUntraced(function*(db:Db,id:string,input:{parentID?:string;agent?:string;model?:unknown}){
 const r=yield* existing(db,id)
 if(!BoardNative.isTaskReviewSession(id)||!r?.data.task||r.data.parentSessionID!==input.parentID||input.agent!=='lucy'||!equal(r.data.model,input.model))return yield* held('BOARD_TASK_REVIEW_CREATION_UNAUTHORIZED')
 yield* live(db,r.data,id!==r.data.leadSessionID,false)
})
const turn = Effect.fn("BoardReviewSession.turn")(function* (db: Db, sessionID: string, id: string) {
  const r = yield* row(db, turnID(sessionID, id))
  if (!r || r.type !== type(MaestroEvent.Review.BoardTurnAuthorized) || r.aggregate_id !== sessionID)
    return yield* held("BOARD_REVIEW_TURN_UNAUTHORIZED")
  const data = Schema.decodeUnknownSync(MaestroEvent.Review.BoardTurnAuthorized.data)(r.data)
  if (data.sessionID !== sessionID || data.promptID !== id || promptID(sessionID, data.turnKey) !== id)
    return yield* held()
  return data
})
const samePrompt = (a: Prompt, b: Prompt) =>
  JSON.stringify(Schema.encodeSync(Prompt)(a)) === JSON.stringify(Schema.encodeSync(Prompt)(b))
export const authorize = Effect.fn("BoardReviewSession.authorize")(function* (
  db: Db,
  events: EventV2.Interface,
  input: { sessionID: string; promptID: string; turnKey: string; prompt: Prompt; finish: boolean },
) {
  return yield* events.transact(
    Effect.gen(function* () {
      const r = yield* reservation(db, input.sessionID)
      if (!r || promptID(input.sessionID, input.turnKey) !== input.promptID) return yield* held()
      yield* live(db, r.data)
      if (input.finish && r.data.sessionID !== r.data.leadSessionID) return yield* held()
      const wanted: Turn = { ...input, reservationID: r.id }
      const id = turnID(input.sessionID, input.promptID),
        old = yield* row(db, id)
      if (old) {
        const saved = yield* turn(db, input.sessionID, input.promptID)
        if (!equal(saved, wanted)) return yield* held()
        return saved
      }
      const pending = yield* db
        .select({ id: SessionInputTable.id })
        .from(SessionInputTable)
        .where(
          and(
            eq(SessionInputTable.session_id, SessionSchema.ID.make(input.sessionID)),
            sql`${SessionInputTable.promoted_seq} IS NULL`,
          ),
        )
        .limit(1)
        .get()
        .pipe(Effect.orDie)
      if (pending) return yield* held("BOARD_REVIEW_PRIOR_INPUT_PENDING")
      yield* events.publish(MaestroEvent.Review.BoardTurnAuthorized, wanted, { id })
      return wanted
    }),
  )
})
export const checkPrompt = Effect.fn("BoardReviewSession.checkPrompt")(
  function* (db: Db, input: { sessionID: string; messageID: string; prompt: Prompt; delivery: string }) {
    const r = yield* reservation(db, input.sessionID)
    if (!r) return
    yield* live(db, r.data)
    const t = yield* turn(db, input.sessionID, input.messageID)
    if (t.reservationID !== r.id || input.delivery !== "queue" || !samePrompt(input.prompt, t.prompt))
      return yield* held("BOARD_REVIEW_TURN_UNAUTHORIZED")
  },
  Effect.catchDefect(() => Effect.fail(held())),
)
type TaskStageOptions=SessionInput.PromptCommitOptions
const taskStages=new WeakMap<TaskStageOptions,{db:Db;id:string;promptID:string;reservationID:string}>()
export const isTaskStageOptions=(options:TaskStageOptions|undefined)=>!!options&&taskStages.has(options)
/** Opaque, exact, host-held stage capability; alternate callbacks cannot authorize the Task reviewer. */
export const authorizeTaskStage=Effect.fn('BoardReviewSession.authorizeTaskStage')(function*(db:Db,id:string,inputPromptID:string,physical:Effect.Effect<void,RelayWorkflowBinding.Held>){
 const r=yield* reservation(db,id);if(!r?.data.task)return yield* held('BOARD_TASK_REVIEW_SCOPE')
 const t=yield* turn(db,id,inputPromptID);if(t.reservationID!==r.id)return yield* held('BOARD_TASK_REVIEW_TURN')
 const check=Effect.gen(function*(){yield* physical;yield* live(db,r.data);const now=yield* turn(db,id,inputPromptID);if(!equal(now,t))return yield* held('BOARD_TASK_REVIEW_TURN')})
 yield* check
 const guard=check.pipe(Effect.orDie)
 const options:TaskStageOptions=Object.freeze({beforeCommit:guard,beforeReconcile:guard})
 taskStages.set(options,{db,id,promptID:inputPromptID,reservationID:r.id})
 return options
})
export const checkTaskStage=Effect.fn('BoardReviewSession.checkTaskStage')(function*(db:Db,input:{sessionID:string;messageID:string;prompt:Prompt;delivery:string},options:TaskStageOptions|undefined){
 const cap=options?taskStages.get(options):undefined
 if(!cap||cap.db!==db||cap.id!==input.sessionID||cap.promptID!==input.messageID)return yield* held('BOARD_TASK_REVIEW_HOST_REQUIRED')
 const reserved=yield* reservation(db,input.sessionID);if(!reserved?.data.task||reserved.id!==cap.reservationID)return yield* held('BOARD_TASK_REVIEW_SCOPE')
 yield* checkPrompt(db,input)
})
type ReviewPermit={readonly promptID:string;readonly physical?:Effect.Effect<void,RelayWorkflowBinding.Held>}
const running = new WeakMap<Db, Map<string, ReviewPermit>>()
export function withTurn<A, E, R>(db: Db, sessionID: string, id: string, work: Effect.Effect<A, E, R>,physical?:Effect.Effect<void,RelayWorkflowBinding.Held>) {
 return Effect.acquireUseRelease(
  Effect.gen(function* () {
   const r = yield* reservation(db, sessionID)
   if (!r) return yield* held()
   yield* live(db, r.data)
   const t = yield* turn(db, sessionID, id)
   if (t.reservationID !== r.id) return yield* held()
   if(r.data.task){
    if(!physical)return yield* held('BOARD_TASK_REVIEW_HOST_REQUIRED')
    const q=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id,SessionMessage.ID.make(id))).get().pipe(Effect.orDie)
    if(!q||q.session_id!==sessionID||q.promoted_seq!==null||q.wake_requested||q.prompt_context!==null||q.delivery!=='queue'||!samePrompt(Schema.decodeUnknownSync(Prompt)(q.prompt),t.prompt))return yield* held('BOARD_TASK_REVIEW_STAGED_INPUT_REQUIRED')
    yield* physical;yield* live(db,r.data)
   }
   if(!r.data.task&&r.data.stage==='plan'&&physical){yield* physical;yield* live(db,r.data)}
   let map = running.get(db)
   if (!map) {map = new Map();running.set(db, map)}
   if (map.has(sessionID)) return yield* held("BOARD_REVIEW_BUSY")
   const permit:ReviewPermit=Object.freeze({promptID:id,physical})
   map.set(sessionID,permit)
   return {map,permit}
  }),()=>work,({map,permit})=>Effect.sync(()=>{if(map.get(sessionID)===permit)map.delete(sessionID)})
 )
}
export const checkInbox = Effect.fn("BoardReviewSession.checkInbox")(
  function* (db: Db, id: string) {
    const r = yield* reservation(db, id)
    if (!r) return undefined
    yield* live(db, r.data)
    const active = running.get(db)?.get(id)
    if (!active) return yield* held("BOARD_REVIEW_HOST_TURN_REQUIRED")
    const rows = yield* db
      .select()
      .from(SessionInputTable)
      .where(eq(SessionInputTable.session_id, SessionSchema.ID.make(id)))
      .all()
      .pipe(Effect.orDie)
    let current: Turn | undefined
    for (const x of rows) {
      const t = yield* turn(db, id, x.id)
      if (
        t.reservationID !== r.id ||
        x.delivery !== "queue" ||
        !samePrompt(Schema.decodeUnknownSync(Prompt)(x.prompt), t.prompt) ||
        (x.id !== active.promptID && x.promoted_seq === null) ||
        (r.data.task&&(x.wake_requested||x.prompt_context!==null))
      )
        return yield* held("BOARD_REVIEW_INBOX_NOT_AUTHORIZED")
      if (x.id === active.promptID) current = t
    }
    if (!current) return yield* held("BOARD_REVIEW_INPUT_MISSING")
    if(r.data.task){
     if(!active.physical)return yield* held('BOARD_TASK_REVIEW_HOST_REQUIRED')
     const admittedType=EventV2.versionedType(SessionEvent.PromptAdmitted.type,SessionEvent.PromptAdmitted.durable!.version),promotedType=EventV2.versionedType(SessionEvent.Prompted.type,SessionEvent.Prompted.durable!.version)
     const durable=yield* db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,id),inArray(EventV2.EventTable.type,[admittedType,promotedType]))).all().pipe(Effect.orDie)
     if(durable.length!==rows.length+rows.filter(x=>x.promoted_seq!==null).length)return yield* held('BOARD_TASK_REVIEW_DURABLE_INPUT_CHANGED')
     for(const q of rows){
      const prior=durable.find(e=>e.type===admittedType&&e.seq===q.admitted_seq),promotion=q.promoted_seq===null?undefined:durable.find(e=>e.type===promotedType&&e.seq===q.promoted_seq)
      if(!prior||(q.promoted_seq!==null&&!promotion))return yield* held('BOARD_TASK_REVIEW_DURABLE_INPUT_CHANGED')
      const decoded=[Schema.decodeUnknownSync(SessionEvent.PromptAdmitted.data)(prior.data),...(promotion?[Schema.decodeUnknownSync(SessionEvent.Prompted.data)(promotion.data)]:[])]
      if(decoded.some(e=>e.sessionID!==id||e.messageID!==q.id||e.delivery!=='queue'||e.promptContext!==undefined||!samePrompt(e.prompt,Schema.decodeUnknownSync(Prompt)(q.prompt))))return yield* held('BOARD_TASK_REVIEW_DURABLE_INPUT_CHANGED')
     }
     const users=yield* db.select().from(SessionMessageTable).where(and(eq(SessionMessageTable.session_id,SessionSchema.ID.make(id)),eq(SessionMessageTable.type,'user'))).orderBy(SessionMessageTable.seq).all().pipe(Effect.orDie)
     const promoted=rows.filter(x=>x.promoted_seq!==null)
     if(users.length!==promoted.length)return yield* held('BOARD_TASK_REVIEW_USER_CONTEXT_CHANGED')
     for(const user of users){
      const q=promoted.find(x=>x.id===user.id&&x.promoted_seq===user.seq)
      const actual=Schema.decodeUnknownSync(SessionMessage.User)({...user.data,id:user.id,type:'user'})
      if(!q||actual.promptContext!==undefined||!samePrompt(Prompt.fromUserMessage(actual),Schema.decodeUnknownSync(Prompt)(q.prompt)))return yield* held('BOARD_TASK_REVIEW_USER_CONTEXT_CHANGED')
     }
    }
    return { reservation: r.data, turn: current }
  },
  Effect.catchDefect(() => Effect.fail(held())),
)
export const finishTurn = Effect.fn("BoardReviewSession.finishTurn")(function* (
  db: Db,
  id: string,
  expectedPromptID: string,
) {
  const current = yield* checkInbox(db, id)
  if (
    !current ||
    !current.turn.finish ||
    current.turn.promptID !== expectedPromptID ||
    current.reservation.sessionID !== current.reservation.leadSessionID
  )
    return yield* held("BOARD_REVIEW_FINISH_UNAUTHORIZED")
  const promoted = yield* db
    .select()
    .from(SessionInputTable)
    .where(eq(SessionInputTable.id, SessionMessage.ID.make(expectedPromptID)))
    .get()
    .pipe(Effect.orDie)
  if (!promoted || promoted.session_id !== id || promoted.promoted_seq === null)
    return yield* held("BOARD_REVIEW_FINISH_NOT_PROMOTED")
  return current
})
export const recordedTurn = Effect.fn("BoardReviewSession.recordedTurn")(function* (
  db: Db,
  id: string,
  prompt: string,
) {
  const r = yield* existing(db, id)
  if (!r) return yield* held()
  const t = yield* turn(db, id, prompt)
  const input = yield* db
    .select()
    .from(SessionInputTable)
    .where(eq(SessionInputTable.id, SessionMessage.ID.make(prompt)))
    .get()
    .pipe(Effect.orDie)
  if (
    t.reservationID !== r.id ||
    !t.finish ||
    !input ||
    input.session_id !== id ||
    input.promoted_seq === null ||
    input.delivery !== "queue" ||
    !samePrompt(Schema.decodeUnknownSync(Prompt)(input.prompt), t.prompt)
  )
    return yield* held("BOARD_REVIEW_FINISH_NOT_PROMOTED")
  return { reservation: r.data, turn: t, promotedSeq: input.promoted_seq }
})

export const checkRecordedPlanCurrent=Effect.fnUntraced(function*(db:Db,id:string,prompt:string){
  const proof=yield* recordedTurn(db,id,prompt)
  if(proof.reservation.task||proof.reservation.stage!=='plan'||proof.reservation.sessionID!==proof.reservation.leadSessionID)return yield* held('BOARD_PLAN_REVIEW_SOURCE_REQUIRED')
  yield* live(db,proof.reservation)
  return proof
})

/** Re-check after promotion; the actual native context must end at the one active authorized review turn. */
export const checkPromoted = Effect.fn("BoardReviewSession.checkPromoted")(function* (db: Db, id: string) {
  const current = yield* checkInbox(db, id)
  if (!current) return
  const latest = yield* db
    .select({ id: SessionMessageTable.id })
    .from(SessionMessageTable)
    .where(and(eq(SessionMessageTable.session_id, SessionSchema.ID.make(id)), eq(SessionMessageTable.type, "user")))
    .orderBy(desc(SessionMessageTable.seq))
    .limit(1)
    .get()
    .pipe(Effect.orDie)
  const input = yield* db
    .select()
    .from(SessionInputTable)
    .where(eq(SessionInputTable.id, SessionMessage.ID.make(current.turn.promptID)))
    .get()
    .pipe(Effect.orDie)
  if (latest?.id !== current.turn.promptID || input?.promoted_seq == null)
    return yield* held("BOARD_REVIEW_PROMOTED_TURN_MISMATCH")
})

export const checkTaskTransport=Effect.fnUntraced(function*(db:Db,id:string){
 const permit=running.get(db)?.get(id),r=yield* reservation(db,id)
 if(!permit?.physical||!r?.data.task)return yield* held('BOARD_TASK_REVIEW_HOST_REQUIRED')
 yield* permit.physical
 yield* checkPromoted(db,id)
 yield* live(db,r.data)
})
export const explicitStartActive=(db:Db,id:string)=>!!running.get(db)?.get(id)?.physical
export const checkPlanTransport=Effect.fnUntraced(function*(db:Db,id:string){const r=yield* reservation(db,id);if(!r||r.data.task||r.data.stage!=='plan')return yield* held('BOARD_PLAN_REVIEW_HOST_REQUIRED');const physical=running.get(db)?.get(id)?.physical;if(physical)yield* physical;yield* checkPromoted(db,id);yield* live(db,r.data)})
