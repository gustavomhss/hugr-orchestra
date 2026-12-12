import { base64Encode } from "@orchestra/core/util/encode"
import { expect, test, type Page } from "@playwright/test"
import { mockOrchestraServer } from "../utils/mock-server"
import { expectAppVisible, expectSessionTitle } from "../utils/waits"

const directory = "C:\\Orchestra\\NewProject"
const serverPort = process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"
const server = `http://${process.env.PLAYWRIGHT_SERVER_HOST ?? "127.0.0.1"}:${serverPort}`
const project = {
  id: "proj_git_init",
  worktree: directory,
  vcs: "git",
  name: "NewProject",
  time: { created: 1_700_000_000_000, updated: 1_700_000_000_000 },
  sandboxes: [],
}
const readme = { name: "README.md", path: "README.md", absolute: `${directory}\\README.md`, type: "file", ignored: false }

// Adding a folder lists its root ("."). An empty root asks whether to set up git before the project is read back;
// a root with files never asks. `root` is what the mocked server answers for that listing.
async function openMockedApp(page: Page, root: unknown[], session?: { id: string; title: string }) {
  const requests: { method: string; path: string; directory: string | null }[] = []
  page.on("request", (request) => {
    const url = new URL(request.url())
    if (url.port !== serverPort) return
    requests.push({ method: request.method(), path: url.pathname, directory: url.searchParams.get("location[directory]") })
  })
  const current = session ? { ...project, id: "global", vcs: undefined } : project
  await mockOrchestraServer(page, {
    directory,
    project: current,
    // The mock closes its event stream after the greeting. Keep the session on one subscription.
    ...(session ? { eventRetry: 60_000 } : {}),
    provider: { all: [], connected: [], default: {} },
    sessions: session ? [{ ...session, directory, projectID: "global", time: project.time }] : [],
    pageMessages: () => ({ items: [] }),
    fileList: (path) => {
      if (path === ".") return root
      return path
        ? []
        : [{ name: "NewProject", path: "NewProject", absolute: directory, type: "directory", ignored: false }]
    },
    findFiles: () => ["NewProject"],
  })
  if (session) {
    await page.route((url) => url.port === serverPort && url.pathname === "/api/vcs", (route) => route.fulfill({
      json: { location: { directory, project: { id: current.id, directory } }, data: current.vcs ? { branch: "main" } : {} },
      headers: { "access-control-allow-origin": "*" },
    }))
    await page.addInitScript(({ server, session }) => {
      localStorage.setItem("orchestra.window.browser.dat:tabs", JSON.stringify([{ type: "session", server, sessionId: session.id }]))
    }, { server, session })
  }
  // The shared mock has no git init route; the real one answers with the refreshed project. Registered after the
  // mock so it runs first for this one URL.
  await page.route(
    (url) => url.port === serverPort && url.pathname === "/api/project/git",
    (route) => {
      // Project and Location reads after init must agree with its response. The old Session retains its ID.
      if (session && route.request().method() === "POST") Object.assign(current, project)
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ location: { directory, project: { id: project.id, directory } }, data: project }),
      })
    },
  )
  await page.addInitScript((worktree) => {
    localStorage.setItem("language.v1", JSON.stringify({ locale: "en" }))
    localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
    localStorage.setItem("orchestra.global.dat:server", JSON.stringify(worktree
      ? { projects: { local: [{ worktree, expanded: true }] }, lastProject: { local: worktree } }
      : { projects: { local: [] } }))
  }, session ? directory : undefined)
  const pathname = session ? `/server/${base64Encode(server)}/session/${session.id}` : "/"
  await page.goto(pathname)
  return {
    pathname,
    // Every git init the page sent, whatever folder it named.
    initialized: () =>
      requests
        .filter((request) => request.method === "POST" && request.path === "/api/project/git")
        .map((request) => request.directory),
    // Reads of the folder's existing project: the step an unconfirmed folder takes instead of initializing. V2
    // resolves the project from the location route.
    lookups: () =>
      requests.filter(
        (request) => request.method === "GET" && request.path === "/api/location" && request.directory === directory,
      ).length,
  }
}

function profileButton(page: Page) {
  return page.getByRole("button", { name: "Choose project", exact: true })
}

