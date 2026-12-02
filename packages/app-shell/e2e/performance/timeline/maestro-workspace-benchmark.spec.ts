import type { Page } from "@playwright/test"
import { base64Encode } from "@orchestra/core/util/encode"
import { benchmark, expect } from "../benchmark"
import { registerPageResource } from "../page-resources"
import { createPersistentEventStream } from "./persistent-event-stream"
import { expandAdvanced } from "../../orchestra/compact-navigation.fixture"
import {
  build,
  config,
  maestro,
  server,
  sessionID,
  setupGovernance,
  title,
  workMessages,
} from "../../orchestra/governance.fixture"
import { expectSessionTitle } from "../../utils/waits"

benchmark.use({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" })

benchmark("opens Maestro, reads each view, and returns to the preserved Chat draft", async ({ page, report }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setupGovernance(page, {
    agents: [build, maestro],
    config,
    messages: workMessages(),
    sessionStatus: { ses_work_running: { type: "busy" } },
  })
  const events = await createPersistentEventStream()
  registerPageResource(page, async () => {
    await events.close()
    events.assertSingleConnection()
  })
  await page.route(
    (url) => url.origin === new URL(server).origin && ["/api/event", "/global/event", "/event"].includes(url.pathname),
    (route) => {
      const requested = new URL(route.request().url())
      return route.continue({ url: `${events.origin}${requested.pathname}${requested.search}` })
    },
  )
  const href = `/server/${base64Encode(server)}/session/${sessionID}`
  await page.goto(href)
  await expectSessionTitle(page, title)
  const composer = page.locator('[contenteditable="true"][data-component="prompt-input"]')
  await composer.fill("Keep this benchmark draft")
  await expect(composer).toHaveText("Keep this benchmark draft")
  await expect.poll(() => events.snapshot().active).toBe(1)
  await expandAdvanced(page)

  const workspace = page.getByRole("region", { name: "Maestro", exact: true })
  const work = workspace.getByRole("tabpanel", { name: "Work", exact: true })
  const openObservedMs = await observed(page, async () => {
    await page.locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Maestro", exact: true }).click()
    await expect(workspace).toBeVisible()
    const list = work.getByRole("navigation", { name: "Work in this conversation", exact: true })
    await expect(list.getByRole("button")).toHaveCount(3)
    await list.getByRole("button", { name: /^Review approval binding/ }).click()
    await expect(work.getByRole("heading", { level: 2, name: "Review approval binding", exact: true })).toBeVisible()
  })
  const views = [
    { name: "Plans & context", heading: "Keep approval tied to the reviewed change" },
    { name: "Reviews", heading: "Specialist review" },
    { name: "Decision history", heading: "Approval presentation" },
    { name: "Work", heading: "Review approval binding" },
  ]
  const visits: { round: number; view: string; observedMs: number }[] = []
  for (const round of [0, 1, 2]) {
    for (const view of views) {
      const observedMs = await observed(page, async () => {
        const tab = workspace.getByRole("tab", { name: view.name, exact: true })
        await tab.click()
        await expect(tab).toHaveAttribute("aria-selected", "true")
        const panel = workspace.getByRole("tabpanel", { name: view.name, exact: true })
        await expect(panel).toBeVisible()
        await panel.getByRole("navigation").getByRole("button", { name: new RegExp(`^${view.heading}`) }).click()
        await expect(panel.getByRole("heading", { level: 2, name: view.heading, exact: true })).toBeVisible()
      })
      visits.push({ round, view: view.name, observedMs })
    }
  }
  const readObservedMs = await observed(page, async () => {
    await work.getByRole("navigation", { name: "Work in this conversation", exact: true })
      .getByRole("button", { name: /^Map the decision sources/ }).click()
    await expect(work.getByRole("heading", { level: 2, name: "Map the decision sources", exact: true })).toBeVisible()
    await expect(work.locator(".maestro-work-output"))
      .toContainText("The decision is recorded against the exact plan revision.")
    await expect(work.locator(".maestro-work-output code")).toContainText("decision.planRevisionID")
  })
  const detailsObservedMs = await observed(page, async () => {
    await work.getByText("Record details", { exact: true }).click()
    await expect(work.getByText("ses_work_done", { exact: true })).toBeVisible()
  })
  const mountedElements = await workspace.locator("*").count()
  const chatReturnObservedMs = await observed(page, async () => {
    await workspace.getByRole("button", { name: "Back to chat", exact: true }).click()
    await expect(workspace).toHaveCount(0)
    await expect(composer).toBeVisible()
    await expect(composer).toHaveText("Keep this benchmark draft")
    await expectSessionTitle(page, title)
    await expect(page).toHaveURL(new URL(href, page.url()).href)
  })
  report(
    { openObservedMs, visits, readObservedMs, detailsObservedMs, mountedElements, chatReturnObservedMs },
    { fixture: "governance.fixture/workMessages", taskCount: 3, viewVisits: visits.length, reducedMotion: "reduce" },
  )
})

// End-to-end observed readiness includes driver round trips and is comparable only with the same probe.
async function observed(page: Page, action: () => Promise<void>) {
  const start = await page.evaluate(() => performance.now())
  await action()
  return (await page.evaluate(() => performance.now())) - start
}
