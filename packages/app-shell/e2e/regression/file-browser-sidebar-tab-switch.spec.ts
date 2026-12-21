import { base64Encode } from "@orchestra/core/util/encode"
import { expect, test, type Page } from "@playwright/test"
import { mockOrchestraServer } from "../utils/mock-server"
import { expectSessionTitle } from "../utils/waits"

const directory = "C:/Orchestra/FileBrowserSidebar"
const projectID = "proj_file_browser_sidebar"
const sessionID = "ses_file_browser_sidebar"
const title = "File browser sidebar"
const server = `http://${process.env.PLAYWRIGHT_SERVER_HOST ?? "127.0.0.1"}:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`
const files = Array.from({ length: 80 }, (_, index) => `file-${String(index).padStart(2, "0")}.ts`)
// Marks the file-browser sidebar DOM node so a remount (fresh node) is detectable.
const PROBE = "original"

test.use({ viewport: { width: 1440, height: 900 } })

// The file-browser sidebar must stay mounted across preview/pinned file-tab
// switches. Remounting resets scroll and filter state.
test("keeps the file-browser sidebar mounted when switching file tabs", async ({ page }) => {
  await setup(page)

  await page.goto(`/server/${base64Encode(server)}/session/${sessionID}`)
  await expectSessionTitle(page, title)

  const panel = page.locator("#review-panel")
  await panel.getByRole("button", { name: "Open file" }).click()
  await expect(panel.getByRole("tab", { name: "Open file" })).toHaveAttribute("data-selected", "")
  const empty = panel.locator('[data-slot="session-file-browser-empty"]')
  await expect(empty).toBeVisible()
  await expect(empty.locator('[data-slot="session-file-browser-empty-title"]')).toHaveText("Open file")
  await expect(empty.locator('[data-slot="session-file-browser-empty-description"]')).toHaveText("Select a file to open")
  await expect(empty.locator('[data-slot="session-file-browser-empty-title"]')).toHaveCSS("font-size", "14px")
  await expect(empty.locator('[data-slot="session-file-browser-empty-description"]')).toHaveCSS("font-size", "13px")

  const sidebar = panel.locator('[data-component="session-review-v2-sidebar-root"]')
  await expect(sidebar).toBeVisible()
  await expect(panel.getByRole("button", { name: "file-00.ts" })).toBeVisible()

  await panel.getByRole("button", { name: "file-00.ts" }).click()
  await expect(panel.getByRole("tab", { name: "file-00.ts" })).toHaveAttribute("data-selected", "")
  await expect(panel.getByText("contents:file-00.ts", { exact: true })).toBeVisible()

  const viewport = panel.locator('[data-slot="session-review-v2-sidebar-tree"] .scroll-view__viewport')
  await viewport.hover()
  await page.mouse.wheel(0, 100_000)
  await expect
    .poll(() => viewport.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop))
    .toBeLessThanOrEqual(1)
  const scrolled = await viewport.evaluate((element) => element.scrollTop)
  expect(scrolled).toBeGreaterThan(0)
  await writeProbe(page)

  await panel.getByRole("button", { name: "file-79.ts" }).click()
  await expect(panel.getByRole("tab", { name: "file-79.ts" })).toHaveAttribute("data-selected", "")
  await expect(panel.getByText("contents:file-79.ts", { exact: true })).toBeVisible()
  expect(await readProbe(page)).toBe(PROBE)
  await expect.poll(() => viewport.evaluate((element) => element.scrollTop)).toBe(scrolled)

  await panel.getByRole("button", { name: "file-78.ts" }).dblclick()
  await expect(panel.getByRole("tab", { name: "file-78.ts" })).toHaveAttribute("data-selected", "")
  await panel.getByRole("button", { name: "file-79.ts" }).click()
  await expect(panel.getByRole("tab", { name: "file-79.ts" })).toHaveAttribute("data-selected", "")
  await panel.getByRole("tab", { name: "file-78.ts" }).click()
  await expect(panel.getByRole("tab", { name: "file-78.ts" })).toHaveAttribute("data-selected", "")
  expect(await readProbe(page)).toBe(PROBE)
  await expect.poll(() => viewport.evaluate((element) => element.scrollTop)).toBe(scrolled)
})

