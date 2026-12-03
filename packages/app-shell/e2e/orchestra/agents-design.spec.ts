import { expect, test } from "@playwright/test"
import { auditAccessibility, measureContrast } from "../utils/a11y"
import {
  card,
  configuration,
  dialog,
  directory,
  disclosure,
  nativeAgents,
  openAgent,
  openAgents,
  otherDirectory,
  saveBar,
  saveChanges,
  screen,
  setup,
  tab,
} from "./chapter-agents.fixture"

test.use({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" })

test("model issue filters compose with search and recover an empty result", async ({ page }) => {
  const mock = await setup(page, { models: true })
  await openAgents(page)
  const attention = page.getByRole("button", { name: "Model issues", exact: true })
  await attention.click()
  await expect(attention).toHaveAttribute("aria-pressed", "true")
  const roster = page.getByRole("list", { name: "Configured agents" })
  await expect(roster.getByRole("listitem")).toHaveCount(1)
  await expect(card(page, "review")).toBeVisible()
  const search = page.getByRole("searchbox", { name: "Search agents", exact: true })
  await search.pressSequentially("plan")
  await expect(search).toHaveValue("plan")
  await expect(search).toBeFocused()
  await expect(roster).toHaveCount(0)
  await expect(page.getByText("No agents match your search.", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Clear filters", exact: true }).click()
  await expect(search).toHaveValue("")
  await expect(page.getByRole("button", { name: "All", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(roster.getByRole("listitem")).toHaveCount(5)
  expect(mock.writes).toEqual([])
})

test("Active uses only loaded sessions in this project and stays unknown before its source answers", async ({
  page,
}) => {
  await setup(page, {
    models: true,
    sessions: [
      { id: "ses_working_plan", agent: "plan", directory, title: "Active plan", time: { created: 1, updated: 1 } },
      {
        id: "ses_idle_build",
        agent: "build",
        directory,
        title: "Idle implementation",
        time: { created: 2, updated: 2 },
      },
      {
        id: "ses_other_review",
        agent: "review",
        directory: otherDirectory,
        title: "Other project",
        time: { created: 3, updated: 3 },
      },
    ],
    sessionStatus: {
      ses_working_plan: { type: "busy" },
      ses_idle_build: { type: "idle" },
      ses_other_review: { type: "busy" },
    },
  })
  const gate = Promise.withResolvers<void>()
  await page.route(/\/api\/session\/active(?:\?.*)?$/, async (route) => {
    await gate.promise
    await route.fallback()
  })
  try {
    await openAgents(page)
    const active = page.getByRole("button", { name: "Active", exact: true })
    await expect(active).toBeDisabled()
    await expect(screen(page).locator(".agent-activity")).toHaveCount(0)
    gate.resolve()
    await active.click()
    const roster = page.getByRole("list", { name: "Configured agents" })
    await expect(roster.getByRole("listitem")).toHaveCount(1)
    await expect(card(page, "plan").locator(".agent-row-state")).toHaveText("Active")
    await page.getByRole("button", { name: "All", exact: true }).click()
    await expect(roster.getByRole("listitem")).toHaveCount(5)
    await expect(card(page, "build").locator(".agent-row-state")).toHaveCount(0)
    await expect(card(page, "review").locator(".agent-row-state")).toHaveText("Model issues")
  } finally {
    gate.resolve()
  }
})

test("read-first profile and keyboard tabs preserve drafts and reversible portrait choices", async ({ page }) => {
  const mock = await setup(page, { models: true })
  await openAgents(page)
  await openAgent(page, "plan")
  await expect(screen(page).getByLabel("Description")).toHaveCount(0)
  await expect(screen(page).locator(".agent-profile-description")).toHaveText("Plans repository work")
  await configuration(page)
  await screen(page).getByLabel("Description").fill("Plans changes with care")
  await tab(page, "Configuration").focus()
  await page.keyboard.press("End")
  await expect(tab(page, "Capabilities")).toBeFocused()
  await expect(tab(page, "Capabilities")).toHaveAttribute("aria-selected", "true")
  await page.keyboard.press("Home")
  await expect(tab(page, "Overview")).toBeFocused()
  await expect(saveBar(page)).toBeVisible()
  await configuration(page)
  await expect(screen(page).getByLabel("Description")).toHaveValue("Plans changes with care")
  const avatars = screen(page).getByRole("radiogroup", { name: "Avatar library", exact: true })
  await expect(avatars).toBeHidden()
  await screen(page).getByText("Choose an avatar", { exact: true }).click()
  const avatar = avatars.getByRole("radio", { name: "Avatar 1", exact: true })
  const value = await avatar.getAttribute("value")
  expect(value).toMatch(/^lib:/)
  await avatar.check()
  await expect(avatar).toBeChecked()
  await saveChanges(page)
  await expect(saveBar(page)).toHaveCount(0)
  expect(mock.writes.map((write) => write.body)).toEqual([
    { description: "Plans changes with care", avatar: value, permission: {}, revision: "" },
  ])
})

test("native policy and missing lifecycle metadata never present unsupported edits", async ({ page }) => {
  const mock = await setup(page, {
    models: true,
    roster: [
      ...nativeAgents,
      {
        id: "unknown",
        name: "Older server agent",
        mode: "all",
        permission: [],
        options: {},
      },
    ],
    files: {
      backend: {
        path: `${directory}/.orchestra/agent/backend.md`,
        exists: true,
        revision: "native-r1",
        mode: "primary",
        permission: { edit: "deny" },
      },
    },
  })
  await openAgents(page)
  await openAgent(page, "Backend specialist", true, "backend")
  await expect(screen(page)).toContainText("Native agent")
  await expect(screen(page)).toContainText("Default turn limit")
  await expect(screen(page)).not.toContainText("Unlimited")
  await configuration(page)
  await expect(screen(page).getByLabel("Mode", { exact: true })).toBeDisabled()
  await expect(screen(page).getByLabel("Mode", { exact: true })).toHaveValue("subagent")
  await expect(screen(page).locator("summary").filter({ hasText: "Remove agent" })).toHaveCount(0)
  await disclosure(page, "Tool permissions")
  await expect(screen(page)).toContainText("Permissions are managed by Orchestra for this role.")
  await expect(screen(page).getByLabel("Edit", { exact: true })).toHaveCount(0)
  const rules = screen(page).getByRole("list", { name: "Resolved permission rules" })
  await expect(rules.getByRole("listitem").filter({ hasText: "edit" })).toContainText("Allow")
  await screen(page).getByLabel("Description").fill("Project-specific backend remit")
  await saveChanges(page)
  await expect(saveBar(page)).toHaveCount(0)
  expect(mock.writes[0]?.body).toEqual({
    description: "Project-specific backend remit",
    permission: { edit: "deny" },
    revision: "native-r1",
  })
  await openAgent(page, "Older server agent", true, "unknown")
  await expect(screen(page)).toContainText("Not provided by this server")
  await configuration(page)
  await expect(screen(page).getByLabel("Mode", { exact: true })).toBeDisabled()
  await expect(screen(page).locator("summary").filter({ hasText: "Remove agent" })).toHaveCount(0)
})

test("a dirty profile stays intact until navigation is explicitly discarded", async ({ page }) => {
  const mock = await setup(page, { models: true })
  await openAgents(page)
  await openAgent(page, "maestro")
  await configuration(page)
  const description = screen(page).getByLabel("Description")
  await description.fill("Unsaved conductor remit")
  await screen(page).getByRole("button", { name: "Open Chat", exact: true }).click()
  await expect(page).toHaveURL(/\/orchestra\/agents\/maestro$/)
  await page.getByRole("button", { name: "Keep editing", exact: true }).click()
  await expect(description).toHaveValue("Unsaved conductor remit")
  // Selecting the current row is a no-op; switching rows keeps the draft until the user chooses.
  await card(page, "maestro").getByRole("link").click()
  await expect(page.getByRole("button", { name: "Discard and continue", exact: true })).toHaveCount(0)
  await card(page, "plan").getByRole("link").click()
  await expect(description).toHaveValue("Unsaved conductor remit")
  await page.getByRole("button", { name: "Discard and continue", exact: true }).click()
  await expect(screen(page).getByRole("heading", { level: 2, name: "plan", exact: true })).toBeVisible()
  await openAgent(page, "maestro")
  await configuration(page)
  await expect(description).toHaveValue("Orchestrates repository work")
  expect(mock.writes).toEqual([])
})

test("the directory leaves Atlas unread until Memory is requested and does not turn missing data into zero", async ({
  page,
}) => {
  const mock = await setup(page, { models: true })
  const gate = Promise.withResolvers<void>()
  let reads = 0
  await page.route(/\/api\/atlas\/snapshot(?:\?.*)?$/, async (route) => {
    reads += 1
    await gate.promise
    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ message: "Not provided" }),
    })
  })
  try {
    await openAgents(page)
    await openAgent(page, "plan")
    expect(reads).toBe(0)
    await tab(page, "Capabilities").click()
    await tab(page, "Memory").click()
    await expect.poll(() => reads).toBe(1)
    await expect(tab(page, "Memory").locator(".agent-tab-count")).toHaveCount(0)
    await expect(screen(page)).toContainText("Reading the Atlas…")
    gate.resolve()
    await expect(screen(page)).toContainText("This server does not serve the Atlas.")
    await expect(tab(page, "Memory").locator(".agent-tab-count")).toHaveCount(0)
    expect(mock.writes).toEqual([])
  } finally {
    gate.resolve()
  }
})

for (const scheme of ["dark", "light"] as const) {
  test(`${scheme}: native directory and profile have one compact navigable workspace`, async ({ page }) => {
    const mock = await setup(page, { scheme, models: true, roster: nativeAgents })
    await openAgents(page)
    await expect(page.locator(".agents-heading h1")).toHaveText("Agents")
    await expect(card(page, "Backend specialist").getByRole("link")).toHaveAttribute(
      "href",
      "/orchestra/agents/backend",
    )
    await expect(card(page, "Live").locator(".agent-role")).toHaveText("Direct access")
    await expect(card(page, "Live")).toContainText("Not dispatchable")
    for (const name of ["maestro", "Planning", "Backend specialist", "Research", "Review", "Live"]) {
      const portrait = card(page, name).locator("img.agent-avatar")
      await expect(portrait).toBeVisible()
      await expect
        .poll(() => portrait.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0))
        .toBe(true)
    }
    await expect(screen(page).getByRole("heading", { level: 2, name: "Maestro", exact: true })).toBeVisible()
    await page.screenshot({ path: test.info().outputPath(`agents-native-${scheme}-desktop.png`), fullPage: true })
    await openAgent(page, "Backend specialist", true, "backend")
    await expect(page.locator('.agent-row[aria-current="page"]')).toHaveCount(1)
    await expect(card(page, "Backend specialist").getByRole("link")).toHaveAttribute("aria-current", "page")
    await expect(card(page, "maestro").getByRole("link")).not.toHaveAttribute("aria-current", "page")
    expect(await auditAccessibility(page, [".orchestra-agents"])).toEqual([])
    await page.screenshot({ path: test.info().outputPath(`agent-native-${scheme}-profile.png`), fullPage: true })
    const contrast = await measureContrast(page, [
      { name: "Heading", selector: ".agents-heading" },
      { name: "Roster", selector: ".agents-grid" },
      { name: "Profile", selector: ".agent-profile" },
    ])
    await test.info().attach(`agents-native-${scheme}-contrast.json`, {
      body: JSON.stringify(contrast, null, 2),
      contentType: "application/json",
    })
    for (const result of contrast) expect.soft(result.ratio, result.name).toBeGreaterThanOrEqual(result.required)
    expect(mock.writes).toEqual([])
  })

  test(`${scheme}: narrow list, profile and creation preserve navigation and reachable controls`, async ({ page }) => {
    const mock = await setup(page, { scheme, models: true, roster: nativeAgents })
    await openAgents(page)
    await page.setViewportSize({ width: 560, height: 760 })
    const chapter = page.locator(".orchestra-agents")
    await expect(card(page, "maestro")).toBeVisible()
    await expect(screen(page)).toBeHidden()
    await expect.poll(() => chapter.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    expect(await auditAccessibility(page, [".orchestra-agents"])).toEqual([])
    await page.screenshot({ path: test.info().outputPath(`agents-${scheme}-narrow.png`), fullPage: true })
    const search = page.getByRole("searchbox", { name: "Search agents", exact: true })
    await search.fill("backend")
    await openAgent(page, "Backend specialist", true, "backend")
    await expect(search).toBeHidden()
    await expect(screen(page).locator(".agent-profile-description")).toBeVisible()
    await expect
      .poll(() => screen(page).evaluate((element) => element.scrollWidth <= element.clientWidth + 1))
      .toBe(true)
    expect(await auditAccessibility(page, [".agent-screen"])).toEqual([])
    await page.screenshot({ path: test.info().outputPath(`agent-${scheme}-narrow.png`), fullPage: true })
    await screen(page).getByRole("button", { name: "Agents", exact: true }).click()
    await expect(search).toBeVisible()
    await expect(search).toHaveValue("backend")
    const create = page.getByRole("button", { name: "Create agent", exact: true })
    await create.click()
    const form = dialog(page)
    await expect(form.getByRole("heading", { name: "Create agent", exact: true })).toBeVisible()
    await expect.poll(() => form.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await expect(form.getByRole("button", { name: "Save", exact: true })).toBeInViewport()
    for (const name of ["Save", "Cancel"]) {
      const button = form.getByRole("button", { name, exact: true })
      await expect(button).toHaveCSS("height", "30px")
      await expect(button).toHaveCSS("border-radius", "6px")
    }
    const allowance = form.getByRole("spinbutton", { name: "Provider-turn allowance", exact: true })
    await expect(allowance).toBeEditable()
    await expect(allowance).toHaveValue("")
    await expect
      .poll(() =>
        allowance.evaluate((element) => {
          const placeholder = getComputedStyle(element, "::placeholder")
          const expected = document.createElement("span").style
          expected.color = getComputedStyle(element).getPropertyValue("--mx-dim")
          return { sharedColor: placeholder.color === expected.color, opacity: placeholder.opacity }
        }),
      )
      .toEqual({ sharedColor: true, opacity: "1" })
    const body = form.locator(".mx-dialog-body")
    await expect.poll(() => body.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
    await expect(body).not.toHaveCSS("mask-image", "none")
    expect(await auditAccessibility(page, ["dialog.agents-dialog"])).toEqual([])
    await page.screenshot({ path: test.info().outputPath(`agent-create-${scheme}-narrow.png`) })
    await page.keyboard.press("Escape")
    await expect(form).toHaveCount(0)
    await expect(create).toBeFocused()
    expect(mock.writes).toEqual([])
  })
}
