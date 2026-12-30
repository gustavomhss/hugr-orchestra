export * as BoardPlanningSession from "./planning-session"
import { isDeepStrictEqual } from "node:util"
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm"
import { Effect, Schema } from "effect"
import { Board } from "@orchestra/schema/board"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import type { Model } from "@orchestra/schema/model"
import type { Database } from "../database/database"
import { EventV2 } from "../event"
import { RelayWorkflowBinding } from "../relay-workflow-binding"
import { Prompt } from "../session/prompt"
import type {SessionInput} from "../session/input"
import {SessionEvent} from "@orchestra/schema/session-event"
import { SessionMessage } from "../session/message"
import { SessionSchema } from "../session/schema"
import { SessionTable, SessionInputTable, SessionMessageTable } from "../session/sql"
import { BoardNative } from "./native"
import { BoardWorkflowMandate } from "./workflow-mandate"
import { BoardActivityTable, BoardIssueTable, BoardProjectTable, BoardQuestionTable, BoardDecisionTable } from "./sql"

type Db = Database.Interface["db"]
const held = (reason = "BOARD_PLANNING_AUTHORITY_MISMATCH") => new RelayWorkflowBinding.Held({ reason })
const same = (a: unknown, b: unknown) =>
  isDeepStrictEqual(JSON.parse(JSON.stringify(a ?? null)), JSON.parse(JSON.stringify(b ?? null)))
const session = (db: Db, id: string) =>
  db
    .select()
    .from(SessionTable)
    .where(eq(SessionTable.id, SessionSchema.ID.make(id)))
    .get()
    .pipe(Effect.orDie)
