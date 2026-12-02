import { base64Encode } from "@orchestra/core/util/encode"
import { expect, test, type Locator } from "@playwright/test"
import { expectSessionTitle } from "../utils/waits"
import { nativeAgents, openAgent, openAgents, screen, setup } from "./chapter-agents.fixture"
import { expandAdvanced } from "./compact-navigation.fixture"
import {
  build,
  config,
  directory,
  maestro,
  sessionID,
  setupGovernance,
  title,
  workMessages,
} from "./governance.fixture"

test.use({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" })

for (const scheme of ["dark", "light"] as const) {
  test(`${scheme}: Maestro discovery follows the chapter kit and retains its short-viewport actions`, async ({
    page,
  }) => {
    await setupGovernance(page, { scheme, agents: [build, maestro], config, messages: [], selected: true })
    await page.goto("/")
    await expandAdvanced(page)
    await page
      .locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Maestro", exact: true })
      .click()
    const entry = page.getByRole("region", { name: "Maestro", exact: true })
    const search = entry.getByRole("searchbox", { name: "Search conversations…", exact: true })
    await expect(search).toBeEditable()
    await expect(entry.getByRole("button", { name: new RegExp(`^${title}`) })).toBeVisible()
    await expect(entry.locator(".mx-eyebrow")).toHaveCount(1)
    await expectTokens(entry.getByRole("heading", { name: "Maestro", level: 1, exact: true }), {
      "font-size": "var(--orchestra-font-size-4xl)",
    })
    await expect(entry).toHaveCSS("font-optical-sizing", "none")
    const panel = entry.locator(".maestro-entry-workspace")
    await expectTokens(panel, {
      "border-radius": "var(--orchestra-radius-lg)",
      "box-shadow": "var(--mx-highlight), var(--mx-card-shadow)",
    })
    const geometry = await entry.evaluate((element) => {
      const root = element.getBoundingClientRect()
      const column = element.querySelector(".maestro-entry-inner")!.getBoundingClientRect()
      const heading = element.querySelector(".maestro-entry-heading")!.getBoundingClientRect()
      const panel = element.querySelector(".maestro-entry-workspace")!.getBoundingClientRect()
      return {
        width: column.width,
        centered: Math.abs(column.left - root.left - (root.right - column.right)),
        left: Math.abs(heading.left - panel.left),
        right: Math.abs(heading.right - panel.right),
      }
    })
    expect(geometry.width).toBe(1020)
    expect(geometry.centered).toBeLessThanOrEqual(1)
    expect(geometry.left).toBeLessThanOrEqual(1)
    expect(geometry.right).toBeLessThanOrEqual(1)
    await expect(entry.locator(".maestro-entry-footer")).toHaveCSS("border-top-width", "0px")
    await expect(entry.locator(".maestro-entry-footer")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
    const primary = entry.getByRole("button", { name: "Start a conversation", exact: true })
    await expectTokens(primary, { "border-radius": "var(--orchestra-radius-sm)" })
    await expect(primary).toHaveCSS("min-height", "30px")
    await expectPrimaryIcon(primary)
    await page.screenshot({ path: test.info().outputPath(`maestro-design-entry-${scheme}-desktop.png`) })
    await page.setViewportSize({ width: 560, height: 480 })
    await expect(primary).toBeInViewport({ ratio: 1 })
    await expect(search).toBeInViewport({ ratio: 1 })
    await expect(entry.getByRole("button", { name: "Configure agents", exact: true })).toBeInViewport({ ratio: 1 })
    await expect.poll(() => entry.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: test.info().outputPath(`maestro-design-entry-${scheme}-short.png`) })
  })

  test(`${scheme}: Maestro readers share aligned gutters, control contrast and the floating material`, async ({
    page,
  }) => {
    await setupGovernance(page, { scheme, agents: [build, maestro], config, messages: workMessages() })
    await page.goto(`/${base64Encode(directory)}/session/${sessionID}`)
    await expectSessionTitle(page, title)
    await expandAdvanced(page)
    await page
      .locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Maestro", exact: true })
      .click()
    const workspace = page.getByRole("region", { name: "Maestro", exact: true })
    const list = workspace.getByRole("navigation", { name: "Work in this conversation", exact: true })
    const selected = list.getByRole("button", { name: /^Map the decision sources/ })
    await selected.click()
    await expect(workspace.locator(".maestro-work-output")).toContainText(
      "The decision is recorded against the exact plan revision.",
    )
    await expect(workspace).toHaveCSS("font-optical-sizing", "none")
    const panel = workspace.locator(".maestro-workspace-panel")
    await expectTokens(panel, {
      "border-radius": "var(--orchestra-radius-lg)",
      "box-shadow": "var(--mx-highlight), var(--mx-card-shadow)",
    })
    await expect(workspace.locator(".orchestra-governance-tabs")).toHaveCSS("padding-left", "20px")
    await expect(workspace.locator(".maestro-record-list h3")).toHaveCSS("padding-left", "20px")
    const reader = workspace.getByRole("region", { name: "Map the decision sources", exact: true })
    await expect(reader).toHaveCSS("padding-left", "20px")
    await expect(reader).toHaveCSS("padding-right", "20px")
    await expect(reader).not.toHaveCSS("mask-image", "none")
    await expect(list.getByRole("list")).not.toHaveCSS("mask-image", "none")
    const geometry = await workspace.evaluate((element) => {
      const heading = element.querySelector(".maestro-workspace-heading")!.getBoundingClientRect()
      const panel = element.querySelector(".maestro-workspace-panel")!.getBoundingClientRect()
      const reader = element.querySelector(".orchestra-governance-scroll")!.getBoundingClientRect()
      const record = element.querySelector(".maestro-work-record")!.getBoundingClientRect()
      return {
        headingLeft: Math.abs(heading.left - panel.left),
        headingRight: Math.abs(heading.right - panel.right),
        readerGutters: Math.abs(record.left - reader.left - (reader.right - record.right)),
      }
    })
    expect(geometry.headingLeft).toBeLessThanOrEqual(1)
    expect(geometry.headingRight).toBeLessThanOrEqual(1)
    expect(geometry.readerGutters).toBeLessThanOrEqual(1)
    const primary = workspace.getByRole("button", { name: "Back to chat", exact: true })
    await expectTokens(primary, { "border-radius": "var(--orchestra-radius-sm)" })
    await expectPrimaryIcon(primary)
    await workspace.getByRole("button", { name: "Session details", exact: true }).click()
    const popover = workspace.locator(".maestro-session-popover")
    await expect(popover.locator(".orchestra-governance-facts")).toContainText(directory)
    await expect(popover).toHaveCSS("opacity", "1")
    await expectTokens(popover, {
      "background-image": "var(--orchestra-grain), var(--orchestra-float-background)",
      "backdrop-filter": "var(--orchestra-float-filter)",
      "border-radius": "var(--orchestra-radius-md)",
    })
    await page.screenshot({ path: test.info().outputPath(`maestro-design-popover-${scheme}.png`) })
    await page.keyboard.press("Escape")
    await expect(popover).toHaveCount(0)
    // Reach the selected row through keyboard navigation so :focus-visible is exercised.
    // Its inset ring must remain inside the list's clipping boundary, including on the first row.
    await selected.press("Tab")
    await page.keyboard.press("Shift+Tab")
    await expect(selected).toBeFocused()
    await expect(selected).toHaveCSS("outline-style", "solid")
    await expect(selected).toHaveCSS("outline-width", "2px")
    await expect(selected).toHaveCSS("outline-offset", "-3px")
    await expectTokens(selected, { "outline-color": "var(--mx-blue)" })
    await page.screenshot({ path: test.info().outputPath(`maestro-design-work-${scheme}-desktop.png`) })
    await page.setViewportSize({ width: 390, height: 560 })
    await expect(workspace.getByRole("button", { name: "Back to list", exact: true })).toBeInViewport()
    await expect(primary).toBeInViewport({ ratio: 1 })
    for (const name of ["Work", "Plan", "Reviews", "Decisions"]) {
      await expect(workspace.getByRole("tab", { name, exact: true })).toBeInViewport({ ratio: 1 })
    }
    await expectPrimaryIcon(primary)
    await expect(reader).not.toHaveCSS("mask-image", "none")
    await expect.poll(() => workspace.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: test.info().outputPath(`maestro-design-work-${scheme}-compact.png`) })
  })

  test(`${scheme}: Agents retain the shared shadow and align compact profile columns`, async ({ page }) => {
    await setup(page, { scheme, models: true, roster: nativeAgents })
    await openAgents(page)
    await expect(screen(page).getByRole("heading", { name: "Maestro", level: 2, exact: true })).toBeVisible()
    await expectTokens(page.locator(".agents-workspace"), {
      "box-shadow": "var(--mx-highlight), var(--mx-card-shadow)",
    })
    await openAgent(page, "Backend specialist", true, "backend")
    await page.setViewportSize({ width: 560, height: 760 })
    await expect(screen(page).locator(".agent-profile-description")).toBeVisible()
    const pane = page.locator(".agents-detail-pane")
    await expect(pane).toHaveCSS("padding-left", "20px")
    await expect(pane).toHaveCSS("padding-right", "20px")
    await expect(screen(page).locator(".agent-tabs")).toHaveCSS("column-gap", "20px")
    const columns = await screen(page).evaluate((element) => {
      const groups = [".agent-facts", ".agent-capability-links"].map((selector) => {
        const group = element.querySelector(selector)!
        const cells = [...group.children].filter((child) => getComputedStyle(child).display !== "none")
        return cells.slice(0, 2).map((child) => {
          const box = child.getBoundingClientRect()
          return { left: box.left, right: box.right, width: box.width }
        })
      })
      return {
        counts: groups.map((group) => group.length),
        widths: groups.map((group) => Math.abs(group[0].width - group[1].width)),
        left: Math.abs(groups[0][0].left - groups[1][0].left),
        right: Math.abs(groups[0][1].right - groups[1][1].right),
        middle: Math.abs(groups[0][1].left - groups[1][1].left),
      }
    })
    expect(columns.counts).toEqual([2, 2])
    for (const difference of [...columns.widths, columns.left, columns.right, columns.middle]) {
      expect(difference).toBeLessThanOrEqual(1)
    }
    await expect.poll(() => pane.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: test.info().outputPath(`agents-design-profile-${scheme}-compact.png`) })
  })
}

