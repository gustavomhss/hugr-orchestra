import { expect, test, type Page, type Route } from "@playwright/test"
import { Schema } from "effect"
import { Location } from "@orchestra/schema/location"
import { Model } from "@orchestra/schema/model"
import { ModelExecution } from "@orchestra/schema/model-execution"
import { currentSession } from "../utils/mock-server"
import { expandAdvanced } from "./compact-navigation.fixture"

const serverA = "http://127.0.0.1:4096"
const serverB = "http://127.0.0.1:4097"
const root = "/repos/orchestra"
const sandboxes = ["/sandboxes/one", "/sandboxes/two"]

type Request = { url: string; method: string; path: string; directory: string | null; body: unknown }

const project = (name: string, sandboxes: string[]) => ({
  id: `project-${name}`,
  name,
  worktree: root,
  sandboxes,
  vcs: "git",
  // A project that already has a color; without one, the shell PATCHes a generated color on load.
  icon: { color: "mint" },
  time: { created: 1, updated: 1 },
})

test.use({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" })

const releaseChannel = process.env.ORCHESTRA_CHANNEL === "prod"
for (const placement of ["active", "stale", "unknown", "direct", "removed-before-submit"] as const) {
  test(`placement: production ${placement} draft creates the session at the resolved workspace`, { tag: "@production-channel" }, async ({ page }) => {
    const direct = placement === "direct"
    const mock = await setup(page, { profile: direct ? sandboxes[1] : root })
    await openChapter(page)
    if (!direct) await card(page, sandboxes[0]).getByRole("button", { name: "Use workspace", exact: true }).click()
    if (placement === "stale") {
      mock.state.sandboxes[serverA].splice(0, 1)
      await openChapter(page, false)
      await expect(card(page, root).locator(".mx-badge.good")).toHaveText("Active")
    }
    if (placement === "unknown") {
      await page.evaluate(({ root }) => {
        const key = "orchestra.global.dat:orchestra.workspaces"
        const value = JSON.parse(localStorage.getItem(key) ?? "{}")
        localStorage.setItem(key, JSON.stringify({ ...value, active: { [root]: "/unknown/workspace" } }))
      }, { root })
      await page.reload()
    }
    await openHomeDraft(page)
    const expected = direct ? sandboxes[1] : ["active", "removed-before-submit"].includes(placement) ? sandboxes[0] : root
    await expect(workspaceTrigger(page, expected === root ? "Local" : expected.split("/").at(-1)!)).toHaveCount(0)
    await expect(page.locator('[data-component="session-new-design"]')).toContainText(/dev|branch-one|branch-two/)
    const branch = await page.locator('[data-component="session-new-design"]').innerText()
    const prompt = page.getByRole("textbox", { name: "Prompt", exact: true })
    if (placement === "removed-before-submit") mock.state.sandboxes[serverA].splice(0, 1)
    await prompt.fill("Verify workspace placement")
    await prompt.press("Enter")
    if (placement === "removed-before-submit") {
      await expect(page.getByText("Failed to create session", { exact: true })).toBeVisible()
      expect(mock.created).toEqual([])
      expect(mock.requests.filter((request) => request.path === "/api/session" && request.method === "POST")).toEqual([])
      await expect(prompt).toHaveText("Verify workspace placement")
      return
    }
    await expect.poll(() => mock.created.map((session) => session.location.directory)).toEqual([expected])
    expect(branch).toContain(expected === root ? "dev" : `branch-${expected.split("/").at(-1)}`)
    expect(mock.requests.find((request) => request.path === "/api/session" && request.method === "POST")?.body)
      .toMatchObject({ location: { directory: expected } })
  })
}

test("placement: direct V2 copy profile resolves its owning repository", async ({ page }) => {
  const mock = await setup(page, { profile: sandboxes[0] })
  await openChapter(page)
  await expect(page.locator(".orchestra-workspaces .mx-card code")).toHaveText([root, ...sandboxes])
  expect(mock.requests.some((request) => request.path === "/api/location" && request.directory === sandboxes[0])).toBe(true)
  expect(mock.requests.filter((request) => request.path.endsWith("/directories"))).toEqual([
    expect.objectContaining({ path: "/api/project/project-Server A repository/directories" }),
  ])
})

for (const scheme of ["dark", "light"] as const) {
  test(`${scheme}: renders the mock page and selecting a workspace steers new sessions`, { tag: "@development-channel" }, async ({ page }) => {
    const mock = await setup(page, { scheme })
    await openChapter(page)
    const chapter = page.locator(".orchestra-workspaces")
    await expect(chapter.locator(".mx-eyebrow")).toHaveText("Workspaces")
    await expect(chapter.getByRole("heading", { level: 1 })).toHaveText("Where the work actually runs.")
    await expect(chapter.locator(".mx-heading .mx-btn.primary")).toHaveText("New workspace")
    await expect(chapter.locator(".mx-toolbar .mx-badge")).toHaveText("Server A repository")
    await expect(chapter.locator(".mx-card")).toHaveCount(3)
    await expect(chapter.locator(".mx-card code")).toHaveText([root, ...sandboxes])
    await expect(chapter.locator(".mx-card h3")).toHaveText(["Server A repository", "one", "two"])
    await expect(card(page, root).locator(".mx-badge")).toHaveText(["local", "Active"])
    await expect(card(page, root).locator(".mx-badge.good")).toHaveText("Active")
    await expect(card(page, root)).toHaveAttribute("data-active", "true")
    for (const sandbox of sandboxes)
      await expect(card(page, sandbox).locator(".mx-badge")).toHaveText(["sandbox", "Idle"])
    const activeRim = await card(page, root).evaluate((element) => getComputedStyle(element).borderBlockStartColor)
    const idleRim = await card(page, sandboxes[0]).evaluate((element) => getComputedStyle(element).borderBlockStartColor)
    expect(activeRim).not.toBe(idleRim)
    await expect(card(page, root).locator(".mx-card-foot .mx-btn")).toHaveText(["Open Chat", "Configure"])
    await expect(card(page, sandboxes[0]).locator(".mx-card-foot .mx-btn")).toHaveText(["Use workspace", "Configure"])
    await page.screenshot({ path: test.info().outputPath(`${scheme}.png`), animations: "disabled" })
    await page.setViewportSize({ width: 390, height: 740 })
    const footer = card(page, root).locator(".mx-card-foot")
    await expect(footer).toHaveCSS("display", "grid")
    await expect.poll(() => footer.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      const buttons = Array.from(element.querySelectorAll("button"), (button) => button.getBoundingClientRect())
      return buttons.length === 2 && buttons.every((box) =>
        box.height >= 36 && box.left >= bounds.left - 1 && box.right <= bounds.right + 1) &&
        Math.abs(buttons[0]!.width - buttons[1]!.width) <= 1
    })).toBe(true)
    await expect.poll(() => chapter.locator(".mx-card").evaluateAll((cards) =>
      cards.every((card) => card.scrollWidth <= card.clientWidth + 1))).toBe(true)
    await page.screenshot({ path: test.info().outputPath(`${scheme}-compact.png`), animations: "disabled" })
    expect(writes(mock.requests)).toEqual([])
    await page.setViewportSize({ width: 1440, height: 900 })

    await card(page, sandboxes[0]).getByRole("button", { name: "Use workspace", exact: true }).click()
    await expect(page).toHaveURL(/\/new-session\?draftId=[^&]+$/)
    await expect
      .poll(() => drafts(page))
      .toEqual([expect.objectContaining({ type: "draft", server: serverA, directory: sandboxes[0] })])
    await expect(page.getByRole("textbox", { name: "Prompt", exact: true })).toHaveText("")
    await expect(workspaceTrigger(page, "one")).toBeVisible()
    await expect.poll(() => mock.requests.some((request) => request.directory === sandboxes[0])).toBe(true)
    // A draft in a workspace stays on its repository profile, even on V2 where the copy is not a project sandbox.
    await expect(page.locator("#orchestra-profile-name")).toHaveText("Server A repository")

    await openChapter(page, false)
    await expect(card(page, sandboxes[0]).locator(".mx-badge")).toHaveText(["sandbox", "Active"])
    await expect(card(page, sandboxes[0]).locator(".mx-badge.good")).toHaveText("Active")
    await expect(card(page, root).locator(".mx-badge")).toHaveText(["local", "Idle"])
    await expect(card(page, sandboxes[0]).locator(".mx-card-foot .mx-btn")).toHaveText(["Open Chat", "Configure"])
    await expect(card(page, root).locator(".mx-card-foot .mx-btn")).toHaveText(["Use workspace", "Configure"])

    // A fresh draft at the repository root (Chat from Home, then New session) defaults to the selected workspace. On
    // V2 the project's sandboxes are empty, so this also proves the default accepts a workspace listed only by
    // directories.
    await openHomeDraft(page)
    await expect.poll(async () => (await drafts(page)).at(-1)).toEqual(expect.objectContaining({ directory: root }))
    await expect(workspaceTrigger(page, "one")).toBeVisible()

    // Picking Local in the draft's own menu wins over the profile default.
    await workspaceTrigger(page, "one").click()
    await page.getByRole("menuitem", { name: "Local repository", exact: true }).click()
    await expect(workspaceTrigger(page, "Local")).toBeVisible()

    // Another server keeps its own choice: the same repository path on Server B still starts Local.
    await page
      .locator('[data-component="orchestra-sidebar"]')
      .getByRole("button", { name: "Home", exact: true })
      .click()
    await page.getByRole("button", { name: "Choose project", exact: true }).click()
    await page.getByRole("menuitemradio").filter({ hasText: "Server B repository" }).click()
    await expect(page.locator("#orchestra-profile-name")).toHaveText("Server B repository")
    await openHomeDraft(page)
    await expect.poll(async () => (await drafts(page)).at(-1)).toEqual(expect.objectContaining({ server: serverB }))
    await expect(workspaceTrigger(page, "Local")).toBeVisible()

    // A workspace the server no longer lists stops being the default after the screen reloads it.
    await page.getByRole("button", { name: "Choose project", exact: true }).click()
    await page.getByRole("menuitemradio").filter({ hasText: "Server A repository" }).click()
    // From a draft the switch opens Server A's own draft asynchronously; the chapter must open on that profile.
    await expect(page.locator("#orchestra-profile-name")).toHaveText("Server A repository")
    mock.state.sandboxes[serverA].splice(0, 1)
    await openChapter(page, false)
    // Server B lists the same two cards, so name the profile before reading them.
    await expect(page.locator(".orchestra-workspaces .mx-toolbar .mx-badge")).toHaveText("Server A repository")
    await expect(page.locator(".mx-card code")).toHaveText([root, sandboxes[1]])
    await expect(card(page, root).locator(".mx-badge.good")).toHaveText("Active")
    await openHomeDraft(page)
    await expect(workspaceTrigger(page, "Local")).toBeVisible()
    expect(writes(mock.requests)).toEqual([])
  })
}

