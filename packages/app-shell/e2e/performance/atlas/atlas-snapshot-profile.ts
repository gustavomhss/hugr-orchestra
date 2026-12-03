import { profile } from "bun:jsc"
import { writeFileSync } from "node:fs"
import { gzipSync } from "node:zlib"

/** Opt-in diagnostic only: sample one real warm HTTP read without consuming its body or replaying the handler. */
export async function profileAtlasSnapshot(
  request: Request,
  handle: (request: Request) => Promise<Response>,
  outputPath: string,
  sequence: number,
  emit: (phase: string, detail: Record<string, unknown>) => void,
) {
  const began = performance.now()
  const record: Record<string, unknown> = {
    schemaVersion: 1,
    kind: "atlas-snapshot-warm-request-profile",
    qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED",
    sourceRevision: process.env.GITHUB_SHA ?? null,
    runtime: { bun: Bun.version, platform: process.platform, architecture: process.arch },
    sequence,
    request: { method: request.method, path: new URL(request.url).pathname },
    sampleIntervalMicroseconds: 5000,
    limitations: [
      "The sampler covers the Bun process during this request; background fibers, GC and native work may contribute.",
      "Counts are sampled stacks, not exact exclusive durations. Inclusive groups can overlap.",
      "Only warm reads after one unprofiled preparatory snapshot are observed; no cold or percentile claim.",
      "Handler time excludes profile serialization, compression and writing; the observed HTTP client time includes them.",
      "The response body is not consumed, cloned or replaced by this observer.",
    ],
  }
  // Install the Promise before invoking the handler. Sampler initialization or shutdown failure cannot replay it.
  let operation: Promise<Response> | undefined
  const execute = () => operation ??= Promise.resolve().then(async () => {
    const started = performance.now()
    const cpu = process.cpuUsage()
    const before = process.memoryUsage()
    record.handlerStartedAt = new Date().toISOString()
    record.memoryBefore = { rss: before.rss, heapUsed: before.heapUsed }
    try {
      const response = await handle(request)
      record.handlerOutcome = "returned-response"
      record.status = response.status
      record.bodyUsed = response.bodyUsed
      return response
    } catch (error) {
      record.handlerOutcome = "rejected"
      throw error
    } finally {
      record.handlerElapsedMs = performance.now() - started
      record.processCpuMicroseconds = process.cpuUsage(cpu)
      record.handlerFinishedAt = new Date().toISOString()
      const after = process.memoryUsage()
      record.memoryAfter = { rss: after.rss, heapUsed: after.heapUsed }
    }
  })
  const settled = () => execute().then(() => undefined, () => undefined)
  try {
    record.profile = await profile(settled, 5000)
    record.samplerState = "collected"
  } catch {
    record.samplerState = "unavailable"
  }
  await settled()
  record.profileWindowMs = performance.now() - began
  try {
    // Lossless preservation keeps every raw sample; no profile is filtered or projected before writing.
    writeFileSync(outputPath, gzipSync(JSON.stringify(record) + "\n"))
    emit("snapshot-profile-complete", { sequence, path: outputPath, state: record.samplerState,
      handlerElapsedMs: record.handlerElapsedMs, processCpuMicroseconds: record.processCpuMicroseconds,
      qualification: record.qualification })
  } catch {
    // A missing artifact fails diagnostic qualification in the spec, never the original HTTP operation.
  }
  return execute()
}