// Resolve the shared design tokens in the element's actual theme scope. The probe has no box and
// supplies only a CSS value oracle; the rendered production element remains the object under test.
async function expectTokens(locator: Locator, properties: Record<string, string>) {
  await expect
    .poll(() =>
      locator.evaluate((element, properties) => {
        const probe = document.createElement("span")
        probe.style.display = "none"
        for (const [property, value] of Object.entries(properties)) probe.style.setProperty(property, value)
        element.append(probe)
        const actual = getComputedStyle(element)
        const expected = getComputedStyle(probe)
        const differences = Object.keys(properties).flatMap((property) =>
          actual.getPropertyValue(property) === expected.getPropertyValue(property)
            ? []
            : [
                {
                  property,
                  actual: actual.getPropertyValue(property),
                  expected: expected.getPropertyValue(property),
                },
              ],
        )
        probe.remove()
        return differences
      }, properties),
    )
    .toEqual([])
}

async function expectPrimaryIcon(button: Locator) {
  await expect(button.locator('[data-component="icon"]')).toHaveCount(1)
  await expect(button).toHaveCSS("opacity", "1")
  await expect
    .poll(() =>
      button.evaluate(
        (element) =>
          getComputedStyle(element).color === getComputedStyle(element.querySelector('[data-component="icon"]')!).color,
      ),
    )
    .toBe(true)
  // These two sprite symbols stroke currentColor. Their primary buttons have a solid fill,
  // so contrast uses the actual resolved icon color and button fill, without wallpaper estimates.
  const contrast = await button.evaluate((element) => {
    const color = (value: string) => value.match(/[\d.]+/g)!.map(Number)
    const luminance = (rgb: number[]) =>
      rgb.slice(0, 3).reduce((sum, value, index) => {
        const channel = value / 255
        return (
          sum +
          (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][index]
        )
      }, 0)
    const foreground = color(getComputedStyle(element.querySelector('[data-component="icon"]')!).color)
    const background = color(getComputedStyle(element).backgroundColor)
    const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
    return { alpha: background[3] ?? 1, ratio: (values[0] + 0.05) / (values[1] + 0.05) }
  })
  expect(contrast.alpha).toBe(1)
  expect(contrast.ratio).toBeGreaterThanOrEqual(3)
}
