import { createHash } from "node:crypto"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({ locale: "pt-BR", contextOptions: { reducedMotion: "reduce" } })

for (const variant of [
  { width: 1440, height: 900, theme: "light" as const },
  { width: 390, height: 900, theme: "dark" as const },
]) {
  test(`Atlas 2 supports keyboard review and focus return at ${variant.width}px @production-channel`, async ({ page }, testInfo) => {
    if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
    expect(testInfo.config.metadata.bundle).toBe("production")
    await page.setViewportSize({ width: variant.width, height: variant.height })
    const fixture = await setupSyntheticAtlas(page, variant.theme)
    const h = createCaptureHarness(page, testInfo, fixture, variant)
    const traversals: { target: string; direction: string; tabs: number }[] = []
    const magnifiedCaptures: Record<string, unknown>[] = []
    const magnifiedGeometry: Record<string, unknown>[] = []
    let completed = false
    try {
      await h.go("memory", { memoryTab: "tasks" }, "backend")
      // After the initial deep link, only keyboard events change navigation, selection or focus.
      const navigation = page.getByRole("navigation", { name: "Navegação do Atlas", exact: true })
      const sectionToggle = navigation.locator("[data-atlas-nav-toggle]")
      const memory = h.surface("memory-workspace")
      const agentToggle = memory.locator("[data-atlas-memory-agent-toggle]")
      const taskRow = memory.locator(`[data-memory-task="${SYNTHETIC.task}"]`)
      const record = memory.locator(".atk-memory-record")
      const title = record.getByRole("heading", { name: SYNTHETIC.task, exact: true })

      if (variant.width === 390) {
        await tabTo(page, sectionToggle, "compact navigation", traversals)
        await page.keyboard.press("Enter")
        await expect(sectionToggle).toHaveAttribute("aria-expanded", "true")
        await tabTo(page, navigation.getByRole("link", { name: "Visão geral", exact: true }), "overview in compact navigation", traversals)
        await page.keyboard.press("Escape")
        await expect(sectionToggle).toHaveAttribute("aria-expanded", "false")
        await focusedAndVisible(sectionToggle)
      }
      for (const destination of [
        { id: "overview", label: "Visão geral" },
        { id: "memory", label: "Memória" },
      ]) {
        if (await sectionToggle.isVisible()) {
          await tabTo(page, sectionToggle, "section selector", traversals)
          await page.keyboard.press("Enter")
          await expect(sectionToggle).toHaveAttribute("aria-expanded", "true")
        }
        const link = navigation.getByRole("link", { name: destination.label, exact: true })
        await tabTo(page, link, `navigate to ${destination.id}`, traversals)
        await page.keyboard.press("Enter")
        await expect(page).toHaveURL((url) => url.pathname === `/orchestra/atlas/${destination.id}`)
        if (variant.width === 1440) await expect(link).toHaveAttribute("aria-current", "page")
        if (variant.width === 390) {
          await expect(sectionToggle).toContainText(destination.label)
          await expect(sectionToggle).toHaveAttribute("aria-expanded", "false")
          await focusedAndVisible(sectionToggle)
        }
      }
      await expect(memory.getByRole("heading", { name: "Memória", exact: true })).toBeVisible()

      if (variant.width === 390) {
        await tabTo(page, agentToggle, "compact agent selector", traversals)
        await page.keyboard.press("Enter")
        await expect(agentToggle).toHaveAttribute("aria-expanded", "true")
        await tabTo(page, memory.locator('[data-memory-seat="jimmy"]'), "agent choice before Escape", traversals)
        await page.keyboard.press("Escape")
        await expect(agentToggle).toHaveAttribute("aria-expanded", "false")
        await focusedAndVisible(agentToggle)
      }
      for (const seat of ["jimmy", "backend"]) {
        if (await agentToggle.isVisible()) {
          await tabTo(page, agentToggle, "agent selector", traversals)
          await page.keyboard.press("Enter")
          await expect(agentToggle).toHaveAttribute("aria-expanded", "true")
        }
        const choice = memory.locator(`[data-memory-seat="${seat}"]`)
        await tabTo(page, choice, `select agent ${seat}`, traversals)
        await page.keyboard.press("Space")
        await expect(choice).toHaveAttribute("aria-pressed", "true")
        await focusedAndVisible(variant.width === 390 ? agentToggle : choice)
      }

      const taskTab = memory.getByRole("button", { name: "Memória por tarefa", exact: true })
      await tabTo(page, taskTab, "task-memory tab", traversals)
      await page.keyboard.press("Space")
      await expect(taskTab).toHaveAttribute("aria-pressed", "true")
      await expect(taskRow).toBeEnabled()
      await tabTo(page, taskRow, "task record", traversals)
      await page.keyboard.press("Enter")
      await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-2")
      await focusedAndVisible(title)
      const history = record.locator(".atk-checkpoint-history")
      await tabTo(page, history.locator(":scope > summary"), "checkpoint history disclosure", traversals)
      await page.keyboard.press("Enter")
      await expect(history).toHaveJSProperty("open", true)
      await tabTo(page, history.locator('[data-memory-checkpoint="synthetic-checkpoint-1"]'), "older checkpoint", traversals)
      await page.keyboard.press("Enter")
      await expect(history).toHaveJSProperty("open", false)
      await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-1")
      await expect(record.locator("[data-memory-stopped]")).toHaveText("Aguardar revisão do contrato")
      await focusedAndVisible(title)

      const opener = record.getByRole("button", { name: "Ver prévia deste checkpoint", exact: true })
      await tabTo(page, opener, "checkpoint preview", traversals)
      await page.keyboard.press("Enter")
      const panel = h.workspace.locator(".atw-inspector")
      const preparation = h.surface("host-preparation")
      await expect(panel.locator(".atw-panel-head strong")).toBeFocused()
      const prepare = preparation.getByRole("button", { name: "Preparar prévia", exact: true })
      await tabTo(page, prepare, "prepare selected checkpoint", traversals)
      const requested = page.waitForRequest(
        (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/atlas/workspace/prepare",
      )
      await page.keyboard.press("Enter")
      expect((await requested).postDataJSON()).toEqual({
        request: {
          kind: "resume", mode: "origin-bound", member: "backend", taskId: SYNTHETIC.task,
          expectedManifestId: SYNTHETIC.manifest, eventId: "synthetic-checkpoint-1", previousSessionId: "synthetic-session-1",
        },
      })
      const destination = preparation.getByRole("region", { name: "Destino e efeito", exact: true })
      await expect(destination).toContainText(SYNTHETIC.task)
      const sources = preparation.locator(".ath-identities")
      await tabTo(page, sources.locator(":scope > summary"), "prepared source identities", traversals)
      await page.keyboard.press("Enter")
      await expect(sources).toHaveJSProperty("open", true)
      await expect(sources.getByText("synthetic-checkpoint-1", { exact: true })).toBeVisible()
      await page.keyboard.press("Enter")
      await expect(sources).toHaveJSProperty("open", false)
      const nextAction = preparation.getByRole("button", { name: "Ver próxima ação", exact: true })
      await tabTo(page, nextAction, "return to reviewed decision", traversals, "Shift+Tab")
      await page.keyboard.press("Enter")
      await focusedAndVisible(preparation.getByRole("group", { name: "Próxima ação", exact: true }))
      await expect(preparation.getByRole("button", { name: "Criar sessão com contexto", exact: true })).toBeInViewport({ ratio: 1 })
      // This harness path captures the already visible panel without scrolling or assigning focus.
      await h.capture("keyboard-reviewed-preparation", preparation)
      await page.keyboard.press("Escape")
      await expect(panel).toHaveCount(0)
      await focusedAndVisible(opener)
      await page.keyboard.press("Enter")
      await expect(panel.locator(".atw-panel-head strong")).toBeFocused()
      await expect(destination).toContainText(SYNTHETIC.task)
      await tabTo(page, panel.getByRole("button", { name: "Fechar", exact: true }), "close retained preview", traversals)
      await page.keyboard.press("Enter")
      await expect(panel).toHaveCount(0)
      await focusedAndVisible(opener)

      if (variant.width === 1440) {
        // CSS magnification exercises layout reflow; it is not browser-native zoom or screen-reader evidence.
        await page.evaluate(() => { document.documentElement.style.zoom = "2" })
        await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).zoom)).toBe("2")
        // Container width determines the navigation variant; CSS zoom does not prescribe a breakpoint.
        const compact = await sectionToggle.isVisible()
        if (compact) {
          await tabTo(page, sectionToggle, "navigation at 200% CSS magnification", traversals, "Shift+Tab")
          await page.keyboard.press("Enter")
          await expect(sectionToggle).toHaveAttribute("aria-expanded", "true")
        }
        await tabTo(page, navigation.getByRole("link", { name: "Memória", exact: true }), "memory destination at 200% CSS magnification", traversals, compact ? "Tab" : "Shift+Tab")
        if (compact) {
          await page.keyboard.press("Escape")
          await expect(sectionToggle).toHaveAttribute("aria-expanded", "false")
          await focusedAndVisible(sectionToggle)
        }
        await tabTo(page, opener, "retained checkpoint preview at 200% CSS magnification", traversals)
        await page.keyboard.press("Enter")
        await expect(panel.locator(".atw-panel-head strong")).toBeFocused()
        await expect(destination).toContainText(SYNTHETIC.task)
        await tabTo(page, nextAction, "reviewed decision at 200% CSS magnification", traversals)
        await page.keyboard.press("Enter")
        const decision = preparation.getByRole("group", { name: "Próxima ação", exact: true })
        const createSession = preparation.getByRole("button", { name: "Criar sessão com contexto", exact: true })
        const geometry = await reviewGeometry(decision)
        magnifiedGeometry.push(geometry)
        await expect(decision).toBeFocused()
        // At this magnification a destination summary can be taller than the panel; its action must still be fully visible.
        await expect(decision).toBeInViewport()
        expect(geometry.groupUncovered).toBe(true)
        await expect(createSession).toBeInViewport({ ratio: 1 })
        expect(geometry.actionUncovered).toBe(true)
        await tabTo(page, createSession, "create-session action at 200% CSS magnification", traversals)
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(variant.width + 1)
        const file = "atlas-v2-keyboard-css-magnification-200-1440-light.png"
        const path = testInfo.outputPath(file)
        const bytes = await page.screenshot({ path, fullPage: false, animations: "disabled" })
        await testInfo.attach(file, { path, contentType: "image/png" })
        magnifiedCaptures.push({ file, sha256: createHash("sha256").update(bytes).digest("hex"), viewport: variant, cssZoom: 2, nativeBrowserZoom: false, compactNavigation: compact, surface: "reviewed-preparation" })
        await page.keyboard.press("Escape")
        await expect(panel).toHaveCount(0)
        await focusedAndVisible(opener)
        h.journeys.push("keyboard-only-css-magnification-retained-preview-and-focus-return")
      }
      expect(fixture.requests.filter((request) => request.method === "POST").map((request) => request.path)).toEqual([
        "/api/atlas/workspace/prepare",
      ])
      h.journeys.push("keyboard-only-navigation-agent-task-checkpoint-preview-source-disclosure-escape-close-focus-return")
      h.healthy(["keyboard-reviewed-preparation"])
      completed = true
    } finally {
      await testInfo.attach("Atlas keyboard review evidence", {
        body: JSON.stringify({ variant, completed, method: "keyboard events after initial deep link", humanParticipant: false, traversals, magnifiedCaptures, magnifiedGeometry }, null, 2),
        contentType: "application/json",
      })
      try {
        await h.finish(completed)
      } finally {
        await page.close()
        await fixture.dispose()
      }
    }
  })
}

