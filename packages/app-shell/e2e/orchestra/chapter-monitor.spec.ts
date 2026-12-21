import { expect, test } from "@playwright/test"
import type { ActivityMonitor } from "@orchestra/schema/activity-monitor"
import { mockOrchestraServer } from "../utils/mock-server"

test.use({ viewport: { width: 1050, height: 690 }, serviceWorkers: "block" })

test("Monitor keeps its categories and manual readings visible in a compact window", async ({ page }) => {
  const directory = "/repo/monitor"
  await page.addInitScript(() => {
    localStorage.setItem("language.v1", JSON.stringify({ locale: "en" }))
    localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
  })
  await mockOrchestraServer(page, {
    directory,
    project: { id: "monitor", name: "Monitor fixture", worktree: directory, sandboxes: [], time: { created: 1, updated: 1 } },
    provider: { all: [], connected: [], default: {} },
    sessions: [],
    pageMessages: () => ({ items: [] }),
  })
  const records: ActivityMonitor.Record[] = Array.from({ length: 35 }, (_, index) => ({
    recordID: `record-${index}`,
    supervisorID: `8:${index + 1}`,
    executable: "worker",
    pid: 1200 + index,
    startedAt: 1_500,
    owner: "",
    state: "alive",
    inspectionFailed: false,
  }))
  const snapshot: ActivityMonitor.Snapshot = {
    instanceID: "layout",
    source: "orchestra.omni.ledger",
    coverage: "server-pipe-spawns",
    readAt: 4_500,
    retired: 0,
    cpu: { source: "node.os.cpus", percent: 17.5, sampledAt: 4_000, windowMs: 2_000 },
    records,
  }
  await page.route(/\/api\/activity(?:\?.*)?$/, (route) => route.fulfill({
    json: snapshot,
    headers: { "access-control-allow-origin": "*" },
  }))
  const worktree = {
    recordID: "registered-1",
    registrationID: "registration-1",
    projectID: "6d2de99a197af9c167f4291bc31321b4dd341c0c",
    directory: "/Users/runner/Documents/Repositories/a-long-project-name/a-long-checkout-name/monitor-fixture-worktree",
    owner: "",
  }
  const registry: ActivityMonitor.WorktreeSnapshot = {
    instanceID: "layout",
    snapshotRevision: "1",
    readAt: 4_500,
    source: "node.fs.lstat",
    coverage: "registered-git-worktrees",
    records: [worktree],
  }
  let diskReads = 0
  const replyHeaders = { "access-control-allow-origin": "*" }
  await page.route(/\/api\/activity\/worktrees(?:\?.*)?$/, (route) => {
    expect(route.request().method()).toBe("GET")
    return route.fulfill({ json: registry, headers: replyHeaders })
  })
  await page.route(/\/api\/activity\/worktrees\/registered-1\/read$/, (route) => {
    expect(route.request().method()).toBe("POST")
    diskReads++
    return route.fulfill({ headers: replyHeaders, json: {
      ...registry,
      snapshotRevision: "2",
      records: [{ ...worktree, attempt: {
        startedAt: 4_100, sampledAt: 4_200, state: "partial", observedBytes: 320, entries: 15,
        issueCount: 1, issues: [{ path: worktree.directory + "/bin/link", reason: "symlink" }],
      } }],
    } })
  })
  await page.goto("/orchestra/activity", { waitUntil: "domcontentloaded" })
  const monitor = page.getByRole("region", { name: "Monitor" })
  const filter = monitor.getByRole("searchbox", { name: "Filter Trees" })
  const worktrees = monitor.getByRole("tab", { name: "Worktrees" })
  await expect(monitor.getByRole("row")).toHaveCount(36)
  await expect(monitor.getByText("PID 1200", { exact: true })).toBeVisible()

  const top = await monitor.evaluate((element) => element.getBoundingClientRect().top)
  await monitor.evaluate((element) => element.scrollTo({ top: 800 }))
  await expect.poll(() => monitor.evaluate((element) => element.scrollTop)).toBeGreaterThan(600)
  await expect.poll(async () => (await worktrees.boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(top)
  await expect.poll(async () => (await filter.boundingBox())?.y ?? -1).toBeLessThan(top + 140)
  await page.screenshot({ path: test.info().outputPath("monitor-scrolled.png") })

  await worktrees.click()
  await expect(worktrees).toHaveAttribute("aria-selected", "true")
  await expect(monitor.getByRole("searchbox", { name: "Filter Worktrees" })).toBeVisible()
  await expect.poll(() => monitor.evaluate((element) => element.scrollTop)).toBe(0)
  const measureWorktree = monitor.getByRole("button", { name: `Read disk usage: ${worktree.directory}` })
  await expect(measureWorktree).toBeInViewport({ ratio: 1 })
  await expect(monitor.getByText("monitor-fixture-worktree", { exact: true })).toBeVisible()
  expect(diskReads).toBe(0)
  await measureWorktree.click()
  await expect(monitor.getByText("Partial · Observed bytes 320 B · Entries 15")).toBeVisible()
  await expect(monitor.getByText("No complete reading", { exact: true })).toBeVisible()
  expect(diskReads).toBe(1)
  await page.screenshot({ path: test.info().outputPath("monitor-worktrees.png") })
  const registration = monitor.getByText("Registration and use check", { exact: true })
  await registration.focus()
  await registration.press("Enter")
  await expect(registration).toBeFocused()
  await expect(registration.locator("..")).toHaveAttribute("open", "")
  await expect(monitor.getByText(worktree.projectID, { exact: true })).toBeVisible()
  const evidence = monitor.locator(".activity-worktree-evidence")
  await expect(evidence.locator("dl")).toHaveCSS("overflow-wrap", "anywhere")
  await expect.poll(() => evidence.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    const details = element.querySelector("dl")!.getBoundingClientRect()
    return details.width > 0 && details.left >= bounds.left - 1 && details.right <= bounds.right + 1
  })).toBe(true)
  await expect(monitor.getByRole("button", { name: "Read use proof" })).toBeVisible()
  await expect(monitor.getByRole("rowheader", { name: worktree.directory, exact: true })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 740 })
  const tableScroll = monitor.locator(".activity-table-scroll")
  await expect(tableScroll).toBeVisible()
  await expect.poll(() => tableScroll.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    const region = element.closest('[data-mx-page="activity"]')!.getBoundingClientRect()
    return bounds.width > 0 && bounds.left >= region.left - 1 && bounds.right <= region.right + 1 &&
      element.scrollWidth >= element.clientWidth
  })).toBe(true)
  await page.screenshot({ path: test.info().outputPath("monitor-worktrees-compact-details.png") })
  await page.setViewportSize({ width: 1050, height: 690 })
  await registration.click()

  const failure = Promise.withResolvers<void>()
  await page.route(/\/api\/activity\/worktrees\/registered-1\/read$/, async (route) => {
    await failure.promise
    await route.fulfill({ status: 503, headers: replyHeaders })
  })
  const retry = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/registered-1/read"))
  await measureWorktree.click()
  await retry
  await monitor.getByRole("searchbox", { name: "Filter Worktrees" }).fill("no matching checkout")
  failure.resolve()
  await expect(monitor.getByRole("alert").filter({ hasText: "Clear the filter to find the worktree and retry." })).toBeVisible()
})
