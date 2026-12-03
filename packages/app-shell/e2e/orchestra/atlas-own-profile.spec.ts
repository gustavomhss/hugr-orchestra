import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { expect, test } from "@playwright/test"
import { Schema } from "effect"
import { AtlasOwnResult } from "@orchestra/schema/atlas-screen"
import { startAtlasNative } from "../performance/atlas/atlas-native.fixture"
import { prepareNewEvaluationStore } from "../performance/atlas/atlas-new-store.fixture"

// Explicit diagnostic entry point; other native scenarios leave the sampler disabled.
test.describe.configure({ retries: 0 })
test("profile one cold native Ownership HTTP request @production-channel", async ({ request }, testInfo) => {
  test.setTimeout(1_500_000)
  expect(process.platform).toBe("linux")
  expect(process.env.CI).toBe("true")
  expect(process.env.GITHUB_WORKSPACE).toBeTruthy()
  expect(testInfo.retry).toBe(0)
  expect(testInfo.project.retries).toBe(0)
  expect(testInfo.config.workers).toBe(1)
  expect(testInfo.project.repeatEach).toBe(1)
  expect(testInfo.config.metadata.bundle).toBe("production")
  const receipt: Record<string, unknown> = {
    schemaVersion: 1, kind: "atlas-own-http-profile-diagnostic", state: "preparing",
    sourceRevision: process.env.GITHUB_SHA ?? null,
    qualification: "DIAGNOSTIC_ONLY_NOT_A_PERFORMANCE_VERDICT",
    limitations: [
      "A single native HTTP read after the fixture's snapshot; no browser UI interaction or presentation claim.",
      "Uses the same new empty projection and whole-checkout index as native-finding; not historical knowledge.",
      "Profiler overhead is included in client wall duration; no p95 or latency budget verdict.",
    ],
  }
  const receiptPath = testInfo.outputPath("atlas-own-http-profile-receipt.json")
  const failures: unknown[] = []
  let native: Awaited<ReturnType<typeof startAtlasNative>> | undefined
  let newStore: Awaited<ReturnType<typeof prepareNewEvaluationStore>> | undefined
  try {
    newStore = await prepareNewEvaluationStore(process.env.GITHUB_WORKSPACE!)
    receipt.evaluationStore = newStore.receipt
    native = await startAtlasNative(testInfo, { ownProfile: true })
    receipt.native = native.ready
    const url = new URL("/api/atlas/own", native.ready.origin)
    url.searchParams.set("location[directory]", native.ready.directory)
    url.searchParams.set("scope", native.ready.scopeA)
    const startedAt = new Date().toISOString()
    const started = performance.now()
    // Same 120 s cold preparation allowance as native-finding; no request retry or product budget claim.
    const response = await request.get(url.href, { timeout: 120_000, maxRetries: 0, failOnStatusCode: false })
    const bytes = await response.body()
    receipt.http = { request: url.href, startedAt, completedAt: new Date().toISOString(),
      clientWallMs: performance.now() - started, status: response.status(), bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"), retries: 0,
      responseTimeoutMs: 120_000, responseFile: "atlas-own-profile-response.json" }
    const bodyPath = testInfo.outputPath("atlas-own-profile-response.json")
    writeFileSync(bodyPath, bytes)
    await testInfo.attach("atlas-own-profile-response", { path: bodyPath, contentType: "application/json" })
    expect(response.status()).toBe(200)
    const body = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasOwnResult }))(JSON.parse(bytes.toString("utf8"))).data
    expect(body).toMatchObject({ state: "ok", scope: native.ready.scopeA, readRefusal: null })
    const observed = JSON.parse(readFileSync(testInfo.outputPath("atlas-own-profile.json"), "utf8"))
    expect(observed.samplerState).toBe("collected")
    expect(observed.status).toBe(response.status())
    expect(observed.request).toMatchObject({ method: "GET", origin: native.ready.origin,
      path: "/api/atlas/own", scope: native.ready.scopeA, directory: native.ready.directory })
    expect(observed.sourceRevision).toBe(process.env.GITHUB_SHA)
    expect(typeof observed.profile.functions).toBe("string")
    // Bun 1.3.14's runtime test uses .traces; its old d.ts says string[]. Preserve either raw format.
    const samples = Array.isArray(observed.profile.stackTraces)
      ? observed.profile.stackTraces : observed.profile.stackTraces?.traces
    expect(Array.isArray(samples)).toBe(true)
    expect(samples.length).toBeGreaterThan(0)
    receipt.profile = { file: "atlas-own-profile.json", samplerState: observed.samplerState,
      samples: samples.length, handlerElapsedMs: observed.handlerElapsedMs,
      processCpuMicroseconds: observed.processCpuMicroseconds }
  } catch (error) {
    failures.push(error)
  } finally {
    try {
      const closed = await native?.close()
      if (closed) receipt.nativeCleanup = closed.cleanup
    } catch (error) { failures.push(error) }
    try {
      newStore?.close()
      if (newStore) receipt.evaluationStore = newStore.receipt
    } catch (error) { failures.push(error) }
    receipt.state = failures.length ? "blocked-or-partial" : "diagnostic-collected"
    receipt.errors = failures.map((error) => error instanceof Error ? error.message : String(error))
    try {
      writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n")
      await testInfo.attach("atlas-own-http-profile-receipt", { path: receiptPath, contentType: "application/json" })
    } catch (error) { failures.push(error) }
  }
  if (failures.length) throw new AggregateError(failures, "Native Own profiling diagnostic did not complete")
})
