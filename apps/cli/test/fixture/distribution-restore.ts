import { createHash } from "node:crypto"
import { copyFile, lstat, readdir, readFile, rename } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { Database } from "bun:sqlite"
import { Effect, Schema } from "effect"

const holdInterrupted = "20261130000000_hold_interrupted_sessions"
const custody = "20261225201737_working_memory_custody"
const fields = ["wm_event_id", "wm_message_id", "wm_cut_seq", "wm_owner_message_id", "wm_owner_seq", "wm_revision"]
const indexes = ["event_wm_task_progress_idx", "session_wm_invalid_seq_idx"]
const triggers = [
  ...["session_message", "event", "session_input", "session_context_epoch", "session_execution_tool", "permission", "project_directory"]
    .flatMap((table) => ["insert", "update", "delete"].map((action) => `${table}_${action}`)),
  "session_execution_attempt_delete", "session_execution_attempt_identity", "session_scope", "session_parent_scope",
  "session_parent_delete", "workspace_placement", "workspace_delete", "project_placement",
].map((name) => `rivet_wm_${name}`).sort()
const legacySession = "ses_restore_proof"
const legacyMessage = "msg_restore_proof"
const legacyCall = "restore-proof-call"
const BackupPin = Schema.fromJsonString(Schema.Struct({
  version: Schema.Literal(1),
  active: Schema.Null,
  currentBaselinePin: Schema.Struct({ id: Schema.String, name: Schema.String, sha256: Schema.String, bytes: Schema.Number }),
}))

// The documented restore: move the live database and its sidecars aside, then
// copy the migration backup onto the database path. The caller starts the same
// CLI afterwards. This does not open the owner's database.
export async function restoreIsolatedDatabase(file: string, options: { requirePin?: boolean } = {}) {
  const snapshot = await onlyBackup(file, options.requirePin ?? false)
  if (!(await lstat(snapshot.path)).isFile()) throw new Error("ISOLATED_DB_BACKUP_FILE")
  const bytes = await readFile(snapshot.path)
  const hash = createHash("sha256").update(bytes).digest("hex")
  if (snapshot.pin && (bytes.length !== snapshot.pin.bytes || hash !== snapshot.pin.sha256))
    throw new Error("ISOLATED_DB_BACKUP_IDENTITY")
  await moveAside(file)
  await moveAside(`${file}-wal`)
  await moveAside(`${file}-shm`)
  await copyFile(snapshot.path, file)
  if (createHash("sha256").update(await readFile(file)).digest("hex") !== hash)
    throw new Error("ISOLATED_DB_RESTORE_BYTES")
  await absent(`${file}-wal`)
  await absent(`${file}-shm`)
}

