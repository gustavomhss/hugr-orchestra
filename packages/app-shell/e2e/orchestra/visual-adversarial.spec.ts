import { expect, test, type Locator, type Page } from "@playwright/test"
import { installSseTransport } from "../utils/sse-transport"
import { card, directory, nativeAgents, openAgent, openAgents, screen, serverA, setup } from "./chapter-agents.fixture"

test.use({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" })
test.describe.configure({ retries: 0 })

for (const input of [
  { scheme: "dark", reducedMotion: "reduce" },
  { scheme: "light", reducedMotion: "no-preference" },
] as const) {
  test(input.scheme + ": keyboard focus outlines remain visible inside both tab strips", async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: input.reducedMotion })
    await setup(page, { models: true, roster: nativeAgents, scheme: input.scheme })
    await page.route("**/api/agent/backend/detail?*", (route) =>
      route.fulfill({
        headers: { "access-control-allow-origin": "*" },
        json: { location: { directory }, data: { tools: [], skills: [], engines: [] } },
      }),
    )
    await openAgents(page)
    await openAgent(page, "Backend specialist", true, "backend")
    await screen(page).getByRole("tab", { name: "Overview", exact: true }).focus()
    await page.keyboard.press("ArrowRight")
    const configuration = screen(page).getByRole("tab", { name: "Configuration", exact: true })
    await expect(configuration).toBeFocused()
    await expect(configuration).toHaveAttribute("aria-selected", "true")
    await expect(page.locator(".agents-detail-pane")).toHaveCSS("mask-image", "none")
    await expect(screen(page).getByLabel("Description", { exact: true })).toBeEditable()
    const main = await outlineGeometry(configuration)
    expect(main.focusVisible).toBe(true)
    expect(main.width).toBeGreaterThan(0)
    expect(main.style).not.toBe("none")
    expect(main.clipped).toEqual([])
    await page.screenshot({ path: info.outputPath("agents-tab-focus.png") })

    await expect(configuration).toBeFocused()
    await page.keyboard.press("ArrowRight")
    const capabilitiesTab = screen(page).getByRole("tab", { name: "Capabilities", exact: true })
    await expect(capabilitiesTab).toHaveAttribute("aria-selected", "true")
    await expect(capabilitiesTab).toBeFocused()
    await screen(page).getByRole("tab", { name: /^Tools/ }).focus()
    await page.keyboard.press("ArrowRight")
    const toolkit = screen(page).getByRole("tab", { name: /^Toolkit/ })
    await expect(toolkit).toBeFocused()
    await expect(toolkit).toHaveAttribute("aria-selected", "true")
    const capabilities = await outlineGeometry(toolkit)
    expect(capabilities.focusVisible).toBe(true)
    expect(capabilities.width).toBeGreaterThan(0)
    expect(capabilities.style).not.toBe("none")
    expect(capabilities.clipped).toEqual([])
    await info.attach("agents-tab-focus-geometry", {
      body: JSON.stringify({ main, capabilities }, null, 2),
      contentType: "application/json",
    })
  })
}

test("Back from a missing agent deep link focuses roster search", async ({ page }) => {
  await page.setViewportSize({ width: 560, height: 760 })
  await setup(page, { models: true, roster: nativeAgents })
  await page.goto("/orchestra/agents/missing", { waitUntil: "domcontentloaded" })
  const fallback = page.locator(".agents-detail-pane .agents-empty")
  await expect(fallback.getByRole("heading", { name: "This agent is no longer in the project." })).toBeVisible()
  await fallback.getByRole("button", { name: "Agents", exact: true }).press("Enter")
  await expect(page).toHaveURL(/\/orchestra\/agents$/)
  await expect(page.getByRole("searchbox", { name: "Search agents" })).toBeFocused()
})

