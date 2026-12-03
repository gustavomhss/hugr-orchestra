import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { cpus, totalmem } from "node:os"
import { join } from "node:path"
import { gzipSync } from "node:zlib"
import type { CDPSession, Page } from "@playwright/test"
import { atlasHref } from "../../../src/orchestra/chapters/atlas/atlas-route"
import { benchmark } from "../benchmark"
import { closePageResources } from "../page-resources"
import { observeAtlasEventTiming } from "./atlas-event-timing"
import { nodeCard, readyView } from "./atlas-measurement"
import { prepareAtlasPage, startAtlasNative } from "./atlas-native.fixture"
import type { parseAtlasR36ServerLine } from "./atlas-r36-server-diagnostics"

benchmark.use({ trace: "off", video: "off", screenshot: "off" })

const measuredNavigations = 3
type Endpoint = "snapshot" | "review"

type Navigation = {
  index: number
  kind: "warmup" | "instrumented" | "control"
  state: "started" | "observed" | "failed"
  requests: Endpoint[]
  responses: { endpoint: Endpoint; status: number }[]
  issues: ("page-error" | "console-error" | "request-failed")[]
  browser?: Awaited<ReturnType<typeof observeBrowser>>
  rendererMetrics?: Awaited<ReturnType<typeof rendererMetrics>>
  server?: ReturnType<typeof parseAtlasR36ServerLine>
}