// Keyboard modality is established before scrolling: tabbing afterward can
// legitimately move the virtual window back to the active file.
test("keyboard focus is not obscured by file tree scroll fades", async ({ page }, info) => {
  await setup(page)
  await page.goto(`/server/${base64Encode(server)}/session/${sessionID}`)
  await expectSessionTitle(page, title)
  const panel = page.locator("#review-panel")
  await panel.getByRole("button", { name: "Open file" }).click()
  const tree = panel.locator('[data-slot="session-review-v2-sidebar-tree"]')
  const viewport = tree.locator(".scroll-view__viewport")
  await expect(panel.getByRole("button", { name: "file-00.ts", exact: true })).toBeVisible()
  await page.keyboard.press("Tab")
  await viewport.evaluate((element) => {
    element.scrollTop = (element.scrollHeight - element.clientHeight) / 2
  })
  const middle = panel.getByRole("button", { name: "file-40.ts", exact: true })
  await expect(middle).toBeVisible()
  await middle.focus()
  await expect(middle).toBeFocused()
  await expect.poll(() => middle.evaluate((element) => element.matches(":focus-visible"))).toBe(true)
  expect(await viewport.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
  await expect.poll(() => tree.evaluate((element) => ({
    before: getComputedStyle(element, "::before").visibility,
    after: getComputedStyle(element, "::after").visibility,
  }))).toEqual({ before: "hidden", after: "hidden" })
  await page.screenshot({ path: info.outputPath("file-tree-keyboard-focus.png"), animations: "disabled" })
})

test("keeps previous file search results visible while the next search loads", async ({ page }) => {
  const searchPending = Promise.withResolvers<void>()
  await setup(page, async ({ query }) => {
    if (query === "file-0") return ["file-00.ts"]
    if (query === "file-7") {
      await searchPending.promise
      return ["file-79.ts"]
    }
    return []
  })

  await page.goto(`/server/${base64Encode(server)}/session/${sessionID}`)
  await expectSessionTitle(page, title)

  const panel = page.locator("#review-panel")
  await panel.getByRole("button", { name: "Open file" }).click()
  const filter = panel.getByRole("combobox", { name: "Filter files" })
  await filter.fill("file-0")
  await expect(panel.getByRole("option", { name: "file-00.ts" })).toBeVisible()

  const nextSearch = page.waitForRequest((request) => {
    const url = new URL(request.url())
    return url.pathname === "/api/fs/find" && url.searchParams.get("query") === "file-7"
  })
  await filter.fill("file-7")
  await nextSearch
  await expect(panel.getByRole("option", { name: "file-00.ts" })).toBeVisible()
  await expect(panel.getByRole("option", { name: "file-00.ts" })).toBeDisabled()
  await expect(panel.getByRole("listbox")).toHaveAttribute("aria-busy", "true")
  await expect(panel.locator('[data-component="session-review-v2-sidebar-root"]').getByRole("status")).toBeVisible()
  await expect(filter).toHaveAttribute("aria-expanded", "true")
  await expect(filter).not.toHaveAttribute("aria-activedescendant")
  await filter.press("ArrowDown")
  await filter.press("Enter")
  await expect(panel.getByRole("tab", { name: "Open file", exact: true })).toHaveAttribute("data-selected", "")
  await expect(panel.getByRole("tab", { name: "file-00.ts", exact: true })).toHaveCount(0)

  searchPending.resolve()
  await expect(panel.getByRole("option", { name: "file-79.ts" })).toBeVisible()
  await expect(panel.getByRole("option", { name: "file-00.ts" })).toBeHidden()
  await expect(panel.getByRole("option", { name: "file-79.ts" })).toBeEnabled()
  await expect(panel.getByRole("listbox")).not.toHaveAttribute("aria-busy")
  const resultID = await panel.getByRole("option", { name: "file-79.ts" }).getAttribute("id")
  expect(resultID).toBeTruthy()
  await expect(filter).toHaveAttribute("aria-activedescendant", resultID!)
  await filter.press("Enter")
  await expect(panel.getByRole("tab", { name: "file-79.ts", exact: true })).toHaveAttribute("data-selected", "")
  await expect(panel.getByText("contents:file-79.ts", { exact: true })).toBeVisible()
})

test("keeps long search-result filenames within a narrow file sidebar", async ({ page }) => {
  const filename = `${"long-filename-".repeat(15)}.ts`
  const path = `src/${"nested-directory/".repeat(8)}${filename}`
  await setup(page, () => [path])
  await page.goto(`/server/${base64Encode(server)}/session/${sessionID}`)
  await expectSessionTitle(page, title)

  const panel = page.locator("#review-panel")
  await panel.getByRole("button", { name: "Open file" }).click()
  await panel.getByRole("combobox", { name: "Filter files" }).fill("long-filename")
  const row = panel.getByRole("option")
  await expect(row).toHaveAttribute("title", path)
  await expect(row).toHaveCSS("height", "28px")
  const reading = row.locator('[data-slot="file-tree-v2-search-path"]')
  const name = row.locator('[data-slot="file-tree-v2-search-filename"]')
  await expect(name).toHaveText(filename)
  await expect(name).toHaveCSS("text-overflow", "ellipsis")
  await expect.poll(() => name.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const parent = element.parentElement!.getBoundingClientRect()
    return box.width > 0 && box.left >= parent.left - 1 && box.right <= parent.right + 1 &&
      element.scrollWidth > element.clientWidth
  })).toBe(true)

  await panel.locator('[data-component="session-review-v2-sidebar-root"]').evaluate((element) => {
    element.setAttribute("dir", "rtl")
  })
  await expect(row).toHaveCSS("direction", "rtl")
  await expect(reading).toHaveCSS("direction", "ltr")
  await expect(row).toHaveAttribute("title", path)
  await expect(name).toBeVisible()
})

