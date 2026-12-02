import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { cpus, totalmem } from "node:os"
import { join } from "node:path"
import type { ConsoleMessage, Page, Request, Response } from "@playwright/test"
import { atlasHref } from "../../../src/orchestra/chapters/atlas/atlas-route"
import { benchmark, withBenchmarkPage } from "../benchmark"
import { armClick, captureUsefulBitmap, nodeCard, readyView } from "./atlas-measurement"
import type { AtlasCaptureVariant, AtlasExpectedView, AtlasSample } from "./atlas-measurement"
import { prepareAtlasPage, startAtlasNative } from "./atlas-native.fixture"

const variants = ["current", "fast-png", "fast-png-input"] as const satisfies readonly AtlasCaptureVariant[]
const operations = ["cachedScope", "localSelection"] as const
const observationsPerOperation = 6

benchmark("compares Atlas capture instrumentation on the whole indexed checkout @production-channel", async ({ browser, report }, testInfo) => {
  testInfo.setTimeout(1_500_000)
  assert.ok(process.env.GITHUB_WORKSPACE)
  assert.equal(testInfo.config.metadata.bundle, "production")
  assert.equal(process.env.RESEARCH_BENCH_RENDERER, "current")
  assert.equal(testInfo.config.workers, 1)
  assert.equal(testInfo.project.retries, 0)
  assert.equal(testInfo.retry, 0)
  const protocolBytes = readFileSync(join(process.env.GITHUB_WORKSPACE, "docs/specs/atlas-2/execution/evidence/performance-protocol.json"))
  const protocol = JSON.parse(protocolBytes.toString("utf8")) as {
    id: string
    corpus: { scopeA: string; scopeB: string; selection: string[] }
    sampling: { warmupCachedScopeChanges: number; warmupLocalSelections: number }
  }
  assert.equal(protocol.id, "AT2-PERF-ORCHESTRA-CHECKOUT-v1")
  assert.equal(protocol.sampling.warmupCachedScopeChanges, 4)
  assert.equal(protocol.sampling.warmupLocalSelections, 6)
  const selectionBytes = readFileSync(join(process.env.GITHUB_WORKSPACE, "test-ci-evidence/playwright-selection.json"))
  const selection = JSON.parse(selectionBytes.toString("utf8")) as { config: { projects: { name: string; repeatEach: number }[] } }
  const projects = selection.config.projects.filter((project) => project.name === testInfo.project.name)
  assert.equal(projects.length, 1)
  assert.equal(projects[0]!.repeatEach, 3)
  assert.ok(testInfo.repeatEachIndex >= 0 && testInfo.repeatEachIndex < 3)
  // Rotate order across the official three repeats; each variant gets a fresh browser context and identical warmups.
  const order = variants.map((_, index) => variants[(index + testInfo.repeatEachIndex) % variants.length]!)
  const rows: { variant: AtlasCaptureVariant; indexWithinVariant: number; sample: AtlasSample }[] = []
  const requests: { path: string; status: number }[] = []
  const errors: string[] = []
  let native: Awaited<ReturnType<typeof startAtlasNative>> | undefined
  let nativeReceipt: Record<string, unknown> | undefined
  let failure: unknown
  const identity = {
    schemaVersion: 1,
    kind: "atlas-capture-instrumentation-diagnostic",
    revision: process.env.GITHUB_SHA ?? null,
    productReference: "8fce133ce7ffd9c2bf1fd5e28cc977d02c8e8436",
    productReferenceMeaning: "Comparison reference; source-diff review must verify product equivalence before dispatch. Runtime binding is the actual snapshot in native.binding.",
    normalProtocol: protocol.id,
    normalProtocolSha256: createHash("sha256").update(protocolBytes).digest("hex"),
    runnerSelectionSha256: createHash("sha256").update(selectionBytes).digest("hex"),
    repeatEachIndex: testInfo.repeatEachIndex,
    runnerRepeats: projects[0]!.repeatEach,
    variants,
    order,
    observationsPerOperationPerVariant: observationsPerOperation,
    plannedSamples: variants.length * operations.length * observationsPerOperation,
    warmups: protocol.sampling,
    qualification: "NOT_CERTIFIED",
    bitmapReview: "PENDING",
    interpretation: "Controlled instrumentation diagnostic on the real indexed checkout. Existing browser event, DOM and bitmap-receipt clocks are retained. No normal-protocol budget, pure-paint or human-acceptance claim.",
    profile: {
      browser: browser.version(), cpu: cpus()[0]?.model, logicalCPUs: cpus().length, memoryBytes: totalmem(),
      renderer: "production", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1,
      nativeTransport: "Server/HttpApi", corpus: "entire GITHUB_WORKSPACE checkout", workers: 1, retries: 0,
      trace: process.env.ORCHESTRA_PERFORMANCE_TRACE_DIR ?? null,
    },
  }
  try {
    native = await startAtlasNative(testInfo)
    const binding = native.ready
    assert.equal(binding.scopeA, protocol.corpus.scopeA)
    assert.equal(binding.scopeB, protocol.corpus.scopeB)
    assert.deepEqual(binding.selections, protocol.corpus.selection)
    const href = new URL(atlasHref("explore", "", { experience: "2", scope: binding.scopeA, target: binding.scopeA }), binding.origin).href
    const viewA: AtlasExpectedView = { manifestId: binding.manifestId, scope: binding.scopeA, card: binding.scopeB, selection: null }
    const initialViewA = { ...viewA, card: binding.scopeAChild }
    const viewB: AtlasExpectedView = { manifestId: binding.manifestId, scope: binding.scopeB, card: binding.scopeBChild, selection: null }
    for (const variant of order) {
      await withBenchmarkPage(browser, `atlas-capture-${variant}`, async (page) => {
        await prepareAtlasPage(page, binding)
        const stop = observeHTTP(page, binding.origin, requests, errors)
        try {
          await page.goto(href, { waitUntil: "commit" })
          await readyView(page, initialViewA)
          const scopeAction = (index: number) => index % 2 === 0
            ? nodeCard(page, binding.scopeB).locator(".atv-node-drill")
            : page.locator('[data-atlas-v2="explorer"] .atv-breadcrumb').getByRole("button", { name: "atlas", exact: true })
          const collect = async (operation: typeof operations[number], index: number, expected: AtlasExpectedView, action: () => Promise<void>) => {
            const sample: AtlasSample = {
              operation, index: variants.indexOf(variant) * observationsPerOperation + index, expected, state: "measuring",
            }
            rows.push({ variant, indexWithinVariant: index, sample })
            const cdp = await page.context().newCDPSession(page)
            try {
              await action()
              await captureUsefulBitmap(page, cdp, testInfo, sample, variant)
              assert.deepEqual(errors, [], "The actual HTTP/application path reported failures")
            } catch (error) {
              sample.state = "failed"
              sample.error = error instanceof Error ? error.message : String(error)
              throw error
            } finally {
              await cdp.detach()
            }
          }
          for (let index = 0; index < protocol.sampling.warmupCachedScopeChanges; index++) {
            await scopeAction(index).click()
            await readyView(page, index % 2 === 0 ? viewB : viewA)
          }
          for (let index = 0; index < observationsPerOperation; index++) {
            const action = scopeAction(index)
            await armClick(action)
            await collect("cachedScope", index, index % 2 === 0 ? viewB : viewA, () => action.click())
          }
          const selectionView = (index: number): AtlasExpectedView => ({
            ...viewA, card: binding.selections[index % 2]!, selection: binding.selections[index % 2]!,
          })
          for (let index = 0; index < protocol.sampling.warmupLocalSelections; index++) {
            const expected = selectionView(index)
            await nodeCard(page, expected.card).locator(".atv-node-select").click()
            await readyView(page, expected)
          }
          for (let index = 0; index < observationsPerOperation; index++) {
            const expected = selectionView(index)
            const action = nodeCard(page, expected.card).locator(".atv-node-select")
            await armClick(action)
            await collect("localSelection", index, expected, () => action.click())
          }
        } finally {
          stop()
        }
      }, testInfo)
    }
    assert.equal(rows.length, identity.plannedSamples)
    for (const variant of variants) for (const operation of operations) {
      const group = rows.filter((row) => row.variant === variant && row.sample.operation === operation)
      assert.equal(group.length, observationsPerOperation)
      assert.ok(group.every((row) => row.sample.state === "observed"))
    }
    assert.ok(requests.some((request) => request.path === "/api/atlas/snapshot" && request.status === 200))
    assert.deepEqual(errors, [])
  } catch (error) {
    failure = error
  } finally {
    try {
      writeFileSync(testInfo.outputPath("atlas-capture-partial-receipt.json"), JSON.stringify({
        ...identity, state: native ? "cleanup-pending" : "setup-not-ready",
        native: { ready: native?.ready ?? null, receiptPath: native?.receiptPath ?? testInfo.outputPath("atlas-native-receipt.json"), cleanup: "NOT_CONFIRMED" },
        rows, requests, errors, error: failure instanceof Error ? failure.message : failure ? String(failure) : null,
      }, null, 2) + "\n")
    } catch (error) {
      failure = failure ? new AggregateError([failure, error], "Diagnostic and checkpoint failed") : error
    }
    try {
      nativeReceipt = await native?.close()
    } catch (error) {
      failure = failure ? new AggregateError([failure, error], "Diagnostic and cleanup failed") : error
    }
    const counts = { planned: identity.plannedSamples, attempted: rows.length, observed: rows.filter((row) => row.sample.state === "observed").length,
      failed: rows.filter((row) => row.sample.state !== "observed").length, notAttempted: identity.plannedSamples - rows.length }
    const receiptPath = testInfo.outputPath("atlas-capture-receipt.json")
    writeFileSync(receiptPath, JSON.stringify({
      ...identity, state: failure ? "blocked-or-partial" : "collected", counts,
      native: nativeReceipt ?? { receiptPath: native?.receiptPath ?? testInfo.outputPath("atlas-native-receipt.json") },
      rows: rows.map((row) => ({ ...row, browserClockStages: stages(row.sample) })),
      requests, errors, error: failure instanceof Error ? failure.message : failure ? String(failure) : null,
    }, null, 2) + "\n")
    await testInfo.attach("atlas-capture-diagnostic-receipt", { path: receiptPath, contentType: "application/json" })
    report({ receiptPath, counts, qualification: "NOT_CERTIFIED", bitmapReview: "PENDING" }, {
      diagnostic: identity.kind, variants, order, corpus: "entire Orchestra checkout", renderer: "production",
    })
  }
  if (failure) throw failure
})

