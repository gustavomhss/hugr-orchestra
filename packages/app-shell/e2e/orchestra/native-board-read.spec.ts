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
    const overview = panel.locator(".native-scope-overview")
    await expect(overview.getByRole("heading", { name: "Work packages", exact: true })).toBeVisible()
    await expect(overview.locator(".native-overview-group h3")).toHaveText(["Needs you 1", "Entry 1", "Delivery flow 1"])
    await expect(overview.locator("[data-native-card-id]")).toHaveCount(3)
    const ownerCard = overview.getByRole("button").filter({ hasText: "Other native WP" })
    await expect(overview.locator(".native-overview-group").first().getByRole("button")).toHaveCount(1)
    await expect(overview.locator(".native-overview-group").first().getByText("Other native WP", { exact: true })).toBeVisible()
    await expect(ownerCard).toContainText("Awaiting an owner decision")
    await expect(ownerCard).toBeInViewport({ ratio: 1 })
    await expect(panel.getByText("Old shipped legacy", { exact: true })).toHaveCount(1)
    await expect(overview.getByText("Old shipped legacy", { exact: true })).toHaveCount(0)
    await expect(panel.getByText("Never shown in NAT")).toHaveCount(0)
    await expect(panel.getByRole("button", { name: "Capture intention", exact: true })).toBeVisible()
    const layout = panel.locator(".native-overview-layout")
    const sidebar = layout.locator(".native-overview-sidebar")
    const progress = sidebar.locator(".native-overview-progress")
    await expect(sidebar).toBeVisible()
    await expect(layout.locator("h2, h3").first()).toHaveText("Work packages")
    await expect(layout.locator("h2, h3").nth(1)).toHaveText("Needs you 1")
    await expect.poll(async () => {
      const main = await overview.boundingBox()
      const rail = await sidebar.boundingBox()
      return !!main && !!rail && rail.x >= main.x + main.width && Math.abs(rail.y - main.y) < 2
    }).toBe(true)
    await expect.poll(async () => {
      const rail = await progress.boundingBox()
      const action = await progress.getByRole("button", { name: "Execution", exact: true }).boundingBox()
      return !!rail && !!action && action.width < rail.width / 2
    }).toBe(true)
    await test.info().attach("board-overview-desktop", {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })

    await ownerCard.click()
    await expect(panel.locator("[data-native-workroom-title]")).toHaveText("Other native WP")
    const decision = panel.locator(".native-owner-question")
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

    const overviewCard = overview.getByRole("button").filter({ hasText: "Canonical native WP" })
    await overviewCard.click()
    await expect(decision).toHaveCount(0)
    await expect(panel.locator("[data-native-workroom-title]")).toHaveText("Canonical native WP")
    const workroomNav = panel.locator(".native-workroom-nav")
    await expect.poll(async () => {
      const nav = await workroomNav.boundingBox()
      const back = await workroomNav.getByRole("button", { name: "Back to the board" }).boundingBox()
      return !!nav && !!back && back.width < nav.width / 2 && Math.abs(back.x - nav.x) < 2
    }).toBe(true)
    const evidence = panel.locator(".native-evidence-refs")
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
    await expect.poll(async () => {
      const main = await overview.boundingBox()
      const rail = await sidebar.boundingBox()
      return !!main && !!rail && rail.y >= main.y + main.height && Math.abs(main.x - rail.x) < 2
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
  await panel.locator(".native-view-tabs").getByRole("button", { name: "Execution", exact: true }).click()
  const lanes = panel.locator("[data-native-lane]")
  await expect(lanes).toHaveCount(8)
  const widths = await lanes.evaluateAll((elements) => elements.map((e) => e.getBoundingClientRect().width))
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1)
  await expect(panel.locator('[data-native-lane="archie-plan"]').getByText("Canonical native WP")).toBeVisible()
  await expect(panel.locator('[data-native-lane="entry"]').getByText("Waiting intention")).toBeVisible()
  await expect(panel.locator('[data-native-lane="finished"] [data-native-card-id]')).toHaveCount(0)
  await expect(panel.getByText("Never shown in NAT")).toHaveCount(0)
  const card = panel
    .locator('[data-native-lane="archie-plan"]')
    .getByRole("button")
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
  expect(seen.some((path) => path === "/api/board/native/project/compact-project")).toBe(true)
  expect(seen.some((path) => path.includes("/journal?") && path.includes("after="))).toBe(true)
  const intention = "Browser captured WP\n" + "Long context for the task ".repeat(12) + "unique suffix"
  await panel.getByRole("button", { name: "Capture intention", exact: true }).click()
  await panel.getByLabel("What do you want to build?").fill(intention)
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
