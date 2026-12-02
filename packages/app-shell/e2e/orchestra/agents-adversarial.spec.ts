import { expect, test } from "@playwright/test"
import {
  card,
  configuration,
  dialog,
  directory,
  disclosure,
  openAgent,
  openAgents,
  saveBar,
  screen,
  serverA,
  serverB,
  setup,
  tab,
} from "./chapter-agents.fixture"

test.use({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" })
test.describe.configure({ retries: 0 })

test("sidebar navigation protects an unsaved agent draft", async ({ page }, info) => {
  const mock = await setup(page, {
    files: {
      plan: {
        path: `${directory}/.orchestra/agent/plan.md`,
        exists: true,
        revision: "review-original",
        description: "Original saved remit",
      },
    },
  })
  await openAgents(page)
  await openAgent(page, "plan")
  await configuration(page)
  await expect(screen(page).getByLabel("Description", { exact: true })).toHaveValue("Original saved remit")
  await screen(page).getByLabel("Description", { exact: true }).fill("Unsaved revision that must survive")
  await expect(saveBar(page)).toBeVisible()
  await page.locator('[data-component="orchestra-sidebar"]').getByRole("button", { name: "Home", exact: true }).click()
  const warning = page.getByText("Save or discard your changes before opening another view.", { exact: true })
  await expect(warning).toBeVisible()
  const observations = {
    locationAfterSidebar: new URL(page.url()).pathname,
    unsavedWarningVisible: await warning.isVisible(),
    profileStillMounted: await screen(page).count(),
    writeCount: mock.writes.length,
  }
  await info.attach("agents-sidebar-dirty-observation", { body: JSON.stringify(observations, null, 2), contentType: "application/json" })
  await page.screenshot({ path: info.outputPath("agents-sidebar-dirty.png"), fullPage: true })
  await expect(warning).toBeVisible()
  await expect(page).toHaveURL(/\/orchestra\/agents\/plan$/)
  await expect(screen(page).getByLabel("Description", { exact: true })).toHaveValue("Unsaved revision that must survive")
  await page.getByRole("button", { name: "Keep editing", exact: true }).click()
  await expect(saveBar(page)).toBeVisible()
  expect(mock.writes).toHaveLength(0)
})

test("agent capabilities are isolated between servers sharing a directory and id", async ({ page }, info) => {
  await setup(page)
  const detailReads: string[] = []
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== serverA && url.origin !== serverB) return route.fallback()
    const json = (data: unknown) => route.fulfill({
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ location: { directory }, data }),
    })
    if (url.origin === serverB && url.pathname === "/api/agent") return json([{
      id: "plan",
      name: "Boreal plan",
      description: "Server B configuration",
      native: false,
      mode: "primary",
      hidden: false,
      request: { headers: {}, body: {} },
      permissions: [{ action: "*", resource: "*", effect: "allow" }],
    }])
    if (url.pathname !== "/api/agent/plan/detail") return route.fallback()
    detailReads.push(url.origin)
    return json({
      tools: [{ name: url.origin === serverA ? "server_a_only_tool" : "server_b_only_tool", description: "Server-owned tool" }],
      skills: [],
      engines: [],
    })
  })
  await openAgents(page)
  await openAgent(page, "plan")
  await configuration(page)
  await expect(screen(page).getByLabel("Description", { exact: true })).toHaveValue("Plans repository work")
  await tab(page, "Capabilities").click()
  await expect(screen(page).locator(".agent-list")).toContainText("server_a_only_tool")
  await page.getByRole("button", { name: "Choose project" }).click()
  await page.getByRole("menuitemradio", { name: "Boreal" }).click()
  await expect(screen(page).getByRole("heading", { level: 2, name: "Boreal plan", exact: true })).toBeVisible()
  await tab(page, "Capabilities").click()
  await expect(tab(page, "Tools")).toHaveAttribute("aria-selected", "true")
  await expect(screen(page).locator(".agent-list")).toContainText("server_b_only_tool")
  const observations = {
    activeAgent: await screen(page).getByRole("heading", { level: 2, name: "Boreal plan", exact: true }).textContent(),
    toolText: await screen(page).locator(".agent-list").innerText(),
    detailReadOrigins: detailReads,
  }
  await info.attach("agents-cross-server-observation", { body: JSON.stringify(observations, null, 2), contentType: "application/json" })
  await page.screenshot({ path: info.outputPath("agents-cross-server.png"), fullPage: true })
  await expect(screen(page).locator(".agent-list")).toContainText("server_b_only_tool")
  await expect(screen(page).locator(".agent-list")).not.toContainText("server_a_only_tool")
  expect(new Set(detailReads)).toEqual(new Set([serverA, serverB]))
  await expect(page.getByText("Failed to reload shared", { exact: true })).toHaveCount(0)
})

