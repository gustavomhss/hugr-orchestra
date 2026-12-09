import { expect, test, type Page, type Route } from "@playwright/test"
import { createHash } from "node:crypto"
import { mockOrchestraServer } from "../utils/mock-server"
import type { ModelsExecutionOutput } from "@orchestra/client"
import { Location } from "@orchestra/schema/location"
import { ModelExecution } from "@orchestra/schema/model-execution"
import { Schema } from "effect"

const server = "http://127.0.0.1:4096"
const directory = "/repo/settings"
type Mcp = Record<string, { status: string; error?: string }>

function fixture() {
  return {
    // The V2 global config document: only the settings the app writes.
    config: {
      model: "openai/gpt-5",
      agents: {},
      disabledProviders: [],
      // Rule order matters: the server evaluates rules in order and the last match wins.
      permissions: [
        { action: "glob", resource: "*", effect: "deny" },
        { action: "*", resource: "*", effect: "allow" },
        { action: "bash", resource: "*", effect: "ask" },
        { action: "read", resource: "*", effect: "allow" },
        { action: "read", resource: "*.env", effect: "deny" },
        { action: "edit", resource: "*.md", effect: "deny" },
      ],
    } as Record<string, unknown>,
    mcp: { docs: { status: "connected" }, broken: { status: "failed", error: "Connection refused" } } as Mcp,
    patches: [] as unknown[],
    mcpCalls: [] as string[],
    failPatch: false,
  }
}

test.use({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block" })

test("the sidebar opens the routed view with the mock's masthead, sections and deep links", async ({ page }) => {
  await setup(page, fixture())
  await page.goto("/", { waitUntil: "domcontentloaded" })
  await page.locator(".orchestra-sidebar").getByRole("button", { name: "Settings", exact: true }).click()
  await expect(page).toHaveURL(/\/orchestra\/settings(\?|$)/)
  const view = page.locator('[data-mx-page="settings"]')
  await expect(view.locator(".mx-eyebrow")).toHaveText("Preferences")
  await expect(view.locator("h1")).toHaveText("Settings")
  const nav = page.getByRole("navigation", { name: "Settings sections" }).getByRole("button")
  await expect(nav).toHaveText([
    "General",
    "Shortcuts",
    "Servers",
    "Providers",
    "Models",
    "Permissions",
    "Agents",
    "MCP",
    "Trusted projects",
  ])
  await expect(nav.filter({ hasText: "General" })).toHaveAttribute("aria-current", "page")
  await nav.filter({ hasText: "Models" }).click()
  await expect(page).toHaveURL(/section=models/)
  await expect(nav.filter({ hasText: "Models" })).toHaveAttribute("aria-current", "page")
  await expect(nav.filter({ hasText: "General" })).not.toHaveAttribute("aria-current", "page")
  await page.goto("/orchestra/settings?section=general", { waitUntil: "domcontentloaded" })
  await expect(view.locator('[data-action="settings-palette"]')).toBeVisible()
  await expect(view.locator('[data-action="settings-language"]')).toBeVisible()
  await nav.filter({ hasText: "Servers" }).click()
  await expect(view.locator(".settings-sec > h3")).toHaveText("Servers")
})

test("a malformed shell list stays in General's shell row, which retries, and the app keeps running", async ({
  page,
}) => {
  await setup(page, fixture())
  const replies: unknown[] = [
    {},
    [
      { path: "/bin/zsh", name: "zsh", acceptable: true },
      { path: "/usr/bin/fish", name: "fish", acceptable: false },
    ],
  ]
  let served = 0
  // Registered after the shared mock's empty list, so this answers first: `{}` once, then a real list.
  await page.route(
    (url) => url.origin === server && url.pathname === "/api/config/shells",
    (route) =>
      route.request().method() === "GET"
        ? json(route, replies[Math.min(served++, replies.length - 1)])
        : route.fallback(),
  )
  await page.goto("/orchestra/settings?section=general", { waitUntil: "domcontentloaded" })
  const view = page.locator('[data-mx-page="settings"]')
  const error = view.locator('[data-action="settings-shell-error"]')
  await expect(error).toContainText("Could not load the shells on this server.")
  await expect(page.getByText("Something went wrong")).toHaveCount(0)
  await expect(view.locator('[data-action="settings-shell"]')).toHaveCount(0)
  // Only the shell row depends on that reply: the rest of the section still works.
  await expect(view.locator('[data-action="settings-palette"]')).toBeVisible()
  await expect(view.locator('[data-action="settings-language"]')).toBeVisible()

  await page.setViewportSize({ width: 390, height: 740 })
  const retry = error.getByRole("button", { name: "Try again", exact: true })
  await expect(retry).toBeVisible()
  await expect.poll(() => error.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    const control = element.closest('[data-slot="settings-v2-row-control"]')!.getBoundingClientRect()
    const button = element.querySelector("button")!.getBoundingClientRect()
    return bounds.width > 0 && bounds.left >= control.left - 1 && bounds.right <= control.right + 1 &&
      button.width > 0 && button.left >= bounds.left - 1 && button.right <= bounds.right + 1 &&
      element.scrollWidth <= element.clientWidth + 1
  })).toBe(true)
  await retry.press("Enter")
  await expect(error).toHaveCount(0)
  await page.setViewportSize({ width: 1440, height: 900 })
  const shell = view.locator('[data-action="settings-shell"]')
  await expect(shell).toContainText("Auto (Default)")
  await shell.click()
  await expect(page.getByRole("option", { name: "zsh", exact: true })).toBeVisible()
  await expect(page.getByRole("option", { name: "fish (terminal only)", exact: true })).toBeVisible()
})

