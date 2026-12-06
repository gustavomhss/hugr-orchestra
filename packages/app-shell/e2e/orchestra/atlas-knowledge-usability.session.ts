import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { appendFileSync, lstatSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs"
import { sep } from "node:path"
import { chromium, expect, test, type Browser, type TestInfo } from "@playwright/test"
import { Schema } from "effect"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import type { AtlasNativeReady } from "../performance/atlas/atlas-native.runtime"
import { captureBridgeConfiguration, createUsabilityContext, runUsabilityBridge, transportAbortSignal, usabilityError, type KnowledgePreparation, type KnowledgeTask } from "./atlas-agent-usability.bridge"

type Corpus = Awaited<ReturnType<typeof import("./atlas-knowledge-corpus.fixture").prepareKnowledgeCorpus>>
type VerifiedCorpus = Awaited<ReturnType<Corpus["verifyNative"]>>
const PublicTask = Schema.Struct({
  studyId: Schema.Literal("atlas-knowledge-20261205-r1"), taskId: Schema.Literal("K1"), taskLimitMs: Schema.Literal(480000),
  participantPrompt: Schema.Struct({ br: Schema.String, en: Schema.String }),
})

async function browserPreflight(browser: Browser, testInfo: TestInfo, log: (value: unknown) => void) {
  const began = performance.now()
  const transportTimeoutInputsMs = [4765.054431000026, 0.25]
  for (const timeout of transportTimeoutInputsMs)
    assert.doesNotThrow(() => assert.equal(transportAbortSignal(timeout).aborted, false))
  const traces: { file: string; bytes: number }[] = []
  assert.equal(browser.contexts().length, 0)
  // Same manual trace lifecycle as live, before the expensive native index.
  for (const cycle of [1, 2]) {
    const file = `atlas-knowledge-browser-preflight-${cycle}.zip`
    const owned = await createUsabilityContext({ browser, options: {}, tracePath: testInfo.outputPath(file), log })
    let primaryFailed = false
    try {
      const page = await owned.context.newPage()
      await page.goto("about:blank", { waitUntil: "domcontentloaded", timeout: 10_000 })
      assert.equal(page.url(), "about:blank")
    } catch (primary) {
      primaryFailed = true
      log({ kind: "browser-preflight-primary-error", cycle, error: usabilityError(primary) })
      throw primary
    } finally {
      try { await owned.close() }
      catch (cleanup) {
        log({ kind: "browser-preflight-cleanup-error", cycle, primaryPreserved: primaryFailed, error: usabilityError(cleanup) })
        if (!primaryFailed) throw cleanup
      }
    }
    assert.equal(browser.contexts().length, 0)
    const trace = statSync(testInfo.outputPath(file))
    assert.ok(trace.isFile() && trace.size > 0)
    traces.push({ file, bytes: trace.size })
  }
  const receipt = { schemaVersion: 1, kind: "knowledge-browser-context-trace-preflight", state: "passed",
    revision: process.env.GITHUB_SHA, browser: browser.version(), traceOwner: "manual-harness", runnerTrace: testInfo.project.use.trace,
    transportTimeoutInputsMs, transportTimeoutSignals: "created-without-error", elapsedMs: performance.now() - began,
    cycles: traces, productOpened: false, nativePrepared: false, tasksStarted: 0 }
  writeFileSync(testInfo.outputPath("atlas-knowledge-browser-preflight.json"), JSON.stringify(receipt, null, 2) + "\n")
  log(receipt)
}

async function corpusUiPreflight(input: {
  browser: Browser
  native: AtlasNativeReady
  verified: VerifiedCorpus
  configuration: ReturnType<typeof captureBridgeConfiguration>
  testInfo: TestInfo
  log: (value: unknown) => void
}) {
  const { browser, native, verified, configuration, testInfo, log } = input
  const copy = configuration.locale === "br"
    ? { close: "Fechar", read: "Ler arquivo atual", current: "Arquivo atual do projeto", authority: "Sugestão · T2",
      authoring: "Afirmação descritiva", freshness: "Em dia", proof: "Sem prova registrada", unverified: "Fonte não verificada",
      currentNote: "O conteúdo atual não comprova a revisão registrada. A referência completa está nos detalhes abaixo." }
    : { close: "Close", read: "Read current file", current: "Current project file", authority: "Suggestion · T2",
      authoring: "Descriptive statement", freshness: "Up to date", proof: "No proof recorded", unverified: "Source not verified",
      currentNote: "Current contents do not attest the recorded revision. The full reference is in the details below." }
  const owned = await createUsabilityContext({ browser,
    options: { viewport: configuration.viewport, locale: configuration.locale === "br" ? "pt-BR" : "en-US", colorScheme: configuration.scheme },
    tracePath: testInfo.outputPath("atlas-knowledge-ui-preflight.zip"), log })
  const frames: { file: string; sha256: string; bytes: number; capturedAt: string; url: string; factKey: string | null; state: string }[] = []
  const pageErrors: string[] = []
  const outcomes: { key: string; hash: string; manifestId: string; currentSha256: string; returnedToSameFact: true }[] = []
  let primaryFailed = false
  try {
    const page = await owned.context.newPage()
    page.setDefaultTimeout(30_000)
    page.setDefaultNavigationTimeout(30_000)
    page.on("pageerror", (error) => { pageErrors.push(error.message); log({ kind: "knowledge-ui-preflight-pageerror", message: error.message }) })
    await page.addInitScript(({ directory, origin, locale, scheme }) => {
      localStorage.setItem("orchestra.settings.dat:defaultServerUrl", origin)
      localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
      localStorage.setItem("orchestra-theme-id", "oc-2")
      localStorage.setItem("orchestra-color-scheme", scheme)
      localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale }))
      localStorage.setItem("orchestra.global.dat:server", JSON.stringify({ list: [origin], projects: { [origin]: [{ worktree: directory, expanded: true }] }, lastProject: { [origin]: directory } }))
      const layout = JSON.stringify({ home: { selection: { server: origin, directory } } })
      localStorage.setItem("orchestra.global.dat:layout", layout)
      localStorage.setItem(`orchestra.global.dat:${origin}\u0000layout`, layout)
    }, { directory: native.directory, origin: native.origin, locale: configuration.locale, scheme: configuration.scheme })
    const capture = async (state: string, factKey: string | null = null) => {
      const file = `atlas-knowledge-ui-preflight-${frames.length + 1}-${state}.png`
      const bytes = await page.screenshot({ type: "png", fullPage: false, animations: "allow" })
      const frame = { file, sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length,
        capturedAt: new Date().toISOString(), url: page.url(), factKey, state }
      writeFileSync(testInfo.outputPath(file), bytes)
      writeFileSync(testInfo.outputPath(file.replace(/\.png$/, ".json")), JSON.stringify({ ...frame,
        ariaSnapshot: await page.locator("body").ariaSnapshot(), coordinatorOnly: true, deliveredToParticipant: false }, null, 2) + "\n")
      frames.push(frame)
    }
    await page.goto(new URL(atlasHref("explore", "", { experience: "2", scope: ".", target: ".", surface: "map" }), native.origin).href,
      { waitUntil: "domcontentloaded" })
    // The model publishes only after the native snapshot/review pair completes.
    // This bounds cold preparation; it is outside the participant's task clock.
    await expect(page.locator('.atw-workspace[data-atlas-experience="2"]')).toHaveAttribute("data-manifest-id", verified.manifestId, { timeout: 120_000 })
    await expect(page.locator('[data-atlas-v2="explorer"]').getByRole("searchbox")).toBeEnabled()
    await expect(page.locator("aside.atw-inspector")).toHaveCount(0)
    await capture("neutral-map")
    await page.locator('[data-atlas-v2="navigation"] a[data-atlas-destination="facts"]').click()
    const library = page.locator('[data-atlas-v2="knowledge-library"]')
    await expect(library.getByRole("searchbox")).toHaveValue("")
    await expect(library.locator("[data-fact-key]")).toHaveCount(verified.facts.length)
    const libraryUrl = page.url()
    await capture("collection")
    for (const fact of verified.facts) {
      assert.match(fact.key, /^[a-f0-9]+$/)
      assert.equal(fact.tier, "T2"); assert.equal(fact.authoring, "ADVISORY"); assert.equal(fact.storedFreshness, "FRESH"); assert.equal(fact.seal, null)
      const row = library.locator(`[data-fact-key="${fact.key}"]`)
      await expect(row.locator(".atk-fact-copy > strong")).toHaveText(fact.claim)
      await row.getByRole("button").click()
      const detail = page.locator(`[data-fact-detail="${fact.key}"]`)
      await expect(detail.getByRole("heading", { level: 2 })).toHaveText(fact.claim)
      await expect(detail.locator(".atv-fact-confidence > span > strong")).toHaveText([copy.authority, copy.authoring, copy.freshness, copy.proof])
      await expect(detail.locator(".atk-provenance-list .atk-state")).toHaveText(copy.unverified)
      for (const source of Object.values(fact.provenance ?? {})) {
        await expect(detail.locator(".atk-provenance-list").getByText(source.source, { exact: true })).toBeVisible()
        if (source.sha) await expect(detail.locator(".atk-provenance-list").getByText(source.sha, { exact: true })).toBeVisible()
      }
      const factUrl = page.url()
      assert.equal(new URL(factUrl).searchParams.get("fact"), fact.key)
      assert.equal(new URL(factUrl).searchParams.get("factRead"), verified.manifestId)
      await capture("fact", fact.key)
      const identity = detail.locator("details[data-fact-identity]")
      await identity.locator("summary").click()
      await expect(identity).toHaveAttribute("open", "")
      await expect(identity.locator("code")).toContainText([fact.key, fact.hash, fact.derivedAt, verified.manifestId, fact.tier, fact.authoring, fact.storedFreshness])
      await capture("fact-identity", fact.key)
      const sourceLink = detail.locator('button[data-source-kind="knowledge"]')
      await expect(sourceLink).toHaveAttribute("data-atlas-source-id", fact.key)
      await expect(sourceLink).toHaveAttribute("title", fact.file)
      await sourceLink.click()
      const reader = page.locator('[data-atlas-v2="source-reader"]')
      await expect(reader.getByRole("heading", { level: 2 })).toHaveText(fact.file.split("/").at(-1)!)
      await expect(reader.getByRole("button", { name: copy.read, exact: true })).toBeEnabled()
      await expect(reader.locator(".atv-source-content")).toHaveCount(0)
      const sourceIdentity = reader.locator("details[data-source-identity]")
      await sourceIdentity.locator("summary").click()
      await expect(sourceIdentity).toHaveAttribute("open", "")
      await expect(sourceIdentity.locator("code")).toHaveText([fact.file, fact.derivedAt, verified.manifestId, fact.key])
      await capture("recorded-reference", fact.key)
      await reader.getByRole("button", { name: copy.read, exact: true }).click()
      await expect(reader.getByRole("heading", { level: 3, name: copy.current, exact: true })).toBeFocused()
      await expect(reader.locator("[data-current-file-note]")).toHaveText(copy.currentNote)
      await expect(reader.locator("pre.atw-code")).toHaveText(fact.currentText)
      assert.equal(createHash("sha256").update((await reader.locator("pre.atw-code").textContent())!).digest("hex"), fact.currentSha256)
      await capture("current-file", fact.key)
      await page.locator("aside.atw-inspector").getByRole("button", { name: copy.close, exact: true }).click()
      await expect(page).toHaveURL(factUrl)
      await expect(reader).toHaveCount(0)
      await expect(detail.getByRole("heading", { level: 2 })).toHaveText(fact.claim)
      await capture("returned-fact", fact.key)
      outcomes.push({ key: fact.key, hash: fact.hash, manifestId: verified.manifestId, currentSha256: fact.currentSha256, returnedToSameFact: true })
      await page.locator("aside.atw-inspector").getByRole("button", { name: copy.close, exact: true }).click()
      await expect(page).toHaveURL(libraryUrl)
      await expect(page.locator("aside.atw-inspector")).toHaveCount(0)
      await expect(library.locator("[data-fact-key]")).toHaveCount(verified.facts.length)
    }
    assert.deepEqual(pageErrors, [])
    const receipt = { schemaVersion: 1, kind: "knowledge-native-ui-preflight", state: "passed", revision: process.env.GITHUB_SHA,
      studyId: configuration.studyId, manifestId: verified.manifestId, locale: configuration.locale, viewport: configuration.viewport,
      scheme: configuration.scheme, participants: 0, tasksStarted: 0, controlBranchWrites: 0, coordinatorOnly: true,
      qualification: "CORPUS_AND_UI_PATH_PREPARED_NOT_A_PARTICIPANT_SUCCESS", outcomes, frames, pageErrors }
    writeFileSync(testInfo.outputPath("atlas-knowledge-ui-preflight.json"), JSON.stringify(receipt, null, 2) + "\n")
    log(receipt)
  } catch (primary) {
    primaryFailed = true
    log({ kind: "knowledge-ui-preflight-primary-error", error: usabilityError(primary), frames, outcomes })
    throw primary
  } finally {
    try { await owned.close() }
    catch (cleanup) {
      log({ kind: "knowledge-ui-preflight-cleanup-error", primaryPreserved: primaryFailed, error: usabilityError(cleanup) })
      if (!primaryFailed) throw cleanup
    }
  }
  assert.equal(browser.contexts().length, 0)
}

