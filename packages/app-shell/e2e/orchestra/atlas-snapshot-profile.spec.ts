import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { gunzipSync, gzipSync } from "node:zlib"
import { expect, test } from "@playwright/test"
import { AtlasSnapshotResult } from "@orchestra/schema/atlas-screen"
import { Schema } from "effect"
import { startAtlasNative } from "../performance/atlas/atlas-native.fixture"

test.describe.configure({ mode: "serial", retries: 0 })

// Manual diagnosis, not coverage or performance acceptance: one index, one preparation, three sequential warm reads.
test("profiles three fresh native Atlas snapshot responses @production-channel", async ({}, testInfo) => {
  testInfo.setTimeout(1_500_000)
  const receiptPath = testInfo.outputPath("atlas-snapshot-diagnostic-receipt.json")
  const reads: Record<string, unknown>[] = []
  const profiles: Record<string, unknown>[] = []
  const receipt: Record<string, unknown> = {
    schemaVersion: 1, kind: "atlas-snapshot-warm-diagnostic", state: "preparing",
    qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED", revision: process.env.GITHUB_SHA ?? null,
    plannedPreparations: 1, plannedWarmReads: 3, benchmarkSamples: 0, reads, profiles,
    limitations: [
      "One isolated indexed checkout, not three independent native preparations or a percentile population.",
      "No browser fixture or renderer interaction is opened; no UI, first-paint or human acceptance follows.",
      "HTTP client clocks include sampler overhead and report preservation; compare handler CPU stacks separately.",
      "Equal response bytes prove observed equality, not that the HTTP cache was used.",
    ],
  }
  const failures: unknown[] = []
  let native: Awaited<ReturnType<typeof startAtlasNative>> | undefined
  try {
    assert.equal(process.env.CI, "true")
    assert.equal(process.platform, "linux")
    assert.ok(process.env.GITHUB_WORKSPACE && process.env.GITHUB_SHA)
    expect(testInfo.config.metadata.bundle).toBe("production")
    expect(testInfo.config.configFile?.replaceAll("\\", "/")).toMatch(/\/e2e\/playwright\.production\.config\.ts$/)
    expect(testInfo.config.workers).toBe(1)
    expect(testInfo.retry).toBe(0)
    expect(testInfo.repeatEachIndex).toBe(0)
    const selectionBytes = readFileSync(join(process.env.GITHUB_WORKSPACE, "test-ci-evidence/playwright-selection.json"))
    const selection = JSON.parse(selectionBytes.toString("utf8")) as {
      config: { projects: { name: string; repeatEach: number }[] }
    }
    const projects = selection.config.projects.filter((project) => project.name === testInfo.project.name)
    expect(projects).toHaveLength(1)
    expect(projects[0]!.repeatEach).toBe(1)
    receipt.runnerSelectionSha256 = createHash("sha256").update(selectionBytes).digest("hex")

    native = await startAtlasNative(testInfo, { snapshotProfile: true })
    receipt.ready = native.ready
    const preparation = Schema.decodeUnknownSync(Schema.Struct({
      snapshotPreparation: Schema.Struct({
        status: Schema.Number, contentType: Schema.NullOr(Schema.String), bytes: Schema.Number,
        sha256: Schema.String, file: Schema.String,
      }),
    }))(JSON.parse(readFileSync(native.receiptPath, "utf8"))).snapshotPreparation
    expect(preparation).toMatchObject({ status: 200, file: "atlas-snapshot-body-0.json.gz" })
    expect(preparation.bytes).toBeGreaterThan(0)
    const original = gunzipSync(readFileSync(testInfo.outputPath(preparation.file)))
    expect(original.length).toBe(preparation.bytes)
    expect(createHash("sha256").update(original).digest("hex")).toBe(preparation.sha256)
    receipt.preparation = preparation
    await testInfo.attach("atlas-snapshot-body-0", {
      path: testInfo.outputPath(preparation.file), contentType: "application/gzip",
    })

    const url = new URL("/api/atlas/snapshot", native.ready.origin)
    url.searchParams.set("location[directory]", native.ready.directory)
    for (const sequence of [1, 2, 3]) {
      const began = performance.now()
      const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(120_000) })
      const headersMs = performance.now() - began
      const bytes = Buffer.from(await response.arrayBuffer())
      const clientToBodyMs = performance.now() - began
      const file = `atlas-snapshot-body-${sequence}.json.gz`
      writeFileSync(testInfo.outputPath(file), gzipSync(bytes))
      const digest = createHash("sha256").update(bytes).digest("hex")
      const observation: Record<string, unknown> = {
        sequence, status: response.status, url: response.url, contentType: response.headers.get("content-type"),
        headersMs, clientToBodyMs, bytes: bytes.length, sha256: digest, file,
        sameBytesAsPreparation: bytes.equals(original),
      }
      reads.push(observation)
      await testInfo.attach(`atlas-snapshot-body-${sequence}`, {
        path: testInfo.outputPath(file), contentType: "application/gzip",
      })
      expect(response.status).toBe(200)
      expect(response.url).toBe(url.toString())
      expect(response.headers.get("content-type")).toBe(preparation.contentType)
      expect(bytes.length).toBe(preparation.bytes)
      expect(bytes.equals(original)).toBe(true)
      const snapshot = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasSnapshotResult }))(
        JSON.parse(bytes.toString("utf8")),
      ).data
      assert.ok(snapshot.state === "ok" && snapshot.readManifest && snapshot.catalog)
      expect(snapshot.readManifest.manifestId).toBe(native.ready.manifestId)
      expect(snapshot.readManifest.projectId).toBe(native.ready.projectId)
      expect(snapshot.readManifest.code?.revision).toBe(process.env.GITHUB_SHA)
      expect(snapshot.readManifest.index?.state).toBe("available")
      expect(snapshot.catalog.nodes.length).toBe(native.ready.catalogObjects)
      expect(snapshot.catalog.edges.length).toBe(native.ready.catalogEdges)
      observation.manifestId = snapshot.readManifest.manifestId
      observation.catalogObjects = snapshot.catalog.nodes.length
      observation.catalogEdges = snapshot.catalog.edges.length
    }
  } catch (error) {
    failures.push(error)
  } finally {
    try {
      const completed = await native?.close()
      receipt.native = completed
      if (native) {
        expect(completed).toMatchObject({
          state: "completed",
          cleanup: { originalStorePreserved: true, trackedSourcesPreserved: true, onlyGeneratedIndexRemoved: true },
        })
        const requests = Schema.decodeUnknownSync(Schema.Struct({
          httpRequests: Schema.Array(Schema.Struct({ method: Schema.String, path: Schema.String, status: Schema.Number })),
        }))(completed).httpRequests
        expect(requests).toEqual([0, 1, 2, 3].map(() => ({
          method: "GET", path: "/api/atlas/snapshot", status: 200,
        })))
      }
    } catch (error) {
      failures.push(error)
    }
    for (const sequence of [1, 2, 3]) {
      try {
        const file = `atlas-snapshot-profile-${sequence}.json.gz`
        const path = testInfo.outputPath(file)
        expect(existsSync(path), `Missing profile ${sequence}; absent is not a zero-cost read`).toBe(true)
        const compressed = readFileSync(path)
        const bytes = gunzipSync(compressed)
        await testInfo.attach(`atlas-snapshot-profile-${sequence}`, { path, contentType: "application/gzip" })
        const value = JSON.parse(bytes.toString("utf8")) as Record<string, unknown>
        profiles.push({
          file, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"),
          compressedBytes: compressed.length, compressedSha256: createHash("sha256").update(compressed).digest("hex"),
          sequence, handlerElapsedMs: value.handlerElapsedMs, profileWindowMs: value.profileWindowMs,
          processCpuMicroseconds: value.processCpuMicroseconds,
        })
        expect(value).toMatchObject({
          kind: "atlas-snapshot-warm-request-profile", qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED",
          sourceRevision: process.env.GITHUB_SHA, sequence,
          request: { method: "GET", path: "/api/atlas/snapshot" },
          handlerOutcome: "returned-response", status: 200, bodyUsed: false,
          samplerState: "collected", sampleIntervalMicroseconds: 5000,
          profile: {
            functions: expect.stringMatching(/Total samples:\s*[1-9]\d*/),
            bytecodes: expect.any(String), stackTraces: expect.anything(),
          },
        })
      } catch (error) {
        failures.push(error)
      }
    }
    receipt.state = failures.length ? "blocked" : "completed"
    receipt.errors = failures.map((error) => error instanceof Error ? (error.stack ?? error.message) : String(error))
    writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n")
    await testInfo.attach("atlas-snapshot-diagnostic-receipt", { path: receiptPath, contentType: "application/json" })
    process.stdout.write(`ATLAS_SNAPSHOT_DIAGNOSTIC ${JSON.stringify({
      state: receipt.state, revision: receipt.revision, qualification: receipt.qualification,
      reads, profiles, errors: receipt.errors,
    })}\n`)
  }
  if (failures.length) throw new AggregateError(failures, "Atlas snapshot warm diagnosis failed")
})