export const isReserved = Effect.fn("BoardPlanningSession.isReserved")(function* (db: Db, id: string) {
  // In this bounded slice no descendant may bypass the reserved planning ingress.
  const seen = new Set<string>()
  let cursor: string | null = id
  while (cursor) {
    if (BoardNative.isNoToolBoardSession(cursor)) return true
    if (seen.has(cursor)) return true
    seen.add(cursor)
    const s: typeof SessionTable.$inferSelect | undefined = yield* session(db, cursor)
    cursor = s?.parent_id ?? null
  }
  return false
})
const exact = Effect.fn("BoardPlanningSession.exact")(function* (db: Db, id: string) {
  const rows = yield* db
    .select()
    .from(EventV2.EventTable)
    .where(
      and(
        eq(EventV2.EventTable.type, EventV2.versionedType(Board.Event.NativeEvent.type, 1)),
        sql`json_extract(${EventV2.EventTable.data}, '$.action.kind') = 'reserve-seat'`,
        sql`json_extract(${EventV2.EventTable.data}, '$.action.sessionID') = ${id}`,
      ),
    )
    .limit(2)
    .all()
    .pipe(Effect.orDie)
  if (rows.length !== 1) return yield* held()
  const reserve = Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(rows[0]!.data)
  if (
    reserve.action.kind !== "reserve-seat" ||
    reserve.action.sessionID !== id ||
    rows[0]!.aggregate_id !== "board-native:" + reserve.projectID
  )
    return yield* held()
  const p = yield* db
    .select()
    .from(BoardProjectTable)
    .where(eq(BoardProjectTable.id, reserve.projectID))
    .get()
    .pipe(Effect.orDie)
  const i = yield* db
    .select()
    .from(BoardIssueTable)
    .where(and(eq(BoardIssueTable.id, reserve.issueID), eq(BoardIssueTable.project_id, reserve.projectID)))
    .get()
    .pipe(Effect.orDie)
  if (
    !p ||
    !i ||
    p.status !== "active" ||
    p.github_repo !== null ||
    !p.repo_project_id ||
    i.paused ||
    i.hold_before_merge ||
    ["intake", "queue", "shipped", "cut"].includes(i.stage)
  )
    return yield* held("BOARD_PLANNING_CARD_HELD")
  const entries = yield* BoardNative.readJournalEntries(db, p.id)
  const state = BoardNative.projectedStates(entries).get(i.id)
  const candidate = state?.reservedSeats.archie
  const latest = entries.findLast((r) => r.event.issueID === i.id)
  if (
    !state ||
    !candidate ||
    !latest ||
    state.column !== "archie-plan" ||
    state.decisionID ||
    state.bindings.archie !== id ||
    candidate.sessionID !== id ||
    !same(candidate.model, reserve.action.model) ||
    candidate.captureActivityID !== reserve.action.captureActivityID ||
    candidate.prompt !== reserve.action.prompt ||
    !same(state.bindingModels.archie, candidate.model) ||
    id !== BoardNative.planningSessionID(p.id, i.id, state.authoritySessionID) ||
    latest.event.revision !== state.revision
  )
    return yield* held()
  const dispatches=BoardNative.planningDispatches(entries,i.id,id)
  const initial=dispatches[0], dispatch=dispatches.at(-1)
  if(!initial||initial.kind!=="bind"||dispatches.filter(x=>x.kind==="bind").length!==1||!dispatch||dispatch.eventID!==latest.id)return yield* held("BOARD_PLANNING_DISPATCH_UNAUTHORIZED")
  if(dispatch.kind==="repair"&&(latest.event.actor.kind!=="seat"||latest.event.actor.seat!=="lucy"||latest.event.actor.sessionID!==state.bindings.lucy))return yield* held("BOARD_PLANNING_DISPATCH_UNAUTHORIZED")
  const child = yield* session(db, id),
    parent = yield* session(db, state.authoritySessionID)
  if (
    !child ||
    !parent ||
    parent.parent_id !== null ||
    parent.agent !== "maestro" ||
    parent.time_archived !== null ||
    child.time_archived !== null ||
    child.parent_id !== parent.id ||
    child.agent !== "archie" ||
    child.project_id !== parent.project_id ||
    p.repo_project_id !== parent.project_id ||
    child.directory !== parent.directory ||
    child.workspace_id !== parent.workspace_id ||
    !same(child.model, candidate.model) ||
    child.revert !== null
  )
    return yield* held()
  const cap = yield* db
    .select()
    .from(BoardActivityTable)
    .where(eq(BoardActivityTable.id, candidate.captureActivityID))
    .get()
    .pipe(Effect.orDie)
  if (
    !cap ||
    cap.project_id !== p.id ||
    cap.issue_id !== i.id ||
    cap.actor !== "owner" ||
    cap.action !== "issue.create" ||
    cap.undone_by !== null ||
    typeof cap.after?.title !== "string" ||
    typeof cap.after.body !== "string" ||
    !BoardNative.planningMethod(cap.after.title,cap.after.body,candidate.prompt)
  )
    return yield* held()
  const questions = yield* db
    .select()
    .from(BoardQuestionTable)
    .where(
      and(
        eq(BoardQuestionTable.project_id, p.id),
        eq(BoardQuestionTable.issue_id, i.id),
        eq(BoardQuestionTable.status, "open"),
        eq(BoardQuestionTable.blocking, true),
      ),
    )
    .get()
    .pipe(Effect.orDie)
  if (questions) return yield* held("BOARD_PLANNING_CARD_HELD")
  for (const decisionID of [state.resolvedDecisionID, state.policyDecisionID]) {
    if (!decisionID) continue
    const d = yield* db
      .select()
      .from(BoardDecisionTable)
      .where(eq(BoardDecisionTable.id, decisionID))
      .get()
      .pipe(Effect.orDie)
    if (!d || d.project_id !== p.id || d.issue_id !== i.id || d.overturned_by_id !== null || d.answered_by !== "owner")
      return yield* held()
  }
  // A retained logical binding must already exist. It is not authority by itself.
  const tasks = yield* db
    .select()
    .from(EventV2.EventTable)
    .where(
      and(
        eq(EventV2.EventTable.aggregate_id, id),
        eq(EventV2.EventTable.type, EventV2.versionedType(MaestroEvent.Task.Bound.type, 1)),
      ),
    )
    .all()
    .pipe(Effect.orDie)
  if (tasks.length !== 1) return yield* held("BOARD_PLANNING_LOGICAL_TASK_MISSING")
  const task = Schema.decodeUnknownSync(MaestroEvent.Task.Bound.data)(tasks[0]!.data)
  if (
    task.taskId !== BoardNative.planningTaskID(p.id, i.id, id) ||
    task.executionSessionID !== id ||
    task.authoritySessionID !== parent.id ||
    task.projectID !== parent.project_id ||
    task.memberID !== "archie" ||
    task.source !== "host"
  )
    return yield* held()
  return {
    promptID: BoardWorkflowMandate.promptID(dispatch.eventID, id),
    body: dispatch.body,
    dispatchEventID: dispatch.eventID,
    initialDispatchID: initial.eventID,
    dispatches,
    frame: BoardNative.admissionFrame({eventID:initial.eventID,authoritySessionID:parent.id,boardProjectID:p.id,issueID:i.id,captureActivityID:candidate.captureActivityID,title:cap.after.title,body:cap.after.body}),
    projectID: p.id,
    issueID: i.id,
    captureActivityID: candidate.captureActivityID,
    authoritySessionID: parent.id,
    parentModel: parent.model,
    model: candidate.model,
  }
})
const planningInbox=Effect.fn("BoardPlanningSession.planningInbox")(function*(db:Db,id:string,live:Effect.Success<ReturnType<typeof exact>>,requireCurrent=false){
 const allowed=new Map(live.dispatches.map(d=>[BoardWorkflowMandate.promptID(d.eventID,id),d]))
 const rows=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,SessionSchema.ID.make(id))).all().pipe(Effect.orDie)
 const current=rows.find(r=>r.id===live.promptID)
 if(requireCurrent&&!current)return yield* held("BOARD_PLANNING_INPUT_MISSING")
 for(const r of rows){const d=allowed.get(r.id);if(!d||r.delivery!=="queue"||!same(r.prompt,Schema.encodeSync(Prompt)(Prompt.make({text:d.body})))||(r.id!==live.promptID&&r.promoted_seq===null))return yield* held("BOARD_PLANNING_INBOX_UNAUTHORIZED")}
 for(const k of allowed.keys())if(k!==live.promptID&&!rows.some(r=>r.id===k&&r.promoted_seq!==null))return yield* held("BOARD_PLANNING_PRIOR_INPUT_MISSING")
 const users=yield* db.select().from(SessionMessageTable).where(and(eq(SessionMessageTable.session_id,SessionSchema.ID.make(id)),eq(SessionMessageTable.type,"user"))).orderBy(asc(SessionMessageTable.seq)).all().pipe(Effect.orDie)
 const promoted=rows.filter(r=>r.promoted_seq!==null).sort((a,b)=>a.promoted_seq!-b.promoted_seq!)
 if(users.length!==promoted.length||users.some((u,n)=>u.id!==promoted[n]?.id||(u.data as {text?:string}).text!==allowed.get(u.id)?.body)||(current?.promoted_seq!=null&&users.at(-1)?.id!==live.promptID))return yield* held("BOARD_PLANNING_PROMOTED_MISMATCH")
 return current
})
/** Stage only the exact committed planning dispatch. No provider execution yet. */
export const checkPrompt = Effect.fn("BoardPlanningSession.checkPrompt")(
  function* (
    db: Db,
    input: { sessionID: string; messageID: string; prompt: Prompt; delivery: string; resume?: boolean },
  ) {
    if (!BoardNative.isPlanningSession(input.sessionID)) return
    if (!BoardNative.isPlanningSession(input.sessionID) || input.resume !== false || input.delivery !== "queue")
      return yield* held("BOARD_PLANNING_STAGING_ONLY")
    const current = yield* exact(db, input.sessionID)
    if (
      input.messageID !== current.promptID ||
      !same(Schema.encodeSync(Prompt)(input.prompt), Schema.encodeSync(Prompt)(Prompt.make({ text: current.body })))
    )
      return yield* held("BOARD_PLANNING_INPUT_UNAUTHORIZED")
    yield* planningInbox(db,input.sessionID,current)
  },
  Effect.catchDefect(() => Effect.fail(held())),
)
/** Default unavailable until the real authorized planning runtime has been qualified. */
/** Reserved root frame IDs are admitted only from a committed native request. */
export const checkFramePrompt = Effect.fn("BoardPlanningSession.checkFramePrompt")(
  function* (
    db: Db,
    input: { sessionID: string; messageID: string; prompt: Prompt; delivery: string; resume?: boolean },
  ) {
    if (!input.messageID.startsWith("msg_board_frame_")) return
    if (!/^msg_board_frame_[a-f0-9]{64}$/.test(input.messageID) || input.resume !== false || input.delivery !== "queue")
      return yield* held("BOARD_FRAME_HOST_REQUIRED")
    const req = yield* db
      .select()
      .from(EventV2.EventTable)
      .where(eq(EventV2.EventTable.id, EventV2.ID.make(BoardNative.frameRequestID(input.messageID))))
      .get()
      .pipe(Effect.orDie)
    if (
      !req ||
      req.type !== EventV2.versionedType(MaestroEvent.Admission.BoardRequested.type, 1) ||
      req.aggregate_id !== input.sessionID
    )
      return yield* held("BOARD_FRAME_REQUEST_MISSING")
    const r = Schema.decodeUnknownSync(MaestroEvent.Admission.BoardRequested.data)(req.data)
    if (r.sessionID !== input.sessionID || r.messageID !== input.messageID) return yield* held()
    const dispatch = yield* db
      .select()
      .from(EventV2.EventTable)
      .where(eq(EventV2.EventTable.id, EventV2.ID.make(r.dispatchEventID)))
      .get()
      .pipe(Effect.orDie)
    if (!dispatch || dispatch.type !== EventV2.versionedType(Board.Event.NativeEvent.type, 1)) return yield* held()
    const e = Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(dispatch.data)
    if (
      e.action.kind !== "bind" ||
      e.action.seat !== "archie" ||
      e.projectID !== r.boardProjectID ||
      e.issueID !== r.issueID ||
      dispatch.aggregate_id !== "board-native:" + e.projectID ||
      e.actor.kind !== "seat" ||
      e.actor.seat !== "maestro" ||
      e.actor.sessionID !== r.sessionID ||
      !same(e.actor.model, r.model)
    )
      return yield* held()
    const live = yield* exact(db, e.action.sessionID)
    if (
      live.dispatchEventID !== dispatch.id ||
      live.projectID !== r.boardProjectID ||
      live.issueID !== r.issueID ||
      live.captureActivityID !== r.captureActivityID ||
      live.authoritySessionID !== r.sessionID ||
      !same(live.parentModel, r.model)
    )
      return yield* held()
    const cap = yield* db
      .select()
      .from(BoardActivityTable)
      .where(eq(BoardActivityTable.id, Board.ActivityID.make(r.captureActivityID)))
      .get()
      .pipe(Effect.orDie)
    if (!cap || typeof cap.after?.title !== "string" || typeof cap.after.body !== "string") return yield* held()
    const f = BoardNative.admissionFrame({
      eventID: dispatch.id,
      authoritySessionID: r.sessionID,
      boardProjectID: r.boardProjectID,
      issueID: r.issueID,
      captureActivityID: r.captureActivityID,
      title: cap.after.title,
      body: cap.after.body,
    })
    if (
      f.messageID !== r.messageID ||
      f.intentionHash !== r.intentionHash ||
      f.body !== r.prompt ||
      !same(Schema.encodeSync(Prompt)(input.prompt), Schema.encodeSync(Prompt)(Prompt.make({ text: r.prompt })))
    )
      return yield* held("BOARD_FRAME_INPUT_UNAUTHORIZED")
  },
  Effect.catchDefect(() => Effect.fail(held())),
)
type RunPermit = Readonly<{
  kind: "archie" | "frame" | "general"
  sessionID: string
  promptID: string
  dispatchEventID: string
  model: Model.Ref
  receiptID?: string
  promoted: boolean
}>
const running = new WeakMap<Db, Map<string, RunPermit>>()
const wpPhysical=new WeakMap<RunPermit,Effect.Effect<void,RelayWorkflowBinding.Held>>()
// Explicit host-start runs additionally retain the exact live resource/scope guard.
const planningTransport=new WeakMap<RunPermit,Effect.Effect<void,RelayWorkflowBinding.Held>>()
export const requiresCheck = (db: Db, id: string, parentID?: string) =>
  BoardNative.isNoToolBoardSession(id) ||
  !!(parentID && BoardNative.isNoToolBoardSession(parentID)) ||
  !!running.get(db)?.has(id)