async function reviewGeometry(target: Locator) {
  return target.evaluate((element) => {
    const body = element.closest<HTMLElement>(".atw-panel-body")!
    const button = element.querySelector<HTMLButtonElement>(":scope > button")!
    const bounds = element.getBoundingClientRect()
    const area = body.getBoundingClientRect()
    const action = button.getBoundingClientRect()
    const clip = {
      top: Math.max(bounds.top, area.top, 0),
      bottom: Math.min(bounds.bottom, area.bottom, window.innerHeight),
      left: Math.max(bounds.left, area.left, 0),
      right: Math.min(bounds.right, area.right, window.innerWidth),
    }
    const groupHit = document.elementFromPoint((clip.left + clip.right) / 2, (clip.top + clip.bottom) / 2)
    const actionHit = document.elementFromPoint((action.left + action.right) / 2, (action.top + action.bottom) / 2)
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      cssZoom: getComputedStyle(document.documentElement).zoom,
      group: bounds.toJSON(),
      action: action.toJSON(),
      panelBody: { ...area.toJSON(), scrollTop: body.scrollTop, clientHeight: body.clientHeight, scrollHeight: body.scrollHeight, offsetHeight: body.offsetHeight },
      visibleGroupHeight: Math.max(0, clip.bottom - clip.top),
      groupUncovered: clip.bottom > clip.top && clip.right > clip.left && !!groupHit && element.contains(groupHit),
      actionUncovered: !!actionHit && button.contains(actionHit),
    }
  })
}

