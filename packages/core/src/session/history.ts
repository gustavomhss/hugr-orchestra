import { and, asc, eq, gt, gte, ne, or, sql } from "drizzle-orm"
import { Buffer } from "node:buffer"
import { Effect, Schema } from "effect"
import { isDeepStrictEqual } from "node:util"
import { Database } from "../database/database"
import { MessageDecodeError } from "./error"
import { SessionMessage } from "./message"
import { SessionSchema } from "./schema"
import { SessionContextEpochTable, SessionMessageTable } from "./sql"
import { WorkingMemoryView } from "./working-memory-view"

type DatabaseService = Database.Query

const decode = Schema.decodeUnknownEffect(SessionMessage.Message)

// Epoch replacement is an old plain-summary behavior, never a typed marker.
export const latestCompaction = Effect.fnUntraced(function* (db: DatabaseService, sessionID: SessionSchema.ID) {
  const marker = yield* WorkingMemoryView.classify(db, sessionID).pipe(
    Effect.catch((error) => Effect.die(new WorkingMemoryView.Refused(error.reason))))
  return marker.kind === "legacy" ? { seq: marker.seq } : undefined
})

type InputBudgetRow = {
  readonly seq: number
  readonly owner: 0 | 1
  readonly messageID: string | null
  readonly text: string | null
  readonly usage: string | null
  readonly input: number | null
  readonly output: number | null
  readonly reasoning: number | null
  readonly cacheRead: number | null
  readonly cacheWrite: number | null
}

// Context budgeting needs the active input's accounting even when the runner
// window now starts at a checkpoint. Return only the owning text and scalar
// counters; never materialize the underlying rows or serialized transcript.
export const currentInputBudget = Effect.fn("SessionHistory.currentInputBudget")(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  through?: number,
  expectedOwner?: WorkingMemoryView.Owner,
) {
  const tokens = (path: string) => sql`CASE WHEN json_type(m.data, ${path}) IN ('integer', 'real')
    THEN json_extract(m.data, ${path}) END`
  // A single statement observes one SQLite snapshot of the owner and its
  // successors through the window's last seq, even if a newer steer gets promoted. Both scans can use session_message_session_type_seq_idx.
  const rows = yield* db.all<InputBudgetRow>(sql`
    WITH owner AS (
      SELECT id, seq, CASE WHEN json_type(data, '$.text') = 'text' THEN json_extract(data, '$.text') END AS text
      FROM session_message
      WHERE session_id = ${sessionID} AND type = 'user' ${through === undefined ? sql`` : sql`AND seq <= ${through}`}
      ORDER BY seq DESC LIMIT 1
    )
    SELECT owner.seq AS seq, 1 AS owner, owner.id AS messageID, owner.text AS text, NULL AS usage,
      NULL AS input, NULL AS output, NULL AS reasoning, NULL AS cacheRead, NULL AS cacheWrite
    FROM owner
    UNION ALL
    SELECT m.seq, 0, NULL, NULL, json_type(m.data, '$.usageKnown'),
      ${tokens("$.tokens.input")}, ${tokens("$.tokens.output")}, ${tokens("$.tokens.reasoning")},
      ${tokens("$.tokens.cache.read")}, ${tokens("$.tokens.cache.write")}
    FROM owner JOIN session_message m ON m.seq > owner.seq
    WHERE m.session_id = ${sessionID} AND m.type = 'assistant' ${through === undefined ? sql`` : sql`AND m.seq <= ${through}`}
    ORDER BY seq
  `).pipe(Effect.catch(() => Effect.succeed(undefined)))
  const owner = rows?.[0]
  if (!rows || owner?.owner !== 1 || typeof owner.text !== "string" ||
    expectedOwner && (owner.messageID !== expectedOwner.id || owner.seq !== expectedOwner.seq)) return
  let spent = 0
  let unknownTurns = 0
  for (const row of rows.slice(1)) {
    const counts = [row.input, row.output, row.reasoning, row.cacheRead, row.cacheWrite]
    // Legacy rows without the flag still count when their complete normalized
    // counters are valid. Explicitly unknown or malformed counters never hide a turn.
    if ((row.usage !== null && row.usage !== "true") ||
      !counts.every((value): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0)) {
      unknownTurns++
      continue
    }
    const total = spent + counts.reduce((sum, count) => sum + count, 0)
    if (!Number.isSafeInteger(total)) {
      unknownTurns++
      continue
    }
    spent = total
  }
  return { text: owner.text, spent, unknownTurns }
})

