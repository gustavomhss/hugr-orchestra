import { expect, test } from "@playwright/test"
import { auditAccessibility, measureContrast } from "../utils/a11y"
import {
  card,
  dialog,
  directory,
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

test("attention filters compose with typed search and can recover an empty result", async ({ page }) => {
  const mock = await setup(page, { models: true })
  await openAgents(page)
  const attention = page.getByRole("button", { name: "Needs attention", exact: true })
  await attention.click()
  await expect(attention).toHaveAttribute("aria-pressed", "true")
  const roster = page.getByRole("list", { name: "Configured agents" })
  await expect(roster.getByRole("listitem")).toHaveCount(1)
  await expect(card(page, "review")).toBeVisible()
  await expect(card(page, "plan")).toHaveCount(0)
  const search = page.getByRole("searchbox", { name: "Search agents", exact: true })
  await search.pressSequentially("plan")
  await expect(search).toHaveValue("plan")
  await expect(search).toBeFocused()
  await expect(roster).toHaveCount(0)
  await expect(page.getByText("No agents match your search.", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Clear filters", exact: true }).click()
  await expect(search).toHaveValue("")
  await expect(page.getByRole("button", { name: "All agents", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(roster.getByRole("listitem")).toHaveCount(5)
  expect(mock.writes).toEqual([])
})

test("Working includes only agents with an active session in this project", async ({ page }) => {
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
        title: "Active review in another project",
        time: { created: 3, updated: 3 },
      },
    ],
    sessionStatus: {
      ses_working_plan: { type: "busy" },
      ses_idle_build: { type: "idle" },
      ses_other_review: { type: "busy" },
    },
  })
  const gate = { release: () => {} }
  const activity = new Promise<void>((resolve) => {
    gate.release = resolve
  })
  await page.route(/\/api\/session\/active(?:\?.*)?$/, async (route) => {
    await activity
    await route.fallback()
  })
  await openAgents(page)
  const working = page.getByRole("button", { name: "Working", exact: true })
  await expect(working).toBeDisabled()
  await expect(working).toContainText("–")
  gate.release()
  await working.click()
  const roster = page.getByRole("list", { name: "Configured agents" })
  await expect(roster.getByRole("listitem")).toHaveCount(1)
  await expect(card(page, "plan")).toBeVisible()
  await expect(card(page, "plan")).toContainText("Working")
  await expect(card(page, "build")).toHaveCount(0)
  await expect(card(page, "review")).toHaveCount(0)
  await expect(card(page, "maestro")).toHaveCount(0)
  await page.getByRole("button", { name: "All agents", exact: true }).click()
  await expect(roster.getByRole("listitem")).toHaveCount(5)
})

test("detail keyboard navigation keeps a draft and avatar selection stays reversible", async ({ page }) => {
  const mock = await setup(page, { models: true })
  await openAgents(page)
  await openAgent(page, "plan")
  await page.screenshot({ path: test.info().outputPath("agent-overview-desktop.png"), fullPage: true })
  await screen(page).getByLabel("Description").fill("Plans changes with care")
  await tab(page, "Overview").focus()
  await page.keyboard.press("End")
  await expect(tab(page, "Memory")).toBeFocused()
  await expect(tab(page, "Memory")).toHaveAttribute("aria-selected", "true")
  await page.keyboard.press("Home")
  await expect(tab(page, "Overview")).toBeFocused()
  await expect(tab(page, "Overview")).toHaveAttribute("aria-selected", "true")
  await expect(screen(page).getByLabel("Description")).toHaveValue("Plans changes with care")
  await expect(saveBar(page)).toBeVisible()

  const avatars = screen(page).getByRole("radiogroup", { name: "Avatar library", exact: true })
  await expect(avatars).toBeHidden()
  await screen(page).getByText("Choose an avatar", { exact: true }).click()
  await expect(avatars).toBeVisible()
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

for (const scheme of ["dark", "light"] as const) {
  test(`${scheme}: narrow roster, detail and creation keep their controls reachable`, async ({ page }) => {
    const mock = await setup(page, { scheme, models: true })
    await openAgents(page)
    await page.setViewportSize({ width: 560, height: 760 })
    const chapter = page.locator(".orchestra-agents")
    await expect(card(page, "maestro")).toBeVisible()
    await expect.poll(() => chapter.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    expect(await auditAccessibility(page, [".orchestra-agents"])).toEqual([])
    const contrast = await measureContrast(page, [
      { name: "Agents page heading", selector: ".orchestra-agents .mx-heading" },
      { name: "Agents filters", selector: ".agents-filters" },
      { name: "Agent cards", selector: ".agents-grid .agent" },
    ])
    await page.screenshot({ path: test.info().outputPath(`agents-${scheme}-narrow.png`), fullPage: true })

    await openAgent(page, "plan")
    await expect(screen(page).getByLabel("Description")).toBeVisible()
    await expect
      .poll(() => screen(page).evaluate((element) => element.scrollWidth <= element.clientWidth + 1))
      .toBe(true)
    expect(await auditAccessibility(page, [".agent-screen"])).toEqual([])
    contrast.push(
      ...(await measureContrast(page, [
        { name: "Agent identity", selector: ".agent-screen .agent-hero" },
        { name: "Agent view tabs", selector: ".agent-screen .agent-tabs" },
        { name: "Agent configuration", selector: ".agent-screen .agent-panel" },
      ])),
    )
    await page.screenshot({ path: test.info().outputPath(`agent-${scheme}-narrow.png`), fullPage: true })
    await screen(page).getByRole("button", { name: "Agents", exact: true }).click()

    const create = page.getByRole("button", { name: "Create agent", exact: true })
    await create.click()
    const form = dialog(page)
    await expect(form.getByRole("heading", { name: "Create agent", exact: true })).toBeVisible()
    await expect.poll(() => form.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    await expect(form.getByRole("button", { name: "Save", exact: true })).toBeInViewport()
    expect(await auditAccessibility(page, ["dialog.agents-dialog"])).toEqual([])
    contrast.push(...(await measureContrast(page, [{ name: "Create agent dialog", selector: "dialog.agents-dialog" }])))
    await test.info().attach(`agents-${scheme}-contrast.json`, {
      body: JSON.stringify(contrast, null, 2),
      contentType: "application/json",
    })
    for (const result of contrast) expect.soft(result.ratio, result.name).toBeGreaterThanOrEqual(result.required)
    await page.screenshot({ path: test.info().outputPath(`agent-create-${scheme}-narrow.png`) })
    await page.keyboard.press("Escape")
    await expect(form).toHaveCount(0)
    await expect(create).toBeFocused()
    expect(mock.writes).toEqual([])
  })
}
