import { createHash } from "node:crypto"
import { copyFile, lstat, readdir, readFile, rename } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { Database } from "bun:sqlite"
import { Schema } from "effect"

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
type Held = { id: string; table: string; evidence?: ReturnType<typeof custodyLayout> }
export async function holdBackLastMigration(file: string): Promise<Held> {
  const db = new Database(file)
  try {
    const last = db.query("SELECT id FROM migration ORDER BY id DESC LIMIT 1").get() as { id: string } | null
    if (!last) throw new Error("ISOLATED_DB_MIGRATION_JOURNAL_EMPTY")
    if (last.id === custody) {
      const evidence = db.transaction(() => {
        const original = custodyLayout(db)
        if (!isDeepStrictEqual(original.columns.map((row) => row.name), fields) ||
          !isDeepStrictEqual(original.indexes.map((row) => row.name), indexes) ||
          !isDeepStrictEqual(original.triggers.map((row) => row.name), triggers)) throw new Error("ISOLATED_DB_MIGRATION_EVIDENCE")
        if (db.query("SELECT 1 FROM session LIMIT 1").get()) throw new Error("ISOLATED_DB_MIGRATION_UNSUPPORTED_STATE: session")
        for (const name of triggers) db.run(`DROP TRIGGER "${name}"`)
        for (const name of indexes) db.run(`DROP INDEX "${name}"`)
        for (const name of fields) db.run(`ALTER TABLE session DROP COLUMN "${name}"`)
        if (db.run("DELETE FROM migration WHERE id = ?", [custody]).changes !== 1 || custodyApplied(db, original))
          throw new Error("ISOLATED_DB_RESTORE_NOT_HELD")
        return original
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

function custodyLayout(db: Database) {
  const columns = db.query<{ name: string }, []>(`SELECT name, type, "notnull", dflt_value, pk, hidden
    FROM pragma_table_xinfo('session') WHERE name GLOB 'wm_*' ORDER BY cid`).all()
  const indexes = db.query<{ name: string; sql: string }, []>(`SELECT name, sql FROM sqlite_master
    WHERE type = 'index' AND name IN ('event_wm_task_progress_idx', 'session_wm_invalid_seq_idx') ORDER BY name`).all()
  const triggers = db.query<{ name: string; sql: string }, []>(`SELECT name, sql FROM sqlite_master
    WHERE type = 'trigger' AND name GLOB 'rivet_wm_*' ORDER BY name`).all()
  return { columns, indexes, triggers }
}

function custodyApplied(db: Database, evidence: Held["evidence"]) {
  const rows = db.query("SELECT id FROM migration WHERE id = ?").all(custody)
  const layout = custodyLayout(db)
  if (evidence && rows.length === 1 && isDeepStrictEqual(layout, evidence)) return true
  if (evidence && !rows.length && !layout.columns.length && !layout.indexes.length && !layout.triggers.length &&
    db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('session','event','session_message')").all().length === 3) return false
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
