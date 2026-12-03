import { profile } from "bun:jsc"
import { writeFileSync } from "node:fs"

/** Diagnostic only: sample the actual native HTTP call once, preserving its value or rejection. */
export async function profileAtlasOwn(
  request: Request,
  handle: (request: Request) => Promise<Response>,
  outputPath: string,
  emit: (phase: string, detail: Record<string, unknown>) => void,
) {
  const url = new URL(request.url)
  const began = performance.now()
  const record: Record<string, unknown> = {
    schemaVersion: 1,
    kind: "atlas-own-request-sampling-diagnostic",
    qualification: "DIAGNOSTIC_ONLY_NOT_A_PERFORMANCE_VERDICT",
    sourceRevision: process.env.GITHUB_SHA ?? null,
    runtime: { bun: Bun.version, platform: process.platform, architecture: process.arch },
    request: { method: request.method, origin: url.origin, path: url.pathname, scope: url.searchParams.get("scope"),
      directory: url.searchParams.get("location[directory]"), at: new Date().toISOString() },
    sampleIntervalMicroseconds: 5000,
    limitations: [
      "The sampler and CPU deltas cover this process during the request; other fibers, GC and native work may contribute.",
      "Sample counts are statistical stack observations, not exact stage durations or exclusive handler CPU.",
      "Profiling and artifact writing add overhead; this request cannot certify a latency budget.",
      "The response body is not consumed or replaced by this observer; the Playwright trace retains its bytes.",
    ],
  }
  // The promise is installed before calling the handler, even if the handler throws synchronously. A profiler
  // failure can therefore never replay a completed or partially completed request.
  let operation: Promise<Response> | undefined
  const execute = () => operation ??= Promise.resolve().then(async () => {
    const started = performance.now()
    const cpu = process.cpuUsage()
    const memory = process.memoryUsage()
    record.handlerStartedAt = new Date().toISOString()
    record.memoryBefore = { rss: memory.rss, heapUsed: memory.heapUsed }
    try {
      const response = await handle(request)
      record.handlerOutcome = "returned-response"
      record.status = response.status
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
  // The host API is still invoked exactly once if profiler initialization itself was unavailable.
  await settled()
  record.profileWindowMs = performance.now() - began
  try {
    writeFileSync(outputPath, JSON.stringify(record) + "\n")
    emit("own-profile-complete", { path: outputPath, state: record.samplerState,
      scope: url.searchParams.get("scope"), handlerElapsedMs: record.handlerElapsedMs,
      processCpuMicroseconds: record.processCpuMicroseconds, qualification: record.qualification })
  } catch {
    // Observation cannot replace the original response or failure; a missing artifact remains unavailable.
  }
  return execute()
}
