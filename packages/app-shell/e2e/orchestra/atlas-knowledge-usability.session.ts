import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { appendFileSync, lstatSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs"
import { freemem, totalmem } from "node:os"
import { sep } from "node:path"
import { chromium, expect, test, type Browser, type TestInfo } from "@playwright/test"
import { Schema } from "effect"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import type { AtlasNativeReady } from "../performance/atlas/atlas-native.runtime"
import type { AtlasNativeTechnicalObservation } from "../performance/atlas/atlas-native.fixture"
import { captureBridgeConfiguration, createUsabilityContext, runUsabilityBridge, transportAbortSignal, usabilityError, type KnowledgePreparation, type KnowledgeTask } from "./atlas-agent-usability.bridge"

type Corpus = Awaited<ReturnType<typeof import("./atlas-knowledge-corpus.fixture").prepareKnowledgeCorpus>>
type VerifiedCorpus = Awaited<ReturnType<Corpus["verifyNative"]>>
const PublicTask = Schema.Struct({
  studyId: Schema.Literal("atlas-knowledge-20261205-r1"), taskId: Schema.Literal("K1"), taskLimitMs: Schema.Literal(480000),
  participantPrompt: Schema.Struct({ br: Schema.String, en: Schema.String }),
})

const diagnosticStages = ["session", "trace-configuration", "browser-preflight", "browser-preflight-close", "browser-ui-launch",
  "declared-evaluation-corpus", "native-runtime", "native-progress",
  "native-corpus-verification", "binding", "corpus-ui-preflight", "ui-context", "ui-neutral-map", "ui-collection",
  "ui-record", "ui-identity", "ui-reference", "ui-current", "ui-return", "ui-list-return", "ui-context-close",
  "browser-close", "corpus-sources-restore", "native-close", "corpus-store-close", "lifecycle-receipt"] as const
type DiagnosticStage = typeof diagnosticStages[number]
type DiagnosticState = "started" | "completed" | "failed"
type Checkpoint = (stage: DiagnosticStage, state: DiagnosticState, recordOrdinal?: number,
  nativeObservations?: readonly AtlasNativeTechnicalObservation[]) => Promise<boolean>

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
  checkpoint: Checkpoint
  requiredCheckpoint: Checkpoint
}) {
  const { browser, native, verified, configuration, testInfo, log } = input
  const checkpoint = input.requiredCheckpoint
  const copy = configuration.locale === "br"
    ? { close: "Fechar", read: "Ler arquivo atual", current: "Arquivo atual do projeto", authority: "Sugestão · T2",
      authoring: "Afirmação descritiva", freshness: "Em dia", proof: "Sem prova registrada", unverified: "Fonte não verificada",
      currentNote: "O conteúdo atual não comprova a revisão registrada. A referência completa está nos detalhes abaixo." }
    : { close: "Close", read: "Read current file", current: "Current project file", authority: "Suggestion · T2",
      authoring: "Descriptive statement", freshness: "Up to date", proof: "No proof recorded", unverified: "Source not verified",
      currentNote: "Current contents do not attest the recorded revision. The full reference is in the details below." }
  await checkpoint("ui-context", "started")
  const owned = await createUsabilityContext({ browser,
    options: { viewport: configuration.viewport, locale: configuration.locale === "br" ? "pt-BR" : "en-US", colorScheme: configuration.scheme },
    tracePath: testInfo.outputPath("atlas-knowledge-ui-preflight.zip"), log })
  const frames: { file: string; sha256: string; bytes: number; capturedAt: string; url: string; factKey: string | null; state: string }[] = []
  const pageErrors: string[] = []
  const outcomes: { key: string; hash: string; manifestId: string; currentSha256: string; returnedToSameFact: true }[] = []
  let primaryFailed = false
  try {
    await checkpoint("ui-context", "completed")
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
    await checkpoint("ui-neutral-map", "started")
    await page.goto(new URL(atlasHref("explore", "", { experience: "2", scope: ".", target: ".", surface: "map" }), native.origin).href,
      { waitUntil: "domcontentloaded" })
    // The model publishes only after the native snapshot/review pair completes.
    // This bounds cold preparation; it is outside the participant's task clock.
    await expect(page.locator('.atw-workspace[data-atlas-experience="2"]')).toHaveAttribute("data-manifest-id", verified.manifestId, { timeout: 120_000 })
    await expect(page.locator('[data-atlas-v2="explorer"]').getByRole("searchbox")).toBeEnabled()
    await expect(page.locator("aside.atw-inspector")).toHaveCount(0)
    await capture("neutral-map")
    await checkpoint("ui-neutral-map", "completed")
    await checkpoint("ui-collection", "started")
    await page.locator('[data-atlas-v2="navigation"] a[data-atlas-destination="facts"]').click()
    const library = page.locator('[data-atlas-v2="knowledge-library"]')
    await expect(library.getByRole("searchbox")).toHaveValue("")
    await expect(library.locator("[data-fact-key]")).toHaveCount(verified.facts.length)
    const libraryUrl = page.url()
    await capture("collection")
    await checkpoint("ui-collection", "completed")
    for (const [index, fact] of verified.facts.entries()) {
      const ordinal = index + 1
      await checkpoint("ui-record", "started", ordinal)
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
      await checkpoint("ui-record", "completed", ordinal)
      await checkpoint("ui-identity", "started", ordinal)
      const identity = detail.locator("details[data-fact-identity]")
      await identity.locator("summary").click()
      await expect(identity).toHaveAttribute("open", "")
      await expect(identity.locator("code")).toContainText([fact.key, fact.hash, fact.derivedAt, verified.manifestId, fact.tier, fact.authoring, fact.storedFreshness])
      await capture("fact-identity", fact.key)
      await checkpoint("ui-identity", "completed", ordinal)
      await checkpoint("ui-reference", "started", ordinal)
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
      await checkpoint("ui-reference", "completed", ordinal)
      await checkpoint("ui-current", "started", ordinal)
      await reader.getByRole("button", { name: copy.read, exact: true }).click()
      await expect(reader.getByRole("heading", { level: 3, name: copy.current, exact: true })).toBeFocused()
      await expect(reader.locator("[data-current-file-note]")).toHaveText(copy.currentNote)
      await expect(reader.locator("pre.atw-code")).toHaveText(fact.currentText)
      assert.equal(createHash("sha256").update((await reader.locator("pre.atw-code").textContent())!).digest("hex"), fact.currentSha256)
      await capture("current-file", fact.key)
      await checkpoint("ui-current", "completed", ordinal)
      await checkpoint("ui-return", "started", ordinal)
      await page.locator("aside.atw-inspector").getByRole("button", { name: copy.close, exact: true }).click()
      await expect(page).toHaveURL(factUrl)
      await expect(reader).toHaveCount(0)
      await expect(detail.getByRole("heading", { level: 2 })).toHaveText(fact.claim)
      await capture("returned-fact", fact.key)
      outcomes.push({ key: fact.key, hash: fact.hash, manifestId: verified.manifestId, currentSha256: fact.currentSha256, returnedToSameFact: true })
      await checkpoint("ui-return", "completed", ordinal)
      await checkpoint("ui-list-return", "started", ordinal)
      await page.locator("aside.atw-inspector").getByRole("button", { name: copy.close, exact: true }).click()
      await expect(page).toHaveURL(libraryUrl)
      await expect(page.locator("aside.atw-inspector")).toHaveCount(0)
      await expect(library.locator("[data-fact-key]")).toHaveCount(verified.facts.length)
      await checkpoint("ui-list-return", "completed", ordinal)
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
    // Diagnostic failure must never prevent the owned context's cleanup.
    await input.checkpoint("ui-context-close", "started")
    try { await owned.close(); await input.checkpoint("ui-context-close", "completed") }
    catch (cleanup) {
      await input.checkpoint("ui-context-close", "failed")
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
  assert.match(process.env.GITHUB_SHA ?? "", /^[a-f0-9]{40}$/)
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
  let stage: DiagnosticStage | "live-bridge" = "trace-configuration"
  let primary: { stage: string; error: unknown } | undefined
  const cleanupFailures: { stage: string; error: unknown }[] = []
  const eventLogFailures: unknown[] = []
  const diagnosticFailures: unknown[] = []
  const log = (value: unknown) => {
    try { appendFileSync(testInfo.outputPath("atlas-knowledge-events.ndjson"), JSON.stringify(value) + "\n") }
    catch (error) { if (eventLogFailures.length === 0) eventLogFailures.push(error) }
  }
  const diagnosticStarted = performance.now()
  const checkpoints: { sequence: number; stage: DiagnosticStage; state: DiagnosticState; recordOrdinal?: number; at: string; elapsedMs: number;
    nativeObservations?: readonly AtlasNativeTechnicalObservation[] }[] = []
  let diagnosticSha: string | undefined
  let diagnosticPublication = Promise.resolve()
  const checkpoint: Checkpoint = async (phase, state, recordOrdinal, nativeObservations) => {
    // Preflight coordination only. Never publish UI, corpus values, errors or environment variables.
    if (mode !== "preflight") return true
    assert.equal(configuration.runAttempt, "1")
    assert.ok(diagnosticStages.includes(phase))
    assert.ok(["started", "completed", "failed"].includes(state))
    assert.ok(recordOrdinal === undefined || recordOrdinal === 1 || recordOrdinal === 2)
    const entry = { sequence: checkpoints.length + 1, stage: phase, state, recordOrdinal, nativeObservations,
      at: new Date().toISOString(), elapsedMs: performance.now() - diagnosticStarted }
    checkpoints.push(entry)
    const value = { schemaVersion: 1, kind: "KNOWLEDGE_PREFLIGHT_DIAGNOSTIC", studyId: configuration.studyId,
      runId: configuration.runId, runAttempt: configuration.runAttempt, participantId: configuration.participantId,
      revision: process.env.GITHUB_SHA, mode: "preflight", tasksStarted: 0, qualification: "TECHNICAL_PROGRESS_ONLY",
      ...entry, resources: { coordinatorRssBytes: process.memoryUsage().rss, systemFreeBytes: freemem(), systemTotalBytes: totalmem() }, checkpoints: [...checkpoints] }
    try {
      appendFileSync(testInfo.outputPath("atlas-knowledge-checkpoints.ndjson"), JSON.stringify(value) + "\n")
      process.stdout.write("ATLAS_KNOWLEDGE_CHECKPOINT " + JSON.stringify(value) + "\n")
    } catch (error) { diagnosticFailures.push(error) }
    const deadline = performance.now() + 8_000
    const publish = async () => {
      const branch = "atlas-knowledge-diagnostics"
      const path = `diagnostics/${configuration.runId}-${configuration.participantId}.json`
      const url = `https://api.github.com/repos/gustavomhss/hugr-orchestra/contents/${path}`
      const request = (method: "GET" | "PUT", body?: string) => {
        const remaining = deadline - performance.now()
        assert.ok(remaining > 0, "Technical checkpoint publication exceeded its eight-second budget")
        return fetch(method === "GET" ? `${url}?ref=${branch}` : url, { method, body, redirect: "error",
          signal: transportAbortSignal(remaining), headers: { Accept: "application/vnd.github+json",
            Authorization: `Bearer ${configuration.token}`, "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" } })
      }
      try {
        if (!diagnosticSha) {
          const existing = await request("GET")
          if (existing.ok) diagnosticSha = (await existing.json() as { sha: string }).sha
          else assert.equal(existing.status, 404, `Technical checkpoint lookup HTTP ${existing.status}`)
        }
        const content = Buffer.from(JSON.stringify(value) + "\n")
        const expectedSha = diagnosticSha
        const put = async () => {
          const response = await request("PUT", JSON.stringify({ branch, sha: expectedSha,
            message: "test(atlas): record preflight checkpoint", content: content.toString("base64") }))
          assert.ok(response.ok, `Technical checkpoint write HTTP ${response.status}`)
          const result = await response.json() as { content: { sha: string } }
          assert.match(result.content.sha, /^[a-f0-9]{40}$/)
          diagnosticSha = result.content.sha
        }
        try { await put(); return true }
        catch (original) {
          // A transport error does not say whether GitHub committed the PUT.
          // Reconcile exact bytes before at most one leased retry, within the same deadline.
          if (!(original instanceof TypeError && original.message === "fetch failed")) throw original
          log({ kind: "preflight-checkpoint-transport-interruption", stage: phase, state, sequence: entry.sequence,
            error: usabilityError(original), recoveryBudgetMs: Math.max(0, deadline - performance.now()) })
          const reconcile = async () => {
            const response = await request("GET")
            assert.ok(response.ok, `Technical checkpoint reconciliation HTTP ${response.status}`)
            const file = await response.json() as { sha: string; size: number; encoding: string; content: string }
            assert.match(file.sha, /^[a-f0-9]{40}$/)
            assert.ok(Number.isInteger(file.size) && file.size >= 0 && file.size <= 1_000_000 && file.encoding === "base64")
            const recorded = Buffer.from(file.content, "base64")
            assert.equal(recorded.length, file.size)
            if (recorded.equals(content)) {
              diagnosticSha = file.sha
              log({ kind: "preflight-checkpoint-transport-reconciled", stage: phase, state, sequence: entry.sequence,
                result: "EXACT_BYTES_ALREADY_COMMITTED", sha: file.sha })
              return true
            }
            assert.equal(file.sha, expectedSha, "Refusing to overwrite independently changed checkpoint bytes")
            return false
          }
          if (await reconcile()) return true
          try {
            await put()
            log({ kind: "preflight-checkpoint-transport-reconciled", stage: phase, state, sequence: entry.sequence,
              result: "UNCHANGED_LEASE_RETRIED_ONCE", sha: diagnosticSha })
            return true
          } catch (retry) {
            log({ kind: "preflight-checkpoint-retry-error", stage: phase, state, sequence: entry.sequence, error: usabilityError(retry) })
            if (await reconcile()) return true
            throw new AggregateError([original, retry], "Technical checkpoint transport could not be reconciled")
          }
        }
      } catch (error) {
        diagnosticFailures.push(error)
        log({ kind: "preflight-checkpoint-publication-error", stage: phase, state, error: usabilityError(error) })
        return false
      }
    }
    // A step timeout can overlap its inner finally with the outer cleanup.
    // Serialize output commits; transport reconciliation never repeats a UI action.
    const published = diagnosticPublication.then(publish)
    diagnosticPublication = published.then(() => undefined)
    return published
  }
  const requiredCheckpoint: Checkpoint = async (...args) => {
    await drainNative()
    assert.ok(await checkpoint(...args), "Required preflight checkpoint was not published")
    assert.equal(diagnosticFailures.length, 0, "Earlier preflight diagnostic recording failed")
    return true
  }
  const pendingNative: AtlasNativeTechnicalObservation[] = []
  let nativePublication: Promise<void> | undefined
  let lastResourceSample = -Infinity
  let includeResourceSample = false
  const observeNative = (observation: AtlasNativeTechnicalObservation) => {
    // This synchronous callback only queues a strict projection. Native work never awaits GitHub.
    if (mode !== "preflight") return
    if (observation.kind === "resource") {
      if (observation.phase === "diagnostic-index-host") {
        includeResourceSample = performance.now() - lastResourceSample >= 30_000 || observation.point === "complete"
        if (includeResourceSample) lastResourceSample = performance.now()
      }
      if (!includeResourceSample) return
    }
    if (pendingNative.length >= 256) {
      diagnosticFailures.push(new Error("Native technical observation queue exceeded its fixed bound"))
      return
    }
    pendingNative.push(observation)
    if (nativePublication) return
    nativePublication = Promise.resolve().then(async () => {
      while (pendingNative.length) {
        // Coalesce a stdout burst, then start the existing bounded publication after the preceding write.
        await diagnosticPublication
        const batch = pendingNative.splice(0)
        await checkpoint("native-progress", "completed", undefined, batch)
      }
    }).catch((error) => { diagnosticFailures.push(error) }).finally(() => { nativePublication = undefined })
  }
  const drainNative = async () => {
    while (nativePublication) await nativePublication
    await diagnosticPublication
  }
  try {
    assert.ok(await requiredCheckpoint("session", "started"), "External preflight diagnostics must be available before native preparation")
    assert.equal(testInfo.project.use.trace, "off", "Automatic tracing must be off; the harness owns context traces")
    const env = Object.fromEntries(Object.entries(process.env).filter(([key, value]) => value !== undefined &&
      !["ATLAS_USAGE_TOKEN", "GITHUB_TOKEN", "GH_TOKEN", "ATLAS_RATIFY_TOKEN", "ATLAS_KNOWLEDGE_CORPUS_PATH", "ATLAS_KNOWLEDGE_CORPUS_SHA256"].includes(key))) as Record<string, string>
    stage = "browser-preflight"
    await requiredCheckpoint(stage, "started")
    browser = await chromium.launch({ headless: true, env, timeout: 30_000 })
    await test.step("Validate transport timeout and manual tracing before native preparation", () => browserPreflight(browser!, testInfo, log), { timeout: 60_000 })
    await requiredCheckpoint(stage, "completed")
    const browserVersion = browser.version()
    stage = "browser-preflight-close"
    await requiredCheckpoint(stage, "started")
    await browser.close()
    browser = undefined
    await requiredCheckpoint(stage, "completed")
    stage = "declared-evaluation-corpus"
    await requiredCheckpoint(stage, "started")
    corpus = await prepareKnowledgeCorpus(process.env.GITHUB_WORKSPACE!, external)
    assert.equal(corpus.receipt.declarationSha256, declarationSha256)
    await requiredCheckpoint(stage, "completed")
    stage = "native-runtime"
    await requiredCheckpoint(stage, "started")
    const nativeStarted = performance.now()
    native = await startAtlasNative(testInfo, mode === "preflight" ? {
      diagnostics: true, onTechnicalObservation: observeNative,
    } : {})
    await drainNative()
    await requiredCheckpoint(stage, "completed")
    stage = "native-corpus-verification"
    await requiredCheckpoint(stage, "started")
    const verified = await corpus.verifyNative(native, testInfo)
    await requiredCheckpoint(stage, "completed")
    stage = "browser-ui-launch"
    await requiredCheckpoint(stage, "started")
    browser = await chromium.launch({ headless: true, env, timeout: 30_000 })
    assert.equal(browser.version(), browserVersion, "UI browser must match the validated preflight version")
    assert.equal(browser.contexts().length, 0)
    await requiredCheckpoint(stage, "completed")
    stage = "binding"
    await requiredCheckpoint(stage, "started")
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
    await requiredCheckpoint(stage, "completed")
    if (mode === "preflight") {
      stage = "corpus-ui-preflight"
      await requiredCheckpoint(stage, "started")
      await test.step("Qualify both native records, references, current sources and return before admission", () =>
        corpusUiPreflight({ browser: browser!, native: native!.ready, verified, configuration, testInfo, log, checkpoint, requiredCheckpoint }), { timeout: 240_000 })
      await requiredCheckpoint(stage, "completed")
    } else {
      stage = "live-bridge"
      await runUsabilityBridge({ configuration, browser, native: native.ready, testInfo, log, knowledge, knowledgePreparation,
        hardDeadline: nativeStarted + 1_500_000 - 45_000 })
    }
  } catch (error) {
    primary = { stage, error }
    log({ kind: "session-primary-error", at: new Date().toISOString(), stage, error: usabilityError(error) })
    if (stage !== "live-bridge") await checkpoint(stage, "failed")
  } finally {
    // Restore only declared source bytes before the native tracked-diff guard;
    // restore the seeded store only after the native process has closed.
    const cleanup: { stage: DiagnosticStage; run: () => unknown }[] = [
      { stage: "browser-close", run: () => browser?.close() },
      { stage: "corpus-sources-restore", run: () => corpus?.restoreSources() },
      { stage: "native-close", run: () => native?.close() },
      { stage: "corpus-store-close", run: () => corpus?.close() },
    ]
    for (const operation of cleanup) {
      await checkpoint(operation.stage, "started")
      try { await operation.run(); await checkpoint(operation.stage, "completed") }
      catch (error) {
        cleanupFailures.push({ stage: operation.stage, error })
        log({ kind: "session-cleanup-error", at: new Date().toISOString(), stage: operation.stage, error: usabilityError(error) })
        await checkpoint(operation.stage, "failed")
      }
    }
    await drainNative()
    await checkpoint("lifecycle-receipt", "started")
    try {
      if (corpus) writeFileSync(testInfo.outputPath("atlas-knowledge-corpus-final.json"), JSON.stringify(corpus.receipt, null, 2) + "\n")
      writeFileSync(testInfo.outputPath("atlas-knowledge-lifecycle.json"), JSON.stringify({ schemaVersion: 1, revision: process.env.GITHUB_SHA,
        primary: primary ? { stage: primary.stage, error: usabilityError(primary.error) } : null,
        cleanupFailures: cleanupFailures.map((failure) => ({ stage: failure.stage, error: usabilityError(failure.error) })),
        eventLogFailures: eventLogFailures.map(usabilityError),
        ...(mode === "preflight" ? { diagnosticFailures: diagnosticFailures.map(usabilityError) } : {}) }, null, 2) + "\n")
      await checkpoint("lifecycle-receipt", "completed")
    } catch (error) {
      cleanupFailures.push({ stage: "lifecycle-receipt", error })
      await checkpoint("lifecycle-receipt", "failed")
    }
    await checkpoint("session", primary || cleanupFailures.length || eventLogFailures.length || diagnosticFailures.length ? "failed" : "completed")
  }
  if (primary) throw primary.error
  if (cleanupFailures.length || eventLogFailures.length || diagnosticFailures.length)
    throw new AggregateError([...cleanupFailures.map((failure) => failure.error), ...eventLogFailures, ...diagnosticFailures], "Knowledge session cleanup or evidence recording failed")
})
