import { createHash } from "node:crypto"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas, type SyntheticAtlas, type SyntheticRequest } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({
  viewport: { width: 390, height: 844 }, locale: "pt-BR", colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

const MODEL = { providerID: "synthetic", id: "fixture-model" }
const MODEL_OPTION = JSON.stringify([MODEL.providerID, MODEL.id])
const TRANSLATED = "SYNTHETIC TRANSLATION: A preserved reference must not be renamed as a current reading. No real model was called."

test("Atlas 2 translates only after explicit model and language selection and preserves original identity @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light", { locale: "en" })
  const h = createCaptureHarness(page, testInfo, fixture, { width: 390, height: 844, theme: "light", locale: "en" })
  const transport = await syntheticTranslationTransport(page, fixture, async () => TRANSLATED)
  let completed = false
  try {
    await h.go("memory", {}, "backend")
    const memory = h.surface("memory-workspace")
    const initialAssessments = transport.assessments.length
    await expect(memory.getByText(SYNTHETIC.projectRule, { exact: true })).toHaveCount(1)
    await expect(memory.locator("[data-atlas-translation]")).toHaveCount(0)
    expect(transport.requests).toEqual([])
    const note = memory.locator("[data-atlas-original-content]")
    await note.locator(":scope > summary").focus()
    await note.locator(":scope > summary").press("Enter")
    await expect(note).toHaveAttribute("open", "")
    await expect(note.getByText("Memory and evidence are shown as recorded. Changing the interface language does not translate this content.", { exact: true })).toBeVisible()
    await expect(note.locator("[data-atlas-translation]")).toHaveCount(0)
    expect(transport.requests).toEqual([])
    expect(transport.assessments).toHaveLength(initialAssessments)
    const translation = await openTranslation(memory)
    await expect(translation.getByRole("button", { name: "Generate translation", exact: true })).toBeDisabled()
    await translation.getByRole("combobox", { name: "Translation model", exact: true }).selectOption(MODEL_OPTION)
    await expect(translation.getByRole("button", { name: "Generate translation", exact: true })).toBeDisabled()
    await translation.getByRole("combobox", { name: "Translate into", exact: true }).selectOption("en")
    await expect(translation.getByRole("button", { name: "Generate translation", exact: true })).toBeEnabled()
    expect(transport.requests).toEqual([])
    expect(transport.assessments).toHaveLength(initialAssessments)

    const assessed = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/model/execution")
    await translation.getByRole("button", { name: "Generate translation", exact: true }).click()
    const assessment = await assessed
    expect(assessment.postDataJSON()).toEqual({ context: { type: "draft" }, model: MODEL })
    expect(new URL(assessment.url()).searchParams.get("location[directory]")).toBe(SYNTHETIC.directory)
    await expect(translation).toHaveAttribute("data-translation-state", "ready")
    const result = translation.locator("[data-translation-result]")
    await expect(result).toHaveAttribute("data-source-id", "synthetic-memory")
    await expect(result).toHaveAttribute("data-source-text-digest", createHash("sha256").update(SYNTHETIC.projectRule).digest("hex"))
    await expect(result.getByRole("heading", { name: "Machine translation", exact: true })).toBeVisible()
    await expect(result.locator("[data-translated-text]")).toHaveText(TRANSLATED)
    await expect(result.locator("[data-translated-text]")).toHaveAttribute("lang", "en")
    await expect(memory.getByText(SYNTHETIC.projectRule, { exact: true })).toHaveCount(1)
    await expect(memory.getByText(SYNTHETIC.projectRule, { exact: true })).toBeVisible()
    await result.locator("summary").focus()
    await result.locator("summary").press("Enter")
    await expect(result.getByText("SHA-256 of the text sent", { exact: true })).toBeVisible()
    await expect(result.locator("dd code").filter({ hasText: new RegExp(`^${SYNTHETIC.manifest}$`) })).toBeVisible()
    expect(transport.requests.map((request) => request.path)).toEqual([
      "/api/session", "/api/session/synthetic-translation-1/generate", "/api/session/synthetic-translation-1/archive",
    ])
    expect(transport.requests[0].body).toEqual({ model: MODEL, location: { directory: SYNTHETIC.directory } })
    const generation = transport.requests[1].body as { prompt: string }
    expect(Object.keys(generation)).toEqual(["prompt"])
    expect(JSON.parse(generation.prompt.split("\n\n").at(-1)!)).toEqual({ source_text: SYNTHETIC.projectRule })
    expect(generation.prompt).not.toContain("synthetic-session-2")
    expect(transport.requests[2].body).toEqual({ archived: true })
    expect(fixture.requests.filter((request) => request.method !== "GET" && request.path.startsWith("/api/atlas/"))).toEqual([])
    await h.capture("translation-opt-in-result", result)

    // Selecting a different target or model never relabels or automatically regenerates the earlier output.
    await translation.getByRole("combobox", { name: "Translate into", exact: true }).selectOption("br")
    await expect(translation).toHaveAttribute("data-translation-state", "idle")
    await expect(result).toHaveCount(0)
    await translation.getByRole("combobox", { name: "Translation model", exact: true }).selectOption("")
    await expect(translation.getByRole("button", { name: "Generate translation", exact: true })).toBeDisabled()
    expect(transport.requests).toHaveLength(3)
    h.journeys.push("synthetic-translation-explicit-opt-in-original-preserved-exact-text-hash-no-atlas-write")
    h.healthy(["translation-opt-in-result"])
    completed = true
  } finally {
    try { await h.finish(completed) } finally { await page.close(); await fixture.dispose() }
  }
})

