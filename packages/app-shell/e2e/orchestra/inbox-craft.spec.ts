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
const longSubject = "Release review: " + "checkpoint identity and acceptance criteria for the upcoming integration ".repeat(5).trim()
const items: Item[] = records.map((record, index) => ({
  ...record, id: `craft-${index}`, externalId: `synthetic-${index}`, threadId: `thread-${index}`, waiting: index < 7,
  ...(index === 2 ? { title: longSubject } : {}),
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
    const longTitle = rows.filter({ hasText: "Sofia Almeida" }).locator(".inbox-row-title")
    await expect(longTitle).toHaveAttribute("title", longSubject)
    await expect(longTitle).toHaveText(longSubject)
    await expect.poll(() => longTitle.evaluate((element) => {
      const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight)
      return element.clientHeight <= Math.ceil(lineHeight * 2) && element.scrollHeight > element.clientHeight
    })).toBe(true)
    await rows.filter({ hasText: "Sofia Almeida" }).click()
    await expect(reader.locator(".inbox-item-title")).toHaveText(longSubject)
    await expect(reader.locator(".inbox-confirmation")).toHaveCount(0)
    await page.setViewportSize({ width: 390, height: 900 })
    await root.locator(".inbox-back").click()
    await expect(rows.first()).toBeVisible()
    await expect(rows.filter({ hasText: "Sofia Almeida" })).toBeFocused()
    const views = root.locator(".inbox-views")
    await expect(views.getByRole("button")).toHaveCount(3)
    await expect.poll(() => views.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      return element.scrollWidth <= element.clientWidth + 1 && [...element.querySelectorAll("button")].every((button) => {
        const rect = button.getBoundingClientRect()
        return rect.width > 0 && rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
      })
    })).toBe(true)
    await expect.poll(() => views.locator(".inbox-view-count").evaluateAll((counts) => {
      const bottoms = counts.map((count) => count.getBoundingClientRect().bottom)
      return Math.max(...bottoms) - Math.min(...bottoms)
    })).toBeLessThanOrEqual(1)
    await capture("compact-list")
    const maya = rows.filter({ hasText: "Maya Chen" })
    await maya.focus()
    await maya.press("Enter")
    await expect(reader).toBeVisible()
    await expect(root.locator(".inbox-back")).toBeFocused()
    await expect(root.locator(".inbox-toolbar")).toBeHidden()
    const actionGrid = reader.locator(".inbox-next-actions")
    await expect(actionGrid).toHaveCSS("display", "grid")
    await expect.poll(() => actionGrid.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await capture("compact-reader")
    await actionGrid.locator(".primary").click()
    await reader.locator("textarea").fill("I will review the recovery notes before we publish.")
    const composer = reader.locator(".inbox-composer")
    const composeActions = composer.locator(".inbox-composer-actions")
    await expect(composeActions).toHaveCSS("display", "grid")
    await expect.poll(() => composeActions.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      const buttons = [...element.querySelectorAll("button")]
      const primary = element.querySelector(".primary")!.getBoundingClientRect()
      const secondary = buttons.filter((button) => !button.classList.contains("primary"))
      const rects = secondary.map((button) => button.getBoundingClientRect())
      return element.scrollWidth <= element.clientWidth + 1 &&
        buttons.every((button) => button.getBoundingClientRect().height >= 40) &&
        Math.abs(primary.left - bounds.left - 12) <= 1 &&
        Math.abs(bounds.right - 12 - primary.right) <= 1 &&
        rects.length === 2 &&
        Math.abs(rects[0].width - rects[1].width) <= 1
    })).toBe(true)
    const originDraft = composer.locator(":scope > .inbox-button")
    await expect(originDraft).toBeVisible()
    await expect.poll(() => originDraft.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      const parent = element.parentElement!.getBoundingClientRect()
      return bounds.left >= parent.left + 12 && bounds.right <= parent.right - 12 && bounds.height >= 40
    })).toBe(true)
    await composeActions.locator(".primary").scrollIntoViewIfNeeded()
    await capture("compact-compose")
    await composeActions.locator(".primary").click()
    const confirmation = composer.locator(".inbox-confirmation")
    await expect(confirmation).toBeVisible()
    await expect(confirmation.locator("h3")).toBeFocused()
    await expect.poll(() => confirmation.locator(".inbox-composer-actions").evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      const rects = [...element.querySelectorAll("button")].map((button) => button.getBoundingClientRect())
      return rects.length === 2 && rects.every((rect) =>
        Math.abs(rect.left - bounds.left) <= 1 && Math.abs(rect.right - bounds.right) <= 1 && rect.height >= 40
      ) && rects[0].bottom <= rects[1].top
    })).toBe(true)
    await confirmation.locator(".primary").scrollIntoViewIfNeeded()
    await capture("compact-confirmation")
    await confirmation.locator(".inbox-composer-actions button:not(.primary)").press("Enter")
    await expect(reader.locator("textarea")).toBeFocused()
    await expect(reader.locator("textarea")).toHaveValue("I will review the recovery notes before we publish.")
    await composeActions.locator(".primary").press("Enter")
    await expect(confirmation.locator("h3")).toBeFocused()
    await root.locator(".inbox-back").press("Enter")
    await expect(root.locator(".inbox-toolbar")).toBeVisible()
    await expect(maya).toBeFocused()
    const search = root.locator(".inbox-search input")
    await search.fill("no synthetic result")
    await expect(rows).toHaveCount(0)
    await expect(root.locator('.inbox-empty[data-state="filtered"]')).toBeVisible()
    await capture("compact-empty")
    const sourceFilter = root.locator(".inbox-source-filter:not(.inbox-status-filter)")
    await sourceFilter.selectOption("jira")
    await root.locator('.inbox-empty[data-state="filtered"] button').press("Enter")
    await expect(search).toBeFocused()
    await expect(search).toHaveValue("")
    await expect(sourceFilter).toHaveValue("all")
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
  const workbench = dialog.locator(".inbox-source-workbench")
  await expect.poll(() => workbench.evaluate((element) => {
    const directory = element.querySelector(".inbox-source-directory")!.getBoundingClientRect()
    const reader = element.querySelector(".inbox-source-reader")!.getBoundingClientRect()
    return directory.right <= reader.left + 1 && Math.abs(directory.top - reader.top) <= 1
  })).toBe(true)
  await accounts.locator("button").filter({ hasText: "Discord" }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath("inbox-sources.png"), animations: "disabled" })
  await page.setViewportSize({ width: 390, height: 900 })
  await expect.poll(() => workbench.evaluate((element) => {
    const directory = element.querySelector(".inbox-source-directory")!.getBoundingClientRect()
    const reader = element.querySelector(".inbox-source-reader")!.getBoundingClientRect()
    return directory.bottom <= reader.top + 1 && element.scrollWidth <= element.clientWidth + 1
  })).toBe(true)
  await dialog.locator(".inbox-connect-heading").scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath("inbox-sources-compact.png"), animations: "disabled" })
  await dialog.locator(".mx-dialog-foot").getByRole("button", { name: "Close", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(writes).toEqual([])
})

