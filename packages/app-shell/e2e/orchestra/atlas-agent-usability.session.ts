import assert from "node:assert/strict"
import { appendFileSync, statSync, writeFileSync } from "node:fs"
import { chromium, test, type Browser, type TestInfo } from "@playwright/test"
import { captureBridgeConfiguration, createUsabilityContext, runUsabilityBridge, transportAbortSignal, usabilityError } from "./atlas-agent-usability.bridge"

async function preflight(browser: Browser, testInfo: TestInfo, log: (value: unknown) => void) {
  const began = performance.now()
  // Reproduce the near-deadline control-read input through the live helper,
  // without network requests, product navigation or waiting for a timer.
  const transportTimeoutInputsMs = [4765.054431000026, 0.25]
  for (const timeout of transportTimeoutInputsMs) {
    assert.doesNotThrow(() => assert.equal(transportAbortSignal(timeout).aborted, false))
  }
  const traces: { file: string; bytes: number }[] = []
  assert.equal(browser.contexts().length, 0)
  // Exercise the exact live-context lifecycle twice, without native preparation,
  // product navigation, participant prompts or control-branch writes.
  for (const cycle of [1, 2]) {
    const file = `atlas-usability-preflight-${cycle}.zip`
    const path = testInfo.outputPath(file)
    const owned = await createUsabilityContext({ browser, options: {}, tracePath: path, log })
    let primaryFailed = false
    try {
      const page = await owned.context.newPage()
      await page.goto("about:blank", { waitUntil: "domcontentloaded", timeout: 10_000 })
      assert.equal(page.url(), "about:blank")
    } catch (primary) {
      primaryFailed = true
      log({ kind: "preflight-primary-error", cycle, error: usabilityError(primary) })
      throw primary
    } finally {
      try { await owned.close() }
      catch (cleanup) {
        log({ kind: "preflight-cleanup-error", cycle, primaryPreserved: primaryFailed, error: usabilityError(cleanup) })
        if (!primaryFailed) throw cleanup
      }
    }
    assert.equal(browser.contexts().length, 0)
    const trace = statSync(path)
    assert.ok(trace.isFile() && trace.size > 0, "The manual trace must be retained before native preparation")
    traces.push({ file, bytes: trace.size })
  }
  const receipt = { schemaVersion: 1, kind: "browser-context-trace-preflight", state: "passed", revision: process.env.GITHUB_SHA,
    browser: browser.version(), traceOwner: "manual-harness", runnerTrace: testInfo.project.use.trace,
    transportTimeoutInputsMs, transportTimeoutSignals: "created-without-error",
    elapsedMs: performance.now() - began, cycles: traces, productOpened: false, nativePrepared: false, tasksStarted: 0 }
  writeFileSync(testInfo.outputPath("atlas-usability-preflight.json"), JSON.stringify(receipt, null, 2) + "\n")
  log(receipt)
  process.stdout.write(`ATLAS_USABILITY_PREFLIGHT ${JSON.stringify({ state: receipt.state, elapsedMs: receipt.elapsedMs, cycles: traces.length })}\n`)
}

