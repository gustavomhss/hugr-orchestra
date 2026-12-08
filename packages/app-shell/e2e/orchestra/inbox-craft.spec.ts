import { expect, test, type Page } from "@playwright/test"
import type { ServerInboxListOutput } from "@orchestra/client"
import { setupCompactNavigation } from "./compact-navigation.fixture"

type Item = ServerInboxListOutput["data"][number]
const records: { source: Item["source"]; actor: string; snippet: string; reply: boolean; deepLink?: string }[] = [
  { source: "mail", actor: "Maya Chen", snippet: "The rollout checklist is complete. Can you review the remaining decision before we publish the release? I have included the recovery notes in the project.", reply: true },
  { source: "github", actor: "orchestra/runtime", snippet: "Review requested: preserve checkpoint identity during session recovery.", reply: true, deepLink: "https://example.test/reviews/184" },
  { source: "slack", actor: "Sofia Almeida", snippet: "The integration is ready for a second pair of eyes. Can we keep the current retry policy?", reply: true },
  { source: "linear", actor: "Platform engineering", snippet: "ENG-142 · Session recovery — acceptance criteria updated.", reply: true, deepLink: "https://example.test/issues/142" },
  { source: "teams", actor: "Avery Morgan", snippet: "I have a proposed agenda for our next release review.", reply: true },
  { source: "jira", actor: "API Platform", snippet: "API-248 · Confirm the behavior of canceled requests.", reply: true, deepLink: "https://example.test/issues/248" },
  { source: "discord", actor: "Runtime maintainers", snippet: "The newest build is available for verification.", reply: true },
  { source: "mail", actor: "Noah Williams", snippet: "Thanks for the clarification. I have updated the notes.", reply: true },
]
const items: Item[] = records.map((record, index) => ({
  ...record, id: `craft-${index}`, externalId: `synthetic-${index}`, threadId: `thread-${index}`, waiting: index < 7,
}))

async function openInbox(page: Page, scheme: "dark" | "light") {
  const writes: string[] = []
  await setupCompactNavigation(page, { selected: true, scheme })
  await page.route(/\/api\/inbox(?:\/|\?|$)/, (route) => {
    const request = route.request()
    if (request.method() !== "GET") {
      writes.push(request.url())
      return route.fulfill({ status: 400, json: { name: "UnexpectedWrite" }, headers: { "access-control-allow-origin": "*" } })
    }
    const path = new URL(request.url()).pathname
    const data = path === "/api/inbox" ? items
      : path === "/api/inbox/accounts" ? [{ source: "github", connected: true, state: "synced" }, { source: "jira", connected: true, state: "failed" }]
      : path === "/api/inbox/slack" ? { connected: false, state: "idle" }
      : path === "/api/inbox/feeds" ? []
      : undefined
    if (data === undefined) return route.fallback()
    return route.fulfill({
      json: { location: { directory: "/work/compact-navigation", project: { id: "compact-project", directory: "/work/compact-navigation" } }, data },
      headers: { "access-control-allow-origin": "*" },
    })
  })
  await page.goto("/")
  await page.locator('[data-component="orchestra-sidebar"]').getByRole("button", { name: "Inbox", exact: true }).click()
  await expect(page.locator(".inbox-row")).toHaveCount(7)
  await page.evaluate(() => document.fonts.ready)
  return writes
}