export const isFrameID = (id: string | undefined) => !!id?.startsWith("msg_board_frame_")

const eventRow = (db: Db, id: string) =>
  db
    .select()
    .from(EventV2.EventTable)
    .where(eq(EventV2.EventTable.id, EventV2.ID.make(id)))
    .get()
    .pipe(Effect.orDie)
const oneInput = Effect.fn("BoardPlanningSession.oneInput")(function* (
  db: Db,
  sessionID: string,
  promptID: string,
  body: string,
  strict: boolean,
) {
  const rows = yield* db
    .select()
    .from(SessionInputTable)
    .where(eq(SessionInputTable.session_id, SessionSchema.ID.make(sessionID)))
    .all()
    .pipe(Effect.orDie)
  const current = rows.find((r) => r.id === promptID)
  if (
    !current ||
    current.delivery !== "queue" ||
    !same(current.prompt, Schema.encodeSync(Prompt)(Prompt.make({ text: body }))) ||
    rows.some((r) => r.id !== promptID && strict)
  )
    return yield* held("BOARD_PLANNING_INBOX_UNAUTHORIZED")
  if (!strict && current.promoted_seq === null) {
    const pending = rows.filter((r) => r.promoted_seq === null).sort((a, b) => a.admitted_seq - b.admitted_seq)
    const next = pending.find((r) => r.delivery === "steer") ?? pending[0]
    if (next?.id !== promptID) return yield* held("BOARD_FRAME_NOT_NEXT")
  }
  if (current.promoted_seq !== null) {
    const users = yield* db
      .select()
      .from(SessionMessageTable)
      .where(
        and(eq(SessionMessageTable.session_id, SessionSchema.ID.make(sessionID)), eq(SessionMessageTable.type, "user")),
      )
      .orderBy(desc(SessionMessageTable.seq))
      .all()
      .pipe(Effect.orDie)
    if (users[0]?.id !== promptID || (strict && users.length !== 1))
      return yield* held("BOARD_PLANNING_PROMOTED_MISMATCH")
  }
  return current
})
const request = Effect.fn("BoardPlanningSession.request")(function* (db: Db, sessionID: string, promptID: string, current=true) {
  const row = yield* eventRow(db, BoardNative.frameRequestID(promptID))
  if (
    !row ||
    row.type !== EventV2.versionedType(MaestroEvent.Admission.BoardRequested.type, 1) ||
    row.aggregate_id !== sessionID
  )
    return yield* held("BOARD_FRAME_REQUEST_MISSING")
  const r = Schema.decodeUnknownSync(MaestroEvent.Admission.BoardRequested.data)(row.data)
  if (r.sessionID !== sessionID || r.messageID !== promptID) return yield* held("BOARD_FRAME_REQUEST_MISMATCH")
  if(current)yield* checkFramePrompt(db, {
    sessionID,
    messageID: promptID,
    prompt: Prompt.make({ text: r.prompt }),
    delivery: "queue",
    resume: false,
  })
  return r
})
const frameWitness = Effect.fn("BoardPlanningSession.frameWitness")(function* (db: Db, id: string, promptID: string) {
  const r = yield* request(db, id, promptID)
  const input = yield* oneInput(db, id, promptID, r.prompt, false)
  return {
    kind: "frame",
    sessionID: id,
    promptID,
    dispatchEventID: r.dispatchEventID,
    model: r.model,
    promoted: input.promoted_seq !== null,
  } satisfies RunPermit
})
const planningWitness = Effect.fn("BoardPlanningSession.planningWitness")(function* (
  db: Db,
  id: string,
  receiptID: string,
) {
  const live = yield* exact(db, id)
  if (receiptID !== BoardNative.admissionReceiptID(live.initialDispatchID))
    return yield* held("BOARD_PLANNING_ADMISSION_MISMATCH")
  const row = yield* eventRow(db, receiptID)
  if (
    !row ||
    row.type !== EventV2.versionedType(MaestroEvent.Admission.BoardDecided.type, 1) ||
    row.aggregate_id !== live.authoritySessionID
  )
    return yield* held("BOARD_PLANNING_ADMISSION_MISSING")
  const a = Schema.decodeUnknownSync(MaestroEvent.Admission.BoardDecided.data)(row.data)
  if (
    a.sessionID !== live.authoritySessionID ||
    a.boardProjectID !== live.projectID ||
    a.issueID !== live.issueID ||
    a.captureActivityID !== live.captureActivityID ||
    a.dispatchEventID !== live.initialDispatchID ||
    a.methodVersion !== "admit-request-v1" ||
    a.outcome !== "READY_TO_DRAFT"
  )
    return yield* held("BOARD_PLANNING_ADMISSION_MISMATCH")
  const req = yield* request(db, a.sessionID, a.messageID, false)
  if(req.dispatchEventID!==live.initialDispatchID||req.boardProjectID!==live.projectID||req.issueID!==live.issueID||req.captureActivityID!==live.captureActivityID||req.messageID!==live.frame.messageID||req.intentionHash!==live.frame.intentionHash||req.intentionHash!==a.intentionHash||req.prompt!==live.frame.body||!same(req.model,live.parentModel))return yield* held("BOARD_PLANNING_ADMISSION_MISMATCH")
  // Authority may have proceeded with another card. Verify exact historical source input, not latest root user message.
  const source = yield* db
    .select()
    .from(SessionInputTable)
    .where(eq(SessionInputTable.id, SessionMessage.ID.make(a.messageID)))
    .get()
    .pipe(Effect.orDie)
  const reply = yield* db
    .select()
    .from(SessionMessageTable)
    .where(eq(SessionMessageTable.id, SessionMessage.ID.make(a.replyID)))
    .get()
    .pipe(Effect.orDie)
  if (
    !source ||
    source.session_id !== a.sessionID ||
    source.promoted_seq === null ||
    source.delivery !== "queue" ||
    !same(source.prompt, Schema.encodeSync(Prompt)(Prompt.make({ text: req.prompt }))) ||
    !reply ||
    reply.session_id !== a.sessionID ||
    reply.type !== "assistant" ||
    reply.seq <= source.promoted_seq
  )
    return yield* held("BOARD_PLANNING_ADMISSION_SOURCE_MISSING")
  const input = yield* planningInbox(db,id,live,true)
  if(!input)return yield* held("BOARD_PLANNING_INPUT_MISSING")
  return {
    kind: "archie",
    sessionID: id,
    promptID: live.promptID,
    dispatchEventID: live.dispatchEventID,
    model: live.model,
    receiptID,
    promoted: input.promoted_seq !== null,
  } satisfies RunPermit
})
/** Initial bounded provider slice: no implicit re-run of a promoted/crashed turn. */
const withPermit = <A, E, R>(
  db: Db,
  permit: Effect.Effect<RunPermit, RelayWorkflowBinding.Held>,
  work: Effect.Effect<A, E, R>,
  physical?:Effect.Effect<void,RelayWorkflowBinding.Held>,
  transport?:Effect.Effect<void,RelayWorkflowBinding.Held>,
) =>
  Effect.acquireUseRelease(
    Effect.gen(function* () {
      const v = yield* permit
      if (v.promoted) return yield* held("BOARD_PLANNING_RECOVERY_HOLD")
      if(transport){yield* transport;const now=yield* permit;if(now.promoted||!samePermit(now,v))return yield* held("BOARD_PLANNING_PERMIT_CHANGED")}
      if(v.kind==="general"){if(!physical)return yield* wpHeld("WP General physical proof missing");yield* physical;const now=yield* permit;if(now.promoted||!samePermit(now,v))return yield* wpHeld("WP General authority changed")}
      let map = running.get(db)
      if (!map) {
        map = new Map()
        running.set(db, map)
      }
      if (map.has(v.sessionID)) return yield* held("BOARD_PLANNING_BUSY")
      map.set(v.sessionID, Object.freeze(v))
      if(v.kind==="general"&&physical)wpPhysical.set(v,physical)
      if(transport)planningTransport.set(v,transport)
      return { map, v }
    }),
    () => work,
    ({ map, v }) =>
      Effect.sync(() => {
        if (map.get(v.sessionID) === v) map.delete(v.sessionID)
        wpPhysical.delete(v)
        planningTransport.delete(v)
      }),
  )