type Probed = HTMLElement & { __e2eProbe?: string }

async function writeProbe(page: Page) {
  await page.locator('#review-panel [data-component="session-review-v2-sidebar-root"]').evaluate((el, probe) => {
    ;(el as Probed).__e2eProbe = probe
  }, PROBE)
}

async function readProbe(page: Page) {
  return page
    .locator('#review-panel [data-component="session-review-v2-sidebar-root"]')
    .evaluate((el) => (el as Probed).__e2eProbe)
}

async function setup(
  page: Page,
  findFiles?: (input: { query: string; dirs?: string; limit?: number }) => unknown | Promise<unknown>,
) {
  await mockOrchestraServer(page, {
    directory,
    project: {
      id: projectID,
      worktree: directory,
      vcs: "git",
      name: "file-browser-sidebar",
      time: { created: 1700000000000, updated: 1700000000000 },
      sandboxes: [],
    },
    provider: {
      all: [
        {
          id: "opencode",
          name: "Orchestra",
          models: { test: { id: "test", name: "Test", limit: { context: 200_000 } } },
        },
      ],
      connected: ["opencode"],
      default: { providerID: "opencode", modelID: "test" },
    },
    sessions: [
      {
        id: sessionID,
        slug: sessionID,
        projectID,
        directory,
        title,
        version: "dev",
        time: { created: 1700000000000, updated: 1700000000000 },
      },
    ],
    vcsDiff: [],
    fileList: (path) => {
      if (path) return []
      return files.map((name) => ({
        name,
        path: name,
        absolute: `${directory}/${name}`,
        type: "file" as const,
        ignored: false,
      }))
    },
    fileContent: (path) => ({ type: "text", content: `contents:${path}` }),
    pageMessages: () => ({ items: [] }),
  })
  // The V2 app searches through /api/fs/find, which answers file entries inside a Location envelope.
  if (findFiles)
    await page.route(/\/api\/fs\/find\?/, async (route) => {
      const url = new URL(route.request().url())
      const found = (await findFiles({ query: url.searchParams.get("query") ?? "" })) as string[]
      return route.fulfill({
        json: {
          location: { directory, project: { id: projectID, directory } },
          data: found.map((path) => ({ path, type: "file" })),
        },
      })
    })

  await page.addInitScript(
    ({ directory, server, sessionID }) => {
      localStorage.setItem("settings.v3", JSON.stringify({ general: {} }))
      localStorage.setItem(
        "orchestra.global.dat:server",
        JSON.stringify({
          projects: { local: [{ worktree: directory, expanded: true }] },
          lastProject: { local: directory },
        }),
      )
      localStorage.setItem(
        "orchestra.global.dat:layout",
        JSON.stringify({ review: { diffStyle: "split", panelOpened: true } }),
      )
      localStorage.setItem(
        "orchestra.global.dat:review-panel-v2",
        JSON.stringify({ sidebarOpened: true, sidebarWidth: 240, expandMode: "collapse" }),
      )
      localStorage.setItem(
        "orchestra.window.browser.dat:tabs",
        JSON.stringify([{ type: "session", server, sessionId: sessionID }]),
      )
    },
    { directory, server, sessionID },
  )
}
