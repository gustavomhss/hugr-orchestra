export * as BoardNativeAdmission from "./board-native-admission"
import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { and, asc, eq, gt, sql } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"
import { ToolFailure } from "@orchestra/llm"
import { Board as BoardSchema } from "@orchestra/schema/board"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { Board } from "@orchestra/core/board/board"
import { BoardNative } from "@orchestra/core/board/native"
import { NativeSession } from "@orchestra/core/board/native-session"
import { BoardPlanningSession } from "@orchestra/core/board/planning-session"
import { SessionExecution } from "@orchestra/core/session/execution"
import { BoardActivityTable } from "@orchestra/core/board/sql"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { SessionV2, SessionStore, SessionInput } from "@orchestra/core/session"
import { SessionMessage } from "@orchestra/core/session/message"
import {SessionInputTable, SessionMessageTable} from "@orchestra/core/session/sql"
import { Prompt } from "@orchestra/schema/prompt"
import { TaskTool } from "@orchestra/core/tool/task"
import { decideAdmission, IntentAssessment } from "../admit-request"
import { UpstreamResult } from "../upstream-result"
import { MaestroAdmissionTools } from "./tools/admission"

type Reader = { readonly db: Database.Interface["db"]; readonly store: SessionStore.Interface }
type Writer = Reader & { readonly events: EventV2.Interface; readonly board: Pick<Board.Interface, "nativeState"> }
const refuse = (message: string) => new ToolFailure({ message: "Board admission HOLD: " + message })
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value), "utf8").digest("hex")
const same = (a: unknown, b: unknown) =>
  isDeepStrictEqual(JSON.parse(JSON.stringify(a ?? null)), JSON.parse(JSON.stringify(b ?? null)))
export const isFramePrompt = (id: string) => /^msg_board_frame_[a-f0-9]{64}$/.test(id)
export const receiptID = (eventID: string) => EventV2.ID.make(BoardNative.admissionReceiptID(eventID))
const row = (db: Reader["db"], id: string) =>
  db
    .select()
    .from(EventV2.EventTable)
    .where(eq(EventV2.EventTable.id, EventV2.ID.make(id)))
    .get()
    .pipe(Effect.orDie)

const frame = Effect.fn("BoardNativeAdmission.frame")(function* (s: Reader, eventID: string) {
  const dispatch = yield* row(s.db, eventID)
  if (!dispatch || dispatch.type !== EventV2.versionedType(BoardSchema.Event.NativeEvent.type, 1))
    return yield* refuse("Board bind event missing")
  const e = Schema.decodeUnknownSync(BoardSchema.Event.NativeEvent.data)(dispatch.data)
  if (
    dispatch.aggregate_id !== "board-native:" + e.projectID ||
    e.aggregateID !== dispatch.aggregate_id ||
    e.action.kind !== "bind" ||
    e.action.seat !== "archie" ||
    e.actor.kind !== "seat" ||
    e.actor.seat !== "maestro" ||
    !e.actor.sessionID ||
    !e.actor.model
  )
    return yield* refuse("Exact reserved planning bind and Maestro model required")
  const state = (yield* BoardNative.readStateAt(s.db, e.projectID, e.issueID, dispatch.seq)).state
  const reserved = state?.reservedSeats.archie
  if (
    !state ||
    !reserved ||
    state.revision !== e.revision ||
    state.authoritySessionID !== e.actor.sessionID ||
    state.bindings.archie !== e.action.sessionID ||
    reserved.sessionID !== e.action.sessionID ||
    !same(reserved.model, e.action.model)
  )
    return yield* refuse("Original planning reservation differs")
  const cap = yield* s.db
    .select()
    .from(BoardActivityTable)
    .where(eq(BoardActivityTable.id, reserved.captureActivityID))
    .get()
    .pipe(Effect.orDie)
  const meta = cap?.after?.nativeIntent
  if (
    !cap ||
    cap.project_id !== e.projectID ||
    cap.issue_id !== e.issueID ||
    cap.actor !== "owner" ||
    cap.action !== "issue.create" ||
    cap.undone_by !== null ||
    typeof cap.after?.title !== "string" ||
    typeof cap.after.body !== "string" ||
    typeof meta !== "object" ||
    meta === null ||
    !("commandID" in meta) ||
    typeof meta.commandID !== "string" ||
    !BoardNative.planningMethod(cap.after.title,cap.after.body,reserved.prompt)
  )
    return yield* refuse("Captured intention no longer exact")
  const parent = yield* s.store.get(SessionV2.ID.make(state.authoritySessionID))
  if (!parent || parent.parentID || parent.agent !== "maestro") return yield* refuse("Real authority Session required")
  const shared = BoardNative.admissionFrame({
    eventID,
    authoritySessionID: parent.id,
    boardProjectID: e.projectID,
    issueID: e.issueID,
    captureActivityID: cap.id,
    title: cap.after.title,
    body: cap.after.body,
    rounds:state.admissionReframe?.rounds,
  })
  return {
    event: e,
    parent,
    messageID: SessionMessage.ID.make(shared.messageID),
    body: shared.body,
    intentionHash: shared.intentionHash,
    captureActivityID: cap.id,
    model: e.actor.model,
    receiptID: receiptID(eventID),
    dispatchEventID: eventID,
  }
})
const requestData = (f: Effect.Success<ReturnType<typeof frame>>) =>
  Schema.decodeUnknownSync(MaestroEvent.Admission.BoardRequested.data)({
    sessionID: f.parent.id,
    messageID: f.messageID,
    dispatchEventID: f.dispatchEventID,
    boardProjectID: f.event.projectID,
    issueID: f.event.issueID,
    captureActivityID: f.captureActivityID,
    intentionHash: f.intentionHash,
    model: f.model,
    prompt: f.body,
  })
