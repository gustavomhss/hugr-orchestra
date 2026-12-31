import { expect, test } from "@playwright/test"
import { setupCompactNavigation } from "./compact-navigation.fixture"
import { nativeBoardReadHost } from "./native-board-read-host"

let host: Awaited<ReturnType<typeof nativeBoardReadHost>>
test.beforeAll(async () => {
  test.setTimeout(200_000)
  host = await nativeBoardReadHost()
})
test.afterAll(async () => { await host?.stop() })
test("selected native Board reads actual HTTP and journal", async ({ page }) => {
  await setupCompactNavigation(page, { selected: true })
  const seen: string[] = []
  const errors: string[] = []
  let loseFirstCapture = true
  const writes: unknown[] = []
  const receipts: unknown[] = []
  page.on("pageerror", (e) => errors.push(e.message))
  await page.route("**/api/board/native/**", async (route) => {
    const u = new URL(route.request().url())
    if (route.request().method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "*",
        },
      })
    expect(
      route.request().method() === "GET" || (route.request().method() === "POST" && u.pathname.endsWith("/intent")),
    ).toBe(true)
    if (route.request().method() === "POST") writes.push(route.request().postDataJSON())
    seen.push(u.pathname + u.search)
    const response = await route.fetch({
      url: "http://127.0.0.1:" + String(host.boardPort) + u.pathname + u.search,
      headers: {
        ...route.request().headers(),
        authorization: "Basic " + Buffer.from("orchestra:secret").toString("base64"),
      },
    })
    if (route.request().method() === "POST") {
      expect(response.status()).toBe(200)
      receipts.push(await response.json())
      if (loseFirstCapture) {
        loseFirstCapture = false
        return route.abort("failed")
      }
    }
    await route.fulfill({ response, headers: { ...response.headers(), "access-control-allow-origin": "*" } })
  })
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(host.baseURL + "/")
  await page
    .locator('[data-component="orchestra-sidebar"]')
    .getByRole("button", { name: "Project Board", exact: true })
    .click()
  const panel = page.locator('[data-component="orchestra-chapter"][data-chapter="board"]')
  await expect(panel.locator(".native-board-root")).toBeVisible()
  await expect(panel.getByRole("heading", { name: "Native delivery", exact: true })).toBeVisible()
  await test.step("Overview prioritizes real work and exposes evidence on demand", async () => {
    const overview = panel.locator(".native-overview-workbench")
    const list = overview.locator(".native-workbench-list")
    const reader = overview.locator(".native-workbench-reader")
    const layout = overview.locator(".native-workbench")
    const progress = overview.locator(".native-project-summary")
    await expect(list.getByRole("heading", { name: "Work packages", exact: true })).toBeVisible()
    await expect(list.locator(".native-overview-group h3")).toHaveText(["Needs you 1", "Other in delivery 1", "Entry 1"])
    await expect(list.locator("[data-native-card-id]")).toHaveCount(3)
    const attention = list.locator(".native-overview-group").filter({ has: page.getByRole("heading", { name: "Needs you 1", exact: true }) })
    const ownerCard = list.locator("[data-native-card-id]").filter({ hasText: "Other native WP" })
    await expect(attention.getByRole("button")).toHaveCount(1)
    await expect(attention.getByText("Other native WP", { exact: true })).toBeVisible()
    await expect(ownerCard).toHaveAttribute("data-attention", "true")
    await expect(ownerCard).toContainText("Which integration approach should this work package use?")
    await expect(ownerCard).toBeInViewport({ ratio: 1 })
    await expect(panel.getByText("Old shipped legacy", { exact: true })).toHaveCount(1)
    await expect(overview.getByText("Old shipped legacy", { exact: true })).toHaveCount(0)
    await expect(panel.getByText("Never shown in NAT")).toHaveCount(0)
    await expect(panel.getByRole("button", { name: "Capture intention", exact: true })).toBeVisible()
    await expect(progress.locator("b")).toHaveText(["1", "2", "1", "0 / 3"])
    await expect(progress.locator("b[aria-label]")).toHaveAttribute("aria-label", "0 of 3 officially closed")
    await expect(progress.getByText("Needs you · included in delivery", { exact: true })).toBeVisible()
    await expect(reader).toBeVisible()
    await expect(layout).toHaveAttribute("data-wide", "true")
    await expect.poll(async () => {
      const main = await list.boundingBox()
      const detail = await reader.boundingBox()
      const summary = await progress.boundingBox()
      return !!main && !!detail && !!summary && detail.x >= main.x + main.width - 1 &&
        Math.abs(main.y - detail.y) < 2 && summary.y + summary.height <= main.y + 2
    }).toBe(true)
    await expect.poll(async () => {
      const main = await list.boundingBox()
      const action = await list.getByRole("button", { name: "Execution", exact: true }).boundingBox()
      return !!main && !!action && action.width < main.width / 2
    }).toBe(true)
    await test.info().attach("board-overview-desktop", {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })

    const ownerID = await ownerCard.getAttribute("data-native-card-id")
    expect(ownerID).toBeTruthy()
    await ownerCard.click()
    await expect(ownerCard).toHaveAttribute("aria-pressed", "true")
    await expect(reader.getByRole("heading", { name: "Other native WP", exact: true })).toBeVisible()
    await expect(reader).toContainText("Which integration approach should this work package use?")
    await expect(panel.locator("[data-native-workroom-title]")).toHaveCount(0)
    const openWorkroom = reader.getByRole("button", { name: "Open workroom", exact: true })
    await expect(openWorkroom).toHaveAttribute("data-native-open-workroom", ownerID!)
    await openWorkroom.click()
    await expect(panel.locator("[data-native-workroom-title]")).toHaveText("Other native WP")
    const decision = panel.locator(".native-workroom .native-owner-question")
    await expect(decision.getByRole("heading", { name: "Needs you", exact: true })).toBeVisible()
    await expect(decision.getByText("Which integration approach should this work package use?", { exact: true })).toBeInViewport()
    await expect(decision.getByText("Use the existing service", { exact: true })).toBeVisible()
    await expect(decision.getByText("Create a new adapter", { exact: true })).toBeVisible()
    await expect(decision.getByText("recommended", { exact: true })).toBeVisible()
    await expect(decision.getByRole("button")).toHaveCount(0)
    await expect(panel.locator(".native-evidence-refs")).toHaveJSProperty("open", false)
    await test.info().attach("board-owner-decision-desktop", {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })
    await panel.getByRole("button", { name: "Back to the board" }).click()
    await expect(ownerCard).toBeFocused()

    const overviewCard = list.locator("[data-native-card-id]").filter({ hasText: "Canonical native WP" })
    const canonicalID = await overviewCard.getAttribute("data-native-card-id")
    expect(canonicalID).toBeTruthy()
    await overviewCard.click()
    await expect(overviewCard).toHaveAttribute("aria-pressed", "true")
    await expect(ownerCard).toHaveAttribute("aria-pressed", "false")
    await expect(reader.getByRole("heading", { name: "Canonical native WP", exact: true })).toBeVisible()
    await expect(reader.getByText("Which integration approach should this work package use?")).toHaveCount(0)
    await expect(panel.locator("[data-native-workroom-title]")).toHaveCount(0)
    await expect(openWorkroom).toHaveAttribute("data-native-open-workroom", canonicalID!)
    await openWorkroom.click()
    await expect(decision).toHaveCount(0)
    await expect(panel.locator("[data-native-workroom-title]")).toHaveText("Canonical native WP")
    const workroomNav = panel.locator(".native-workroom-nav")
    await expect.poll(async () => {
      const nav = await workroomNav.boundingBox()
      const back = await workroomNav.getByRole("button", { name: "Back to the board" }).boundingBox()
      return !!nav && !!back && back.width < nav.width / 2 && Math.abs(back.x - nav.x) < 2
    }).toBe(true)
    const evidence = panel.locator(".native-evidence-refs")
    await expect(panel.locator(".native-context-objective")).toBeVisible()
    await expect.poll(async () => {
      const header = await panel.locator(".native-workroom .board-issue-header").boundingBox()
      return !!header && header.height < 124
    }).toBe(true)
    await expect(evidence).toHaveJSProperty("open", false)
    await test.info().attach("board-workroom-desktop", {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })
    await evidence.getByText("Recorded evidence references", { exact: true }).click()
    await expect(evidence).toHaveJSProperty("open", true)
    await evidence.getByText("Recorded evidence references", { exact: true }).click()
    await expect(evidence).toHaveJSProperty("open", false)
    await panel.getByRole("button", { name: "Back to the board" }).click()
    await expect(overviewCard).toBeFocused()

    await page.setViewportSize({ width: 390, height: 844 })
    await expect(overview).toBeVisible()
    await expect(overview.getByText("Waiting intention", { exact: true })).toBeVisible()
    await expect.poll(() => overview.evaluate((element) => element.scrollWidth <= element.clientWidth + 2)).toBe(true)
    await expect.poll(() => layout.evaluate((element) => element.scrollWidth <= element.clientWidth + 2)).toBe(true)
    await expect(layout).toHaveAttribute("data-wide", "false")
    await expect(reader).toHaveCount(0)
    await expect.poll(() => panel.evaluate(element => element.scrollWidth <= element.clientWidth + 2)).toBe(true)
    await expect.poll(async () => {
      const main = await list.boundingBox()
      const container = await layout.boundingBox()
      return !!main && !!container && Math.abs(main.x - container.x) < 2 &&
        Math.abs(main.width - container.width) < 3
    }).toBe(true)
    await test.info().attach("board-overview-mobile", {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })
    await ownerCard.click()
    const workroom = panel.locator(".native-workroom")
    await expect(panel.locator("[data-native-workroom-title]")).toHaveText("Other native WP")
    await expect(decision.getByText("Which integration approach should this work package use?", { exact: true })).toBeVisible()
    await expect(workroom.locator(".native-evidence-refs")).toHaveJSProperty("open", false)
    await expect.poll(() => workroom.evaluate(element => element.scrollWidth <= element.clientWidth + 2)).toBe(true)
    await test.info().attach("board-owner-decision-mobile", {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })
    await panel.getByRole("button", { name: "Back to the board" }).click()
    await expect(ownerCard).toBeFocused()
    await page.setViewportSize({ width: 1280, height: 800 })
  })
  const overviewRows = panel.locator(".native-overview-workbench [data-native-card-id]")
  const overviewIDs = await overviewRows.evaluateAll(elements => elements.map(element => element.getAttribute("data-native-card-id")).sort())
  expect(overviewIDs).toHaveLength(3)
  const ownerID = await overviewRows.filter({ hasText: "Other native WP" }).getAttribute("data-native-card-id")
  expect(ownerID).toBeTruthy()
  await test.step("Decisions and scope retain canonical owner identity", async () => {
    const tabs = panel.locator(".native-view-tabs")
    await tabs.getByRole("button", { name: "Decisions", exact: true }).click()
    const decisions = panel.locator(".native-decisions-workbench")
    const owner = decisions.locator("[data-native-card-id]")
    await expect(owner).toHaveCount(1)
    await expect(owner).toHaveAttribute("data-native-card-id", ownerID!)
    const question = decisions.locator(".native-owner-question")
    await expect(question).toContainText("Which integration approach should this work package use?")
    await expect(question).toContainText("Use the existing service")
    await expect(question).toContainText("Create a new adapter")
    await expect(question.getByRole("button")).toHaveCount(0)
    const scope = panel.locator(".native-scope-disclosure")
    await scope.locator(":scope > summary").click()
    await scope.getByRole("button", { name: /Unassigned work/ }).click()
    await expect(scope).toHaveJSProperty("open", false)
    await expect(scope.locator(":scope > summary")).toContainText("Unassigned work")
    await expect(tabs.getByRole("button", { name: "Decisions", exact: true })).toHaveAttribute("aria-current", "page")
    await expect(owner).toHaveAttribute("data-native-card-id", ownerID!)
    await scope.locator(":scope > summary").click()
    await scope.getByRole("button", { name: "Clear scope", exact: true }).click()
    await expect(scope.locator(":scope > summary")).toContainText("All work")
    await expect(tabs.getByRole("button", { name: "Decisions", exact: true })).toHaveAttribute("aria-current", "page")
    const open = decisions.getByRole("button", { name: "Open workroom", exact: true })
    await expect(open).toHaveAttribute("data-native-open-workroom", ownerID!)
    await test.info().attach("board-decisions-desktop", {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })
    await open.click()
    await expect(panel.locator("[data-native-workroom-title]")).toHaveText("Other native WP")
    await expect(panel.locator(".native-workroom .native-owner-question")).toContainText("Which integration approach should this work package use?")
    await panel.getByRole("button", { name: "Back to the board" }).click()
    await expect(owner).toBeFocused()
    await expect(tabs.getByRole("button", { name: "Decisions", exact: true })).toHaveAttribute("aria-current", "page")
  })
  await panel.locator(".native-view-tabs").getByRole("button", { name: "Execution", exact: true }).click()
  const lanes = panel.locator("[data-native-lane]")
  const stageKeys = ["entry", "planning", "execution", "integration", "done"]
  const indices = panel.locator("[data-native-stage-index]")
  const range = panel.locator(".native-flow-range")
  const flow = panel.locator(".native-flow-scroll")
  const jump = panel.getByRole("combobox", { name: "Go to stage", exact: true })
  const lane = (id: string) => panel.locator(`[data-native-lane="${id}"]`)
  const stage = (id: string) => panel.locator(`[data-native-stage-index="${id}"]`)
  const previous = panel.getByRole("button", { name: "Previous stages", exact: true })
  const next = panel.getByRole("button", { name: "Next stages", exact: true })
  const expectWindow = async (first: number, last: number) => {
    await expect(range).toHaveText(first === last ? `Stage ${first} of 5` : `Stages ${first}–${last} of 5`)
    await expect.poll(() => indices.evaluateAll(elements => elements.filter(element =>
      element.getAttribute("data-visible") === "true"
    ).map(element => element.getAttribute("data-native-stage-index")))).toEqual(stageKeys.slice(first - 1, last))
    await expect.poll(() => flow.evaluate(viewport => {
      const bounds = viewport.getBoundingClientRect()
      return [...viewport.querySelectorAll("[data-native-lane]")].filter(element => {
        const rect = element.getBoundingClientRect()
        return rect.width > 0 && rect.left >= bounds.left - 2 && rect.right <= bounds.left + viewport.clientWidth + 2
      }).map(element => element.getAttribute("data-native-lane"))
    })).toEqual(stageKeys.slice(first - 1, last))
  }
  await test.step("Execution shows five macrocolumns without masking native state", async () => {
    await expect(lanes).toHaveCount(5)
    await expect(indices).toHaveCount(5)
    await expect.poll(() => lanes.evaluateAll(elements => elements.map(element => element.getAttribute("data-native-lane")))).toEqual(stageKeys)
    await expect.poll(() => indices.evaluateAll(elements => elements.map(element => element.getAttribute("data-native-stage-index")))).toEqual(stageKeys)
    await expect(indices.locator(".native-flow-index-number")).toHaveText(["1", "2", "0", "0", "0"])
    await expectWindow(1, 5)
    await expect.poll(() => lanes.evaluateAll(elements => {
      const widths = elements.map(element => element.getBoundingClientRect().width)
      return Math.min(...widths) >= 180 && Math.max(...widths) <= 281 && Math.max(...widths) - Math.min(...widths) < 1
    })).toBe(true)
    await expect.poll(() => lanes.locator("[data-native-card-id]").evaluateAll(elements =>
      elements.map(element => element.getAttribute("data-native-card-id")).sort()
    )).toEqual(overviewIDs)
    const planningCard = lane("planning").locator('[data-native-card-id][data-native-column="archie-plan"]').filter({ hasText: "Canonical native WP" })
    const owner = lane("planning").locator(`[data-native-card-id="${ownerID}"][data-native-column="archie-plan"]`)
    await expect(planningCard).toBeVisible()
    await expect(planningCard).toHaveAttribute("data-native-column", "archie-plan")
    await expect(planningCard.locator('[data-native-substatus="archie-plan"]')).toHaveCount(0)
    await expect(lane("planning").locator(".board-col-head b")).toHaveText("Planning")
    await expect(planningCard).toContainText("Seat archie")
    await expect(owner).toContainText("Awaiting an owner decision")
    await expect(owner).toHaveAttribute("data-native-column", "archie-plan")
    await expect(owner.locator('[data-native-substatus="archie-plan"]')).toHaveCount(0)
    await expect(owner).toContainText("Seat archie")
    const entry = lane("entry").locator('[data-native-card-id][data-native-column="entry"]')
    await expect(entry.getByText("Waiting intention")).toBeVisible()
    await expect(entry).toContainText("Awaiting admission · outside WIP")
    await expect(lane("done").locator("[data-native-card-id]")).toHaveCount(0)
    await expect(lane("done").locator(".board-count")).toHaveText("0")
    await expect(panel.getByText("Never shown in NAT")).toHaveCount(0)
    await expect(previous).toBeHidden()
    await expect(next).toBeHidden()
    await expect.poll(() => flow.evaluate(element => element.scrollWidth <= element.clientWidth + 2)).toBe(true)
    await expect(panel.locator(".native-flow-index")).toBeHidden()
    await jump.selectOption("done")
    await expect(stage("done")).toHaveAttribute("aria-current", "true")
    await expect(jump).toHaveValue("done")
    await expectWindow(1, 5)
    await jump.selectOption("entry")
    await expect(stage("entry")).toHaveAttribute("aria-current", "true")
    await expectWindow(1, 5)
    await test.info().attach("board-execution-five-desktop", {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })

    // Wide desktop retains all five work surfaces, with meaningful widths.
    await page.setViewportSize({ width: 2560, height: 900 })
    await expectWindow(1, 5)
    await expect(previous).toBeHidden()
    await expect(next).toBeHidden()
    await expect.poll(() => flow.evaluate(element => element.scrollWidth <= element.clientWidth + 2)).toBe(true)
    await test.info().attach("board-execution-panorama-desktop", {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })

    await page.setViewportSize({ width: 390, height: 844 })
    await expectWindow(1, 1)
    await expect(jump.locator("option")).toHaveText(["Entry", "Planning", "Execution", "Integration", "Done"])
    await expect(panel.locator(".native-flow-index")).toBeHidden()
    await expect.poll(() => flow.evaluate(element => {
      const workbench = element.closest(".native-flow-workbench")!
      return Math.abs(element.clientWidth - workbench.clientWidth) <= 2 && element.clientWidth > 281
    })).toBe(true)
    await expect.poll(() => jump.evaluate(element => element.getBoundingClientRect().height >= 44)).toBe(true)
    await expect.poll(() => panel.evaluate(element => element.scrollWidth <= element.clientWidth + 2)).toBe(true)
    await expect(previous).toBeDisabled()
    await next.click()
    await expectWindow(2, 2)
    await expect(planningCard).toBeInViewport()
    await expect(jump).toHaveValue("planning")
    await test.info().attach("board-execution-planning-mobile", {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })
    await previous.click()
    await expectWindow(1, 1)
    await jump.selectOption("done")
    await expectWindow(5, 5)
    await expect(stage("done")).toHaveAttribute("aria-current", "true")
    await expect(next).toBeDisabled()
    await expect.poll(() => flow.evaluate(element => Math.abs(element.scrollWidth - element.clientWidth - element.scrollLeft) <= 2)).toBe(true)
    await test.info().attach("board-execution-last-mobile", {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })
    await jump.selectOption("entry")
    await expectWindow(1, 1)
    await flow.hover()
    await page.mouse.wheel(5000, 0)
    await expectWindow(5, 5)
    await expect(jump).toHaveValue("done")
    await jump.selectOption("entry")
    await expectWindow(1, 1)
    await page.setViewportSize({ width: 1280, height: 800 })
    await expectWindow(1, 5)
    await expect(stage("entry")).toHaveAttribute("aria-current", "true")
    const workbench = panel.locator(".native-flow-workbench")
    await expect(workbench).toHaveAttribute("data-fit", "true")
    // Fit mode hides the arrows from the accessibility tree. Inspect the real buttons
    // to prove they remain disabled rather than accepting an absent locator.
    for (const name of ["Previous stages", "Next stages"]) {
      const arrow = workbench.locator(`button[aria-label="${name}"]`)
      await expect(arrow).toHaveCount(1)
      await expect(arrow).toBeHidden()
      await expect(arrow).toBeDisabled()
    }
  })
  const card = panel
    .locator('[data-native-lane="planning"] [data-native-card-id][data-native-column="archie-plan"]')
    .filter({ hasText: "Canonical native WP" })
  await card.click()
  await expect(panel.locator("[data-native-workroom-title]")).toHaveText("Canonical native WP")
  await panel.getByRole("tab", { name: "History", exact: true }).click()
  await expect(panel.locator("[data-native-event-id]")).toHaveCount(64)
  await expect(panel.getByText("Explicit Board message 0", { exact: true })).toBeVisible()
  await panel.getByRole("button", { name: "Load more events" }).click()
  await expect(panel.locator("[data-native-event-id]")).toHaveCount(67)
  await expect(panel.getByText("Explicit Board message 65", { exact: true })).toBeVisible()
  await expect(panel.getByText("ses_native_http_authority")).toHaveCount(0)
  await panel.getByRole("button", { name: "Back to the board" }).click()
  await expect(card).toBeFocused()
  await expectWindow(1, 5)
  await expect(stage("planning")).toHaveAttribute("aria-current", "true")
  await expect(jump).toHaveValue("planning")
  await expect(card).toBeInViewport()
  expect(seen.some((path) => path === "/api/board/native/project/compact-project")).toBe(true)
  expect(seen.some((path) => path.includes("/journal?") && path.includes("after="))).toBe(true)
  const intention = "Browser captured WP\n" + "Long context for the task ".repeat(12) + "unique suffix"
  await panel.getByRole("button", { name: "Capture intention", exact: true }).click()
  await expect(panel.locator(".native-view-tabs").getByRole("button", { name: "Backlog", exact: true })).toHaveAttribute("aria-current", "page")
  const backlog = panel.locator(".native-capture-workbench")
  await expect(backlog).toHaveAttribute("data-capture-open", "true")
  await expect(backlog.getByText("Waiting intention", { exact: true })).toBeVisible()
  const capture = panel.getByLabel("What do you want to build?")
  await expect(capture).toBeEditable()
  await expect(panel.getByRole("button", { name: "Save intention", exact: true })).toBeVisible()
  await test.info().attach("board-backlog-desktop", {
    body: await page.screenshot({ animations: "disabled" }),
    contentType: "image/png",
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => backlog.evaluate(element => element.scrollWidth <= element.clientWidth + 2)).toBe(true)
  await expect.poll(() => panel.evaluate(element => element.scrollWidth <= element.clientWidth + 2)).toBe(true)
  await capture.scrollIntoViewIfNeeded()
  await expect(capture).toBeInViewport()
  await test.info().attach("board-backlog-mobile", {
    body: await page.screenshot({ animations: "disabled" }),
    contentType: "image/png",
  })
  await page.setViewportSize({ width: 1280, height: 800 })
  await capture.fill(intention)
  await panel.getByRole("button", { name: "Save intention", exact: true }).click()
  await expect(panel.getByRole("alert")).toContainText("The save has not been confirmed.")
  await expect(panel.getByLabel("What do you want to build?")).toHaveValue(intention)
  await expect(panel.getByLabel("What do you want to build?")).not.toBeEditable()
  await panel.getByRole("button", { name: "Retry the same intention", exact: true }).click()
  await expect(panel.getByRole("status")).toContainText("Recorded in Entry:")
  await expect(panel.getByRole("button").filter({ hasText: "Browser captured WP" })).toHaveCount(1)
  expect(writes).toHaveLength(2)
  expect(writes[0]).toEqual(writes[1])
  expect(receipts[0]).toEqual(receipts[1])
  await panel.getByRole("button").filter({ hasText: "Browser captured WP" }).click()
  await expect(panel.getByText("unique suffix", { exact: false })).toBeVisible()
  expect(errors).toEqual([])
})

