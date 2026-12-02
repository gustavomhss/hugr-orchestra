import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "@playwright/test"
import { Schema } from "effect"
import { AtlasSnapshotResult } from "@orchestra/schema/atlas-screen"
import { captureAtlasReadBody } from "./atlas-native-read.diagnostics"
import { startAtlasNative } from "./atlas-native.fixture"

test.describe.configure({ mode: "serial", retries: 0 })

// Manual HTTP diagnosis: each official repeat has one native index, one routes instance and three reads.
// No browser interaction, benchmark percentile, cache-hit inference, or UX qualification is produced here.
test("diagnoses native Atlas snapshot read costs @production-channel", async ({}, testInfo) => {
  testInfo.setTimeout(1_500_000)
  assert.equal(process.env.CI, "true")
  assert.equal(process.platform, "linux")
  assert.ok(process.env.GITHUB_WORKSPACE && process.env.GITHUB_SHA)
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(testInfo.config.configFile?.replaceAll("\\", "/")).toMatch(/\/e2e\/performance\/playwright\.config\.ts$/)
  expect(process.env.RESEARCH_BENCH_RENDERER).toBe("current")
  expect(process.env.RESEARCH_BENCH_REVISION).toBe(process.env.GITHUB_SHA)
  expect(testInfo.config.workers).toBe(1)
  expect([0, 1, 2]).toContain(testInfo.repeatEachIndex)
  expect(testInfo.retry).toBe(0)
  const selectionBytes = readFileSync(join(process.env.GITHUB_WORKSPACE, "test-ci-evidence/playwright-selection.json"))
  const selection = JSON.parse(selectionBytes.toString("utf8")) as {
    config: { projects: { name: string; repeatEach: number }[] }
  }
  const projects = selection.config.projects.filter((project) => project.name === testInfo.project.name)
  expect(projects).toHaveLength(1)
  expect(projects[0]!.repeatEach).toBe(3)

  const bodyProof = Schema.Struct({
    status: Schema.Number, bytes: Schema.Number, sha256: Schema.String, file: Schema.String,
    manifestId: Schema.String, projectId: Schema.String, revision: Schema.String,
  })
  const observations = Schema.Struct({
    enabled: Schema.Boolean, overflow: Schema.Number, emissionFailures: Schema.Number,
    observations: Schema.Array(Schema.Struct({
      sequence: Schema.Number, status: Schema.NullOr(Schema.Number), returnedResponse: Schema.Boolean,
      handlerMs: Schema.Number, nativeSpanCount: Schema.Number,
      nativeSpans: Schema.Array(Schema.Struct({ name: Schema.String, durationMs: Schema.Number, outcome: Schema.String })),
    })),
  })
  const reads: Record<string, unknown>[] = []
  const receipt: Record<string, unknown> = {
    schemaVersion: 1, kind: "atlas-native-read-diagnostic", state: "preparing",
    revision: process.env.GITHUB_SHA, qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED",
    runnerSelectionSha256: createHash("sha256").update(selectionBytes).digest("hex"),
    repeatEachIndex: testInfo.repeatEachIndex, effectiveRepeats: projects[0]!.repeatEach, retry: testInfo.retry,
    plannedHttpReadsPerRepeat: 3, plannedTotalHttpReads: 9, reads, benchmarkSamples: 0, cacheReuse: "NOT_OBSERVED",
    build: {
      configFile: testInfo.config.configFile, bundle: testInfo.config.metadata.bundle,
      benchmarkRenderer: process.env.RESEARCH_BENCH_RENDERER, benchmarkRevision: process.env.RESEARCH_BENCH_REVISION,
      browserInteraction: false,
    },
    limitation: "Native span versus total handler only; residual includes routing, admission, comparison, encoding and scheduling. HTTP client timings exclude body hashing, compression and parsing. No cache-hit, p95, renderer or human acceptance claim.",
  }
  const receiptPath = testInfo.outputPath("atlas-read-diagnostic-receipt.json")
  const save = () => {
    const bytes = JSON.stringify(receipt, null, 2) + "\n"
    writeFileSync(receiptPath, bytes)
    process.stdout.write(`ATLAS_READ_DIAGNOSTIC ${JSON.stringify({
      revision: receipt.revision, state: receipt.state, qualification: receipt.qualification,
      repeatEachIndex: receipt.repeatEachIndex, effectiveRepeats: receipt.effectiveRepeats,
      receiptSha256: createHash("sha256").update(bytes).digest("hex"), reads,
    })}\n`)
  }
  let native: Awaited<ReturnType<typeof startAtlasNative>> | undefined
  let failure: unknown
  try {
    save()
    native = await startAtlasNative(testInfo, { readDiagnostics: true })
    const preparationReceipt = Schema.decodeUnknownSync(Schema.Struct({
      readPreparation: bodyProof,
      webUI: Schema.Struct({ htmlSha256: Schema.String, renderer: Schema.String }),
    }))(
      JSON.parse(readFileSync(native.receiptPath, "utf8")),
    )
    const prepared = preparationReceipt.readPreparation
    expect(prepared).toMatchObject({
      status: 200, file: "atlas-read-body-0.json.gz", manifestId: native.ready.manifestId,
      projectId: native.ready.projectId, revision: process.env.GITHUB_SHA,
    })
    expect(prepared.bytes).toBeGreaterThan(0)
    expect(prepared.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(preparationReceipt.webUI.htmlSha256).toMatch(/^[a-f0-9]{64}$/)
    receipt.preparation = prepared
    receipt.webUI = preparationReceipt.webUI
    receipt.ready = native.ready
    const url = new URL("/api/atlas/snapshot", native.ready.origin)
    url.searchParams.set("location[directory]", native.ready.directory)
    for (const index of [1, 2]) {
      const began = performance.now()
      const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(120_000) })
      const headersMs = performance.now() - began
      const captured = await captureAtlasReadBody(
        response, testInfo.outputPath(`atlas-read-body-${index}.json.gz`),
        Schema.decodeUnknownSync(Schema.Struct({ data: AtlasSnapshotResult })),
      )
      expect(response.status).toBe(200)
      expect(response.url).toBe(url.toString())
      expect(captured.receipt.bytes).toBeGreaterThan(0)
      if (captured.receipt.declaredBytes !== null)
        expect(Number(captured.receipt.declaredBytes)).toBe(captured.receipt.bytes)
      const snapshot = captured.value.data
      expect(snapshot.state).toBe("ok")
      if (snapshot.state !== "ok" || !snapshot.readManifest || !snapshot.catalog)
        throw new Error("Snapshot diagnostic requires the real native catalog and read manifest")
      expect(snapshot.readManifest.manifestId).toBe(native.ready.manifestId)
      expect(snapshot.readManifest.projectId).toBe(native.ready.projectId)
      expect(snapshot.readManifest.code?.revision).toBe(process.env.GITHUB_SHA)
      expect(snapshot.catalog.nodes.length).toBe(native.ready.catalogObjects)
      expect(snapshot.catalog.edges.length).toBe(native.ready.catalogEdges)
      reads.push({
        index, ...captured.receipt, headersMs, clientToBodyMs: captured.bodyCompleteAt - began,
        manifestId: snapshot.readManifest.manifestId, projectId: snapshot.readManifest.projectId,
        revision: snapshot.readManifest.code?.revision,
        sameBytesAsPreparation: captured.receipt.sha256 === prepared.sha256,
      })
      receipt.state = "read-completed-cleanup-pending"
      save()
    }
  } catch (error) {
    failure = error
  } finally {
    try {
      const completed = await native?.close()
      if (native) {
        expect(completed?.cleanup).toMatchObject({ originalStorePreserved: true, trackedSourcesPreserved: true })
        const observed = Schema.decodeUnknownSync(observations)(completed?.readDiagnostics)
        expect(observed).toMatchObject({ enabled: true, overflow: 0, emissionFailures: 0 })
        expect(observed.observations.map((record) => record.sequence)).toEqual([1, 2, 3])
        for (const record of observed.observations) {
          expect(record).toMatchObject({ status: 200, returnedResponse: true, nativeSpanCount: 1 })
          expect(record.nativeSpans).toHaveLength(1)
          expect(record.nativeSpans[0]).toMatchObject({ name: "AtlasSurface.snapshot", outcome: "Success" })
          expect(Number.isFinite(record.handlerMs) && record.handlerMs >= 0).toBe(true)
          expect(Number.isFinite(record.nativeSpans[0]!.durationMs) && record.nativeSpans[0]!.durationMs >= 0).toBe(true)
        }
        receipt.observation = observed
        receipt.cleanup = completed?.cleanup
      }
    } catch (error) {
      failure = failure ? new AggregateError([failure, error], "Read diagnosis and cleanup failed") : error
    }
    receipt.state = failure ? "blocked" : "completed"
    receipt.error = failure instanceof Error ? (failure.stack ?? failure.message) : failure ? String(failure) : null
    save()
    await testInfo.attach("atlas-read-diagnostic-receipt", { path: receiptPath, contentType: "application/json" })
  }
  if (failure) throw failure
})