test("Servers restores search focus and keeps long filter text contained", async ({ page }) => {
  const secondary = "http://127.0.0.1:4196"
  await setup(page, fixture(), [server, secondary])
  await page.route(secondary + "/**", (route) => route.fulfill({
    status: 503, headers: { "access-control-allow-origin": "*" }, json: { name: "FixtureUnavailable" },
  }))
  await page.goto("/orchestra/settings?section=servers", { waitUntil: "domcontentloaded" })
  const view = page.locator('[data-mx-page="settings"]')
  const search = view.locator(".settings-v2-tab-search input")
  await expect(search).toBeVisible()
  const rows = view.locator(".settings-v2-servers-row")
  await expect(rows.filter({ hasText: "4196" })).toHaveCount(1)
  await expect(rows.filter({ hasText: "4196" }).locator(".settings-v2-servers-name bdi")).toHaveAttribute("dir", "auto")
  await page.setViewportSize({ width: 390, height: 740 })
  await search.fill("unmatched-server-" + "very-long-label-".repeat(18))
  const status = view.locator(".settings-v2-servers-status")
  await expect(status).toBeVisible()
  await expect(status).toHaveAttribute("role", "status")
  await expect.poll(() => status.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  await view.locator(".settings-v2-tab-search-clear").press("Enter")
  await expect(search).toBeFocused()
  await expect(search).toHaveValue("")
  await expect(rows.filter({ hasText: "4196" })).toHaveCount(1)
})

test("General's theme picker offers only Orchestra palettes and recolors the glass without reshaping it", async ({
  page,
}) => {
  await setup(page, fixture())
  await page.goto("/orchestra/settings?section=general", { waitUntil: "domcontentloaded" })
  const view = page.locator('[data-mx-page="settings"]')
  const row = view.locator('[data-slot="orchestra-palette-row"]')
  const picker = row.getByRole("radiogroup", { name: "Theme", exact: true })
  const radio = (name: string) => picker.getByRole("radio", { name, exact: true })
  await expect(picker.getByRole("radio")).toHaveText([
    "System",
    "Dark",
    "Light",
    "Graphite",
    "Gruvbox",
    "GitHub",
    "Nord",
    "AMOLED",
  ])
  // The inherited picker, its scheme select and its docs link are gone.
  await expect(row).not.toContainText(/opencode|OC-2/i)
  await expect(view.locator('[data-action="settings-theme"], [data-action="settings-color-scheme"]')).toHaveCount(0)
  await expect(view.locator('a[href*="opencode.ai"]')).toHaveCount(0)
  await expect(radio("System")).toHaveAttribute("aria-checked", "true")

  const sidebar = page.locator('[data-component="orchestra-sidebar"]')
  // The sidebar's blur is drawn by its glass plate (theme.css).
  const plate = page.locator('[data-glass-plate="sidebar"]')
  const glass = async () => {
    const blur = await plate.evaluate((element) => getComputedStyle(element).backdropFilter)
    return sidebar.evaluate((element, blur) => {
      const style = getComputedStyle(element)
      const box = element.getBoundingClientRect()
      return {
        shape: [blur, style.borderRadius, style.borderTopWidth, box.width, box.height],
        tint: [style.backgroundImage, style.borderTopColor],
      }
    }, blur)
  }
  const light = await glass()
  await radio("Graphite").click()
  await expect(page.locator("html")).toHaveAttribute("data-orchestra-palette", "graphite")
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "dark")
  await expect(radio("Graphite")).toHaveAttribute("aria-checked", "true")
  const graphite = await glass()
  expect(graphite.tint).not.toEqual(light.tint)

  // Arrow keys move the selection; the choice survives a reload, painted before the app mounts.
  await radio("Graphite").press("ArrowRight")
  await expect(radio("Gruvbox")).toBeFocused()
  await expect(page.locator("html")).toHaveAttribute("data-orchestra-palette", "gruvbox")
  await page.reload({ waitUntil: "domcontentloaded" })
  await expect(page.locator("html")).toHaveAttribute("data-orchestra-palette", "gruvbox")
  await expect(radio("Gruvbox")).toHaveAttribute("aria-checked", "true")

  await radio("Dark").click()
  await expect(page.locator("html")).not.toHaveAttribute("data-orchestra-palette", /.*/)
  await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "dark")
  const dark = await glass()
  // Colors only: every palette keeps the glass blur, radius, border width and size of Orchestra's own skin.
  expect(graphite.shape).toEqual(dark.shape)
  expect(dark.tint).not.toEqual(graphite.tint)
})

