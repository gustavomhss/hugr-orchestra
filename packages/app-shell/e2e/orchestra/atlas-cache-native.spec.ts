import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "@playwright/test"
import { startAtlasNative } from "../performance/atlas/atlas-native.fixture"

test("observes real native Atlas cache admission without performance certification @production-channel", async ({}, testInfo) => {
  testInfo.setTimeout(1_500_000)
  const receiptPath = testInfo.outputPath("atlas-cache-native-spec-receipt.json")
  const receipt: Record<string, unknown> = {
    schemaVersion: 1,
    kind: "atlas-cache-native-spec",
    qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED",
    revision: process.env.GITHUB_SHA ?? null,
    state: "preparing",
    benchmarkSamples: 0,
    performanceMetrics: null,
    scope: "One real native setup; three fresh reads in one diagnostic response-cache factory and three canonical references over those same captures.",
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
    native = await startAtlasNative(testInfo, { cacheProbe: true })
    receipt.ready = native.ready
    expect(native.ready.indexedDocuments).toBeGreaterThan(0)
    const diagnostic = JSON.parse(readFileSync(testInfo.outputPath("atlas-cache-native-receipt.json"), "utf8"))
    expect(diagnostic).toMatchObject({
      state: "completed",
      qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED",
      revision: process.env.GITHUB_SHA,
      counters: { factoryReadCalls: 3, completedNativeReads: 3, canonicalReferenceRequests: 3 },
      summary: { observations: 3, everyCanonicalResponseEqual: true },
      benchmarkSamples: 0,
      performanceMetrics: null,
    })
    // A complete, honest fallback is a valid diagnostic result; never force or fabricate a cache hit.
    expect(diagnostic.samples).toHaveLength(3)
    receipt.diagnosticSummary = diagnostic.summary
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
      const files = []
      for (const name of readdirSync(testInfo.outputDir).filter((name) =>
        name === "atlas-cache-native-receipt.json" || /^atlas-cache-native-response-[0-2]\.json\.gz$/.test(name)).sort()) {
        const path = testInfo.outputPath(name)
        const bytes = readFileSync(path)
        files.push({ file: name, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") })
        await testInfo.attach(name, { path, contentType: name.endsWith(".gz") ? "application/gzip" : "application/json" })
      }
      receipt.files = files
      if (errors.length === 0) {
        assert.ok(existsSync(testInfo.outputPath("atlas-cache-native-receipt.json")))
        assert.equal(files.length, 4)
      }
    } catch (error) {
      errors.push(error)
    }
    receipt.state = errors.length ? "blocked" : "completed"
    receipt.errors = errors.map((error) => error instanceof Error ? error.message : String(error))
    writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n")
    await testInfo.attach("atlas-cache-native-spec-receipt", { path: receiptPath, contentType: "application/json" })
  }
  if (errors.length) throw new AggregateError(errors, "Atlas native cache diagnostic failed")
})
