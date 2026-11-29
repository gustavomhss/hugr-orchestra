import { DateTime, Effect, Stream } from "effect"
import { createHash } from "node:crypto"
import { cpus, totalmem } from "node:os"
import { AgentV2 } from "@orchestra/core/agent"
import { ClaudeCodeAccount } from "@orchestra/core/claude-code-account"
import { ProjectV2 } from "@orchestra/core/project"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionMessage } from "@orchestra/core/session/message"
import type { ExecutionHost } from "@orchestra/core/session/runner"
import { SessionSchema } from "@orchestra/core/session/schema"
import { ClaudeCodeSDK } from "../src/sdk"
import { ClaudeCodeDelivery } from "../src/v2/delivery"
import type { make } from "../src/v2/host"

// The real host's already-delivered-history path. The SDK seam refuses every query; no provider is contacted.
// Baseline and candidate use the same history and harness in separate Actions processes.
if (process.env.GITHUB_ACTIONS !== "true") throw new Error("Delivery benchmarks run only in GitHub Actions")
const variant = process.env.BENCHMARK_VARIANT
if (variant !== "baseline" && variant !== "candidate") throw new Error("BENCHMARK_VARIANT must be baseline or candidate")
const sourceSHA = process.env.BENCHMARK_SOURCE_SHA
const sourceTree = process.env.BENCHMARK_SOURCE_TREE
const harnessSHA = process.env.GITHUB_SHA
const harnessTree = process.env.BENCHMARK_HARNESS_TREE
if ([sourceSHA, sourceTree, harnessSHA, harnessTree].some((value) => !value || !/^[a-f0-9]{40}$/.test(value)))
  throw new Error("Benchmark source and harness commit/tree metadata must be full Git object IDs")
const moduleURL = new URL(variant === "baseline" ? "../src/v2/host.benchmark-baseline.ts" : "../src/v2/host.ts", import.meta.url)
const source = Buffer.from(await Bun.file(moduleURL).arrayBuffer())
const sourceBlob = createHash("sha1").update(`blob ${source.length}\0`).update(source).digest("hex")
if (sourceBlob !== process.env.BENCHMARK_SOURCE_BLOB) throw new Error("Claude host source does not match the recorded Git blob")
const harness = Buffer.from(await Bun.file(import.meta.path).arrayBuffer())
const provenance = { variant, sourceSHA, sourceTree, sourceBlob, harnessSHA, harnessTree,
  harnessBlob: createHash("sha1").update(`blob ${harness.length}\0`).update(harness).digest("hex"),
  bun: Bun.version, platform: process.platform, arch: process.arch, cpu: cpus()[0]?.model, hostMemoryBytes: totalmem() }
const hostModule: { make: typeof make } = await import(moduleURL.href)
const sizes = (process.env.HISTORY_ROWS ?? "1000,10000,50000").split(",").map(Number)
const sessions = (process.env.HISTORY_SESSIONS ?? "1,8,40").split(",").map(Number)
const passes = Number(process.env.DELIVERY_PASSES ?? "10")
if ([...sizes, ...sessions, passes].some((value) => !Number.isSafeInteger(value) || value <= 0))
  throw new Error("Delivery benchmark dimensions must be positive integers")
const percentile = (values: number[], fraction: number) => values.toSorted((a, b) => a - b)[Math.ceil(values.length * fraction) - 1]
const host = await Effect.runPromise(hostModule.make.pipe(
  Effect.provideService(ClaudeCodeSDK.Service, { query: () => { throw new Error("Delivery benchmark attempted a provider query") } }),
  Effect.provideService(ClaudeCodeSDK.Environment, {}),
  Effect.provide(ClaudeCodeAccount.layer),
))