test("compact keyboard transitions focus the destination and restore the originating row", async ({ page }, info) => {
  await page.setViewportSize({ width: 560, height: 760 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setup(page, { scheme: "light", models: true, roster: nativeAgents })
  const events = await installSseTransport(page, { server: serverA })
  const reconnect = async () => {
    // Advance past the bootstrap cooldown while the reconnect timers keep running normally.
    const now = await page.evaluate(() => Date.now())
    await page.clock.setFixedTime(now + 2_000)
    const before = await events.waitForConnection()
    const refreshed = ["/api/provider", "/api/model", "/api/model/default", "/api/mcp"].map((path) =>
      page
        .waitForResponse((response) => {
          const url = new URL(response.url())
          return (
            url.origin === serverA &&
            url.pathname === path &&
            url.searchParams.get("location[directory]") === directory &&
            response.ok()
          )
        })
        .then((response) => response.finished()),
    )
    await events.close()
    await events.waitForConnection({ after: before.id })
    expect(await Promise.all(refreshed)).toEqual([null, null, null, null])
  }
  const detail = Promise.withResolvers<void>()
  const detailRequested = Promise.withResolvers<void>()
  await page.route("**/api/agent/backend/detail?*", async (route) => {
    detailRequested.resolve()
    await detail.promise
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { location: { directory }, data: { tools: [], skills: [], engines: [] } },
    })
  })
  await openAgents(page)
  const row = card(page, "Backend specialist").getByRole("link")
  const originalRow = await row.evaluateHandle((element) => element)
  await row.focus()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/orchestra\/agents\/backend$/)
  try {
    await detailRequested.promise
    const heading = screen(page).getByRole("heading", { name: "Backend specialist", level: 2, exact: true })
    await expect(heading).toBeFocused()
  } finally {
    detail.resolve()
  }
  const opened = await focusState(page)
  const back = screen(page).getByRole("button", { name: "Agents", exact: true })
  await back.focus()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/orchestra\/agents$/)
  await expect(row).toBeVisible()
  await expect(row).toBeFocused()
  await reconnect()
  expect(
    await row.evaluate((element, original) => element === original && element === document.activeElement, originalRow),
  ).toBe(true)
  await originalRow.dispose()
  const returned = await focusState(page)

  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/orchestra\/agents\/backend$/)
  const settings = screen(page).getByRole("button", { name: "Edit settings", exact: true })
  await expect(settings).toBeEnabled()
  await settings.focus()
  await page.keyboard.press("Enter")
  await expect(screen(page).getByRole("tab", { name: "Configuration", exact: true })).toHaveAttribute("aria-selected", "true")
  await expect(screen(page).getByLabel("Description", { exact: true })).toBeEditable()
  await expect.poll(() => focusState(page)).toMatchObject({ inProfile: true, visible: true })
  const configured = await focusState(page)
  await page.screenshot({ path: info.outputPath("agents-settings-focus.png") })

  await screen(page).getByRole("tab", { name: "Overview", exact: true }).click()
  const tools = screen(page).getByRole("button", { name: "Tools Project catalog and access", exact: true })
  await expect(tools).toBeEnabled()
  await tools.focus()
  await page.keyboard.press("Enter")
  await expect(screen(page).getByRole("tab", { name: "Capabilities", exact: true })).toHaveAttribute("aria-selected", "true")
  const toolsTab = screen(page).getByRole("tab", { name: /^Tools/ })
  await expect(toolsTab).toHaveAttribute("aria-selected", "true")
  await expect.poll(() => focusState(page)).toMatchObject({ inProfile: true, visible: true })
  await expect(toolsTab).toBeFocused()
  const focusedToolsTab = await toolsTab.evaluateHandle((element) => element)
  await reconnect()
  expect(
    await toolsTab.evaluate(
      (element, original) => element === original && element === document.activeElement,
      focusedToolsTab,
    ),
  ).toBe(true)
  await focusedToolsTab.dispose()
  const capabilities = await focusState(page)
  await info.attach("agents-keyboard-focus", {
    body: JSON.stringify({ opened, returned, configured, capabilities }, null, 2),
    contentType: "application/json",
  })
  await page.screenshot({ path: info.outputPath("agents-capabilities-focus.png") })
})

