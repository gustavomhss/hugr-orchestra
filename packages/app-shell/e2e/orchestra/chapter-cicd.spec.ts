import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import {
  chooseProfile,
  createPipeline,
  directory,
  mockPty,
  openChapter,
  openLocalPipelines,
  openSource,
  serverA,
  serverB,
  setup,
  source,
  workflowRows,
} from "../utils/cicd"
import { expandAdvanced } from "./compact-navigation.fixture"

test.use({ viewport: { width: 1440, height: 900 } })

for (const viewport of [
  { width: 1366, height: 768 },
  { width: 935, height: 522 },
]) {
  test(`local pipelines use one heading and expose the first card at ${viewport.width}x${viewport.height}`, async ({
    page,
  }, testInfo) => {
    await setup(page)
    await openChapter(page)
    await createPipeline(page)
    // Build the fixture through the full navigation, then resize the real page being measured.
    // At 935px the shell deliberately hides its project picker with the sidebar.
    await page.setViewportSize(viewport)
    const main = page.getByRole("main", { name: "Actions", exact: true })
    await expect(main.getByRole("heading", { level: 1 })).toHaveText("Local pipelines")
    await expect(main.locator(".actions-entry-header")).toHaveCount(0)
    const local = main.locator('[data-mx-page="cicd"]')
    await expect(local.getByRole("button", { name: "New pipeline", exact: true })).toBeInViewport({ ratio: 1 })
    await expect(local.getByRole("textbox", { name: "Search local pipelines", exact: true })).toBeInViewport({
      ratio: 1,
    })
    const card = local.locator("article[data-pipeline]")
    await expect(card.getByRole("heading", { name: "Project checks", exact: true })).toBeInViewport({ ratio: 1 })
    await expect(card.getByRole("button", { name: "Run", exact: true })).toBeInViewport({ ratio: 1 })
    const rhythm = await local.evaluate((element) => {
      const box = (selector: string) => element.querySelector(selector)!.getBoundingClientRect()
      const grid = box(".mx-grid")
      const section = box(".mx-section")
      const table = box('[data-slot="cicd-workflows"]')
      const note = box(".mx-note")
      return {
        sectionGap: section.top - grid.bottom,
        headingGap: table.top - section.bottom,
        noteGap: note.top - table.bottom,
      }
    })
    expect(rhythm.sectionGap).toBeGreaterThanOrEqual(16)
    expect(rhythm.headingGap).toBeGreaterThanOrEqual(8)
    expect(rhythm.noteGap).toBeGreaterThanOrEqual(12)
    const rail = page.getByRole("complementary", { name: "Actions", exact: true })
    for (const name of ["All workflows", "All runs", "Guardrails", "Connection settings"]) {
      await expect(rail.getByRole("button", { name, exact: true })).toBeVisible()
    }
    await testInfo.attach(`actions-local-${viewport.width}`, {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })
    await testInfo.attach(`actions-local-${viewport.width}-spacing`, {
      body: JSON.stringify(rhythm, null, 2),
      contentType: "application/json",
    })
    await rail.getByRole("button", { name: "All workflows", exact: true }).click()
    await expect(main.getByRole("heading", { level: 1 })).toHaveText("Actions")
    await expect(main.getByRole("combobox", { name: "Provider", exact: true })).toBeVisible()
  })
}