const checkRequest = Effect.fn("BoardNativeAdmission.checkRequest")(function* (
  s: Reader,
  f: Effect.Success<ReturnType<typeof frame>>,
) {
  const prior = yield* row(s.db, BoardNative.frameRequestID(f.messageID))
  if (
    !prior ||
    prior.type !== EventV2.versionedType(MaestroEvent.Admission.BoardRequested.type, 1) ||
    prior.aggregate_id !== f.parent.id ||
    !same(prior.data, requestData(f))
  )
    return yield* refuse("Exact durable Board frame request missing")
})
const current = Effect.fn("BoardNativeAdmission.current")(function* (s: Writer, eventID: string) {
  const route = yield* NativeSession.committedDelivery(s.db, s.board, s.store, eventID).pipe(
    Effect.catchDefect(() => Effect.fail(refuse("Planning bind no longer current"))),
  )
  const f = yield* frame(s, eventID)
  if (
    route.intent.binding.agent !== "archie" ||
    route.intent.binding.parentID !== f.parent.id ||
    route.intent.binding.projectID !== f.parent.projectID ||
    !same(route.intent.binding.location,f.parent.location) ||
    f.parent.time.archived !== undefined ||
    !same(f.parent.model, f.model)
  )
    return yield* refuse("Current exact authority and model required")
  return { route, f }
})
/** Actual queued Board-origin Maestro frame; no provider wake in the staged milestone. */
export const stageAuthority = Effect.fn("BoardNativeAdmission.stageAuthority")(function* (
  s: Writer & { readonly sessions: SessionV2.Interface },
  eventID: string,
  options?:{readonly before?:Effect.Effect<void>},
) {
  const { route, f } = yield* current(s, eventID)
  const guard = Effect.gen(function* () {
    yield* route.guard
    const now = yield* frame(s, eventID).pipe(Effect.orDie)
    if (
      now.parent.time.archived !== undefined ||
      !same(now.parent.location, f.parent.location) ||
      !same(now.parent.model, f.model) ||
      now.body !== f.body ||
      now.messageID !== f.messageID
    )
      return yield* Effect.die("Board frame authority changed")
    if(options?.before)yield* options.before
  })
  yield* guard
  yield* s.events.transact(
    Effect.gen(function* () {
      yield* guard
      const data = requestData(f),
        id = EventV2.ID.make(BoardNative.frameRequestID(f.messageID))
      const prior = yield* row(s.db, id)
      if (prior) yield* checkRequest(s, f)
      else yield* s.events.publish(MaestroEvent.Admission.BoardRequested, data, { id })
    }),
  )
  const admitted = yield* s.sessions
    .prompt(
      { sessionID: f.parent.id, id: f.messageID, prompt: { text: f.body }, delivery: "queue", resume: false },
      { beforeCommit: guard, beforeReconcile: guard },
    )
    .pipe(Effect.mapError((e) => refuse(String(e))))
  return { messageID: f.messageID, receiptID: f.receiptID, admitted }
})
const observe = Effect.fn("BoardNativeAdmission.observe")(function* (s: Reader, eventID: string) {
  const f = yield* frame(s, eventID)
  yield* checkRequest(s, f)
  const input = yield* SessionInput.find(s.db, f.messageID)
  if (
    !input ||
    input.promotedSeq === undefined ||
    !SessionInput.equivalent(input, {
      sessionID: f.parent.id,
      prompt: Prompt.make({ text: f.body }),
      delivery: "queue",
    })
  )
    return yield* refuse("Exact promoted Board frame input missing")
  const messages = (yield* s.store.entries(f.parent.id)).map((r) => r.message)
  const ownerInput = messages.find((m) => m.id === f.messageID)
  if (!ownerInput || ownerInput.type !== "user" || ownerInput.text !== f.body)
    return yield* refuse("Promoted Board frame differs")
  const reply = TaskTool.completedReply(messages, f.messageID)
  if (!reply || reply.agent !== "maestro" || !same(reply.model, f.model))
    return yield* refuse("Exact completed authority reply required")
  const text = reply.content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n")
  const raw = UpstreamResult.taggedBlock(text, "board-admission")
  if (!raw) return yield* refuse("Unique terminal Board assessment required")
  const assessment = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(IntentAssessment))(raw, {
    onExcessProperty: "error",
  }).pipe(Effect.mapError(() => refuse("Malformed Board assessment")))
  const decision = decideAdmission(assessment)
  const wanted = Schema.decodeUnknownSync(MaestroEvent.Admission.BoardDecided.data)({
    sessionID: f.parent.id,
    messageID: f.messageID,
    methodVersion: MaestroAdmissionTools.methodVersion,
    outcome: decision.outcome,
    ...(decision.outcome === "CLARIFY" ? { reason: decision.reason } : {}),
    assessment,
    boardProjectID: f.event.projectID,
    issueID: f.event.issueID,
    captureActivityID: f.captureActivityID,
    dispatchEventID: eventID,
    replyID: reply.id,
    intentionHash: f.intentionHash,
  })
  return { id: f.receiptID, wanted }
})
export const readRecorded=Effect.fn('BoardNativeAdmission.readRecorded')(function*(s:Reader,eventID:string){
 const prior=yield* row(s.db,receiptID(eventID));if(!prior)return undefined
 const observed=yield* observe(s,eventID)
 if(prior.type!==EventV2.versionedType(MaestroEvent.Admission.BoardDecided.type,1)||prior.aggregate_id!==observed.wanted.sessionID||!same(prior.data,observed.wanted))return yield* refuse('Conflicting Board admission receipt')
 return {id:observed.id,record:observed.wanted}
})
/** Only accepts actual recorded, complete authority assessment. Never a caller-supplied outcome. */
export const settle = Effect.fn("BoardNativeAdmission.settle")(function* (s: Writer, eventID: string, before:Effect.Effect<void>=Effect.void) {
  const { route,f } = yield* current(s, eventID)
  const observed = yield* observe(s, eventID)
  return yield* s.events.transact(
    Effect.gen(function* () {
      yield* route.guard
      yield* before
      const now=yield* current(s,eventID);yield* now.route.guard
      if(!same(now.f.parent.location,f.parent.location)||now.f.messageID!==f.messageID||now.f.body!==f.body||!same(now.f.model,f.model))return yield* refuse('Current Board authority placement changed')
      const again = yield* observe(s, eventID)
      if (!same(observed, again)) return yield* refuse("Authority assessment changed")
      const prior = yield* row(s.db, observed.id)
      if (prior) {
        if (
          prior.aggregate_id !== observed.wanted.sessionID ||
          prior.type !== EventV2.versionedType(MaestroEvent.Admission.BoardDecided.type, 1) ||
          !same(prior.data, observed.wanted)
        )
          return yield* refuse("Conflicting Board admission receipt")
        return { id: observed.id, record: observed.wanted }
      }
      const written = yield* s.events.publish(MaestroEvent.Admission.BoardDecided, observed.wanted, { id: observed.id })
      return { id: written.id, record: written.data }
    }),
  )
})
/** Historical source verification, no dispatch, no new authority. */
export const verify = Effect.fn("BoardNativeAdmission.verify")(function* (
  s: Reader,
  eventID: string,
  requestedID?: string,
) {
  const observed = yield* observe(s, eventID)
  if (requestedID !== undefined && requestedID !== observed.id) return yield* refuse("Wrong Board admission reference")
  const prior = yield* row(s.db, observed.id)
  if (
    !prior ||
    prior.type !== EventV2.versionedType(MaestroEvent.Admission.BoardDecided.type, 1) ||
    prior.aggregate_id !== observed.wanted.sessionID ||
    !same(prior.data, observed.wanted) ||
    observed.wanted.outcome !== "READY_TO_DRAFT"
  )
    return yield* refuse("Exact READY_TO_DRAFT Board receipt missing")
  return { id: observed.id, record: observed.wanted }
})