test("rename stays local to the profile, survives reload and resets to the folder name", { tag: "@development-channel" }, async ({ page }) => {
  const mock = await setup(page)
  await openChapter(page)
  // Keyboard activation opens the dialog with focus on its close button, as in the mock.
  await card(page, sandboxes[1]).getByRole("button", { name: "Configure", exact: true }).focus()
  await page.keyboard.press("Enter")
  const dialog = page.getByRole("dialog", { name: "Configure two", exact: true })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Close dialog", exact: true })).toBeFocused()
  await expect(dialog.getByRole("textbox", { name: "Branch", exact: true })).toHaveAttribute(
    "placeholder",
    "Not reported by this server",
  )
  await expect(dialog.locator(".mx-dialog-head p")).toHaveText(
    "Placement for this project's work. New workspaces are git worktrees of this repository.",
  )
  await expect(dialog.getByRole("textbox", { name: "Directory", exact: true })).toHaveValue(sandboxes[1])
  await expect(dialog.getByRole("textbox", { name: "Directory", exact: true })).toHaveAttribute("readonly", "")
  await expect(dialog.getByRole("textbox", { name: "Branch", exact: true })).toHaveAttribute("readonly", "")
  await expect(dialog.getByRole("combobox", { name: "Type", exact: true })).toBeDisabled()
  await expect(dialog.getByRole("combobox", { name: "Type", exact: true })).toHaveValue("sandbox")
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()

  await card(page, sandboxes[1]).getByRole("button", { name: "Configure", exact: true }).click()
  await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Review sandbox")
  await dialog.getByRole("button", { name: "Save", exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(card(page, sandboxes[1]).locator("h3")).toHaveText("Review sandbox")
  await expect(page.locator(".mx-toolbar .mx-badge")).toHaveText("Server A repository")

  await page.reload()
  await expect(card(page, sandboxes[1]).locator("h3")).toHaveText("Review sandbox")
  await card(page, sandboxes[1]).getByRole("button", { name: "Configure", exact: true }).click()
  const renamed = page.getByRole("dialog", { name: "Configure Review sandbox", exact: true })
  await renamed.getByRole("textbox", { name: "Name", exact: true }).fill("two")
  await renamed.getByRole("button", { name: "Save", exact: true }).click()
  await expect(card(page, sandboxes[1]).locator("h3")).toHaveText("two")

  await card(page, sandboxes[1]).getByRole("button", { name: "Use workspace", exact: true }).focus()
  await page.keyboard.press("Space")
  await expect(page).toHaveURL(/\/new-session\?draftId=[^&]+$/)
  await expect.poll(() => drafts(page)).toEqual([expect.objectContaining({ server: serverA, directory: sandboxes[1] })])
  expect(writes(mock.requests)).toEqual([])
})

test("creates and deletes a git worktree through the server, deletion behind a confirmation", { tag: "@development-channel" }, async ({ page }) => {
  const mock = await setup(page)
  await openChapter(page)
  const created = "/repos/orchestra-workspaces/feature-a"

  await page.getByRole("button", { name: "New workspace", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "New workspace", exact: true })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Close dialog", exact: true })).toBeFocused()
  await expect(dialog.getByRole("combobox", { name: "Type", exact: true })).toHaveValue("sandbox")
  const parent = dialog.getByRole("textbox", { name: "Parent directory", exact: true })
  await expect(parent).toHaveValue("/repos/orchestra-workspaces")
  await expect(parent).not.toHaveAttribute("readonly", "")
  await expect(dialog.getByRole("textbox", { name: "Branch", exact: true })).toHaveAttribute(
    "placeholder",
    "Detached HEAD",
  )
  await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("nested/name")
  await dialog.getByRole("button", { name: "Save", exact: true }).click()
  await expect(dialog.getByRole("alert")).toHaveText("Enter a parent directory and a name without slashes.")
  expect(writes(mock.requests)).toEqual([])
  mock.state.failCreate = "Project copy destination already exists: /repos/orchestra-workspaces/feature-a"
  await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("feature-a")
  await dialog.getByRole("button", { name: "Save", exact: true }).click()
  await expect(dialog.getByRole("alert")).toHaveText(mock.state.failCreate)
  await expect(dialog).toBeVisible()
  mock.state.failCreate = undefined
  await dialog.getByRole("button", { name: "Save", exact: true }).click()
  await expect(dialog).toBeHidden()
  // The server records the copy only in the project's directory table, never in `sandboxes`; it must survive the reload.
  await expect(card(page, created)).toBeVisible()
  await expect(page.locator(".mx-card")).toHaveCount(4)
  await expect(card(page, created).locator("h3")).toHaveText("feature-a")
  await expect(card(page, created).locator(".mx-badge")).toHaveText(["sandbox", "Idle"])
  const creates = writes(mock.requests).filter((request) => request.method === "POST")
  expect(creates).toEqual([
    expect.objectContaining({ method: "POST" }),
    expect.objectContaining({
      path: "/experimental/project/project-Server A repository/copy",
      directory: root,
      body: { strategy: "git_worktree", directory: "/repos/orchestra-workspaces", name: "feature-a" },
    }),
  ])
  expect(new URL(creates.at(-1)?.url ?? "").origin).toBe(serverA)

  // The root never offers deletion; a directory the server did not create says so instead of offering it.
  await card(page, root).getByRole("button", { name: "Configure", exact: true }).click()
  await expect(page.getByRole("dialog").getByRole("button", { name: "Delete workspace", exact: true })).toHaveCount(0)
  await expect(page.getByRole("dialog").locator(".mx-note")).toHaveCount(0)
  await page.keyboard.press("Escape")
  await card(page, sandboxes[1]).getByRole("button", { name: "Configure", exact: true }).click()
  await expect(page.getByRole("dialog").locator(".mx-note")).toHaveText(
    "This server cannot remove this directory. Remove it with git.",
  )
  await expect(page.getByRole("dialog").getByRole("button", { name: "Delete workspace", exact: true })).toHaveCount(0)
  await page.keyboard.press("Escape")

  await card(page, created).getByRole("button", { name: "Configure", exact: true }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Delete workspace", exact: true }).click()
  const confirm = page.getByRole("dialog", { name: "Delete workspace?", exact: true })
  await expect(confirm.getByRole("button", { name: "Close dialog", exact: true })).toBeFocused()
  await expect(confirm.locator(".mx-dialog-head p")).toHaveText("Removes this git worktree and its files from disk.")
  await expect(confirm.locator(".mx-note")).toHaveText(
    `If ${created} has uncommitted changes, you are asked again before they are discarded.`,
  )
  await confirm.getByRole("button", { name: "Cancel", exact: true }).click()
  await expect(confirm).toBeHidden()
  await expect(card(page, created)).toBeVisible()
  expect(writes(mock.requests).filter((request) => request.method === "DELETE")).toEqual([])

  // A failed removal keeps the confirmation open with the server's reason and leaves the card in place.
  mock.state.failRemove = "Project copy directory unavailable"
  await card(page, created).getByRole("button", { name: "Configure", exact: true }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Delete workspace", exact: true }).click()
  await confirm.getByRole("button", { name: "Confirm", exact: true }).click()
  await expect(confirm.getByRole("alert")).toHaveText(mock.state.failRemove)
  await expect(confirm).toBeVisible()
  await expect(card(page, created)).toBeVisible()
  mock.state.failRemove = undefined

  // The server refuses a dirty copy until the user confirms discarding its changes.
  mock.state.dirty = true
  await confirm.getByRole("button", { name: "Confirm", exact: true }).click()
  const discard = page.getByRole("dialog", { name: "Discard uncommitted changes?", exact: true })
  await expect(discard.locator(".mx-dialog-head p")).toHaveText("This workspace has uncommitted or untracked changes.")
  await expect(discard.locator(".mx-note")).toHaveText(`Deleting ${created} now discards those changes permanently.`)
  await expect(discard.getByRole("button", { name: "Close dialog", exact: true })).toBeFocused()
  await expect(card(page, created)).toBeVisible()
  await discard.getByRole("button", { name: "Delete anyway", exact: true }).click()
  await expect(discard).toBeHidden()
  await expect(confirm).toBeHidden()
  await expect(card(page, created)).toHaveCount(0)
  await expect(page.locator(".mx-card code")).toHaveText([root, ...sandboxes])
  expect(writes(mock.requests).filter((request) => request.method === "DELETE")).toEqual(
    [false, false, true].map((force) =>
      expect.objectContaining({
        path: "/experimental/project/project-Server A repository/copy",
        directory: root,
        body: { directory: created, force },
      }),
    ),
  )
})

test("v2: the active workspace never offers deletion until another workspace is active", { tag: "@development-channel" }, async ({ page }) => {
  const mock = await setup(page)
  await openChapter(page)
  await card(page, sandboxes[0]).getByRole("button", { name: "Configure", exact: true }).click()
  await expect(page.getByRole("dialog").getByRole("button", { name: "Delete workspace", exact: true })).toBeVisible()
  await page.keyboard.press("Escape")

  await card(page, sandboxes[0]).getByRole("button", { name: "Use workspace", exact: true }).click()
  await expect(page).toHaveURL(/\/new-session\?draftId=[^&]+$/)
  await expect(page.locator("#orchestra-profile-name")).toHaveText("Server A repository")
  await openChapter(page, false)
  await expect(card(page, sandboxes[0]).locator(".mx-badge.good")).toHaveText("Active")
  await card(page, sandboxes[0]).getByRole("button", { name: "Configure", exact: true }).click()
  await expect(page.getByRole("dialog", { name: "Configure one", exact: true })).toBeVisible()
  await expect(page.getByRole("dialog").getByRole("button", { name: "Delete workspace", exact: true })).toHaveCount(0)
  await expect(page.getByRole("dialog").locator(".mx-note")).toHaveCount(0)
  await page.keyboard.press("Escape")

  await card(page, root).getByRole("button", { name: "Use workspace", exact: true }).click()
  await expect(page).toHaveURL(/\/new-session\?draftId=[^&]+$/)
  await openChapter(page, false)
  await card(page, sandboxes[0]).getByRole("button", { name: "Configure", exact: true }).click()
  await expect(page.getByRole("dialog").getByRole("button", { name: "Delete workspace", exact: true })).toBeVisible()
  expect(writes(mock.requests)).toEqual([])
})

test("v2: the tab bar's New session from a draft in a copy starts in the selected workspace", { tag: "@development-channel" }, async ({ page }) => {
  const mock = await setup(page)
  await openChapter(page)
  // A draft in the first copy; the second copy then becomes the selected workspace.
  await card(page, sandboxes[0]).getByRole("button", { name: "Use workspace", exact: true }).click()
  await expect(page).toHaveURL(/\/new-session\?draftId=[^&]+$/)
  const copy = new URL(page.url()).searchParams.get("draftId") ?? ""
  await expect(workspaceTrigger(page, "one")).toBeVisible()
  await openChapter(page, false)
  await card(page, sandboxes[1]).getByRole("button", { name: "Use workspace", exact: true }).click()
  await expect(page).toHaveURL(/\/new-session\?draftId=[^&]+$/)
  await expect(workspaceTrigger(page, "two")).toBeVisible()

  // V2 copies are not project sandboxes, yet their drafts stay on the repository's tab bar.
  const controls = page.locator('[data-slot="orchestra-tab-controls"]')
  await controls.locator(`a[data-titlebar-tab-link][href="/new-session?draftId=${encodeURIComponent(copy)}"]`).click()
  await expect.poll(() => new URL(page.url()).searchParams.get("draftId")).toBe(copy)
  await expect(workspaceTrigger(page, "one")).toBeVisible()
  await expect(page.locator("#orchestra-profile-name")).toHaveText("Server A repository")

  // The new draft belongs to the repository, not the copy it was opened from, so it starts in the selected workspace.
  await controls.getByRole("button", { name: "New session", exact: true }).click()
  await expect.poll(() => new URL(page.url()).searchParams.get("draftId")).not.toBe(copy)
  const created = new URL(page.url()).searchParams.get("draftId")
  await expect
    .poll(async () => (await drafts(page)).find((tab: { draftID: string }) => tab.draftID === created))
    .toEqual(expect.objectContaining({ type: "draft", server: serverA, directory: root }))
  await expect(workspaceTrigger(page, "two")).toBeVisible()
  expect(writes(mock.requests)).toEqual([])
})

test("Escape closes the dialog while a navigation tooltip still shows behind it", async ({ page }, info) => {
  const mock = await setup(page)
  await openChapter(page)
  // A navigation click cancels the hover. Re-enter after leaving the sidebar. Production hides WIP
  // tooltips, so exercise the same document-level Escape listener on the sidebar toggle there.
  const opener = card(page, sandboxes[0]).getByRole("button", { name: "Configure", exact: true })
  await opener.hover()
  const built = info.config.metadata.bundle === "production"
  await page
    .locator('[data-component="orchestra-sidebar"]')
    .getByRole("button", { name: built ? "Collapse sidebar" : "Workspaces", exact: true })
    .hover()
  await expect(page.getByRole("tooltip")).toHaveText(built ? "Collapse sidebar" : "Work in progress, revisit before production")
  await opener.focus()
  await page.keyboard.press("Enter")
  const dialog = page.getByRole("dialog", { name: "Configure one", exact: true })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Close dialog", exact: true })).toBeFocused()
  await expect(page.getByRole("tooltip")).toHaveCount(1)
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()
  expect(writes(mock.requests)).toEqual([])
})

test("same paths on a second server remain isolated while a first-server response is pending", { tag: "@development-channel" }, async ({ page }) => {
  const mock = await setup(page)
  await openHome(page)
  // Hold only this page's project request; the shell's own bootstrap has already completed.
  mock.state.delay = true
  await openChapter(page, false)
  const chapter = page.locator(".orchestra-workspaces")
  await expect(chapter.getByRole("status")).toHaveText("Loading workspaces…")
  await expect(chapter.getByRole("button", { name: "New workspace", exact: true })).toBeDisabled()
  await expect.poll(() => mock.pending.length).toBeGreaterThan(0)
  await page.getByRole("button", { name: "Choose project", exact: true }).click()
  await page.getByRole("menuitemradio").filter({ hasText: "Server B repository" }).click()
  await expect(chapter.locator(".mx-card")).toHaveCount(2)
  await expect(chapter.locator(".mx-card code")).toHaveText([root, sandboxes[1]])
  await expect(chapter.locator(".mx-toolbar .mx-badge")).toHaveText("Server B repository")
  await mock.release()
  // Await the actual delayed response and an animation frame, not a guessed timeout.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
  await expect(chapter.locator(".mx-card code")).toHaveText([root, sandboxes[1]])
  await card(page, sandboxes[1]).getByRole("button", { name: "Use workspace", exact: true }).click()
  await expect(page).toHaveURL(/\/new-session\?draftId=[^&]+$/)
  await expect.poll(() => drafts(page)).toEqual([expect.objectContaining({ server: serverB, directory: sandboxes[1] })])
  await expect
    .poll(() =>
      mock.requests.some((request) => {
        const url = new URL(request.url)
        return url.origin === serverB && requestDirectory(url) === sandboxes[1]
      }),
    )
    .toBe(true)
  expect(writes(mock.requests)).toEqual([])
})

test("a project that is not a repository says why New workspace is unavailable", { tag: "@development-channel" }, async ({ page }) => {
  const mock = await setup(page)
  mock.state.vcs = undefined
  await openChapter(page)
  const chapter = page.locator(".orchestra-workspaces")
  const create = chapter.getByRole("button", { name: "New workspace", exact: true })
  await expect(create).toBeDisabled()
  await expect(create).toHaveAccessibleDescription(
    "New workspaces are git worktrees, so this project needs a git repository.",
  )
  mock.state.vcs = "git"
  await page.reload()
  await expect(create).toBeEnabled()
  await expect(chapter).not.toContainText("needs a git repository")
})

test("reports error, unavailable and no-repository states and recovers", { tag: "@development-channel" }, async ({ page }) => {
  const mock = await setup(page)
  await openHome(page)
  mock.state.status = 500
  await openChapter(page, false)
  const chapter = page.locator(".orchestra-workspaces")
  await expect(chapter.getByRole("alert")).toHaveText("Could not load workspaces. Try again")
  await expect(chapter.getByRole("button", { name: "New workspace", exact: true })).toBeDisabled()
  mock.state.status = 404
  await chapter.getByRole("button", { name: "Try again", exact: true }).click()
  await expect(chapter.getByRole("status")).toHaveText("Workspace information is unavailable on this server.")
  await expect(chapter.getByRole("button", { name: "Try again", exact: true })).toHaveCount(0)
  mock.state.status = 200
  mock.state.empty = true
  await page.reload()
  // The server lists no project for this folder, so there is no repository to list workspaces for. A listed project
  // always carries its root, which makes this the only way the list is empty.
  await expect(chapter.getByRole("status")).toContainText("This folder is not a git repository")
  await expect(chapter.getByRole("status")).toContainText(
    "New workspaces are git worktrees, so this project needs a git repository.",
  )
  await expect(chapter.locator(".mx-card")).toHaveCount(0)
  await expect(chapter.getByRole("button", { name: "New workspace", exact: true })).toBeDisabled()
  mock.state.empty = false
  await page.reload()
  await expect(chapter.locator(".mx-card code")).toHaveText([root, ...sandboxes])
  await expect(chapter.getByRole("button", { name: "New workspace", exact: true })).toBeEnabled()
  expect(writes(mock.requests)).toEqual([])
})

function card(page: Page, directory: string) {
  return page.locator(`.orchestra-workspaces .mx-card[data-directory="${directory}"]`)
}

// The new-session composer's workspace menu trigger shows "Local" or the chosen sandbox's folder name.
function workspaceTrigger(page: Page, label: string) {
  return page
    .locator('[data-component="session-new-design"]')
    .getByRole("button")
    .filter({ hasText: new RegExp(`^\\s*${label}\\s*$`), visible: true })
}

// Home is the KPI dashboard and has no New session of its own. From Home, Chat opens the selected profile's chat (one
// of its drafts, or a new one at the repository root) and the tab bar's New session starts a fresh draft there.
async function openHomeDraft(page: Page) {
  const sidebar = page.locator('[data-component="orchestra-sidebar"]')
  await sidebar.getByRole("button", { name: "Home", exact: true }).click()
  await expect.poll(() => new URL(page.url()).pathname).toBe("/")
  await sidebar.getByRole("button", { name: "Chat", exact: true }).click()
  await expect(page).toHaveURL(/\/new-session\?draftId=[^&]+$/)
  const chat = new URL(page.url()).searchParams.get("draftId")
  await page
    .locator('[data-slot="orchestra-tab-controls"]')
    .getByRole("button", { name: "New session", exact: true })
    .click()
  await expect.poll(() => new URL(page.url()).searchParams.get("draftId")).not.toBe(chat)
  await expect
    .poll(async () => (await drafts(page)).at(-1)?.draftID)
    .toBe(new URL(page.url()).searchParams.get("draftId"))
}

function writes(requests: Request[]) {
  return requests.filter((request) => request.method !== "GET" && request.method !== "OPTIONS" &&
    !(request.method === "POST" && request.path === "/api/model/execution"))
}

async function openHome(page: Page) {
  await page.goto("/")
  await expect(page.locator("#orchestra-profile-name")).toHaveText("Server A repository")
}

async function openChapter(page: Page, load = true) {
  if (load) await openHome(page)
  await expandAdvanced(page)
  await page
    .locator('[data-component="orchestra-sidebar"]')
    .getByRole("button", { name: "Workspaces", exact: true })
    .click()
  await expect(page).toHaveURL(/\/orchestra\/workspaces$/)
}

async function drafts(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("orchestra.window.browser.dat:tabs") ?? "[]"))
}

async function setup(page: Page, options: { scheme?: "dark" | "light"; profile?: string } = {}) {
  const state = {
    status: 200,
    empty: false,
    delay: false,
    // `undefined` stands for a folder that is not a repository.
    vcs: "git" as "git" | undefined,
    failCreate: undefined as string | undefined,
    failRemove: undefined as string | undefined,
    // The server refuses to remove a copy with uncommitted changes unless the request is forced.
    dirty: false,
    // Non-root directories per server, served from the project's directory table.
    sandboxes: { [serverA]: [...sandboxes], [serverB]: [sandboxes[1]] } as Record<string, string[]>,
    // Directories the server created with a copy strategy and can therefore remove.
    managed: new Set([sandboxes[0]]),
  }
  const created: ReturnType<typeof currentSession>[] = []
  const requests: Request[] = []
  const pending: (() => Promise<void>)[] = []
  await page.addInitScript(
    ({ serverA, serverB, root, scheme, profile }) => {
      localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
      localStorage.setItem("orchestra-theme-id", "oc-2")
      localStorage.setItem("orchestra-color-scheme", scheme)
      localStorage.setItem("language.v1", JSON.stringify({ locale: "en" }))
      localStorage.setItem("app-version.v1", JSON.stringify({ version: "1.18.27" }))
      if (sessionStorage.getItem("workspaces-seeded")) return
      sessionStorage.setItem("workspaces-seeded", "1")
      localStorage.setItem(
        "orchestra.global.dat:server",
        JSON.stringify({
          list: [serverB],
          projects: { local: [{ worktree: profile, expanded: true }], [serverB]: [{ worktree: root, expanded: true }] },
          lastProject: { local: profile, [serverB]: root },
        }),
      )
      localStorage.setItem(
        "orchestra.global.dat:layout",
        JSON.stringify({ home: { selection: { server: serverA, directory: profile } } }),
      )
    },
    { serverA, serverB, root, profile: options.profile ?? root, scheme: options.scheme ?? "dark" },
  )
  await page.route("**/*", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== serverA && url.origin !== serverB) return route.fallback()
    if (request.method() === "OPTIONS") return json(route, {})
    requests.push({
      url: url.toString(),
      method: request.method(),
      path: decodeURIComponent(url.pathname),
      directory: requestDirectory(url),
      body: request.postDataJSON() ?? undefined,
    })
    const list = state.sandboxes[url.origin]
    // The core keeps `sandboxes` empty; workspaces come from the directory table below.
    const current = {
      ...project(url.origin === serverA ? "Server A repository" : "Server B repository", []),
      vcs: state.vcs,
    }
    if (["/global/event", "/event", "/api/event"].includes(url.pathname))
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: ": ok\n\n" })
    if (url.pathname === "/api/health") return json(route, { healthy: true, version: "2.0.0", pid: 1 })
    if (url.pathname === "/api/project" || url.pathname === "/project") {
      const respond = () =>
        json(
          route,
          state.empty ? [] : [current, { ...project("Other repository", ["/other/sandbox"]), worktree: "/other/repo" }],
          url.origin === serverA ? state.status : 200,
        )
      if (state.delay && url.origin === serverA) {
        return new Promise<void>((resolve) =>
          pending.push(async () => {
            await respond()
            resolve()
          }),
        )
      }
      return respond()
    }
    if (url.pathname.endsWith("/directories") && url.pathname.startsWith("/api/project/"))
      return json(route, [
        { directory: root },
        ...list.map((directory) => ({
          directory,
          ...(state.managed.has(directory) ? { strategy: "git_worktree" } : {}),
        })),
      ])
    if (/^\/experimental\/project\/[^/]+\/copy$/.test(url.pathname)) return copy(route, request.method(), list)
    const directory = requestDirectory(url) ?? root
    // Every copy resolves to the repository's project, as the V2 location route does for a project directory.
    if (url.pathname === "/api/location") return json(route, { directory, project: { id: current.id, directory: root } })
    if (url.pathname === "/api/path" || url.pathname === "/path")
      return json(route, { state: root, config: root, worktree: root, directory, home: "/home/test" })
    if (url.pathname === "/provider")
      return json(route, { all: [], connected: [], default: { providerID: "", modelID: "" } })
    if (url.pathname === "/agent") return json(route, [{ name: "maestro", mode: "primary" }])
    if (url.pathname === "/api/agent")
      return json(route, {
        location: { directory, project: { id: current.id, directory: root } },
        data: [
          {
            id: "maestro",
            name: "Maestro",
            mode: "primary",
            hidden: false,
            request: { settings: {}, headers: {}, body: {} },
            permissions: [],
          },
        ],
      })
    if (url.pathname === "/api/mcp/resource")
      return json(route, { location: { directory, project: { id: current.id, directory: root } }, data: { resources: [], templates: [] } })
    if (url.pathname === "/api/config") return json(route, { data: {} })
    const model = {
      id: "mock-model",
      modelID: "mock-model",
      providerID: "mock-provider",
      name: "Mock model",
      capabilities: { input: ["text"], output: ["text"], tools: true },
      variants: [],
      time: { released: 1 },
      cost: [],
      status: "active",
      enabled: true,
      limit: { context: 200000, output: 8192 },
    }
    if (url.pathname === "/api/model/execution" && request.method() === "POST") {
      const input = Schema.decodeUnknownSync(ModelExecution.Input)(request.postDataJSON())
      const canonical = Schema.decodeUnknownSync(Model.Info)({
        ...model,
        api: { id: model.id, type: "aisdk", package: "@ai-sdk/openai-compatible", settings: {} },
        request: { headers: {}, body: {} },
      })
      // Controlled public eligibility for this fixture's advertised model, not a Core policy implementation.
      const data: ModelExecution.Response = {
        models: [{ model: canonical, status: "ready", engine: "orchestra" }],
        ...(input.model === undefined ? {} : {
          selection: {
            ref: input.model,
            engine: "orchestra",
            ...(input.model.id === canonical.id && input.model.providerID === canonical.providerID
              ? { status: "ready" as const }
              : { status: "unavailable" as const, reason: "model-missing" as const }),
          },
        }),
      }
      return json(route, Schema.decodeUnknownSync(Location.response(ModelExecution.Response))({
        location: { directory, project: { id: current.id, directory: root } }, data,
      }))
    }
    if (["/api/provider", "/api/model", "/api/model/default"].includes(url.pathname)) {
      return json(route, {
        location: { directory, project: { id: current.id, directory: root } },
        data: url.pathname === "/api/provider"
          ? [{ id: "mock-provider", name: "Mock provider", settings: {} }]
          : url.pathname === "/api/model" ? [model] : model,
      })
    }
    if (url.pathname === "/api/vcs") return json(route, {
      location: { directory, project: { id: current.id, directory: root } },
      data: releaseChannel ? { branch: directory === root ? "dev" : `branch-${directory.split("/").at(-1)}` } : {},
    })
    if (url.pathname === "/api/session" && request.method() === "POST") {
      const body = request.postDataJSON()
      const session = currentSession({
        id: `ses_workspace_${created.length}`,
        ...body,
        directory: body.location.directory,
        projectID: current.id,
      })
      created.push(session)
      return json(route, { data: session })
    }
    if (url.pathname === "/api/session") return json(route, { data: [], cursor: {} })
    if (url.pathname === "/api/session/active") return json(route, { data: {} })
    if (
      ["/session", "/skill", "/command", "/lsp", "/formatter", "/permission", "/question", "/vcs/diff"].includes(
        url.pathname,
      )
    )
      return json(route, [])
    if (url.pathname.startsWith("/api/")) return json(route, { location: { directory, project: { id: current.id, directory: root } }, data: [] })
    return json(route, {})
  })

  // V2 project copies: create `<directory>/<name>` with a strategy; remove only strategy-owned directories.
  function copy(route: Route, method: string, list: string[]) {
    const body = route.request().postDataJSON() as { directory: string; name?: string }
    if (method === "POST") {
      if (state.failCreate) return json(route, { name: "ProjectCopyError", data: { message: state.failCreate } }, 400)
      const directory = `${body.directory}/${body.name}`
      list.push(directory)
      state.managed.add(directory)
      return json(route, { directory })
    }
    const remove = body as { directory: string; force: boolean }
    if (state.failRemove) return json(route, { name: "ProjectCopyError", data: { message: state.failRemove } }, 400)
    if (state.dirty && !remove.force)
      return json(
        route,
        { name: "ProjectCopyError", data: { message: "contains modified or untracked files", forceRequired: true } },
        400,
      )
    list.splice(list.indexOf(remove.directory), 1)
    state.managed.delete(remove.directory)
    return route.fulfill({ status: 204, headers: cors })
  }

  return {
    state,
    created,
    requests,
    pending,
    release: async () => {
      const response = page.waitForResponse((response) => response.url() === `${serverA}/api/project`)
      state.delay = false
      await Promise.all(pending.splice(0).map((respond) => respond()))
      await (await response).finished()
    },
  }
}

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "*",
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: "application/json", headers: cors, body: JSON.stringify(body) })
}

function requestDirectory(url: URL) {
  return url.searchParams.get("location[directory]") ?? url.searchParams.get("directory")
}