export const withRun = <A, E, R>(db: Db, id: string, receiptID: string, work: Effect.Effect<A, E, R>,transport?:Effect.Effect<void,RelayWorkflowBinding.Held>) =>
  withPermit(db, planningWitness(db, id, receiptID), work,undefined,transport)
export const withFrameRun = <A, E, R>(db: Db, id: string, promptID: string, work: Effect.Effect<A, E, R>,transport?:Effect.Effect<void,RelayWorkflowBinding.Held>) =>
  withPermit(db, frameWitness(db, id, promptID), work,undefined,transport)
const samePermit = (a: RunPermit, b: RunPermit) => same({ ...a, promoted: false }, { ...b, promoted: false })
/** Every provider turn must have an active host permit; ordinary Sessions remain untouched. */
export const checkRun = Effect.fn("BoardPlanningSession.checkRun")(
  function* (db: Db, id: string) {
    const scoped = running.get(db)?.get(id)
    if (scoped) {
      const transport=planningTransport.get(scoped);if(transport)yield* transport
      const current =
        scoped.kind === "frame"
          ? yield* frameWitness(db, id, scoped.promptID)
          : scoped.kind==="general"?yield* generalWitness(db,id):yield* planningWitness(db, id, scoped.receiptID!)
      if (!samePermit(current, scoped)) return yield* held("BOARD_PLANNING_PERMIT_CHANGED")
      return current
    }
    if (yield* isReserved(db, id)) return yield* held("BOARD_PLANNING_HOST_REQUIRED")
    // Ordinary authority work is unaffected except a Board frame at the next input boundary.
    const pending = yield* db
      .select({ id: SessionInputTable.id, delivery: SessionInputTable.delivery })
      .from(SessionInputTable)
      .where(and(eq(SessionInputTable.session_id, SessionSchema.ID.make(id)), isNull(SessionInputTable.promoted_seq)))
      .orderBy(asc(SessionInputTable.admitted_seq))
      .all()
      .pipe(Effect.orDie)
    const next = pending.find((r) => r.delivery === "steer") ?? pending[0]
    if (next?.id.startsWith("msg_board_frame_")) return yield* held("BOARD_FRAME_HOST_REQUIRED")
    if (!next) {
      const latest = yield* db
        .select({ id: SessionMessageTable.id })
        .from(SessionMessageTable)
        .where(and(eq(SessionMessageTable.session_id, SessionSchema.ID.make(id)), eq(SessionMessageTable.type, "user")))
        .orderBy(desc(SessionMessageTable.seq))
        .limit(1)
        .get()
        .pipe(Effect.orDie)
      if (latest?.id.startsWith("msg_board_frame_")) return yield* held("BOARD_FRAME_HOST_REQUIRED")
    }
    return undefined
  },
  Effect.catchDefect(() => Effect.fail(held())),
)
export const explicitStartActive=(db:Db,id:string)=>{const permit=running.get(db)?.get(id);return !!permit&&planningTransport.has(permit)}
export const checkPromoted = Effect.fn("BoardPlanningSession.checkPromoted")(function* (db: Db, id: string) {
  const current = yield* checkRun(db, id)
  if (!current || !current.promoted) return yield* held("BOARD_PLANNING_PROMOTED_MISMATCH")
  return current
})

