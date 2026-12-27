import { expect, test } from "bun:test"
import { Database } from "bun:sqlite"
import path from "path"
import { Effect } from "effect"
import { SqlClient } from "effect/unstable/sql"
import { layer } from "@orchestra/core/database/sqlite.bun"
import { Sqlite } from "@orchestra/core/database/sqlite"
import { tmpdir } from "./fixture/tmpdir"

// Bun's own statement cache holds 20 statements. A statement left open keeps the database file open after close,
// which Windows reports as EBUSY when the directory is removed.
test("reuses statements past Bun's cache and leaves none open when the database closes", async () => {
  await using tmp = await tmpdir()
  const filename = path.join(tmp.path, "release.sqlite")
  const compiled: string[] = []
  const indexes = Array.from({ length: 30 }, (_, index) => index)
  await Effect.runPromise(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const native = (yield* Sqlite.Native) as Database
      const prepare = native.prepare.bind(native)
      native.prepare = ((query: string) => {
        compiled.push(query)
        return prepare(query)
      }) as Database["prepare"]

      yield* sql.unsafe("CREATE TABLE item (value INTEGER NOT NULL)")
      const values = yield* Effect.forEach(indexes, (index) =>
        sql.unsafe<{ value: number }>(`INSERT INTO item (value) VALUES (${index}) RETURNING value`),
      )
      expect(values.map((rows) => rows[0]?.value)).toEqual(indexes)
      const counts = yield* Effect.forEach([1, 2, 3], () =>
        sql.unsafe<{ count: number }>("SELECT count(*) AS count FROM item"),
      )
      expect(counts.map((rows) => rows[0]?.count)).toEqual([30, 30, 30])
      expect(compiled.filter((query) => query === "SELECT count(*) AS count FROM item")).toHaveLength(1)
      // The log exists while the connection is open, so its absence after close is evidence.
      expect(yield* Effect.promise(() => Bun.file(`${filename}-wal`).exists())).toBe(true)
    }).pipe(Effect.provide(layer({ filename })), Effect.scoped),
  )

  // SQLite deletes the write-ahead log only when the connection really closes. The adapter's strict close refuses
  // while any statement is open, and the fallback close then leaves the connection, its log and its file open.
  expect(await Bun.file(`${filename}-wal`).exists()).toBe(false)
})

// A prepared EXPLAIN QUERY PLAN left alive after COMMIT can pin an old
// WAL read snapshot in Bun even before the first ordinary row read.
for (const mode of ["all", "values"] as const) test(`one-shot ${mode} query plans release the committed WAL read snapshot`, async () => {
  await using tmp = await tmpdir()
  const filename = path.join(tmp.path, "query-plan.sqlite")
  const writer = new Database(filename, { create: true, readwrite: true })
  const compiled: string[] = []
  const diagnosticStatements: ReturnType<Database["prepare"]>[] = []
  const explain = "  explain QUERY PLAN SELECT aggregate_id FROM event INDEXED BY event_partial WHERE aggregate_id = ? AND type GLOB 'task.*'"
  const read = "SELECT policy FROM session"
  try {
    writer.run("PRAGMA journal_mode = WAL")
    const journal = writer.prepare("PRAGMA journal_mode")
    try { expect(journal.get()).toEqual({ journal_mode: "wal" }) }
    finally { journal.finalize() }
    writer.run("CREATE TABLE session (policy TEXT)")
    writer.run("INSERT INTO session VALUES (NULL)")
    writer.run("CREATE TABLE event (aggregate_id TEXT NOT NULL, type TEXT NOT NULL)")
    writer.run("CREATE INDEX event_partial ON event (aggregate_id) WHERE type GLOB 'task.*'")
    await Effect.runPromise(Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const native = (yield* Sqlite.Native) as Database
      expect(native).not.toBe(writer)
      const prepare = native.prepare.bind(native)
      native.prepare = ((query: string) => {
        const statement = prepare(query)
        compiled.push(query)
        if (query === explain) diagnosticStatements.push(statement)
        return statement
      }) as Database["prepare"]
      const plan = (params: ReadonlyArray<unknown>) => {
        const statement = sql.unsafe<{ detail: string }>(explain, params)
        return mode === "values" ? Effect.map(statement.values, (rows) => rows.map((row) => row[3])) :
          Effect.map(statement, (rows) => rows.map((row) => row.detail))
      }

      yield* sql.unsafe("BEGIN IMMEDIATE")
      const first = yield* plan(["fixture"])
      expect(first.some((detail) => typeof detail === "string" && detail.includes("SEARCH") && detail.includes("event_partial"))).toBe(true)
      yield* sql.unsafe("COMMIT")
      // The independent writer has actually committed the change before the
      // adapter does its first ordinary policy read.
      writer.run("UPDATE session SET policy = 'new'")
      const committed = writer.prepare(read)
      try { expect(committed.get()).toEqual({ policy: "new" }) }
      finally { committed.finalize() }
      expect(yield* sql.unsafe(read)).toEqual([{ policy: "new" }])

      expect(yield* plan(["fixture"])).toEqual(first)
      const invalid = yield* plan([Symbol("invalid binding")]).pipe(Effect.exit)
      expect(invalid._tag).toBe("Failure")
      if (invalid._tag === "Failure") {
        expect(invalid.cause.reasons).toHaveLength(1)
        const reason = invalid.cause.reasons[0]
        expect(reason?._tag).toBe("Die")
        if (reason?._tag === "Die") expect(reason.defect).toBeInstanceOf(TypeError)
      }
      expect(yield* sql.unsafe(read)).toEqual([{ policy: "new" }])
      expect(compiled.filter((query) => query === read)).toHaveLength(1)
      expect(compiled.filter((query) => query === explain)).toHaveLength(3)
    }).pipe(Effect.provide(layer({ filename, create: false })), Effect.scoped))
  } finally {
    writer.close(true)
  }
  // Keep every actual diagnostic statement reachable through both closes.
  // The error path too must finalize, not rely on the garbage collector.
  expect(diagnosticStatements).toHaveLength(3)
  expect(await Bun.file(`${filename}-wal`).exists()).toBe(false)
})
