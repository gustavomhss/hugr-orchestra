import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "@playwright/test"
import { AtlasSnapshotResult } from "@orchestra/schema/atlas-screen"
import { Schema } from "effect"
import { startAtlasNative } from "../performance/atlas/atlas-native.fixture"

test("profiles the real Atlas snapshot handler without performance certification @production-channel", async ({}, testInfo) => {
  testInfo.setTimeout(1_500_000)
  const receiptPath = testInfo.outputPath("atlas-snapshot-profile-receipt.json")
  const receipt: Record<string, unknown> = {
    schemaVersion: 1,
    kind: "atlas-snapshot-handler-diagnostic",
    qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED",
    revision: process.env.GITHUB_SHA ?? null,
    state: "preparing",
    benchmarkSamples: 0,
    performanceMetrics: null,
    limitation: "Two sequential native HTTP snapshot reads over the whole indexed checkout; no browser journey, normal benchmark samples, p95 or human acceptance.",
  }
  const errors: unknown[] = []
  let native: Awaited<ReturnType<typeof startAtlasNative>> | undefined
  try {
    assert.ok(process.env.GITHUB_WORKSPACE)
    assert.equal(testInfo.config.metadata.bundle, "production")
    assert.equal(testInfo.config.workers, 1)
    assert.equal(testInfo.project.retries, 0)
    assert.equal(testInfo.retry, 0)
    assert.equal(testInfo.repeatEachIndex, 0)
    const selectionBytes = readFileSync(join(process.env.GITHUB_WORKSPACE, "test-ci-evidence/playwright-selection.json"))
    const selection = JSON.parse(selectionBytes.toString("utf8")) as {
      config: { projects: { name: string; repeatEach: number }[] }
    }
    const projects = selection.config.projects.filter((project) => project.name === testInfo.project.name)
    assert.equal(projects.length, 1)
    assert.equal(projects[0]!.repeatEach, 1)
    receipt.runnerSelectionSha256 = createHash("sha256").update(selectionBytes).digest("hex")
    native = await startAtlasNative(testInfo, { readProfile: true })
    receipt.ready = native.ready
    expect(native.ready.indexedDocuments).toBeGreaterThan(0)
    const url = new URL("/api/atlas/snapshot", native.ready.origin)
    url.searchParams.set("location[directory]", native.ready.directory)
    const response = await fetch(url)
    assert.equal(response.status, 200)
    const snapshot = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasSnapshotResult }))(await response.json()).data
    assert.ok(snapshot.state === "ok" && snapshot.readManifest && snapshot.catalog)
    assert.equal(snapshot.readManifest.manifestId, native.ready.manifestId)
    assert.equal(snapshot.readManifest.projectId, native.ready.projectId)
    assert.equal(snapshot.readManifest.code?.revision, process.env.GITHUB_SHA)
    assert.equal(snapshot.readManifest.index?.state, "available")
    assert.equal(snapshot.catalog.nodes.length, native.ready.catalogObjects)
    assert.equal(snapshot.catalog.edges.length, native.ready.catalogEdges)
    receipt.secondSnapshot = { status: response.status, manifestId: snapshot.readManifest.manifestId }
  } catch (error) {
    errors.push(error)
  } finally {
    try {
      receipt.native = await native?.close()
      if (native) expect(receipt.native).toMatchObject({
        state: "completed",
        cleanup: { originalStorePreserved: true, trackedSourcesPreserved: true, onlyGeneratedIndexRemoved: true },
      })
    } catch (error) {
      errors.push(error)
    }
    try {
      const profiles = []
      for (const file of readdirSync(testInfo.outputDir).filter((name) => /^atlas-snapshot-profile-\d+\.json$/.test(name)).sort()) {
        const path = testInfo.outputPath(file)
        const bytes = readFileSync(path)
        await testInfo.attach(file, { path, contentType: "application/json" })
        const value: unknown = JSON.parse(bytes.toString("utf8"))
        profiles.push({ file, sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length })
        expect(value).toMatchObject({
          kind: "atlas-snapshot-handler-cpu-profile", qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED",
          revision: process.env.GITHUB_SHA, sequence: profiles.length - 1,
          response: { status: 200, bodyUsed: false }, sampleIntervalMicroseconds: 1_000,
          profile: {
            functions: expect.stringMatching(/Total samples:\s*[1-9]\d*/),
            bytecodes: expect.any(String), stackTraces: expect.anything(),
          },
        })
      }
      receipt.profiles = profiles
      if (errors.length === 0) assert.equal(profiles.length, 2, "Expected preparatory and warm snapshot profiles")
    } catch (error) {
      errors.push(error)
    }
    receipt.state = errors.length ? "blocked" : "completed"
    receipt.errors = errors.map((error) => error instanceof Error ? error.message : String(error))
    writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n")
    await testInfo.attach("atlas-snapshot-profile-receipt", { path: receiptPath, contentType: "application/json" })
  }
  if (errors.length) throw new AggregateError(errors, "Atlas snapshot profiling failed")
})