async function tabTo(
  page: Page,
  target: Locator,
  label: string,
  traversals: { target: string; direction: string; tabs: number }[],
  direction = "Tab",
) {
  await expect(target).toBeVisible()
  for (let tabs = 0; tabs <= 80; tabs++) {
    if (await target.evaluate((element) => document.activeElement === element)) {
      await focusedAndVisible(target)
      traversals.push({ target: label, direction, tabs })
      return
    }
    if (tabs < 80) await page.keyboard.press(direction)
  }
  throw new Error(`Keyboard traversal did not reach ${label} within 80 ${direction} presses`)
}

async function focusedAndVisible(target: Locator) {
  await expect(target).toBeFocused()
  await expect(target).toBeInViewport({ ratio: 1 })
  await expect.poll(() => target.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    const hit = document.elementFromPoint((bounds.left + bounds.right) / 2, (bounds.top + bounds.bottom) / 2)
    const style = getComputedStyle(element)
    const control = element.matches("button, a[href], summary, input, select, textarea")
    return {
      // Headings and decision groups receive semantic focus after an action; keyboard controls need a visible ring.
      controlIndicator: !control || (element.matches(":focus-visible") && style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0),
      uncovered: !!hit && element.contains(hit),
    }
  })).toEqual({ controlIndicator: true, uncovered: true })
}
