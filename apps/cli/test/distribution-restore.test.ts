import { afterEach, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { holdBackLastMigration, isolatedMigrationApplied, restoreIsolatedDatabase } from "./fixture/distribution-restore"
import { Database } from "bun:sqlite"
import { Effect } from "effect"

async function reopen(file: string) {
  const core = await import("@orchestra/core/database/database")
  await Effect.runPromise(core.Database.Service.pipe(Effect.provide(core.Database.layerFromPath(file)), Effect.scoped))
}

const custody = "20261225201737_working_memory_custody"
const ownFixtures: string[] = []
afterEach(async () => {
  for (const directory of ownFixtures.splice(0)) await rm(directory, { recursive: true, force: true })
})
async function freshCore() {
  const directory = await mkdtemp(join(tmpdir(), "isolated-custody-"))
  ownFixtures.push(directory)
  const file = join(directory, "proof.sqlite")
  await reopen(file)
  return file
}

function readState(file: string) {
  const db = new Database(file, { readonly: true })
  try {
    return {
      schema: db.query("SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY name").all(),
      sessionSQL: db.query<{ sql: string }, []>("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'session'").get()?.sql,
      foreignKeys: db.query("PRAGMA foreign_key_list(session)").all(),
      journal: db.query<{ id: string; time_completed: number }, []>("SELECT id, time_completed FROM migration ORDER BY id").all(),
      columns: db.query<{ name: string; type: string }, []>(`SELECT name, type, "notnull", dflt_value, pk, hidden
        FROM pragma_table_xinfo('session') WHERE name GLOB 'wm_*' ORDER BY cid`).all(),
      indexes: db.query("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND name IN ('event_wm_task_progress_idx', 'session_wm_invalid_seq_idx') ORDER BY name").all(),
      triggers: db.query("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name GLOB 'rivet_wm_*' ORDER BY name").all(),
      project: db.query("SELECT * FROM project ORDER BY id").all(),
      session: db.query("SELECT * FROM session ORDER BY id").all(),
      events: db.query("SELECT * FROM event ORDER BY id").all(),
      sequences: db.query("SELECT * FROM event_sequence ORDER BY aggregate_id").all(),
    }
  } finally { db.close() }
}
const digest = async (file: string) => createHash("sha256").update(await readFile(file)).digest("hex")

function putProject(db: Database, file: string) {
  db.run("INSERT INTO project (id, worktree, time_created, time_updated, sandboxes) VALUES ('restore-unrelated', ?, 1, 1, '[]')", [dirname(file)])
}

test("installed restore refuses a missing custody entry before touching the preceding migration", async () => {
  const file = await freshCore()
  const db = new Database(file)
  try {
    expect(db.run("DELETE FROM migration WHERE id = ?", [custody]).changes).toBe(1)
    expect(db.query("SELECT id FROM migration ORDER BY id DESC LIMIT 1").get()).toEqual({
      id: "20261224000000_verification_private_transition",
    })
  } finally { db.close() }
  const original = readState(file)
  const sha = await digest(file)
  await expect(holdBackLastMigration(file)).rejects.toThrow("ISOLATED_DB_MIGRATION_UNEXPECTED_ID")
  expect(readState(file)).toEqual(original)
  expect(await digest(file)).toBe(sha)
})

test("custody migrates again after pinned restore and rejects partial evidence", async () => {
  const file = await freshCore()
  const seeded = new Database(file)
  try { putProject(seeded, file) } finally { seeded.close() }
  const original = readState(file)
  expect(original.journal.at(-1)?.id).toBe(custody)
  expect([original.columns.length, original.indexes.length, original.triggers.length]).toEqual([6, 2, 29])
  const held = await holdBackLastMigration(file)
  expect(held.id).toBe(custody)
  const evidence = held.evidence!
  expect(evidence).toBeDefined()
  expect(original.sessionSQL).toBe(evidence.sessionDDL.pristine)
  expect(original.foreignKeys).toHaveLength(1)
  const applied = () => isolatedMigrationApplied(file, held.id, held.table, evidence)
  const pending = readState(file)
  expect(applied()).toBe(false)
  expect([pending.columns.length, pending.indexes.length, pending.triggers.length]).toEqual([0, 0, 0])
  expect(pending.sessionSQL).toBe(evidence.sessionDDL.pending)
  expect(pending.foreignKeys).toEqual(original.foreignKeys)
  expect(pending.journal).toEqual(original.journal.filter((row) => row.id !== custody))
  expect(pending.project).toEqual(original.project)
  expect(() => isolatedMigrationApplied(file, held.id, held.table)).toThrow("ISOLATED_DB_MIGRATION_EVIDENCE")
  expect(() => isolatedMigrationApplied(file, held.id, held.table, { ...evidence, layout: { ...evidence.layout, columns: [] } }))
    .toThrow("ISOLATED_DB_MIGRATION_EVIDENCE")
  expect(() => isolatedMigrationApplied(file, held.id, held.table, { ...evidence, remainingJournal: [] }))
    .toThrow("ISOLATED_DB_MIGRATION_EVIDENCE")
  expect(() => isolatedMigrationApplied(file, held.id, held.table, { ...evidence, sessionDDL: { ...evidence.sessionDDL, pending: "" } }))
    .toThrow("ISOLATED_DB_MIGRATION_EVIDENCE")

  await reopen(file)
  expect(applied()).toBe(true)
  const first = readState(file)
  expect(first.sessionSQL).toBe(evidence.sessionDDL.reapplied)
  expect(first.foreignKeys).toEqual(original.foreignKeys)
  expect([first.columns, first.indexes, first.triggers]).toEqual([original.columns, original.indexes, original.triggers])
  expect(first.journal.filter((row) => row.id !== custody)).toEqual(pending.journal)
  expect(first.project).toEqual(original.project)
  const manifestFile = `${file}.migration-backups.json`
  const manifestBytes = await readFile(manifestFile)
  const manifest = JSON.parse(manifestBytes.toString("utf8"))
  const pin = manifest.currentBaselinePin
  const backup = join(dirname(file), pin.name)
  expect(await digest(backup)).toBe(pin.sha256)
  expect((await readFile(backup)).length).toBe(pin.bytes)
  expect(readState(backup)).toEqual(pending)

  const liveSHA = await digest(file)
  await writeFile(manifestFile, JSON.stringify({ ...manifest, currentBaselinePin: { ...pin, sha256: "0".repeat(64) } }))
  try {
    await expect(restoreIsolatedDatabase(file, { requirePin: true })).rejects.toThrow("ISOLATED_DB_BACKUP_IDENTITY")
    expect(await digest(file)).toBe(liveSHA)
    expect(readState(file)).toEqual(first)
  } finally { await writeFile(manifestFile, manifestBytes) }

  await restoreIsolatedDatabase(file, { requirePin: true })
  expect(await digest(file)).toBe(pin.sha256)
  expect(readState(file)).toEqual(pending)
  expect(readState(file).sessionSQL).toBe(evidence.sessionDDL.pending)
  expect(applied()).toBe(false)
  await reopen(file)
  expect(applied()).toBe(true)
  const second = readState(file)
  expect(second.sessionSQL).toBe(evidence.sessionDDL.reapplied)
  expect(second.foreignKeys).toEqual(original.foreignKeys)
  expect([second.columns, second.indexes, second.triggers]).toEqual([original.columns, original.indexes, original.triggers])
  expect(second.journal.filter((row) => row.id !== custody)).toEqual(pending.journal)
  expect(second.project).toEqual(original.project)
  const db = new Database(file)
  try {
    db.run("DROP TRIGGER rivet_wm_session_scope")
    db.run("CREATE TRIGGER rivet_wm_session_scope AFTER UPDATE ON session BEGIN SELECT 1; END")
  } finally { db.close() }
  expect(applied).toThrow("ISOLATED_DB_MIGRATION_EVIDENCE")
})

test("custody holdback rolls back all DDL if the journal refuses deletion", async () => {
  const file = await freshCore()
  const db = new Database(file)
  try { db.run("CREATE TRIGGER keep_journal BEFORE DELETE ON migration BEGIN SELECT RAISE(IGNORE); END") } finally { db.close() }
  const original = readState(file)
  const sha = await digest(file)
  await expect(holdBackLastMigration(file)).rejects.toThrow("ISOLATED_DB_RESTORE_NOT_HELD")
  expect(readState(file)).toEqual(original)
  expect(await digest(file)).toBe(sha)
  expect(original.journal.at(-1)?.id).toBe(custody)
})

// Construct counterfactuals with normal DDL on an empty disposable table.
// Recreate its own indexes/triggers verbatim; other dependent definitions
// remain in place. Never modify sqlite_master or bypass SQLite defenses.
function changeSessionDDL(db: Database, alter: (sql: string) => string) {
  const row = db.query<{ sql: string }, []>("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'session'").get()!
  const changed = alter(row.sql)
  expect(changed).not.toBe(row.sql)
  const dependencies = db.query<{ sql: string }, []>("SELECT sql FROM sqlite_master WHERE tbl_name = 'session' AND type IN ('index','trigger') AND sql IS NOT NULL ORDER BY type, name").all()
  expect(db.query("SELECT 1 FROM session LIMIT 1").get()).toBeNull()
  db.transaction(() => {
    db.run("DROP TABLE session")
    db.run(changed)
    for (const item of dependencies) db.run(item.sql)
  })()
}

function changeEventColumn(db: Database, replacement: string) {
  changeSessionDDL(db, (sql) => sql.replace("`wm_event_id` text,", replacement))
}
function removeProjectForeignKey(db: Database) {
  changeSessionDDL(db, (sql) => sql.replace(/,\s*CONSTRAINT `fk_session_project_id_project_id_fk` FOREIGN KEY \(`project_id`\) REFERENCES `project`\(`id`\) ON DELETE CASCADE/, ""))
}

const faults: { name: string; apply: (db: Database) => void; observe: (state: ReturnType<typeof readState>) => void; sameMetadata?: boolean }[] = [
  { name: "missing column", apply: (db) => changeEventColumn(db, ""), observe: (s) => {
    expect(s.columns.map((row) => row.name)).not.toContain("wm_event_id")
    expect([s.columns.length, s.indexes.length, s.triggers.length]).toEqual([5, 2, 29])
  } },
  { name: "same-name altered column", apply: (db) => changeEventColumn(db, "`wm_event_id` integer,"), observe: (s) => {
    expect(s.columns.find((row) => row.name === "wm_event_id")?.type).toBe("INTEGER")
    expect([s.columns.length, s.indexes.length, s.triggers.length]).toEqual([6, 2, 29])
  } },
  { name: "same-metadata altered collation", sameMetadata: true, apply: (db) => changeEventColumn(db, "`wm_event_id` text COLLATE NOCASE,"), observe: (s) => {
    expect(s.sessionSQL).toContain("`wm_event_id` text COLLATE NOCASE,")
    expect(s.foreignKeys).toHaveLength(1)
  } },
  { name: "same-metadata missing foreign key", sameMetadata: true, apply: removeProjectForeignKey, observe: (s) => {
    expect(s.sessionSQL).not.toContain("fk_session_project_id_project_id_fk")
    expect(s.foreignKeys).toHaveLength(0)
  } },
  { name: "missing index", apply: (db) => { db.run("DROP INDEX event_wm_task_progress_idx") }, observe: (s) =>
    expect([s.columns.length, s.indexes.length, s.triggers.length]).toEqual([6, 1, 29]) },
  { name: "same-name altered index", apply: (db) => {
    db.run("DROP INDEX event_wm_task_progress_idx")
    db.run("CREATE INDEX event_wm_task_progress_idx ON event (seq)")
  }, observe: (s) => {
    expect([s.columns.length, s.indexes.length, s.triggers.length]).toEqual([6, 2, 29])
    expect(s.indexes).toContainEqual({ name: "event_wm_task_progress_idx", sql: "CREATE INDEX event_wm_task_progress_idx ON event (seq)" })
  } },
  { name: "missing trigger", apply: (db) => { db.run("DROP TRIGGER rivet_wm_session_scope") }, observe: (s) =>
    expect([s.columns.length, s.indexes.length, s.triggers.length]).toEqual([6, 2, 28]) },
  { name: "same-name altered trigger", apply: (db) => {
    db.run("DROP TRIGGER rivet_wm_session_scope")
    db.run("CREATE TRIGGER rivet_wm_session_scope AFTER UPDATE ON session BEGIN SELECT 1; END")
  }, observe: (s) => {
    expect([s.columns.length, s.indexes.length, s.triggers.length]).toEqual([6, 2, 29])
    expect(s.triggers).toContainEqual({ name: "rivet_wm_session_scope", sql: "CREATE TRIGGER rivet_wm_session_scope AFTER UPDATE ON session BEGIN SELECT 1; END" })
  } },
]

for (const fault of faults) {
  test(`custody holdback rejects ${fault.name} before changing the fixture`, async () => {
    // Exercise both the pristine holdback precondition and the captured
    // post-migration evidence oracle, each on its own real database.
    for (const afterMigration of [false, true]) {
      const file = await freshCore()
      const held = afterMigration ? await holdBackLastMigration(file) : undefined
      if (held) {
        await reopen(file)
        expect(isolatedMigrationApplied(file, held.id, held.table, held.evidence)).toBe(true)
      }
      const beforeFault = readState(file)
      const db = new Database(file)
      try { fault.apply(db) } finally { db.close() }
      const original = readState(file)
      fault.observe(original)
      if (fault.sameMetadata) {
        expect([original.columns, original.indexes, original.triggers, original.journal])
          .toEqual([beforeFault.columns, beforeFault.indexes, beforeFault.triggers, beforeFault.journal])
        expect(original.sessionSQL).not.toBe(beforeFault.sessionSQL)
      }
      const sha = await digest(file)
      if (held) expect(() => isolatedMigrationApplied(file, held.id, held.table, held.evidence)).toThrow("ISOLATED_DB_MIGRATION_EVIDENCE")
      await expect(holdBackLastMigration(file)).rejects.toThrow("ISOLATED_DB_MIGRATION_EVIDENCE")
      expect(readState(file)).toEqual(original)
      expect(await digest(file)).toBe(sha)
    }
  })
}

test("custody rejects pending schema with the foreign key removed but identical other metadata", async () => {
  const file = await freshCore()
  const held = await holdBackLastMigration(file)
  const applied = () => isolatedMigrationApplied(file, held.id, held.table, held.evidence)
  expect(applied()).toBe(false)
  const before = readState(file)
  const db = new Database(file)
  try { removeProjectForeignKey(db) } finally { db.close() }
  const after = readState(file)
  expect(after.foreignKeys).toHaveLength(0)
  expect(after.sessionSQL).not.toBe(before.sessionSQL)
  expect([after.columns, after.indexes, after.triggers, after.journal])
    .toEqual([before.columns, before.indexes, before.triggers, before.journal])
  const sha = await digest(file)
  expect(applied).toThrow("ISOLATED_DB_MIGRATION_EVIDENCE")
  expect(readState(file)).toEqual(after)
  expect(await digest(file)).toBe(sha)
})

test("custody holdback recognizes an exact re-applied session schema", async () => {
  const file = await freshCore()
  const first = await holdBackLastMigration(file)
  await reopen(file)
  expect(isolatedMigrationApplied(file, first.id, first.table, first.evidence)).toBe(true)
  expect(readState(file).sessionSQL).toBe(first.evidence!.sessionDDL.reapplied)
  const second = await holdBackLastMigration(file)
  expect(second.evidence!.sessionDDL).toEqual(first.evidence!.sessionDDL)
  expect(readState(file).sessionSQL).toBe(second.evidence!.sessionDDL.pending)
  expect(isolatedMigrationApplied(file, second.id, second.table, second.evidence)).toBe(false)
})

test("custody holdback refuses a nonempty session without changing the fixture", async () => {
  const file = await freshCore()
  const db = new Database(file)
  try {
    putProject(db, file)
    db.run("INSERT INTO session (id, project_id, slug, directory, title, version, time_created, time_updated) VALUES ('ses_restore_data', 'restore-unrelated', 'restore-proof', ?, 'Restore proof', '1', 1, 1)", [dirname(file)])
  } finally { db.close() }
  const original = readState(file)
  expect(original.session).toHaveLength(1)
  const sha = await digest(file)
  await expect(holdBackLastMigration(file)).rejects.toThrow("ISOLATED_DB_MIGRATION_UNSUPPORTED_STATE: session")
  expect(readState(file)).toEqual(original)
  expect(await digest(file)).toBe(sha)
})

test("custody holdback refuses session event history even without a session row", async () => {
  const file = await freshCore()
  const db = new Database(file)
  try {
    db.run("INSERT INTO event_sequence (aggregate_id, seq) VALUES ('ses_restore_data', 1)")
    db.run("INSERT INTO event (id, aggregate_id, seq, type, data) VALUES ('evt_restore_data', 'ses_restore_data', 1, 'session.next.prompted.1', '{}')")
  } finally { db.close() }
  const original = readState(file)
  expect(original.session).toHaveLength(0)
  expect(original.events).toHaveLength(1)
  const sha = await digest(file)
  await expect(holdBackLastMigration(file)).rejects.toThrow(/^ISOLATED_DB_MIGRATION_UNSUPPORTED_STATE: event$/)
  expect(readState(file)).toEqual(original)
  expect(await digest(file)).toBe(sha)
})

test("custody holdback refuses a session event cursor even without materialized events", async () => {
  const file = await freshCore()
  const db = new Database(file)
  try { db.run("INSERT INTO event_sequence (aggregate_id, seq) VALUES ('ses_restore_cursor', 1)") } finally { db.close() }
  const original = readState(file)
  expect(original.session).toHaveLength(0)
  expect(original.events).toHaveLength(0)
  expect(original.sequences).toHaveLength(1)
  const sha = await digest(file)
  await expect(holdBackLastMigration(file)).rejects.toThrow("ISOLATED_DB_MIGRATION_UNSUPPORTED_STATE: event_sequence")
  expect(readState(file)).toEqual(original)
  expect(await digest(file)).toBe(sha)
})

test("isolated restore keeps the backup bytes and drops wal sidecars", async () => {
  const dir = await mkdtemp(join(tmpdir(), "isolated-restore-"))
  const file = join(dir, "proof.sqlite")
  await writeFile(file, "live-migrated")
  await writeFile(`${file}-wal`, "wal")
  await writeFile(`${file}-shm`, "shm")
  await writeFile(`${file}.backup-legacy-20`, "pre-migration")

  await restoreIsolatedDatabase(file)

  expect(await readFile(file, "utf8")).toBe("pre-migration")
  expect(await readFile(`${file}.aside`, "utf8")).toBe("live-migrated")
  expect(await readFile(`${file}-wal.aside`, "utf8")).toBe("wal")
  await expect(readFile(`${file}-wal`)).rejects.toThrow()
  await expect(readFile(`${file}-shm`)).rejects.toThrow()
})

test("isolated restore accepts a hyphenated migration id", async () => {
  const dir = await mkdtemp(join(tmpdir(), "isolated-restore-"))
  const file = join(dir, "proof.sqlite")
  await writeFile(file, "live")
  await writeFile(`${file}.backup-20261105202635_inbox-location-20`, "pre")

  await restoreIsolatedDatabase(file)

  expect(await readFile(file, "utf8")).toBe("pre")
})

test("isolated restore verifies the retained snapshot before moving the live database", async () => {
  const dir = await mkdtemp(join(tmpdir(), "isolated-restore-"))
  const file = join(dir, "proof.sqlite")
  const id = "b1c713de-721a-4bdc-9f80-fe4fb38c775d"
  const name = `proof.sqlite.backup-${id}`
  const pre = "pre-migration"
  await writeFile(file, "live")
  await writeFile(join(dir, name), pre)
  await expect(restoreIsolatedDatabase(file, { requirePin: true })).rejects.toThrow("ISOLATED_DB_BACKUP_MANIFEST")
  expect(await readFile(file, "utf8")).toBe("live")
  const pin = { id, name, bytes: pre.length, sha256: createHash("sha256").update(pre).digest("hex") }
  await writeFile(`${file}.migration-backups.json`, JSON.stringify({
    version: 1, active: null, currentBaselinePin: { ...pin, sha256: "0".repeat(64) },
  }))
  await expect(restoreIsolatedDatabase(file, { requirePin: true })).rejects.toThrow("ISOLATED_DB_BACKUP_IDENTITY")
  expect(await readFile(file, "utf8")).toBe("live")

  await writeFile(`${file}.migration-backups.json`, JSON.stringify({ version: 1, active: null, currentBaselinePin: pin }))
  await restoreIsolatedDatabase(file, { requirePin: true })
  expect(await readFile(file, "utf8")).toBe(pre)
})

test("holding back the last single-table migration leaves that table pending", async () => {
  const dir = await mkdtemp(join(tmpdir(), "isolated-restore-"))
  const file = join(dir, "proof.sqlite")
  const db = new Database(file)
  db.run("CREATE TABLE session (id text PRIMARY KEY)")
  db.run("CREATE TABLE migration (id text PRIMARY KEY, time_completed integer NOT NULL)")
  db.run("INSERT INTO migration (id, time_completed) VALUES ('20261105235919_inbox-calendar', 1)")
  db.run("CREATE TABLE inbox_calendar (owner text)")
  db.close()

  const held = await holdBackLastMigration(file, "20261105235919_inbox-calendar")
  expect(held).toEqual({ id: "20261105235919_inbox-calendar", table: "inbox_calendar" })
  expect(isolatedMigrationApplied(file, held.id, held.table)).toBe(false)

  const opened = new Database(file)
  expect(opened.query("SELECT id FROM migration").all()).toEqual([])
  expect(opened.query("SELECT name FROM sqlite_master WHERE name = 'inbox_calendar'").get()).toBeNull()
  opened.run("INSERT INTO migration (id, time_completed) VALUES (?, 2)", [held.id])
  opened.run(`CREATE TABLE "${held.table}" (owner text)`)
  opened.close()
  expect(isolatedMigrationApplied(file, held.id, held.table)).toBe(true)
})

test("holding back refuses a migration that is not one table", async () => {
  const dir = await mkdtemp(join(tmpdir(), "isolated-restore-"))
  const file = join(dir, "proof.sqlite")
  const db = new Database(file)
  db.run("CREATE TABLE session (id text PRIMARY KEY)")
  db.run("CREATE TABLE migration (id text PRIMARY KEY, time_completed integer NOT NULL)")
  db.run("INSERT INTO migration (id, time_completed) VALUES ('20260428004200_add_session_path', 1)")
  db.run("CREATE TABLE session_kept (id text)")
  db.close()

  await expect(holdBackLastMigration(file, "20260428004200_add_session_path")).rejects.toThrow("ISOLATED_DB_MIGRATION_NOT_ONE_TABLE")
  const opened = new Database(file)
  expect(opened.query("SELECT id FROM migration").get()).toEqual({ id: "20260428004200_add_session_path" })
  opened.close()
})

test("isolated restore refuses a missing, extra, or unnamed backup", async () => {
  const dir = await mkdtemp(join(tmpdir(), "isolated-restore-"))
  const file = join(dir, "proof.sqlite")
  await writeFile(file, "live")
  await expect(restoreIsolatedDatabase(file)).rejects.toThrow("ISOLATED_DB_BACKUP_COUNT: 0")

  await writeFile(`${file}.backup-legacy-1`, "a")
  await writeFile(`${file}.backup-legacy-2`, "b")
  await expect(restoreIsolatedDatabase(file)).rejects.toThrow("ISOLATED_DB_BACKUP_COUNT: 2")

  const other = await mkdtemp(join(tmpdir(), "isolated-restore-"))
  const named = join(other, "proof.sqlite")
  await writeFile(named, "live")
  await writeFile(`${named}.backup-has space-3`, "x")
  await expect(restoreIsolatedDatabase(named)).rejects.toThrow("ISOLATED_DB_BACKUP_NAME")
})

test("holding back the data migration refuses unrelated history before changing the journal", async () => {
  const dir = await mkdtemp(join(tmpdir(), "isolated-restore-"))
  const file = join(dir, "proof.sqlite")
  const db = new Database(file)
  db.run("CREATE TABLE migration (id text PRIMARY KEY, time_completed integer NOT NULL)")
  db.run("INSERT INTO migration VALUES ('20261130000000_hold_interrupted_sessions', 1)")
  db.run("CREATE TABLE session_message (id text)")
  db.run("INSERT INTO session_message VALUES ('existing')")
  db.close()
  await expect(holdBackLastMigration(file, "20261130000000_hold_interrupted_sessions")).rejects.toThrow("ISOLATED_DB_MIGRATION_UNSUPPORTED_STATE")
  const opened = new Database(file)
  expect(opened.query("SELECT id FROM migration").get()).toEqual({ id: "20261130000000_hold_interrupted_sessions" })
  opened.close()
})
