import { sql, type SQL } from "drizzle-orm"
import { Effect, Schema, Option } from "effect"
import type { Database } from "../database/database"
import { SessionMessage } from "./message"
import { workingMemoryMalformedSequenceIndex, workingMemoryMalformedSequencePredicate } from "./working-memory-fence"

export type Db = Database.Query
export type Limits = { readonly rows: number; readonly bytes: number }
/** One read-only operation's shared pre-materialization budget, never persisted. */
export type ReadBudget = {
  rows: number
  bytes: number
  /** Ephemeral provenance: a valid local transfer did not fit the shared remainder. */
  exhausted?: true
}
export const RAW_LIMITS: Limits = { rows: 8192, bytes: 32 * 1024 * 1024 }
export const ARTIFACT_LIMIT = 2 * 1024 * 1024
export const RENDER_LIMIT = 1024 * 1024
export const MARKER_LIMITS: Limits = { rows: 1, bytes: ARTIFACT_LIMIT + RENDER_LIMIT + 128 * 1024 }

export class Refusal extends Schema.TaggedErrorClass<Refusal>()("SessionWorkingMemoryHost.Refusal", {
  reason: Schema.Literals(["invalid-request", "limit-exceeded", "missing-row", "invalid-row", "invalid-owner", "invalid-tool",
    "invalid-scope", "invalid-anchor", "stale-capture", "unbound-transaction", "invalid-checkpoint", "saturated"]),
}) {}
export const refused = (reason: Refusal["reason"]) => Effect.fail(new Refusal({ reason }))

export const signed = (seq: unknown): seq is number => typeof seq === "number" && Number.isSafeInteger(seq)
export const locator = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_.:-]{1,160}(?![\s\S])/.test(id)
const validLimits = (limits: Limits) => signed(limits.rows) && limits.rows > 0 && limits.rows <= RAW_LIMITS.rows &&
  signed(limits.bytes) && limits.bytes > 0 && limits.bytes <= RAW_LIMITS.bytes

export const utf8Bytes = (column: SQL) => sql`coalesce(length(cast(${column} as blob)),0)`
// SQLite INTEGER affinity still permits TEXT/BLOB/REAL columns. Preserve SQL NULL as null,
// but never transfer the unbounded malformed value; a small sentinel is rejected by signed().
export const integerValid = (column: SQL) => sql`typeof(${column}) = 'integer' and ${column} between -9007199254740991 and 9007199254740991`
export const safeInteger = (column: SQL) => sql`case when ${column} is null then null when ${integerValid(column)} then ${column} else '' end`


// Caller holds a SQLite transaction across preflight and materialization. No LIMIT-based truncation:
// preflight measures every selected physical record; a cap produces a typed refusal rather than a partial success.
export const boundedRows = Effect.fnUntraced(function* <A>(db: Db, columns: SQL, relation: SQL, byteCount: SQL, limits: Limits, budget?: ReadBudget) {
  if (!validLimits(limits)) return yield* refused("invalid-request")
  const measured = yield* db.get<{ rows: number; bytes: number }>(sql`select count(*) as rows, total(${byteCount}) as bytes ${relation}`).pipe(Effect.orDie)
  if (!measured || !signed(measured.rows) || measured.rows < 0 || !signed(measured.bytes) || measured.bytes < 0 ||
    measured.rows > limits.rows || measured.bytes > limits.bytes) return yield* refused("limit-exceeded")
  if (budget) {
    // A duplicate/malformed fixed local receipt is not shared capacity
    // exhaustion. Fixed query limits and actual measurement were checked
    // above, before this provenance can ever be set.
    if (!signed(budget.rows) || !signed(budget.bytes) || budget.rows < 0 || budget.bytes < 0)
      return yield* refused("limit-exceeded")
    if (measured.rows > budget.rows || measured.bytes > budget.bytes) {
      budget.exhausted = true
      return yield* refused("limit-exceeded")
    }
    budget.rows -= measured.rows
    budget.bytes -= measured.bytes
  }
  const rows = yield* db.all<A>(sql`select ${columns} ${relation}`).pipe(Effect.orDie)
  return rows.length === measured.rows ? rows : yield* refused("stale-capture")
})