test("Atlas 2 cancels translation and rejects a late output after changing the recorded origin @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light", { locale: "en" })
  const h = createCaptureHarness(page, testInfo, fixture, { width: 390, height: 844, theme: "light", locale: "en" })
  const first = deferred<string>()
  const second = deferred<string>()
  const transport = await syntheticTranslationTransport(page, fixture, async (index) => index === 1 ? first.promise : second.promise)
  let completed = false
  try {
    await h.go("memory", {}, "backend")
    const memory = h.surface("memory-workspace")
    const translation = await openTranslation(memory)
    await translation.getByRole("combobox", { name: "Translation model", exact: true }).selectOption(MODEL_OPTION)
    await translation.getByRole("combobox", { name: "Translate into", exact: true }).selectOption("en")
    const firstRequest = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/session/synthetic-translation-1/generate")
    await translation.getByRole("button", { name: "Generate translation", exact: true }).click()
    await firstRequest
    await expect(translation).toHaveAttribute("data-translation-state", "pending")
    const firstArchived = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/session/synthetic-translation-1/archive")
    await translation.getByRole("button", { name: "Cancel translation", exact: true }).focus()
    await translation.getByRole("button", { name: "Cancel translation", exact: true }).press("Enter")
    await expect(translation).toHaveAttribute("data-translation-state", "cancelled")
    await expect(translation.getByRole("button", { name: "Try translation again", exact: true })).toBeFocused()
    await expect(translation.getByText("Translation cancelled here. The provider may still finish processing the request; its result will not be shown.", { exact: true })).toBeVisible()
    expect((await firstArchived).status()).toBe(204)
    first.resolve("SYNTHETIC CANCELLED OUTPUT — must never render")
    await expect.poll(() => transport.finished.includes(1)).toBe(true)
    await expect(translation.locator("[data-translation-result]")).toHaveCount(0)
    await h.capture("translation-cancelled", translation)

    const secondRequest = page.waitForRequest((request) => new URL(request.url()).pathname === "/api/session/synthetic-translation-2/generate")
    await translation.getByRole("button", { name: "Try translation again", exact: true }).click()
    await secondRequest
    await expect(translation).toHaveAttribute("data-translation-state", "pending")
    const secondArchived = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/session/synthetic-translation-2/archive")
    await memory.locator(".atk-memory-agent-toggle").click()
    await memory.locator('[data-memory-seat="jimmy"]').click()
    await expect(memory.locator('[data-memory-seat="jimmy"]')).toHaveAttribute("aria-pressed", "true")
    await expect(memory.getByText(SYNTHETIC.otherProjectRule, { exact: true })).toBeVisible()
    expect((await secondArchived).status()).toBe(204)
    second.resolve("SYNTHETIC OLD-ORIGIN OUTPUT — must never render")
    await expect.poll(() => transport.finished.includes(2)).toBe(true)
    const current = await openTranslation(memory)
    await expect(current).toHaveAttribute("data-translation-state", "idle")
    await expect(current.locator("[data-translation-result]")).toHaveCount(0)
    await expect(memory).not.toContainText("SYNTHETIC OLD-ORIGIN OUTPUT")
    await expect(memory).not.toContainText("SYNTHETIC CANCELLED OUTPUT")
    expect(transport.requests.filter((request) => request.path.endsWith("/archive")).map((request) => request.path)).toEqual([
      "/api/session/synthetic-translation-1/archive", "/api/session/synthetic-translation-2/archive",
    ])
    expect(transport.requests.every((request) => request.method === "POST")).toBe(true)
    expect(fixture.requests.filter((request) => request.method !== "GET" && request.path.startsWith("/api/atlas/"))).toEqual([])
    await h.capture("translation-new-origin-after-cancel", current)
    h.journeys.push("synthetic-translation-cancel-aborted-transport-late-origin-completion-cleanup-owned-sessions-only")
    h.healthy(["translation-cancelled", "translation-new-origin-after-cancel"])
    completed = true
  } finally {
    first.resolve("SYNTHETIC TEARDOWN")
    second.resolve("SYNTHETIC TEARDOWN")
    try { await h.finish(completed) } finally { await page.close(); await fixture.dispose() }
  }
})

