import assert from "node:assert/strict"
import { appendFileSync, writeFileSync } from "node:fs"
import { chromium, test } from "@playwright/test"
import { captureBridgeConfiguration, runUsabilityBridge } from "./atlas-agent-usability.bridge"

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
  const log = (value: unknown) => appendFileSync(testInfo.outputPath("atlas-usability-events.ndjson"), JSON.stringify(value) + "\n")
  try {
    store = await prepareNewEvaluationStore(process.env.GITHUB_WORKSPACE!)
    const nativeStarted = performance.now()
    native = await startAtlasNative(testInfo)
    const env = Object.fromEntries(Object.entries(process.env).filter(
      ([key, value]) => value !== undefined && key !== "ATLAS_USAGE_TOKEN" && key !== "GITHUB_TOKEN",
    )) as Record<string, string>
    browser = await chromium.launch({ headless: true, env })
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
      qualification: "PREPARATION_ONLY_NOT_A_TASK_SUCCESS",
      notes: ["Native HttpApi and production bundle; no product API interception", "New empty evaluation knowledge store, not recovered project history"],
    }, null, 2) + "\n")
    await runUsabilityBridge({
      configuration, browser, native: native.ready, testInfo, log,
      // Preserve the existing fixture's 25-minute bound and leave cleanup time.
      hardDeadline: nativeStarted + 1_500_000 - 45_000,
    })
  } finally {
    try { await browser?.close() }
    finally { try { await native?.close() } finally { store?.close() } }
  }
})