type Raw = { readonly id: string; readonly sessionID: string; readonly seq: number; readonly type: string; readonly data: string }
export type Row = Raw & { readonly decoded: SessionMessage.Message }
export type Locator = { readonly id: string; readonly seq: number }
export type Range = { readonly after: number | null; readonly through: number; readonly limits: Limits }
const columns = sql`id, session_id as sessionID, ${safeInteger(sql`seq`)} as seq, type, data`
const rowBytes = sql`${utf8Bytes(sql`id`)} + ${utf8Bytes(sql`session_id`)} + ${utf8Bytes(sql`type`)} + ${utf8Bytes(sql`data`)}`
const jsonRecord = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)))
const decodeMessage = Schema.decodeUnknownOption(SessionMessage.Message)

function decodeRow(row: Raw, sessionID: string) {
  if (!locator(row.id) || row.sessionID !== sessionID || !signed(row.seq) || typeof row.data !== "string") return
  const raw = Option.getOrUndefined(jsonRecord(row.data))
  if (!raw) return
  const decoded = Option.getOrUndefined(decodeMessage({ ...raw, id: row.id, type: row.type }))
  return decoded ? { ...row, decoded } : undefined
}

function readMessages(db: Db, sessionID: string, relation: SQL, limits: Limits, budget?: ReadBudget) {
  return Effect.gen(function* () {
    const rows = yield* boundedRows<Raw>(db, columns, relation, rowBytes, limits, budget)
    const result: Row[] = []
    for (const row of rows) {
      const decoded = decodeRow(row, sessionID)
      if (!decoded || (result.at(-1)?.seq ?? Number.MIN_SAFE_INTEGER - 1) >= decoded.seq) return yield* refused("invalid-row")
      result.push(decoded)
    }
    return result
  })
}

const requireSession = Effect.fnUntraced(function* (db: Db, id: string) {
  const found = yield* db.get<{ present: number }>(sql`select exists(select 1 from session where id = ${id}) as present`).pipe(Effect.orDie)
  if (found?.present !== 1) return yield* refused("invalid-scope")
})

export const rangeRows = Effect.fnUntraced(function* (db: Db, sessionID: string, range: Range, budget?: ReadBudget) {
  if (!locator(sessionID) || !signed(range.through) ||
    range.after !== null && (!signed(range.after) || range.after >= range.through)) return yield* refused("invalid-request")
  yield* requireSession(db, sessionID)
  const malformed = yield* db.get<{ found: number }>(sql`select exists(
    select 1 from session_message m indexed by ${sql.raw(workingMemoryMalformedSequenceIndex)}
      where m.session_id = ${sessionID} and ${sql.raw(workingMemoryMalformedSequencePredicate("m"))}) as found`).pipe(Effect.orDie)
  if (malformed?.found !== 0) return yield* refused("invalid-row")
  const after = range.after === null ? sql`` : sql`and seq > ${range.after}`
  return yield* readMessages(db, sessionID,
    sql`from session_message indexed by session_message_session_seq_idx where session_id = ${sessionID} and
      seq <= ${range.through} ${after} order by session_message.seq`, range.limits, budget)
})