export const inspectPreparation=Effect.fn("BoardNativeAdmission.inspectPreparation")(function*(s:Writer,eventID:string){
 const {route,f}=yield* current(s,eventID);yield* route.guard
 const request=yield* row(s.db,BoardNative.frameRequestID(f.messageID));const input=yield* SessionInput.find(s.db,f.messageID);const decision=yield* row(s.db,f.receiptID)
 if(!request){if(input||decision)return yield* refuse("Frame input/decision without original durable request");return {inputID:null,status:"not-prepared" as const,outcome:null}}
 yield* checkRequest(s,f)
 if(!input){if(decision)return yield* refuse("Frame decision without original input");return {inputID:null,status:"request-recorded" as const,outcome:null}}
 if(!SessionInput.equivalent(input,{sessionID:f.parent.id,prompt:Prompt.make({text:f.body}),delivery:"queue"}))return yield* refuse("Original authority input differs")
 const stored=yield* s.db.select().from(SessionInputTable).where(eq(SessionInputTable.id,f.messageID)).get().pipe(Effect.orDie);if(!stored||stored.wake_requested)return yield* refuse("Authority input unexpectedly scheduled")
 let outcome:(typeof MaestroEvent.Admission.BoardDecided.data.Type)["outcome"]|null=null
 let clarification:BoardSchema.NativeAdmissionClarification|undefined
 if(decision){
  const observed=yield* observe(s,eventID);if(decision.aggregate_id!==observed.wanted.sessionID||decision.type!==EventV2.versionedType(MaestroEvent.Admission.BoardDecided.type,1)||!same(decision.data,observed.wanted))return yield* refuse("Conflicting Board admission receipt");outcome=observed.wanted.outcome
  if(outcome==='CLARIFY'){
   const {reason,assessment}=observed.wanted
   if(!reason||!assessment)return yield* refuse("Exact retained clarification assessment missing")
   clarification={receiptID:observed.id,reason,explanation:assessment.reason,unknowns:assessment.unknowns}
  }
 }
 return {inputID:f.messageID,status:input.promotedSeq===undefined?"queued" as const:"promoted" as const,outcome,...(clarification?{clarification}:{})}
})

