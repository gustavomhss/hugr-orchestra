import { expect, test, type Page } from "@playwright/test"
import { configuration, openAgent, openAgents, saveBar, screen, tab } from "./chapter-agents.fixture"
import { capabilityDetail, setupCapabilities } from "./capability-catalog.fixture"

test.use({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" })

const browser = (page: Page) => screen(page).locator(".agent-skill-browser")
const entry = (page: Page, name: string) => browser(page).locator(`[data-skill-name="${name}"]`)
const summary = (page: Page, name: string) => entry(page, name).locator(":scope > details > summary")

async function openTree(page: Page, scheme: "dark" | "light" = "dark") {
  await setupCapabilities(page, scheme)
  await openAgents(page)
  await openAgent(page, "Backend specialist", true, "backend")
  await tab(page, "Capabilities").click()
  await tab(page, "Skill tree").click()
  await expect(browser(page).locator('[data-top-level="true"]')).toHaveCount(5)
}

test("skill groups retain roots, catalog identities and complete source information", async ({ page }) => {
  await openTree(page)
  await expect(tab(page, "Skill tree")).toContainText("5")
  await expect(browser(page).locator('[data-skill-group="seat"] > ul > li')).toHaveCount(2)
  await expect(browser(page).locator('[data-skill-group="catalog"] > ul > li')).toHaveCount(3)
  await expect(entry(page, "backend-implement-stack")).toHaveCount(0)

  const opener = summary(page, "project-api-contracts")
  await opener.focus()
  await page.keyboard.press("Enter")
  await expect(opener).toBeFocused()
  await expect(entry(page, "project-api-contracts").locator(".agent-skill-description")).toHaveText(
    capabilityDetail.skills[0].description!,
  )
  await expect(entry(page, "project-api-contracts").locator(".agent-skill-location")).toContainText(
    capabilityDetail.skills[0].location,
  )
  await page.keyboard.press("Enter")
  await expect(entry(page, "project-api-contracts").locator(".agent-skill-location")).toBeHidden()
})

test("deep search retains the ancestor path and clearing restores the person's expansion choices", async ({ page }) => {
  await openTree(page)
  await summary(page, "team-stack").click()
  await expect(entry(page, "team-stack-data")).toBeVisible()
  const search = browser(page).getByRole("searchbox", { name: "Search skills and branches" })
  await search.fill("migration checkpoint")
  await expect(browser(page).getByRole("status")).toHaveText("Search matches: 1")
  for (const name of [
    "backend-implement",
    "backend-implement-stack",
    "backend-implement-stack-typescript",
    "backend-implement-stack-typescript-migrations",
  ]) {
    await expect(entry(page, name)).toBeVisible()
    await expect(entry(page, name).locator(":scope > details")).toHaveAttribute("open", "")
  }
  await expect(
    entry(page, "backend-implement-stack-typescript-migrations").locator(".agent-skill-condition"),
  ).toHaveText("Opens when: a migration checkpoint must preserve existing records")
  await expect(entry(page, "team-stack")).toBeHidden()

  await tab(page, "Tools").click()
  await expect(browser(page)).toBeHidden()
  await tab(page, "Skill tree").click()
  await expect(search).toHaveValue("migration checkpoint")
  await browser(page).getByRole("button", { name: "Clear search", exact: true }).click()
  await expect(search).toBeFocused()
  await expect(search).toHaveValue("")
  await expect(entry(page, "team-stack").locator(":scope > details")).toHaveAttribute("open", "")
  await expect(entry(page, "team-stack-data")).toBeVisible()
  await expect(entry(page, "backend-implement").locator(":scope > details")).not.toHaveAttribute("open", "")
  await expect(entry(page, "backend-implement-stack")).toHaveCount(0)
  await browser(page).getByRole("button", { name: "Collapse all", exact: true }).click()
  await expect(entry(page, "team-stack-data")).toHaveCount(0)
  await expect(browser(page).getByRole("button", { name: "Collapse all", exact: true })).toBeDisabled()
})

test("matching a branch permits manual exploration and an empty search has one recovery action", async ({ page }) => {
  await openTree(page)
  const search = browser(page).getByRole("searchbox", { name: "Search skills and branches" })
  await search.fill("bounded work packet")
  await expect(browser(page).getByRole("status")).toHaveText("Search matches: 1")
  await expect(entry(page, "backend-implement-stack")).toBeVisible()
  await expect(entry(page, "backend-implement-stack-typescript")).toHaveCount(0)
  await summary(page, "backend-implement-stack").click()
  await expect(entry(page, "backend-implement-stack-typescript")).toBeVisible()
  await summary(page, "backend-implement-stack").click()
  await expect(entry(page, "backend-implement-stack-typescript")).toHaveCount(0)

  await search.fill("unmatched-knowledge-branch")
  await expect(browser(page).locator('.agent-skill-results[role="status"]')).toHaveText("Search matches: 0")
  await expect(browser(page).getByText("No items match your search.", { exact: true })).toBeVisible()
  await expect(browser(page).getByRole("button", { name: "Clear search", exact: true })).toHaveCount(1)
  await browser(page).getByRole("button", { name: "Clear search", exact: true }).click()
  await expect(search).toBeFocused()
  await expect(browser(page).locator('[data-top-level="true"]')).toHaveCount(5)
})

for (const dirty of [false, true]) {
  test(`capability searches do not save an agent with ${dirty ? "pending" : "unchanged"} configuration`, async ({
    page,
  }) => {
    const mock = await setupCapabilities(page)
    await openAgents(page)
    await openAgent(page, "Backend specialist", true, "backend")
    await configuration(page)
    const description = screen(page).getByLabel("Description")
    await expect(description).toBeEditable()
    const original = await description.inputValue()
    if (dirty) await description.fill("Keep this configuration draft until Save is explicitly activated.")
    await tab(page, "Capabilities").click()

    for (const [name, label, query] of [
      ["Tools", "Search tools", "read"],
      ["Skill tree", "Search skills and branches", "migration checkpoint"],
      ["Toolkit", "Search toolkit", "schema"],
    ] as const) {
      await tab(page, name).click()
      const search = screen(page).getByRole("searchbox", { name: label, exact: true })
      await search.fill(query)
      await search.press("Enter")
      await expect(search).toBeFocused()
      await expect(search).toHaveValue(query)
      await expect(saveBar(page)).toHaveCount(dirty ? 1 : 0)
      expect(mock.writes).toEqual([])
    }

    await configuration(page)
    await expect(description).toHaveValue(
      dirty ? "Keep this configuration draft until Save is explicitly activated." : original,
    )
    expect(mock.writes).toEqual([])
    if (!dirty) return

    await tab(page, "Capabilities").click()
    const save = saveBar(page).getByRole("button", { name: "Save", exact: true })
    await expect(save).toBeEnabled()
    await save.press("Enter")
    await expect(saveBar(page)).toHaveCount(0)
    await expect(
      screen(page).getByText("Project settings saved. Active sessions keep their own model and permission choices.", {
        exact: true,
      }),
    ).toBeVisible()
    expect(mock.writes).toHaveLength(1)
    expect(mock.writes[0]?.body.description).toBe("Keep this configuration draft until Save is explicitly activated.")
  })
}

for (const scheme of ["dark", "light"] as const) {
  for (const size of ["desktop", "compact"] as const) {
    test(`${scheme} ${size}: skill hierarchy and deep-match reading remain usable`, async ({ page }, info) => {
      await page.setViewportSize(size === "desktop" ? { width: 1400, height: 900 } : { width: 560, height: 760 })
      await openTree(page, scheme)
      await expect(browser(page).getByRole("heading", { name: "Packaged with this agent" })).toBeVisible()
      await page.screenshot({ path: info.outputPath(`after-tree-${scheme}-${size}.png`) })
      await browser(page).getByRole("searchbox", { name: "Search skills and branches" }).fill("migration checkpoint")
      const condition = entry(page, "backend-implement-stack-typescript-migrations").locator(".agent-skill-condition")
      await expect(condition).toHaveText("Opens when: a migration checkpoint must preserve existing records")
      await condition.scrollIntoViewIfNeeded()
      if (size === "compact") {
        await page.setViewportSize({ width: 390, height: 760 })
        const branches = browser(page).locator(".agent-skill-summary:visible").filter({ has: page.locator(".agent-skill-count") })
        await expect.poll(() => branches.count()).toBeGreaterThan(0)
        await expect.poll(() => branches.evaluateAll((rows) => rows.every((row) => {
          const bounds = row.getBoundingClientRect()
          const label = row.querySelector(".agent-skill-label")!.getBoundingClientRect()
          const count = row.querySelector(".agent-skill-count")!.getBoundingClientRect()
          return count.width > 0 && count.height > 0 &&
            count.left >= bounds.left - 1 && count.right <= bounds.right + 1 &&
            count.top >= label.bottom - 1
        }))).toBe(true)
        await condition.scrollIntoViewIfNeeded()
        await page.screenshot({ path: info.outputPath(`after-tree-narrow-${scheme}.png`) })
      }
      await expect
        .poll(() => browser(page).evaluate((element) => element.scrollWidth <= element.clientWidth + 1))
        .toBe(true)
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      await page.screenshot({ path: info.outputPath(`after-tree-match-${scheme}-${size}.png`) })
    })
  }
}
