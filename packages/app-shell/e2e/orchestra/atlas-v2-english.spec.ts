import { expect, test } from "@playwright/test"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  colorScheme: "dark",
  contextOptions: { reducedMotion: "reduce" },
})

test("Atlas 2 keeps its English default for an unconfigured pt-BR browser @production-channel", async ({
  page,
}, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "dark", { locale: null })
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "dark", locale: "en" })
  let completed = false
  try {
    await h.go("memory", {}, "backend")
    expect(await page.evaluate(() => navigator.language)).toBe("pt-BR")
    const memory = h.surface("memory-workspace")
    await expect(memory.locator('[data-memory-seat="backend"]')).toHaveAttribute("aria-pressed", "true")
    await expect(memory.getByRole("button", { name: "Project memory", exact: true })).toHaveAttribute("aria-pressed", "true")
    // Recorded content keeps its source language; only the application copy follows the selected locale.
    await expect(memory.getByText(SYNTHETIC.projectRule, { exact: true })).toBeVisible()
    await expect(memory.getByText(
      "Rules selected for this project. This preview does not confirm that they were delivered to a session.",
      { exact: true },
    )).toBeVisible()
    await expect(memory.getByText("Original language preserved", { exact: true })).toBeVisible()
    const original = memory.locator("[data-atlas-original-content]")
    await original.locator(":scope > summary").click()
    await expect(original).toHaveAttribute("open", "")
    await expect(original.getByText(
      "Memory and evidence are shown as recorded. Changing the interface language does not translate this content.",
      { exact: true },
    )).toBeVisible()
    await original.locator(":scope > summary").click()
    await h.capture("english-default-memory", memory)

    await memory.getByRole("button", { name: "Task memory", exact: true }).click()
    await memory.getByRole("searchbox", { name: "Search tasks and checkpoints", exact: true }).fill(SYNTHETIC.task)
    await memory.locator(`[data-memory-task="${SYNTHETIC.task}"]`).click()
    await expect(memory.getByRole("heading", { name: SYNTHETIC.task, exact: true })).toBeFocused()
    const checkpoint = memory.locator(".atk-memory-record")
    await expect(checkpoint).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-2")
    await expect(checkpoint.locator("[data-memory-stopped]")).toHaveText("Pronto para revisão visual")
    await expect(memory.getByText("Checkpoint history", { exact: true })).toBeVisible()
    await h.capture("english-default-memory-checkpoint", memory)

    await h.go("explore", { surface: "map", object: SYNTHETIC.anchor })
    const explorer = h.surface("explorer")
    const reader = h.surface("inspector")
    await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
    await expect(reader).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await expect(explorer.getByRole("searchbox", { name: "Search in atlas", exact: true })).toBeEditable()
    await expect(reader.getByRole("heading", { name: "Purpose", exact: true })).toBeVisible()
    await expect(reader.getByRole("heading", { name: "Work context", exact: true })).toHaveText("Work context")
    await h.capture("english-default-map", explorer)
    await explorer.getByRole("button", { name: "Read selected object", exact: true }).focus()
    await page.keyboard.press("Enter")
    await expect(reader.getByRole("heading", { name: "atlas-route.ts", exact: true })).toBeFocused()
    await reader.getByRole("button", { name: "Close object details", exact: true }).click()
    await expect(reader).toHaveCount(0)
    await explorer.getByRole("group", { name: "Presentation", exact: true }).getByRole("button", { name: "List", exact: true }).click()
    await expect(explorer.locator("[data-presentation]")).toHaveAttribute("data-presentation", "list")
    await explorer.locator(`article[data-node-id="${SYNTHETIC.anchor}"] button.atv-node-select`).click()
    await expect(reader).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await h.capture("english-default-list", explorer)

    await h.go("ownership", { own: SYNTHETIC.anchor })
    const ownership = h.surface("ownership-document")
    await expect(ownership).toHaveAttribute("data-scope-id", SYNTHETIC.anchor)
    await expect(ownership.getByRole("combobox", { name: "Scope", exact: true })).toHaveValue(SYNTHETIC.anchor)
    await expect(ownership.locator(".atv-ownership-path")).toHaveText(SYNTHETIC.anchor)
    await expect(ownership.getByRole("button", { name: "Code for this Atlas view", exact: true })).toBeVisible()
    await h.capture("english-default-ownership-identity", ownership)
    await ownership.getByRole("button", { name: "Prepare local files", exact: true }).click()
    const preview = h.surface("host-preparation")
    const nextAction = preview.getByRole("button", { name: "View next action", exact: true })
    const actions = preview.getByRole("group", { name: "Next action", exact: true })
    await expect(nextAction).toBeInViewport({ ratio: 1 })
    await expect(nextAction).toBeEnabled()
    await nextAction.focus()
    await nextAction.press("Enter")
    await expect(actions).toBeFocused()
    await expect(preview.getByRole("button", { name: "Prepare preview", exact: true })).toBeInViewport({ ratio: 1 })
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    const requested = page.waitForRequest(
      (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/atlas/workspace/prepare",
    )
    await preview.getByRole("button", { name: "Prepare preview", exact: true }).click()
    expect((await requested).postDataJSON()).toEqual({
      request: {
        kind: "ownership",
        scope: SYNTHETIC.anchor,
        expectedManifestId: SYNTHETIC.manifest,
      },
    })
    await expect(preview.locator(".ath-target-path")).toHaveText(SYNTHETIC.anchor)
    await expect(preview.getByRole("list", { name: "Preparation stages", exact: true })).toContainText("Write files")
    await expect(preview.getByText("0 files in this preview", { exact: true })).toBeVisible()
    await expect(preview.getByText("This preview includes no file destinations.", { exact: true })).toBeVisible()
    await expect(preview.getByRole("button", { name: "Write reviewed files", exact: true })).toHaveCount(0)
    await nextAction.focus()
    await nextAction.press("Enter")
    await expect(actions).toBeFocused()
    await expect(actions.getByText(
      "Discard this preview, check the project and scope, then prepare a new preview.",
      { exact: true },
    )).toBeInViewport({ ratio: 1 })
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    await h.capture("english-default-ownership-preview", preview)
    await h.closePanel()

    await h.go("activity")
    const activity = h.surface("activity-workspace")
    const receipt = activity.locator('article[data-operation-id="synthetic-recorded-operation"]')
    await expect(receipt).toHaveAttribute("data-outcome", "unknown")
    await expect(receipt.getByText("Outcome not confirmed", { exact: true })).toBeVisible()
    await expect(receipt.getByText(
      "Opens the original request and its recorded result. Execution requires another action in the panel.",
      { exact: true },
    )).toBeVisible()
    await expect(receipt.getByRole("button", { name: "Open recorded operation", exact: true })).toBeEnabled()
    await receipt.locator("details.atk-event-evidence > summary").click()
    await expect(receipt.locator("details.atk-event-evidence")).toHaveJSProperty("open", true)
    await expect(receipt.getByText("synthetic-recorded-operation", { exact: true })).toBeVisible()
    await h.capture("english-default-activity", receipt)

    await test.step("A selected language persists through reload without rewriting recorded content", async () => {
      await h.go("memory", {}, "backend")
      await page.keyboard.press("Control+,")
      const settings = page.getByRole("dialog")
      await expect(settings).toBeVisible()
      const language = settings.locator('[data-action="settings-language"] [data-component="select-v2"]')
      await language.click()
      await expect(page.getByRole("option", { name: "Português (Brasil)", exact: true })).toBeVisible()
      await page.keyboard.press("Escape")
      await expect(page.getByRole("listbox")).toHaveCount(0)
      await expect(settings).toBeVisible()
      await expect(language).toHaveAttribute("aria-expanded", "false")
      await expect(language).toBeFocused()
      await expect(page.locator("html")).toHaveAttribute("lang", "en")
      await language.click()
      await page.getByRole("option", { name: "Português (Brasil)", exact: true }).click()
      await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR")
      await settings.getByRole("button", { name: "Fechar", exact: true }).click()
      await expect(settings).toHaveCount(0)
      await expect(memory.getByRole("button", { name: "Memória do projeto", exact: true })).toHaveAttribute("aria-pressed", "true")
      await expect(memory.getByText(SYNTHETIC.projectRule, { exact: true })).toBeVisible()
      await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("orchestra.global.dat:language") ?? "null")?.locale))
        .toBe("br")
      await page.reload()
      await h.ready("pt-BR")
      await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR")
      await expect(memory.getByRole("button", { name: "Memória do projeto", exact: true })).toHaveAttribute("aria-pressed", "true")
      await expect(memory.getByText(SYNTHETIC.projectRule, { exact: true })).toBeVisible()

      await page.keyboard.press("Control+,")
      await expect(settings).toBeVisible()
      await language.click()
      await page.getByRole("option", { name: "English", exact: true }).click()
      await expect(page.locator("html")).toHaveAttribute("lang", "en")
      await settings.getByRole("button", { name: "Close", exact: true }).click()
      await expect(settings).toHaveCount(0)
      await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("orchestra.global.dat:language") ?? "null")?.locale))
        .toBe("en")
      await page.reload()
      await h.ready()
      await expect(page.locator("html")).toHaveAttribute("lang", "en")
      await expect(memory.getByRole("button", { name: "Project memory", exact: true })).toHaveAttribute("aria-pressed", "true")
      await expect(memory.getByText(SYNTHETIC.projectRule, { exact: true })).toBeVisible()
    })

    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    h.journeys.push("english-default-memory-ownership-activity", "language-selection-persists")
    h.healthy([
      "english-default-memory",
      "english-default-memory-checkpoint",
      "english-default-map",
      "english-default-list",
      "english-default-ownership-preview",
      "english-default-activity",
    ])
    completed = true
  } finally {
    try {
      await h.finish(completed)
    } finally {
      await page.close()
      await fixture.dispose()
    }
  }
})
