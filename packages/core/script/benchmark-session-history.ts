import { Effect } from "effect"
import { Database } from "../src/database/database"
import { ProjectV2 } from "../src/project"
import { ProjectTable } from "../src/project/sql"
import { AbsolutePath } from "../src/schema"
import { SessionHistory } from "../src/session/history"
import { SessionMessage } from "../src/session/message"
import { SessionSchema } from "../src/session/schema"
import { SessionMessageTable, SessionTable } from "../src/session/sql"

// Run in the hosted performance lane, never as a unit test. Each JSON line is one reproducible scenario.
// HISTORY_ROWS=1000,10000,50000 HISTORY_SESSIONS=1,8,40 HISTORY_PASSES=3 bun script/benchmark-session-history.ts
const sizes = (process.env.HISTORY_ROWS ?? "1000,10000,50000").split(",").map(Number)
const sessions = (process.env.HISTORY_SESSIONS ?? "1,8,40").split(",").map(Number)
const passes = Number(process.env.HISTORY_PASSES ?? "3")
if ([...sizes, ...sessions, passes].some((value) => !Number.isSafeInteger(value) || value <= 0))
  throw new Error("History benchmark dimensions must be positive integers")
const percentile = (values: number[], fraction: number) => values.toSorted((a, b) => a - b)[Math.ceil(values.length * fraction) - 1]

for (const rows of sizes) {
  for (const count of sessions) {
    const result = await Effect.runPromise(Effect.gen(function* () {
      const database = yield* Database.Service
      const db = database.db
      const ids = Array.from({ length: count }, (_, index) => SessionSchema.ID.make(`ses_bench_${index}`))
      yield* db.insert(ProjectTable).values({ id: ProjectV2.ID.global, worktree: AbsolutePath.make("/benchmark"), sandboxes: [] }).run()
      yield* db.insert(SessionTable).values(ids.map((id) => ({ id, project_id: ProjectV2.ID.global, slug: id,
        directory: "/benchmark", title: id, version: "benchmark" }))).run()
      for (const id of ids) {
        for (let offset = 0; offset < rows; offset += 500) {
          yield* db.insert(SessionMessageTable).values(Array.from({ length: Math.min(500, rows - offset) }, (_, index) => ({
            id: SessionMessage.ID.make(`msg_${id}_${offset + index}`), session_id: id, type: "user" as const, seq: offset + index,
            data: { text: "representative user input ".repeat(4), files: [], agents: [], time: { created: offset + index } },
          }))).run()
        }
      }
      const rss = { peak: process.memoryUsage().rss }
      const cold: number[] = []
      const warm: number[] = []
      for (let pass = 0; pass <= passes; pass++) {
        for (const id of ids) {
          const start = performance.now()
          yield* SessionHistory.entriesForRunner(db, id, -1)
          ;(pass === 0 ? cold : warm).push(performance.now() - start)
          rss.peak = Math.max(rss.peak, process.memoryUsage().rss)
        }
      }
      return { benchmark: "session-history", rows, activeSessions: count, passes, coldP50Ms: percentile(cold, 0.5),
        coldP95Ms: percentile(cold, 0.95), warmP50Ms: percentile(warm, 0.5), warmP95Ms: percentile(warm, 0.95),
        peakRssBytes: rss.peak, ...SessionHistory.runnerCacheStats(db) }
    }).pipe(Effect.provide(Database.layerFromPath(":memory:"))))
    console.log(JSON.stringify(result))
    Bun.gc(true)
  }
}
