import { sql } from "drizzle-orm"
import { Effect, Schema } from "effect"
import { isDeepStrictEqual } from "node:util"
import { SessionWorkingMemory } from "@orchestra/schema/session-working-memory"
import { SessionEvent } from "./event"
import { MAX_REVISION } from "./working-memory-fence"
import { type Db, type Row, type ReadBudget, MARKER_LIMITS, ARTIFACT_LIMIT, RENDER_LIMIT, RAW_LIMITS, eventData, locator, messageByID, readEvents, refused, safeInteger, signed } from "./working-memory-rows"

export type Pointer = { readonly eventID: string; readonly messageID: string; readonly cutSeq: number;
  readonly ownerMessageID: string; readonly ownerSeq: number }
type PointerRow = { readonly [K in keyof Pointer]: Pointer[K] | null } & { readonly revision: number }

export const pointer = Effect.fnUntraced(function* (db: Db, sessionID: string) {
  if (!locator(sessionID)) return yield* refused("invalid-request")
  const row = yield* db.get<PointerRow>(sql`
    select case when length(cast(wm_event_id as blob)) > 160 then '' else wm_event_id end as eventID,
      case when length(cast(wm_message_id as blob)) > 160 then '' else wm_message_id end as messageID, ${safeInteger(sql`wm_cut_seq`)} as cutSeq,
      case when length(cast(wm_owner_message_id as blob)) > 160 then '' else wm_owner_message_id end as ownerMessageID,
      ${safeInteger(sql`wm_owner_seq`)} as ownerSeq, ${safeInteger(sql`wm_revision`)} as revision
      from session where id = ${sessionID}`).pipe(Effect.orDie)
  if (!row) return yield* refused("invalid-scope")
  if (!signed(row.revision) || row.revision < 0 || row.revision >= MAX_REVISION) return yield* refused("saturated")
  if ([row.eventID, row.messageID, row.cutSeq, row.ownerMessageID, row.ownerSeq].every((field) => field === null))
    return { revision: row.revision, pointer: undefined }
  if (!locator(row.eventID) || !locator(row.messageID) || !signed(row.cutSeq) ||
    !locator(row.ownerMessageID) || !signed(row.ownerSeq)) return yield* refused("invalid-anchor")
  return { revision: row.revision, pointer: { eventID: row.eventID, messageID: row.messageID, cutSeq: row.cutSeq,
    ownerMessageID: row.ownerMessageID, ownerSeq: row.ownerSeq } }
})

export type Bound = {
  readonly kind: "bound"
  readonly pointer: Pointer
  readonly row: Row
  readonly eventID: string
  readonly eventRaw: string
  readonly checkpoint: SessionWorkingMemory.Checkpoint
  readonly render: string
}
export type Anchor = Bound | { readonly kind: "none" } |
  { readonly kind: "legacy" | "inactive"; readonly messageID: string; readonly seq: number }

const encodeCheckpoint = Schema.encodeSync(SessionWorkingMemory.Checkpoint)
export function checkpointFits(checkpoint: SessionWorkingMemory.Checkpoint, render: string) {
  return Buffer.byteLength(JSON.stringify(encodeCheckpoint(checkpoint)), "utf8") <= ARTIFACT_LIMIT &&
    Buffer.byteLength(render, "utf8") <= RENDER_LIMIT
}

// A projected row or event wrapper alone never binds native authority. This reads the exact physical
// event and projection independently, and proves the shape/identity of the local custody record only.
export const physicalAnchor = Effect.fnUntraced(function* (db: Db, sessionID: string, wanted: Pointer, budget?: ReadBudget) {
  const row = yield* messageByID(db, sessionID, wanted.messageID, MARKER_LIMITS, budget)
  const events = yield* readEvents(db, sessionID, sql`id = ${wanted.eventID}`, MARKER_LIMITS, budget)
  const event = events[0]
  if (!event || event.type !== "session.next.compaction.ended.2" || row.decoded.type !== "compaction" ||
    row.seq !== event.seq || row.seq <= wanted.cutSeq || row.seq <= wanted.ownerSeq) return yield* refused("invalid-anchor")
  const data = eventData(SessionEvent.Compaction.EndedV2.data, event.data, true)
  const checkpoint = data?.workingMemory
  const projected = row.decoded.workingMemory
  if (!data || !checkpoint || !projected || data.sessionID !== sessionID || data.messageID !== row.id ||
    data.reason !== row.decoded.reason || data.text !== row.decoded.summary || data.recent !== "" || row.decoded.recent !== "" ||
    !isDeepStrictEqual(data.timestamp, row.decoded.time.created) ||
    !isDeepStrictEqual(encodeCheckpoint(checkpoint), encodeCheckpoint(projected)) ||
    checkpoint.artifact.sessionID !== sessionID || checkpoint.artifact.boundary.seq !== wanted.cutSeq ||
    checkpoint.artifact.owner.sessionID !== sessionID || checkpoint.artifact.inputID !== wanted.ownerMessageID ||
    checkpoint.artifact.owner.messageID !== wanted.ownerMessageID || checkpoint.artifact.owner.seq !== wanted.ownerSeq ||
    !checkpointFits(checkpoint, data.text)) return yield* refused("invalid-anchor")
  const boundary = yield* db.get<{ valid: number }>(sql`
    select exists(select 1 from session_message where session_id = ${sessionID} and id = ${checkpoint.artifact.boundary.messageID}
      and seq = ${wanted.cutSeq}) and exists(select 1 from session_message where session_id = ${sessionID}
      and id = ${wanted.ownerMessageID} and seq = ${wanted.ownerSeq} and type = 'user') as valid`).pipe(Effect.orDie)
  if (boundary?.valid !== 1) return yield* refused("invalid-anchor")
  return { kind: "bound", pointer: wanted, row, eventID: event.id, eventRaw: event.data, checkpoint, render: data.text } as const satisfies Bound
})

