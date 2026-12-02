import assert from "node:assert/strict"
import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { profile } from "bun:jsc"

/** Loaded only by --read-profile, after indexing. No response body, headers or query are recorded. */
export function createSnapshotProfiler(output: string) {
  const state = { active: false, sequence: 0 }
  return async (request: Request, handler: (request: Request) => Promise<Response>): Promise<Response> => {
    if (request.method !== "GET" || new URL(request.url).pathname !== "/api/atlas/snapshot")
      return handler(request)
    assert.equal(state.active, false, "Snapshot profiles require sequential requests")
    state.active = true
    const sequence = state.sequence++
    const captured: { response?: Response } = {}
    const started = performance.now()
    try {
      // profile returns the sampling report, not the callback result. Keep the original Response untouched.
      const sampled = await profile(async () => {
        captured.response = await handler(request)
      }, 1_000)
      const profiledEnvelopeMs = performance.now() - started
      assert.ok(captured.response, "The profiled handler did not return a Response")
      assert.equal(captured.response.bodyUsed, false, "The profiler must not consume the HTTP body")
      writeFileSync(join(output, `atlas-snapshot-profile-${sequence}.json`), JSON.stringify({
        schemaVersion: 1,
        kind: "atlas-snapshot-handler-cpu-profile",
        qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED",
        revision: process.env.GITHUB_SHA ?? null,
        bunVersion: Bun.version,
        sequence,
        phase: sequence === 0 ? "preparation-snapshot" : "subsequent-snapshot",
        request: { method: "GET", path: "/api/atlas/snapshot" },
        response: { status: captured.response.status, bodyUsed: captured.response.bodyUsed },
        sampleIntervalMicroseconds: 1_000,
        profiledEnvelopeMs,
        limitation: "Samples cover the Bun thread while web.handler is awaited, including same-thread background work. They exclude index preparation, response body drain and this file write. The envelope includes profiler overhead and is not a normal benchmark sample.",
        profile: sampled,
      }, null, 2) + "\n")
      return captured.response
    } finally {
      state.active = false
    }
  }
}