for (const palette of ["Gruvbox", "Nord", "AMOLED"]) {
  test(`Actions surfaces and warning ink follow the ${palette} palette`, async ({ page }, testInfo) => {
    await setup(page)
    await page.goto("/orchestra/settings?section=general")
    const picker = page.getByRole("radiogroup", { name: "Theme", exact: true })
    await picker.getByRole("radio", { name: palette, exact: true }).click()
    await expect(page.locator("html")).toHaveAttribute("data-orchestra-palette", palette.toLowerCase())
    await openChapter(page)
    await createPipeline(page)
    const actions = page.locator(".actions-page")
    const primary = actions.getByRole("button", { name: "New pipeline", exact: true })
    await expect(primary).toBeEnabled()
    await primary.hover()
    await expect(primary).toHaveCSS("filter", "none")
    const colors = await actions.evaluate((element) => {
      const css = getComputedStyle(element)
      return Object.fromEntries(
        [
          "--actions-warm",
          "--mx-warm",
          "--orchestra-warm",
          "--actions-cv-field",
          "--actions-rail",
          "--wf-warm-card",
        ].map((name) => [name, css.getPropertyValue(name).trim()]),
      )
    })
    expect(colors["--actions-warm"]).toBe(colors["--orchestra-warm"])
    expect(colors["--mx-warm"]).toBe(colors["--orchestra-warm"])
    for (const color of Object.values(colors)) expect(color).not.toBe("")
    await testInfo.attach(`actions-${palette.toLowerCase()}`, {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })
    await testInfo.attach(`actions-${palette.toLowerCase()}-colors`, {
      body: JSON.stringify(colors, null, 2),
      contentType: "application/json",
    })
  })
}

test(`repository workflows, literal source, and unsent draft target the profile`, async ({ page }) => {
  const requests = await setup(page, { gitlab: true })
  await openChapter(page)
  await expect(workflowRows(page)).toHaveText([
    ".gitlab-ci.ymlGitLab CIView",
    ".github/workflows/ci.ymlGitHub ActionsView",
    ".github/workflows/release.yamlGitHub ActionsView",
  ])
  expect(requests.filter((url) => url.pathname === "/api/fs/read")).toEqual([])
  const ci = await openSource(page, ".github/workflows/ci.yml")
  await expect(ci.locator('[data-slot="cicd-source"]')).toHaveText(source)
  expect(await ci.locator('[data-slot="cicd-source"]').textContent()).toBe(source)
  await expect(ci.getByText("GitHub Actions · runs on the repository host, not in Orchestra.")).toBeVisible()
  await ci.getByRole("button", { name: "Cancel", exact: true }).click()
  await expect(ci).toHaveCount(0)
  const release = await openSource(page, ".github/workflows/release.yaml")
  await expect(release.locator('[data-slot="cicd-source"]')).toHaveText("name: Release\non: [workflow_dispatch]\n")
  await expect
    .poll(() => requests.filter((url) => url.pathname === "/api/fs/list").map((url) => url.searchParams.get("path")))
    .toEqual(["", ".github", ".github/workflows"])
  const reads = requests.filter((url) => url.pathname === "/api/fs/read")
  expect(reads.map((url) => url.searchParams.get("path"))).toEqual([
    ".github/workflows/ci.yml",
    ".github/workflows/release.yaml",
  ])
  expect(
    reads.every((url) => url.origin === serverA && url.searchParams.get("location[directory]") === directory),
  ).toBe(true)
  const mutations: string[] = []
  page.on("request", (request) => {
    const url = new URL(request.url())
    if (request.method() !== "GET" && /\/(api\/)?session(?:\/|$)/.test(url.pathname)) mutations.push(request.url())
  })
  await release.getByRole("button", { name: "Discuss in Chat", exact: true }).click()
  await expect(page).toHaveURL(/\/new-session\?draftId=/)
  await expect(page.locator('[data-component="prompt-input"][contenteditable="true"]')).toContainText(
    ".github/workflows/release.yaml",
  )
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("orchestra.window.browser.dat:tabs") ?? "[]")))
    .toMatchObject([{ type: "draft", server: serverA, directory }])
  expect(mutations).toEqual([])
})

