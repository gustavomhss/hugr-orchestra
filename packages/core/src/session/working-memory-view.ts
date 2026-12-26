export * as WorkingMemoryView from "./working-memory-view"

import { sql } from "drizzle-orm"
import { Effect, Option, Schema } from "effect"
import { isDeepStrictEqual } from "node:util"
import { SessionMessage } from "./message"
import { deletedTypedByRevert, pointer, type Pointer } from "./working-memory-anchor"
import { workingMemoryMalformedSequenceIndex, workingMemoryMalformedSequencePredicate } from "./working-memory-fence"
import { boundedRows, locator, RAW_LIMITS, MARKER_LIMITS, refused, safeInteger, signed, utf8Bytes, type Db } from "./working-memory-rows"

// Scalar marker identity only on ordinary turns. The optional native strategy
// independently verifies the full actual checkpoint on its bounded cache miss.
type MarkerRow = { id: string; seq: number; valid: number; working: string | null; owner: string | null; cut: number | null;
  ownerSeq: number | null; artifactSession: string | null; inputID: string | null }
type TerminalRow = MarkerRow & { type: string; messageID: string | null; sessionID: string | null }
export type Fence = { readonly revision: number; readonly pointer: Pointer | undefined }
export type Marker = { readonly kind: "none" } | { readonly kind: "legacy"; readonly seq: number; readonly messageID: string } |
  { readonly kind: "inactive"; readonly seq: number; readonly messageID: string; readonly fence: Fence } |
  { readonly kind: "bound"; readonly seq: number; readonly messageID: string; readonly fence: Fence & { readonly pointer: Pointer } }

const validJSON = sql`case when length(cast(data as blob)) <= ${MARKER_LIMITS.bytes} then json_valid(data) else 0 end`
const json = (path: string) => sql`case when ${validJSON} then json_extract(data, ${"$." + path}) end`
const small = (value: ReturnType<typeof sql>) => sql`case when length(cast(${value} as blob)) <= 160 then ${value} end`
const markerColumns = sql`${small(sql`id`)} as id, ${safeInteger(sql`seq`)} as seq, ${validJSON} as valid,
  case when ${validJSON} then json_type(data,'$.workingMemory') end as working,
  ${small(json("workingMemory.artifact.owner.messageID"))} as owner,
  ${safeInteger(json("workingMemory.artifact.boundary.seq"))} as cut,
  ${safeInteger(json("workingMemory.artifact.owner.seq"))} as ownerSeq,
  ${small(json("workingMemory.artifact.sessionID"))} as artifactSession,
  ${small(json("workingMemory.artifact.inputID"))} as inputID`
const terminalColumns = sql`${markerColumns}, ${small(sql`type`)} as type,
  ${small(json("messageID"))} as messageID, ${small(json("sessionID"))} as sessionID`
const terminal = (db: Db, sessionID: string, at?: number) => db.get<TerminalRow>(sql`
  select ${terminalColumns} from event indexed by event_aggregate_type_seq_idx where aggregate_id = ${sessionID} and type glob 'session.next.compaction.ended.*'
  ${at === undefined ? sql`` : sql`and seq = ${at}`} order by seq desc limit 1`).pipe(Effect.orDie)

