import { expect, test, type Page } from "@playwright/test"
import { librarySkills, setupCapabilities } from "./capability-catalog.fixture"
import { directory, serverA } from "./chapter-agents.fixture"
import { expandAdvanced } from "./compact-navigation.fixture"

test("source filters and search describe only the registered catalog", async ({ page }) => {
  const mock = await setupCapabilities(page)
  await page.setViewportSize({ width: 1400, height: 900 })
  await openLibrary(page)
  const chapter = page.locator('[data-chapter="skills"]')
  const catalog = chapter.getByRole("list", { name: "Registered skills", exact: true })
  const filters = chapter.getByRole("group", { name: "Filter by source", exact: true })
  await expect(catalog.getByRole("heading", { level: 3 })).toHaveText(librarySkills.map((skill) => skill.name))
  await expect(filters.getByRole("button")).toHaveText([/^All sources\s*4$/, /^Project\s*2$/, /^Global\s*1$/, /^Built-in\s*1$/])
  await expect(filters.getByRole("button", { name: /^All sources/ })).toHaveAttribute("aria-pressed", "true")
  await expect(chapter.getByText("Showing 4 of 4", { exact: true })).toBeVisible()
  expect(mock.observed.reads).toEqual([])

  await filters.getByRole("button", { name: /^Global/ }).click()
  await expect(catalog.getByRole("heading", { level: 3 })).toHaveText(["Writing notes"])
  await expect(chapter.getByText("Showing 1 of 4", { exact: true })).toBeVisible()
  await expect(filters.getByRole("button", { name: /^Global/ })).toHaveAttribute("aria-pressed", "true")
  const search = chapter.getByRole("textbox", { name: "Search skills", exact: true })
  await search.fill("compatibility")
  await expect(catalog).toHaveCount(0)
  await expect(chapter.getByRole("status")).toHaveText("No skills match your search.")
  await expect(filters.getByRole("button")).toHaveText([/^All sources\s*1$/, /^Project\s*1$/, /^Global\s*0$/, /^Built-in\s*0$/])
  await expect(chapter.getByText("Showing 0 of 4", { exact: true })).toBeVisible()

  await chapter.getByRole("button", { name: "Clear filters", exact: true }).click()
  await expect(search).toHaveValue("")
  await expect(filters.getByRole("button", { name: /^All sources/ })).toHaveAttribute("aria-pressed", "true")
  await expect(catalog.getByRole("heading", { level: 3 })).toHaveText(librarySkills.map((skill) => skill.name))
  await filters.getByRole("button", { name: /^Built-in/ }).click()
  await expect(catalog.getByRole("heading", { level: 3 })).toHaveText(["Workspace guidance"])
  await expect(catalog.getByRole("button", { name: "Read", exact: true })).toBeEnabled()
  await expect(chapter.getByRole("switch")).toHaveCount(0)
  expect(mock.observed.reads).toEqual([])
})

test("a failed skill read stays on its card and retries without losing the catalog", async ({ page }) => {
  const mock = await setupCapabilities(page)
  mock.observed.failRead = true
  await page.setViewportSize({ width: 1400, height: 900 })
  await openLibrary(page)
  const chapter = page.locator('[data-chapter="skills"]')
  const catalog = chapter.getByRole("list", { name: "Registered skills", exact: true })
  const card = catalog.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "API contracts", exact: true }) })
  await card.getByRole("button", { name: "Read & edit", exact: true }).click()
  await expect(card.getByRole("alert")).toContainText("Could not open API contracts.")
  await expect(catalog.getByRole("heading", { level: 3 })).toHaveText(librarySkills.map((skill) => skill.name))
  await expect(chapter.getByRole("textbox", { name: "Search skills", exact: true })).toBeEnabled()
  await expect(chapter.getByRole("button", { name: "Add skill", exact: true })).toBeEnabled()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  expect(mock.observed.reads).toEqual(["API contracts"])

  mock.observed.failRead = false
  await card.getByRole("button", { name: "Try again", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Read API contracts", exact: true })
  await expect(dialog.getByRole("heading", { name: "Before a change", exact: true })).toBeVisible()
  await expect(card.getByRole("alert")).toHaveCount(0)
  expect(mock.observed.reads).toEqual(["API contracts", "API contracts"])
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(catalog.getByRole("heading", { level: 3 })).toHaveText(librarySkills.map((skill) => skill.name))
})