test("tool permissions follow the server's rule order, save in place, roll back failures and use arrow keys", async ({
  page,
}) => {
  const state = fixture()
  await setup(page, state)
  await page.goto("/orchestra/settings?section=permissions", { waitUntil: "domcontentloaded" })
  await expect(page.locator(".perm-tool")).toHaveCount(14)
  const permissionTable = page.locator(".perm-table")
  await expect(permissionTable).toHaveCount(1)
  await expect(permissionTable).not.toHaveCSS("box-shadow", "none")
  await expect(permissionTable.locator(".tdesc").first()).toHaveCSS("overflow-wrap", "anywhere")
  await expect(page.getByText("Server-wide defaults for every agent and repository.", { exact: false })).toBeVisible()
  const group = (tool: string) => page.getByRole("radiogroup", { name: tool, exact: true })
  const radio = (tool: string, action: string) => group(tool).getByRole("radio", { name: action, exact: true })
  await expect(radio("Bash", "Ask")).toHaveAttribute("aria-checked", "true")
  await expect(radio("Bash", "Allow")).toHaveAttribute("aria-checked", "false")
  await expect(radio("Read", "Allow")).toHaveAttribute("aria-checked", "true")
  // No rule names doom loops, so the config's wildcard decides.
  await expect(radio("Stop repeating loops", "Allow")).toHaveAttribute("aria-checked", "true")
  // glob's Deny comes before the wildcard, which overrides it; the row explains instead of writing.
  await expect(radio("Glob", "Allow")).toHaveAttribute("aria-checked", "true")
  await expect(radio("Glob", "Deny")).toBeDisabled()
  await expect(page.locator('[data-tool="glob"] .tnote')).toHaveText(
    "A later rule in the server config overrides this tool. Edit the config file to change it.",
  )
  // edit only has pattern rules; writing a "*" rule would mean reordering the user's rules.
  await expect(radio("Edit", "Allow")).toHaveAttribute("aria-checked", "true")
  await expect(radio("Edit", "Ask")).toBeDisabled()
  await expect(page.locator('[data-tool="edit"] .tnote')).toHaveText(
    "Pattern rules in the server config set this tool. Edit them in the config file.",
  )

  await radio("Read", "Deny").click()
  await expect(radio("Read", "Deny")).toHaveAttribute("aria-checked", "true")
  await expect.poll(() => state.patches.length).toBe(1)
  // The whole ordered list, with only read's "*" rule changed in place.
  expect(state.patches[0]).toEqual({
    permissions: [
      { action: "glob", resource: "*", effect: "deny" },
      { action: "*", resource: "*", effect: "allow" },
      { action: "bash", resource: "*", effect: "ask" },
      { action: "read", resource: "*", effect: "deny" },
      { action: "read", resource: "*.env", effect: "deny" },
      { action: "edit", resource: "*.md", effect: "deny" },
    ],
  })

  // A failed save restores the state before that save, including the earlier successful one.
  state.failPatch = true
  await radio("Bash", "Deny").click()
  await expect(page.getByText("Failed to update permissions")).toBeVisible()
  await expect(radio("Bash", "Ask")).toHaveAttribute("aria-checked", "true")
  await expect(radio("Bash", "Deny")).toHaveAttribute("aria-checked", "false")
  await expect(radio("Read", "Deny")).toHaveAttribute("aria-checked", "true")
  expect(state.patches.length).toBe(1)

  // One tab stop per group, on the checked option; arrows move and select.
  state.failPatch = false
  await expect(radio("Bash", "Ask")).toHaveAttribute("tabindex", "0")
  await expect(radio("Bash", "Allow")).toHaveAttribute("tabindex", "-1")
  await radio("Bash", "Ask").focus()
  await page.keyboard.press("ArrowRight")
  await expect(radio("Bash", "Deny")).toHaveAttribute("aria-checked", "true")
  await expect(radio("Bash", "Deny")).toBeFocused()
  await expect.poll(() => state.patches.length).toBe(2)
  expect((state.patches[1] as { permissions: unknown[] }).permissions).toContainEqual({
    action: "bash",
    resource: "*",
    effect: "deny",
  })
  await page.keyboard.press("Home")
  await expect(radio("Bash", "Allow")).toHaveAttribute("aria-checked", "true")
  await expect(radio("Bash", "Allow")).toBeFocused()
})

