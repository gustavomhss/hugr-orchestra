import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { writeFileSync } from "node:fs"
import { setTimeout } from "node:timers/promises"
import { expect, type Browser, type Locator, type Page, type TestInfo } from "@playwright/test"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import type { AtlasNativeReady } from "../performance/atlas/atlas-native.runtime"

type TaskId = "T1" | "T2" | "K1"
export type KnowledgeTask = {
  studyId: "atlas-knowledge-20261205-r1"
  taskId: "K1"
  taskLimitMs: 480_000
  prompt: { br: string; en: string }
}
export type KnowledgePreparation = Readonly<{
  schemaVersion: 1
  kind: "KNOWLEDGE_NATIVE_PREPARATION"
  revision: string
  declarationSha256: string
  manifestId: string
  projectionDigest: string
  bindingSha256: string
  nativeVerifiedBeforeReady: true
}>
type Target = {
  by: "role" | "label" | "text"
  role?: Parameters<Page["getByRole"]>[0]
  name: string
  exact?: boolean
  nth?: number
  within?: Target
}
type Action = "ready" | "snapshot" | "screenshot" | "start" | "click" | "drag" | "fill" | "press" | "back" | "scroll" | "finish" | "stop"
type Command = {
  schemaVersion: 1
  studyId: string
  participantId: string
  runId: string
  runAttempt: string
  commandId: number
  taskId: TaskId | null
  action: Action
  target?: Target
  value?: string
  answer?: string
  deltaX?: number
  deltaY?: number
  point?: { x: number; y: number }
  toPoint?: { x: number; y: number }
  screenshotCommandId?: number
  coordinator?: true
  reason?: string
}
type Configuration = {
  profile: "original" | "knowledge"
  studyId: string
  participantId: string
  runId: string
  runAttempt: string
  repository: string
  branch: string
  token: string
  viewport: { width: number; height: number }
  locale: "br" | "en"
  scheme: "light" | "dark"
}
type Attempt = {
  taskId: TaskId
  status: "pending" | "active" | "submitted" | "timeout" | "interrupted"
  startedAt?: string
  startedMono?: number
  deadlineAt?: string
  endedAt?: string
  timeoutObservedAt?: string
  elapsedMs?: number
  answer?: string
  answerReceivedAt?: string
  lateAnswer?: { answer: string; receivedAt: string; elapsedMs: number }
}

const TASK_MS = 240_000
const COMMAND_PATH = "usage/command.json"
const OBSERVATION_PATH = "usage/observation.json"
const SCREENSHOT_PATH = "usage/screenshot.json"
const SESSION_PATH = "usage/session.json"
const STIMULUS_PATH = "usage/stimulus.json"
const actions = new Set<Action>(["ready", "snapshot", "screenshot", "start", "click", "drag", "fill", "press", "back", "scroll", "finish", "stop"])
const allowedCommandKeys = new Set(["schemaVersion", "studyId", "participantId", "runId", "runAttempt", "commandId", "taskId", "action", "target", "value", "answer", "deltaX", "deltaY", "point", "toPoint", "screenshotCommandId", "coordinator", "reason"])

/** Capture only for the control plane, then remove before native/browser imports and spawns. */
export function captureBridgeConfiguration(profile: "original" | "knowledge" = "original"): Configuration {
  const token = process.env.ATLAS_USAGE_TOKEN ?? process.env.GITHUB_TOKEN
  delete process.env.ATLAS_USAGE_TOKEN
  delete process.env.GITHUB_TOKEN
  assert.ok(token, "The private bridge token is required")
  const participantId = process.env.ATLAS_USAGE_PARTICIPANT ?? ""
  assert.match(participantId, /^P0[1-5]$/)
  const branch = process.env.ATLAS_USAGE_BRANCH ?? ""
  assert.equal(branch, `${profile === "knowledge" ? "atlas-knowledge" : "atlas-usage"}-${participantId.toLowerCase()}`)
  const repository = process.env.GITHUB_REPOSITORY ?? ""
  assert.equal(repository, "gustavomhss/hugr-orchestra")
  const studyId = process.env.ATLAS_USAGE_ID ?? ""
  assert.match(studyId, /^[a-zA-Z0-9._-]{1,100}$/)
  if (profile === "knowledge") assert.equal(studyId, "atlas-knowledge-20261205-r1")
  const runId = process.env.GITHUB_RUN_ID ?? ""
  const runAttempt = process.env.GITHUB_RUN_ATTEMPT ?? ""
  assert.match(runId, /^\d+$/)
  assert.match(runAttempt, /^\d+$/)
  const width = Number(process.env.ATLAS_USAGE_WIDTH ?? 1440)
  const height = Number(process.env.ATLAS_USAGE_HEIGHT ?? 900)
  assert.ok(Number.isInteger(width) && width >= 320 && width <= 2560)
  assert.ok(Number.isInteger(height) && height >= 480 && height <= 1600)
  const locale = process.env.ATLAS_USAGE_LOCALE ?? (participantId === "P05" ? "en" : "br")
  assert.ok(locale === "br" || locale === "en")
  const scheme = process.env.ATLAS_USAGE_SCHEME ?? "light"
  assert.ok(scheme === "light" || scheme === "dark")
  return { profile, studyId, participantId, runId, runAttempt, repository, branch, token, viewport: { width, height }, locale, scheme }
}

