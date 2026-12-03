import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { appendFileSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { test, type CDPSession } from "@playwright/test"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { startAtlasNative, prepareAtlasPage } from "../performance/atlas/atlas-native.fixture"
import { observeAtlasEventTiming } from "../performance/atlas/atlas-event-timing"
import { armClick, captureUsefulBitmap, nodeCard, readyView, targets } from "../performance/atlas/atlas-measurement"
import type { AtlasExpectedView, AtlasSample } from "../performance/atlas/atlas-measurement"

// A single diagnostic entry uses the existing production config (repeat 1). The performance config
// requires three repeats in test-ci-request.ts. Neither that runner nor the frozen 306-sample protocol changes.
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
  assert.equal(testInfo.repeatEachIndex, 0)
  const selectionBytes = readFileSync(join(process.env.GITHUB_WORKSPACE, "test-ci-evidence/playwright-selection.json"))
  const selected = JSON.parse(selectionBytes.toString("utf8")) as { config: { projects: { name: string; repeatEach: number }[] } }
  const projects = selected.config.projects.filter((project) => project.name === testInfo.project.name)
  assert.equal(projects.length, 1)
  assert.equal(projects[0]!.repeatEach, 1)
  const protocolBytes = readFileSync(join(process.env.GITHUB_WORKSPACE, "docs/specs/atlas-2/execution/evidence/performance-protocol.json"))
  const eventProtocolBytes = readFileSync(join(process.env.GITHUB_WORKSPACE, "docs/specs/atlas-2/execution/evidence/native-event-timing-protocol.json"))
  const protocol = JSON.parse(protocolBytes.toString("utf8")) as { id: string; corpus: { scopeA: string; selection: string[] }; sampling: { warmupLocalSelections: number } }
  const eventProtocol = JSON.parse(eventProtocolBytes.toString("utf8")) as { id: string; productBudgetsP95ms: Record<string, number> }
  assert.equal(protocol.id, "AT2-PERF-ORCHESTRA-CHECKOUT-v1")
  assert.equal(eventProtocol.id, "AT2-NATIVE-EVENT-TIMING-v1")
  assert.equal(protocol.sampling.warmupLocalSelections, 6)
  assert.deepEqual(eventProtocol.productBudgetsP95ms, targets)
  const digest = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex")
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
  let tracing = false
  let cpuActive = false
  const receipt: Record<string, unknown> = {
    schemaVersion: 1, kind: "atlas-native-local-selection-profile-diagnostic", state: "preparing",
    sourceRevision: process.env.GITHUB_SHA ?? null, sourceBase: "aa86de4d203472da3dfe06d972c1925a54cdd77e",
    qualification: "DIAGNOSTIC_ONLY_NOT_A_PERFORMANCE_VERDICT", productBudgetsP95ms: targets,
    protocolSha256: digest(protocolBytes), supplementalProtocolSha256: digest(eventProtocolBytes),
    runnerSelectionSha256: digest(selectionBytes), runnerRepeats: 1, warmups: 6, plannedSamples: 12,
    samplingIntervalMicroseconds: 1000, browser: browser.version(), requests, errors, samples, profiles, sourceArtifacts,
    differencesFromBenchmark: ["One production-config repeat and twelve local selections, no navigation/scope population.",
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
    const name = "atlas-browser-profile-trace.json"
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
    receipt.trace = { file: name, bytes: bytes.length, sha256: digest(bytes), dataLossOccurred: result.dataLossOccurred }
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
    // Production config's compiled default server differs from the random native origin. Match
    // native-finding's explicit per-server project selection without changing the build or HTTP data.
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
    const href = new URL(atlasHref("explore", "", { experience: "2", scope: binding.scopeA, target: binding.scopeA }), binding.origin).href
    const [response] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === "/api/atlas/snapshot" && new URL(response.url()).origin === binding.origin),
      page.goto(href, { waitUntil: "commit" }),
    ])
    await readyView(page, { manifestId: binding.manifestId, scope: binding.scopeA, card: binding.scopeAChild, selection: null })
    const body = await response.body()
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
    await cdp.send("Tracing.start", { transferMode: "ReturnAsStream", traceConfig: { excludedCategories: ["*"],
      includedCategories: ["devtools.timeline", "v8.execute", "toplevel", "blink.user_timing", "loading",
        "disabled-by-default-devtools.timeline", "disabled-by-default-devtools.timeline.frame", "disabled-by-default-devtools.timeline.stack"] } })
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
