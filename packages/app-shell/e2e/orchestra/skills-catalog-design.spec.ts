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
  await expect(filters.getByRole("button")).toHaveText([
    /^All sources\s*4$/,
    /^Project\s*2$/,
    /^Global\s*1$/,
    /^Built-in\s*1$/,
  ])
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
  await expect(filters.getByRole("button")).toHaveText([
    /^All sources\s*1$/,
    /^Project\s*1$/,
    /^Global\s*0$/,
    /^Built-in\s*0$/,
  ])
  await expect(chapter.getByText("Showing 0 of 4", { exact: true })).toBeVisible()

  await page.setViewportSize({ width: 390, height: 740 })
  const buttons = filters.getByRole("button")
  await expect.poll(() => buttons.evaluateAll((rows) => {
    const bounds = rows[0]!.parentElement!.getBoundingClientRect()
    const boxes = rows.map((row) => row.getBoundingClientRect())
    return boxes.length === 4 && boxes.every((box) =>
      box.height >= 36 && box.width > 0 && box.left >= bounds.left - 1 && box.right <= bounds.right + 1) &&
      Math.abs(boxes[0]!.top - boxes[1]!.top) <= 1 && boxes[2]!.top >= boxes[0]!.bottom - 1
  })).toBe(true)
  await chapter
    .locator(".skills-catalog-toolbar")
    .getByRole("button", { name: "Clear filters", exact: true })
    .press("Enter")
  await expect(search).toBeFocused()
  await expect(search).toHaveValue("")
  await expect(filters.getByRole("button", { name: /^All sources/ })).toHaveAttribute("aria-pressed", "true")
  await expect(catalog.getByRole("heading", { level: 3 })).toHaveText(librarySkills.map((skill) => skill.name))
  await filters.getByRole("button", { name: /^Built-in/ }).click()
  await expect(catalog.getByRole("heading", { level: 3 })).toHaveText(["Workspace guidance"])
  await expect(catalog.getByRole("button", { name: "Read", exact: true })).toBeEnabled()
  await expect(chapter.getByRole("switch")).toHaveCount(0)
  expect(mock.observed.reads).toEqual([])

  await search.fill("no-matching-skill")
  await expect(catalog).toHaveCount(0)
  const empty = chapter.locator(".orchestra-skills-empty")
  await expect(empty.getByRole("status")).toHaveText("No skills match your search.")
  await empty.getByRole("button", { name: "Clear filters", exact: true }).press("Enter")
  await expect(search).toBeFocused()
  await expect(search).toHaveValue("")
  await expect(filters.getByRole("button", { name: /^All sources/ })).toHaveAttribute("aria-pressed", "true")
  await expect(catalog.getByRole("heading", { level: 3 })).toHaveText(librarySkills.map((skill) => skill.name))
  expect(mock.observed.reads).toEqual([])
})

test("a failed skill read stays on its card and retries without losing the catalog", async ({ page }) => {
  const mock = await setupCapabilities(page)
  mock.observed.failRead = true
  await page.setViewportSize({ width: 1400, height: 900 })
  await openLibrary(page)
  const chapter = page.locator('[data-chapter="skills"]')
  const catalog = chapter.getByRole("list", { name: "Registered skills", exact: true })
  const card = catalog
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "API contracts", exact: true }) })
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