test("providers show the server's route and models set the default and toggle composer visibility", async ({ page }) => {
  const state = fixture()
  await setup(page, state)
  await page.goto("/orchestra/settings?section=providers", { waitUntil: "domcontentloaded" })
  const view = page.locator('[data-mx-page="settings"]')
  await expect(view.getByRole("button", { name: "Connect provider", exact: true })).toBeVisible()
  await expect(view.locator(".settings-sec > h3").first()).toHaveText("Providers")
  // The Providers chapter's list: the same cards, actions and route as the chapter page.
  const cards = view.locator("article.mx-card[data-provider-id]")
  await expect(cards).toHaveCount(2)
  const openai = view.locator('article.mx-card[data-provider-id="openai"]')
  await expect(openai.locator(".mx-badge")).toHaveText(["Connected", "API key"])
  await expect(openai.getByRole("button")).toHaveText(["Configure", "Models", "Disconnect"])
  const popular = view.locator('[data-providers-popular] [data-provider-id="anthropic"]')
  await expect(popular).toContainText("Anthropic")
  await expect(popular.getByRole("button")).toHaveText("Connect")

  // A V2 server picks the route for new turns from its own configuration; the list only reports it.
  await expect(view.getByRole("combobox", { name: "Route for new turns" })).toHaveCount(0)
  await expect(view.locator("[data-providers-route-server]")).toHaveText(
    "This server routes new turns to OpenAI from its own configuration.",
  )

  await openai.getByRole("button", { name: "Models", exact: true }).click()
  await expect(page).toHaveURL(/section=models/)
  const row = view.locator('[data-model="openai/gpt-5"]')
  await expect(row.locator("strong")).toHaveText("GPT-5")
  await expect(row.locator("small")).toHaveText("OpenAI · Context 400K")
  // Any visible model can become the default.
  await view.locator('[data-model="openrouter/gpt-5"]').getByRole("button", { name: /as the default model/ }).click()
  await expect.poll(() => state.patches).toEqual([{ model: "openrouter/gpt-5" }])
  await expect(view.locator('[data-model="openrouter/gpt-5"] .mx-badge')).toHaveText("Default")
  const toggle = row.getByRole("switch", { name: "Enable GPT-5" })
  await expect(toggle).toHaveAttribute("aria-checked", "true")
  await toggle.click()
  await expect(toggle).toHaveAttribute("aria-checked", "false")
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("orchestra.global.dat:model") ?? ""))
    .toMatch(/"providerID":"openai","modelID":"gpt-5","visibility":"hide"/)

  const search = view.getByRole("searchbox", { name: "Search models" })
  await search.fill("sonnet")
  await expect(view.locator("[data-model]")).toHaveCount(1)
  await expect(view.locator("[data-model]")).toHaveAttribute("data-model", "openrouter/claude-sonnet-4")
  await search.fill("nothing like this")
  await expect(view.getByText("No models match your search.")).toBeVisible()

  // The composer reads the same app-wide visibility: the hidden model is gone from its picker.
  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: "Agents" }).click()
  await view.locator('article[data-agent="maestro"]').getByRole("button", { name: "Open Chat" }).click()
  await expect(page).toHaveURL(/\/new-session\?draftId=/)
  await page.locator('[data-action="prompt-model"]').click()
  await expect(page.locator('[data-option-key="openrouter:claude-sonnet-4"]')).toBeVisible()
  await expect(page.locator('[data-option-key="openrouter:gpt-5"]')).toBeVisible()
  await expect(page.locator('[data-option-key="openai:gpt-5"]')).toHaveCount(0)
})