import { mockOrchestraServer } from "../utils/mock-server"
test("selected profile rejects late project response", async ({ page }) => {
  const server = "http://127.0.0.1:4096",
    a = "/work/compact-navigation",
    b = "/work/compact-other",
    c = "/work/compact-unmapped"
  const projects = [
    {
      id: "compact-project",
      name: "Compact project",
      worktree: a,
      vcs: "git",
      time: { created: 1, updated: 1 },
      sandboxes: [],
    },
    {
      id: "compact-project-b",
      name: "Other project",
      worktree: b,
      vcs: "git",
      time: { created: 1, updated: 1 },
      sandboxes: [],
    },
    {
      id: "compact-project-c",
      name: "Unmapped project",
      worktree: c,
      vcs: "git",
      time: { created: 1, updated: 1 },
      sandboxes: [],
    },
  ]
  await mockOrchestraServer(page, {
    directory: a,
    project: projects[0],
    provider: { all: [], connected: [], default: {} },
    sessions: [],
    pageMessages: () => ({ items: [] }),
  })
  const cors = { "access-control-allow-origin": "*", "content-type": "application/json" }
  await page.route(
    (u) => u.pathname === "/api/project" || u.pathname === "/project",
    (route) => route.fulfill({ status: 200, headers: cors, json: projects }),
  )
  await page.route(
    (u) => u.pathname === "/api/location" || u.pathname === "/project/current",
    (route) => {
      const u = new URL(route.request().url()),
        dir = u.searchParams.get("location[directory]") ?? a,
        p = projects.find((p) => p.worktree === dir) ?? projects[0]!
      return route.fulfill({
        status: 200,
        headers: cors,
        json: u.pathname === "/api/location" ? { directory: dir, project: { id: p.id, directory: p.worktree } } : p,
      })
    },
  )
  await page.addInitScript(
    ({ server, a, projects }) => {
      localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
      localStorage.setItem(
        "orchestra.global.dat:server",
        JSON.stringify({
          list: [server],
          projects: {
            local: projects.map((p) => ({ worktree: p.worktree, expanded: true })),
            [server]: projects.map((p) => ({ worktree: p.worktree, expanded: true })),
          },
          lastProject: { local: a, [server]: a },
        }),
      )
      localStorage.setItem(
        "orchestra.global.dat:layout",
        JSON.stringify({ home: { selection: { server, directory: a } } }),
      )
      localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale: "en" }))
    },
    { server, a, projects },
  )
  const seen: string[] = []
  let holdA = false,
    releaseA!: () => void,
    arrivedA!: () => void
  const gate = new Promise<void>((r) => (releaseA = r)),
    arrived = new Promise<void>((r) => (arrivedA = r))
  await page.route("**/api/board/native/**", async (route) => {
    const u = new URL(route.request().url())
    if (route.request().method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "GET, OPTIONS",
        },
      })
    expect(route.request().method()).toBe("GET")
    seen.push(u.pathname)
    const response = await route.fetch({
      url: "http://127.0.0.1:" + String(host.boardPort) + u.pathname + u.search,
      headers: { authorization: "Basic " + Buffer.from("orchestra:secret").toString("base64") },
    })
    if (holdA && u.pathname === "/api/board/native/project/compact-project") {
      holdA = false
      arrivedA()
      await gate
      try {
        await route.fulfill({ response, headers: { ...response.headers(), "access-control-allow-origin": "*" } })
      } catch {
        /* obsolete request was aborted by project remount */
      }
      return
    }
    await route.fulfill({ response, headers: { ...response.headers(), "access-control-allow-origin": "*" } })
  })
  await page.goto(host.baseURL + "/")
  const sidebar = page.locator('[data-component="orchestra-sidebar"]')
  await sidebar.getByRole("button", { name: "Project Board", exact: true }).click()
  const panel = page.locator('[data-component="orchestra-chapter"][data-chapter="board"]')
  await expect(panel.getByRole("heading", { name: "Native delivery", exact: true })).toBeVisible()
  holdA = true
  await panel.getByRole("button", { name: "Refresh", exact: true }).click()
  await arrived
  await sidebar.getByRole("button", { name: "Choose project" }).click()
  await page.getByRole("menuitemradio", { name: "Other project", exact: true }).click()
  await expect(panel.getByRole("heading", { name: "Other delivery", exact: true })).toBeVisible()
  releaseA()
  await panel.locator(".native-view-tabs").getByRole("button", { name: "Execution", exact: true }).click()
  await expect(panel.getByText("Never shown in NAT", { exact: true })).toBeVisible()
  await expect(panel.getByText("Canonical native WP", { exact: true })).toHaveCount(0)
  await sidebar.getByRole("button", { name: "Choose project" }).click()
  await page.getByRole("menuitemradio", { name: "Unmapped project", exact: true }).click()
  await expect(panel.getByText("No Board is associated with the selected project.", { exact: true })).toBeVisible()
  await expect(panel.getByText("Never shown in NAT", { exact: true })).toHaveCount(0)
  expect(seen).toContain("/api/board/native/project/compact-project-b")
  expect(seen).toContain("/api/board/native/project/compact-project-c")
})