benchmark("attributes Atlas first-map and selection costs @production-channel", async ({ browser, report }, testInfo) => {
  testInfo.setTimeout(1_500_000)
  const workspace = process.env.GITHUB_WORKSPACE
  const revision = process.env.GITHUB_SHA
  assert.ok(process.platform === "linux" && process.env.CI === "true" && process.env.GITHUB_ACTIONS === "true")
  assert.ok(workspace && revision && /^[0-9a-f]{40}$/.test(revision))
  assert.equal(testInfo.config.metadata.bundle, "production")
  assert.equal(process.env.RESEARCH_BENCH_RENDERER, "current")
  assert.equal(testInfo.config.workers, 1)
  assert.equal(testInfo.project.retries, 0)
  assert.equal(testInfo.retry, 0)
  const selectionBytes = readFileSync(join(workspace, "test-ci-evidence/playwright-selection.json"))
  const selection = JSON.parse(selectionBytes.toString("utf8")) as {
    config: { projects: { name: string; repeatEach: number }[] }
  }
  assert.equal(selection.config.projects.find((project) => project.name === testInfo.project.name)?.repeatEach, 1)
  assert.equal(testInfo.repeatEachIndex, 0)
  const rows: Navigation[] = []
  const serverRows: (NonNullable<ReturnType<typeof parseAtlasR36ServerLine>> | null)[] = []
  const selections: (Awaited<ReturnType<typeof selectionSample>> | { state: "FAILED" })[] = []
  let native: Awaited<ReturnType<typeof startAtlasNative>> | undefined
  let nativeReceipt: Record<string, unknown> | undefined
  const failures: ("native-setup" | "browser-navigation" | "native-cleanup")[] = []
  try {
    native = await startAtlasNative(testInfo, { r36Diagnostics: (sample) => serverRows.push(sample) })
    const binding = native.ready
    const initial = { manifestId: binding.manifestId, scope: binding.scopeA, card: binding.scopeAChild, selection: null }
    const href = new URL(
      atlasHref("explore", "", { experience: "2", scope: binding.scopeA, target: binding.scopeA }),
      binding.origin,
    ).href
    const endpoint = (url: string): Endpoint | undefined => {
      const parsed = new URL(url)
      if (parsed.origin !== binding.origin) return
      if (parsed.pathname === "/api/atlas/snapshot") return "snapshot"
      if (parsed.pathname === "/api/atlas/review") return "review"
    }

    // One checked-out corpus and one backend. Browser contexts remain isolated across navigations.
    for (let index = 0; index < measuredNavigations + 2; index++) {
      const kind = index === 0 ? "warmup" : index <= measuredNavigations ? "instrumented" : "control"
      const row: Navigation = { index, kind, state: "started", requests: [], responses: [], issues: [] }
      rows.push(row)
      try {
        const context = await browser.newContext()
        try {
          const page = await context.newPage()
          try {
            await prepareAtlasPage(page, binding)
            if (kind === "instrumented") await page.addInitScript(instrumentBrowser, binding.origin)
            page.on("request", (request) => {
              const name = endpoint(request.url())
              if (request.method() === "GET" && name) row.requests.push(name)
            })
            page.on("response", (response) => {
              const name = endpoint(response.url())
              if (response.request().method() === "GET" && name) row.responses.push({ endpoint: name, status: response.status() })
            })
            page.on("requestfailed", (request) => {
              if (endpoint(request.url())) row.issues.push("request-failed")
            })
            page.on("pageerror", () => row.issues.push("page-error"))
            page.on("console", (message) => {
              if (message.type() === "error") row.issues.push("console-error")
            })
            const cdp = await page.context().newCDPSession(page)
            try {
              await cdp.send("Performance.enable")
              await page.goto(href, { waitUntil: "commit" })
              try {
                await readyView(page, initial)
              } finally {
                // Capture the same document's available timings on failure too.
                row.browser = await observeBrowser(page, binding.origin)
                row.rendererMetrics = await rendererMetrics(cdp)
              }
              if (index === measuredNavigations) {
                for (const card of binding.selections) {
                  try {
                    selections.push(await selectionSample(page, cdp, { ...initial, card, selection: card }))
                  } catch {
                    selections.push({ state: "FAILED" })
                    break
                  }
                }
              }
            } finally {
              await cdp.detach()
            }
          } finally {
            await closePageResources(page)
          }
        } finally {
          await context.close()
        }
        assert.deepEqual([...row.requests].sort(), ["review", "snapshot"])
        assert.deepEqual(row.responses.map((response) => response.endpoint).sort(), ["review", "snapshot"])
        assert.deepEqual(row.responses.map((response) => response.status), [200, 200])
        assert.deepEqual(row.issues, [])
        assert.ok(row.browser)
        assert.deepEqual(row.browser.resources.map((resource) => resource.endpoint).sort(), ["review", "snapshot"])
        assert.ok(row.browser.resources.every((resource) =>
          resource.startTime <= resource.requestStart && resource.requestStart <= resource.responseStart
          && resource.responseStart <= resource.responseEnd && resource.responseEnd <= row.browser!.observedAt
          && resource.decodedBodySize > 0,
        ))
        if (kind === "instrumented") requireBrowserMarks(row.browser)
        if (kind !== "instrumented") assert.deepEqual(row.browser.marks, [])
        row.state = "observed"
      } catch (error) {
        row.state = "failed"
        throw error
      }
    }
  } catch {
    failures.push(native ? "browser-navigation" : "native-setup")
  } finally {
    try {
      nativeReceipt = await native?.close()
    } catch {
      failures.push("native-cleanup")
    }
    const serverComplete = rows.length === measuredNavigations + 2
      && rows.every((row) => row.state === "observed")
      && serverRows.length === rows.length + 1
      && serverRows.every((sample, sequence) =>
        sample?.sequence === sequence && sample.outcome === "success" && sample.status === 200 && sample.droppedStages === 0
        && (["response.read", "response.eligibility", "response.cache", "catalog.capture", "catalog.enumerate",
          "catalog.key", "catalog.cache"] as const)
          .every((stage) => sample.stages.filter((event) => event.stage === stage).length === 1)
        && (["artifact.stat", "artifact.capture", "artifact.readFile", "artifact.freshSha256",
          "artifact.digestCache", "read.canonicalDigest"] as const)
          .every((stage) => sample.stages.some((event) => event.stage === stage))
        && (sample.stages.some((event) => event.stage === "catalog.cache" && event.result === "hit")
          || (["catalog.deserialize", "catalog.build", "catalog.freeze"] as const)
            .every((stage) => sample.stages.some((event) => event.stage === stage)))
      )
    if (serverComplete) {
      // The first GET is the native fixture's readiness check. Every browser context makes exactly one more.
      for (const row of rows) {
        const record = serverRows[row.index + 1]
        if (record) row.server = record
      }
    }
    const binding = native?.ready
    const indexArtifact = nativeReceipt?.indexArtifact
    const indexSha = typeof indexArtifact === "object" && indexArtifact && "sha256" in indexArtifact
      && typeof indexArtifact.sha256 === "string" && /^[0-9a-f]{64}$/.test(indexArtifact.sha256)
      ? indexArtifact.sha256
      : null
    const bodySizes = rows.map((row) => row.browser?.resources.find((resource) => resource.endpoint === "snapshot")?.decodedBodySize)
    const sameBodySize = bodySizes[0] !== undefined && bodySizes.every((size) => size === bodySizes[0])
    const wire = rows.flatMap((row) => {
      if (row.server?.wireBytes == null) return []
      return [{ index: row.index, serverBytes: row.server.wireBytes, browserDecodedBytes: bodySizes[row.index] ?? null }]
    })
    const comparedWireLengths = wire.length
    const matchingWireLengths = wire.filter((item) => item.serverBytes === item.browserDecodedBytes).length
    const wireMismatch = matchingWireLengths !== comparedWireLengths
    const selectionState = selections.length === 2 && selections.every((row) => row.state === "EVENT_AND_SYNCHRONOUS_SEMANTICS_BOUND")
      ? "observed"
      : selections.length ? "partial" : "not-observed"
    const state = failures.length || !serverComplete || !indexSha || !sameBodySize || wireMismatch ? "partial" : "collected"
    const receipt = {
      schemaVersion: 1,
      kind: "atlas-r36-diagnostic",
      qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED",
      state,
      failures,
      revision,
      requestSha256: createHash("sha256").update(readFileSync(join(workspace, ".ci-run.json"))).digest("hex"),
      runnerSelectionSha256: createHash("sha256").update(selectionBytes).digest("hex"),
      profile: { platform: process.platform, chromium: browser.version(), cpu: cpus()[0]?.model, logicalCPUs: cpus().length,
        memoryBytes: totalmem(), workers: testInfo.config.workers, viewport: [1440, 900], applicationLocale: "pt-BR" },
      corpus: binding ? { manifestId: binding.manifestId, nodes: binding.catalogObjects, edges: binding.catalogEdges,
        documents: binding.indexedDocuments, indexSha256: indexSha } : null,
      nativeCleanupCompleted: nativeReceipt !== undefined,
      sameBrowserSnapshotBodySize: sameBodySize,
      wireLengthCoverage: { expected: measuredNavigations + 2, compared: comparedWireLengths,
        matched: matchingWireLengths, rows: wire },
      nativeRecordsMatched: serverComplete,
      expectedBrowserNavigations: measuredNavigations + 2,
      rows,
      selectionState,
      selections,
      serverRows,
      clocks: {
        browser: "monotonic ms since document timeOrigin",
        server: "monotonic ms by request; independent of browser",
        rendererMetrics: "CDP seconds or counts; cumulative during the renderer session",
      },
      interpretation: {
        control: "Unmarked browser after the measured rows on the same instrumented server. Comparison is descriptive and includes run order; server probe overhead remains.",
        overlap: "Parallel HTTP endpoints and inclusive publication/model and native phase intervals overlap. Compare rows without summing these intervals.",
        bytes: "Lengths are compared where the server exposes them. Equal lengths alone do not establish byte identity.",
        codec: "Response.text combines body buffering and UTF-8 decoding. Parse end to SDK settlement includes client work and scheduling.",
        dom: "Playwright-observed useful DOM and font readiness; includes automation, and is not a paint measurement.",
      },
    }
    const bytes = JSON.stringify(receipt, null, 2) + "\n"
    const path = testInfo.outputPath("atlas-r36-diagnostic.json")
    writeFileSync(path, bytes)
    // GitHub artifact downloads can be unavailable independently of job logs.
    const encoded = gzipSync(bytes).toString("base64")
    for (let offset = 0; offset < encoded.length; offset += 8_192) {
      process.stdout.write(`ATLAS_R36_RECEIPT ${offset} ${encoded.slice(offset, offset + 8_192)}\n`)
    }
    await testInfo.attach("atlas-r36-diagnostic", { path, contentType: "application/json" })
    report({
      state: receipt.state,
      revision,
      receiptSha256: createHash("sha256").update(bytes).digest("hex"),
      observedNavigations: rows.filter((row) => row.state === "observed").length,
      nativeRecordsMatched: serverComplete,
    })
    assert.equal(state, "collected", `Incomplete R36 diagnostic: ${JSON.stringify({
      failures, serverComplete, sameBodySize, wireMismatch, indexBound: indexSha !== null, nativeCleanup: nativeReceipt !== undefined,
    })}`)
  }
})