async function chooseFolder(page: Page) {
  const profile = profileButton(page)
  await expect(profile).toHaveCount(1)
  await expectAppVisible(profile)
  await expect(profile).toContainText("Choose a project")
  await profile.click()
  const addProject = page
    .locator('[data-component="orchestra-profile-picker"]')
    .getByRole("menuitem", { name: "Add project", exact: true })
  await expect(addProject).toHaveCount(1)
  await expectAppVisible(addProject)
  await addProject.click()
  const folder = page.getByRole("dialog").locator(`[data-directory-path=${JSON.stringify(directory)}]`)
  await expect(folder).toHaveCount(1)
  await folder.click()
}

function gitDialog(page: Page) {
  return page.getByRole("dialog", { name: "Set up git for this folder?", exact: true })
}

async function expectProjectAdded(page: Page) {
  const profile = profileButton(page)
  await expect(profile).toContainText("NewProject")
  await expect(profile.locator("small")).toHaveAttribute("title", directory)
  await expect(page.getByText("Could not add the project", { exact: true })).toHaveCount(0)
}

test("an empty folder is initialized as a git repository when the person agrees", async ({ page }) => {
  const app = await openMockedApp(page, [])
  await chooseFolder(page)

  const dialog = gitDialog(page)
  await expectAppVisible(dialog)
  await expect(dialog.locator('[data-slot="dialog-description"]')).toHaveText(
    `${directory} is empty. Initialize a git repository with an empty first commit so Orchestra can track changes in it.`,
  )
  // Nothing is initialized until the person chooses.
  expect(app.initialized()).toEqual([])
  await dialog.getByRole("button", { name: "Initialize git", exact: true }).click()

  await expect.poll(() => app.initialized()).toEqual([directory])
  await expect(dialog).toHaveCount(0)
  await expectProjectAdded(page)
  expect(app.initialized()).toEqual([directory])
})

test("an empty folder is added without git when the person skips", async ({ page }) => {
  const app = await openMockedApp(page, [])
  await chooseFolder(page)

  const dialog = gitDialog(page)
  await expectAppVisible(dialog)
  expect(app.initialized()).toEqual([])
  const lookups = app.lookups()
  await dialog.getByRole("button", { name: "Add without git", exact: true }).click()

  // Declining reads the folder's project instead of creating a repository.
  await expect.poll(() => app.lookups()).toBeGreaterThan(lookups)
  await expect(dialog).toHaveCount(0)
  await expectProjectAdded(page)
  expect(app.initialized()).toEqual([])
})

test("a folder with files is added without asking about git", async ({ page }) => {
  const app = await openMockedApp(page, [readme])
  const lookups = app.lookups()
  await chooseFolder(page)

  await expect.poll(() => app.lookups()).toBeGreaterThan(lookups)
  await expect(gitDialog(page)).toHaveCount(0)
  await expectProjectAdded(page)
  expect(app.initialized()).toEqual([])
})

test("an existing session confirms Git setup and opens a fresh draft on request", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const session = { id: "ses_before_git", title: "Existing session" }
  const app = await openMockedApp(page, [readme], session)
  await expectSessionTitle(page, session.title)

  await page.getByRole("button", { name: "Toggle review", exact: true }).click()
  const create = page.locator("#review-panel").getByRole("button", { name: "Create Git repository", exact: true })
  const dialog = page.getByRole("dialog", { name: "Create a Git repository", exact: true })
  await create.click()
  await expect(dialog).toContainText("Existing sessions will stay available as history")
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  expect(app.initialized()).toEqual([])

  await create.click()
  await dialog.getByRole("button", { name: "Create Git repository", exact: true }).click()
  await expect.poll(() => app.initialized()).toEqual([directory])
  await expect(page.getByText("Git repository created", { exact: true })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe(app.pathname)
  await expectSessionTitle(page, session.title)

  const fresh = page.locator('[data-slot="toast-v2-actions"], [data-slot="toast-actions"]')
    .getByRole("button", { name: "New session", exact: true })
  await fresh.click()
  await expect(page).toHaveURL(/\/new-session\?draftId=/)
  await expect(page.locator(`a[data-titlebar-tab-link][href="${app.pathname}"]`)).toHaveCount(1)
  await expect.poll(() => page.evaluate(() => {
    const draftID = new URLSearchParams(location.search).get("draftId")
    const tabs = JSON.parse(localStorage.getItem("orchestra.window.browser.dat:tabs") ?? "[]") as Array<{ draftID?: string }>
    return tabs.find((tab) => tab.draftID === draftID)
  })).toMatchObject({ type: "draft", directory, server })
})