test("a changed skill source can reload without discarding the catalog or its read error", async ({ page }) => {
  await setupCapabilities(page)
  const moved = { ...librarySkills[0], location: "/home/user/.config/orchestra/skills/api-contracts/SKILL.md" }
  const response = { moved: false, fail: false, hold: false, catalogs: 0, reads: 0 }
  const held = { release: () => {} }
  const released = new Promise<void>((resolve) => {
    held.release = resolve
  })
  await page.route(
    (url) => url.origin === serverA && url.pathname === "/api/skill/catalog",
    async (route) => {
      response.catalogs += 1
      if (response.hold) await released
      if (response.fail)
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          headers: { "access-control-allow-origin": "*" },
          body: JSON.stringify({ message: "Catalog could not be refreshed." }),
        })
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({
          location: { directory },
          data: librarySkills.map(({ content, ...skill }) =>
            response.moved && skill.name === moved.name ? { ...skill, location: moved.location } : skill,
          ),
        }),
      })
    },
  )
  await page.route(
    (url) => url.origin === serverA && url.pathname === "/api/skill/by-name",
    async (route) => {
      if (new URL(route.request().url()).searchParams.get("name") !== moved.name) return route.fallback()
      response.reads += 1
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ location: { directory }, data: moved }),
      })
    },
  )
  await page.setViewportSize({ width: 1400, height: 900 })
  await openLibrary(page)
  const chapter = page.locator('[data-chapter="skills"]')
  const search = chapter.getByRole("textbox", { name: "Search skills", exact: true })
  await search.fill("contracts")
  const catalog = chapter.getByRole("list", { name: "Registered skills", exact: true })
  const card = catalog
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: moved.name, exact: true }) })
  await card.getByRole("button", { name: "Read & edit", exact: true }).click()
  await expect(card.getByRole("alert")).toContainText("Reload the catalog and try again.")
  await expect(card).toHaveAttribute("data-skill-location", librarySkills[0].location)
  await expect(page.getByRole("dialog")).toHaveCount(0)

  response.moved = true
  response.fail = true
  response.hold = true
  await chapter.getByRole("button", { name: "Reload list", exact: true }).click()
  await expect(chapter.getByRole("button", { name: "Reloading…", exact: true })).toBeDisabled()
  await expect(catalog.getByRole("heading", { level: 3 })).toHaveText([moved.name])
  await expect(card.getByRole("alert")).toContainText("Reload the catalog and try again.")
  await expect(search).toHaveValue("contracts")
  held.release()
  await expect(chapter.getByRole("alert").filter({ hasText: "Could not refresh skills." })).toContainText(
    "The previous catalog is still shown.",
  )
  await expect(card.getByRole("alert")).toContainText("Reload the catalog and try again.")
  await expect(card).toHaveAttribute("data-skill-location", librarySkills[0].location)

  response.fail = false
  response.hold = false
  await chapter.getByRole("button", { name: "Reload list", exact: true }).click()
  await expect(card).toHaveAttribute("data-skill-location", moved.location)
  await expect(chapter.getByRole("alert")).toHaveCount(0)
  await expect(search).toHaveValue("contracts")
  await expect(card.getByRole("button", { name: "Read", exact: true })).toBeEnabled()
  await card.getByRole("button", { name: "Read", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: `Read ${moved.name}`, exact: true })
  await expect(
    dialog.getByText(`Stored at ${moved.location}. Global skills are read-only here.`, { exact: true }),
  ).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0)
  await dialog.getByRole("button", { name: "Source", exact: true }).click()
  await expect(dialog.getByRole("textbox", { name: "Instructions", exact: true })).toHaveValue(moved.content)
  expect(response.catalogs).toBe(3)
  expect(response.reads).toBe(2)
})

