import { expect, test, type Page } from "@playwright/test"
import {
  configuration,
  directory,
  openAgent,
  openAgents,
  saveChanges,
  screen,
  serverA,
  tab,
} from "./chapter-agents.fixture"
import { capabilityDetail, setupCapabilities } from "./capability-catalog.fixture"

test.use({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" })

const tools = (page: Page) => screen(page).locator(".agent-tools-browser")
const toolkit = (page: Page) => screen(page).locator(".agent-toolkit-browser")

async function openCapabilities(page: Page) {
  await openAgents(page)
  await openAgent(page, "Backend specialist", true, "backend")
  await tab(page, "Capabilities").click()
  await expect(tools(page).locator("[data-tool-name]")).toHaveCount(capabilityDetail.tools.length)
}

test("tool search includes the full description and disclosure preserves keyboard focus", async ({ page }) => {
  const mock = await setupCapabilities(page)
  await openCapabilities(page)
  const read = tools(page).locator('[data-tool-name="read"]')
  const opener = read.locator("summary")
  await opener.focus()
  await page.keyboard.press("Enter")
  await expect(opener).toBeFocused()
  await expect(read.locator("details")).toHaveAttribute("open", "")
  await expect(read.locator(".agent-resource-description")).toHaveText(capabilityDetail.tools[0].description)

  const search = tools(page).getByRole("searchbox", { name: "Search tools", exact: true })
  await search.fill("retained range")
  await expect(tools(page).locator("[data-tool-name]")).toHaveCount(1)
  await expect(read).toBeVisible()
  await expect(tools(page).getByRole("status")).toHaveText("1 of 14 shown")
  await tab(page, "Toolkit").click()
  await expect(tools(page)).toBeHidden()
  await tab(page, "Tools").click()
  await expect(search).toHaveValue("retained range")
  await expect(read.locator("details")).toHaveAttribute("open", "")
  await tools(page).getByRole("button", { name: "Clear search", exact: true }).click()
  await expect(search).toBeFocused()
  await expect(search).toHaveValue("")
  await expect(tools(page).locator("[data-tool-name]")).toHaveCount(capabilityDetail.tools.length)
  await opener.focus()
  await page.keyboard.press("Enter")
  await expect(read.locator(".agent-resource-description")).toBeHidden()
  expect(mock.writes).toEqual([])
})

test("RTL tool disclosure mirrors the closed chevron and points down when expanded", async ({ page }, info) => {
  await setupCapabilities(page)
  await page.addInitScript(() => {
    localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale: "ar" }))
  })
  // Use stable chapter routes and capability positions, not English labels in an Arabic UI.
  await page.goto("/orchestra/agents/backend")
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl")
  const profile = screen(page)
  const capabilityTab = profile.locator("#agent-tab-capabilities")
  await expect(capabilityTab).toBeVisible()
  await capabilityTab.click()
  await expect(capabilityTab).toHaveAttribute("aria-selected", "true")
  await profile.locator("#agent-capability-tools").click()
  const opener = tools(page).locator('[data-tool-name="read"] summary')
  await expect(opener).toBeVisible()
  const chevron = opener.locator(".agent-resource-disclosure")
  const direction = () => chevron.evaluate((element) => {
    const matrix = (element as SVGGraphicsElement).getScreenCTM()
    return { a: matrix?.a ?? 0, b: matrix?.b ?? 0 }
  })
  await expect.poll(async () => (await direction()).a).toBeLessThan(0)
  await opener.focus()
  await opener.press("Enter")
  await expect(opener).toBeFocused()
  await expect(opener.locator("..")).toHaveAttribute("open", "")
  await expect.poll(async () => (await direction()).b).toBeGreaterThan(0)
  await page.screenshot({ path: info.outputPath("rtl-tool-open.png") })
  await opener.press("Enter")
  await expect.poll(async () => (await direction()).a).toBeLessThan(0)
})