test("Inbox source read failure remains unknown until an explicit retry succeeds", async ({ page }, info) => {
  const writes = await openInbox(page, "light")
  let reads = 0
  await page.route((url) => url.pathname === "/api/inbox/accounts", (route) => {
    if (route.request().method() !== "GET") return route.fallback()
    reads++
    const headers = { "access-control-allow-origin": "*" }
    if (reads === 1) return route.fulfill({ status: 503, json: { name: "Unavailable" }, headers })
    return route.fulfill({
      json: {
        location: { directory: "/work/compact-navigation", project: { id: "compact-project", directory: "/work/compact-navigation" } },
        data: [{ source: "jira", connected: true, state: "failed" }],
      },
      headers,
    })
  })
  await page.locator(".inbox-page").getByRole("button", { name: "Sources", exact: true }).click()
  const dialog = page.getByRole("dialog")
  const directory = dialog.locator(".inbox-source-directory")
  const accounts = directory.locator(".inbox-account-list")
  await expect(directory.getByRole("alert")).toHaveText("Connection status couldn't be loaded.")
  await expect(accounts).toHaveAttribute("aria-busy", "false")
  await expect(accounts.locator(".inbox-account-status[data-state='unavailable']")).toHaveCount(11)
  await expect(accounts.getByText("Not connected", { exact: true })).toHaveCount(0)
  await page.screenshot({ path: info.outputPath("inbox-sources-unavailable.png"), animations: "disabled" })
  await directory.getByRole("button", { name: "Try again", exact: true }).click()
  await expect(directory.locator(".inbox-account-error")).toHaveCount(0)
  await expect(accounts.locator("[role='alert']")).toHaveText("Saved, but the last refresh failed.")
  await expect(accounts.locator(".inbox-account-status[data-state='disconnected']")).toHaveCount(10)
  expect(reads).toBe(2)
  expect(writes).toEqual([])
})