test("profiles on different servers keep separate inventories and discard a late preview", async ({ page }) => {
  const pending = Promise.withResolvers<void>()
  const started = Promise.withResolvers<void>()
  const completed = Promise.withResolvers<void>()
  const requests = await setup(page, {
    beforeRead: async () => {
      started.resolve()
      await pending.promise
    },
    afterRead: () => completed.resolve(),
  })
  await openChapter(page)
  const late = await openSource(page, ".github/workflows/ci.yml")
  await started.promise
  await expect(late.getByText("Loading workflow source…", { exact: true })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(late).toHaveCount(0)
  await chooseProfile(page, "Server B repository")
  await expect(workflowRows(page).locator("strong")).toHaveText([".github/workflows/server-b.yml"])
  const serverSource = await openSource(page, ".github/workflows/server-b.yml")
  await expect(serverSource.locator('[data-slot="cicd-source"]')).toHaveText("name: Server B\n")
  pending.resolve()
  await completed.promise
  await expect
    .poll(() =>
      requests.some(
        (url) =>
          url.origin === serverB &&
          url.pathname === "/api/fs/read" &&
          url.searchParams.get("location[directory]") === directory,
      ),
    )
    .toBe(true)
  await expect(serverSource.locator('[data-slot="cicd-source"]')).toHaveText("name: Server B\n")
  await expect(page.getByRole("dialog")).toHaveCount(1)
  await page.keyboard.press("Escape")
  await chooseProfile(page, "Server A repository")
  await expect(workflowRows(page)).toHaveCount(2)
  const ci = await openSource(page, ".github/workflows/ci.yml")
  await expect(ci.locator('[data-slot="cicd-source"]')).toHaveText(source)
  await page.keyboard.press("Escape")
  await chooseProfile(page, "Server B repository")
  const again = await openSource(page, ".github/workflows/server-b.yml")
  await expect(again.locator('[data-slot="cicd-source"]')).toHaveText("name: Server B\n")
  const mutations: string[] = []
  page.on("request", (request) => {
    if (request.method() !== "GET" && /\/(api\/)?session(?:\/|$)/.test(new URL(request.url()).pathname))
      mutations.push(request.url())
  })
  await again.getByRole("button", { name: "Discuss in Chat", exact: true }).click()
  await expect(page.locator('[data-component="prompt-input"][contenteditable="true"]')).toContainText(
    ".github/workflows/server-b.yml",
  )
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("orchestra.window.browser.dat:tabs") ?? "[]")))
    .toMatchObject([{ type: "draft", server: serverB, directory }])
  expect(mutations).toEqual([])
})

// The WIP mark exists only in the dev bundle (`showWip` reads `import.meta.env.DEV`).
test(
  "the pressed WIP item opens no tooltip that would take a dialog's Escape",
  { tag: "@development-only" },
  async ({ page }) => {
    await page.clock.install()
    await setup(page)
    await openChapter(page)
    // Actions is no longer WIP; MCP still exercises cancellation of the pending hover tooltip.
    await expandAdvanced(page)
    await page.locator(".orchestra-nav").getByRole("button", { name: "MCP", exact: true }).click()
    await page.clock.fastForward(450)
    await expect(page.getByRole("tooltip")).toHaveCount(0)
    await page.locator(".orchestra-nav").getByRole("button", { name: "Actions", exact: true }).click()
    await openLocalPipelines(page, serverA)
    const source = await openSource(page, ".github/workflows/ci.yml")
    await page.keyboard.press("Escape")
    await expect(source).toHaveCount(0)
    // Positive control: hovering a WIP item without pressing it still explains the mark.
    await expandAdvanced(page)
    await page.locator(".orchestra-nav").getByRole("button", { name: "MCP", exact: true }).hover()
    await expect(
      page.getByRole("tooltip", { name: "Work in progress, revisit before production", exact: true }),
    ).toBeVisible()
  },
)

test("switching profiles during inventory loading discards the old list", async ({ page }) => {
  const pending = Promise.withResolvers<void>()
  const started = Promise.withResolvers<void>()
  const completed = Promise.withResolvers<void>()
  await setup(page, {
    beforeList: async () => {
      started.resolve()
      await pending.promise
    },
    afterList: () => completed.resolve(),
  })
  await openChapter(page)
  await started.promise
  await expect(page.getByText("Loading repository workflows…", { exact: true })).toBeVisible()
  await chooseProfile(page, "Server B repository")
  await expect(workflowRows(page).locator("strong")).toHaveText([".github/workflows/server-b.yml"])
  pending.resolve()
  await completed.promise
  await expect(workflowRows(page).locator("strong")).toHaveText([".github/workflows/server-b.yml"])
})