// Model-facing classification is separate from the durable/UI transcript.
// A stripped typed projection or an unbound typed event never becomes legacy.
export const classify = Effect.fnUntraced(function* (db: Db, sessionID: string) {
  const row = yield* db.get<MarkerRow>(sql`select ${markerColumns} from session_message where session_id = ${sessionID}
    and type = 'compaction' order by seq desc limit 1`).pipe(Effect.orDie)
  const latest = yield* terminal(db, sessionID)
  const fence = yield* pointer(db, sessionID)
  if (row && (!locator(row.id) || !signed(row.seq) || row.valid !== 1) ||
    latest && (!locator(latest.id) || !signed(latest.seq) || latest.seq < 0 || latest.valid !== 1 ||
      !locator(latest.messageID) || latest.sessionID !== sessionID || latest.type !== "session.next.compaction.ended.1" && latest.type !== "session.next.compaction.ended.2"))
    return yield* refused("invalid-anchor")
  if (latest?.type === "session.next.compaction.ended.1") {
    const typed = yield* db.get<TerminalRow>(sql`select ${terminalColumns} from event indexed by event_aggregate_type_seq_idx where aggregate_id = ${sessionID}
      and type = 'session.next.compaction.ended.2' order by seq desc limit 1`).pipe(Effect.orDie)
    if (typed) {
      if (!locator(typed.id) || !signed(typed.seq) || fence.pointer) return yield* refused("invalid-anchor")
      const removed = yield* deletedTypedByRevert(db, sessionID, typed)
      if (!removed) return yield* refused("invalid-anchor")
      return { ...removed, fence } as const satisfies Marker
    }
  }
  if (latest?.type === "session.next.compaction.ended.2" && (!row || row.seq < latest.seq)) {
    if (fence.pointer) return yield* refused("invalid-anchor")
    const removed = yield* deletedTypedByRevert(db, sessionID, latest)
    if (!removed) return yield* refused("invalid-anchor")
    return { ...removed, fence } as const satisfies Marker
  }
  if (!row) {
    if (fence.pointer) return yield* refused("invalid-anchor")
    // A removed plain marker keeps its pre-Rivet legacy behavior.
    return { kind: "none" } as const satisfies Marker
  }
  if (row.seq < 0) {
    if (fence.pointer) return yield* refused("invalid-anchor")
    return row.working === null ? { kind: "legacy", seq: row.seq, messageID: row.id } as const satisfies Marker
      : { kind: "inactive", seq: row.seq, messageID: row.id, fence } as const satisfies Marker
  }
  const stored = latest?.seq === row.seq ? latest : yield* terminal(db, sessionID, row.seq)
  if (!stored || !locator(stored.id) || stored.valid !== 1 || stored.messageID !== row.id || stored.sessionID !== sessionID || stored.seq !== row.seq)
    return yield* refused("invalid-anchor")
  if (stored.type === "session.next.compaction.ended.1") {
    if (row.working !== null || stored.working !== null || fence.pointer) return yield* refused("invalid-anchor")
    const exact = yield* db.get<{ matches: number }>(sql`select case when
      json_valid(m.data) and json_valid(e.data) then
        json_extract(e.data,'$.text') = json_extract(m.data,'$.summary')
        and json_extract(e.data,'$.recent') = json_extract(m.data,'$.recent')
        and json_extract(e.data,'$.reason') = json_extract(m.data,'$.reason')
        and json_extract(e.data,'$.timestamp') = json_extract(m.data,'$.time.created') else 0 end as matches
      from session_message m join event e on e.aggregate_id = m.session_id and e.seq = m.seq
      where m.session_id = ${sessionID} and m.id = ${row.id} and e.id = ${stored.id}`).pipe(Effect.orDie)
    if (exact?.matches !== 1) return yield* refused("invalid-anchor")
    return { kind: "legacy", seq: row.seq, messageID: row.id } as const satisfies Marker
  }
  if (stored.type !== "session.next.compaction.ended.2") return yield* refused("invalid-anchor")
  if (!fence.pointer) return { kind: "inactive", seq: row.seq, messageID: row.id, fence } as const satisfies Marker
  const p = fence.pointer
  if (p.eventID !== stored.id || p.messageID !== row.id || row.seq <= p.cutSeq || row.seq <= p.ownerSeq ||
    [row, stored].some((record) => record.working !== "object" || record.cut !== p.cutSeq || record.owner !== p.ownerMessageID ||
      record.ownerSeq !== p.ownerSeq || record.artifactSession !== sessionID || record.inputID !== p.ownerMessageID))
    return yield* refused("invalid-anchor")
  // A shape-only storage fixture with a user boundary is not a native model
  // projection. Actual native custody has an assistant row at the exact cut.
  const cut = yield* db.get<{ valid: number }>(sql`select exists(select 1 from session_message where session_id = ${sessionID}
    and seq = ${p.cutSeq} and type = 'assistant') as valid`).pipe(Effect.orDie)
  if (cut?.valid !== 1) return { kind: "inactive", seq: row.seq, messageID: row.id, fence } as const satisfies Marker
  return { kind: "bound", seq: row.seq, messageID: row.id, fence: { revision: fence.revision, pointer: p } } as const satisfies Marker
})