for (const rows of sizes) {
  for (const count of sessions) {
    const migrations: number[] = []
    const metadata = { legacyStateBytes: 0, storedStateBytes: 0 }
    const turns = Array.from({ length: count }, (_, session) => {
      const id = SessionSchema.ID.make(`ses_bench_${session}`)
      const created = DateTime.makeUnsafe(0)
      const history = Array.from({ length: rows }, (_, seq) => SessionMessage.User.make({
        id: SessionMessage.ID.make(`msg_${id}_${seq}`), type: "user", text: "benchmark prompt",
        files: [], agents: [], time: { created: DateTime.makeUnsafe(seq) },
      }))
      const historyEntries = history.map((message, seq) => ({ seq, message }))
      const legacy = { delivered: history.map((message) => message.id) }
      const start = performance.now()
      const stored = variant === "baseline" ? legacy : ClaudeCodeDelivery.select({ history, historyEntries }, legacy).acknowledge(legacy, [])
      if (variant === "candidate") migrations.push(performance.now() - start)
      metadata.legacyStateBytes += Buffer.byteLength(JSON.stringify(legacy))
      metadata.storedStateBytes += Buffer.byteLength(JSON.stringify(stored))
      return {
        session: SessionSchema.Info.make({ id, projectID: ProjectV2.ID.global, title: id,
          location: { directory: AbsolutePath.make("/benchmark") }, cost: 0,
          tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }, time: { created, updated: created } }),
        agent: AgentV2.Info.empty(AgentV2.ID.make("benchmark")), model: undefined,
        system: [], context: [], history, historyEntries, tools: [],
        execute: () => Effect.die("Delivery benchmark attempted a tool"),
        authorize: () => Effect.die("Delivery benchmark attempted tool authorization"),
        question: () => Effect.die("Delivery benchmark attempted a question"),
        memory: { recall: Effect.succeed(undefined), archive: () => Effect.void },
        steers: Stream.empty, consumed: () => Effect.void, notify: () => Effect.void, todos: () => Effect.void,
        state: { get: Effect.succeed(stored), update: () => Effect.die("Already-delivered history must not mutate host state") },
      } satisfies ExecutionHost.Turn
    })
    Bun.gc(true)
    const before = process.memoryUsage()
    const memory = { sampledPeakRssBytes: before.rss, sampledPeakHeapUsedBytes: before.heapUsed }
    const cold: number[] = []
    const warm: number[] = []
    for (let pass = 0; pass <= passes; pass++) {
      for (const turn of turns) {
        const start = performance.now()
        const events = Array.from(await Effect.runPromise(Stream.runCollect(host.stream(turn))))
        ;(pass === 0 ? cold : warm).push(performance.now() - start)
        if (events.length !== 2 || events[0].type !== "step-start" || events[1].type !== "step-finish")
          throw new Error("Already-delivered history did not stop without provider work")
        const usage = process.memoryUsage()
        memory.sampledPeakRssBytes = Math.max(memory.sampledPeakRssBytes, usage.rss)
        memory.sampledPeakHeapUsedBytes = Math.max(memory.sampledPeakHeapUsedBytes, usage.heapUsed)
      }
    }
    Bun.gc(true)
    const retained = process.memoryUsage()
    console.log(JSON.stringify({ benchmark: "claude-delivery", scenario: "already-delivered-host-turn", ...provenance,
      rows, activeSessions: count, passes, coldSamples: cold.length, warmSamples: warm.length,
      coldP50Ms: percentile(cold, 0.5), coldP95Ms: percentile(cold, 0.95),
      warmP50Ms: percentile(warm, 0.5), warmP95Ms: percentile(warm, 0.95),
      migrationP50Ms: migrations.length ? percentile(migrations, 0.5) : null,
      migrationP95Ms: migrations.length ? percentile(migrations, 0.95) : null,
      ...metadata, ...memory, beforeRssBytes: before.rss, beforeHeapUsedBytes: before.heapUsed,
      retainedRssBytes: retained.rss, retainedHeapUsedBytes: retained.heapUsed,
      samplesMs: { cold, warm, migrations } }))
  }
}