// A revert terminal deletes projections, not their durable events. Prove the
// exact deleted boundary from an actual message-creation event before allowing
// the typed marker to become inactive raw history. No inferred negative fork ID.
const originTypes = [
  "session.next.prompted.1", "session.next.step.started.1", "session.next.shell.started.1",
  "session.next.synthetic.1", "session.next.context.updated.1", "session.next.agent.switched.1",
  "session.next.model.switched.1", "session.next.compaction.ended.1", "session.next.compaction.ended.2",
] as const
export const deletedTypedByRevert = Effect.fnUntraced(function* (db: Db, sessionID: string,
  terminal: { id: string; seq: number }, budget: ReadBudget = { ...RAW_LIMITS }) {
  const physical = yield* readEvents(db, sessionID, sql`id = ${terminal.id}`, MARKER_LIMITS, budget)
  const event = physical[0]
  const typed = event?.type === "session.next.compaction.ended.2" && event.seq === terminal.seq
    ? eventData(SessionEvent.Compaction.EndedV2.data, event.data, true) : undefined
  if (!typed || typed.sessionID !== sessionID || !typed.workingMemory) return
  const marker = yield* db.get<{ present: number }>(sql`select exists(select 1 from session_message
    where session_id = ${sessionID} and (id = ${typed.messageID} or seq = ${terminal.seq})) as present`).pipe(Effect.orDie)
  if (marker?.present !== 0) return
  const reverts = yield* readEvents(db, sessionID, sql`type glob 'session.next.revert.committed.*' and seq > ${terminal.seq}`,
    { rows: 256, bytes: 256 * 1024 }, budget)
  for (const reverted of reverts) {
    const data = reverted.type === "session.next.revert.committed.1" ? eventData(SessionEvent.RevertEvent.Committed.data, reverted.data, true) : undefined
    if (!data || data.sessionID !== sessionID) return
    const origins = yield* readEvents(db, sessionID, sql`type in (${sql.join(originTypes.map((type) => sql`${type}`), sql`,`)})
      and case when json_valid(data) then case when type = 'session.next.step.started.1'
        then json_extract(data,'$.assistantMessageID') else json_extract(data,'$.messageID') end end = ${data.messageID}`,
      { rows: 1, bytes: 8 * 1024 * 1024 }, budget)
    const origin = origins[0]
    if (!origin || origin.seq > terminal.seq) continue
    // The exact native creation schema must identify this boundary.
    const verified = origin.type === "session.next.step.started.1"
      ? eventData(SessionEvent.Step.Started.data, origin.data, true)
      : origin.type === "session.next.prompted.1" ? eventData(SessionEvent.Prompted.data, origin.data, true)
      : origin.type === "session.next.shell.started.1" ? eventData(SessionEvent.Shell.Started.data, origin.data, true)
      : origin.type === "session.next.synthetic.1" ? eventData(SessionEvent.Synthetic.data, origin.data, true)
      : origin.type === "session.next.context.updated.1" ? eventData(SessionEvent.ContextUpdated.data, origin.data, true)
      : origin.type === "session.next.agent.switched.1" ? eventData(SessionEvent.AgentSwitched.data, origin.data, true)
      : origin.type === "session.next.model.switched.1" ? eventData(SessionEvent.ModelSwitched.data, origin.data, true)
      : origin.type === "session.next.compaction.ended.1" ? eventData(SessionEvent.Compaction.Ended.data, origin.data, true)
      : eventData(SessionEvent.Compaction.EndedV2.data, origin.data, true)
    if (!verified || verified.sessionID !== sessionID ||
      ("assistantMessageID" in verified ? verified.assistantMessageID : verified.messageID) !== data.messageID) continue
    const boundary = yield* db.get<{ present: number }>(sql`select exists(select 1 from session_message
      where session_id = ${sessionID} and (id = ${data.messageID} or seq = ${origin.seq})) as present`).pipe(Effect.orDie)
    if (boundary?.present === 0) return { kind: "inactive", messageID: typed.messageID, seq: terminal.seq } as const
  }
})