export type Owner = { readonly id: string; readonly seq: number }
export const currentOwner = Effect.fnUntraced(function* (db: Db, sessionID: string, allowPendingSteer = false) {
  const latest = yield* db.get<Owner>(sql`select ${small(sql`id`)} as id, ${safeInteger(sql`promoted_seq`)} as seq
    from session_input where session_id = ${sessionID} and promoted_seq is not null order by promoted_seq desc limit 1`).pipe(Effect.orDie)
  const user = yield* db.get<Owner>(sql`select ${small(sql`id`)} as id, ${safeInteger(sql`seq`)} as seq
    from session_message where session_id = ${sessionID} and type = 'user' order by seq desc limit 1`).pipe(Effect.orDie)
  const pending = yield* db.get<{ pending: number }>(sql`select exists(select 1 from session_input where session_id = ${sessionID}
    and promoted_seq is null and delivery = 'steer') as pending`).pipe(Effect.orDie)
  if (!latest || !locator(latest.id) || !signed(latest.seq) || latest.seq < 0 ||
    !isDeepStrictEqual(latest, user) || !allowPendingSteer && pending?.pending !== 0) return yield* refused("invalid-owner")
  return latest
})

type Raw = { readonly id: string; readonly sessionID: string; readonly seq: number; readonly type: string; readonly data: string }
const decode = Schema.decodeUnknownOption(SessionMessage.Message)
const columns = sql`id, session_id as sessionID, ${safeInteger(sql`seq`)} as seq, type, data`
const physical = sql`id, session_id, seq, type, data`
const rowBytes = sql`${utf8Bytes(sql`id`)} + ${utf8Bytes(sql`session_id`)} + ${utf8Bytes(sql`type`)} + ${utf8Bytes(sql`data`)}`

/** A bounded physical model/recovery window, independent of the old mutable-tail
 * cache. Branches are disjoint: indexed suffix, exact covered user, newer
 * privileged system updates. No compaction row, even a stripped .2, is lowered. */
export const window = Effect.fnUntraced(function* (db: Db, sessionID: string, baselineSeq: number,
  cut: number | null, owner?: Owner) {
  if (!signed(baselineSeq) || cut !== null && !signed(cut)) return yield* refused("invalid-request")
  const malformed = yield* db.get<{ found: number }>(sql`select exists(select 1 from session_message m indexed by
    ${sql.raw(workingMemoryMalformedSequenceIndex)} where m.session_id = ${sessionID}
    and ${sql.raw(workingMemoryMalformedSequencePredicate("m"))}) as found`).pipe(Effect.orDie)
  if (malformed?.found !== 0) return yield* refused("invalid-row")
  const suffix = sql`select ${physical} from session_message indexed by session_message_session_seq_idx
    where session_id = ${sessionID} ${cut === null ? sql`` : sql`and seq > ${cut}`}
    and type <> 'compaction' and (type <> 'system' or seq > ${baselineSeq})`
  const relation = cut === null ? sql`from (${suffix}) order by seq` : sql`from (${suffix}
    ${owner && owner.seq <= cut ? sql`union all select ${physical} from session_message
      where session_id = ${sessionID} and id = ${owner.id} and seq = ${owner.seq} and type = 'user'` : sql``}
    union all select ${physical} from session_message indexed by session_message_session_type_seq_idx
      where session_id = ${sessionID} and type = 'system' and seq > ${baselineSeq} and seq <= ${cut}) order by seq`
  const rows = yield* boundedRows<Raw>(db, columns, relation, rowBytes, RAW_LIMITS)
  const entries: { seq: number; message: SessionMessage.Message }[] = []
  for (const row of rows) {
    if (!locator(row.id) || row.sessionID !== sessionID || !signed(row.seq) || typeof row.data !== "string" ||
      entries.length && entries.at(-1)!.seq >= row.seq) return yield* refused("invalid-row")
    let value: unknown
    try { value = JSON.parse(row.data) } catch { return yield* refused("invalid-row") }
    if (!value || typeof value !== "object" || Array.isArray(value)) return yield* refused("invalid-row")
    const message = Option.getOrUndefined(decode({ ...value, id: row.id, type: row.type }))
    if (!message || message.type === "compaction") return yield* refused("invalid-row")
    entries.push({ seq: row.seq, message })
  }
  if (owner && !entries.some((entry) => entry.message.type === "user" && entry.message.id === owner.id && entry.seq === owner.seq))
    return yield* refused("invalid-owner")
  const through = Math.max(cut ?? Number.MIN_SAFE_INTEGER, entries.at(-1)?.seq ?? Number.MIN_SAFE_INTEGER)
  return { entries, rows, through }
})

export class Refused extends Error {
  constructor(readonly reason: string) { super("Working memory context refused: " + reason) }
}