test("Markdown reading, exact source and read-only access never submit a skill", async ({ page }) => {
  const mock = await setupCapabilities(page)
  const writes: string[] = []
  page.on("request", (request) => {
    const url = new URL(request.url())
    if (url.origin === serverA && url.pathname === "/api/skill" && request.method() !== "GET")
      writes.push(request.method())
  })
  await page.setViewportSize({ width: 1400, height: 900 })
  await openLibrary(page)
  const chapter = page.locator('[data-chapter="skills"]')
  const catalog = chapter.getByRole("list", { name: "Registered skills", exact: true })
  const editable = catalog.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "API contracts", exact: true }) })
  await editable.getByRole("button", { name: "Read & edit", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toHaveAccessibleName("Read API contracts")
  await expect(dialog.getByRole("article", { name: "Instructions", exact: true }).getByRole("heading", { name: "Before a change", exact: true })).toBeVisible()
  await expect(dialog.getByRole("listitem")).toHaveText([
    "Read the current contract.",
    "Identify consumers and compatibility expectations.",
    "Record the checks that prove the new behavior.",
  ])
  await expect(dialog.getByRole("button", { name: "Preview", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(dialog.getByRole("button", { name: "Edit", exact: true })).toBeEnabled()
  await expect(dialog.getByRole("button", { name: "Save", exact: true })).toHaveCount(0)
  await expect(dialog.locator("form")).toHaveCount(0)
  await dialog.getByRole("button", { name: "Source", exact: true }).click()
  const source = dialog.getByRole("textbox", { name: "Instructions", exact: true })
  await expect(source).toHaveValue(librarySkills[0].content)
  await expect(source).not.toBeEditable()
  await source.focus()
  await page.keyboard.press("Enter")
  await expect(source).toHaveValue(librarySkills[0].content)
  await expect(dialog).toHaveAccessibleName("Read API contracts")
  expect(writes).toEqual([])
  await dialog.getByRole("button", { name: "Preview", exact: true }).click()
  await expect(dialog.getByRole("heading", { name: "Before a change", exact: true })).toBeVisible()
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click()
  await expect(dialog).toHaveCount(0)

  for (const skill of librarySkills.filter((skill) => skill.name === "Writing notes" || skill.name === "Workspace guidance")) {
    const card = catalog.getByRole("listitem").filter({ has: page.getByRole("heading", { name: skill.name, exact: true }) })
    await card.getByRole("button", { name: "Read", exact: true }).click()
    await expect(dialog).toHaveAccessibleName(`Read ${skill.name}`)
    await dialog.getByRole("button", { name: "Source", exact: true }).click()
    await expect(source).toHaveValue(skill.content)
    await expect(source).not.toBeEditable()
    await expect(dialog.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0)
    await expect(dialog.getByRole("button", { name: "Save", exact: true })).toHaveCount(0)
    await expect(dialog.getByRole("button", { name: "Remove skill", exact: true })).toHaveCount(0)
    await expect(dialog.locator("form")).toHaveCount(0)
    await source.focus()
    await page.keyboard.press("Enter")
    await expect(source).toHaveValue(skill.content)
    await page.keyboard.press("Escape")
    await expect(dialog).toHaveCount(0)
  }
  expect(mock.observed.reads).toEqual(["API contracts", "Writing notes", "Workspace guidance"])
  expect(writes).toEqual([])
})

test("nested reference images stay in exact source without loading external content", async ({ page }) => {
  await setupCapabilities(page)
  const content = "# Image guidance\n\n- ![Reference diagram][diagram]\n\n[diagram]: https://skills.example.invalid/guide.png\n"
  const imageRequests: string[] = []
  await page.route("https://skills.example.invalid/**", async (route) => {
    imageRequests.push(route.request().url())
    await route.abort()
  })
  await page.route((url) => url.origin === serverA && url.pathname === "/api/skill/by-name", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ location: { directory }, data: { ...librarySkills[0], content } }),
    })
  })
  await page.setViewportSize({ width: 1400, height: 900 })
  await openLibrary(page)
  const card = page.getByRole("list", { name: "Registered skills", exact: true }).getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "API contracts", exact: true }) })
  await card.getByRole("button", { name: "Read & edit", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Read API contracts", exact: true })
  await expect(dialog.getByRole("button", { name: "Source", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(dialog.getByRole("button", { name: "Preview", exact: true })).toBeDisabled()
  await expect(dialog.getByRole("textbox", { name: "Instructions", exact: true })).toHaveValue(content)
  await expect(dialog.locator("script, img, b")).toHaveCount(0)
  expect(imageRequests).toEqual([])
})

for (const scheme of ["dark", "light"] as const) {
  for (const viewport of [
    { name: "desktop", width: 1400, height: 900 },
    { name: "compact", width: 560, height: 760 },
  ]) {
    test(`Skills library and reader · ${scheme} · ${viewport.name}`, async ({ page }, info) => {
      await setupCapabilities(page, scheme)
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await openLibrary(page)
      const chapter = page.locator('[data-chapter="skills"]')
      const catalog = chapter.getByRole("list", { name: "Registered skills", exact: true })
      await expect(catalog.getByRole("heading", { level: 3 })).toHaveText(librarySkills.map((skill) => skill.name))
      await expect(chapter.getByText("Showing 4 of 4", { exact: true })).toBeVisible()
      await page.evaluate(async () => { await document.fonts.ready })
      expect(await chapter.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
      await page.screenshot({ path: info.outputPath(`skills-library-${scheme}-${viewport.name}.png`), animations: "disabled" })

      const card = catalog.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "API contracts", exact: true }) })
      await card.getByRole("button", { name: "Read & edit", exact: true }).click()
      const dialog = page.getByRole("dialog", { name: "Read API contracts", exact: true })
      await expect(dialog.getByRole("heading", { name: "Before a change", exact: true })).toBeVisible()
      await expect(dialog.getByRole("button", { name: "Source", exact: true })).toBeEnabled()
      await expect(dialog.getByRole("button", { name: "Edit", exact: true })).toBeInViewport()
      expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
      await page.screenshot({ path: info.outputPath(`skills-reader-${scheme}-${viewport.name}.png`), animations: "disabled" })
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click()
      await expect(dialog).toHaveCount(0)
    })
  }
}

async function openLibrary(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale: "en" }))
  })
  await page.goto("/", { waitUntil: "domcontentloaded" })
  const width = page.viewportSize()?.width ?? 1400
  if (width < 768) await page.getByRole("button", { name: "Navigation", exact: true }).click()
  if (width >= 768 && width < 1024)
    await page.locator('[data-slot="titlebar-v2"]').getByRole("button", { name: "Expand sidebar", exact: true }).click()
  await expandAdvanced(page)
  await page.locator('[data-component="orchestra-sidebar"]').getByRole("button", { name: "Skills", exact: true }).click()
  await expect(page).toHaveURL(/\/orchestra\/skills$/)
  await expect(page.locator('[data-chapter="skills"]').getByRole("heading", { level: 1, name: "Skills", exact: true })).toBeVisible()
}
