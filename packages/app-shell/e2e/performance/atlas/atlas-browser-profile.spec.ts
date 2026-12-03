import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { appendFileSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test, type CDPSession, type Response } from "@playwright/test"
import { atlasHref } from "../../../src/orchestra/chapters/atlas/atlas-route"
import { startAtlasNative, prepareAtlasPage } from "./atlas-native.fixture"
import { observeAtlasEventTiming } from "./atlas-event-timing"
import { armClick, captureUsefulBitmap, nodeCard, readyView, targets } from "./atlas-measurement"
import type { AtlasExpectedView, AtlasSample } from "./atlas-measurement"

// The existing performance config builds for the page origin and runs all three real repeats.
// Each repeat captures one initial navigation and twelve selections. The frozen 306-sample protocol is unchanged.
const UI_TIMEOUT_MS = 30_000
test.describe.configure({ retries: 0 })
test("profile twelve native local selections with the unchanged semantic probe @production-channel", async ({ browser }, testInfo) => {
  testInfo.setTimeout(1_500_000)
  assert.equal(process.platform, "linux")
  assert.equal(process.env.CI, "true")
  assert.ok(process.env.GITHUB_WORKSPACE)
  assert.equal(testInfo.config.metadata.bundle, "production")
  assert.equal(testInfo.config.workers, 1)
  assert.equal(testInfo.project.retries, 0)
  assert.equal(testInfo.retry, 0)
  assert.ok(testInfo.repeatEachIndex >= 0 && testInfo.repeatEachIndex < 3)
  assert.match(testInfo.config.configFile!.replaceAll("\\", "/"), /\/e2e\/performance\/playwright\.config\.ts$/)
  assert.equal(process.env.RESEARCH_BENCH_RENDERER, "current")
  assert.equal(process.env.RESEARCH_BENCH_REVISION, process.env.GITHUB_SHA)
  const selectionBytes = readFileSync(join(process.env.GITHUB_WORKSPACE, "test-ci-evidence/playwright-selection.json"))
  const selected = JSON.parse(selectionBytes.toString("utf8")) as { config: { projects: { name: string; repeatEach: number }[] } }
  const projects = selected.config.projects.filter((project) => project.name === testInfo.project.name)
  assert.equal(projects.length, 1)
  assert.equal(projects[0]!.repeatEach, 3)
  const protocolBytes = readFileSync(join(process.env.GITHUB_WORKSPACE, "docs/specs/atlas-2/execution/evidence/performance-protocol.json"))
  const eventProtocolBytes = readFileSync(join(process.env.GITHUB_WORKSPACE, "docs/specs/atlas-2/execution/evidence/native-event-timing-protocol.json"))
  const protocol = JSON.parse(protocolBytes.toString("utf8")) as { id: string; corpus: { scopeA: string; selection: string[] }; sampling: { warmupLocalSelections: number } }
  const eventProtocol = JSON.parse(eventProtocolBytes.toString("utf8")) as { id: string; productBudgetsP95ms: Record<string, number> }
  assert.equal(protocol.id, "AT2-PERF-ORCHESTRA-CHECKOUT-v1")
  assert.equal(eventProtocol.id, "AT2-NATIVE-EVENT-TIMING-v1")
  assert.equal(protocol.sampling.warmupLocalSelections, 6)
  assert.deepEqual(eventProtocol.productBudgetsP95ms, targets)
  const save = (name: string, bytes: Buffer | string) => {
    writeFileSync(testInfo.outputPath(name), bytes)
    return { file: name, bytes: Buffer.byteLength(bytes), sha256: digest(bytes) }
  }
  const saveJSON = (name: string, value: unknown) => save(name, JSON.stringify(value, null, 2) + "\n")
  const failures: unknown[] = []
  const samples: AtlasSample[] = []
  const profiles: Record<string, unknown>[] = []
  const usedScriptIds = new Set<string>()
  const scripts = new Map<string, { scriptId: string; url: string; sourceMapURL?: string; hash?: string; startLine: number; startColumn: number }>()
  const sourceArtifacts: Record<string, unknown>[] = []
  const requests: { url: string; status: number; phase: string }[] = []
  const errors: string[] = []
  let phase = "preparation"
  let native: Awaited<ReturnType<typeof startAtlasNative>> | undefined
  let context: Awaited<ReturnType<typeof browser.newContext>> | undefined
  let cdp: CDPSession | undefined
  let snapshotCapture: ReturnType<typeof observeNativeSnapshot> | undefined
  let tracing = false
  let cpuActive = false
  let traceKind: "navigation" | "selection" = "navigation"
  const traceConfig = { excludedCategories: ["*"], includedCategories: ["devtools.timeline", "v8.execute", "toplevel",
    "blink.user_timing", "loading", "disabled-by-default-devtools.timeline",
    "disabled-by-default-devtools.timeline.frame", "disabled-by-default-devtools.timeline.stack"] }
  const receipt: Record<string, unknown> = {
    schemaVersion: 1, kind: "atlas-native-local-selection-profile-diagnostic", state: "preparing",
    sourceRevision: process.env.GITHUB_SHA ?? null, sourceBase: "21d883d9e09202ae7f69154dc3a6b1cad43580b0",
    productBase: "aa86de4d203472da3dfe06d972c1925a54cdd77e",
    qualification: "DIAGNOSTIC_ONLY_NOT_A_PERFORMANCE_VERDICT", productBudgetsP95ms: targets,
    protocolSha256: digest(protocolBytes), supplementalProtocolSha256: digest(eventProtocolBytes),
    runnerSelectionSha256: digest(selectionBytes), runnerRepeats: 3, repeatIndex: testInfo.repeatEachIndex,
    warmups: 6, plannedSamples: 12, plannedRunSamples: 36, plannedRunNavigations: 3,
    samplingIntervalMicroseconds: 1000, browser: browser.version(), requests, errors, samples, profiles, sourceArtifacts,
    differencesFromBenchmark: ["Three real performance-config repeats, each with one diagnostic navigation and twelve local selections; no qualified navigation/scope population.",
      "Debugger, CPU sampling and timeline tracing add overhead. Existing production build is unchanged.",
      "The same native fixture, fixed two objects, six selection warmups, semantic probe and bitmap helper are used."],
    limitations: ["No p95, budget certification, speedup, physical paint, INP, human evaluation or global acceptance.",
      "Processing includes the synchronous probe and forced style/layout. The remainder is not isolated paint.",
      "CPU samples are statistical. Correlate raw profile time with trace marks; do not assume Date.now and trace clocks are interchangeable.",
      "Source maps are collected only when advertised by loaded scripts and available from the same native origin or inline data."],
  }
  const stopTrace = async () => {
    if (!tracing || !cdp) return
    tracing = false
    const session = cdp
    const complete = new Promise<{ stream?: string; dataLossOccurred: boolean }>((resolve) => session.once("Tracing.tracingComplete", resolve))
    await session.send("Tracing.end")
    let timer: ReturnType<typeof setTimeout> | undefined
    const result = await Promise.race([complete, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("CDP trace completion exceeded diagnostic 30 s failure bound")), 30_000)
    })]).finally(() => clearTimeout(timer))
    assert.ok(result.stream, "CDP trace stream missing")
    const name = traceKind === "navigation" ? "atlas-browser-navigation-trace.json" : "atlas-browser-profile-trace.json"
    const path = testInfo.outputPath(name)
    writeFileSync(path, "")
    try {
      while (true) {
        const chunk = await session.send("IO.read", { handle: result.stream })
        appendFileSync(path, Buffer.from(chunk.data, chunk.base64Encoded ? "base64" : "utf8"))
        if (chunk.eof) break
      }
    } finally { await session.send("IO.close", { handle: result.stream }) }
    const bytes = readFileSync(path)
    receipt[traceKind === "navigation" ? "navigationTrace" : "trace"] = {
      file: name, bytes: bytes.length, sha256: digest(bytes), dataLossOccurred: result.dataLossOccurred }
    assert.equal(result.dataLossOccurred, false, "Trace data loss; raw trace retained")
  }
  try {
    native = await startAtlasNative(testInfo)
    const binding = native.ready
    receipt.nativeReady = binding
    assert.equal(binding.scopeA, protocol.corpus.scopeA)
    assert.deepEqual(binding.selections, protocol.corpus.selection)
    context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
    const page = await context.newPage()
    await prepareAtlasPage(page, binding)
    // Preserve native-finding's explicit per-server project selection. The existing performance
    // config builds for this page origin; it does not add the production config's phantom port 4096.
    const layoutStorageKey = `orchestra.global.dat:${binding.origin}\u0000layout`
    await page.addInitScript(({ key, directory, origin }) => {
      localStorage.setItem(key, JSON.stringify({ home: { selection: { server: origin, directory } } }))
    }, { key: layoutStorageKey, directory: binding.directory, origin: binding.origin })
    receipt.projectInitialization = { server: binding.origin, directory: binding.directory, layoutStorageKey }
    page.on("response", (response) => {
      const url = new URL(response.url())
      if (url.origin !== binding.origin) return
      requests.push({ url: response.url(), status: response.status(), phase })
      if (response.status() >= 400) errors.push(`${response.status()} ${url.pathname}`)
    })
    page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`))
    page.on("console", (message) => { if (message.type() === "error") errors.push(`console.error: ${message.text()}`) })
    page.on("requestfailed", (request) => {
      if (new URL(request.url()).origin === binding.origin) errors.push(`requestfailed: ${request.url()}: ${request.failure()?.errorText ?? "unknown"}`)
    })
    cdp = await context.newCDPSession(page)
    cdp.on("Debugger.scriptParsed", (script) => scripts.set(script.scriptId, script))
    await cdp.send("Debugger.enable")
    await cdp.send("Debugger.setSkipAllPauses", { skip: true })
    await cdp.send("Profiler.enable")
    await cdp.send("Profiler.setSamplingInterval", { interval: 1000 })
    await cdp.send("Performance.enable")
    // The exact bounded observer from atlas-native-finding preserves this original browser GET.
    // Its dedicated 64 MiB response buffer avoids Playwright's evicted default inspector cache.
    snapshotCapture = observeNativeSnapshot(await context.newCDPSession(page), binding.origin)
    receipt.snapshotCapture = snapshotCapture.observation
    await snapshotCapture.enable()
    const href = new URL(atlasHref("explore", "", { experience: "2", scope: binding.scopeA, target: binding.scopeA }), binding.origin).href
    const initialView: AtlasExpectedView = { manifestId: binding.manifestId, scope: binding.scopeA, card: binding.scopeAChild, selection: null }
    const navigationSample: AtlasSample = { operation: "indexedFirstUsefulMap", index: 0, expected: initialView, state: "measuring" }
    const navigationProfile: Record<string, unknown> = { scope: binding.scopeA, qualification: "DIAGNOSTIC_ONLY_NOT_CERTIFIED" }
    receipt.navigationSample = navigationSample
    receipt.navigationProfile = navigationProfile
    // This reuses the one already-required initial navigation, with the same warm native backend.
    // Browser navigation has a new timeOrigin; use its after-navigation metrics, never the about:blank origin.
    await page.addInitScript(() => performance.mark("atlas-profile-navigation-init"))
    await cdp.send("Tracing.start", { transferMode: "ReturnAsStream", traceConfig })
    tracing = true
    navigationProfile.metricsBefore = await cdp.send("Performance.getMetrics")
    await cdp.send("Profiler.start")
    cpuActive = true
    const response = await (async () => {
      try {
        const [response] = await Promise.all([
          page.waitForResponse((response) => new URL(response.url()).pathname === "/api/atlas/snapshot" && new URL(response.url()).origin === binding.origin),
          page.goto(href, { waitUntil: "commit" }),
        ])
        await readyView(page, initialView)
        await captureUsefulBitmap(page, cdp!, testInfo, navigationSample)
        navigationProfile.markAfter = await page.evaluate(() => {
          const mark = performance.mark("atlas-profile-navigation-useful-bitmap-after")
          return { timeOrigin: performance.timeOrigin, markStartTime: mark.startTime, now: performance.now() }
        })
        navigationSample.resources = await page.evaluate(() => performance.getEntriesByType("resource").map((entry) => entry.toJSON()))
        return response
      } catch (error) {
        navigationSample.state = "failed"
        navigationSample.error = error instanceof Error ? error.message : String(error)
        throw error
      } finally {
        try {
          if (cpuActive) {
            cpuActive = false
            const raw = await cdp!.send("Profiler.stop")
            for (const node of raw.profile.nodes) usedScriptIds.add(node.callFrame.scriptId)
            navigationProfile.artifact = saveJSON("atlas-browser-navigation.cpuprofile", raw.profile)
            navigationProfile.metricsAfter = await cdp!.send("Performance.getMetrics")
          }
        } finally { await stopTrace() }
      }
    })()
    const body = await snapshotCapture.read(response)
    await snapshotCapture.close()
    const snapshot = JSON.parse(body.toString("utf8")) as { data?: { readManifest?: { manifestId?: string }; catalog?: { manifestId?: string } } }
    receipt.snapshotHTTP = { ...save("atlas-browser-profile-snapshot.json", body), url: response.url(), status: response.status(),
      manifestId: snapshot.data?.readManifest?.manifestId ?? null, catalogManifestId: snapshot.data?.catalog?.manifestId ?? null }
    assert.equal(response.status(), 200)
    assert.equal(new URL(response.url()).searchParams.get("location[directory]"), binding.directory)
    assert.equal(snapshot.data?.readManifest?.manifestId, binding.manifestId)
    assert.equal(snapshot.data?.catalog?.manifestId, binding.manifestId)
    const expected = (index: number): AtlasExpectedView => ({ manifestId: binding.manifestId, scope: binding.scopeA,
      card: binding.selections[index % 2]!, selection: binding.selections[index % 2]! })
    phase = "warmup"
    for (let index = 0; index < 6; index++) {
      const view = expected(index)
      await nodeCard(page, view.card).locator(".atv-node-select").click()
      await readyView(page, view)
    }
    phase = "profile"
    traceKind = "selection"
    await cdp.send("Tracing.start", { transferMode: "ReturnAsStream", traceConfig })
    tracing = true
    for (let index = 0; index < 12; index++) {
      const sample: AtlasSample = { operation: "localSelection", index, expected: expected(index), state: "measuring" }
      samples.push(sample)
      const action = nodeCard(page, sample.expected.card).locator(".atv-node-select")
      await armClick(action)
      const probe = await observeAtlasEventTiming(action, sample.expected)
      const profile: Record<string, unknown> = { index, selection: sample.expected.selection }
      profiles.push(profile)
      try {
        profile.metricsBefore = await cdp.send("Performance.getMetrics")
        await cdp.send("Profiler.start")
        cpuActive = true
        profile.markBefore = await page.evaluate((index) => {
          performance.mark(`atlas-profile-action-${index}-before`)
          return { timeOrigin: performance.timeOrigin, now: performance.now() }
        }, index)
        await action.click()
        await captureUsefulBitmap(page, cdp, testInfo, sample)
        sample.eventTiming = await probe.finish()
        profile.markAfter = await page.evaluate((index) => {
          performance.mark(`atlas-profile-action-${index}-after`)
          return { timeOrigin: performance.timeOrigin, now: performance.now() }
        }, index)
        assert.deepEqual(errors, [])
      } catch (error) {
        sample.state = "failed"
        sample.error = error instanceof Error ? error.message : String(error)
        throw error
      } finally {
        try {
          if (cpuActive) {
            cpuActive = false
            const raw = await cdp.send("Profiler.stop")
            for (const node of raw.profile.nodes) usedScriptIds.add(node.callFrame.scriptId)
            profile.artifact = saveJSON(`atlas-browser-profile-${String(index).padStart(2, "0")}.cpuprofile`, raw.profile)
            profile.metricsAfter = await cdp.send("Performance.getMetrics")
          }
        } finally {
          try { await probe.dispose() }
          finally { saveJSON("atlas-browser-profile-partial.json", receipt) }
        }
      }
    }
    assert.equal(samples.length, 12)
    assert.equal(samples.filter((sample) => sample.state === "observed").length, 12)
    await stopTrace()
    phase = "source-collection"
    receipt.scripts = [...scripts.values()]
    for (const script of scripts.values()) {
      if (!usedScriptIds.has(script.scriptId) && !script.url.startsWith(binding.origin + "/")) continue
      const record: Record<string, unknown> = { ...script }
      sourceArtifacts.push(record)
      try {
        const source = await cdp.send("Debugger.getScriptSource", { scriptId: script.scriptId })
        record.source = save(`atlas-browser-script-${script.scriptId}.js`, source.scriptSource)
      } catch (error) { record.sourceUnavailable = error instanceof Error ? error.message : String(error) }
      if (!script.sourceMapURL) { record.sourceMap = "NOT_ADVERTISED"; continue }
      try {
        if (script.sourceMapURL.startsWith("data:application/json")) {
          const comma = script.sourceMapURL.indexOf(",")
          assert.ok(comma >= 0)
          const encoded = script.sourceMapURL.slice(comma + 1)
          const bytes = script.sourceMapURL.slice(0, comma).includes(";base64") ? Buffer.from(encoded, "base64") : Buffer.from(decodeURIComponent(encoded))
          record.sourceMap = save(`atlas-browser-script-${script.scriptId}.map`, bytes)
        } else {
          const url = new URL(script.sourceMapURL, script.url)
          if (url.origin !== binding.origin) { record.sourceMap = { state: "EXTERNAL_NOT_FETCHED", url: url.href }; continue }
          const response = await page.request.get(url.href, { failOnStatusCode: false, maxRetries: 0 })
          const bytes = await response.body()
          record.sourceMap = { url: url.href, status: response.status(), ...save(`atlas-browser-script-${script.scriptId}.map`, bytes) }
        }
      } catch (error) { record.sourceMapUnavailable = error instanceof Error ? error.message : String(error) }
    }
    receipt.resources = await page.evaluate(() => performance.getEntriesByType("resource").map((entry) => entry.toJSON()))
    receipt.sourceCollection = saveJSON("atlas-browser-profile-scripts.json", sourceArtifacts)
  } catch (error) { failures.push(error) }
  finally {
    phase = "cleanup"
    if (cpuActive && cdp) {
      try { saveJSON("atlas-browser-profile-interrupted.cpuprofile", (await cdp.send("Profiler.stop")).profile) }
      catch (error) { failures.push(error) }
    }
    try { await stopTrace() } catch (error) { failures.push(error) }
    receipt.scripts ??= [...scripts.values()]
    try { await snapshotCapture?.close() } catch (error) { failures.push(error) }
    try { await cdp?.detach() } catch (error) { failures.push(error) }
    try { await context?.close() } catch (error) { failures.push(error) }
    try { saveJSON("atlas-browser-profile-partial.json", receipt) } catch (error) { failures.push(error) }
    try { receipt.native = await native?.close() } catch (error) { failures.push(error) }
    receipt.state = failures.length ? "blocked-or-partial" : "collected"
    receipt.failures = failures.map((error) => error instanceof Error ? error.stack ?? error.message : String(error))
    saveJSON("atlas-browser-profile-receipt.json", receipt)
    await testInfo.attach("atlas-browser-profile-receipt", { path: testInfo.outputPath("atlas-browser-profile-receipt.json"), contentType: "application/json" })
  }
  if (failures.length) throw new AggregateError(failures, "Native browser diagnostic did not complete")
})

function observeNativeSnapshot(session: CDPSession, origin: string) {
  const requests: {
    requestId: string; url: string; method: string; redirected: boolean;
    responseUrl?: string; status?: number; fromDiskCache?: boolean; fromServiceWorker?: boolean;
    encodedDataLength?: number; terminal?: "finished" | "failed"; failure?: string;
    bodyBytes?: number; bodySha256?: string;
  }[] = []
  const observation = {
    transport: "dedicated-cdp-session-original-browser-response",
    limits: { maxResourceBufferSize: 64 * 1024 * 1024, maxTotalBufferSize: 128 * 1024 * 1024 },
    detached: false,
    requests,
  }
  const request = (event: { requestId: string; request: { url: string; method: string }; redirectResponse?: unknown }) => {
    const url = new URL(event.request.url)
    if (url.origin !== origin || url.pathname !== "/api/atlas/snapshot") return
    requests.push({
      requestId: event.requestId, url: event.request.url, method: event.request.method,
      redirected: event.redirectResponse !== undefined,
    })
  }
  const response = (event: {
    requestId: string;
    response: { url: string; status: number; fromDiskCache?: boolean; fromServiceWorker?: boolean };
  }) => {
    const current = requests.find((item) => item.requestId === event.requestId)
    if (current) Object.assign(current, {
      responseUrl: event.response.url, status: event.response.status,
      fromDiskCache: event.response.fromDiskCache ?? false,
      fromServiceWorker: event.response.fromServiceWorker ?? false,
    })
  }
  const finished = (event: { requestId: string; encodedDataLength: number }) => {
    const current = requests.find((item) => item.requestId === event.requestId)
    if (current) Object.assign(current, { terminal: "finished", encodedDataLength: event.encodedDataLength })
  }
  const failed = (event: { requestId: string; errorText: string }) => {
    const current = requests.find((item) => item.requestId === event.requestId)
    if (current) Object.assign(current, { terminal: "failed", failure: event.errorText })
  }
  session.on("Network.requestWillBeSent", request)
  session.on("Network.responseReceived", response)
  session.on("Network.loadingFinished", finished)
  session.on("Network.loadingFailed", failed)
  return {
    observation,
    enable: () => session.send("Network.enable", observation.limits),
    async read(http: Response) {
      // Wait for this observer's bounded completion signal before retrieving the original body.
      await expect.poll(() => requests.map((item) => item.terminal), { timeout: UI_TIMEOUT_MS }).toEqual(["finished"])
      expect(requests).toHaveLength(1)
      const current = requests[0]!
      expect(current).toMatchObject({
        url: http.url(), responseUrl: http.url(), method: "GET", status: http.status(),
        redirected: false, fromDiskCache: false, fromServiceWorker: false,
      })
      const body = await session.send("Network.getResponseBody", { requestId: current.requestId })
      const bytes = Buffer.from(body.body, body.base64Encoded ? "base64" : "utf8")
      expect(bytes.length).toBeLessThanOrEqual(observation.limits.maxResourceBufferSize)
      Object.assign(current, { bodyBytes: bytes.length, bodySha256: digest(bytes) })
      return bytes
    },
    async close() {
      if (observation.detached) return
      session.off("Network.requestWillBeSent", request)
      session.off("Network.responseReceived", response)
      session.off("Network.loadingFinished", finished)
      session.off("Network.loadingFailed", failed)
      await session.detach()
      observation.detached = true
    },
  }
}


function digest(bytes: Uint8Array | string) {
  return createHash("sha256").update(bytes).digest("hex")
}