test("agents, MCP servers and shortcuts use the profile's real data and actions", async ({ page }) => {
  const state = fixture()
  await setup(page, state)
  await page.goto("/orchestra/settings?section=agents", { waitUntil: "domcontentloaded" })
  const view = page.locator('[data-mx-page="settings"]')
  const agents = view.locator("article[data-agent]")
  await expect(agents).toHaveCount(2)
  const maestro = view.locator('article[data-agent="maestro"]')
  await expect(maestro.locator(".agent-role")).toHaveText("primary")
  await expect(maestro.locator(".mx-badge")).toHaveText(["gpt-5", "25 steps", "Available"])
  await expect(maestro.getByRole("button", { name: "Open Chat" })).toBeEnabled()
  // Only Maestro chats with the user; every other agent shows why it has no Open Chat.
  const explore = view.locator('article[data-agent="explore"]')
  await expect(explore.getByRole("button", { name: "Open Chat" })).toHaveCount(0)
  await expect(explore.locator(".mx-card-foot")).toHaveText(
    /Only Maestro chats with you; other agents work through it\.$/,
  )
  await expect(maestro.locator(".mx-card-foot")).not.toContainText("Only Maestro")

  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: "MCP" }).click()
  // A V2 server reports only status, so the cards show no endpoint or transport.
  const docs = view.locator('[data-mcp-name="docs"]')
  await expect(docs.locator(".mx-badge")).toHaveText(["Connected"])
  const broken = view.locator('[data-mcp-name="broken"]')
  await expect(broken.locator("p")).toHaveText("Connection refused")
  await expect(broken.locator(".mx-badge.bad")).toHaveText("Error")
  const toggle = docs.getByRole("switch", { name: "Enable docs" })
  await expect(toggle).toHaveAttribute("aria-checked", "true")
  await toggle.click()
  await expect.poll(() => state.mcpCalls).toEqual(["/api/mcp/docs/disconnect"])
  await expect(toggle).toHaveAttribute("aria-checked", "false")

  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: "Shortcuts" }).click()
  // The Shortcuts chapter's editor: Edit opens its dialog, and Escape closes only that dialog.
  await expect(view.getByRole("button", { name: "Reset to defaults" })).toBeVisible()
  const palette = view.locator('[data-shortcut-id="command.palette"]')
  await expect(palette.locator("strong")).toHaveText("Command palette")
  const binding = (await palette.locator("kbd").first().textContent()) ?? ""
  expect(binding).toMatch(/K$/)
  await palette.getByRole("button", { name: "Edit Command palette shortcut" }).click()
  const edit = page.getByRole("dialog")
  await expect(edit.getByRole("textbox", { name: "Key combination" })).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(edit).toHaveCount(0)
  await expect(palette.locator("kbd").first()).toHaveText(binding)
})