test("Atlas 2 shows a translation failure and retries explicitly in another empty session @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light", { locale: "en" })
  const h = createCaptureHarness(page, testInfo, fixture, { width: 390, height: 844, theme: "light", locale: "en" })
  const transport = await syntheticTranslationTransport(page, fixture, async (index) => index === 1
    ? { status: 503, text: "SYNTHETIC provider unavailable; no real model was called" } : TRANSLATED)
  const denied = { pending: true }
  await page.route((url) => url.pathname === "/api/model/execution", async (route) => {
    if (route.request().method() !== "POST" || !denied.pending) return route.fallback()
    const input = route.request().postDataJSON()
    if (input.model?.providerID !== MODEL.providerID || input.model?.id !== MODEL.id) return route.fallback()
    denied.pending = false
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({
      location: { directory: SYNTHETIC.directory, project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } },
      data: { models: [], selection: { status: "unavailable", reason: "model-denied", engine: "orchestra", ref: MODEL } },
    }) })
  })
  let completed = false
  try {
    await h.go("memory", {}, "backend")
    const memory = h.surface("memory-workspace")
    const translation = await openTranslation(memory)
    await translation.getByRole("combobox", { name: "Translation model", exact: true }).selectOption(MODEL_OPTION)
    await translation.getByRole("combobox", { name: "Translate into", exact: true }).selectOption("en")
    const deniedLog = page.waitForEvent("console", (message) => message.type() === "error" &&
      message.text().startsWith("Atlas original content translation failed") && message.text().includes("Atlas content translation: model"))
    await translation.getByRole("button", { name: "Generate translation", exact: true }).click()
    await expect(translation).toHaveAttribute("data-translation-state", "error")
    await expect(translation.getByRole("alert")).toHaveText("This model is not ready for translation in the selected project. Choose a model that supports Orchestra’s direct generation, or check its connection and permissions.")
    h.expectConsoleError((await deniedLog).text())
    expect(transport.requests).toEqual([])
    await expect(translation.locator("[data-translation-result]")).toHaveCount(0)
    await h.capture("translation-model-unavailable", translation)

    const failureLog = page.waitForEvent("console", (message) => message.type() === "error" &&
      message.text().startsWith("Atlas original content translation failed"))
    const resourceLog = page.waitForEvent("console", (message) => message.type() === "error" &&
      message.text().startsWith("Failed to load resource:") && message.text().includes("503"))
    const failedResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/session/synthetic-translation-1/generate")
    await translation.getByRole("button", { name: "Try translation again", exact: true }).click()
    expect((await failedResponse).status()).toBe(503)
    await expect(translation).toHaveAttribute("data-translation-state", "error")
    await expect(translation.getByRole("alert")).toHaveText("The translation could not be completed. Check the model connection and try again.")
    h.expectConsoleError((await failureLog).text())
    h.expectConsoleError((await resourceLog).text())
    await expect(translation.locator("[data-translation-result]")).toHaveCount(0)
    await expect(memory.getByText(SYNTHETIC.projectRule, { exact: true })).toHaveCount(1)
    await h.capture("translation-error", translation)

    await translation.getByRole("button", { name: "Try translation again", exact: true }).click()
    await expect(translation).toHaveAttribute("data-translation-state", "ready")
    await expect(translation.getByRole("alert")).toHaveCount(0)
    await expect(translation.locator("[data-translated-text]")).toHaveText(TRANSLATED)
    await expect(memory.getByText(SYNTHETIC.projectRule, { exact: true })).toHaveCount(1)
    expect(transport.requests.filter((request) => request.path.endsWith("/generate")).map((request) => request.path)).toEqual([
      "/api/session/synthetic-translation-1/generate", "/api/session/synthetic-translation-2/generate",
    ])
    expect(transport.requests.filter((request) => request.path.endsWith("/archive")).map((request) => request.path)).toEqual([
      "/api/session/synthetic-translation-1/archive", "/api/session/synthetic-translation-2/archive",
    ])
    expect(transport.requests.filter((request) => request.path === "/api/session").map((request) => request.body)).toEqual([
      { model: MODEL, location: { directory: SYNTHETIC.directory } },
      { model: MODEL, location: { directory: SYNTHETIC.directory } },
    ])
    expect(fixture.requests.filter((request) => request.method !== "GET" && request.path.startsWith("/api/atlas/"))).toEqual([])
    await h.capture("translation-explicit-retry", translation.locator("[data-translation-result]"))
    h.journeys.push("synthetic-translation-model-denied-no-session-http503-owned-cleanup-visible-error-explicit-retry-new-session")
    h.healthy(["translation-model-unavailable", "translation-error", "translation-explicit-retry"])
    completed = true
  } finally {
    try { await h.finish(completed) } finally { await page.close(); await fixture.dispose() }
  }
})