/** The monotonic remaining time can be fractional; Node requires integer milliseconds. */
export function transportAbortSignal(timeout: number): AbortSignal {
  return AbortSignal.timeout(Math.max(1, Math.floor(Math.min(8_000, timeout))))
}

class Mailbox {
  #token: string
  #base: string
  #branch: string
  #sha = new Map<string, string>()
  #etag: string | undefined
  constructor(configuration: Configuration) {
    this.#token = configuration.token
    this.#base = `https://api.github.com/repos/${configuration.repository}/contents/`
    this.#branch = configuration.branch
  }
  async #request(path: string, init: RequestInit, timeout = 8_000) {
    assert.ok([COMMAND_PATH, OBSERVATION_PATH, SCREENSHOT_PATH, SESSION_PATH, STIMULUS_PATH].includes(path))
    const url = `${this.#base}${path}${init.method === "PUT" ? "" : `?ref=${encodeURIComponent(this.#branch)}`}`
    return fetch(url, {
      ...init,
      redirect: "error",
      signal: transportAbortSignal(timeout),
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${this.#token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        ...init.headers,
      },
    })
  }
  async read(timeout: number): Promise<unknown | undefined> {
    const response = await this.#request(COMMAND_PATH, {
      method: "GET", headers: this.#etag ? { "If-None-Match": this.#etag } : {},
    }, timeout)
    if (response.status === 304 || response.status === 404) return undefined
    if (!response.ok) throw new Error(`Control read HTTP ${response.status}`)
    this.#etag = response.headers.get("etag") ?? undefined
    const file = await response.json() as { size: number; content: string; encoding: string }
    assert.ok(file.size <= 64_000 && file.encoding === "base64", "Invalid command envelope")
    return JSON.parse(Buffer.from(file.content, "base64").toString("utf8"))
  }
  async write(path: string, value: unknown) {
    if (!this.#sha.has(path)) {
      const existing = await this.#request(path, { method: "GET" })
      if (existing.ok) this.#sha.set(path, (await existing.json() as { sha: string }).sha)
      else assert.equal(existing.status, 404, `Control output read HTTP ${existing.status}`)
    }
    const content = Buffer.from(JSON.stringify(value) + "\n").toString("base64")
    const response = await this.#request(path, {
      method: "PUT",
      body: JSON.stringify({ message: "test(atlas): record agent UI observation", content, branch: this.#branch, sha: this.#sha.get(path) }),
    })
    if (!response.ok) throw new Error(`Control output write HTTP ${response.status}`)
    this.#sha.set(path, (await response.json() as { content: { sha: string } }).content.sha)
  }
}

function validateTarget(value: unknown, depth = 0): asserts value is Target {
  assert.ok(typeof value === "object" && value !== null && !Array.isArray(value) && depth < 3, "Invalid UI target")
  const target = value as Target
  assert.ok(Object.keys(target).every((key) => ["by", "role", "name", "exact", "nth", "within"].includes(key)))
  assert.ok(["role", "label", "text"].includes(target.by))
  assert.ok(typeof target.name === "string" && target.name.length > 0 && target.name.length <= 2000)
  if (target.by === "role") assert.ok(typeof target.role === "string" && /^[a-z]+$/.test(target.role))
  if (target.exact !== undefined) assert.equal(typeof target.exact, "boolean")
  if (target.nth !== undefined) assert.ok(Number.isInteger(target.nth) && target.nth >= 0 && target.nth < 100)
  if (target.within !== undefined) validateTarget(target.within, depth + 1)
}