test("v2: Disconnect removes stored credentials, confirms removing several, explains what it cannot remove", async ({
  page,
}) => {
  const state = fixture()
  const removed: string[] = []
  const legacyAuth: string[] = []
  await setup(page, state)
  const v2Model = (providerID: string, id: string) => ({
    id,
    providerID,
    name: id.toUpperCase(),
    api: { id, type: "aisdk", package: "@ai-sdk/openai-compatible" },
    capabilities: { tools: true, input: ["text"], output: ["text"] },
    request: { headers: {}, body: {} },
    variants: [],
    time: { released: 1_790_000_000_000 },
    cost: [{ input: 1, output: 1, cache: { read: 0, write: 0 } }],
    status: "active",
    enabled: true,
    limit: { context: 400_000, output: 8_000 },
  })
  const provider = (id: string, name: string, integrationID?: string) => ({
    id,
    integrationID,
    name,
    api: { type: "aisdk", package: "x" },
    request: { headers: {}, body: {} },
  })
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== server) return route.fallback()
    const location = { directory, project: { id: "settings", directory } }
    if (url.pathname.startsWith("/auth/")) legacyAuth.push(url.pathname)
    if (url.pathname.startsWith("/api/credential/") && route.request().method() === "DELETE") {
      removed.push(url.pathname)
      return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } })
    }
    if (url.pathname === "/api/provider")
      return json(route, {
        location,
        data: [
          provider("openai", "OpenAI"),
          provider("openai#work", "OpenAI (work)", "openai"),
          provider("anthropic", "Anthropic"),
          provider("deepseek", "DeepSeek"),
        ],
      })
    if (url.pathname === "/api/integration")
      return json(route, {
        location,
        data: [
          {
            id: "openai",
            name: "OpenAI",
            methods: [{ type: "key" }],
            connections: [
              { type: "credential", id: "cred-default", label: "default" },
              { type: "credential", id: "work", label: "work" },
              { type: "env", name: "OPENAI_API_KEY" },
            ],
          },
          {
            id: "anthropic",
            name: "Anthropic",
            methods: [{ type: "key" }, { type: "oauth", label: "Claude Pro/Max" }],
            connections: [
              { type: "credential", id: "a-default", label: "default" },
              { type: "credential", id: "a-oauth", label: "me@example.com" },
            ],
          },
          {
            id: "deepseek",
            name: "DeepSeek",
            methods: [{ type: "key" }],
            connections: [{ type: "env", name: "DEEPSEEK_API_KEY" }],
          },
        ],
      })
    if (url.pathname === "/api/model")
      return json(route, {
        location,
        data: [v2Model("openai", "gpt-5"), v2Model("anthropic", "claude"), v2Model("deepseek", "chat")],
      })
    if (url.pathname === "/api/model/default") return json(route, { location, data: v2Model("openai", "gpt-5") })
    return route.fallback()
  })
  await page.goto("/orchestra/settings?section=permissions", { waitUntil: "domcontentloaded" })
  // A V2 server shares its tool rules, so the table is editable and carries no read-only note.
  await expect(page.locator(".perm-tool")).toHaveCount(14)
  await expect(page.getByText("This server does not share its tool defaults", { exact: false })).toHaveCount(0)
  await expect(page.getByRole("radiogroup", { name: "Bash", exact: true })).not.toHaveAttribute("aria-disabled", "true")
  await expect(
    page.getByRole("radiogroup", { name: "Bash", exact: true }).getByRole("radio", { name: "Allow", exact: true }),
  ).toBeEnabled()

  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: "Providers" }).click()
  const view = page.locator('[data-mx-page="settings"]')
  await expect(view.locator("[data-providers-route-server]")).toHaveText(
    "This server routes new turns to OpenAI from its own configuration.",
  )
  const disconnect = (id: string) =>
    view.locator(`article[data-provider-id="${id}"]`).getByRole("button", { name: "Disconnect" }).click()
  const confirmDisconnect = async () => {
    await page.getByRole("dialog").getByRole("button", { name: "Disconnect", exact: true }).click()
    await expect(page.getByRole("dialog")).toHaveCount(0)
  }

  // Removing a key asks first; Cancel removes nothing.
  await disconnect("openai")
  const first = page.getByRole("dialog").filter({ hasText: "Disconnect OpenAI?" })
  await expect(first).toContainText("This removes the stored key or sign-in for OpenAI.")
  await first.getByRole("button", { name: "Cancel" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  expect(removed).toEqual([])
  // The default key goes; the labelled key keeps its own card.
  await disconnect("openai")
  await confirmDisconnect()
  await expect.poll(() => removed).toEqual(["/api/credential/cred-default"])
  await disconnect("openai#work")
  await confirmDisconnect()
  await expect.poll(() => removed).toEqual(["/api/credential/cred-default", "/api/credential/work"])

  // One confirmed Disconnect removes every credential behind the card.
  await disconnect("anthropic")
  await expect(page.getByRole("dialog").filter({ hasText: "Disconnect Anthropic?" })).toBeVisible()
  await confirmDisconnect()
  await expect.poll(() => removed.slice(2).sort()).toEqual(["/api/credential/a-default", "/api/credential/a-oauth"])

  // An environment-only provider cannot be disconnected from the app, and says why.
  const deepseek = view.locator('article[data-provider-id="deepseek"]').getByRole("button", { name: "Disconnect" })
  await expect(deepseek).toBeDisabled()
  await expect(deepseek).toHaveAttribute("title", "Connected from your environment variables")
  await expect(page.getByText("Request failed")).toHaveCount(0)
  expect(removed).toHaveLength(4)
  expect(legacyAuth).toEqual([])
})