const messageRows = Effect.fnUntraced(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  compaction: { readonly seq: number } | undefined,
  baselineSeq?: number,
  notBefore?: number,
) {
  const rows = yield* db
    .select()
    .from(SessionMessageTable)
    .where(
      and(
        eq(SessionMessageTable.session_id, sessionID),
        compaction
          ? or(
              gte(SessionMessageTable.seq, compaction.seq),
              baselineSeq === undefined
                ? undefined
                : and(eq(SessionMessageTable.type, "system"), gt(SessionMessageTable.seq, baselineSeq)),
            )
          : undefined,
        baselineSeq === undefined
          ? undefined
          : or(ne(SessionMessageTable.type, "system"), gt(SessionMessageTable.seq, baselineSeq)),
        notBefore === undefined ? undefined : gte(SessionMessageTable.seq, notBefore),
      ),
    )
    .orderBy(asc(SessionMessageTable.seq))
    .all()
    .pipe(Effect.orDie)
  return rows
})

const decodeMessageRow = (row: typeof SessionMessageTable.$inferSelect) =>
  decode({ ...row.data, id: row.id, type: row.type }).pipe(
    Effect.mapError(
      () =>
        new MessageDecodeError({
          sessionID: SessionSchema.ID.make(row.session_id),
          messageID: SessionMessage.ID.make(row.id),
        }),
    ),
  )

const epochBaseline = (db: DatabaseService, sessionID: SessionSchema.ID) =>
  db.select({ baselineSeq: SessionContextEpochTable.baseline_seq }).from(SessionContextEpochTable)
    .where(eq(SessionContextEpochTable.session_id, sessionID)).get().pipe(Effect.orDie)

export const load = Effect.fn("SessionHistory.load")(function* (db: DatabaseService, sessionID: SessionSchema.ID) {
  return yield* db.transaction((tx) => Effect.gen(function* () {
    const epoch = yield* epochBaseline(tx, sessionID)
    const marker = yield* WorkingMemoryView.classify(tx, sessionID).pipe(
      Effect.catch((error) => Effect.die(new WorkingMemoryView.Refused(error.reason))))
    if (marker.kind === "bound" || marker.kind === "inactive") {
      // Store.context is the genuine context window, not the durable/UI
      // transcript (loadAll). A queued steer is allowed on this read-only path.
      const owner = marker.kind === "bound" ? yield* WorkingMemoryView.currentOwner(tx, sessionID, true).pipe(
        Effect.catch((error) => Effect.die(new WorkingMemoryView.Refused(error.reason)))) : undefined
      const view = yield* WorkingMemoryView.window(tx, sessionID, epoch?.baselineSeq ?? Number.MIN_SAFE_INTEGER,
        marker.kind === "bound" ? marker.fence.pointer.cutSeq : null, owner).pipe(
          Effect.catch((error) => Effect.die(new WorkingMemoryView.Refused(error.reason))))
      return view.entries.map((entry) => entry.message)
    }
    return yield* Effect.forEach(yield* messageRows(tx, sessionID,
      marker.kind === "legacy" ? { seq: marker.seq } : undefined, epoch?.baselineSeq), decodeMessageRow)
  })).pipe(Effect.catchTag("SqlError", Effect.die))
})

/** Every stored message of the Session in order, compacted history included. */
export const loadAll = Effect.fn("SessionHistory.loadAll")(function* (db: DatabaseService, sessionID: SessionSchema.ID) {
  return yield* Effect.forEach(yield* messageRows(db, sessionID, undefined), decodeMessageRow)
})

