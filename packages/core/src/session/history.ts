import { and, asc, desc, eq, gt, gte, ne, or } from "drizzle-orm"
import { Buffer } from "node:buffer"
import { Effect, Schema } from "effect"
import { Database } from "../database/database"
import { MessageDecodeError } from "./error"
import { SessionMessage } from "./message"
import { SessionSchema } from "./schema"
import { SessionContextEpochTable, SessionMessageTable } from "./sql"

type DatabaseService = Database.Interface["db"]

const decode = Schema.decodeUnknownEffect(SessionMessage.Message)

export const latestCompaction = Effect.fnUntraced(function* (db: DatabaseService, sessionID: SessionSchema.ID) {
  return yield* db
    .select({ seq: SessionMessageTable.seq })
    .from(SessionMessageTable)
    .where(and(eq(SessionMessageTable.session_id, sessionID), eq(SessionMessageTable.type, "compaction")))
    .orderBy(desc(SessionMessageTable.seq))
    .limit(1)
    .get()
    .pipe(Effect.orDie)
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

export const load = Effect.fn("SessionHistory.load")(function* (db: DatabaseService, sessionID: SessionSchema.ID) {
  const [epoch, compaction] = yield* Effect.all(
    [
      db
        .select({ baselineSeq: SessionContextEpochTable.baseline_seq })
        .from(SessionContextEpochTable)
        .where(eq(SessionContextEpochTable.session_id, sessionID))
        .get()
        .pipe(Effect.orDie),
      latestCompaction(db, sessionID),
    ],
    { concurrency: "unbounded" },
  )
  return yield* Effect.forEach(yield* messageRows(db, sessionID, compaction, epoch?.baselineSeq), decodeMessageRow)
})

/** Every stored message of the Session in order, compacted history included. */
export const loadAll = Effect.fn("SessionHistory.loadAll")(function* (db: DatabaseService, sessionID: SessionSchema.ID) {
  return yield* Effect.forEach(yield* messageRows(db, sessionID, undefined), decodeMessageRow)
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
) {
  const compaction = yield* latestCompaction(db, sessionID)
  const cached = sessionWindows(db).windows.get(sessionID)
  const boundary = cached?.entries[cached.entries.length - 1]
  if (cached && cached.baselineSeq === baselineSeq && cached.compactionSeq === compaction?.seq && boundary) {
    const rows = yield* messageRows(db, sessionID, compaction, baselineSeq, boundary.seq)
    if (rows[0]?.seq === boundary.seq) {
      const tail = yield* decodeRunnerRows(db, rows)
      // The durable (session, seq) key is unique and ordered. Only the last cached row is mutable;
      // account for its replacement and the appended delta without recounting the retained prefix.
      const entries = cached.entries.slice(0, -1).concat(tail)
      const retainedBytes = cached.retainedBytes - (messageBytes.get(boundary.message) ?? 0)
        + tail.reduce((sum, entry) => sum + (messageBytes.get(entry.message) ?? 0), 0)
      rememberRunnerWindow(db, sessionID, baselineSeq, compaction?.seq, entries, retainedBytes)
      return entries
    }
  }
  const entries = yield* decodeRunnerRows(db, yield* messageRows(db, sessionID, compaction, baselineSeq))
  rememberRunnerWindow(db, sessionID, baselineSeq, compaction?.seq, entries)
  return entries
})

export * as SessionHistory from "./history"