test("directional icons follow the actual Arabic reading direction", async ({ page }, info) => {
  await page.setViewportSize({ width: 560, height: 760 })
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await setup(page, { scheme: "light", models: true, roster: nativeAgents })
  await page.addInitScript(() => {
    localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale: "ar" }))
  })
  await page.goto("/orchestra/agents")
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl")
  await expect(card(page, "Backend specialist")).toBeVisible()
  const compactRow = card(page, "Backend specialist").getByRole("link")
  await expect(compactRow).toHaveCSS("padding-top", "10px")
  await expect(compactRow).toHaveCSS("padding-bottom", "10px")
  await expect(compactRow.locator(".agent-avatar")).toHaveCSS("width", "40px")
  await expect(compactRow.locator(".agent-desc")).toHaveAttribute("dir", "auto")
  await expect(compactRow.locator(".agent-desc")).toHaveCSS("direction", "ltr")
  await page.keyboard.press("Tab")
  await compactRow.focus()
  await expect(page.locator(".agents-roster")).toHaveCSS("mask-image", "none")
  const rosterChevron = await card(page, "Backend specialist").locator(".agent-row-title svg").evaluate((element) => ({
    direction: getComputedStyle(element).direction,
    matrix: (element as SVGGraphicsElement).getScreenCTM()?.a,
    path: element.querySelector("path")?.getAttribute("d"),
  }))
  await page.screenshot({ path: info.outputPath("agents-rtl-directory.png") })
  await openAgent(page, "Backend specialist", true, "backend")
  const back = screen(page).getByRole("button", { name: "Agents", exact: true })
  await expect(back).toBeEnabled()
  const backArrow = await back.locator("svg").evaluate((element) => ({
    direction: getComputedStyle(element).direction,
    matrix: (element as SVGGraphicsElement).getScreenCTM()?.a,
    path: element.querySelector("path")?.getAttribute("d"),
  }))
  await info.attach("agents-rtl-icons", {
    body: JSON.stringify({ rosterChevron, backArrow }, null, 2),
    contentType: "application/json",
  })
  await page.screenshot({ path: info.outputPath("agents-rtl-profile.png") })
  expect(rosterChevron.direction).toBe("rtl")
  expect(backArrow.direction).toBe("rtl")
  expect(rosterChevron.matrix, "The forward chevron must mirror its LTR direction").toBeLessThan(0)
  expect(backArrow.matrix, "The back arrow must mirror its LTR direction").toBeLessThan(0)
})

async function outlineGeometry(locator: Locator) {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element)
    const box = element.getBoundingClientRect()
    const width = Number.parseFloat(style.outlineWidth)
    const extent = Math.max(0, width + Number.parseFloat(style.outlineOffset))
    const ancestors: Element[] = []
    for (let parent = element.parentElement; parent; parent = parent.parentElement) ancestors.push(parent)
    const clipped = ancestors.flatMap((parent) => {
      const overflow = getComputedStyle(parent)
      const boundary = parent.getBoundingClientRect()
      const left = boundary.left + parent.clientLeft
      const top = boundary.top + parent.clientTop
      const right = left + parent.clientWidth
      const bottom = top + parent.clientHeight
      const x = overflow.overflowX !== "visible" && (box.left - extent < left - 0.5 || box.right + extent > right + 0.5)
      const y = overflow.overflowY !== "visible" && (box.top - extent < top - 0.5 || box.bottom + extent > bottom + 0.5)
      return x || y ? [{ role: parent.getAttribute("role"), class: parent.getAttribute("class"), x, y }] : []
    })
    return {
      focusVisible: element.matches(":focus-visible"),
      width,
      style: style.outlineStyle,
      offset: style.outlineOffset,
      clipped,
    }
  })
}

async function focusState(page: Page) {
  return page.evaluate(() => {
    const element = document.activeElement
    return {
      tag: element?.tagName,
      id: element?.id,
      inProfile: !!element?.closest(".agent-screen"),
      inRoster: !!element?.closest(".agents-roster"),
      visible: element instanceof HTMLElement && element.checkVisibility({ checkVisibilityCSS: true }),
    }
  })
}