async function openTranslation(memory: Locator) {
  const note = memory.locator("[data-atlas-original-content]")
  if ((await note.getAttribute("open")) === null) await note.locator(":scope > summary").click()
  const options = note.locator("[data-atlas-translation-options]")
  if ((await options.getAttribute("open")) === null) {
    await options.locator(":scope > summary").focus()
    await options.locator(":scope > summary").press("Enter")
  }
  await expect(options).toHaveAttribute("open", "")
  const translation = options.locator("[data-atlas-translation]")
  await expect(translation.getByRole("combobox", { name: "Translation model", exact: true })).toBeEnabled()
  return translation
}

// Explicit transport fixture. It checks production UI/payload/lifecycle, never model quality or native evidence.
async function syntheticTranslationTransport(page: Page, fixture: SyntheticAtlas,
  output: (index: number) => Promise<string | { status: number; text: string }>) {
  const requests: SyntheticRequest[] = []
  const assessments: unknown[] = []
  const created: string[] = []
  const finished: number[] = []
  const origin = `http://127.0.0.1:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/model/execution") assessments.push(request.postDataJSON())
  })
  await page.route((url) => url.origin === origin && (url.pathname === "/api/session" ||
    /^\/api\/session\/synthetic-translation-\d+\/(generate|archive)$/.test(url.pathname)), async (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    const path = new URL(route.request().url()).pathname
    const record = { method: "POST", path, body: route.request().postDataJSON() }
    requests.push(record)
    fixture.requests.push(record)
    const headers = { "access-control-allow-origin": "*" }
    if (path === "/api/session") {
      const id = `synthetic-translation-${created.length + 1}`
      created.push(id)
      return route.fulfill({ status: 200, contentType: "application/json", headers, body: JSON.stringify({ data: {
        id, projectID: SYNTHETIC.projectId, title: "SYNTHETIC empty translation session", model: MODEL,
        location: { directory: SYNTHETIC.directory }, cost: 0, time: { created: 1, updated: 1 },
        tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      } }) })
    }
    if (path.endsWith("/archive")) return route.fulfill({ status: 204, headers })
    const index = Number(path.match(/synthetic-translation-(\d+)/)![1])
    const response = await output(index)
    await route.fulfill({ status: typeof response === "string" ? 200 : response.status, contentType: "application/json", headers,
      body: JSON.stringify(typeof response === "string" ? { data: { text: response } } : { error: response.text }) })
    finished.push(index)
  })
  return { requests, finished, assessments }
}

function deferred<T>() {
  const state: { resolve?: (value: T) => void } = {}
  return { promise: new Promise<T>((resolve) => { state.resolve = resolve }), resolve(value: T) { state.resolve!(value) } }
}
