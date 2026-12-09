import { expect, test } from "@playwright/test"
import type { ServerInboxListOutput } from "@orchestra/client"
import { setupCompactNavigation } from "./compact-navigation.fixture"

test.use({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" })

for (const locale of ["en", "ar"] as const) {
  test(`Inbox ${locale}: long sender identity, mixed-direction reading and confirmation remain contained`, async ({ page }) => {
    const actor = locale === "ar" ? "sender-" + "long-address-".repeat(20) + "@example.test" : "مرسل " + "اختبار".repeat(35)
    const snippet = locale === "ar" ? "Review the recorded evidence." : "راجع الأدلة المسجلة."
    const thread = "thread-" + "long-reference-".repeat(18)
    const item: ServerInboxListOutput["data"][number] = {
      id: "inbox-visual-fixture",
      externalId: "synthetic-mail",
      source: "mail",
      actor,
      snippet,
      threadId: thread,
      reply: true,
      waiting: true,
    }
    const writes: string[] = []
    await setupCompactNavigation(page, { locale, scheme: locale === "ar" ? "dark" : "light", selected: true })
    await page.route(/\/api\/inbox(?:\/|\?|$)/, (route) => {
      const request = route.request()
      if (request.method() !== "GET") {
        writes.push(request.url())
        return route.fulfill({ status: 400, json: { name: "UnexpectedWrite" }, headers: { "access-control-allow-origin": "*" } })
      }
      if (new URL(request.url()).pathname !== "/api/inbox") return route.fallback()
      return route.fulfill({
        json: { location: { directory: "/work/compact-navigation", project: { id: "compact-project", directory: "/work/compact-navigation" } }, data: [item] },
        headers: { "access-control-allow-origin": "*" },
      })
    })
    await page.goto("/")
    await page.locator('[data-component="orchestra-sidebar"]').getByRole("button", { name: "Inbox", exact: true }).click()
    const inbox = page.locator(".inbox-page")
    const row = inbox.locator(".inbox-row")
    const sender = row.locator(".inbox-row-actor")
    const direction = locale === "ar" ? "ltr" : "rtl"
    await expect(row).toHaveCount(1)
    await expect(sender).toHaveAttribute("title", actor)
    await expect(sender.locator("bdi")).toHaveCSS("direction", direction)
    await expect(row.locator(".inbox-row-preview bdi")).toHaveText(snippet)
    await page.setViewportSize({ width: 390, height: 900 })
    await expect(row).toBeVisible()
    const search = inbox.locator(".inbox-search input")
    await expect.poll(() => search.evaluate((element) => element.clientWidth)).toBeGreaterThanOrEqual(112)
    await search.fill(snippet)
    await expect(row).toHaveCount(1)
    await search.clear()
    await expect.poll(() => row.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await expect.poll(() => sender.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true)
    await row.click()
    const detail = inbox.locator(".inbox-item")
    await expect(detail).toBeVisible()
    await expect(detail.locator(".inbox-person h2 bdi")).toHaveText(actor)
    await expect(detail.locator(".inbox-message bdi")).toHaveText(snippet)
    await expect(detail.locator(".inbox-message bdi")).toHaveCSS("direction", direction)
    await detail.locator(".inbox-button.primary").click()
    const draft = "Draft only — لا ترسل"
    await detail.locator("textarea").fill(draft)
    await detail.locator(".inbox-composer .inbox-button.primary").click()
    const confirmation = detail.locator(".inbox-confirmation")
    await expect(confirmation.locator("dd")).toHaveText([actor, thread])
    await expect(confirmation.locator(".inbox-confirm-text")).toHaveText(draft)
    await expect.poll(() => confirmation.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    expect(writes).toEqual([])
    await page.screenshot({ path: test.info().outputPath(`inbox-confirmation-${locale}-390.png`), animations: "disabled" })
  })
}
