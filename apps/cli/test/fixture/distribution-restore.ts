import { createHash } from "node:crypto"
import { copyFile, lstat, readdir, readFile, rename } from "node:fs/promises"
import { basename, dirname, join } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { Database } from "bun:sqlite"
import { Schema } from "effect"

const holdInterrupted = "20261130000000_hold_interrupted_sessions"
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
export async function holdBackLastMigration(file: string) {
  const db = new Database(file)
  try {
    const last = db.query("SELECT id FROM migration ORDER BY id DESC LIMIT 1").get() as { id: string } | null
    if (!last) throw new Error("ISOLATED_DB_MIGRATION_JOURNAL_EMPTY")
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

export function isolatedMigrationApplied(file: string, id: string, table: string) {
  const db = new Database(file)
  try {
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
