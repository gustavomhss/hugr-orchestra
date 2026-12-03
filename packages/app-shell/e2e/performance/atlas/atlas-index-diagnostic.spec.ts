import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "@playwright/test"
import { startAtlasNative } from "./atlas-native.fixture"

test("diagnoses native Atlas index preparation without performance certification @production-channel", async ({ browser }, testInfo) => {
  testInfo.setTimeout(1_500_000)
  const receiptPath = testInfo.outputPath("atlas-index-diagnostic-receipt.json")
  const receipt: Record<string, unknown> = {
    schemaVersion: 1,
    kind: "atlas-index-preparation-diagnostic",
    qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED",
    revision: process.env.GITHUB_SHA ?? null,
    repeatEachIndex: testInfo.repeatEachIndex,
    retry: testInfo.retry,
    state: "preparing",
    benchmarkSamples: 0,
    performanceMetrics: null,
    browserVersion: browser.version(),
    limitation: "Diagnostic readiness and cleanup only; no benchmark samples, p95 qualification or human UX acceptance.",
  }
  const save = () => {
    const bytes = JSON.stringify(receipt, null, 2) + "\n"
    writeFileSync(receiptPath, bytes)
    process.stdout.write(`ATLAS_INDEX_DIAGNOSTIC ${JSON.stringify({
      revision: receipt.revision,
      repeatEachIndex: receipt.repeatEachIndex,
      state: receipt.state,
      qualification: receipt.qualification,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      benchmarkSamples: 0,
    })}\n`)
  }
  save()
  let native: Awaited<ReturnType<typeof startAtlasNative>> | undefined
  let failure: unknown
  try {
    assert.ok(process.env.GITHUB_WORKSPACE)
    assert.equal(testInfo.config.metadata.bundle, "production")
    assert.equal(process.env.RESEARCH_BENCH_RENDERER, "current")
    assert.equal(process.env.RESEARCH_BENCH_REVISION, process.env.GITHUB_SHA)
    assert.equal(testInfo.config.workers, 1)
    assert.equal(testInfo.project.retries, 0)
    assert.equal(testInfo.retry, 0)
    // The same production server and a launched browser remain resident during native preparation.
    assert.equal(browser.isConnected(), true)
    const selectionBytes = readFileSync(join(process.env.GITHUB_WORKSPACE, "test-ci-evidence/playwright-selection.json"))
    const selection = JSON.parse(selectionBytes.toString("utf8")) as {
      config: { projects: { name: string; repeatEach: number }[] }
    }
    const projects = selection.config.projects.filter((project) => project.name === testInfo.project.name)
    assert.equal(projects.length, 1)
    assert.equal(projects[0]!.repeatEach, 3)
    assert.ok(Number.isInteger(testInfo.repeatEachIndex) && testInfo.repeatEachIndex >= 0 && testInfo.repeatEachIndex < 3)
    receipt.runnerRepeats = projects[0]!.repeatEach
    receipt.runnerSelectionSha256 = createHash("sha256").update(selectionBytes).digest("hex")
    receipt.protocolSha256 = createHash("sha256").update(readFileSync(join(process.env.GITHUB_WORKSPACE,
      "docs/specs/atlas-2/execution/evidence/performance-protocol.json"))).digest("hex")
    save()
    native = await startAtlasNative(testInfo, { diagnostics: true })
    expect(native.ready.indexedDocuments).toBeGreaterThan(0)
    expect(native.ready.catalogObjects).toBeGreaterThan(0)
    expect(native.ready.manifestId).not.toBe("")
    receipt.ready = native.ready
    receipt.state = "ready-cleanup-pending"
    save()
  } catch (error) {
    failure = error
  } finally {
    try {
      const completed = await native?.close()
      receipt.native = completed
      if (native) {
        const diagnostic = completed?.diagnostics
        expect(diagnostic).toMatchObject({ enabled: true, indexCalls: 1, indexSettled: 1,
          qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED" })
        assert.ok(diagnostic && typeof diagnostic === "object" && "emittedObservations" in diagnostic)
        assert.ok(typeof diagnostic.emittedObservations === "number" && diagnostic.emittedObservations > 0,
          "The diagnostic helper did not emit any process/resource observations")
        receipt.diagnosticCollection = diagnostic
      }
    } catch (error) {
      failure = failure ? new AggregateError([failure, error], "Diagnostic preparation and cleanup failed") : error
    }
    receipt.state = failure ? "blocked" : "completed"
    receipt.error = failure instanceof Error ? failure.message : failure ? String(failure) : null
    receipt.nativeReceiptPath = native?.receiptPath ?? testInfo.outputPath("atlas-native-receipt.json")
    save()
    await testInfo.attach("atlas-index-diagnostic-receipt", { path: receiptPath, contentType: "application/json" })
  }
  if (failure) throw failure
})
