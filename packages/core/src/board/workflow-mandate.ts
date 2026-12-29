export * as BoardWorkflowMandate from "./workflow-mandate"
import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { and, asc, desc, eq, gt, sql } from "drizzle-orm"
import { Effect, Schema } from "effect"
import { Board } from "@orchestra/schema/board"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import type { Database } from "../database/database"
import { EventV2 } from "../event"
import { RelayWorkflowBinding } from "../relay-workflow-binding"
import { SessionMessage } from "../session/message"
import { Prompt } from "../session/prompt"
import { SessionSchema } from "../session/schema"
import { SessionInputTable, SessionMessageTable } from "../session/sql"
import { BoardNative } from "./native"
import { BoardIssueTable, BoardProjectTable, BoardQuestionTable, BoardDecisionTable } from "./sql"
type Db = Database.Interface["db"]
export type Bound = Schema.Schema.Type<typeof MaestroEvent.Task.WorkflowBoundV2.data>
const samePrompt = (a: Prompt, b: Prompt) =>
  JSON.stringify(Schema.encodeSync(Prompt)(a)) === JSON.stringify(Schema.encodeSync(Prompt)(b))
const held = (reason: string) => new RelayWorkflowBinding.Held({ reason })
const row = (db: Db, id: string) =>
  db
    .select()
    .from(EventV2.EventTable)
    .where(eq(EventV2.EventTable.id, EventV2.ID.make(id)))
    .get()
    .pipe(Effect.orDie)
export const promptID = (eventID: string, sessionID: string) =>
  SessionMessage.ID.make(
    `msg_${createHash("sha256")
      .update(JSON.stringify(["board-native-v1", eventID, sessionID]))
      .digest("hex")}`,
  )
