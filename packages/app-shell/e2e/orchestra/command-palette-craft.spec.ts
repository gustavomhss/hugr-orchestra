import { expect, test } from "@playwright/test"
import { expandAdvanced, setupCompactNavigation } from "./compact-navigation.fixture"

test.use({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" })

for (const scheme of ["dark", "light"] as const) {
  test(`Command palette preserves result identity and compact reading in ${scheme}`, async ({ page }, info) => {
    const title = "Palette witness: review the complete integration and acceptance criteria"
    const project = "Engineering workspace for integration and compatibility verification across all maintained packages"
    const now = Date.now()
    await setupCompactNavigation(page, {
      selected: true,
      scheme,
      projectName: project,
      sessions: [{
        id: "session_palette_craft",
        projectID: "compact-project",
        directory: "/work/compact-navigation",
        title,
        agent: "maestro",
        model: { id: "fixture-model", providerID: "fixture" },
        time: { created: now - 7_200_000, updated: now - 3_600_000 },
      }],
    })
    await page.goto("/")
    await expandAdvanced(page)
    const trigger = page.locator('[data-component="orchestra-sidebar"]').getByRole("button", { name: "Search", exact: true })
    await expect(trigger).toBeEnabled()
    await trigger.click()
    const palette = page.locator(".command-palette-v2")
    const search = palette.getByRole("combobox")
    await expect(search).toBeFocused()
    await search.fill("Palette witness")
    const result = palette.getByRole("option").filter({ hasText: title })
    await expect(result).toBeVisible()
    const name = result.locator(".command-palette-v2-title")
    const description = result.locator(".command-palette-v2-description")
    await expect(name).toHaveAttribute("title", title)
    await expect(description).toHaveAttribute("title", project)
    await expect.poll(() => result.evaluate((element) => {
      const title = element.querySelector(".command-palette-v2-title")!.getBoundingClientRect()
      const description = element.querySelector(".command-palette-v2-description")!.getBoundingClientRect()
      const group = element.querySelector(".command-palette-v2-row-text")!.getBoundingClientRect()
      return title.width > 0 && description.width > 0 && description.width <= group.width * 0.42 + 1 &&
        title.right <= description.left + 1
    })).toBe(true)
    await page.screenshot({ path: info.outputPath("palette-desktop.png") })
    await page.setViewportSize({ width: 390, height: 740 })
    await expect(result.locator(".command-palette-v2-row-text")).toHaveCSS("flex-direction", "column")
    await expect(name).toHaveCSS("-webkit-line-clamp", "2")
    await expect(name).toHaveCSS("white-space", "normal")
    await expect.poll(() => name.evaluate((element) => element.getBoundingClientRect().height)).toBe(32)
    await expect.poll(() => result.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      const title = element.querySelector(".command-palette-v2-title")!.getBoundingClientRect()
      const description = element.querySelector(".command-palette-v2-description")!.getBoundingClientRect()
      return bounds.width > 0 && title.width > 0 && description.width > 0 &&
        title.bottom <= description.top + 1 && title.right <= bounds.right + 1 &&
        description.right <= bounds.right + 1
    })).toBe(true)
    await expect(search).toBeFocused()
    await expect(search).toHaveAttribute("aria-activedescendant", await result.getAttribute("id") ?? "")
    await page.screenshot({ path: info.outputPath("palette-compact.png") })
    await search.press("Escape")
    await expect(palette).toHaveCount(0)
  })
}