function validateCommand(value: unknown, taskIds: readonly TaskId[]): asserts value is Command {
  assert.ok(typeof value === "object" && value !== null && !Array.isArray(value), "Invalid command")
  const command = value as Command
  assert.ok(Object.keys(command).every((key) => allowedCommandKeys.has(key)), "Unknown command field")
  assert.equal(command.schemaVersion, 1)
  assert.ok(Number.isSafeInteger(command.commandId) && command.commandId > 0)
  assert.ok(command.taskId === null || taskIds.includes(command.taskId))
  assert.ok(actions.has(command.action), "Action is not permitted")
  if (command.target !== undefined) validateTarget(command.target)
  if (command.value !== undefined) assert.ok(typeof command.value === "string" && command.value.length <= 8000)
  if (command.answer !== undefined) assert.ok(typeof command.answer === "string" && command.answer.length <= 20000)
  for (const point of [command.point, command.toPoint]) if (point !== undefined) {
    assert.deepEqual(Object.keys(point).sort(), ["x", "y"])
    assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y))
  }
  if (command.action === "stop") assert.ok(command.coordinator === true && typeof command.reason === "string" && command.reason.length > 0 && command.reason.length <= 2000)
  else assert.ok(command.coordinator === undefined && command.reason === undefined)
}

function targetLocator(page: Page, target: Target): Locator {
  const scope = target.within ? targetLocator(page, target.within) : page
  const exact = target.exact ?? true
  const result = target.by === "role" ? scope.getByRole(target.role!, { name: target.name, exact })
    : target.by === "label" ? scope.getByLabel(target.name, { exact })
      : scope.getByText(target.name, { exact })
  // The participant may explicitly identify one occurrence; strictness is otherwise preserved.
  return target.nth === undefined ? result : result.nth(target.nth)
}

function taskPrompt(task: "T1" | "T2", locale: "br" | "en") {
  if (locale === "en") return task === "T1"
    ? "Find the part that handles Atlas calls in the current project. Show which implementation you found and the evidence supporting your choice."
    : "This is the Atlas responsibilities screen. Starting from it, find the implementation that assembles this document and show the evidence connecting the screen to the code."
  return task === "T1"
    ? "Encontre a parte que atende às chamadas do Atlas no projeto em uso. Mostre qual implementação você encontrou e a evidência que sustenta sua escolha."
    : "Esta é a tela de responsabilidades do Atlas. Partindo dela, encontre a implementação que monta esse documento e mostre a evidência que liga a tela ao código."
}

export function usabilityError(error: unknown) {
  return error instanceof Error
    ? { name: error.name, message: error.message, stack: error.stack }
    : { name: "NonErrorThrown", message: String(error) }
}

/** Used by the preflight and live contexts; only this helper owns their tracing. */
export async function createUsabilityContext(input: {
  browser: Browser
  options: Parameters<Browser["newContext"]>[0]
  tracePath: string
  log: (value: unknown) => void
}) {
  const context = await input.browser.newContext(input.options)
  let traceStarted = false
  let closed = false
  const close = async () => {
    if (closed) return
    // Consume the lifecycle before attempting cleanup. Never stop/close twice.
    closed = true
    const failures: unknown[] = []
    if (traceStarted) {
      traceStarted = false
      try { await context.tracing.stop({ path: input.tracePath }) }
      catch (error) {
        failures.push(error)
        input.log({ kind: "context-cleanup-error", stage: "trace-stop", tracePath: input.tracePath, error: usabilityError(error) })
      }
    }
    try { await context.close() }
    catch (error) {
      failures.push(error)
      input.log({ kind: "context-cleanup-error", stage: "context-close", tracePath: input.tracePath, error: usabilityError(error) })
    }
    if (failures.length === 1) throw failures[0]
    if (failures.length > 1) throw new AggregateError(failures, "Manual context cleanup failed")
  }
  try {
    await context.tracing.start({ screenshots: true, snapshots: true, sources: false })
    traceStarted = true
    return { context, close }
  } catch (primary) {
    input.log({ kind: "context-primary-error", stage: "trace-start", tracePath: input.tracePath, error: usabilityError(primary) })
    // A failed start owns no manual trace. Closing may still fail; retain that
    // separately and report the start failure as the original exception.
    try { await close() } catch (cleanup) {
      input.log({ kind: "context-secondary-error", stage: "cleanup-after-start", tracePath: input.tracePath, error: usabilityError(cleanup) })
    }
    throw primary
  }
}

