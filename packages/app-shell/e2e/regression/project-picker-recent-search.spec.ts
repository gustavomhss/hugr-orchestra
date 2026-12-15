import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { fixture, pageMessages } from "../smoke/session-timeline.fixture"
import { mockOrchestraServer } from "../utils/mock-server"
import { expectAppVisible } from "../utils/waits"

// Save the first failure even when the next attempt passes.
if (process.platform === "win32") {
  test.use({ trace: { mode: "retain-on-failure-and-retries", sources: false } })
}

const NAMES = ["alpha-service", "bravo-web", "cobalt-api", "delta-tools", "echo-infra", "foxtrot-docs"]
const worktrees = NAMES.map((name) => `/orchestra-demo/${name}`)

// The sixth project sits outside the five-item recent cap, so it is only reachable if the
// dialog hands every recent project to the list filter instead of a pre-truncated slice.
const OUTSIDE_CAP = "foxtrot-docs"

// Dialog rows carry data-directory-path; the sidebar project list does not, so this
// scopes assertions to the picker instead of matching the sidebar entry of the same name.
const rows = (page: Page) => page.locator("[data-directory-path]")
const row = (page: Page, name: string) => page.locator(`[data-directory-path*="${name}"]`)

async function openProjectDialog(page: Page, entry: "desktop" | "legacy") {
  await mockOrchestraServer(page, {
    // Keep the development server’s module requests out of the fixture.
    serverOrigins: [`http://${process.env.PLAYWRIGHT_SERVER_HOST ?? "127.0.0.1"}:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`],
    sessions: fixture.sessions,
    provider: fixture.provider,
    directory: fixture.directory,
    project: fixture.project,
    pageMessages,
    fileList: () => [],
    findFiles: () => [],
  })
  await page.addInitScript((dirs) => {
    localStorage.setItem(
      "orchestra.global.dat:server",
      JSON.stringify({
        projects: { local: dirs.map((worktree: string) => ({ worktree, expanded: false })) },
        lastProject: {},
      }),
    )
  }, worktrees)
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.name))
  page.on("requestfailed", (request) => {
    if (["document", "script"].includes(request.resourceType()))
      errors.push(`${request.resourceType()} ${new URL(request.url()).pathname} ${request.failure()?.errorText}`)
  })
  try {
    await page.goto("/")
    if (entry === "desktop") {
      const profile = page.locator('[data-slot="orchestra-profile"]')
      await expectAppVisible(profile)
      await profile.click()
    }
    const add =
      entry === "desktop"
        ? page.locator('[data-component="orchestra-profile-picker"]').getByRole("menuitem", { name: "Add project" })
        : page.getByRole("button", { name: "Add project" }).first()
    await expectAppVisible(add)
    await add.click()
  } catch (error) {
    const state = await page.evaluate(() => ({
      readyState: document.readyState,
      elements: document.body?.childElementCount,
      buttons: document.querySelectorAll("button").length,
    })).catch(() => undefined)
    await test.info().attach("project-picker-startup.json", {
      body: JSON.stringify({ entry, state, errors: errors.slice(0, 20) }),
      contentType: "application/json",
    })
    throw error
  }
  await expect(rows(page)).toHaveCount(5)
  return page.getByRole("dialog").getByRole("combobox", { name: "Search folders", exact: true })
}

;(["desktop", "legacy"] as const).forEach((entry) => {
  test.describe(entry, () => {
    if (entry === "legacy") test.use({ viewport: { width: 760, height: 900 } })

    test("searches every recent project, not just the five most recent", async ({ page }) => {
      const search = await openProjectDialog(page, entry)
      await expect(row(page, OUTSIDE_CAP)).toHaveCount(0)

      await search.fill("foxtrot")

      await expect(row(page, OUTSIDE_CAP)).toHaveCount(1)
    })

    test("still caps the idle recent list at five projects", async ({ page }) => {
      await openProjectDialog(page, entry)

      await expect(row(page, NAMES[4])).toHaveCount(1)
      await expect(row(page, OUTSIDE_CAP)).toHaveCount(0)
    })
  })
})