test("a successful save replaces the stale catalog and clears an earlier refresh failure", async ({ page }) => {
  await setupCapabilities(page)
  const response = { fail: false, catalogs: 0, skills: librarySkills.map((skill) => ({ ...skill })) }
  const writes: unknown[] = []
  await page.route(
    (url) => url.origin === serverA && url.pathname === "/api/skill/catalog",
    async (route) => {
      response.catalogs += 1
      if (response.fail)
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          headers: { "access-control-allow-origin": "*" },
          body: JSON.stringify({ message: "Catalog could not be refreshed." }),
        })
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ location: { directory }, data: response.skills.map(({ content, ...skill }) => skill) }),
      })
    },
  )
  await page.route(
    (url) => url.origin === serverA && url.pathname === "/api/skill",
    async (route) => {
      if (route.request().method() !== "PUT") return route.fallback()
      const input = route.request().postDataJSON() as {
        name: string
        description: string
        content: string
        path: string
        mtime: number
      }
      writes.push(input)
      response.skills = response.skills.map((skill) =>
        skill.location === input.path
          ? {
              ...skill,
              name: input.name,
              description: input.description,
              content: input.content,
              mtime: skill.mtime + 1,
            }
          : skill,
      )
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({
          location: { directory },
          data: response.skills.find((skill) => skill.location === input.path),
        }),
      })
    },
  )
  await page.setViewportSize({ width: 1400, height: 900 })
  await openLibrary(page)
  const chapter = page.locator('[data-chapter="skills"]')
  const catalog = chapter.getByRole("list", { name: "Registered skills", exact: true })
  const card = catalog
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "API contracts", exact: true }) })
  await expect(card.getByText(librarySkills[0].description, { exact: true })).toBeVisible()
  response.fail = true
  await chapter.getByRole("button", { name: "Reload list", exact: true }).click()
  await expect(chapter.getByRole("alert")).toContainText("The previous catalog is still shown.")

  await card.getByRole("button", { name: "Read & edit", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("button", { name: "Edit", exact: true }).click()
  await expect(dialog).toHaveAccessibleName("Edit API contracts")
  const description = "Updated API conventions with reviewed compatibility evidence."
  await dialog.getByRole("textbox", { name: "Description", exact: true }).fill(description)
  response.fail = false
  await dialog.getByRole("button", { name: "Save", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(card.getByText(description, { exact: true })).toBeVisible()
  await expect(card.getByText(librarySkills[0].description, { exact: true })).toHaveCount(0)
  await expect(chapter.getByRole("alert")).toHaveCount(0)
  expect(writes).toEqual([
    {
      name: librarySkills[0].name,
      description,
      content: librarySkills[0].content,
      path: librarySkills[0].location,
      mtime: librarySkills[0].mtime,
    },
  ])
  expect(response.catalogs).toBe(3)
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
  const editable = catalog
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "API contracts", exact: true }) })
  await editable.getByRole("button", { name: "Read & edit", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toHaveAccessibleName("Read API contracts")
  await expect(
    dialog
      .getByRole("article", { name: "Instructions", exact: true })
      .getByRole("heading", { name: "Before a change", exact: true }),
  ).toBeVisible()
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

  for (const skill of librarySkills.filter(
    (skill) => skill.name === "Writing notes" || skill.name === "Workspace guidance",
  )) {
    const card = catalog
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading", { name: skill.name, exact: true }) })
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
  const content =
    "# Image guidance\n\n- ![Reference diagram][diagram]\n\n[diagram]: https://skills.example.invalid/guide.png\n"
  const imageRequests: string[] = []
  await page.route("https://skills.example.invalid/**", async (route) => {
    imageRequests.push(route.request().url())
    await route.abort()
  })
  await page.route(
    (url) => url.origin === serverA && url.pathname === "/api/skill/by-name",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ location: { directory }, data: { ...librarySkills[0], content } }),
      })
    },
  )
  await page.setViewportSize({ width: 1400, height: 900 })
  await openLibrary(page)
  const card = page
    .getByRole("list", { name: "Registered skills", exact: true })
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "API contracts", exact: true }) })
  await card.getByRole("button", { name: "Read & edit", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Read API contracts", exact: true })
  await expect(dialog.getByRole("button", { name: "Source", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(dialog.getByRole("button", { name: "Preview", exact: true })).toBeDisabled()
  await expect(dialog.getByRole("textbox", { name: "Instructions", exact: true })).toHaveValue(content)
  await expect(dialog.locator("script, img, b")).toHaveCount(0)
  expect(imageRequests).toEqual([])
})

test("ordinary links with a title remain available in the reading preview", async ({ page }) => {
  await setupCapabilities(page)
  const content = `See [API reference](https://example.invalid/api "A contributor's guide").`
  await page.route(
    (url) => url.origin === serverA && url.pathname === "/api/skill/by-name",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ location: { directory }, data: { ...librarySkills[0], content } }),
      })
    },
  )
  await page.setViewportSize({ width: 1400, height: 900 })
  await openLibrary(page)
  const card = page
    .getByRole("list", { name: "Registered skills", exact: true })
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "API contracts", exact: true }) })
  await card.getByRole("button", { name: "Read & edit", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Read API contracts", exact: true })
  await expect(dialog.getByRole("button", { name: "Preview", exact: true })).toHaveAttribute("aria-pressed", "true")
  const link = dialog.getByRole("link", { name: "API reference", exact: true })
  await expect(link).toHaveAttribute("href", "https://example.invalid/api")
  await expect(link).toHaveAttribute("title", "A contributor's guide")
  await dialog.getByRole("button", { name: "Source", exact: true }).click()
  await expect(dialog.getByRole("textbox", { name: "Instructions", exact: true })).toHaveValue(content)
})