/** Explicit archive proof reads one scoped assistant row, never the
 * transcript. SQLite applies the UTF-8 byte cap before returning JSON to JS.
 * A malformed or over-cap historical source cannot prove an archive series. */
export const loadAssistantBounded = Effect.fn("SessionHistory.loadAssistantBounded")(function* (
  db: DatabaseService, sessionID: SessionSchema.ID, messageID: SessionMessage.ID,
) {
  const row = yield* db.select().from(SessionMessageTable).where(and(
    eq(SessionMessageTable.id, messageID),
    eq(SessionMessageTable.session_id, sessionID),
    eq(SessionMessageTable.type, "assistant"),
    sql`length(cast(${SessionMessageTable.data} as blob)) <= ${2 * 1024 * 1024}`,
  )).get().pipe(Effect.orDie)
  if (!row) return undefined
  const message = yield* decodeMessageRow(row)
  return message.type === "assistant" ? message : undefined
})

export const loadForRunner = Effect.fn("SessionHistory.loadForRunner")(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  baselineSeq: number,
) {
  return (yield* entriesForRunner(db, sessionID, baselineSeq)).map((entry) => entry.message)
})

type RunnerEntry = { seq: number; message: SessionMessage.Message }
type RunnerWindow = { baselineSeq: number; compactionSeq: number | undefined; entries: RunnerEntry[]; retainedBytes: number }
const messageBytes = new WeakMap<SessionMessage.Message, number>()

export const RUNNER_CACHE_BYTES = 32 * 1024 * 1024
export const RUNNER_CACHE_SESSIONS = 64

// One decoded window per live session. A later read re-decodes from the last seq, which is the row a
// step updates in place, plus anything appended. An older row is not refreshed; compaction changes the key.
const runnerWindows = new WeakMap<object, { windows: Map<string, RunnerWindow>; retainedBytes: number; decodedRows: number; decodedBytes: number }>()

function sessionWindows(db: DatabaseService) {
  const existing = runnerWindows.get(db)
  if (existing) return existing
  const created = { windows: new Map<string, RunnerWindow>(), retainedBytes: 0, decodedRows: 0, decodedBytes: 0 }
  runnerWindows.set(db, created)
  return created
}

function rememberRunnerWindow(db: DatabaseService, sessionID: string, baselineSeq: number, compactionSeq: number | undefined, entries: RunnerEntry[], retainedBytes = entries.reduce((sum, entry) => sum + (messageBytes.get(entry.message) ?? 0), 0)) {
  const cache = sessionWindows(db)
  cache.retainedBytes -= cache.windows.get(sessionID)?.retainedBytes ?? 0
  cache.windows.delete(sessionID)
  // Oversized histories are still returned to the caller, but never pin the retained cache beyond its budget.
  if (retainedBytes > RUNNER_CACHE_BYTES) return
  cache.windows.set(sessionID, { baselineSeq, compactionSeq, entries, retainedBytes })
  cache.retainedBytes += retainedBytes
  while (cache.retainedBytes > RUNNER_CACHE_BYTES || cache.windows.size > RUNNER_CACHE_SESSIONS) {
    const oldest = cache.windows.keys().next().value
    if (oldest === undefined) break
    cache.retainedBytes -= cache.windows.get(oldest)?.retainedBytes ?? 0
    cache.windows.delete(oldest)
  }
}

const decodeRunnerRows = (db: DatabaseService, rows: readonly (typeof SessionMessageTable.$inferSelect)[]) =>
  Effect.forEach(rows, (row) => decodeMessageRow(row).pipe(Effect.map((message) => {
    const encoded = JSON.stringify(row.data)
    const cache = sessionWindows(db)
    cache.decodedRows++
    cache.decodedBytes += Buffer.byteLength(encoded)
    // UTF-16 serialized payload plus row identity/entry overhead: a stable cost estimate, not a heap measurement.
    messageBytes.set(message, encoded.length * 2 + row.id.length * 2 + 64)
    return { seq: row.seq, message }
  })))