function stages(sample: AtlasSample) {
  if (!sample.input || !sample.before || !sample.after) return null
  return {
    timeOrigin: sample.timeOrigin, inputEventTimeStamp: sample.input.eventTimeStamp,
    handlerObservedAt: sample.input.handlerObservedAt, domObservedAt: sample.before.now, bitmapReceiptObservedAt: sample.after.now,
    inputToHandlerMs: sample.input.handlerObservedAt - sample.input.eventTimeStamp,
    handlerToDomObservationMs: sample.before.now - sample.input.handlerObservedAt,
    domToBitmapReceiptMs: sample.after.now - sample.before.now,
    interpretation: "Differences between existing observations in one browser clock; includes assertion/capture/automation, not pure paint. No extra timing probes were inserted.",
  }
}

function observeHTTP(page: Page, origin: string, requests: { path: string; status: number }[], errors: string[]) {
  const response = (response: Response) => {
    const url = new URL(response.url())
    if (url.origin !== origin) return
    requests.push({ path: url.pathname, status: response.status() })
    if (response.status() >= 400) errors.push(`${response.status()} ${url.pathname}`)
  }
  const pageerror = (error: Error) => { errors.push(`pageerror: ${error.message}`) }
  const consoleError = (message: ConsoleMessage) => { if (message.type() === "error") errors.push(`console.error: ${message.text()}`) }
  const requestfailed = (request: Request) => {
    const url = new URL(request.url())
    if (url.origin === origin) errors.push(`requestfailed: ${url.pathname}: ${request.failure()?.errorText ?? "unknown"}`)
  }
  page.on("response", response)
  page.on("pageerror", pageerror)
  page.on("console", consoleError)
  page.on("requestfailed", requestfailed)
  return () => {
    page.off("response", response)
    page.off("pageerror", pageerror)
    page.off("console", consoleError)
    page.off("requestfailed", requestfailed)
  }
}
