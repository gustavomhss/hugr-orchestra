import { Effect } from "effect"
import { createHash } from "node:crypto"
import { cpus, totalmem } from "node:os"
import { Database } from "../src/database/database"
import { ProjectV2 } from "../src/project"
import { ProjectTable } from "../src/project/sql"
import { AbsolutePath } from "../src/schema"
import type { entriesForRunner, runnerCacheStats } from "../src/session/history"
import { SessionMessage } from "../src/session/message"
import { SessionSchema } from "../src/session/schema"
import { SessionMessageTable, SessionTable } from "../src/session/sql"

// Run in Actions in a fresh process for each variant. See docs/specs/v2/session-history-benchmarks.md.
if (process.env.GITHUB_ACTIONS !== "true") throw new Error("History benchmarks run only in GitHub Actions")
const variant = process.env.BENCHMARK_VARIANT
if (variant !== "baseline" && variant !== "candidate") throw new Error("BENCHMARK_VARIANT must be baseline or candidate")
const sourceSHA = process.env.BENCHMARK_SOURCE_SHA
const sourceTree = process.env.BENCHMARK_SOURCE_TREE
const harnessSHA = process.env.GITHUB_SHA
const harnessTree = process.env.BENCHMARK_HARNESS_TREE
if ([sourceSHA, sourceTree, harnessSHA, harnessTree].some((value) => !value || !/^[a-f0-9]{40}$/.test(value)))
  throw new Error("Benchmark source and harness commit/tree metadata must be full Git object IDs")
const moduleURL = new URL(variant === "baseline" ? "../src/session/history.benchmark-baseline.ts" : "../src/session/history.ts", import.meta.url)
const source = Buffer.from(await Bun.file(moduleURL).arrayBuffer())
const sourceBlob = createHash("sha1").update(`blob ${source.length}\0`).update(source).digest("hex")
if (sourceBlob !== process.env.BENCHMARK_SOURCE_BLOB) throw new Error("History source does not match the recorded Git blob")
const harness = Buffer.from(await Bun.file(import.meta.path).arrayBuffer())
const provenance = { variant, sourceSHA, sourceTree, sourceBlob, harnessSHA, harnessTree,
  harnessBlob: createHash("sha1").update(`blob ${harness.length}\0`).update(harness).digest("hex"),
  bun: Bun.version, platform: process.platform, arch: process.arch, cpu: cpus()[0]?.model, hostMemoryBytes: totalmem() }
const history: { entriesForRunner: typeof entriesForRunner; runnerCacheStats?: typeof runnerCacheStats } = await import(moduleURL.href)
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
      Bun.gc(true)
      const before = process.memoryUsage()
      const memory = { sampledPeakRssBytes: before.rss, sampledPeakHeapUsedBytes: before.heapUsed }
      const cold: number[] = []
      const warm: number[] = []
      for (let pass = 0; pass <= passes; pass++) {
        for (const id of ids) {
          const start = performance.now()
          const entries = yield* history.entriesForRunner(db, id, -1)
          ;(pass === 0 ? cold : warm).push(performance.now() - start)
          if (entries.length !== rows) throw new Error("History benchmark returned an incomplete window")
          const usage = process.memoryUsage()
          memory.sampledPeakRssBytes = Math.max(memory.sampledPeakRssBytes, usage.rss)
          memory.sampledPeakHeapUsedBytes = Math.max(memory.sampledPeakHeapUsedBytes, usage.heapUsed)
        }
      }
      Bun.gc(true)
      const retained = process.memoryUsage()
      return { benchmark: "session-history", ...provenance, rows, activeSessions: count, passes,
        coldSamples: cold.length, warmSamples: warm.length, coldP50Ms: percentile(cold, 0.5),
        coldP95Ms: percentile(cold, 0.95), warmP50Ms: percentile(warm, 0.5), warmP95Ms: percentile(warm, 0.95),
        ...memory, beforeRssBytes: before.rss, beforeHeapUsedBytes: before.heapUsed,
        retainedRssBytes: retained.rss, retainedHeapUsedBytes: retained.heapUsed,
        cache: history.runnerCacheStats?.(db) ?? null, samplesMs: { cold, warm } }
    }).pipe(Effect.provide(Database.layerFromPath(":memory:"))))
    console.log(JSON.stringify(result))
    Bun.gc(true)
  }
}
