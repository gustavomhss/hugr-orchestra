import { expect, test } from "@playwright/test"

test("desktop picker Tab moves focus unless a visible completion is accepted", async ({ page }) => {
  await page.route("**/fixture/list?**", (route) => {
    const directory = new URL(route.request().url()).searchParams.get("directory")
    return route.fulfill({ json: directory === "/" ? [{ path: "repo", type: "directory" }] : directory === "/repo" ? [{ path: "matched", type: "directory" }] : [] })
  })
  await page.goto("/e2e/regression/directory-recovery.fixture.html")
  const dialog = page.getByRole("dialog", { name: "Open project" })
  const input = dialog.getByRole("combobox")
  await expect(dialog.getByRole("button", { name: "Select folder", exact: true })).toBeEnabled()
  await input.focus()
  await input.press("Tab")
  await expect(dialog.getByRole("button", { name: "~", exact: true })).toBeFocused()
  await input.fill("/repo/zzzz")
  await expect(dialog.getByRole("option")).toHaveCount(0)
  await input.press("Tab")
  await expect(dialog.getByRole("button", { name: "~", exact: true })).toBeFocused()
  await input.fill("/repo/match")
  await expect(dialog.getByRole("option")).toHaveText("~/matched/")
  await input.press("Tab")
  await expect(input).toHaveValue("~/matched/")
  await expect(input).toBeFocused()
})

test("desktop picker preserves the complete path for clipped suggestions", async ({ page }) => {
  const longName = "matched-" + "integration-verification-".repeat(8) + "workspace"
  await page.setViewportSize({ width: 390, height: 740 })
  await page.route("**/fixture/list?**", (route) => {
    const directory = new URL(route.request().url()).searchParams.get("directory")
    return route.fulfill({ json: directory === "/" ? [{ path: "repo", type: "directory" }] : directory === "/repo" ? [{ path: longName, type: "directory" }] : [] })
  })
  await page.goto("/e2e/regression/directory-recovery.fixture.html")
  const dialog = page.getByRole("dialog", { name: "Open project" })
  const input = dialog.getByRole("combobox")
  await expect(dialog.getByRole("button", { name: "Select folder", exact: true })).toBeEnabled()
  await input.fill("/repo/match")
  const option = dialog.getByRole("option")
  await expect(option).toHaveText("~/" + longName + "/")
  await expect(option).toHaveAttribute("title", "/repo/" + longName)
  await expect(option.locator("bdi")).toHaveAttribute("dir", "auto")
  await expect.poll(() => option.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    const list = element.closest('[role="listbox"]')!.getBoundingClientRect()
    return bounds.width > 0 && bounds.left >= list.left - 1 && bounds.right <= list.right + 1 &&
      element.scrollWidth > element.clientWidth
  })).toBe(true)
  await input.press("Tab")
  await expect(input).toHaveValue("~/" + longName + "/")
  await expect(input).toBeFocused()
})