// Observe the two Response.text calls made by the generated client on this ephemeral page.
// The platform combines buffering and UTF-8 decoding; do not change the codec to time them separately.
function instrumentBrowser(origin: string) {
  Object.defineProperty(window, "__orchestraAtlasR36", { value: true })
  const texts: { text: string; endpoint: string }[] = []
  const originalText = Response.prototype.text
  const originalParse = JSON.parse
  const mark = (endpoint: string, phase: string) => performance.mark(`atlas-r36:${endpoint}-${phase}`)
  Response.prototype.text = function (this: Response) {
    const url = new URL(this.url || location.href)
    const endpoint = url.origin === origin
      ? url.pathname === "/api/atlas/snapshot" ? "snapshot" : url.pathname === "/api/atlas/review" ? "review" : undefined
      : undefined
    if (!endpoint) return originalText.call(this)
    mark(endpoint, "text-start")
    return originalText.call(this).then((text) => {
      mark(endpoint, "text-end")
      texts.push({ text, endpoint })
      return text
    })
  }
  JSON.parse = function (text, reviver) {
    const index = texts.findIndex((entry) => entry.text === text)
    if (index === -1) return originalParse(text, reviver)
    const [record] = texts.splice(index, 1)
    mark(record!.endpoint, "parse-start")
    try {
      return originalParse(text, reviver)
    } finally {
      mark(record!.endpoint, "parse-end")
    }
  }
}