// A fresh file records every migration inside the creating transaction and writes
// no backup. Hold back a supported migration so the next open takes a backup and
// applies the release's actual migration to the isolated database.
type Column = { name: string; type: string; notnull: number; dflt_value: string | null; pk: number; hidden: number }
type Definition = { name: string; sql: string }
type JournalRow = { id: string; time_completed: number }
type Held = { id: string; table: string; evidence?: CustodyEvidence }
type SessionDDL = { pristine: string; pending: string; reapplied: string }
type CustodyEvidence = {
  layout: ReturnType<typeof custodyLayout>
  sessionDDL: SessionDDL
  remainingJournal: JournalRow[]
  unaffectedSchema: ReturnType<typeof unaffectedSchema>
}
// Installed launchers must prove custody. Historical fixtures name their own target explicitly.
export async function holdBackLastMigration(file: string, expectedID = custody): Promise<Held> {
  const db = new Database(file)
  try {
    const last = db.query("SELECT id FROM migration ORDER BY id DESC LIMIT 1").get() as { id: string } | null
    if (!last) throw new Error("ISOLATED_DB_MIGRATION_JOURNAL_EMPTY")
    if (last.id !== expectedID) throw new Error(`ISOLATED_DB_MIGRATION_UNEXPECTED_ID: expected ${expectedID}, got ${last.id}`)
    if (last.id === custody) {
      // Derive the expected definitions from a separate, fresh, in-memory Core database.
      // Refuse same-name but altered source layout before modifying the disposable file.
      const { layout: expected, sessionDDL } = await pristineCustodyReference()
      const evidence = db.transaction(() => {
        const original = custodyLayout(db)
        if (!completeCustodyLayout(expected) || !isDeepStrictEqual(original, expected))
          throw new Error("ISOLATED_DB_MIGRATION_EVIDENCE")
        if (![sessionDDL.pristine, sessionDDL.reapplied].includes(sessionTableDDL(db)))
          throw new Error("ISOLATED_DB_MIGRATION_EVIDENCE")
        const evidence = { layout: original, sessionDDL, remainingJournal: remainingJournal(db), unaffectedSchema: unaffectedSchema(db) }
        for (const table of ["session", "session_message", "session_input", "session_context_epoch", "session_execution_attempt",
          "session_execution_state", "session_execution_tool", "session_share"]) {
          if (db.query(`SELECT 1 FROM "${table}" LIMIT 1`).get())
            throw new Error(`ISOLATED_DB_MIGRATION_UNSUPPORTED_STATE: ${table}`)
        }
        if (db.query("SELECT 1 FROM event WHERE aggregate_id GLOB 'ses_*' OR type GLOB 'session.*' LIMIT 1").get())
          throw new Error("ISOLATED_DB_MIGRATION_UNSUPPORTED_STATE: event")
        if (db.query("SELECT 1 FROM event_sequence WHERE aggregate_id GLOB 'ses_*' LIMIT 1").get())
          throw new Error("ISOLATED_DB_MIGRATION_UNSUPPORTED_STATE: event_sequence")
        for (const name of triggers) db.run(`DROP TRIGGER "${name}"`)
        for (const name of indexes) db.run(`DROP INDEX "${name}"`)
        for (const name of fields) db.run(`ALTER TABLE session DROP COLUMN "${name}"`)
        if (db.run("DELETE FROM migration WHERE id = ?", [custody]).changes !== 1 || custodyApplied(db, evidence))
          throw new Error("ISOLATED_DB_RESTORE_NOT_HELD")
        return evidence
      })()
      db.run("PRAGMA wal_checkpoint(TRUNCATE)")
      return { id: custody, table: "session", evidence }
    }
    if (last.id === holdInterrupted) {
      // Seed the pre-migration state only in a fresh distribution fixture.
      for (const table of ["session_message", "session_execution_attempt", "session_execution_state", "session_execution_tool"]) {
        const count = db.query(`SELECT count(*) AS count FROM "${table}"`).get() as { count: number }
        if (count.count !== 0) throw new Error(`ISOLATED_DB_MIGRATION_UNSUPPORTED_STATE: ${table}`)
      }
      db.transaction(() => {
        const directory = dirname(file)
        db.run("INSERT INTO project (id, worktree, time_created, time_updated, sandboxes) VALUES ('restore-proof-project', ?, 1, 1, '[]')", [directory])
        db.run("INSERT INTO session (id, project_id, slug, directory, title, version, time_created, time_updated) VALUES (?, 'restore-proof-project', 'restore-proof', ?, 'Restore proof', '1', 1, 1)", [legacySession, directory])
        db.run("INSERT INTO session_message (id, session_id, type, time_created, time_updated, data, seq) VALUES (?, ?, 'assistant', 1, 1, ?, 1)", [
          legacyMessage,
          legacySession,
          JSON.stringify({ content: [{ type: "tool", id: legacyCall, name: "bash", state: { status: "running" } }] }),
        ])
        db.run("DELETE FROM migration WHERE id = ?", [last.id])
      })()
      db.run("PRAGMA wal_checkpoint(TRUNCATE)")
      return { id: last.id, table: "session_execution_attempt" }
    }
    const tables = createdTables(await readFile(migrationSource(last.id), "utf8"))
    if (tables.length !== 1) throw new Error(`ISOLATED_DB_MIGRATION_NOT_ONE_TABLE: ${last.id}`)
    const table = tables[0]!
    if (!/^[A-Za-z0-9_]+$/.test(table)) throw new Error("ISOLATED_DB_MIGRATION_TABLE_NAME")
    const exists = db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)
    if (!exists) throw new Error(`ISOLATED_DB_MIGRATION_TABLE_ABSENT: ${table}`)
    db.run(`DROP TABLE "${table}"`)
    db.run("DELETE FROM migration WHERE id = ?", [last.id])
    db.run("PRAGMA wal_checkpoint(TRUNCATE)")
    return { id: last.id, table }
  } finally {
    db.close()
  }
}

const custodySQL = {
  columns: `SELECT name, type, "notnull", dflt_value, pk, hidden
    FROM pragma_table_xinfo('session') WHERE name GLOB 'wm_*' ORDER BY cid`,
  indexes: `SELECT name, sql FROM sqlite_master
    WHERE type = 'index' AND name IN ('event_wm_task_progress_idx', 'session_wm_invalid_seq_idx') ORDER BY name`,
  triggers: `SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name GLOB 'rivet_wm_*' ORDER BY name`,
}
function custodyLayout(db: Database) {
  return {
    columns: db.query<Column, []>(custodySQL.columns).all(),
    indexes: db.query<Definition, []>(custodySQL.indexes).all(),
    triggers: db.query<Definition, []>(custodySQL.triggers).all(),
  }
}

