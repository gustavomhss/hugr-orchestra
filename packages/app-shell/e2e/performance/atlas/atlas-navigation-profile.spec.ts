import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { appendFileSync, copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { gzipSync } from "node:zlib"
import { isAbsolute, join, relative } from "node:path"
import { expect, test, type CDPSession, type Response } from "@playwright/test"
import { atlasHref } from "../../../src/orchestra/chapters/atlas/atlas-route"
import { startAtlasNative, prepareAtlasPage } from "./atlas-native.fixture"
import { captureUsefulBitmap, readyView, targets } from "./atlas-measurement"
import type { AtlasExpectedView, AtlasSample } from "./atlas-measurement"

// The existing performance config builds for the page origin and runs all three real repeats.
// Each repeat captures one initial navigation only. The frozen 306-sample protocol is unchanged.
// Raw diagnostic files stay outside the checkout; only lossless gzip payloads are published after native cleanup.
const UI_TIMEOUT_MS = 30_000
test.describe.configure({ retries: 0 })
test("profile one native first useful map with the existing bitmap helper @production-channel", async ({ browser }, testInfo) => {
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
  const staging = mkdtempSync(join(tmpdir(), "atlas-navigation-profile-"))
  const relativeStaging = relative(realpathSync(process.env.GITHUB_WORKSPACE), realpathSync(staging))
  assert.ok(relativeStaging === ".." || relativeStaging.startsWith("../") || isAbsolute(relativeStaging),
    "Diagnostic staging must be outside the code checkout")
  const artifacts: {
    file: string; bytes: number; sha256: string; contentEncoding: "gzip";
    decodedFile: string; decodedBytes: number; decodedSha256: string;
  }[] = []
  const save = (name: string, bytes: Buffer | string) => {
    const compressed = gzipSync(bytes)
    const artifact = {
      file: name + ".gz", bytes: compressed.length, sha256: digest(compressed), contentEncoding: "gzip" as const,
      decodedFile: name, decodedBytes: Buffer.byteLength(bytes), decodedSha256: digest(bytes),
    }
    writeFileSync(join(staging, artifact.file), compressed)
    artifacts.push(artifact)
    return artifact
  }
  const saveJSON = (name: string, value: unknown) => save(name, JSON.stringify(value, null, 2) + "\n")
  const failures: unknown[] = []
  const usedScriptIds = new Set<string>()
  const scripts = new Map<string, { scriptId: string; url: string; sourceMapURL?: string; hash?: string; startLine: number; startColumn: number }>()
  const sourceArtifacts: Record<string, unknown>[] = []
  const requests: { url: string; status: number; phase: string }[] = []
  const errors: string[] = []
  let phase = "preparation"
  let native: Awaited<ReturnType<typeof startAtlasNative>> | undefined
  let context: Awaited<ReturnType<typeof browser.newContext>> | undefined
  let cdp: CDPSession | undefined
  let observedResponse: Response | undefined
  let snapshotCapture: ReturnType<typeof observeNativeSnapshot> | undefined
  let tracing = false
  let cpuActive = false
  const traceConfig = { excludedCategories: ["*"], includedCategories: ["devtools.timeline", "v8.execute", "toplevel",
    "blink.user_timing", "loading", "disabled-by-default-devtools.timeline",
    "disabled-by-default-devtools.timeline.frame", "disabled-by-default-devtools.timeline.stack"] }
  const receipt: Record<string, unknown> = {
    schemaVersion: 1, kind: "atlas-native-navigation-profile-diagnostic", state: "preparing",
    sourceRevision: process.env.GITHUB_SHA ?? null, sourceBase: "1dd9750e2698020ba2c7b4c49f14a02303f8d4a0",
    productBase: "1dd9750e2698020ba2c7b4c49f14a02303f8d4a0",
    atlasQualifiedBase: "537eadaecf6b72367f8d9ca7639dd04e130aeea7",
    qualification: "DIAGNOSTIC_ONLY_NOT_A_PERFORMANCE_VERDICT", productBudgetsP95ms: targets,
    protocolSha256: digest(protocolBytes), supplementalProtocolSha256: digest(eventProtocolBytes),
    runnerSelectionSha256: digest(selectionBytes), runnerRepeats: 3, repeatIndex: testInfo.repeatEachIndex,
    warmups: 0, plannedSamples: 1, plannedRunSamples: 3, plannedRunNavigations: 3,
    samplingIntervalMicroseconds: 1000, browser: browser.version(), requests, errors, sourceArtifacts, artifacts,
    artifactStorage: { stagingOutsideWorkspace: true, payloadEncoding: "gzip", publication: "after-native-close-attempt" },
    differencesFromBenchmark: ["Three real performance-config repeats, each with one diagnostic first-map navigation; no selections, warmups or qualified latency population.",
      "Debugger, CPU sampling and timeline tracing add overhead. Existing production build is unchanged.",
      "The same native fixture, scope A, first useful map readiness and bitmap helper are used. The click-only semantic probe is unchanged and not invoked."],
    limitations: ["No p95, budget certification, speedup, physical paint, INP, human evaluation or global acceptance.",
      "Navigation includes automation, Debugger, CPU sampling, timeline tracing and bitmap collection; do not compare its latency with the unprofiled 306-sample benchmark.",
      "CPU samples are statistical. Negative timeDeltas must not be summed, clamped or interpreted as physical durations; use counts and complete trace events.",
      "The native backend and index are resident before navigation. This isolates browser first-map startup, not native indexing or cold backend startup.",
      "Each repeat preserves the full snapshot, manifest, corpus counts, native index receipt and exact catalog hashes for comparison; no corpus differences are normalized away.",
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
    const name = "atlas-browser-navigation-trace.json"
    const path = join(staging, name)
    writeFileSync(path, "")
    let streamComplete = false
    try {
      while (true) {
        const chunk = await session.send("IO.read", { handle: result.stream })
        appendFileSync(path, Buffer.from(chunk.data, chunk.base64Encoded ? "base64" : "utf8"))
        if (chunk.eof) {
          streamComplete = true
          break
        }
      }
    } finally {
      try { await session.send("IO.close", { handle: result.stream }) }
      finally {
        receipt.navigationTrace = { ...save(name, readFileSync(path)),
          dataLossOccurred: result.dataLossOccurred, streamComplete }
        rmSync(path, { force: true })
      }
    }
    assert.equal(result.dataLossOccurred, false, "Trace data loss; raw trace retained")
    assert.equal(streamComplete, true, "Trace stream incomplete; partial bytes retained")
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
      if (url.pathname === "/api/atlas/snapshot") observedResponse = response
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
    phase = "navigation"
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
            navigationProfile.sampleCount = raw.profile.samples?.length ?? 0
            navigationProfile.negativeTimeDeltaCount = raw.profile.timeDeltas?.filter((delta: number) => delta < 0).length ?? 0
            navigationProfile.metricsAfter = await cdp!.send("Performance.getMetrics")
          }
        } finally { await stopTrace() }
      }
    })()
    const body = await snapshotCapture.read(response)
    receipt.snapshotHTTP = { ...save("atlas-browser-profile-snapshot.json", body),
      url: response.url(), status: response.status(), qualification: "BODY_PRESERVED_VALIDATION_PENDING" }
    await snapshotCapture.close()
    const snapshot = JSON.parse(body.toString("utf8")) as { data?: {
      readManifest?: { manifestId?: string; code?: { revision?: string } };
      catalog?: { manifestId?: string; nodes: { id: string; path: string }[]; edges: unknown[]; coverage: unknown };
    } }
    Object.assign(receipt.snapshotHTTP as Record<string, unknown>, {
      manifestId: snapshot.data?.readManifest?.manifestId ?? null, catalogManifestId: snapshot.data?.catalog?.manifestId ?? null,
    })
    assert.equal(response.status(), 200)
    assert.equal(new URL(response.url()).searchParams.get("location[directory]"), binding.directory)
    assert.equal(snapshot.data?.readManifest?.manifestId, binding.manifestId)
    assert.equal(snapshot.data?.catalog?.manifestId, binding.manifestId)
    assert.equal(snapshot.data?.readManifest?.code?.revision, process.env.GITHUB_SHA)
    const catalog = snapshot.data?.catalog
    assert.ok(catalog)
    assert.equal(catalog.nodes.length, binding.catalogObjects)
    assert.equal(catalog.edges.length, binding.catalogEdges)
    assert.equal(catalog.nodes.some((node) =>
      node.path.startsWith("packages/app-shell/e2e/test-results/") ||
      node.path.startsWith("packages/app-shell/e2e/playwright-report/")), false,
    "Generated diagnostic/report files entered the native catalog")
    receipt.corpus = {
      readManifest: snapshot.data?.readManifest,
      catalogObjects: catalog.nodes.length, catalogEdges: catalog.edges.length,
      indexedDocuments: binding.indexedDocuments, coverage: catalog.coverage,
      catalogSha256: digest(JSON.stringify(catalog)),
      catalogNodesSha256: digest(JSON.stringify(catalog.nodes)),
      catalogEdgesSha256: digest(JSON.stringify(catalog.edges)),
      hashing: "Exact JSON serialization of each captured value, retaining array order and every field; no normalization",
      generatedOutputPathsInCatalog: 0,
    }
    assert.equal(navigationSample.state, "observed")
    Object.assign(receipt.snapshotHTTP as Record<string, unknown>, { qualification: "NATIVE_BINDING_MATCHED" })
    assert.deepEqual(errors, [])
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
    receipt.sourceCollection = saveJSON("atlas-browser-navigation-scripts.json", sourceArtifacts)
    assert.deepEqual(errors, [])
  } catch (error) { failures.push(error) }
  finally {
    phase = "cleanup"
    if (cpuActive && cdp) {
      try { saveJSON("atlas-browser-profile-interrupted.cpuprofile", (await cdp.send("Profiler.stop")).profile) }
      catch (error) { failures.push(error) }
    }
    try { await stopTrace() } catch (error) { failures.push(error) }
    receipt.scripts ??= [...scripts.values()]
    // Preserve the original response even if readiness failed after its headers arrived.
    if (!receipt.snapshotHTTP && snapshotCapture && observedResponse) {
      try {
        const body = await snapshotCapture.read(observedResponse)
        receipt.snapshotHTTP = { ...save("atlas-browser-profile-snapshot.json", body),
          url: observedResponse.url(), status: observedResponse.status(), qualification: "PARTIAL_NAVIGATION_BODY_NOT_VALIDATED" }
      } catch (error) { failures.push(error) }
    }
    try { await snapshotCapture?.close() } catch (error) { failures.push(error) }
    try { await cdp?.detach() } catch (error) { failures.push(error) }
    try { await context?.close() } catch (error) { failures.push(error) }
    try { receipt.native = await native?.close() } catch (error) { failures.push(error) }
    const exported: string[] = []
    try {
      for (const artifact of artifacts) {
        try {
          copyFileSync(join(staging, artifact.file), testInfo.outputPath(artifact.file))
          const bytes = readFileSync(testInfo.outputPath(artifact.file))
          assert.equal(bytes.length, artifact.bytes)
          assert.equal(digest(bytes), artifact.sha256)
          exported.push(artifact.file)
        } catch (error) { failures.push(error) }
      }
    } finally {
      try { rmSync(staging, { recursive: true, force: true }) } catch (error) { failures.push(error) }
    }
    receipt.artifactExport = { afterNativeCloseAttempt: true, expected: artifacts.length, exported,
      stagingRemoved: !existsSync(staging), rawCodeFilesPublished: 0 }
    receipt.state = failures.length ? "blocked-or-partial" : "collected"
    receipt.failures = failures.map((error) => error instanceof Error ? error.stack ?? error.message : String(error))
    const receiptPath = testInfo.outputPath("atlas-browser-navigation-receipt.json")
    writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n")
    await testInfo.attach("atlas-browser-navigation-receipt", { path: receiptPath, contentType: "application/json" })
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