async function setup(page: Page, state: ReturnType<typeof fixture>, servers: string[] = []) {
  const models = [
    model("openai", "gpt-5", "GPT-5", 400_000),
    model("openrouter", "claude-sonnet-4", "Claude Sonnet 4", 200_000),
    model("openrouter", "gpt-5", "GPT-5 via OpenRouter", 400_000),
  ]
  await page.addInitScript(
    ({ server, directory, servers }) => {
      localStorage.setItem("language.v1", JSON.stringify({ locale: "en" }))
      localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
      localStorage.setItem(
        "orchestra.global.dat:server",
        JSON.stringify({ list: servers, projects: { local: [{ worktree: directory, expanded: true }] } }),
      )
      localStorage.setItem("orchestra.global.dat:layout", JSON.stringify({ home: { selection: { server, directory } } }))
    },
    { server, directory, servers },
  )
  // The provider catalog is served below in the V2 shape, with the integrations the list needs.
  await mockOrchestraServer(page, {
    provider: { all: [], connected: [], default: {} },
    modelExecution(input) {
      const selected = input.model
      // Controlled UI outcomes use the same advertised catalog, not a local copy of server eligibility policy.
      const response: ModelsExecutionOutput = {
        location: { directory, project: { id: "settings", directory } },
        data: {
          models: models.map((model) => ({ model, status: "ready", engine: "orchestra" })),
          ...(selected === undefined ? {} : {
            selection: models.some((model) => model.id === selected.id && model.providerID === selected.providerID)
              ? { status: "ready", engine: "orchestra", ref: { ...selected } }
              : { status: "unavailable", reason: "model-missing", engine: "orchestra", ref: { ...selected } },
          }),
        },
      }
      Schema.decodeUnknownSync(Schema.fromJsonString(Location.response(ModelExecution.Response)))(JSON.stringify(response))
      return response
    },
    directory,
    project: {
      id: "settings",
      name: "Settings repository",
      worktree: directory,
      vcs: "git",
      sandboxes: [],
      time: { created: 1, updated: 1 },
    },
    sessions: [],
    pageMessages: () => ({ items: [] }),
  })
  // Registered after the shared mock, so these answer first.
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== server) return route.fallback()
    const method = route.request().method()
    if (method === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE",
          "access-control-allow-headers": "*",
        },
      })
    const location = { directory, project: { id: "settings", directory } }
    if (url.pathname === "/api/config" && method === "PATCH") {
      if (state.failPatch)
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          headers: { "access-control-allow-origin": "*" },
          body: JSON.stringify({ name: "UnknownError", data: { message: "Config write failed" } }),
        })
      const patch = route.request().postDataJSON()
      state.patches.push(patch)
      Object.assign(state.config, patch)
      return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } })
    }
    if (url.pathname === "/api/config") return json(route, state.config)
    if (url.pathname === "/api/mcp")
      return json(route, { location, data: Object.entries(state.mcp).map(([name, status]) => ({ name, status })) })
    const toggle = url.pathname.match(/^\/api\/mcp\/([^/]+)\/(connect|disconnect)$/)
    if (toggle && method === "POST") {
      state.mcpCalls.push(url.pathname)
      state.mcp[toggle[1]] = { status: toggle[2] === "connect" ? "connected" : "disabled" }
      return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } })
    }
    if (url.pathname === "/api/agent")
      return json(route, {
        location,
        data: [
          agent("maestro", "primary", {
            description: "Orchestrates the work.",
            model: { providerID: "openai", id: "gpt-5" },
            steps: 25,
          }),
          agent("explore", "subagent", { description: "Explores the codebase." }),
          agent("title", "primary", { hidden: true }),
        ],
      })
    if (url.pathname === "/api/provider")
      return json(route, {
        location,
        data: [provider("openai", "OpenAI"), provider("openrouter", "OpenRouter")],
      })
    if (url.pathname === "/api/integration")
      return json(route, {
        location,
        data: [
          integration("openai", "OpenAI", [{ type: "credential", id: "openai-key", label: "default" }]),
          integration("openrouter", "OpenRouter", [{ type: "credential", id: "openrouter-key", label: "default" }]),
          integration("anthropic", "Anthropic", []),
        ],
      })
    if (url.pathname === "/api/model")
      return json(route, {
        location,
        data: models,
      })
    // The server's catalog default follows the configured model, so a saved default comes back on refetch.
    if (url.pathname === "/api/model/default") {
      const configured = String(state.config.model)
      const id = configured.slice(configured.indexOf("/") + 1)
      return json(route, { location, data: model(configured.slice(0, configured.indexOf("/")), id, id, 400_000) })
    }
    return route.fallback()
  })
}

