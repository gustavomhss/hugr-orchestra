import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { holdBackLastMigration, isolatedMigrationApplied, restoreIsolatedDatabase } from "./fixture/distribution-restore"
import { Database } from "bun:sqlite"
import { Effect } from "effect"

async function reopen(file: string) {
  const core = await import("@orchestra/core/database/database")
  await Effect.runPromise(core.Database.Service.pipe(Effect.provide(core.Database.layerFromPath(file)), Effect.scoped))
}

test("custody migrates again after pinned restore and rejects partial evidence", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "isolated-restore-")), "proof.sqlite")
  await reopen(file)
  const held = await holdBackLastMigration(file)
  expect(held.id).toBe("20261225201737_working_memory_custody")
  const applied = () => isolatedMigrationApplied(file, held.id, held.table, held.evidence)
  expect(applied()).toBe(false)
  await reopen(file)
  expect(applied()).toBe(true)
  await restoreIsolatedDatabase(file, { requirePin: true })
  expect(applied()).toBe(false)
  await reopen(file)
  expect(applied()).toBe(true)
  const db = new Database(file)
  db.run("DROP TRIGGER rivet_wm_session_scope")
  db.run("CREATE TRIGGER rivet_wm_session_scope AFTER UPDATE ON session BEGIN SELECT 1; END")
  db.close()
  expect(applied).toThrow("ISOLATED_DB_MIGRATION_EVIDENCE")
})

test("custody holdback rolls back all DDL if the journal refuses deletion", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "isolated-restore-")), "proof.sqlite")
  await reopen(file)
  const db = new Database(file)
  db.run("CREATE TRIGGER keep_journal BEFORE DELETE ON migration BEGIN SELECT RAISE(IGNORE); END")
  const schema = "SELECT name, sql FROM sqlite_master ORDER BY name"
  const original = db.query(schema).all()
  db.close()
  await expect(holdBackLastMigration(file)).rejects.toThrow("ISOLATED_DB_RESTORE_NOT_HELD")
  const after = new Database(file)
  expect(after.query(schema).all()).toEqual(original)
  expect(after.query("SELECT id FROM migration ORDER BY id DESC LIMIT 1").get()).toEqual({ id: "20261225201737_working_memory_custody" })
  after.close()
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

  const held = await holdBackLastMigration(file)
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

  await expect(holdBackLastMigration(file)).rejects.toThrow("ISOLATED_DB_MIGRATION_NOT_ONE_TABLE")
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
  await expect(holdBackLastMigration(file)).rejects.toThrow("ISOLATED_DB_MIGRATION_UNSUPPORTED_STATE")
  const opened = new Database(file)
  expect(opened.query("SELECT id FROM migration").get()).toEqual({ id: "20261130000000_hold_interrupted_sessions" })
  opened.close()
})