/** Observe the exact current mandate and original bound dispatch. No new authority, no provider calls. */
export const current = Effect.fn("BoardWorkflowMandate.current")(
  function* (db: Db, bound: Bound, allowReview = false, allowIntegration = false) {
    const o = bound.origin,
      b = bound.binding
    const project = yield* db
      .select()
      .from(BoardProjectTable)
      .where(eq(BoardProjectTable.id, Board.ProjectID.make(o.boardProjectID)))
      .get()
      .pipe(Effect.orDie)
    const issue = yield* db
      .select()
      .from(BoardIssueTable)
      .where(
        and(
          eq(BoardIssueTable.id, Board.IssueID.make(o.issueID)),
          eq(BoardIssueTable.project_id, Board.ProjectID.make(o.boardProjectID)),
        ),
      )
      .get()
      .pipe(Effect.orDie)
    if (
      !project ||
      !issue ||
      project.status !== "active" ||
      project.github_repo !== null ||
      issue.paused ||
      issue.hold_before_merge ||
      ["intake", "queue", "shipped", "cut"].includes(issue.stage)
    )
      return yield* held("WORKFLOW_BOARD_CARD_HELD")
    const last = yield* db
      .select({ seq: EventV2.EventTable.seq })
      .from(EventV2.EventTable)
      .where(eq(EventV2.EventTable.aggregate_id, `board-native:${project.id}`))
      .orderBy(desc(EventV2.EventTable.seq))
      .limit(1)
      .get()
      .pipe(Effect.orDie)
    if (!last) return yield* held("WORKFLOW_BOARD_MANDATE_MISSING")
    const { state } = yield* BoardNative.readStateAt(db, project.id, issue.id, last.seq)
    const m = state?.mandate
    if (
      !state ||
      !m ||
      !state.mandateRequired ||
      m.revoked ||
      state.planRef !== b.planRevisionID ||
      state.authoritySessionID !== b.authoritySessionID ||
      state.decisionID ||
      m.id !== o.mandateID ||
      m.authorizationID !== o.authorizationID ||
      m.validationRef !== o.validationRecordID ||
      m.sessionID !== bound.executionSessionID ||
      b.executionSessionID !== bound.executionSessionID ||
      state.bindings.backend !== bound.executionSessionID ||
      !isDeepStrictEqual(state.bindingModels.backend, m.model) ||
      !(state.column === "backend" || (allowReview && state.column === "lucy-code") || (allowIntegration && state.column === "integration" && state.reviewedRef && state.backendRef && state.candidateRef))
    )
      return yield* held("WORKFLOW_BOARD_MANDATE_STALE")
    const q = yield* db
      .select()
      .from(BoardQuestionTable)
      .where(
        and(
          eq(BoardQuestionTable.issue_id, issue.id),
          eq(BoardQuestionTable.project_id, project.id),
          eq(BoardQuestionTable.status, "open"),
          eq(BoardQuestionTable.blocking, true),
        ),
      )
      .get()
      .pipe(Effect.orDie)
    if (q) return yield* held("WORKFLOW_BOARD_OWNER_QUESTION")
    if (state.resolvedDecisionID) {
      const d = yield* db
        .select()
        .from(BoardDecisionTable)
        .where(eq(BoardDecisionTable.id, state.resolvedDecisionID))
        .get()
        .pipe(Effect.orDie)
      if (!d || d.overturned_by_id !== null) return yield* held("WORKFLOW_BOARD_DECISION_SUPERSEDED")
    }
    const dispatched = yield* row(db, o.bindEventID)
    if (
      !dispatched ||
      dispatched.type !== EventV2.versionedType(Board.Event.NativeEvent.type, 1) ||
      dispatched.aggregate_id !== `board-native:${project.id}`
    )
      return yield* held("WORKFLOW_BOARD_BINDING_MISMATCH")
    const event = Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(dispatched.data)
    const historical = yield* BoardNative.readStateAt(db, project.id, issue.id, dispatched.seq)
    if (
      event.issueID !== issue.id ||
      event.projectID !== project.id ||
      event.action.kind !== "bind" ||
      event.action.seat !== "backend" ||
      event.action.sessionID !== bound.executionSessionID ||
      !isDeepStrictEqual(event.action.model, m.model) ||
      historical.state?.mandate?.id !== m.id ||
      historical.state.mandate.authorizationID !== m.authorizationID ||
      historical.state.planRef !== b.planRevisionID ||
      o.promptID !== promptID(o.bindEventID, bound.executionSessionID)
    )
      return yield* held("WORKFLOW_BOARD_BINDING_MISMATCH")
    const reserved = yield* row(db, o.reservationID)
    if (!reserved || reserved.type !== EventV2.versionedType(MaestroEvent.Dispatch.ReservedV3.type, 3))
      return yield* held("WORKFLOW_BOARD_RESERVATION_MISSING")
    const reservation = Schema.decodeUnknownSync(MaestroEvent.Dispatch.ReservedV3.data)(reserved.data)
    const authRow = yield* row(db, o.authorizationID)
    if (!authRow || authRow.type !== EventV2.versionedType(MaestroEvent.Authorization.Granted.type, 1))
      return yield* held("WORKFLOW_BOARD_GRANT_MISSING")
    const auth = Schema.decodeUnknownSync(MaestroEvent.Authorization.Granted.data)(authRow.data)
    const intentHash = createHash("sha256")
      .update(`backend\0${m.prompt}\0${m.model.providerID}/${m.model.id}`)
      .digest("hex")
    if (
      reservation.sessionID !== b.authoritySessionID ||
      reservation.projectID !== b.definition.publication.projectID ||
      reservation.childSessionID !== bound.executionSessionID ||
      reservation.authorizationID !== o.authorizationID ||
      reservation.routedMemberID !== "backend" ||
      reservation.taskIntentHash !== intentHash ||
      reservation.boardOrigin.boardProjectID !== o.boardProjectID ||
      reservation.boardOrigin.issueID !== o.issueID ||
      reservation.boardOrigin.mandateID !== o.mandateID ||
      reservation.boardOrigin.planRevisionID !== b.planRevisionID ||
      auth.sessionID !== b.authoritySessionID ||
      auth.projectID !== b.definition.publication.projectID ||
      auth.validationRecordID !== o.validationRecordID ||
      auth.routedMemberID !== "backend" ||
      auth.taskIntentHash !== intentHash
    )
      return yield* held("WORKFLOW_BOARD_GRANT_MISMATCH")
    const planRow = yield* row(db, b.planRevisionID)
    if (!planRow || planRow.type !== EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type, 4))
      return yield* held("WORKFLOW_BOARD_PLAN_MISMATCH")
    const plan = Schema.decodeUnknownSync(MaestroEvent.PlanRevision.RecordedV4.data)(planRow.data)
    if (
      plan.sessionID !== b.authoritySessionID ||
      plan.upstreamAttribution.dispatch.boardProjectID !== o.boardProjectID ||
      plan.upstreamAttribution.dispatch.issueID !== o.issueID ||
      !isDeepStrictEqual(plan.workflowBinding, b.definition)
    )
      return yield* held("WORKFLOW_BOARD_PLAN_MISMATCH")
    return { state, mandate: m, reservation, authorization: auth, plan, prompt: Prompt.make({ text: m.prompt }) }
  },
  Effect.catchDefect(() => Effect.fail(held("WORKFLOW_BOARD_MANDATE_ACQUISITION"))),
)
/** Fast lifecycle fence for exact deterministic Task reservation, no provider access. */
export const isTaskReserved=Effect.fnUntraced(function*(db:Db,sessionID:string){
  if(!sessionID.startsWith("ses_maestro_dispatch_"))return false
  const row=yield* db.select({id:EventV2.EventTable.id}).from(EventV2.EventTable).where(and(eq(EventV2.EventTable.type,EventV2.versionedType(MaestroEvent.Dispatch.ReservedV4.type,4)),sql`json_extract(${EventV2.EventTable.data}, '$.childSessionID') = ${sessionID}`)).limit(1).get().pipe(Effect.orDie)
  return !!row
})
/** Reserved Board child is fenced even before WorkflowBoundV2 exists. */
export const boundForSession = Effect.fn("BoardWorkflowMandate.boundForSession")(
  function* (db: Db, sessionID: string) {
    const taskReserved=yield* db.select({id:EventV2.EventTable.id}).from(EventV2.EventTable).where(and(eq(EventV2.EventTable.type,EventV2.versionedType(MaestroEvent.Dispatch.ReservedV4.type,4)),sql`json_extract(${EventV2.EventTable.data}, '$.childSessionID') = ${sessionID}`)).limit(1).get().pipe(Effect.orDie)
    if(taskReserved)return yield* held("WORKFLOW_BOARD_TASK_NATIVE_ADMISSION_REQUIRED")
    const reserved = yield* db
      .select({ id: EventV2.EventTable.id })
      .from(EventV2.EventTable)
      .where(
        and(
          eq(EventV2.EventTable.type, EventV2.versionedType(MaestroEvent.Dispatch.ReservedV3.type, 3)),
          sql`json_extract(${EventV2.EventTable.data}, '$.childSessionID') = ${sessionID}`,
        ),
      )
      .limit(2)
      .all()
      .pipe(Effect.orDie)
    const bindings = yield* db
      .select()
      .from(EventV2.EventTable)
      .where(
        and(
          eq(EventV2.EventTable.aggregate_id, sessionID),
          eq(EventV2.EventTable.type, EventV2.versionedType(MaestroEvent.Task.WorkflowBoundV2.type, 2)),
        ),
      )
      .limit(2)
      .all()
      .pipe(Effect.orDie)
    if (!reserved.length && !bindings.length) return undefined
    if (reserved.length !== 1 || bindings.length !== 1) return yield* held("WORKFLOW_BOARD_NATIVE_ADMISSION_REQUIRED")
    const bound = Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowBoundV2.data)(bindings[0].data)
    if (bound.executionSessionID !== sessionID || bound.origin.reservationID !== reserved[0].id)
      return yield* held("WORKFLOW_BOARD_BINDING_MISMATCH")
    return bound
  },
  Effect.catchDefect(() => Effect.fail(held("WORKFLOW_BOARD_BINDING_MISMATCH"))),
)