type WPCreateScope={boardProjectID:string;issueID:string;chainRef:string;authoritySessionID:string;sessionID:string;model:Model.Ref}
type WPCreateOptions={readonly inheritParentPlacement?:boolean;readonly beforeCommit?:Effect.Effect<void>}
const wpCreates=new WeakMap<WPCreateOptions,{db:Db;scope:WPCreateScope}>()
const wpHeld=(e:unknown)=>new RelayWorkflowBinding.Held({reason:'BOARD_PLANNING_WP_INTEGRATION_HELD',detail:e instanceof Error?e.message:String(e)})
const wpCreationCurrent=Effect.fnUntraced(function*(db:Db,x:WPCreateScope){const v=yield* BoardNative.currentWPChain(db,x).pipe(Effect.mapError(wpHeld));if(v.parent.id!==x.authoritySessionID||x.sessionID!==BoardNative.wpIntegrationSessionID(x.chainRef,x.model)||v.state.wpChainGeneral&&v.state.wpChainGeneral.action.sessionID!==x.sessionID)return yield* wpHeld('WP binding differs');yield* BoardNative.verifyWPIntegrationModel(db,x.chainRef,v.parent,x.model).pipe(Effect.mapError(wpHeld));return v})
export const authorizeWPIntegrationCreate=Effect.fnUntraced(function*(db:Db,x:WPCreateScope,physical:Effect.Effect<void,RelayWorkflowBinding.Held>){const scope=structuredClone(x);yield* wpCreationCurrent(db,scope);yield* physical;const guard=Effect.gen(function*(){yield* wpCreationCurrent(db,scope);yield* physical}).pipe(Effect.orDie);const options=Object.freeze({inheritParentPlacement:true as const,beforeCommit:guard});wpCreates.set(options,{db,scope});return options})
export const checkWPIntegrationCreate=Effect.fnUntraced(function*(db:Db,id:string,input:{parentID?:string;agent?:string;model?:unknown},options:WPCreateOptions|undefined){const a=options?wpCreates.get(options):undefined;if(!a||a.db!==db||a.scope.sessionID!==id||input.parentID!==a.scope.authoritySessionID||input.agent!=='general'||!same(input.model,a.scope.model)||options?.inheritParentPlacement!==true)return yield* wpHeld('WP creation authorization absent');yield* wpCreationCurrent(db,a.scope)})
export const exactWPIntegration=Effect.fnUntraced(function*(db:Db,id:string){
 const rows=yield* db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.type,EventV2.versionedType(Board.Event.NativeEvent.type,1)),sql`json_extract(${EventV2.EventTable.data}, '$.action.kind') = 'wp-chain-bind'`,sql`json_extract(${EventV2.EventTable.data}, '$.action.sessionID') = ${id}`)).limit(2).all().pipe(Effect.orDie);if(rows.length!==1)return yield* wpHeld('WP bind missing');const row=rows[0]!,e=Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(row.data),a=e.action;if(a.kind!=='wp-chain-bind'||a.sessionID!==id||row.aggregate_id!=='board-native:'+e.projectID||!BoardNative.isWPIntegrationSession(id))return yield* wpHeld('WP bind identity differs');
 const v=yield* BoardNative.currentWPChain(db,{boardProjectID:e.projectID,issueID:e.issueID,chainRef:a.chainRef}).pipe(Effect.mapError(wpHeld)),child=yield* session(db,id),general=v.state.wpChainGeneral;
 if(v.chainRow.id!==a.chainEventID||v.state.revision!==(general?.queued?.revision??e.revision)||general?.revision!==e.revision||!same(general.action,a)||v.state.bindings.general!==id||!same(v.state.bindingModels.general,a.model)||e.from!=='integration'||e.to!=='integration'||e.actor.kind!=='seat'||e.actor.seat!=='maestro'||e.actor.sessionID!==v.parent.id||!same(e.actor.model,v.parent.model)||!child||child.parent_id!==v.parent.id||child.project_id!==v.parent.project_id||child.directory!==v.parent.directory||child.workspace_id!==v.parent.workspace_id||child.agent!=='general'||child.time_archived!==null||child.revert!==null||!same(child.model,a.model))return yield* wpHeld('WP General binding superseded');
 const promptID=BoardWorkflowMandate.promptID(row.id,id);
 if(general.queued&&(general.queued.action.bindEventID!==row.id||general.queued.action.promptID!==promptID||general.queued.action.sessionID!==id))return yield* wpHeld('WP General queue binding differs');
 return {v,bindEventID:row.id,promptID,body:BoardNative.wpChainPrompt(v.chain.proof,a),model:a.model}
},Effect.catchDefect(()=>Effect.fail(wpHeld('WP binding unavailable'))))
const wpStages=new WeakMap<SessionInput.PromptCommitOptions,{db:Db;id:string;promptID:string}>()
const wpStageCurrent=Effect.fnUntraced(function*(db:Db,id:string,promptID:string,phase:'read'|'new-commit'='read'){const v=yield* exactWPIntegration(db,id);if(v.promptID!==promptID)return yield* wpHeld('WP prompt differs');const rows=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,SessionSchema.ID.make(id))).limit(2).all().pipe(Effect.orDie),r=rows[0];if(rows.length>1||r&&(r.id!==promptID||r.delivery!=='queue'||r.wake_requested||r.promoted_seq!==null||r.prompt_context!==null||!same(r.prompt,Schema.encodeSync(Prompt)(Prompt.make({text:v.body})))))return yield* wpHeld('WP queue differs');const sealed=v.v.state.wpChainGeneral?.queued?.action;if(phase==='new-commit'&&(!r||sealed))return yield* wpHeld('WP new queue projection missing or already sealed');if(sealed&&(!r||r.admitted_seq!==sealed.admittedSeq))return yield* wpHeld('WP sealed queue differs');const msg=yield* db.select({id:SessionMessageTable.id}).from(SessionMessageTable).where(eq(SessionMessageTable.session_id,SessionSchema.ID.make(id))).limit(1).get().pipe(Effect.orDie);if(msg)return yield* wpHeld('WP General transcript is not pristine');if(r){const row=yield* db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,id),eq(EventV2.EventTable.seq,r.admitted_seq))).get().pipe(Effect.orDie);if(phase==='new-commit'){if(row)return yield* wpHeld('WP new admission already durable');const previous=yield* db.select({seq:EventV2.EventTable.seq}).from(EventV2.EventTable).where(eq(EventV2.EventTable.aggregate_id,id)).orderBy(desc(EventV2.EventTable.seq)).limit(1).get().pipe(Effect.orDie);if(previous?.seq!==r.admitted_seq-1)return yield* wpHeld('WP new admission sequence differs');return v}if(!row||row.type!==EventV2.versionedType(SessionEvent.PromptAdmitted.type,SessionEvent.PromptAdmitted.durable!.version))return yield* wpHeld('WP durable queue missing');const a=Schema.decodeUnknownSync(SessionEvent.PromptAdmitted.data)(row.data);if(a.sessionID!==id||a.messageID!==promptID||a.delivery!=='queue'||a.promptContext!==undefined||!same(Schema.encodeSync(Prompt)(a.prompt),Schema.encodeSync(Prompt)(Prompt.make({text:v.body}))))return yield* wpHeld('WP durable queue differs')};return v})
export const authorizeWPIntegrationStage=Effect.fnUntraced(function*(db:Db,id:string,promptID:string,physical:Effect.Effect<void,RelayWorkflowBinding.Held>){yield* wpStageCurrent(db,id,promptID);yield* physical;const commit=Effect.gen(function*(){yield* wpStageCurrent(db,id,promptID,'new-commit');yield* physical}).pipe(Effect.orDie),reconcile=Effect.gen(function*(){yield* wpStageCurrent(db,id,promptID);yield* physical}).pipe(Effect.orDie);const options:SessionInput.PromptCommitOptions=Object.freeze({beforeCommit:commit,beforeReconcile:reconcile});wpStages.set(options,{db,id,promptID});return options})
export const isWPIntegrationStageOptions=(options:SessionInput.PromptCommitOptions|undefined)=>!!options&&wpStages.has(options)
export const checkWPIntegrationStage=Effect.fnUntraced(function*(db:Db,input:{sessionID:string;messageID:string;prompt:Prompt;delivery:string},options:SessionInput.PromptCommitOptions|undefined){const a=options?wpStages.get(options):undefined;if(!a||a.db!==db||a.id!==input.sessionID||a.promptID!==input.messageID||input.delivery!=='queue')return yield* wpHeld('WP stage authorization missing');const v=yield* wpStageCurrent(db,a.id,a.promptID);if(!same(Schema.encodeSync(Prompt)(input.prompt),Schema.encodeSync(Prompt)(Prompt.make({text:v.body}))))return yield* wpHeld('WP prompt body differs')})