export const anchorState = Effect.fnUntraced(function* (db: Db, sessionID: string, budget?: ReadBudget) {
  const local = yield* pointer(db, sessionID)
  const marker = yield* db.get<{ id: string | null; seq: number }>(sql`
    select case when length(cast(id as blob)) <= 160 then id else null end as id, ${safeInteger(sql`seq`)} as seq
      from session_message where session_id = ${sessionID} and type = 'compaction' order by session_message.seq desc limit 1`).pipe(Effect.orDie)
  const terminal = yield* db.get<{ id: string | null; seq: number }>(sql`
    select case when length(cast(id as blob)) <= 160 then id else null end as id, ${safeInteger(sql`seq`)} as seq
      from event where aggregate_id = ${sessionID} and type glob 'session.next.compaction.ended.*' order by event.seq desc limit 1`).pipe(Effect.orDie)
  if (terminal && (!locator(terminal.id) || !signed(terminal.seq) || terminal.seq < 0)) return yield* refused("invalid-anchor")
  if (terminal && marker && marker.seq === terminal.seq) {
    const previousTyped = yield* db.get<{ id: string | null; seq: number }>(sql`
      select case when length(cast(id as blob)) <= 160 then id else null end as id, ${safeInteger(sql`seq`)} as seq
      from event where aggregate_id = ${sessionID} and type = 'session.next.compaction.ended.2'
      order by seq desc limit 1`).pipe(Effect.orDie)
    if (previousTyped && previousTyped.seq < terminal.seq) {
      if (local.pointer || !locator(previousTyped.id) || !signed(previousTyped.seq)) return yield* refused("invalid-anchor")
      const restored = yield* deletedTypedByRevert(db, sessionID, { id: previousTyped.id, seq: previousTyped.seq }, budget)
      if (!restored) return yield* refused("invalid-anchor")
      return { revision: local.revision, anchor: restored satisfies Anchor }
    }
  }
  if (terminal && (!marker || terminal.seq > marker.seq)) {
    if (local.pointer || !locator(terminal.id)) return yield* refused("invalid-anchor")
    const reverted = yield* deletedTypedByRevert(db, sessionID, { id: terminal.id, seq: terminal.seq }, budget)
    if (reverted) return { revision: local.revision, anchor: reverted satisfies Anchor }
    return yield* refused("invalid-anchor")
  }
  if (!marker) {
    if (local.pointer || terminal) return yield* refused("invalid-anchor")
    return { revision: local.revision, anchor: { kind: "none" } as const satisfies Anchor }
  }
  if (!locator(marker.id) || !signed(marker.seq) || terminal && terminal.seq > marker.seq) return yield* refused("invalid-anchor")
  if (local.pointer) {
    if (local.pointer.messageID !== marker.id || terminal?.id !== local.pointer.eventID) return yield* refused("invalid-anchor")
    return { revision: local.revision, anchor: yield* physicalAnchor(db, sessionID, local.pointer, budget) }
  }
  const row = yield* messageByID(db, sessionID, marker.id, MARKER_LIMITS, budget)
  if (row.decoded.type !== "compaction" || row.seq !== marker.seq) return yield* refused("invalid-anchor")
  if (row.seq < 0) {
    // Explicit negative fork/import compatibility; an intact typed copy or local-only marker remains inactive.
    const kind = row.decoded.workingMemory === undefined ? "legacy" : "inactive"
    return { revision: local.revision, anchor: { kind, messageID: row.id, seq: row.seq } as const satisfies Anchor }
  }
  if (!terminal || !locator(terminal.id) || terminal.seq !== row.seq) return yield* refused("invalid-anchor")
  const events = yield* readEvents(db, sessionID, sql`id = ${terminal.id}`, MARKER_LIMITS, budget)
  const event = events[0]
  if (!event || event.seq !== row.seq || event.type !== "session.next.compaction.ended.1" && event.type !== "session.next.compaction.ended.2")
    return yield* refused("invalid-anchor")
  const plain = event.type === "session.next.compaction.ended.1"
  const data = plain ? eventData(SessionEvent.Compaction.Ended.data, event.data, true)
    : eventData(SessionEvent.Compaction.EndedV2.data, event.data, true)
  if (!data || data.sessionID !== sessionID || data.messageID !== row.id || data.reason !== row.decoded.reason ||
    data.text !== row.decoded.summary || data.recent !== row.decoded.recent ||
    !isDeepStrictEqual(data.timestamp, row.decoded.time.created) ||
    plain && row.decoded.workingMemory !== undefined) return yield* refused("invalid-anchor")
  // Version, not absence of a projected wrapper, decides legacy compatibility. A v2 record
  // with the wrapper deleted from its projection can never silently become an old summary.
  const kind = plain ? "legacy" : "inactive"
  return { revision: local.revision, anchor: { kind, messageID: row.id, seq: row.seq } as const satisfies Anchor }
})