export async function runUsabilityBridge(input: {
  configuration: Configuration
  browser: Browser
  native: AtlasNativeReady
  testInfo: TestInfo
  hardDeadline: number
  knowledge?: KnowledgeTask
  knowledgePreparation?: KnowledgePreparation
  log: (value: unknown) => void
}) {
  const { configuration: config, browser, native, testInfo, hardDeadline, log } = input
  const knowledge = input.knowledge
  const preparation = input.knowledgePreparation ? Object.freeze({ ...input.knowledgePreparation }) : undefined
  assert.equal(config.profile, knowledge ? "knowledge" : "original")
  if (knowledge) {
    assert.equal(knowledge.studyId, config.studyId)
    assert.equal(knowledge.taskId, "K1")
    assert.equal(knowledge.taskLimitMs, 480_000)
    for (const locale of ["br", "en"] as const)
      assert.ok(typeof knowledge.prompt[locale] === "string" && knowledge.prompt[locale].trim().length > 0)
    assert.ok(preparation, "Knowledge readiness requires the verified preparation receipt")
    assert.deepEqual(Object.keys(preparation).sort(), ["schemaVersion", "kind", "revision", "declarationSha256", "manifestId", "projectionDigest", "bindingSha256", "nativeVerifiedBeforeReady"].sort())
    assert.equal(preparation.schemaVersion, 1)
    assert.equal(preparation.kind, "KNOWLEDGE_NATIVE_PREPARATION")
    assert.equal(preparation.nativeVerifiedBeforeReady, true)
    assert.match(preparation.revision, /^[a-f0-9]{40}$/)
    assert.equal(preparation.revision, process.env.GITHUB_SHA)
    assert.equal(preparation.manifestId, native.manifestId)
    for (const digest of [preparation.declarationSha256, preparation.manifestId, preparation.projectionDigest, preparation.bindingSha256])
      assert.match(digest, /^[a-f0-9]{64}$/)
  }
  if (!knowledge) assert.equal(preparation, undefined)
  const taskLimitMs = knowledge?.taskLimitMs ?? TASK_MS
  const prompt = (taskId: TaskId) => taskId === "K1" ? knowledge!.prompt[config.locale] : taskPrompt(taskId, config.locale)
  const mailbox = new Mailbox(config)
  const identity = { schemaVersion: 1, studyId: config.studyId, participantId: config.participantId, runId: config.runId, runAttempt: config.runAttempt }
  const order: TaskId[] = knowledge ? ["K1"] : ["P02", "P04"].includes(config.participantId) ? ["T2", "T1"] : ["T1", "T2"]
  const attempts: Attempt[] = order.map((taskId) => ({ taskId, status: "pending" }))
  let context: Awaited<ReturnType<typeof createUsabilityContext>> | undefined
  // freshPage completes before READY and the command loop; TypeScript does not
  // infer the assignment performed inside that awaited setup closure.
  let page!: Page
  let lastCommandId = 0
  let commandReceivedAt: string | null = null
  let screenshotCommandId: number | null = null
  let pilotTabUsed = false
  let pageErrors: string[] = []
  let stimulus: Record<string, unknown> | undefined
  let contextIndex = 0
  let observationIndex = 0
  let stopReason: string | undefined
  const active = () => attempts.find((attempt) => attempt.status === "active")
  const remaining = () => Math.max(0, Math.min(hardDeadline, active()?.startedMono === undefined ? hardDeadline : active()!.startedMono! + taskLimitMs) - performance.now())
  const timeout = () => Math.max(1, Math.min(10_000, remaining()))
  const receipt = () => ({ ...identity, revision: process.env.GITHUB_SHA, viewport: config.viewport, locale: config.locale, scheme: config.scheme,
    knowledgePreparation: preparation,
    lifetimeRemainingMs: Math.max(0, hardDeadline - performance.now()),
    taskLimitMs: taskLimitMs, timing: "CI monotonic wall time includes control polling, publication and participant reasoning; no transport subtraction",
    taskOrder: order, attempts: attempts.map(({ startedMono, ...rest }) => rest), lastCommandId,
    nextTaskId: attempts.find((attempt) => attempt.status === "pending")?.taskId ?? null,
    status: active() ? "active" : attempts.some((attempt) => attempt.status === "pending") ? "ready" : attempts.some((attempt) => attempt.status === "interrupted") ? "interrupted" : "completed",
    qualification: "RAW_AGENT_ATTEMPTS_NOT_AUTOMATIC_SUCCESS", pageErrorCount: pageErrors.length, stopReason })
  const saveSession = async () => {
    const value = receipt()
    writeFileSync(testInfo.outputPath("atlas-usability-session.json"), JSON.stringify(value, null, 2) + "\n")
    await mailbox.write(SESSION_PATH, value)
  }
  const closeContext = async () => {
    const closing = context
    context = undefined
    await closing?.close()
  }
  const freshPage = async () => {
    await closeContext()
    contextIndex += 1
    context = await createUsabilityContext({
      browser,
      options: { viewport: config.viewport, locale: config.locale === "br" ? "pt-BR" : "en-US", colorScheme: config.scheme },
      tracePath: testInfo.outputPath(`atlas-usability-context-${contextIndex}.zip`),
      log,
    })
    page = await context.context.newPage()
    page.setDefaultTimeout(30_000)
    page.setDefaultNavigationTimeout(30_000)
    page.on("pageerror", (error) => { pageErrors.push(error.message); log({ ...identity, kind: "pageerror", at: new Date().toISOString(), message: error.message }) })
    page.on("dialog", (dialog) => { log({ ...identity, kind: "dismissed-dialog", at: new Date().toISOString(), type: dialog.type(), message: dialog.message() }); void dialog.dismiss() })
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
    }, { directory: native.directory, origin: native.origin, locale: config.locale, scheme: config.scheme })
    await page.goto(new URL(atlasHref("explore", "", { experience: "2", scope: ".", target: ".", surface: "map" }), native.origin).href, { waitUntil: "domcontentloaded" })
    // Generic readiness only: no answer object, search term, route or target is preselected.
    const workspace = page.locator('.atw-workspace[data-atlas-experience="2"]')
    // K1's cold snapshot/review pair must finish before the task clock starts.
    // Keep the original study's default assertion timeout unchanged.
    await expect(workspace).toHaveAttribute("data-manifest-id", native.manifestId, knowledge ? { timeout: 120_000 } : {})
    await expect(page.locator('[data-atlas-v2="explorer"]').getByRole("searchbox")).toBeEnabled()
    screenshotCommandId = null
  }
  const prepareStimulus = async () => {
    const began = performance.now()
    const response = page.waitForResponse((candidate) => {
      const url = new URL(candidate.url())
      // The UI root '.' is sent to controller.own as the empty API scope.
      return url.origin === native.origin && url.pathname === "/api/atlas/own" && (url.searchParams.get("scope") ?? "") === ""
    }, { timeout: 120_000 })
    const [ownHTTP] = await Promise.all([
      response,
      page.goto(new URL(atlasHref("ownership", "", { experience: "2", scope: ".", target: "." }), native.origin).href, { waitUntil: "domcontentloaded" }),
    ])
    assert.equal(ownHTTP.status(), 200)
    assert.equal(ownHTTP.request().method(), "GET")
    assert.equal(new URL(ownHTTP.url()).searchParams.get("location[directory]"), native.directory)
    const ownBytes = await ownHTTP.body()
    const own = JSON.parse(ownBytes.toString("utf8")) as { data: { state: string; scope: string; readRefusal: unknown } }
    assert.equal(own.data.state, "ok")
    assert.equal(own.data.scope, "")
    assert.equal(own.data.readRefusal, null)
    const document = page.locator('[data-atlas-v2="ownership-document"]')
    await expect(document).toHaveAttribute("data-scope-id", ".")
    await expect(document.locator(".atv-document-title h2")).toBeVisible()
    await expect(document.locator(".atv-ownership-status")).toHaveCount(0)
    await expect(page.locator("aside.atw-inspector")).toHaveCount(0)
    const bytes = await page.screenshot({ type: "png", fullPage: false, animations: "disabled" })
    const sha256 = createHash("sha256").update(bytes).digest("hex")
    writeFileSync(testInfo.outputPath("atlas-usability-t2-stimulus.png"), bytes)
    writeFileSync(testInfo.outputPath("atlas-usability-stimulus-own.json"), ownBytes)
    stimulus = { ...identity, taskId: "T2", capturedAt: new Date().toISOString(), mimeType: "image/png", sha256, bytes: bytes.length, base64: bytes.toString("base64"),
      provenance: { revision: process.env.GITHUB_SHA, manifestId: native.manifestId, viewport: config.viewport, locale: config.locale, scheme: config.scheme,
        scope: ".", apiScope: "", nativeOwnState: own.data.state, readRefusal: own.data.readRefusal, ownResponseSha256: createHash("sha256").update(ownBytes).digest("hex"),
        preparationMs: performance.now() - began, sourcePanelOpen: false, capturedBeforeTasks: true,
        limitation: "Native root Ownership read warmed during preparation outside the task clock; not a performance measurement" } }
    log({ ...identity, kind: "stimulus-prepared", sha256, preparationMs: performance.now() - began })
    // Discard all facilitator navigation/history/storage before READY or any task.
    await freshPage()
  }
  const observe = async (commandId: number | null, event: string, includeScreenshot = false, error?: string, target?: Target) => {
    const scope = target ? targetLocator(page, target) : page.locator("body")
    const observedAt = new Date().toISOString()
    let ariaSnapshot = ""
    let visibleText = ""
    let focus: string | null = null
    let observationError: string | undefined
    try {
      ariaSnapshot = await scope.ariaSnapshot({ timeout: timeout() })
      visibleText = await scope.innerText({ timeout: timeout() })
      const focused = page.locator(":focus:not(body):not(html)")
      if (await focused.count() === 1) focus = await focused.ariaSnapshot({ timeout: timeout() })
      if (focus && Buffer.byteLength(focus) > 4000) focus = "Focused UI region is large; request a screenshot to inspect its visible focus indicator."
    } catch (cause) { observationError = (cause instanceof Error ? cause.message : String(cause)).split("\n")[0] }
    const full = { ariaSnapshot, visibleText }
    if (Buffer.byteLength(JSON.stringify(full)) > 190_000) {
      const file = `atlas-usability-observation-${commandId ?? "ready"}-full.json`
      writeFileSync(testInfo.outputPath(file), JSON.stringify(full) + "\n")
      // Never silently trim source text. The participant can request a scoped UI
      // snapshot or screenshot; the complete observation remains facilitator evidence.
      observationError = "UI observation exceeds 190 KB; request snapshot with a visible target or screenshot. Complete text is retained in the CI evidence."
      ariaSnapshot = ""
      visibleText = ""
    }
    let screenshot: { path: string; sha256: string; bytes: number; commandId: number | null } | undefined
    let auditScreenshot: { file: string; sha256: string; bytes: number; capturedAt: string; animations: "allow" | "disabled" } | undefined
    if (includeScreenshot || knowledge) {
      const animations = includeScreenshot ? "disabled" : "allow"
      const bytes = await page.screenshot({ type: "png", fullPage: false, animations, timeout: Math.max(1, Math.min(10_000, hardDeadline - performance.now())) })
      const sha256 = createHash("sha256").update(bytes).digest("hex")
      const file = knowledge
        ? `atlas-knowledge-ui-${++observationIndex}-${commandId ?? "ready"}-${event}.png`
        : `atlas-usability-${commandId ?? "ready"}.png`
      writeFileSync(testInfo.outputPath(file), bytes)
      if (knowledge) auditScreenshot = { file, sha256, bytes: bytes.length, capturedAt: new Date().toISOString(), animations }
      // K1 keeps original frames for coordination. Only an explicitly published
      // screenshot becomes a participant coordinate reference or adds transport.
      if (includeScreenshot) {
        screenshot = { path: SCREENSHOT_PATH, sha256, bytes: bytes.length, commandId }
        await mailbox.write(SCREENSHOT_PATH, { ...identity, commandId, observedAt, mimeType: "image/png", sha256, bytes: bytes.length, base64: bytes.toString("base64") })
        screenshotCommandId = commandId
      }
    }
    const running = active()
    const value = { ...identity, commandId, commandReceivedAt, event, observedAt, publishedAt: new Date().toISOString(), url: page.url(), title: await page.title(),
      lifetimeRemainingMs: Math.max(0, hardDeadline - performance.now()),
      ariaSnapshot, visibleText, focus, observationError, error, screenshot, auditScreenshot, viewport: config.viewport, locale: config.locale,
      taskId: running?.taskId ?? null, taskPrompt: running ? prompt(running.taskId) : undefined,
      stimulus: running?.taskId === "T2" ? { path: STIMULUS_PATH, sha256: stimulus?.sha256, kind: "current-native-ownership-screen" } : undefined,
      taskStartedAt: running?.startedAt ?? null, taskDeadlineAt: running?.deadlineAt ?? null,
      elapsedMs: running?.startedMono === undefined ? null : Math.min(taskLimitMs, performance.now() - running.startedMono),
      remainingMs: running ? remaining() : null, nextTaskId: attempts.find((attempt) => attempt.status === "pending")?.taskId ?? null,
      taskStatus: running?.status ?? "waiting", lastCommandId, pageErrorCount: pageErrors.length }
    writeFileSync(testInfo.outputPath(`atlas-usability-observation-${commandId ?? "ready"}-${event}.json`), JSON.stringify(value, null, 2) + "\n")
    await mailbox.write(OBSERVATION_PATH, value)
    log({ ...identity, kind: "observation", commandId, event, observedAt, completedAt: new Date().toISOString(), screenshot, auditScreenshot, error, observationError })
  }
  const expire = async () => {
    const attempt = active()
    if (!attempt || performance.now() < attempt.startedMono! + taskLimitMs) return false
    attempt.status = "timeout"
    attempt.endedAt = attempt.deadlineAt
    attempt.timeoutObservedAt = new Date().toISOString()
    attempt.elapsedMs = taskLimitMs
    log({ ...identity, kind: "task-timeout", ...attempt })
    await saveSession()
    await observe(lastCommandId || null, "timeout")
    return true
  }

  let primaryFailed = false
  try {
    await freshPage()
    if (!knowledge) await prepareStimulus()
    await saveSession()
    await observe(null, "ready")
    while (performance.now() < hardDeadline && attempts.some((attempt) => attempt.status === "pending" || attempt.status === "active")) {
      await expire()
      let raw: unknown
      try { raw = await mailbox.read(timeout()) } catch (cause) {
        log({ ...identity, kind: "control-read-error", at: new Date().toISOString(), error: cause instanceof Error ? cause.message : String(cause) })
        await expire()
      }
      if (raw === undefined) {
        // This delay paces the external command mailbox; it never synchronizes UI rendering.
        await setTimeout(Math.min(active() ? 5_000 : 10_000, Math.max(1, remaining())))
        continue
      }
      if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
        log({ ...identity, kind: "ignored-invalid-envelope", at: new Date().toISOString() })
        continue
      }
      const envelope = raw as Partial<Command>
      if (envelope.studyId !== config.studyId || envelope.participantId !== config.participantId || envelope.runId !== config.runId || envelope.runAttempt !== config.runAttempt) {
        log({ ...identity, kind: "ignored-stale-envelope", at: new Date().toISOString() })
        continue
      }
      if (!Number.isSafeInteger(envelope.commandId) || envelope.commandId! <= lastCommandId) continue
      // Consume before validation/action. Errors cannot repeat a state-changing action.
      lastCommandId = envelope.commandId!
      const receivedMono = performance.now()
      const receivedAt = new Date().toISOString()
      commandReceivedAt = receivedAt
      log({ ...identity, kind: "command-received", receivedAt, receivedMono, command: raw })
      let command: Command | undefined
      try {
        validateCommand(raw, order)
        command = raw
        if (command.action !== "finish") await expire()
        if (command.action === "stop") {
          stopReason = command.reason!
          for (const attempt of attempts) if (attempt.status === "active" || attempt.status === "pending") {
            attempt.status = "interrupted"
            attempt.endedAt = receivedAt
            if (attempt.startedMono !== undefined) attempt.elapsedMs = Math.min(taskLimitMs, receivedMono - attempt.startedMono)
          }
          log({ ...identity, kind: "coordinator-stop", receivedAt, reason: stopReason })
          await saveSession()
          await observe(command.commandId, "stopped")
          break
        }
        if (command.action === "start") {
          assert.equal(active(), undefined, "A task is already active")
          const attempt = attempts.find((entry) => entry.status === "pending")
          assert.ok(attempt, "Both tasks have ended")
          assert.equal(command.taskId, attempt.taskId, "Use the declared task order")
          assert.ok(hardDeadline - performance.now() >= taskLimitMs + 60_000, "Environment lifetime is too short to admit a complete task; coordinator must stop this session")
          await freshPage()
          assert.ok(hardDeadline - performance.now() >= taskLimitMs + 30_000, "Environment lifetime is too short after preparation; no task was started")
          attempt.status = "active"
          attempt.startedMono = performance.now()
          attempt.startedAt = new Date().toISOString()
          attempt.deadlineAt = new Date(Date.parse(attempt.startedAt) + taskLimitMs).toISOString()
          log({ ...identity, kind: "task-start", taskId: attempt.taskId, at: attempt.startedAt, monotonicMs: attempt.startedMono })
          await saveSession()
          if (attempt.taskId === "T2") {
            assert.ok(stimulus, "The current native stimulus was not prepared")
            await mailbox.write(STIMULUS_PATH, stimulus)
          }
          await observe(command.commandId, "started", true)
          continue
        }
        const attempt = active()
        if (command.action === "finish") {
          assert.ok(typeof command.answer === "string" && command.answer.trim().length > 0, "Finish requires the participant's answer")
          const task = attempts.find((entry) => entry.taskId === command!.taskId)
          assert.ok(task?.startedMono !== undefined, "This task has not started")
          if (task.status !== "active" || receivedMono > task.startedMono + taskLimitMs) {
            task.lateAnswer = { answer: command.answer, receivedAt, elapsedMs: receivedMono - task.startedMono }
            await saveSession()
            throw new Error("Answer received after this task ended; retained as a late answer, not a timely submission")
          }
          task.status = "submitted"
          task.answer = command.answer
          task.answerReceivedAt = receivedAt
          task.endedAt = receivedAt
          task.elapsedMs = receivedMono - task.startedMono
          log({ ...identity, kind: "task-submitted", ...task })
          await saveSession()
          await observe(command.commandId, "submitted", true)
          continue
        }
        if (attempt) assert.equal(command.taskId, attempt.taskId, "Command task does not match the active task")
        else {
          assert.ok(["ready", "snapshot", "screenshot"].includes(command.action) ||
            (command.action === "press" && command.value === "Tab" && !command.target && !pilotTabUsed && attempts.every((entry) => entry.status === "pending")),
          "Before START only observation and one neutral pilot Tab are allowed")
          if (command.action === "press") pilotTabUsed = true
        }
        page.setDefaultTimeout(timeout())
        page.setDefaultNavigationTimeout(timeout())
        const locator = command.target ? targetLocator(page, command.target) : undefined
        if (locator) await expect(locator).toBeVisible({ timeout: timeout() })
        if (attempt) assert.ok(performance.now() < attempt.startedMono! + taskLimitMs, "Task deadline reached before action")
        const checkPoint = (point: { x: number; y: number } | undefined) => {
          assert.ok(point, "A screenshot point is required")
          assert.equal(command!.target, undefined)
          assert.equal(command!.screenshotCommandId, screenshotCommandId, "Coordinates require the latest screenshot command ID")
          assert.ok(screenshotCommandId !== null && point.x >= 0 && point.x < config.viewport.width && point.y >= 0 && point.y < config.viewport.height)
          return point
        }
        if (command.action === "click") {
          if (command.point) {
            const point = checkPoint(command.point)
            await page.mouse.click(point.x, point.y)
          } else { assert.ok(locator, "Click requires a visible target or screenshot point"); await locator.click({ timeout: timeout() }) }
        } else if (command.action === "drag") {
          const from = checkPoint(command.point)
          const to = checkPoint(command.toPoint)
          await page.mouse.move(from.x, from.y)
          await page.mouse.down()
          try { await page.mouse.move(to.x, to.y, { steps: 8 }) } finally { await page.mouse.up() }
        } else if (command.action === "fill") {
          assert.ok(locator && typeof command.value === "string"); await locator.fill(command.value, { timeout: timeout() })
        } else if (command.action === "press") {
          assert.ok(typeof command.value === "string" && /^(?:(?:Alt|Control|ControlOrMeta|Meta|Shift)\+)*(?:Tab|Enter|Escape|Space|Backspace|Delete|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End|PageUp|PageDown|[a-zA-Z0-9])$/.test(command.value), "Unsupported key")
          if (locator) await locator.press(command.value, { timeout: timeout() })
          else await page.keyboard.press(command.value)
        } else if (command.action === "back") {
          await page.goBack({ waitUntil: "domcontentloaded", timeout: timeout() })
        } else if (command.action === "scroll") {
          const x = command.deltaX ?? 0
          const y = command.deltaY ?? 0
          assert.ok(Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 2000 && Math.abs(y) <= 2000)
          if (locator) await locator.hover({ timeout: timeout() })
          if (attempt) assert.ok(performance.now() < attempt.startedMono! + taskLimitMs, "Task deadline reached before wheel")
          await page.mouse.wheel(x, y)
        }
        if (["click", "drag", "fill", "press", "back", "scroll"].includes(command.action)) screenshotCommandId = null
        await expire()
        await observe(command.commandId, "observed", command.action === "screenshot", undefined, command.action === "snapshot" ? command.target : undefined)
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause)
        log({ ...identity, kind: "command-error", commandId: lastCommandId, at: new Date().toISOString(), error: message })
        await expire()
        screenshotCommandId = null
        await observe(lastCommandId, "error", false, message.split("\n")[0])
      }
    }
    for (const attempt of attempts) if (attempt.status === "active" || attempt.status === "pending") {
      attempt.status = "interrupted"
      attempt.endedAt = new Date().toISOString()
      if (attempt.startedMono !== undefined) attempt.elapsedMs = performance.now() - attempt.startedMono
    }
    await saveSession()
  } catch (primary) {
    primaryFailed = true
    log({ ...identity, kind: "bridge-primary-error", at: new Date().toISOString(), error: usabilityError(primary) })
    throw primary
  } finally {
    try { await closeContext() }
    catch (cleanup) {
      log({ ...identity, kind: "bridge-cleanup-error", at: new Date().toISOString(), primaryPreserved: primaryFailed, error: usabilityError(cleanup) })
      if (!primaryFailed) throw cleanup
    }
  }
}