export function runnerCacheStats(db: DatabaseService) {
  const cache = sessionWindows(db)
  return { sessions: cache.windows.size, retainedBytes: cache.retainedBytes, decodedRows: cache.decodedRows, decodedBytes: cache.decodedBytes }
}

export const entriesForRunner = Effect.fn("SessionHistory.entriesForRunner")(function* (
  db: DatabaseService,
  sessionID: SessionSchema.ID,
  baselineSeq: number,
  classified?: WorkingMemoryView.Marker,
) {
  // One snapshot for marker classification AND row reads. Keep the original
  // database identity for the normal runner cache, not the ephemeral tx facade.
  return yield* db.transaction((tx) => Effect.gen(function* () {
    const marker = yield* WorkingMemoryView.classify(tx, sessionID).pipe(
      Effect.catch((error) => Effect.die(new WorkingMemoryView.Refused(error.reason))))
    if (classified && !isDeepStrictEqual(classified, marker))
      return yield* Effect.die(new WorkingMemoryView.Refused("history marker changed"))
    if (marker.kind === "bound" || marker.kind === "inactive") {
      // A model caller without a validated projection may only receive
      // bounded own raw history. Store.context uses its separate typed cut.
      return (yield* WorkingMemoryView.window(tx, sessionID, baselineSeq, null).pipe(
        Effect.catch((error) => Effect.die(new WorkingMemoryView.Refused(error.reason))))).entries
    }
    const compaction = marker.kind === "legacy" ? { seq: marker.seq } : undefined
    const cached = sessionWindows(db).windows.get(sessionID)
    const boundary = cached?.entries[cached.entries.length - 1]
    if (cached && cached.baselineSeq === baselineSeq && cached.compactionSeq === compaction?.seq && boundary) {
      const rows = yield* messageRows(tx, sessionID, compaction, baselineSeq, boundary.seq)
      if (rows[0]?.seq === boundary.seq) {
        const tail = yield* decodeRunnerRows(db, rows)
        const entries = cached.entries.slice(0, -1).concat(tail)
        const retainedBytes = cached.retainedBytes - (messageBytes.get(boundary.message) ?? 0)
          + tail.reduce((sum, entry) => sum + (messageBytes.get(entry.message) ?? 0), 0)
        rememberRunnerWindow(db, sessionID, baselineSeq, compaction?.seq, entries, retainedBytes)
        return entries
      }
    }
    const entries = yield* decodeRunnerRows(db, yield* messageRows(tx, sessionID, compaction, baselineSeq))
    rememberRunnerWindow(db, sessionID, baselineSeq, compaction?.seq, entries)
    return entries
  })).pipe(Effect.catchTag("SqlError", Effect.die))
})

/** Recovery uses the actual complete native cut, never the later marker seq. */
export const recoveryContext = Effect.fnUntraced(function* (db: DatabaseService, sessionID: SessionSchema.ID) {
  return yield* db.transaction((tx) => Effect.gen(function* () {
    const marker = yield* WorkingMemoryView.classify(tx, sessionID).pipe(
      Effect.catch((error) => Effect.die(new WorkingMemoryView.Refused(error.reason))))
    if (marker.kind === "none" || marker.kind === "legacy") {
      const epoch = yield* epochBaseline(tx, sessionID)
      return yield* Effect.forEach(yield* messageRows(tx, sessionID,
        marker.kind === "legacy" ? { seq: marker.seq } : undefined, epoch?.baselineSeq), decodeMessageRow)
    }
    const window = yield* WorkingMemoryView.window(tx, sessionID, Number.MIN_SAFE_INTEGER,
      marker.kind === "bound" ? marker.fence.pointer.cutSeq : null).pipe(
        Effect.catch((error) => Effect.die(new WorkingMemoryView.Refused(error.reason))))
    return window.entries.map((entry) => entry.message)
  })).pipe(Effect.catchTag("SqlError", Effect.die))
})

export * as SessionHistory from "./history"