export const runAuthority = Effect.fn("BoardNativeAdmission.runAuthority")(function* (
  s: Writer & { readonly sessions: SessionV2.Interface; readonly execution: SessionExecution.Interface },
  eventID: string,
  transport?:Effect.Effect<void,import('@orchestra/core/relay-workflow-binding').RelayWorkflowBinding.Held>,
) {
  if(transport)yield* transport.pipe(Effect.mapError(e=>refuse(e.reason)))
  const staged = yield* stageAuthority(s, eventID)
  const prior = yield* settle(s, eventID).pipe(Effect.option)
  if (Option.isSome(prior)) return prior.value
  const { f } = yield* current(s, eventID)
  const run = yield* s.execution
    .exclusive(
      f.parent.id,
      s.execution.withRunner(f.parent.id, (runner) =>
        BoardPlanningSession.withFrameRun(
          s.db,
          f.parent.id,
          staged.messageID,
          runner.run({ sessionID: f.parent.id, force: false }),
          transport,
        ),
      ),
      { discardPending: false },
    )
    .pipe(Effect.mapError((e) => refuse(String(e))))
  if (Option.isNone(run)) return yield* refuse("Authority session busy")
  return yield* settle(s, eventID)
})

export const originForDispatch=Effect.fn("BoardNativeAdmission.originForDispatch")(function*(s:Reader,eventID:string){
  const r=yield* row(s.db,eventID)
  if(!r||r.type!==EventV2.versionedType(BoardSchema.Event.NativeEvent.type,1))return yield* refuse("Missing planning dispatch")
  const e=Schema.decodeUnknownSync(BoardSchema.Event.NativeEvent.data)(r.data)
  if(r.aggregate_id!=="board-native:"+e.projectID||e.aggregateID!==r.aggregate_id)return yield* refuse("Planning dispatch scope mismatch")
  const history=yield* BoardNative.readJournalEntries(s.db,e.projectID,r.seq)
  const at=BoardNative.projectedStates(history).get(e.issueID),id=at?.bindings.archie
  if(!at||!id||!BoardNative.isPlanningSession(id)||at.reservedSeats.archie?.sessionID!==id||at.column!=="archie-plan"||at.revision!==e.revision)return yield* refuse("Retained planning dispatch required")
  const ds=BoardNative.planningDispatches(history,e.issueID,id)
  if(ds[0]?.kind!=="bind"||ds.filter(d=>d.kind==="bind").length!==1||ds.at(-1)?.eventID!==eventID)return yield* refuse("Unapproved planning continuation")
  return ds[0]!.eventID
})
export const verifyForDispatch=Effect.fn("BoardNativeAdmission.verifyForDispatch")(function*(s:Reader,eventID:string,requestedID?:string){
  const original=yield* originForDispatch(s,eventID)
  return yield* verify(s,original,requestedID)
})