const generalWitness=Effect.fnUntraced(function*(db:Db,id:string){
 const w=yield* exactWPIntegration(db,id),sealed=w.v.state.wpChainGeneral?.queued;if(!sealed||sealed.action.promptID!==w.promptID||sealed.action.bindEventID!==w.bindEventID||sealed.action.sessionID!==id)return yield* wpHeld('WP General queue not sealed');const rows=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,SessionSchema.ID.make(id))).limit(2).all().pipe(Effect.orDie),q=rows[0],encoded=Schema.encodeSync(Prompt)(Prompt.make({text:w.body}));if(rows.length!==1||!q||q.id!==w.promptID||q.admitted_seq!==sealed.action.admittedSeq||q.delivery!=='queue'||q.wake_requested||q.prompt_context!==null||!same(q.prompt,encoded))return yield* wpHeld('WP General inbox changed');
 const eventAt=(seq:number)=>db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,id),eq(EventV2.EventTable.seq,seq))).get().pipe(Effect.orDie),admitted=yield* eventAt(q.admitted_seq);if(!admitted||admitted.type!==EventV2.versionedType(SessionEvent.PromptAdmitted.type,SessionEvent.PromptAdmitted.durable!.version))return yield* wpHeld('WP durable queued receipt missing');const a=Schema.decodeUnknownSync(SessionEvent.PromptAdmitted.data)(admitted.data);if(a.sessionID!==id||a.messageID!==q.id||a.delivery!=='queue'||a.promptContext!==undefined||!same(Schema.encodeSync(Prompt)(a.prompt),encoded))return yield* wpHeld('WP durable queued receipt differs');
 const messages=yield* db.select().from(SessionMessageTable).where(eq(SessionMessageTable.session_id,SessionSchema.ID.make(id))).orderBy(asc(SessionMessageTable.seq)).limit(3).all().pipe(Effect.orDie);if(q.promoted_seq===null){if(messages.length)return yield* wpHeld('WP General transcript not pristine')}else{
  if(!messages[0]||messages[0].type!=='user'||messages[0].id!==q.id||messages[0].seq!==q.promoted_seq||messages.length>2||messages[1]&&messages[1].type!=='assistant')return yield* wpHeld('WP General promotion projection differs');const u=Schema.decodeUnknownSync(SessionMessage.User)({...messages[0].data,id:messages[0].id,type:'user'});if(u.promptContext!==undefined||!same(Schema.encodeSync(Prompt)(Prompt.fromUserMessage(u)),encoded))return yield* wpHeld('WP General promoted body differs');const e=yield* eventAt(q.promoted_seq);if(!e||e.type!==EventV2.versionedType(SessionEvent.Prompted.type,SessionEvent.Prompted.durable!.version))return yield* wpHeld('WP General durable promotion missing');const p=Schema.decodeUnknownSync(SessionEvent.Prompted.data)(e.data);if(p.sessionID!==id||p.messageID!==q.id||p.delivery!=='queue'||p.promptContext!==undefined||!same(Schema.encodeSync(Prompt)(p.prompt),encoded))return yield* wpHeld('WP General durable promotion differs');
 }
 const queue=BoardNative.cardJournalEntries(w.v.history).filter(r=>r.event.issueID===w.v.issue.id&&r.event.commandID==='wp-chain-queued-'+w.v.chain.chainRef&&same(r.event.action,sealed.action));if(queue.length!==1)return yield* wpHeld('WP queue origin differs');return {kind:'general',sessionID:id,promptID:w.promptID,dispatchEventID:w.bindEventID,receiptID:queue[0]!.id,model:w.model,promoted:q.promoted_seq!==null} satisfies RunPermit
},Effect.catchDefect(()=>Effect.fail(wpHeld('WP General run witness unavailable'))))
export const withWPIntegrationRun=<A,E,R>(db:Db,id:string,physical:Effect.Effect<void,RelayWorkflowBinding.Held>,work:Effect.Effect<A,E,R>)=>withPermit(db,generalWitness(db,id),work,physical)
export const checkWPIntegrationTransport=Effect.fnUntraced(function*(db:Db,id:string){const permit=running.get(db)?.get(id),physical=permit?wpPhysical.get(permit):undefined;if(permit?.kind!=='general'||!physical)return yield* wpHeld('WP General host permit absent');const now=yield* checkRun(db,id);if(now?.kind!=='general'||!now.promoted)return yield* wpHeld('WP General promotion absent');yield* physical;const again=yield* checkRun(db,id);if(again?.kind!=='general'||!again.promoted||!samePermit(again,permit))return yield* wpHeld('WP General transport scope changed')})