const sessionDDLQuery = "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'session'"

function sessionTableDDL(db: Database) {
  const sql = db.query<{ sql: string }, []>(sessionDDLQuery).get()?.sql
  if (!sql) throw new Error("ISOLATED_DB_MIGRATION_EVIDENCE")
  return sql
}

// A freshly created Core database and one upgraded by this migration have
// different textual CREATE statements. Derive each exact statement, including
// COLLATE/CHECK/FK/table constraints not preserved by pragma_table_xinfo, from
// an independent, empty Core database and the actual registered migration.
async function pristineCustodyReference(): Promise<{ layout: ReturnType<typeof custodyLayout>; sessionDDL: SessionDDL }> {
  const { Database: Core } = await import("@orchestra/core/database/database")
  const { migrations } = await import("@orchestra/core/database/migration.gen")
  const migration = migrations.find((item) => item.id === custody)
  if (!migration) throw new Error("ISOLATED_DB_MIGRATION_EVIDENCE")
  return Effect.runPromise(Core.Service.pipe(Effect.flatMap(({ db }) => db.transaction((tx) => Effect.gen(function* () {
    const readDDL = tx.get<{ sql: string }>(sessionDDLQuery).pipe(Effect.map((row) => {
      if (!row?.sql) throw new Error("ISOLATED_DB_MIGRATION_EVIDENCE")
      return row.sql
    }))
    const pristine = yield* readDDL
    const layout = {
      columns: yield* tx.all<Column>(custodySQL.columns),
      indexes: yield* tx.all<Definition>(custodySQL.indexes),
      triggers: yield* tx.all<Definition>(custodySQL.triggers),
    }
    for (const name of triggers) yield* tx.run(`DROP TRIGGER "${name}"`)
    const cycle = Effect.gen(function* () {
      for (const name of indexes) yield* tx.run(`DROP INDEX "${name}"`)
      for (const name of fields) yield* tx.run(`ALTER TABLE session DROP COLUMN "${name}"`)
      const pending = yield* readDDL
      yield* migration.up(tx)
      return { pending, reapplied: yield* readDDL }
    })
    const first = yield* cycle
    const second = yield* cycle
    if (!isDeepStrictEqual(first, second)) throw new Error("ISOLATED_DB_MIGRATION_EVIDENCE")
    return { layout, sessionDDL: { pristine, ...first } }
  }))), Effect.provide(Core.layerFromPath(":memory:")), Effect.scoped))
}

function completeCustodyLayout(layout: ReturnType<typeof custodyLayout>) {
  return !!layout && Array.isArray(layout.columns) && Array.isArray(layout.indexes) && Array.isArray(layout.triggers) &&
    isDeepStrictEqual(layout.columns.map((row) => row.name), fields) &&
    isDeepStrictEqual(layout.indexes.map((row) => row.name), indexes) &&
    isDeepStrictEqual(layout.triggers.map((row) => row.name), triggers)
}

function remainingJournal(db: Database) {
  return db.query<JournalRow, [string]>("SELECT id, time_completed FROM migration WHERE id != ? ORDER BY id").all(custody)
}

// Session DDL is compared separately against the independent phase reference.
// Retain other column metadata and all other schema definitions unchanged.
function unaffectedSchema(db: Database) {
  return {
    columns: db.query<Column, []>(`SELECT name, type, "notnull", dflt_value, pk, hidden
      FROM pragma_table_xinfo('session') WHERE name NOT GLOB 'wm_*' ORDER BY cid`).all(),
    objects: db.query(`SELECT type, name, tbl_name, sql FROM sqlite_master
      WHERE NOT (type = 'table' AND name = 'session')
        AND NOT (type = 'index' AND name IN ('event_wm_task_progress_idx', 'session_wm_invalid_seq_idx'))
        AND NOT (type = 'trigger' AND name GLOB 'rivet_wm_*') ORDER BY type, name`).all(),
  }
}