// No page/browser fixture: capture and scrub credentials before any app/native spawn.
test("Atlas knowledge autonomous agent session @production-channel", async ({}, testInfo) => {
  testInfo.setTimeout(2_400_000)
  const configuration = captureBridgeConfiguration("knowledge")
  const mode = process.env.ATLAS_KNOWLEDGE_MODE
  const dataPath = process.env.ATLAS_KNOWLEDGE_CORPUS_PATH ?? ""
  const declarationSha256 = process.env.ATLAS_KNOWLEDGE_CORPUS_SHA256 ?? ""
  for (const key of ["GH_TOKEN", "ATLAS_RATIFY_TOKEN", "ATLAS_KNOWLEDGE_CORPUS_PATH", "ATLAS_KNOWLEDGE_CORPUS_SHA256"]) delete process.env[key]
  assert.equal(process.env.CI, "true"); assert.equal(process.env.GITHUB_ACTIONS, "true"); assert.equal(process.platform, "linux")
  assert.equal(testInfo.config.metadata.bundle, "production"); assert.equal(process.env.ORCHESTRA_CHANNEL, "prod")
  assert.equal(testInfo.retry, 0); assert.equal(testInfo.repeatEachIndex, 0)
  assert.deepEqual(configuration.viewport, { width: 1440, height: 900 }); assert.equal(configuration.scheme, "light")
  assert.equal(configuration.locale, configuration.participantId === "P05" ? "en" : "br")
  const ref = process.env.GITHUB_REF_NAME
  assert.ok(ref === "atlas-knowledge-check" || ref === "atlas-knowledge-run" || ref === "atlas-knowledge-resume")
  assert.equal(mode, ref === "atlas-knowledge-check" ? "preflight" : "live")
  const participants = ref === "atlas-knowledge-check" ? ["P01"] : ref === "atlas-knowledge-run" ? ["P01", "P02", "P03"] : ["P04", "P05"]
  assert.ok(participants.includes(configuration.participantId))
  const external = realpathSync(dataPath)
  assert.ok(external.startsWith(realpathSync(process.env.RUNNER_TEMP!) + sep))
  assert.ok(!external.startsWith(realpathSync(process.env.GITHUB_WORKSPACE!) + sep))
  assert.ok(lstatSync(dataPath).isFile() && !lstatSync(dataPath).isSymbolicLink())
  const bytes = readFileSync(external)
  assert.ok(bytes.length > 0 && bytes.length <= 65536)
  assert.match(declarationSha256, /^[a-f0-9]{64}$/)
  assert.equal(createHash("sha256").update(bytes).digest("hex"), declarationSha256)
  // This projection discards corpus fields. The full declaration never reaches the bridge.
  const task = Schema.decodeUnknownSync(PublicTask)(JSON.parse(bytes.toString("utf8")))
  for (const prompt of Object.values(task.participantPrompt)) assert.ok(prompt.trim().length > 0 && prompt.length <= 4000)
  const knowledge: KnowledgeTask = { studyId: task.studyId, taskId: task.taskId, taskLimitMs: task.taskLimitMs,
    prompt: { br: task.participantPrompt.br, en: task.participantPrompt.en } }
  const { prepareKnowledgeCorpus } = await import("./atlas-knowledge-corpus.fixture")
  const { startAtlasNative } = await import("../performance/atlas/atlas-native.fixture")
  let corpus: Corpus | undefined
  let native: Awaited<ReturnType<typeof startAtlasNative>> | undefined
  let browser: Browser | undefined
  let stage = "trace-configuration"
  let primary: { stage: string; error: unknown } | undefined
  const cleanupFailures: { stage: string; error: unknown }[] = []
  const eventLogFailures: unknown[] = []
  const log = (value: unknown) => {
    try { appendFileSync(testInfo.outputPath("atlas-knowledge-events.ndjson"), JSON.stringify(value) + "\n") }
    catch (error) { if (eventLogFailures.length === 0) eventLogFailures.push(error) }
  }
  try {
    assert.equal(testInfo.project.use.trace, "off", "Automatic tracing must be off; the harness owns context traces")
    const env = Object.fromEntries(Object.entries(process.env).filter(([key, value]) => value !== undefined &&
      !["ATLAS_USAGE_TOKEN", "GITHUB_TOKEN", "GH_TOKEN", "ATLAS_RATIFY_TOKEN", "ATLAS_KNOWLEDGE_CORPUS_PATH", "ATLAS_KNOWLEDGE_CORPUS_SHA256"].includes(key))) as Record<string, string>
    stage = "browser-preflight"
    browser = await chromium.launch({ headless: true, env, timeout: 30_000 })
    await test.step("Validate transport timeout and manual tracing before native preparation", () => browserPreflight(browser!, testInfo, log), { timeout: 60_000 })
    stage = "declared-evaluation-corpus"
    corpus = await prepareKnowledgeCorpus(process.env.GITHUB_WORKSPACE!, external)
    assert.equal(corpus.receipt.declarationSha256, declarationSha256)
    stage = "native-runtime"
    const nativeStarted = performance.now()
    native = await startAtlasNative(testInfo)
    stage = "native-corpus-verification"
    const verified = await corpus.verifyNative(native, testInfo)
    const binding = {
      schemaVersion: 1, kind: "knowledge-agent-native-ui-preparation", studyId: configuration.studyId, taskId: knowledge.taskId,
      taskLimitMs: knowledge.taskLimitMs, mode, wave: ref, participantId: configuration.participantId,
      runId: configuration.runId, runAttempt: configuration.runAttempt, revision: process.env.GITHUB_SHA,
      declarationSha256, declarationOutsideCheckout: true, bundle: testInfo.config.metadata.bundle, browser: browser.version(),
      viewport: configuration.viewport, locale: configuration.locale, scheme: configuration.scheme,
      corpus: corpus.receipt, seededProjectionDigest: corpus.projectionDigest, native: native.ready,
      traceOwner: "manual-harness", preflight: "atlas-knowledge-browser-preflight.json",
      qualification: "PREPARATION_ONLY_NOT_A_TASK_SUCCESS", productApiInterception: false,
    }
    const bindingPath = testInfo.outputPath("atlas-knowledge-binding.json")
    writeFileSync(bindingPath, JSON.stringify(binding, null, 2) + "\n")
    // Read the exact stored bytes: this public receipt can be reconciled with
    // the private artifact later without sending corpus content to the bridge.
    const bindingBytes = readFileSync(bindingPath)
    const prepared = JSON.parse(bindingBytes.toString("utf8")) as typeof binding
    assert.equal(prepared.studyId, configuration.studyId)
    assert.equal(prepared.participantId, configuration.participantId)
    assert.equal(prepared.runId, configuration.runId)
    assert.equal(prepared.runAttempt, configuration.runAttempt)
    assert.equal(prepared.taskId, knowledge.taskId)
    assert.equal(prepared.taskLimitMs, knowledge.taskLimitMs)
    assert.equal(prepared.mode, mode); assert.equal(prepared.wave, ref)
    assert.ok(typeof prepared.revision === "string")
    assert.equal(prepared.revision, process.env.GITHUB_SHA)
    assert.equal(prepared.declarationSha256, declarationSha256)
    assert.equal(prepared.native.manifestId, verified.manifestId)
    assert.equal(prepared.native.manifestId, native.ready.manifestId)
    assert.equal(prepared.seededProjectionDigest, corpus.projectionDigest)
    const knowledgePreparation: KnowledgePreparation = {
      schemaVersion: 1, kind: "KNOWLEDGE_NATIVE_PREPARATION", revision: prepared.revision,
      declarationSha256: prepared.declarationSha256, manifestId: prepared.native.manifestId,
      projectionDigest: prepared.seededProjectionDigest,
      bindingSha256: createHash("sha256").update(bindingBytes).digest("hex"), nativeVerifiedBeforeReady: true,
    }
    if (mode === "preflight") {
      stage = "corpus-ui-preflight"
      await test.step("Qualify both native records, references, current sources and return before admission", () =>
        corpusUiPreflight({ browser: browser!, native: native!.ready, verified, configuration, testInfo, log }), { timeout: 240_000 })
    } else {
      stage = "live-bridge"
      await runUsabilityBridge({ configuration, browser, native: native.ready, testInfo, log, knowledge, knowledgePreparation,
        hardDeadline: nativeStarted + 1_500_000 - 45_000 })
    }
  } catch (error) {
    primary = { stage, error }
    log({ kind: "session-primary-error", at: new Date().toISOString(), stage, error: usabilityError(error) })
  } finally {
    // Restore only declared source bytes before the native tracked-diff guard;
    // restore the seeded store only after the native process has closed.
    const cleanup: { stage: string; run: () => unknown }[] = [
      { stage: "browser-close", run: () => browser?.close() },
      { stage: "corpus-sources-restore", run: () => corpus?.restoreSources() },
      { stage: "native-close", run: () => native?.close() },
      { stage: "corpus-store-close", run: () => corpus?.close() },
    ]
    for (const operation of cleanup) {
      try { await operation.run() }
      catch (error) {
        cleanupFailures.push({ stage: operation.stage, error })
        log({ kind: "session-cleanup-error", at: new Date().toISOString(), stage: operation.stage, error: usabilityError(error) })
      }
    }
    try {
      if (corpus) writeFileSync(testInfo.outputPath("atlas-knowledge-corpus-final.json"), JSON.stringify(corpus.receipt, null, 2) + "\n")
      writeFileSync(testInfo.outputPath("atlas-knowledge-lifecycle.json"), JSON.stringify({ schemaVersion: 1, revision: process.env.GITHUB_SHA,
        primary: primary ? { stage: primary.stage, error: usabilityError(primary.error) } : null,
        cleanupFailures: cleanupFailures.map((failure) => ({ stage: failure.stage, error: usabilityError(failure.error) })),
        eventLogFailures: eventLogFailures.map(usabilityError) }, null, 2) + "\n")
    } catch (error) { cleanupFailures.push({ stage: "lifecycle-receipt", error }) }
  }
  if (primary) throw primary.error
  if (cleanupFailures.length || eventLogFailures.length)
    throw new AggregateError([...cleanupFailures.map((failure) => failure.error), ...eventLogFailures], "Knowledge session cleanup or evidence recording failed")
})
