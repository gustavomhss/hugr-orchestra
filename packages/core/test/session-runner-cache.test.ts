import { expect } from "bun:test"
import { eq } from "drizzle-orm"
import { Effect } from "effect"
import { Database } from "@orchestra/core/database/database"
import { ProjectV2 } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionHistory } from "@orchestra/core/session/history"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionSchema } from "@orchestra/core/session/schema"
import { SessionMessageTable, SessionTable } from "@orchestra/core/session/sql"
import { testEffect } from "./lib/effect"

const it = testEffect(Database.layerFromPath(":memory:"))
const data = (text: string) => ({ text, files: [], agents: [], time: { created: 0 } })
const seed = Effect.fnUntraced(function* (count: number, bytes: number) {
  const database = yield* Database.Service
  yield* database.db.insert(ProjectTable).values({ id: ProjectV2.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] }).run()
  const ids = Array.from({ length: count }, (_, index) => SessionSchema.ID.make(`ses_cache_${index}`))
  yield* database.db.insert(SessionTable).values(ids.map((id) => ({ id, project_id: ProjectV2.ID.global, slug: id, directory: "/project", title: id, version: "test" }))).run()
  yield* database.db.insert(SessionMessageTable).values(ids.flatMap((id) => [1, 2].map((seq) => ({
    id: SessionMessage.ID.make(`msg_${id}_message_${seq}`), session_id: id, type: "user" as const, seq,
    data: data(seq === 1 ? "x".repeat(bytes) : "last"),
  })))).run()
  return { db: database.db, ids }
})

it.effect("forty small active sessions retain decoded prefixes while their mutable tail is refreshed", () => Effect.gen(function* () {
  const fixture = yield* seed(40, 1024)
  const first = yield* SessionHistory.entriesForRunner(fixture.db, fixture.ids[0]!, -1)
  yield* Effect.forEach(fixture.ids.slice(1), (id) => SessionHistory.entriesForRunner(fixture.db, id, -1))
  const before = SessionHistory.runnerCacheStats(fixture.db)
  yield* fixture.db.update(SessionMessageTable).set({ data: data("updated tail") }).where(eq(SessionMessageTable.id,
    SessionMessage.ID.make(`msg_${fixture.ids[0]}_message_2`))).run()
  const next = yield* SessionHistory.entriesForRunner(fixture.db, fixture.ids[0]!, -1)
  expect(next[0]?.message).toBe(first[0]?.message)
  expect(next[1]?.message).not.toBe(first[1]?.message)
  expect(next[1]?.message).toMatchObject({ text: "updated tail" })
  expect(SessionHistory.runnerCacheStats(fixture.db).sessions).toBe(40)
  expect(SessionHistory.runnerCacheStats(fixture.db).retainedBytes).toBeLessThan(SessionHistory.RUNNER_CACHE_BYTES)
  expect(SessionHistory.runnerCacheStats(fixture.db).retainedBytes).toBeGreaterThan(before.retainedBytes)
  expect(SessionHistory.runnerCacheStats(fixture.db).decodedRows - before.decodedRows).toBe(1)
  yield* fixture.db.update(SessionMessageTable).set({ data: data("last") }).where(eq(SessionMessageTable.id,
    SessionMessage.ID.make(`msg_${fixture.ids[0]}_message_2`))).run()
  yield* SessionHistory.entriesForRunner(fixture.db, fixture.ids[0]!, -1)
  expect(SessionHistory.runnerCacheStats(fixture.db).retainedBytes).toBe(before.retainedBytes)
  expect(SessionHistory.runnerCacheStats(fixture.db).decodedRows - before.decodedRows).toBe(2)
}))

it.effect("retained cost evicts the least recently used history before exceeding the byte budget", () => Effect.gen(function* () {
  const fixture = yield* seed(6, 3 * 1024 * 1024)
  const first = yield* SessionHistory.entriesForRunner(fixture.db, fixture.ids[0]!, -1)
  yield* Effect.forEach(fixture.ids.slice(1), (id) => SessionHistory.entriesForRunner(fixture.db, id, -1))
  expect(SessionHistory.runnerCacheStats(fixture.db).retainedBytes).toBeLessThanOrEqual(SessionHistory.RUNNER_CACHE_BYTES)
  expect(SessionHistory.runnerCacheStats(fixture.db).sessions).toBeLessThan(6)
  const cold = yield* SessionHistory.entriesForRunner(fixture.db, fixture.ids[0]!, -1)
  expect(cold[0]?.message).not.toBe(first[0]?.message)
  expect(cold[0]?.message).toEqual(first[0]?.message)
}))

it.effect("a history larger than the whole cache is returned without being retained", () => Effect.gen(function* () {
  const fixture = yield* seed(1, SessionHistory.RUNNER_CACHE_BYTES / 2 + 1)
  const first = yield* SessionHistory.entriesForRunner(fixture.db, fixture.ids[0]!, -1)
  expect(first).toHaveLength(2)
  expect(SessionHistory.runnerCacheStats(fixture.db)).toMatchObject({ sessions: 0, retainedBytes: 0, decodedRows: 2 })
}))