for (const state of ["empty", "error", "unavailable"] as const) {
  test(`inventory ${state} is explicit`, async ({ page }) => {
    await setup(page, { state })
    await openChapter(page)
    const message = page.locator('[data-slot="cicd-workflows"]').getByRole(state === "error" ? "alert" : "status")
    await expect(message).toHaveText(
      {
        empty: "No GitLab CI or GitHub Actions workflows found in this repository.",
        error: "Could not load repository workflows.",
        unavailable: "Workflow files are unavailable on this server.",
      }[state],
    )
    await expect(page.getByRole("button", { name: /^View / })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "Retry", exact: true })).toHaveCount(state === "error" ? 1 : 0)
    await expect(page.locator(".mx-empty")).toHaveText(
      "No pipelines configured.Create a pipeline to preview build, test and deployment stages.",
    )
  })
}

test("inventory and preview failures are recoverable", async ({ page }) => {
  const state = { list: true, read: true }
  await setup(page, { listFailure: () => state.list, readFailure: () => state.read })
  await openChapter(page)
  await expect(page.locator('[data-slot="cicd-workflows"]').getByRole("alert")).toHaveText(
    "Could not load repository workflows.",
  )
  state.list = false
  await page.getByRole("button", { name: "Retry", exact: true }).click()
  await expect(workflowRows(page)).toHaveCount(2)
  const failed = await openSource(page, ".github/workflows/ci.yml")
  await expect(failed.getByRole("alert")).toHaveText("Could not read this workflow.")
  await page.keyboard.press("Escape")
  state.read = false
  const recovered = await openSource(page, ".github/workflows/ci.yml")
  await expect(recovered.locator('[data-slot="cicd-source"]')).toHaveText(source)
})