// No page/browser fixture: browser creation must happen after credential removal.
test("Atlas autonomous agent usability session @production-channel", async ({}, testInfo) => {
  testInfo.setTimeout(2_400_000)
  const configuration = captureBridgeConfiguration()
  assert.equal(process.env.CI, "true")
  assert.equal(process.env.GITHUB_ACTIONS, "true")
  assert.equal(process.platform, "linux")
  assert.equal(testInfo.config.metadata.bundle, "production")
  assert.equal(process.env.ORCHESTRA_CHANNEL, "prod")
  assert.equal(testInfo.retry, 0)
  assert.equal(testInfo.repeatEachIndex, 0)

  // These imports and every native/browser spawn follow the credential scrub.
  const { prepareNewEvaluationStore } = await import("../performance/atlas/atlas-new-store.fixture")
  const { startAtlasNative } = await import("../performance/atlas/atlas-native.fixture")
  let store: Awaited<ReturnType<typeof prepareNewEvaluationStore>> | undefined
  let native: Awaited<ReturnType<typeof startAtlasNative>> | undefined
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
  let stage = "trace-configuration"
  let primary: { stage: string; error: unknown } | undefined
  const cleanupFailures: { stage: string; error: unknown }[] = []
  const eventLogFailures: unknown[] = []
  // Diagnostic I/O must not replace the original failure or prevent cleanup.
  // A diagnostic failure still fails an otherwise successful session below.
  const log = (value: unknown) => {
    try { appendFileSync(testInfo.outputPath("atlas-usability-events.ndjson"), JSON.stringify(value) + "\n") }
    catch (error) { if (eventLogFailures.length === 0) eventLogFailures.push(error) }
  }
  try {
    assert.equal(testInfo.project.use.trace, "off", "Automatic Playwright tracing must be off; the harness owns context traces")
    const env = Object.fromEntries(Object.entries(process.env).filter(
      ([key, value]) => value !== undefined && key !== "ATLAS_USAGE_TOKEN" && key !== "GITHUB_TOKEN",
    )) as Record<string, string>
    stage = "browser-preflight"
    browser = await chromium.launch({ headless: true, env, timeout: 30_000 })
    await test.step("Validate transport timeout and manual tracing before native preparation", () => preflight(browser!, testInfo, log), { timeout: 60_000 })
    stage = "new-evaluation-store"
    store = await prepareNewEvaluationStore(process.env.GITHUB_WORKSPACE!)
    stage = "native-runtime"
    const nativeStarted = performance.now()
    native = await startAtlasNative(testInfo)
    writeFileSync(testInfo.outputPath("atlas-usability-binding.json"), JSON.stringify({
      schemaVersion: 1,
      kind: "autonomous-agent-native-ui-preparation",
      studyId: configuration.studyId,
      participantId: configuration.participantId,
      runId: configuration.runId,
      runAttempt: configuration.runAttempt,
      revision: process.env.GITHUB_SHA,
      bundle: testInfo.config.metadata.bundle,
      browser: browser.version(),
      viewport: configuration.viewport,
      locale: configuration.locale,
      scheme: configuration.scheme,
      evaluationStore: store.receipt,
      native: native.ready,
      projectionDigest: store.projectionDigest,
      traceOwner: "manual-harness",
      preflight: "atlas-usability-preflight.json",
      qualification: "PREPARATION_ONLY_NOT_A_TASK_SUCCESS",
      notes: ["Native HttpApi and production bundle; no product API interception", "New empty evaluation knowledge store, not recovered project history"],
    }, null, 2) + "\n")
    stage = "live-bridge"
    await runUsabilityBridge({
      configuration, browser, native: native.ready, testInfo, log,
      // Preserve the existing fixture's 25-minute bound and leave cleanup time.
      hardDeadline: nativeStarted + 1_500_000 - 45_000,
    })
  } catch (error) {
    primary = { stage, error }
    log({ kind: "session-primary-error", at: new Date().toISOString(), stage, error: usabilityError(error) })
  } finally {
    const cleanup: { stage: string; run: () => unknown }[] = [
      { stage: "browser-close", run: () => browser?.close() },
      { stage: "native-close", run: () => native?.close() },
      { stage: "evaluation-store-close", run: () => store?.close() },
    ]
    for (const operation of cleanup) {
      try { await operation.run() }
      catch (error) {
        cleanupFailures.push({ stage: operation.stage, error })
        log({ kind: "session-cleanup-error", at: new Date().toISOString(), stage: operation.stage, error: usabilityError(error) })
      }
    }
    try {
      writeFileSync(testInfo.outputPath("atlas-usability-lifecycle.json"), JSON.stringify({
        schemaVersion: 1, revision: process.env.GITHUB_SHA,
        primary: primary ? { stage: primary.stage, error: usabilityError(primary.error) } : null,
        cleanupFailures: cleanupFailures.map((failure) => ({ stage: failure.stage, error: usabilityError(failure.error) })),
        eventLogFailures: eventLogFailures.map(usabilityError),
      }, null, 2) + "\n")
    } catch (error) { cleanupFailures.push({ stage: "lifecycle-receipt", error }) }
  }
  if (primary) throw primary.error
  if (cleanupFailures.length || eventLogFailures.length)
    throw new AggregateError([...cleanupFailures.map((failure) => failure.error), ...eventLogFailures], "Usability session cleanup or evidence recording failed")
})