function agent(id: string, mode: string, extra: Record<string, unknown>) {
  return { id, mode, hidden: false, request: { settings: {}, headers: {}, body: {} }, permissions: [], ...extra }
}

function provider(id: string, name: string) {
  return { id, name, api: { type: "aisdk", package: "x" }, request: { headers: {}, body: {} } }
}

function integration(id: string, name: string, connections: unknown[]) {
  return { id, name, methods: [{ type: "key" }], connections }
}

function model(providerID: string, id: string, name: string, context: number): ModelsExecutionOutput["data"]["models"][number]["model"] {
  return {
    id,
    providerID,
    name,
    api: { id, type: "aisdk", package: "@ai-sdk/openai-compatible" },
    capabilities: { tools: true, input: ["text"], output: ["text"] },
    request: { headers: {}, body: {} },
    variants: [],
    time: { released: 1_790_000_000_000 },
    cost: [{ input: 1, output: 1, cache: { read: 0, write: 0 } }],
    status: "active",
    enabled: true,
    limit: { context, output: 32_000 },
  }
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify(body),
  })
}

test("General previews the selected sound from the real audio asset and saves its identity", async ({ page }, testInfo) => {
  await setup(page, fixture())
  await page.goto("/orchestra/settings?section=general", { waitUntil: "domcontentloaded" })
  const sound = page.locator('[data-mx-page="settings"] [data-action="settings-sounds-agent"] [data-component="select-v2"]')
  await expect(sound).toHaveText("Staplebops 01")
  await expect(sound).toBeEnabled()

  const response = page.waitForResponse((response) =>
    response.request().resourceType() === "media" &&
    new URL(response.url()).origin === new URL(page.url()).origin &&
    (/\/assets\/alert-01-[^/]+\.aac$/.test(new URL(response.url()).pathname) ||
      (testInfo.config.metadata.bundle !== "production" &&
        /\/assets\/audio\/alert-01\.aac$/.test(new URL(response.url()).pathname))),
  )
  await sound.click()
  const option = page.getByRole("option", { name: "Alert 01", exact: true })
  await expect(option).toBeVisible()
  await option.click()
  await expect(sound).toHaveText("Alert 01")
  await expect.poll(() => page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem("settings.v3") ?? "{}")
    return { enabled: settings.sounds?.agentEnabled, sound: settings.sounds?.agent }
  })).toEqual({ enabled: true, sound: "alert-01" })

  const media = await response
  expect(media.ok()).toBe(true)
  expect(media.headers()["content-type"]).toMatch(/^audio\//)
  // Chromium can request a range for playback; fetch the exact observed URL for the complete artifact identity.
  const resource = await page.request.get(media.url())
  expect(resource.status()).toBe(200)
  const bytes = await resource.body()
  expect(bytes).toHaveLength(6304)
  expect(createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex"))
    .toBe("dc608d8b1cf7ba3e9b7120ae0e6e3cf34799df1e")
})