/** Historical allocation, independent from current admission or mandate. */
export const metricFrame = Effect.fn("BoardNativeAdmission.metricFrame")(function* (s: Reader, eventID: string) {
  const f = yield* frame(s, eventID)
  const request = yield* row(s.db, BoardNative.frameRequestID(f.messageID))
  const input = yield* SessionInput.find(s.db, f.messageID)
  if (!request) {
    if (input) return yield* refuse("Board frame input without request")
    return null
  }
  yield* checkRequest(s, f)
  if (!input) return null
  if (!SessionInput.equivalent(input, {sessionID: f.parent.id, prompt: Prompt.make({text: f.body}), delivery: "queue"}))
    return yield* refuse("Exact metric frame input differs")
  if (input.promotedSeq === undefined) return null
  const M = SessionMessageTable
  const u = yield* s.db.select({sessionID: M.session_id, type: M.type, seq: M.seq, text: sql<string | null>`json_extract(${M.data},'$.text')`}).from(M).where(eq(M.id, f.messageID)).get().pipe(Effect.orDie)
  if (!u || u.type !== "user" || u.sessionID !== f.parent.id || u.seq !== input.promotedSeq || u.text !== f.body)
    return yield* refuse("Exact promoted metric frame differs")
  const next = yield* s.db.select({seq: M.seq}).from(M).where(and(eq(M.session_id, f.parent.id), eq(M.type, "user"), gt(M.seq, u.seq))).orderBy(asc(M.seq)).limit(1).get().pipe(Effect.orDie)
  return {sessionID: f.parent.id, issueID: f.event.issueID, fromSeq: u.seq, toSeq: next?.seq ?? null}
})