function observeBrowser(page: Page, origin: string) {
  return page.evaluate((origin) => ({
    observedAt: performance.now(),
    timeOrigin: performance.timeOrigin,
    locale: { language: navigator.language, languages: [...navigator.languages], intl: Intl.DateTimeFormat().resolvedOptions().locale },
    marks: performance.getEntriesByType("mark")
      .filter((entry) => entry.name.startsWith("atlas-r36:"))
      .map((entry) => ({ phase: entry.name.slice("atlas-r36:".length), time: entry.startTime })),
    resources: (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).flatMap((entry) => {
      const url = new URL(entry.name)
      if (url.origin !== origin || (url.pathname !== "/api/atlas/snapshot" && url.pathname !== "/api/atlas/review"))
        return []
      return [{
        endpoint: url.pathname === "/api/atlas/snapshot" ? "snapshot" : "review",
        startTime: entry.startTime,
        requestStart: entry.requestStart,
        responseStart: entry.responseStart,
        responseEnd: entry.responseEnd,
        decodedBodySize: entry.decodedBodySize,
        encodedBodySize: entry.encodedBodySize,
        transferSize: entry.transferSize,
      }]
    }),
  }), origin)
}

function requireBrowserMarks(browser: Awaited<ReturnType<typeof observeBrowser>>) {
  const time = (phase: string) => {
    const matches = browser.marks.filter((mark) => mark.phase === phase)
    assert.equal(matches.length, 1, `Expected one browser marker for ${phase}`)
    return matches[0]!.time
  }
  const ordered = (phases: string[]) => {
    const times = phases.map(time)
    assert.ok(times.every((value, index) => index === 0 || value >= times[index - 1]!), phases.join(" → "))
    assert.ok(times.at(-1)! <= browser.observedAt)
  }
  for (const endpoint of ["snapshot", "review"]) {
    ordered(["text-start", "text-end", "parse-start", "parse-end", "settled"]
      .map((phase) => `${endpoint}-${phase}`))
    assert.ok(time(`${endpoint}-settled`) <= time("pair-settled"))
  }
  ordered(["pair-settled", "publish-start", "publish-end"])
  ordered(["model-start", "model-end"])
  assert.ok(time("publish-start") <= time("model-start"))
}

async function rendererMetrics(cdp: CDPSession) {
  const result = await cdp.send("Performance.getMetrics")
  return result.metrics.filter(({ name }) => [
    "Timestamp", "TaskDuration", "ScriptDuration", "LayoutDuration", "RecalcStyleDuration", "LayoutCount", "RecalcStyleCount",
  ].includes(name))
}

async function selectionSample(
  page: Page,
  cdp: CDPSession,
  expected: { manifestId: string; scope: string; card: string; selection: string },
) {
  const action = nodeCard(page, expected.card).locator(".atv-node-select")
  const probe = await observeAtlasEventTiming(action, expected)
  try {
    const metricsBefore = await rendererMetrics(cdp)
    await action.click()
    await readyView(page, expected)
    const observed = await probe.finish()
    return {
      state: observed.state,
      issues: observed.issues,
      domMs: observed.captured ? observed.final.observedAt - observed.captured.timeStamp : null,
      eventDurationIntervalMs: observed.durationIntervalMs,
      entries: observed.entries,
      metricsBefore,
      metricsAfter: await rendererMetrics(cdp),
    }
  } finally {
    await probe.dispose()
  }
}