test("Toolkit keeps observed installation states and composes role and metadata filters", async ({ page }) => {
  const mock = await setupCapabilities(page)
  await openCapabilities(page)
  await tab(page, "Toolkit").click()
  for (const [id, status, label] of [
    ["schema-check", "ready", "Ready"],
    ["source-index", "absent", "Not installed"],
    ["fixture-generator", "fetching", "Installing"],
    ["compatibility-oracle", "failed", "Failed"],
    ["platform-check", "unsupported", "Unsupported here"],
  ] as const) {
    const badge = toolkit(page).locator(`[data-engine-id="${id}"] .agent-engine-status`)
    await expect(badge).toHaveAttribute("data-status", status)
    await expect(badge).toHaveText(label)
  }
  const source = toolkit(page).getByRole("link", { name: "Open the upstream project for schema-check", exact: true })
  await expect(source).toHaveAttribute("href", "https://example.com/schema-check")
  await expect(source).toHaveAttribute("rel", "noopener noreferrer")
  const filters = toolkit(page).getByRole("group", { name: "Filter engines by role", exact: true })
  await filters.getByRole("button", { name: "Check", exact: true }).click()
  await expect(toolkit(page).locator("[data-engine-id]")).toHaveCount(2)
  const search = toolkit(page).getByRole("searchbox", { name: "Search toolkit", exact: true })
  await search.fill("Apache-2.0")
  await expect(toolkit(page).getByText("No items match your search.", { exact: true })).toBeVisible()
  await expect(toolkit(page).locator("[data-engine-id]")).toHaveCount(0)
  await filters.getByRole("button", { name: "All roles", exact: true }).click()
  await expect(toolkit(page).locator("[data-engine-id]")).toHaveCount(1)
  await expect(toolkit(page).locator('[data-engine-id="source-index"]')).toBeVisible()
  await toolkit(page).getByRole("button", { name: "Clear filters", exact: true }).click()
  await expect(search).toBeFocused()
  await expect(search).toHaveValue("")
  await expect(filters.getByRole("button", { name: "All roles", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(toolkit(page).locator("[data-engine-id]")).toHaveCount(5)
  expect(mock.writes).toEqual([])
})

test("a failed refresh preserves the catalog and a removed selected role stays visible after retry", async ({
  page,
}) => {
  const mock = await setupCapabilities(page)
  const response = { fail: false, engines: capabilityDetail.engines }
  await page.route(
    (url) => url.origin === serverA && url.pathname === "/api/agent/backend/detail",
    async (route) => {
      await route.fulfill({
        status: response.fail ? 500 : 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify(
          response.fail
            ? { message: "The catalog could not be refreshed." }
            : { location: { directory }, data: { ...capabilityDetail, engines: response.engines } },
        ),
      })
    },
  )
  await openCapabilities(page)
  await configuration(page)
  await screen(page).getByLabel("Description", { exact: true }).fill("Updated project responsibility")
  await tab(page, "Capabilities").click()
  await tab(page, "Toolkit").click()
  const filters = toolkit(page).getByRole("group", { name: "Filter engines by role", exact: true })
  const check = filters.getByRole("button", { name: "Check", exact: true })
  await check.click()
  await expect(toolkit(page).getByRole("status")).toHaveText("2 of 5 shown")

  response.fail = true
  // Saving refreshes the detail query while this agent's Toolkit stays mounted.
  await saveChanges(page)
  await expect(toolkit(page).getByRole("alert")).toContainText(
    "The catalog could not be refreshed. The last loaded items are shown.",
  )
  await expect(toolkit(page).locator("[data-engine-id]")).toHaveCount(2)
  await expect(check).toHaveAttribute("aria-pressed", "true")

  response.fail = false
  response.engines = capabilityDetail.engines.filter((engine) => engine.role !== "check")
  await toolkit(page).getByRole("button", { name: "Retry", exact: true }).click()
  await expect(toolkit(page).getByRole("alert")).toHaveCount(0)
  await expect(check).toBeVisible()
  await expect(check).toHaveAttribute("aria-pressed", "true")
  await expect(toolkit(page).getByText("0 of 3 shown", { exact: true })).toBeVisible()
  await expect(toolkit(page).locator("[data-engine-id]")).toHaveCount(0)
  await toolkit(page).getByRole("button", { name: "Clear filters", exact: true }).click()
  await expect(toolkit(page).getByRole("searchbox", { name: "Search toolkit", exact: true })).toBeFocused()
  await expect(filters.getByRole("button", { name: "All roles", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(check).toHaveCount(0)
  await expect(toolkit(page).getByRole("status")).toHaveText("3 of 3 shown")
  await expect(toolkit(page).locator("[data-engine-id]")).toHaveCount(3)
  expect(mock.writes).toHaveLength(1)
  expect(mock.writes[0]?.body.description).toBe("Updated project responsibility")
})

for (const scheme of ["dark", "light"] as const) {
  for (const size of ["desktop", "compact"] as const) {
    test(`${scheme} ${size}: Tools and Toolkit retain readable cards and complete descriptions`, async ({
      page,
    }, info) => {
      await page.setViewportSize(size === "desktop" ? { width: 1400, height: 900 } : { width: 560, height: 760 })
      await setupCapabilities(page, scheme)
      await openCapabilities(page)
      await page.evaluate(async () => {
        await document.fonts.ready
      })
      await expect
        .poll(() => tools(page).evaluate((element) => element.scrollWidth <= element.clientWidth + 1))
        .toBe(true)
      const bash = tools(page).locator('[data-tool-name="bash"]')
      if (size === "compact") {
        await expect(bash.locator("summary")).toHaveCSS("min-height", "78px")
        await expect(bash.locator("summary")).toHaveCSS("padding-top", "14px")
        await expect(bash.locator("summary")).toHaveCSS("align-items", "center")
        await expect.poll(() => bash.locator("summary").evaluate((el) => {
          const box = el.getBoundingClientRect()
          const title = el.querySelector(".agent-resource-name")!.getBoundingClientRect()
          const preview = el.querySelector(".agent-resource-preview")!.getBoundingClientRect()
          return box.height >= 78 && box.height < 112 &&
            title.top >= box.top && preview.bottom <= box.bottom
        })).toBe(true)
        await expect.poll(() => screen(page).locator("#agent-panel").evaluate((panel) => {
          const tabs = panel.querySelector(".agent-capability-tabs")!.getBoundingClientRect()
          const content = panel.querySelector("#agent-capability-panel")!.getBoundingClientRect()
          return content.top - tabs.bottom
        })).toBe(16)
      }
      await page.screenshot({ path: info.outputPath(`after-tools-${scheme}-${size}.png`), animations: "disabled" })
      await bash.locator("summary").click()
      await expect(bash.locator(".agent-resource-description")).toHaveText(capabilityDetail.tools[2].description)
      await expect
        .poll(() => tools(page).evaluate((element) => element.scrollWidth <= element.clientWidth + 1))
        .toBe(true)
      await page.screenshot({
        path: info.outputPath(`after-tools-description-${scheme}-${size}.png`),
        animations: "disabled",
      })

      await tab(page, "Toolkit").click()
      await expect(toolkit(page).locator("[data-engine-id]")).toHaveCount(5)
      if (size === "compact") {
        await expect(toolkit(page).locator(".agent-engine-card").first()).toHaveCSS("padding-top", "16px")
      }
      await expect
        .poll(() => toolkit(page).evaluate((element) => element.scrollWidth <= element.clientWidth + 1))
        .toBe(true)
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      await page.screenshot({ path: info.outputPath(`after-toolkit-${scheme}-${size}.png`), animations: "disabled" })
    })
  }
}