test.use({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block", contextOptions: { reducedMotion: "reduce" } })

for (const scheme of ["dark", "light"] as const) {
  test(`Inbox craft ${scheme}: populated reading, source notification, reply and compact journey`, async ({ page }, info) => {
    const writes = await openInbox(page, scheme)
    const root = page.locator(".inbox-page")
    const rows = root.locator(".inbox-row")
    const reader = root.locator(".inbox-item")
    const capture = async (name: string) => {
      const path = info.outputPath(`inbox-${scheme}-${name}.png`)
      await page.screenshot({ path, animations: "disabled" })
      await info.attach(name, { path, contentType: "image/png" })
    }
    await expect(reader.locator(".inbox-person h2")).toHaveText("Maya Chen")
    await capture("desktop-message")
    await rows.filter({ hasText: "orchestra/runtime" }).click()
    await expect(reader.locator(".inbox-person h2")).toHaveText("orchestra/runtime")
    await expect(reader).toHaveAttribute("data-kind", "notification")
    await capture("desktop-notification")
    await rows.filter({ hasText: "Maya Chen" }).click()
    await reader.locator(".inbox-next .inbox-button.primary").click()
    await reader.locator("textarea").fill("I will review the recovery notes before we publish.")
    await capture("desktop-compose")
    await reader.locator(".inbox-composer .inbox-button.primary").click()
    await expect(reader.locator(".inbox-confirmation")).toBeVisible()
    await capture("desktop-confirmation")
    // Returning to another record clears the unsent confirmation, never writes to a provider.
    await rows.filter({ hasText: "Sofia Almeida" }).click()
    await expect(reader.locator(".inbox-confirmation")).toHaveCount(0)
    await page.setViewportSize({ width: 390, height: 900 })
    await root.locator(".inbox-back").click()
    await expect(rows.first()).toBeVisible()
    const views = root.locator(".inbox-views")
    await expect(views.getByRole("button")).toHaveCount(3)
    await expect.poll(() => views.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      return element.scrollWidth <= element.clientWidth + 1 && [...element.querySelectorAll("button")].every((button) => {
        const rect = button.getBoundingClientRect()
        return rect.width > 0 && rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
      })
    })).toBe(true)
    await capture("compact-list")
    await rows.filter({ hasText: "Maya Chen" }).click()
    await expect(reader).toBeVisible()
    await expect(root.locator(".inbox-toolbar")).toBeHidden()
    const actionGrid = reader.locator(".inbox-next-actions")
    await expect(actionGrid).toHaveCSS("display", "grid")
    await expect.poll(() => actionGrid.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await capture("compact-reader")
    await root.locator(".inbox-back").click()
    await expect(root.locator(".inbox-toolbar")).toBeVisible()
    const search = root.locator(".inbox-search input")
    await search.fill("no synthetic result")
    await expect(rows).toHaveCount(0)
    await capture("compact-empty")
    await search.clear()
    await expect(rows).toHaveCount(7)
    expect(writes).toEqual([])
  })
}

test("Inbox preferences and source status remain distinct without provider writes", async ({ page }, info) => {
  const writes = await openInbox(page, "dark")
  const root = page.locator(".inbox-page")
  await root.getByRole("button", { name: "Customize", exact: true }).click()
  const dialog = page.getByRole("dialog")
  const compact = dialog.getByRole("switch", { name: "Compact rows", exact: true })
  await expect(compact).toHaveAttribute("aria-checked", "false")
  await compact.click()
  await expect(compact).toHaveAttribute("aria-checked", "true")
  await page.screenshot({ path: info.outputPath("inbox-preferences.png"), animations: "disabled" })
  await dialog.getByRole("button", { name: "Done", exact: true }).click()
  await expect(root.locator(".inbox-workspace")).toHaveAttribute("data-compact", "true")
  await root.getByRole("button", { name: "Sources", exact: true }).click()
  const accounts = dialog.locator(".inbox-account-list")
  await expect(accounts.locator(".inbox-account-status[data-state='connected']")).toHaveText("Credential saved")
  await expect(accounts.locator("[role='alert']")).toHaveText("Saved, but the last refresh failed.")
  await expect(dialog.locator(".inbox-connect-heading")).toHaveText("Mail")
  await accounts.locator("button").filter({ hasText: "Discord" }).click()
  await expect(dialog.locator(".inbox-connect-heading")).toHaveText("Discord")
  await expect(dialog.locator("form.inbox-connect input[type=password]")).toBeVisible()
  await accounts.locator("button").filter({ hasText: "Discord" }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath("inbox-sources.png"), animations: "disabled" })
  await dialog.locator(".mx-dialog-foot").getByRole("button", { name: "Close", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(writes).toEqual([])
})