function custodyApplied(db: Database, evidence: Held["evidence"]) {
  if (!evidence || !completeCustodyLayout(evidence.layout) || !evidence.sessionDDL ||
    !evidence.sessionDDL.pristine || !evidence.sessionDDL.pending || !evidence.sessionDDL.reapplied ||
    !isDeepStrictEqual(remainingJournal(db), evidence.remainingJournal) ||
    !isDeepStrictEqual(unaffectedSchema(db), evidence.unaffectedSchema) ||
    db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('session','event','session_message')").all().length !== 3)
    throw new Error("ISOLATED_DB_MIGRATION_EVIDENCE")
  const rows = db.query("SELECT id FROM migration WHERE id = ?").all(custody)
  const expectedDDL = rows.length === 1 ? evidence.sessionDDL.reapplied : evidence.sessionDDL.pending
  if (sessionTableDDL(db) !== expectedDDL) throw new Error("ISOLATED_DB_MIGRATION_EVIDENCE")
  const layout = custodyLayout(db)
  if (rows.length === 1 && isDeepStrictEqual(layout, evidence.layout)) return true
  if (!rows.length && !layout.columns.length && !layout.indexes.length && !layout.triggers.length) return false
  throw new Error("ISOLATED_DB_MIGRATION_EVIDENCE")
}

export function isolatedMigrationApplied(file: string, id: string, table: string, evidence?: Held["evidence"]) {
  const db = new Database(file)
  try {
    if (id === custody) return custodyApplied(db, evidence)
    const migrated = db.query("SELECT id FROM migration WHERE id = ?").get(id) !== null
    const present = db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) !== null
    if (id !== holdInterrupted) return migrated && present
    const attemptID = `legacy_${legacySession}`
    const attempt = db.query("SELECT id, session_id, phase, reason FROM session_execution_attempt WHERE id = ?").get(attemptID)
    const state = db.query("SELECT session_id, attempt_id FROM session_execution_state WHERE session_id = ?").get(legacySession)
    const tool = db.query("SELECT attempt_id, call_id, name, executor, assistant_message_id FROM session_execution_tool WHERE attempt_id = ?").get(attemptID)
    if (!migrated && !attempt && !state && !tool) return false
    if (migrated && present &&
      isDeepStrictEqual(attempt, { id: attemptID, session_id: legacySession, phase: "held", reason: "legacy-tool-outcome-unknown" }) &&
      isDeepStrictEqual(state, { session_id: legacySession, attempt_id: attemptID }) &&
      isDeepStrictEqual(tool, { attempt_id: attemptID, call_id: legacyCall, name: "bash", executor: "orchestra", assistant_message_id: legacyMessage })
    ) return true
    throw new Error("ISOLATED_DB_MIGRATION_EVIDENCE")
  } finally {
    db.close()
  }
}

function migrationSource(id: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error("ISOLATED_DB_MIGRATION_ID")
  return join(import.meta.dirname, "../../../../packages/core/src/database/migration", `${id}.ts`)
}

function createdTables(source: string) {
  // Migration sources write the SQL inside a template string, so the backtick is escaped.
  return [...source.matchAll(/CREATE TABLE \\`([^`\\]+)\\`/g)].map((match) => match[1]!)
}

async function onlyBackup(file: string, requirePin: boolean) {
  const base = basename(file)
  const names = (await readdir(dirname(file))).filter((name) => name.startsWith(`${base}.backup-`)).sort()
  if (names.length !== 1) throw new Error(`ISOLATED_DB_BACKUP_COUNT: ${names.length}`)
  const name = names[0]!
  const path = join(dirname(file), name)
  const manifest = `${file}.migration-backups.json`
  const manifestStat = await lstat(manifest).catch((error: unknown) => {
    if (missing(error)) return
    throw error
  })
  if (manifestStat) {
    if (!manifestStat.isFile()) throw new Error("ISOLATED_DB_BACKUP_MANIFEST")
    const pin = Schema.decodeUnknownSync(BackupPin)(await readFile(manifest, "utf8")).currentBaselinePin
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(pin.id) ||
      pin.name !== `${base}.backup-${pin.id}` || pin.name !== name)
      throw new Error("ISOLATED_DB_BACKUP_NAME")
    return { path, pin }
  }
  if (requirePin) throw new Error("ISOLATED_DB_BACKUP_MANIFEST")
  const rest = name.slice(`${base}.backup-`.length)
  const split = rest.lastIndexOf("-")
  const from = rest.slice(0, split)
  const time = rest.slice(split + 1)
  if (split <= 0 || !/^[A-Za-z0-9_-]+$/.test(from) || !/^\d+$/.test(time))
    throw new Error("ISOLATED_DB_BACKUP_NAME")
  return { path }
}

async function moveAside(path: string) {
  await rename(path, `${path}.aside`).catch((error: unknown) => {
    if (missing(error)) return
    throw error
  })
}

async function absent(path: string) {
  await readFile(path).then(
    () => {
      throw new Error("ISOLATED_DB_RESTORE_SIDECAR")
    },
    (error: unknown) => {
      if (missing(error)) return
      throw error
    },
  )
}

function missing(error: unknown) {
  return error !== null && typeof error === "object" && "code" in error && error.code === "ENOENT"
}