test("restoring a removed agent preserves its definition after confirming its existing file", async ({ page }, info) => {
  const original = {
    description: "Original planning remit",
    mode: "primary",
    model: "example/reasoner",
    steps: 7,
    system: "Preserve this custom instruction after restoration.",
    permission: { "*": "ask", edit: "deny" },
  }
  const mock = await setup(page, {
    models: true,
    files: {
      plan: { path: `${directory}/.orchestra/agent/plan.md`, exists: true, revision: "before-removal", ...original },
    },
  })
  await openAgents(page)
  await openAgent(page, "plan")
  await configuration(page)
  await expect(screen(page).getByLabel("Description", { exact: true })).toHaveValue(original.description)
  await disclosure(page, "Remove agent")
  await screen(page).getByRole("button", { name: "Remove agent", exact: true }).click()
  await screen(page).getByRole("button", { name: "Remove plan", exact: true }).click()
  await expect(page).toHaveURL(/\/orchestra\/agents$/)
  await expect(card(page, "plan")).toHaveCount(0)
  expect(mock.writes).toHaveLength(1)
  expect(mock.writes[0].body).toMatchObject({ ...original, disable: true, revision: "before-removal" })
  await page.getByRole("button", { name: "Create agent", exact: true }).click()
  await expect(dialog(page).getByRole("heading", { name: "Create agent", exact: true })).toBeVisible()
  await dialog(page).getByLabel("Name", { exact: true }).fill("plan")
  await dialog(page).getByLabel("Description", { exact: true }).fill("Restored planning agent")
  await dialog(page).getByRole("button", { name: "Save", exact: true }).click()
  await expect(dialog(page).getByRole("button", { name: "Restore", exact: true })).toBeVisible()
  expect(mock.writes).toHaveLength(1)
  await dialog(page).getByRole("button", { name: "Restore", exact: true }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(card(page, "plan")).toHaveCount(1)
  expect(mock.writes).toHaveLength(2)
  await openAgent(page, "plan")
  await configuration(page)
  await disclosure(page, "System instructions")
  const observations = {
    original,
    creationWrite: mock.writes[1].body,
    instructionAfterRecreate: await screen(page).getByLabel("System instructions", { exact: true }).inputValue(),
    modeAfterRecreate: await screen(page).getByLabel("Mode", { exact: true }).inputValue(),
    modelAfterRecreate: await screen(page).getByLabel("Model", { exact: true }).inputValue(),
  }
  await info.attach("agents-recreate-observation", { body: JSON.stringify(observations, null, 2), contentType: "application/json" })
  await page.screenshot({ path: info.outputPath("agents-recreate.png"), fullPage: true })
  await expect(screen(page).getByLabel("System instructions", { exact: true })).toHaveValue(original.system)
  await expect(screen(page).getByLabel("Mode", { exact: true })).toHaveValue(original.mode)
  await expect(screen(page).getByLabel("Model", { exact: true })).toHaveValue(original.model)
  expect(mock.writes[1].body).toMatchObject({ ...original, revision: "plan-1" })
  expect(mock.writes[1].body.disable).not.toBe(true)
})

test("skills remain readable while a failed project catalog offers an effective retry", async ({ page }, info) => {
  await setup(page)
  const reads = { count: 0 }
  await page.route("**/api/agent/research/detail?*", async (route) => {
    reads.count += 1
    await route.fulfill({
      status: reads.count === 1 ? 500 : 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(reads.count === 1
        ? { _tag: "UnknownError", message: "Project catalog unavailable" }
        : {
            location: { directory },
            data: {
              tools: [],
              engines: [],
              skills: [{ name: "project-runbook", description: "Project procedures", location: "/repo/shared/.orchestra/skills/project-runbook/SKILL.md" }],
            },
          }),
    })
  })
  await openAgents(page)
  await openAgent(page, "research")
  await tab(page, "Capabilities").click()
  await tab(page, "Skill tree").click()
  await expect(screen(page).getByText("research-survey", { exact: true })).toBeVisible()
  const error = screen(page).getByRole("alert").filter({ has: page.getByRole("button", { name: "Retry", exact: true }) })
  await expect(error).toBeVisible()
  await error.getByRole("button", { name: "Retry", exact: true }).click()
  await expect(screen(page).getByText("project-runbook", { exact: true })).toBeVisible()
  await expect(screen(page).getByText("research-survey", { exact: true })).toBeVisible()
  await expect(error).toHaveCount(0)
  expect(reads.count).toBe(2)
  await page.screenshot({ path: info.outputPath("agents-skills-catalog-recovered.png"), fullPage: true })
})

test("a dirty creation dialog survives Escape until discard is explicit", async ({ page }) => {
  const mock = await setup(page)
  await openAgents(page)
  await page.getByRole("button", { name: "Create agent", exact: true }).click()
  await dialog(page).getByLabel("Name", { exact: true }).fill("draft-agent")
  await dialog(page).getByLabel("Description", { exact: true }).fill("Keep this draft while deciding")
  await dialog(page).getByLabel("Description", { exact: true }).press("Escape")
  await expect(dialog(page).getByRole("button", { name: "Keep editing", exact: true })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog(page)).toBeVisible()
  await dialog(page).getByRole("button", { name: "Keep editing", exact: true }).click()
  await expect(dialog(page).getByLabel("Name", { exact: true })).toHaveValue("draft-agent")
  await expect(dialog(page).getByLabel("Description", { exact: true })).toHaveValue("Keep this draft while deciding")
  await dialog(page).getByLabel("Description", { exact: true }).press("Escape")
  await dialog(page).getByRole("button", { name: "Discard", exact: true }).click()
  await expect(dialog(page)).toHaveCount(0)
  expect(mock.writes).toHaveLength(0)
})

test("switching project cannot replace a dirty agent profile without explicit discard", async ({ page }) => {
  const mock = await setup(page, { models: true })
  await openAgents(page)
  await openAgent(page, "plan")
  await configuration(page)
  await screen(page).getByLabel("Description", { exact: true }).fill("Draft owned by the first server")
  await expect(saveBar(page)).toBeVisible()
  await page.getByRole("button", { name: "Choose project" }).click()
  await page.getByRole("menuitemradio", { name: "Boreal" }).click()
  await expect(page.getByText("Save or discard your changes before opening another view.", { exact: true })).toBeVisible()
  await expect(screen(page).getByLabel("Description", { exact: true })).toHaveValue("Draft owned by the first server")
  await page.getByRole("button", { name: "Keep editing", exact: true }).click()
  await expect(card(page, "plan")).toBeVisible()
  await expect(saveBar(page)).toBeVisible()
  await page.getByRole("button", { name: "Choose project" }).click()
  await page.getByRole("menuitemradio", { name: "Boreal" }).click()
  await page.getByRole("button", { name: "Discard and continue", exact: true }).click()
  await expect(card(page, "boreal-agent")).toBeVisible()
  await expect(saveBar(page)).toHaveCount(0)
  expect(mock.writes).toHaveLength(0)
})

// Native select insertion runs in Chromium: Happy DOM 20.12.0 resolves multiple selected
// options by their count instead of the selected option's DOM position.
test("a late MCP catalog shows the stored permission without creating a dirty draft", async ({ page }) => {
  const mock = await setup(page, {
    files: {
      plan: {
        path: directory + "/.orchestra/agent/plan.md",
        exists: true,
        revision: "mcp-stored",
        description: "The file arrives before MCP",
        permission: { "docs_*": "deny" },
      },
    },
  })
  const gate = Promise.withResolvers<void>()
  const requested = Promise.withResolvers<void>()
  await page.route(/\/api\/mcp(?:\?.*)?$/, async (route) => {
    requested.resolve()
    await gate.promise
    await route.fulfill({
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ location: { directory }, data: [{ name: "docs", status: { status: "connected" } }] }),
    })
  })
  try {
    await openAgents(page)
    await openAgent(page, "plan")
    await configuration(page)
    await expect(screen(page).getByLabel("Description", { exact: true })).toHaveValue("The file arrives before MCP")
    await disclosure(page, "Tool permissions")
    await requested.promise
    await expect(screen(page).getByLabel("docs (MCP server)", { exact: true })).toHaveCount(0)
    await expect(saveBar(page)).toHaveCount(0)
    gate.resolve()
    await expect(screen(page).getByLabel("docs (MCP server)", { exact: true })).toHaveValue("deny")
    await expect(saveBar(page)).toHaveCount(0)
    expect(mock.writes).toHaveLength(0)
  } finally {
    gate.resolve()
  }
})
