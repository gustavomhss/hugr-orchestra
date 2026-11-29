import { DateTime } from "effect"
import { SessionMessage } from "@orchestra/core/session/message"
import { ClaudeCodeDelivery } from "../src/v2/delivery"

// Hosted benchmark; no provider calls. Includes one legacy migration and steady-state selection/acknowledgement.
const percentile = (values: number[], fraction: number) => values.toSorted((a, b) => a - b)[Math.ceil(values.length * fraction) - 1]
for (const rows of [1_000, 10_000, 50_000]) {
  const history = Array.from({ length: rows }, (_, seq) => SessionMessage.User.make({
    id: SessionMessage.ID.make(`msg_bench_${seq}`), type: "user", text: "benchmark prompt", files: [], agents: [], time: { created: DateTime.makeUnsafe(seq) },
  }))
  const turn = { history, historyEntries: history.map((message, seq) => ({ seq, message })) }
  const legacy = { delivered: history.map((message) => message.id) }
  const migrationStart = performance.now()
  const migration = ClaudeCodeDelivery.select(turn, legacy).acknowledge(legacy, [])
  const migrationMs = performance.now() - migrationStart
  for (const sessions of [1, 8, 40]) {
    const samples: number[] = []
    const rss = { peak: process.memoryUsage().rss }
    for (let pass = 0; pass < 10; pass++) {
      for (let session = 0; session < sessions; session++) {
        const start = performance.now()
        const selected = ClaudeCodeDelivery.select(turn, migration)
        selected.acknowledge(migration, [])
        samples.push(performance.now() - start)
        rss.peak = Math.max(rss.peak, process.memoryUsage().rss)
      }
    }
    console.log(JSON.stringify({ benchmark: "claude-delivery", rows, sessions, migrationMs,
      p50Ms: percentile(samples, 0.5), p95Ms: percentile(samples, 0.95), peakRssBytes: rss.peak,
      legacyStateBytes: Buffer.byteLength(JSON.stringify(legacy)), cursorStateBytes: Buffer.byteLength(JSON.stringify(migration)) }))
  }
}
