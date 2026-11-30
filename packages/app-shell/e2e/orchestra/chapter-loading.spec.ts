import { expect, test } from "@playwright/test"
import { setup } from "./chapter-schedule.fixture"
import { expandAdvanced } from "./compact-navigation.fixture"

for (const entry of ["direct", "sidebar"] as const) {
  test(`${entry}: a held chapter chunk announces loading without blocking the shell`, async ({ page }) => {
    await setup(page)
    const held = Promise.withResolvers<void>()
    const started = Promise.withResolvers<void>()
    await page.route(/\/assets\/schedule-[^/]+\.js(?:\?.*)?$/, async (route) => {
      started.resolve()
      await held.promise
      await route.continue()
    })
    if (entry === "direct") await page.goto("/orchestra/schedule", { waitUntil: "domcontentloaded" })
    if (entry === "sidebar") {
      await page.goto("/", { waitUntil: "domcontentloaded" })
      await expandAdvanced(page)
      await page
        .locator('[data-component="orchestra-sidebar"]')
        .getByRole("button", { name: "Schedule", exact: true })
        .click()
    }
    await started.promise
    const loading = page.locator('[data-slot="orchestra-chapter-loading"][data-chapter="schedule"]')
    await expect(loading.getByRole("status")).toHaveText("Loading this page…")
    await expect(page).toHaveURL(/\/orchestra\/schedule$/)
    await expect(page.locator('[data-component="orchestra-sidebar"]')).toBeVisible()
    held.resolve()
    await expect(page.locator('[data-mx-page="orchestra-schedule"]')).toBeVisible()
    await expect(loading).toHaveCount(0)
  })
}
