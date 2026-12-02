import { expect, test } from "@playwright/test"
import type { ActivityMonitor } from "@orchestra/schema/activity-monitor"
import { mockOrchestraServer } from "../utils/mock-server"

test.use({ viewport: { width: 1050, height: 690 }, serviceWorkers: "block" })

test("Monitor keeps category navigation in view while scrolling process records", async ({ page }) => {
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
})