type Witness = Effect.Success<ReturnType<typeof current>>
export type Dispatch = {
  eventID: string
  promptID: SessionMessage.ID
  prompt: Prompt
  expected?: (typeof MaestroEvent.Task.WorkflowReviewFindings.data.Type)["expected"]
  rework?: {holdID:string;reviewID:string;settlement:{assistantMessageID:SessionMessage.ID;expected:(typeof MaestroEvent.Task.WorkflowReviewHeldV2.data.Type)["expected"]};candidate:(typeof MaestroEvent.Task.WorkflowReviewHeldV2.data.Type)["candidate"]}
}
export const dispatches = Effect.fn("BoardWorkflowMandate.dispatches")(
  function* (db: Db, bound: Bound, witness: Witness) {
    const bind = yield* row(db, bound.origin.bindEventID)
    if (!bind) return yield* held("WORKFLOW_BOARD_BINDING_MISMATCH")
    const o = bound.origin,
      b = bound.binding,
      projectID = Board.ProjectID.make(o.boardProjectID),
      issueID = Board.IssueID.make(o.issueID),
      aggregate = `board-native:${projectID}`
    const rows = yield* db
      .select()
      .from(EventV2.EventTable)
      .where(
        and(
          eq(EventV2.EventTable.aggregate_id, aggregate),
          eq(EventV2.EventTable.type, EventV2.versionedType(Board.Event.NativeEvent.type, 1)),
          gt(EventV2.EventTable.seq, bind.seq),
          sql`json_extract(${EventV2.EventTable.data},'$.issueID')=${issueID}`,
          sql`json_extract(${EventV2.EventTable.data},'$.from')='lucy-code'`,
          sql`json_extract(${EventV2.EventTable.data},'$.to')='backend'`,
          sql`json_extract(${EventV2.EventTable.data},'$.action.outcome')='review-fix'`,
        ),
      )
      .orderBy(asc(EventV2.EventTable.seq))
      .all()
      .pipe(Effect.orDie)
    const result: Dispatch[] = [{ eventID: o.bindEventID, promptID: o.promptID, prompt: witness.prompt }]
    for (const r of rows) {
      const e = Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(r.data),
        before = (yield* BoardNative.readStateAt(db, projectID, issueID, r.seq - 1)).state,
        after = (yield* BoardNative.readStateAt(db, projectID, issueID, r.seq)).state
      if (before?.mandate?.id !== o.mandateID) continue
      if (
        !before ||
        !after ||
        before.column !== "lucy-code" ||
        after.column !== "backend" ||
        after.mandate?.id !== o.mandateID ||
        before.mandate.authorizationID !== o.authorizationID ||
        after.mandate.authorizationID !== o.authorizationID ||
        before.mandate.sessionID !== bound.executionSessionID ||
        after.bindings.backend !== bound.executionSessionID ||
        before.mandate.revoked ||
        after.mandate.revoked ||
        e.action.kind !== "result" ||
        e.action.outcome !== "review-fix" ||
        e.actor.kind !== "seat" ||
        e.actor.seat !== "lucy" ||
        e.actor.sessionID !== before.bindings.lucy ||
        e.action.sessionID !== before.bindings.lucy ||
        !isDeepStrictEqual(e.actor.model, before.bindingModels.lucy) ||
        !e.action.candidateRef ||
        e.action.candidateRef !== before.candidateRef ||
        before.reviewCandidate !== before.candidateRef ||
        !before.backendRef
      )
        return yield* held("WORKFLOW_BOARD_REWORK_MISMATCH")
      const holdRow = yield* row(db, before.backendRef),
        reviewRow = yield* row(db, e.action.receiptRef)
      if (
        !holdRow ||
        holdRow.type !== EventV2.versionedType(MaestroEvent.Task.WorkflowReviewHeldV2.type, 2) ||
        !reviewRow ||
        reviewRow.type !== EventV2.versionedType(MaestroEvent.Review.ReceivedV2.type, 2)
      )
        return yield* held("WORKFLOW_BOARD_REWORK_RECEIPT_MISSING")
      const h = Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowReviewHeldV2.data)(holdRow.data),
        review = Schema.decodeUnknownSync(MaestroEvent.Review.ReceivedV2.data)(reviewRow.data),
        c = h.candidate
      if (
        h.executionSessionID !== bound.executionSessionID ||
        h.token !== bound.token ||
        c.planRevisionID !== b.planRevisionID ||
        c.validationRecordID !== o.validationRecordID ||
        c.authoritySessionID !== b.authoritySessionID ||
        c.projectID !== b.definition.publication.projectID ||
        `${c.validationRecordID}:${c.tree}:${c.sha256}` !== e.action.candidateRef ||
        review.sessionID !== b.authoritySessionID ||
        review.projectID !== c.projectID ||
        review.validationRecordID !== c.validationRecordID ||
        review.stage !== "code" ||
        review.verdict !== "FIX_FIRST" ||
        review.artifact.headSHA !== c.tree ||
        review.artifact.baseSHA !== c.base ||
        review.artifact.sha256 !== c.sha256
      )
        return yield* held("WORKFLOW_BOARD_REWORK_RECEIPT_MISMATCH")
      const origins = yield* db
        .select()
        .from(EventV2.EventTable)
        .where(
          and(
            eq(EventV2.EventTable.aggregate_id, b.authoritySessionID),
            eq(EventV2.EventTable.type, EventV2.versionedType(MaestroEvent.Review.BoardOriginRecorded.type, 1)),
            sql`json_extract(${EventV2.EventTable.data},'$.reviewReceiptID')=${e.action.receiptRef}`,
          ),
        )
        .limit(2)
        .all()
        .pipe(Effect.orDie)
      if (origins.length !== 1) return yield* held("WORKFLOW_BOARD_REWORK_ORIGIN_MISSING")
      const origin = Schema.decodeUnknownSync(MaestroEvent.Review.BoardOriginRecorded.data)(origins[0].data)
      if (
        origin.boardProjectID !== o.boardProjectID ||
        origin.issueID !== o.issueID ||
        origin.stage !== "code" ||
        origin.candidateRef !== e.action.candidateRef ||
        origin.validationRecordID !== o.validationRecordID ||
        origin.reviewerSessionID !== e.actor.sessionID ||
        origin.assistantMessageID !== e.actor.messageID ||
        origin.toolCallID !== e.actor.callID ||
        !isDeepStrictEqual(origin.model, e.actor.model)
      )
        return yield* held("WORKFLOW_BOARD_REWORK_ORIGIN_MISMATCH")
      const dispatch = yield* row(db, origin.dispatchEventID)
      if (
        !dispatch ||
        dispatch.aggregate_id !== aggregate ||
        dispatch.type !== EventV2.versionedType(Board.Event.NativeEvent.type, 1)
      )
        return yield* held("WORKFLOW_BOARD_REWORK_ORIGIN_MISMATCH")
      const d = Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(dispatch.data)
      if (
        d.issueID !== issueID ||
        d.action.kind !== "result" ||
        d.action.outcome !== "backend-ready" ||
        d.action.receiptRef !== before.backendRef ||
        d.action.candidateRef !== e.action.candidateRef ||
        dispatch.seq >= r.seq
      )
        return yield* held("WORKFLOW_BOARD_REWORK_ORIGIN_MISMATCH")
      const grades = yield* db
        .select()
        .from(EventV2.EventTable)
        .where(
          and(
            eq(EventV2.EventTable.aggregate_id, bound.executionSessionID),
            eq(EventV2.EventTable.type, EventV2.versionedType(MaestroEvent.Task.WorkflowReviewFindings.type, 1)),
            sql`json_extract(${EventV2.EventTable.data},'$.reviewID')=${e.action.receiptRef}`,
          ),
        )
        .limit(2)
        .all()
        .pipe(Effect.orDie)
      if (grades.length !== 1) return yield* held("WORKFLOW_BOARD_REWORK_GRADE_MISSING")
      const g = Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowReviewFindings.data)(grades[0].data)
      if (
        g.executionSessionID !== bound.executionSessionID ||
        g.token !== bound.token ||
        g.assistantMessageID !== h.assistantMessageID ||
        g.expected.position !== h.expected.position ||
        g.expected.attempt !== h.expected.attempt + 1 ||
        g.expected.ledgerSeq <= h.expected.ledgerSeq
      )
        return yield* held("WORKFLOW_BOARD_REWORK_GRADE_MISMATCH")
      result.push({
        eventID: r.id,
        promptID: promptID(r.id, bound.executionSessionID),
        prompt: Prompt.make({ text: BoardNative.deliveryBody(r.id, e, after) }),
        expected: g.expected,
        rework:{holdID:before.backendRef,reviewID:e.action.receiptRef,settlement:{assistantMessageID:h.assistantMessageID,expected:h.expected},candidate:h.candidate},
      })
    }
    return result
  },
  Effect.catchDefect(() => Effect.fail(held("WORKFLOW_BOARD_REWORK_ACQUISITION"))),
)
/** Initial and committed rework prompts only. Arbitrary user prompt and steer are refused. */
export const checkPrompt = Effect.fn("BoardWorkflowMandate.checkPrompt")(function* (
  db: Db,
  input: { sessionID: string; messageID: string; prompt: Prompt; delivery: string },
) {
  const bound = yield* boundForSession(db, input.sessionID)
  if (!bound) return
  const witness = yield* current(db, bound)
  const prompts = yield* dispatches(db, bound, witness)
  const match = prompts.find((p) => p.promptID === input.messageID)
  if (!match || input.delivery !== "queue" || !samePrompt(input.prompt, match.prompt))
    return yield* held("WORKFLOW_BOARD_PROMPT_NOT_AUTHORIZED")
  if (match !== prompts.at(-1)) {
    const prior = yield* db
      .select()
      .from(SessionInputTable)
      .where(eq(SessionInputTable.id, SessionMessage.ID.make(input.messageID)))
      .get()
      .pipe(Effect.orDie)
    if (
      !prior ||
      prior.session_id !== input.sessionID ||
      prior.promoted_seq === null ||
      prior.delivery !== "queue" ||
      !samePrompt(Schema.decodeUnknownSync(Prompt)(prior.prompt), match.prompt)
    )
      return yield* held("WORKFLOW_BOARD_PROMPT_NOT_AUTHORIZED")
  }
})
export const checkInbox = Effect.fn("BoardWorkflowMandate.checkInbox")(function* (db: Db, bound: Bound) {
  const witness = yield* current(db, bound)
  const rows = yield* db
    .select()
    .from(SessionInputTable)
    .where(eq(SessionInputTable.session_id, bound.executionSessionID))
    .all()
    .pipe(Effect.orDie)
  const prompts = yield* dispatches(db, bound, witness)
  if (rows.length !== prompts.length) return yield* held("WORKFLOW_BOARD_PROMPT_NOT_AUTHORIZED")
  for (const [i, p] of prompts.entries()) {
    const x = rows.find((r) => r.id === p.promptID)
    if (
      !x ||
      x.delivery !== "queue" ||
      !samePrompt(Schema.decodeUnknownSync(Prompt)(x.prompt), p.prompt) ||
      (i < prompts.length - 1 && x.promoted_seq === null)
    )
      return yield* held("WORKFLOW_BOARD_PROMPT_NOT_AUTHORIZED")
  }
  const currentDispatch = prompts.at(-1)!
  return { ...witness, currentDispatch, pendingDispatch: rows.find(r => r.id === currentDispatch.promptID)?.promoted_seq === null }
})
export const checkPromoted = Effect.fn("BoardWorkflowMandate.checkPromoted")(function* (db: Db, bound: Bound) {
  const witness = yield* checkInbox(db, bound)
  const latest = yield* db
    .select({ id: SessionMessageTable.id })
    .from(SessionMessageTable)
    .where(
      and(
        eq(SessionMessageTable.session_id, SessionSchema.ID.make(bound.executionSessionID)),
        eq(SessionMessageTable.type, "user"),
      ),
    )
    .orderBy(desc(SessionMessageTable.seq))
    .limit(1)
    .get()
    .pipe(Effect.orDie)
  const input = yield* db
    .select()
    .from(SessionInputTable)
    .where(eq(SessionInputTable.id, witness.currentDispatch.promptID))
    .get()
    .pipe(Effect.orDie)
  if (latest?.id !== witness.currentDispatch.promptID || input?.promoted_seq == null)
    return yield* held("WORKFLOW_BOARD_PROMOTED_TURN_MISMATCH")
  return witness
})
export const assertNoHeldStep = Effect.fn("BoardWorkflowMandate.assertNoHeldStep")(function* (
  db: Db,
  bound: Bound,
  view: { position: string; attempt: number; ledgerSeq: number; state: string; pending?: unknown },
) {
  if (view.state !== "active" || view.pending) return
  const rows = yield* db
    .select()
    .from(EventV2.EventTable)
    .where(
      and(
        eq(EventV2.EventTable.aggregate_id, bound.executionSessionID),
        eq(EventV2.EventTable.type, EventV2.versionedType(MaestroEvent.Task.WorkflowReviewHeldV2.type, 2)),
        sql`json_extract(${EventV2.EventTable.data},'$.token')=${bound.token}`,
      ),
    )
    .all()
    .pipe(Effect.orDie)
  if (
    rows.some((row) => {
      const h = Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowReviewHeldV2.data)(row.data)
      return (
        h.expected.position === view.position &&
        h.expected.attempt === view.attempt &&
        h.expected.ledgerSeq === view.ledgerSeq
      )
    })
  )
    return yield* held("WORKFLOW_BOARD_REVIEW_PENDING")
})