test("pipelines are created, validated, edited, searched, persisted per profile and removed", async ({ page }) => {
  await setup(page)
  await openChapter(page)
  await expect(page.getByRole("heading", { name: "Local pipelines", level: 1 })).toBeVisible()
  await expect(page.getByText("Server A repository · Actions", { exact: true })).toBeVisible()
  await expect(page.locator('[data-mx-page="cicd"] > .mx-inner > .mx-note')).toHaveText(
    "Run executes the commands in this repository's working tree on the server; Stop asks the server to end them. Triggers, branch checkout and deployments are not executed yet.",
  )
  await page.getByRole("button", { name: "New pipeline", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "New pipeline" })
  await expect(dialog.locator('[name="command"]')).toHaveValue("")
  await expect(dialog.locator('[name="command"]')).toHaveAttribute("placeholder", "One shell command per line")
  await expect(dialog.locator('[name="branch"], [name="trigger"], [name="environment"]')).toHaveCount(0)
  await expect(dialog.getByRole("checkbox")).toHaveCount(0)
  await expect(dialog.getByRole("button", { name: "Remove pipeline" })).toHaveCount(0)
  await dialog.locator('[name="name"]').fill("   ")
  await dialog.getByRole("button", { name: "Save", exact: true }).click()
  await expect(dialog.getByRole("alert")).toHaveText("Enter a name.")
  await dialog.locator('[name="name"]').fill("Project checks")
  await dialog.locator('[name="command"]').fill("   ")
  await dialog.getByRole("button", { name: "Save", exact: true }).click()
  await expect(dialog.getByRole("alert")).toHaveText("Add at least one command.")
  await dialog.locator('[name="command"]').fill("bun run build && bun run lint && bun test")
  await dialog.getByRole("button", { name: "Save", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  const card = page.locator("article.mx-card")
  await expect(card.getByRole("heading", { name: "Project checks" })).toBeVisible()
  await expect(card.locator("p")).toHaveText("bun run build && bun run lint && bun test")
  await expect(card.locator(".mx-badge")).toHaveText(["Not run"])
  await expect(card.getByRole("button")).toHaveText(["Run", "Logs", "Edit"])
  await card.getByRole("button", { name: "Logs", exact: true }).click()
  const logs = page.getByRole("dialog", { name: "Project checks · logs" })
  await expect(logs.getByText("main · Not run", { exact: true })).toBeVisible()
  await expect(logs.locator('[data-slot="cicd-log"]')).toHaveText("No runs yet.")
  await expect(logs.getByRole("button", { name: "Download logs" })).toBeDisabled()
  await page.keyboard.press("Escape")

  await card.getByRole("button", { name: "Edit", exact: true }).click()
  const edit = page.getByRole("dialog", { name: "Edit Project checks" })
  await expect(edit.locator('[name="command"]')).toHaveValue("bun run build && bun run lint && bun test")
  await expect(edit.locator('[name="branch"], [name="trigger"], [name="environment"]')).toHaveCount(0)
  await expect(edit.getByRole("checkbox")).toHaveCount(0)
  await edit.getByRole("button", { name: "Save", exact: true }).click()
  await expect(card.locator(".mx-badge")).toHaveText(["Not run"])

  const search = page.getByRole("textbox", { name: "Search local pipelines" })
  await expect(search).toHaveAttribute("placeholder", "Search local pipelines")
  await search.fill("lint")
  await expect(card).toHaveCount(1)
  await expect(workflowRows(page)).toHaveCount(0)
  await search.fill("release.yaml")
  await expect(card).toHaveCount(0)
  await expect(workflowRows(page).locator("strong")).toHaveText([".github/workflows/release.yaml"])
  await search.fill("")
  await expect(workflowRows(page)).toHaveCount(2)

  await page.reload()
  await expect(card.locator(".mx-badge")).toHaveText(["Not run"])
  await chooseProfile(page, "Server B repository")
  await expect(page.locator("article.mx-card")).toHaveCount(0)
  await expect(page.locator(".mx-empty")).toBeVisible()
  await chooseProfile(page, "Server A repository")
  await expect(card).toHaveCount(1)

  await card.getByRole("button", { name: "Edit", exact: true }).click()
  await page.getByRole("button", { name: "Remove pipeline", exact: true }).click()
  const confirm = page.getByRole("dialog", { name: "Remove this item?" })
  await expect(confirm.getByText("This changes the saved pipelines for Server A repository.")).toBeVisible()
  await confirm.getByRole("button", { name: "Confirm", exact: true }).click()
  await expect(card).toHaveCount(0)
  await expect(page.locator(".mx-empty")).toBeVisible()
  await page.reload()
  await expect(page.locator(".mx-empty")).toBeVisible()
})

test(`run executes the commands through a server PTY with live, downloadable logs`, async ({ page }) => {
  await setup(page)
  const pty = await mockPty(page)
  await openChapter(page)
  await createPipeline(page)
  const card = page.locator("article.mx-card")
  // The second click of a double click must not stop the run the first click started.
  await card.getByRole("button", { name: "Run", exact: true }).dblclick()
  await expect(card.locator(".mx-badge").first()).toHaveText("Running")
  await expect.poll(() => pty.inputs).toEqual(["\r"])
  // Execution semantics of the generated script are unit-tested by running it in real shells; here
  // the page must hand each command line to the pinned POSIX shell as its own step.
  expect(pty.creates).toEqual([
    { command: "/bin/sh", args: ["-c", expect.any(String)], title: "CI/CD · Project checks" },
  ])
  const script = String((pty.creates[0]?.args as string[])[1])
  expect(script.startsWith("IFS= read -r orchestra_ready\n")).toBe(true)
  expect(script.endsWith("\neval 'bun run build'\neval 'bun test'")).toBe(true)
  expect(pty.connections.every((url) => url.includes(encodeURIComponent(directory)))).toBe(true)
  pty.sockets[0]!.send("\r\n\x1b[32mbuild ok\x1b[0m\r\nprogress 10%\rprogress 100%\r\n")
  await card.getByRole("button", { name: "Logs", exact: true }).click()
  const logs = page.getByRole("dialog", { name: "Project checks · logs" })
  await expect(logs.getByText("main · Running", { exact: true })).toBeVisible()
  await expect(logs.locator('[data-slot="cicd-log"]')).toHaveText(
    /^Run 1 · .+\nWorking tree branch: main\nDirectory: \/repo\/orchestra\n\$ bun run build\nbun test\nbuild ok\nprogress 100%$/,
  )
  pty.exit(0)
  await expect(logs.getByText("main · Passed", { exact: true })).toBeVisible()
  await expect(logs.locator('[data-slot="cicd-log"]')).toHaveText(
    /\nprogress 100%\n\nExited with code 0\.\nPipeline passed\.$/,
  )
  await expect.poll(() => pty.removed).toEqual(["pty_cicd"])
  const download = page.waitForEvent("download")
  await logs.getByRole("button", { name: "Download logs", exact: true }).click()
  expect((await download).suggestedFilename()).toBe("Project checks.log")
  expect(await readFile(await (await download).path(), "utf8")).toMatch(/Pipeline passed\.\n$/)
  await page.keyboard.press("Escape")
  await expect(card.locator(".mx-badge").first()).toHaveText("Passed")
  await expect(card.locator(".mx-badge.good")).toHaveText("Passed")
  await page.reload()
  await expect(card.locator(".mx-badge").first()).toHaveText("Passed")
  expect(pty.creates).toHaveLength(1)
})

test("a failing run fails the pipeline; confirmed cancellation cannot complete later", async ({ page }) => {
  await setup(page)
  const pty = await mockPty(page)
  await openChapter(page)
  await createPipeline(page)
  const card = page.locator("article.mx-card")
  await card.getByRole("button", { name: "Run", exact: true }).click()
  await expect.poll(() => pty.inputs).toEqual(["\r"])
  pty.sockets[0]!.send("test failed\r\n")
  pty.exit(2)
  await expect(card.locator(".mx-badge.bad")).toHaveText("Failed")
  await card.getByRole("button", { name: "Logs", exact: true }).click()
  await expect(page.locator('[data-slot="cicd-log"]')).toHaveText(
    /^Run 1 · .+\nWorking tree branch: main\n.+\ntest failed\n\nExited with code 2\.\nPipeline failed\.$/s,
  )
  await page.keyboard.press("Escape")

  pty.reset()
  await card.getByRole("button", { name: "Run", exact: true }).click()
  await expect.poll(() => pty.inputs).toEqual(["\r"])
  pty.sockets[0]!.send("partial\r\n")
  await card.getByRole("button", { name: "Logs", exact: true }).click()
  await expect(page.locator('[data-slot="cicd-log"]')).toContainText("partial")
  await page.keyboard.press("Escape")
  await card.getByRole("button", { name: "Stop", exact: true }).click()
  await expect(card.locator(".mx-badge").first()).toHaveText("Cancelled")
  await expect.poll(() => pty.removed).toEqual(["pty_cicd"])
  // The process ends late on the server; the cancelled run must not become Passed.
  pty.exit(0)
  await card.getByRole("button", { name: "Logs", exact: true }).click()
  await expect(page.locator('[data-slot="cicd-log"]')).toHaveText(/^Run 2 · .+\npartial\nCancelled by you\.$/s)
  await page.keyboard.press("Escape")
  await expect(card.locator(".mx-badge").first()).toHaveText("Cancelled")
  await page.reload()
  await expect(card.locator(".mx-badge").first()).toHaveText("Cancelled")
  expect(pty.gets).toBe(0)
  expect(pty.sockets).toHaveLength(1)
})

for (const failure of ["http", "network"] as const) {
  test(`audit: stop ${failure} failure retains ownership and retry targets the same PTY`, async ({ page }) => {
    await setup(page)
    const pty = await mockPty(page)
    const prefix = "/api/pty"
    const gate = Promise.withResolvers<void>()
    const started = Promise.withResolvers<void>()
    const fault = { fail: true, deletes: [] as string[] }
    await page.route(
      (url) => url.origin === serverA && url.pathname === `${prefix}/pty_cicd`,
      async (route) => {
        if (route.request().method() !== "DELETE") return route.fallback()
        fault.deletes.push(new URL(route.request().url()).pathname)
        if (!fault.fail) return route.fallback()
        started.resolve()
        await gate.promise
        if (failure === "network") return route.abort("failed")
        return route.fulfill({ status: 500, json: { message: "Stop denied" } })
      },
    )
    await openChapter(page)
    await createPipeline(page)
    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Project checks" }) })
    await card.getByRole("button", { name: "Run", exact: true }).click()
    await expect.poll(() => pty.inputs).toEqual(["\r"])
    await card.getByRole("button", { name: "Stop", exact: true }).click()
    await started.promise
    await expect(card.getByRole("button", { name: "Stopping…", exact: true })).toBeDisabled()
    await expect(card.getByText("Running", { exact: true })).toBeVisible()
    gate.resolve()
    await expect(card.getByRole("alert")).toContainText("Could not stop the process:")
    await expect(card.getByRole("button", { name: "Retry stop", exact: true })).toBeEnabled()
    await expect(card.getByRole("button", { name: "Run", exact: true })).toHaveCount(0)
    await expect(card.getByText("Cancelled", { exact: true })).toHaveCount(0)
    // Removing a live pipeline must not discard the only PTY owner either.
    await card.getByRole("button", { name: "Edit", exact: true }).click()
    await page.getByRole("dialog").getByRole("button", { name: "Remove pipeline", exact: true }).click()
    await page.getByRole("dialog").getByRole("button", { name: "Confirm", exact: true }).click()
    await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("Stop this pipeline before removing it.")
    await page.getByRole("dialog").getByRole("button", { name: "Cancel", exact: true }).click()
    fault.fail = false
    await card.getByRole("button", { name: "Retry stop", exact: true }).click()
    await expect(card.getByText("Cancelled", { exact: true })).toBeVisible()
    await expect(card.getByRole("button", { name: "Run", exact: true })).toBeEnabled()
    expect(fault.deletes).toEqual([`${prefix}/pty_cicd`, `${prefix}/pty_cicd`])
    expect(pty.creates).toHaveLength(1)
  })
}

test(`audit: stopping during delayed PTY creation waits for termination`, async ({ page }) => {
  await setup(page)
  const pty = await mockPty(page)
  const prefix = "/api/pty"
  const gate = Promise.withResolvers<void>()
  const started = Promise.withResolvers<void>()
  await page.route(
    (url) => url.origin === serverA && url.pathname === prefix,
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback()
      started.resolve()
      await gate.promise
      return route.fallback()
    },
  )
  pty.removeFailure = true
  await openChapter(page)
  await createPipeline(page)
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Project checks" }) })
  await card.getByRole("button", { name: "Run", exact: true }).click()
  await started.promise
  await card.getByRole("button", { name: "Stop", exact: true }).click()
  await expect(card.getByRole("button", { name: "Stopping…", exact: true })).toBeDisabled()
  gate.resolve()
  await expect(card.getByRole("button", { name: "Retry stop", exact: true })).toBeEnabled()
  expect(pty.removed).toEqual(["pty_cicd"])
  await expect.poll(() => pty.connections.length).toBe(1)
  expect(pty.inputs).toEqual([])
  // The failed stop's persisted identity survives a fresh page lifetime.
  await page.reload()
  await expect(card.getByRole("button", { name: "Retry stop", exact: true })).toBeEnabled()
  await expect.poll(() => pty.connections.length).toBe(2)
  expect(pty.inputs).toEqual([])
  pty.removeFailure = false
  await card.getByRole("button", { name: "Retry stop", exact: true }).click()
  await expect(card.getByText("Cancelled", { exact: true })).toBeVisible()
  expect(pty.removed).toEqual(["pty_cicd", "pty_cicd"])
  expect(pty.creates).toHaveLength(1)
})

for (const outcome of ["gone", "finished"] as const) {
  test(`a run left running by a reload resumes from its server PTY (${outcome})`, async ({ page }) => {
    await setup(page)
    const pty = await mockPty(page)
    await openChapter(page)
    await createPipeline(page)
    const card = page.locator("article.mx-card")
    await card.getByRole("button", { name: "Run", exact: true }).click()
    await expect.poll(() => pty.inputs).toEqual(["\r"])
    pty.onConnect = (socket) => {
      if (outcome === "gone") pty.missing = true
      if (outcome === "finished") {
        pty.status = "exited"
        pty.exitCode = 0
      }
      void socket.close({ code: 4404, reason: "session exited" })
    }
    await page.reload()
    await expect(card.locator(".mx-badge").first()).toHaveText(outcome === "gone" ? "Interrupted" : "Passed")
    expect(pty.sockets).toHaveLength(2)
    expect(pty.inputs).toEqual(["\r"])
    await card.getByRole("button", { name: "Logs", exact: true }).click()
    await expect(page.locator('[data-slot="cicd-log"]')).toHaveText(
      outcome === "gone"
        ? /\n\nThe server no longer has this run\. Its result is unknown\.$/
        : /\nOutput produced while Orchestra was closed is not available\.\n\nExited with code 0\.\nPipeline passed\.$/,
    )
  })
}

test("a run the server cannot start is a start failure, not a failed check", async ({ page }) => {
  await setup(page)
  const pty = await mockPty(page)
  pty.createFailure = true
  await openChapter(page)
  await createPipeline(page)
  const card = page.locator("article.mx-card")
  await card.getByRole("button", { name: "Run", exact: true }).click()
  await expect(card.locator(".mx-badge.bad")).toHaveText("Start failed")
  await card.getByRole("button", { name: "Logs", exact: true }).click()
  await expect(page.locator('[data-slot="cicd-log"]')).toHaveText(/\n\nCould not start this run: .+$/)
  await expect(page.locator('[data-slot="cicd-log"]')).not.toContainText("Pipeline failed.")
  expect(pty.sockets).toHaveLength(0)
})

for (const scheme of ["dark", "light"] as const) {
  test(`${scheme}: keyboard opens a workflow source and screenshots`, async ({ page }) => {
    await setup(page, { scheme })
    await openChapter(page)
    await expect(page.locator("html")).toHaveAttribute("data-color-scheme", scheme)
    const debug = page.getByRole("button", { name: "Toggle debug tools", exact: true })
    if ((await debug.isVisible()) && (await debug.getAttribute("aria-pressed")) === "true") await debug.click()
    const notice = page.getByRole("button", { name: "Dismiss Tabs information", exact: true })
    if (await notice.count()) await notice.click()
    await createPipeline(page)
    await page.screenshot({ path: test.info().outputPath(`${scheme}.png`) })
    const view = page.getByRole("button", { name: "View .github/workflows/release.yaml", exact: true })
    await view.focus()
    await page.keyboard.press("Enter")
    const dialog = page.getByRole("dialog", { name: ".github/workflows/release.yaml" })
    await expect(dialog.locator('[data-slot="cicd-source"]')).toHaveText("name: Release\non: [workflow_dispatch]\n")
    await page.screenshot({ path: test.info().outputPath(`${scheme}-source.png`) })
    await page.keyboard.press("Escape")
    await expect(dialog).toHaveCount(0)
    await expect(view).toBeFocused()
    await page.evaluate(() => (document.documentElement.dir = "rtl"))
    await expect(view).toBeVisible()
    await page.screenshot({ path: test.info().outputPath(`${scheme}-rtl.png`) })
  })
}