export const retainedRows = Effect.fnUntraced(function* (db: Db, sessionID: string, locators: readonly Locator[], limits: Limits, budget?: ReadBudget) {
  if (!locator(sessionID) || !validLimits(limits) || locators.length > RAW_LIMITS.rows ||
    locators.some((loc) => !locator(loc.id) || !signed(loc.seq))) return yield* refused("invalid-request")
  yield* requireSession(db, sessionID)
  const unique = new Map<string, number>()
  for (const loc of locators) {
    if (unique.has(loc.id) && unique.get(loc.id) !== loc.seq) return yield* refused("invalid-request")
    unique.set(loc.id, loc.seq)
  }
  if (unique.size > limits.rows) return yield* refused("limit-exceeded")
  if (!unique.size) return []
  // Bounded chunks avoid SQLite host-parameter limits on older drivers. No materialization
  // occurs until the complete deduplicated locator set has passed the byte/row budget.
  const relations: SQL[] = []
  const ids = [...unique.keys()]
  for (let offset = 0; offset < ids.length; offset += 256) {
    const chunk = ids.slice(offset, offset + 256)
    relations.push(sql`from session_message where session_id = ${sessionID} and id in (${sql.join(chunk.map((id) => sql`${id}`), sql`,`)})`)
  }
  let rows = 0, bytes = 0
  for (const relation of relations) {
    const measured = yield* db.get<{ rows: number; bytes: number }>(sql`select count(*) as rows, total(${rowBytes}) as bytes ${relation}`).pipe(Effect.orDie)
    if (!measured || !signed(measured.rows) || !signed(measured.bytes) || measured.rows < 0 || measured.bytes < 0)
      return yield* refused("invalid-row")
    rows += measured.rows
    bytes += measured.bytes
    if (rows > limits.rows || bytes > limits.bytes) return yield* refused("limit-exceeded")
  }
  if (rows !== unique.size) return yield* refused("missing-row")
  if (budget) {
    if (!signed(budget.rows) || !signed(budget.bytes) || budget.rows < 0 || budget.bytes < 0)
      return yield* refused("limit-exceeded")
    if (rows > budget.rows || bytes > budget.bytes) {
      budget.exhausted = true
      return yield* refused("limit-exceeded")
    }
  }
  const result: Row[] = []
  for (const relation of relations) result.push(...yield* readMessages(db, sessionID, sql`${relation} order by seq`, limits, budget))
  result.sort((a, b) => a.seq - b.seq)
  if (result.length !== unique.size || result.some((row, index) => unique.get(row.id) !== row.seq ||
    index > 0 && result[index - 1].seq >= row.seq)) return yield* refused("missing-row")
  return result
})

export const messageByID = Effect.fnUntraced(function* (db: Db, sessionID: string, id: string, limits: Limits = MARKER_LIMITS, budget?: ReadBudget) {
  if (!locator(sessionID) || !locator(id)) return yield* refused("invalid-request")
  const rows = yield* readMessages(db, sessionID, sql`from session_message where session_id = ${sessionID} and id = ${id}`, limits, budget)
  return rows[0] ?? (yield* refused("missing-row"))
})

type RawEvent = { readonly id: string; readonly sessionID: string; readonly seq: number; readonly type: string; readonly data: string }
const eventBytes = sql`${utf8Bytes(sql`id`)} + ${utf8Bytes(sql`aggregate_id`)} + ${utf8Bytes(sql`type`)} + ${utf8Bytes(sql`data`)}`
export const readEvents = Effect.fnUntraced(function* (db: Db, sessionID: string, where: SQL, limits: Limits, budget?: ReadBudget) {
  if (!locator(sessionID)) return yield* refused("invalid-request")
  const rows = yield* boundedRows<RawEvent>(db, sql`id, aggregate_id as sessionID, ${safeInteger(sql`seq`)} as seq, type, data`,
    sql`from event where aggregate_id = ${sessionID} and (${where}) order by event.seq`, eventBytes, limits, budget)
  if (rows.some((row) => !locator(row.id) || row.sessionID !== sessionID || !signed(row.seq) || typeof row.data !== "string")) return yield* refused("invalid-row")
  return rows
})
export const eventData = <A>(codec: Schema.Decoder<A, never>, raw: string, exact = false) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(codec, exact ? { onExcessProperty: "error" } : undefined)(Option.getOrUndefined(jsonRecord(raw))))