for (const example of [
  {
    name: "link title",
    content: `[guide](https://example.invalid '"><img src="https://skills.example.invalid/title.png">')`,
  },
  {
    name: "link destination",
    content: `[guide](https://example.invalid/"><img/src="https://skills.example.invalid/destination.png">)`,
  },
  {
    name: "escaped link label",
    content: `[\\<img src="https://skills.example.invalid/label.png">](https://example.invalid)`,
  },
]) {
  test(`markup in a ${example.name} cannot load external content`, async ({ page }) => {
    await setupCapabilities(page)
    const externalRequests: string[] = []
    await page.route("https://skills.example.invalid/**", async (route) => {
      externalRequests.push(route.request().url())
      await route.abort()
    })
    await page.route(
      (url) => url.origin === serverA && url.pathname === "/api/skill/by-name",
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "access-control-allow-origin": "*" },
          body: JSON.stringify({ location: { directory }, data: { ...librarySkills[0], content: example.content } }),
        })
      },
    )
    await page.setViewportSize({ width: 1400, height: 900 })
    await openLibrary(page)
    const card = page
      .getByRole("list", { name: "Registered skills", exact: true })
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading", { name: "API contracts", exact: true }) })
    await card.getByRole("button", { name: "Read & edit", exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "Read API contracts", exact: true })
    await expect(dialog.getByRole("button", { name: "Source", exact: true })).toHaveAttribute("aria-pressed", "true")
    await expect(dialog.getByRole("button", { name: "Preview", exact: true })).toBeDisabled()
    await expect(dialog.getByRole("textbox", { name: "Instructions", exact: true })).toHaveValue(example.content)
    await expect(dialog.locator("script, img, form, iframe")).toHaveCount(0)
    expect(externalRequests).toEqual([])
  })
}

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
      await page.evaluate(async () => {
        await document.fonts.ready
      })
      expect(await chapter.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
      await page.screenshot({
        path: info.outputPath(`skills-library-${scheme}-${viewport.name}.png`),
        animations: "disabled",
      })

      const card = catalog
        .getByRole("listitem")
        .filter({ has: page.getByRole("heading", { name: "API contracts", exact: true }) })
      await card.getByRole("button", { name: "Read & edit", exact: true }).click()
      const dialog = page.getByRole("dialog", { name: "Read API contracts", exact: true })
      await expect(dialog.getByRole("heading", { name: "Before a change", exact: true })).toBeVisible()
      await expect(dialog.getByRole("button", { name: "Source", exact: true })).toBeEnabled()
      await expect(dialog.getByRole("button", { name: "Edit", exact: true })).toBeInViewport()
      expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
      await page.screenshot({
        path: info.outputPath(`skills-reader-${scheme}-${viewport.name}.png`),
        animations: "disabled",
      })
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
  await page
    .locator('[data-component="orchestra-sidebar"]')
    .getByRole("button", { name: "Skills", exact: true })
    .click()
  await expect(page).toHaveURL(/\/orchestra\/skills$/)
  await expect(
    page.locator('[data-chapter="skills"]').getByRole("heading", { level: 1, name: "Skills", exact: true }),
  ).toBeVisible()
}
