// Separate supplementary run. The normal benchmark, helper, corpus, warmups and budgets remain unchanged.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { cpus, totalmem } from "node:os"
import { join } from "node:path"
import type { ConsoleMessage, Locator, Page, Request, Response } from "@playwright/test"
import { atlasHref } from "../../../src/orchestra/chapters/atlas/atlas-route"
import { benchmark, withBenchmarkPage } from "../benchmark"
import { startAtlasNative, prepareAtlasPage } from "./atlas-native.fixture"
import {
  armClick,
  nodeCard,
  readyView,
  samplesPerOperation,
  summarizeAtlasSamples,
  targets,
} from "./atlas-measurement"
import type { AtlasExpectedView, AtlasSample } from "./atlas-measurement"
import { captureAtlasFrames, createAtlasFrameReceipt } from "./atlas-frame-probe"
import type { AtlasFrameReceipt } from "./atlas-frame-probe"

interface FixedProtocol {
  id: string
  corpus: { scopeA: string; scopeB: string; selection: string[] }
  profile: Record<string, unknown>
  sampling: { samplesPerOperationPerRepeat: number; warmupCachedScopeChanges: number; warmupLocalSelections: number }
  operations: Record<string, { budgetP95ms: number }>
}

benchmark(
  "records supplemental Atlas capture availability on the whole indexed checkout @production-channel",
  async ({ browser, report }, testInfo) => {
    testInfo.setTimeout(1_500_000)
    assert.ok(process.env.GITHUB_WORKSPACE)
    assert.equal(testInfo.config.metadata.bundle, "production")
    assert.equal(process.env.RESEARCH_BENCH_RENDERER, "current")
    assert.equal(testInfo.config.workers, 1)
    assert.equal(testInfo.project.retries, 0)
    // Playwright 1.59.1 applies CLI repeats in the runner; workers expose the original project setting.
    const selectionBytes = readFileSync(
      join(process.env.GITHUB_WORKSPACE, "test-ci-evidence/playwright-selection.json"),
    )
    const selection = JSON.parse(selectionBytes.toString("utf8")) as {
      config: { projects: { name: string; repeatEach: number }[] }
    }
    const projects = selection.config.projects.filter((project) => project.name === testInfo.project.name)
    assert.equal(projects.length, 1)
    const runnerRepeats = projects[0]!.repeatEach
    assert.equal(runnerRepeats, 3)
    assert.ok(Number.isInteger(testInfo.repeatEachIndex))
    assert.ok(testInfo.repeatEachIndex >= 0 && testInfo.repeatEachIndex < runnerRepeats)
    assert.equal(testInfo.retry, 0)
    const protocolPath = join(
      process.env.GITHUB_WORKSPACE,
      "docs/specs/atlas-2/execution/evidence/performance-protocol.json",
    )
    const protocolBytes = readFileSync(protocolPath)
    const protocol = JSON.parse(protocolBytes.toString("utf8")) as FixedProtocol
    assert.equal(protocol.id, "AT2-PERF-ORCHESTRA-CHECKOUT-v1")
    assert.equal(protocol.profile.runnerRepeats, runnerRepeats)
    assert.equal(protocol.sampling.samplesPerOperationPerRepeat, samplesPerOperation)
    assert.equal(protocol.sampling.warmupCachedScopeChanges, 4)
    assert.equal(protocol.sampling.warmupLocalSelections, 6)
    for (const [operation, budget] of Object.entries(targets))
      assert.equal(protocol.operations[operation].budgetP95ms, budget)
    const samples: AtlasSample[] = []
    const frameSamples: AtlasFrameReceipt[] = []
    const requests: { path: string; status: number }[] = []
    const errors: string[] = []
    let native: Awaited<ReturnType<typeof startAtlasNative>> | undefined
    let nativeReceipt: Record<string, unknown> | undefined
    let failure: unknown
    const observeHTTP = (page: Page, origin: string) => {
      const response = (response: Response) => {
        const url = new URL(response.url())
        if (url.origin !== origin) return
        requests.push({ path: url.pathname, status: response.status() })
        if (response.status() >= 400) errors.push(`${response.status()} ${url.pathname}`)
      }
      const pageerror = (error: Error) => {
        errors.push(`pageerror: ${error.message}`)
      }
      const consoleError = (message: ConsoleMessage) => {
        if (message.type() === "error") errors.push(`console.error: ${message.text()}`)
      }
      const requestfailed = (request: Request) => {
        const url = new URL(request.url())
        if (url.origin === origin)
          errors.push(`requestfailed: ${url.pathname}: ${request.failure()?.errorText ?? "unknown"}`)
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
    try {
      native = await startAtlasNative(testInfo)
      const binding = native.ready
      assert.equal(binding.scopeA, protocol.corpus.scopeA)
      assert.equal(binding.scopeB, protocol.corpus.scopeB)
      assert.deepEqual(binding.selections, protocol.corpus.selection)
      const href = new URL(
        atlasHref("explore", "", { experience: "2", scope: binding.scopeA, target: binding.scopeA }),
        binding.origin,
      ).href
      const viewA: AtlasExpectedView = {
        manifestId: binding.manifestId,
        scope: binding.scopeA,
        card: binding.scopeB,
        selection: null,
      }
      const initialViewA: AtlasExpectedView = { ...viewA, card: binding.scopeAChild }
      const viewB: AtlasExpectedView = {
        manifestId: binding.manifestId,
        scope: binding.scopeB,
        card: binding.scopeBChild,
        selection: null,
      }
      const collect = async (page: Page, sample: AtlasSample, action: () => Promise<void>, trigger: { click: Locator } | { navigationUrl: string }) => {
        samples.push(sample)
        const frames = createAtlasFrameReceipt(sample, testInfo)
        frameSamples.push(frames)
        try {
          await captureAtlasFrames(page, testInfo, frames, trigger, action)
          assert.deepEqual(errors, [], "The real HTTP/application path reported failures")
        } catch (error) {
          sample.state = "failed"
          sample.error = error instanceof Error ? error.message : String(error)
          throw error
        }
      }

      // Navigation observations never share an input percentile or a browser context. The backend remains warm.
      for (let index = 0; index < samplesPerOperation; index++) {
        await withBenchmarkPage(
          browser,
          `atlas-first-map-${index}`,
          async (page) => {
            await prepareAtlasPage(page, binding)
            const stop = observeHTTP(page, binding.origin)
            try {
              await collect(
                page,
                { operation: "indexedFirstUsefulMap", index, expected: initialViewA, state: "measuring" },
                async () => {
                  await page.goto(href, { waitUntil: "commit" })
                },
                { navigationUrl: href },
              )
            } finally {
              stop()
            }
          },
          testInfo,
        )
      }

      await withBenchmarkPage(
        browser,
        "atlas-cached-interactions",
        async (page) => {
          await prepareAtlasPage(page, binding)
          const stop = observeHTTP(page, binding.origin)
          try {
            await page.goto(href, { waitUntil: "commit" })
            await readyView(page, initialViewA)
            const scopeAction = (index: number) =>
              index % 2 === 0
                ? nodeCard(page, binding.scopeB).locator(".atv-node-drill")
                : page
                    .locator('[data-atlas-v2="explorer"] .atv-breadcrumb')
                    .getByRole("button", { name: "atlas", exact: true })
            for (let index = 0; index < protocol.sampling.warmupCachedScopeChanges; index++) {
              await scopeAction(index).click()
              await readyView(page, index % 2 === 0 ? viewB : viewA)
            }
            for (let index = 0; index < samplesPerOperation; index++) {
              const action = scopeAction(index)
              await armClick(action)
              await collect(
                page,
                { operation: "cachedScope", index, expected: index % 2 === 0 ? viewB : viewA, state: "measuring" },
                () => action.click(),
                { click: action },
              )
            }
            const selectionView = (index: number): AtlasExpectedView => ({
              ...viewA,
              card: binding.selections[index % 2],
              selection: binding.selections[index % 2],
            })
            for (let index = 0; index < protocol.sampling.warmupLocalSelections; index++) {
              const expected = selectionView(index)
              await nodeCard(page, expected.card).locator(".atv-node-select").click()
              await readyView(page, expected)
            }
            for (let index = 0; index < samplesPerOperation; index++) {
              const expected = selectionView(index)
              const action = nodeCard(page, expected.card).locator(".atv-node-select")
              await armClick(action)
              await collect(page, { operation: "localSelection", index, expected, state: "measuring" },
                () => action.click(), { click: action },
              )
            }
          } finally {
            stop()
          }
        },
        testInfo,
      )
      assert.equal(samples.length, samplesPerOperation * 3)
      assert.ok(requests.some((request) => request.path === "/api/atlas/snapshot" && request.status === 200))
      assert.deepEqual(errors, [])
    } catch (error) {
      failure = error
    } finally {
      try {
        // Retain collected observations before native cleanup can block or be interrupted.
        // This checkpoint never certifies cleanup, bitmap usefulness or a performance target.
        const partial = {
          schemaVersion: 1,
          protocol: protocol.id,
          supplementaryProtocol: "AT2-SUPPLEMENTAL-CAPTURE-AVAILABILITY-v1",
          protocolSha256: createHash("sha256").update(protocolBytes).digest("hex"),
          revision: process.env.GITHUB_SHA ?? null,
          state: native ? "cleanup-pending" : "setup-not-ready",
          qualification: "NOT_CERTIFIED",
          bitmapReview: "PENDING",
          repeatEachIndex: testInfo.repeatEachIndex,
          runnerRepeats,
          runnerSelectionSha256: createHash("sha256").update(selectionBytes).digest("hex"),
          native: {
            receiptPath: native?.receiptPath ?? testInfo.outputPath("atlas-native-receipt.json"),
            ready: native?.ready ?? null,
            cleanup: "NOT_CONFIRMED",
          },
          errors,
          error: failure instanceof Error ? failure.message : failure ? String(failure) : null,
          requests,
          summary: summarizeAtlasSamples(samples),
          samples,
          frameSamples,
        }
        const partialBytes = JSON.stringify(partial, null, 2) + "\n"
        writeFileSync(testInfo.outputPath("atlas-frame-performance-partial-receipt.json"), partialBytes)
        process.stdout.write(`ATLAS_FRAME_PERFORMANCE_PARTIAL ${JSON.stringify({
          revision: partial.revision,
          repeatEachIndex: partial.repeatEachIndex,
          state: partial.state,
          qualification: partial.qualification,
          sha256: createHash("sha256").update(partialBytes).digest("hex"),
          samples: samples.length,
          observed: samples.filter((sample) => sample.state === "observed").length,
        })}\n`)
      } catch (error) {
        failure = failure ? new AggregateError([failure, error], "Collection and checkpoint failed") : error
      }
      try {
        nativeReceipt = await native?.close()
      } catch (error) {
        failure = failure ? new AggregateError([failure, error], "Collection and cleanup failed") : error
      }
      const summary = summarizeAtlasSamples(samples)
      const receipt = {
        schemaVersion: 1,
        protocol: protocol.id,
        supplementaryProtocol: "AT2-SUPPLEMENTAL-CAPTURE-AVAILABILITY-v1",
        protocolSha256: createHash("sha256").update(protocolBytes).digest("hex"),
        state: failure ? "blocked-or-partial" : "collected",
        qualification: "NOT_CERTIFIED",
        bitmapReview: "PENDING",
        interpretation:
          "Supplemental source-pinned Chromium captured-frame availability bounds. The original receipt is retained under this instrumented workload. PNG review and stable-clock qualification remain pending; no physical presentation/INP claim.",
        repeatEachIndex: testInfo.repeatEachIndex,
        runnerRepeats,
        runnerRepeatsSource: "test-ci-evidence/playwright-selection.json",
        runnerSelectionSha256: createHash("sha256").update(selectionBytes).digest("hex"),
        workerProjectRepeatEach: testInfo.project.repeatEach,
        profile: {
          ...protocol.profile,
          browser: browser.version(),
          cpu: cpus()[0]?.model,
          logicalCPUs: cpus().length,
          memoryBytes: totalmem(),
          nativeEnvironment:
            "isolated Global/Database and credentials; project config, watchers and remote model fetch disabled",
          trace: process.env.ORCHESTRA_PERFORMANCE_TRACE_DIR ?? null,
        },
        native: nativeReceipt ?? {
          receiptPath: native?.receiptPath ?? testInfo.outputPath("atlas-native-receipt.json"),
        },
        errors,
        error: failure instanceof Error ? failure.message : failure ? String(failure) : null,
        requests,
        summary,
        samples,
        frameSamples,
      }
      const receiptPath = testInfo.outputPath("atlas-frame-performance-receipt.json")
      writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n")
      await testInfo.attach("atlas-frame-performance-receipt", { path: receiptPath, contentType: "application/json" })
      await testInfo.attach("atlas-frame-performance-fixed-protocol", {
        body: protocolBytes,
        contentType: "application/json",
      })
      report(
        { summary, receiptPath, rawSamples: samples.length, rawFrameSamples: frameSamples.length, bitmapReview: "PENDING", qualification: "NOT_CERTIFIED" },
        {
          protocol: protocol.id,
          supplementaryProtocol: "AT2-SUPPLEMENTAL-CAPTURE-AVAILABILITY-v1",
          renderer: "production",
          nativeTransport: "Server/HttpApi",
          corpus: "entire Orchestra checkout",
        },
      )
    }
    if (failure) throw failure
  },
)
