import { expect, test } from "@playwright/test"
import { resolve } from "node:path"

const fixture = resolve(import.meta.dirname, "segmented-direction.fixture.ts")
const fixtureURL = "/@fs/" + fixture.replaceAll("\\", "/").replace(/^\//, "")

for (const direction of ["ltr", "rtl"] as const) {
  test(`segmented controls move in ${direction} visual order without selecting disabled items`, { tag: "@source-fixture" }, async ({ page }) => {
    await page.route("**/segmented-direction", async (route) => {
      await route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html dir="${direction}"><head><meta charset="utf-8"></head><body><div id="root"></div><script type="module" src="${fixtureURL}"></script></body></html>`,
      })
    })
    await page.goto("/segmented-direction")
    const group = page.getByRole("group", { name: "Reading mode" })
    const first = group.getByRole("button", { name: "List" })
    const disabled = group.getByRole("button", { name: "Grid" })
    const last = group.getByRole("button", { name: "Board" })
    await expect(disabled).toBeDisabled()
    await first.focus()
    await first.press(direction === "rtl" ? "ArrowLeft" : "ArrowRight")
    await expect(last).toBeFocused()
    await expect(first).toHaveAttribute("aria-pressed", "true")
    await expect(last).toHaveAttribute("aria-pressed", "false")
    await last.press("Space")
    await expect(last).toHaveAttribute("aria-pressed", "true")
    await last.press(direction === "rtl" ? "ArrowRight" : "ArrowLeft")
    await expect(first).toBeFocused()
    await first.press("End")
    await expect(last).toBeFocused()
    await last.press("Home")
    await expect(first).toBeFocused()
    await expect(last).toHaveAttribute("aria-pressed", "true")
  })
}
