import { expect, test, type Page, type Route } from "@playwright/test"
import type { ProvidersExecutionHostsOutput } from "@orchestra/client"

const server = "http://127.0.0.1:4096"
const directory = "/repo/providers"
const location = { directory, project: { id: "project-a", directory } }
const secret = "sk-test-not-a-real-key-7f3a"

type Call = { method: string; path: string; body: unknown }
type Mock = {
  calls: Call[]
  failProviders?: boolean
  auto?: "pending" | "failed" | "complete"
  fillers?: number
  engine?: string
  claude?: { signedIn: boolean; loginError?: string }
  legacyLogin?: boolean
  loginKind?: "browser-code" | "browser-only"
  managedLogin?: boolean
  loginAttempt?: { id: string; status: "pending" | "completed" | "failed" | "cancelled" | "expired" }
  hosts?: ProvidersExecutionHostsOutput["data"]
}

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
  limit: { context: 200_000, output: 8_000 },
})
const v2Provider = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  api: { type: "aisdk", package: "x" },
  request: { headers: {}, body: {} },
  ...extra,
})
const openai = {
  id: "openai",
  name: "OpenAI",
  methods: [
    { type: "key" },
    { type: "oauth", id: "code", label: "Sign in with a code" },
    { type: "oauth", id: "auto", label: "Sign in on this device" },
    {
      type: "oauth",
      id: "prompted",
      label: "Enterprise sign-in",
      prompts: [
        {
          type: "select",
          key: "deployment",
          message: "Deployment",
          options: [
            { label: "Cloud", value: "cloud" },
            { label: "Self-hosted", value: "self" },
          ],
        },
        { type: "text", key: "host", message: "Host", when: { key: "deployment", op: "eq", value: "self" } },
      ],
    },
    { type: "oauth", id: "bad", label: "Broken link" },
  ],
  connections: [
    { type: "credential", id: "oauth-1", label: "me@example.com" },
    { type: "credential", id: "work", label: "work" },
  ],
}
const openrouter = { id: "openrouter", name: "OpenRouter", methods: [{ type: "key" }], connections: [] }

test("v2: error and retry, server route, confirmed credential removal, key and picker", async ({ page }) => {
  const mock: Mock = { calls: [], failProviders: true, fillers: 40 }
  await setup(page, mock, "light")
  await openProviders(page)
  const chapter = page.locator('[data-chapter="providers"]')
  await expect(chapter.getByRole("alert")).toContainText("Could not load providers for this project.")
  await expect(chapter.locator(".mx-card")).toHaveCount(0)
  mock.failProviders = false
  await chapter.getByRole("button", { name: "Try again" }).click()
  const cards = chapter.locator(".mx-card")
  await expect(cards).toHaveCount(3)
  const search = chapter.locator(".providers-toolbar input")
  await search.fill("OpenRouter")
  await expect(cards).toHaveCount(0)
  await expect(chapter.locator("[data-providers-popular] .mx-row").filter({ hasText: "OpenRouter" })).toBeVisible()
  await expect(chapter.locator(".mx-empty[role=status]")).toHaveCount(0)
  await search.fill("unmatched-provider-inventory")
  await expect(chapter.locator(".mx-empty[role=status]")).toBeVisible()
  await page.setViewportSize({ width: 390, height: 740 })
  const clear = chapter.locator(".providers-clear-search")
  await expect(clear).toBeVisible()
  await expect.poll(() => clear.evaluate((button) => {
    const toolbar = button.closest(".providers-toolbar")!
    const bounds = toolbar.getBoundingClientRect()
    const input = toolbar.querySelector("input")!.getBoundingClientRect()
    const action = button.getBoundingClientRect()
    return input.width >= 120 && action.width > 0 &&
      [input, action].every((box) => box.left >= bounds.left - 1 && box.right <= bounds.right + 1)
  })).toBe(true)
  await clear.press("Enter")
  await expect(search).toBeFocused()
  await expect(search).toHaveValue("")
  await expect(cards).toHaveCount(3)
  await expect.poll(() => cards.evaluateAll((items) =>
    items.every((card) => card.scrollWidth <= card.clientWidth + 1))).toBe(true)
  await page.screenshot({ path: test.info().outputPath("providers-compact.png") })
  await page.setViewportSize({ width: 1440, height: 900 })

  await expect(chapter.getByRole("combobox", { name: "Route for new turns" })).toHaveCount(0)
  await expect(chapter.locator("[data-providers-route-server]")).toHaveText(
    "This server routes new turns to OpenCode Zen from its own configuration.",
  )

  const orchestra = chapter.locator('.mx-card[data-provider-id="opencode"]')
  await expect(orchestra.locator(".mx-badge")).toHaveText(["Connected", "Config"])
  await expect(orchestra.getByRole("button", { name: "Disconnect" })).toBeDisabled()
  const signedIn = chapter.locator('.mx-card[data-provider-id="openai"]')
  await expect(signedIn.locator(".mx-badge")).toHaveText(["Connected", "Credential"])
  const keyed = chapter.locator('.mx-card[data-provider-id="openai#work"]')
  await expect(keyed.locator(".mx-badge")).toHaveText(["Connected", "API key"])
  await expect(keyed.locator("h3")).toHaveText("OpenAI (work)")

  const connect = page.locator('[data-component="dialog-v2"]')
  await keyed.getByRole("button", { name: "Configure" }).click()
  await expect(connect.getByText("Connect OpenAI", { exact: true })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(connect).toHaveCount(0)

  const dialog = page.locator(".providers-dialog")
  await signedIn.getByRole("button", { name: "Disconnect" }).click()
  await expect(dialog.getByRole("heading", { name: "Disconnect OpenAI?" })).toBeVisible()
  await dialog.getByRole("button", { name: "Disconnect" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText("OpenAI disconnected", { exact: true })).toBeVisible()
  expect(mock.calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
    "/api/credential/oauth-1",
  ])

  const popular = chapter.locator("[data-providers-popular] .mx-row")
  await popular.filter({ hasText: "OpenRouter" }).getByRole("button", { name: "Connect" }).click()
  await connect.getByLabel("OpenRouter API key", { exact: true }).fill(secret)
  await connect.locator('[data-action="provider-connect-submit"]').click()
  await expect(connect).toHaveCount(0)
  expect(
    mock.calls.find((call) => call.method === "POST" && call.path === "/api/integration/openrouter/connect/key")?.body,
  ).toMatchObject({ key: secret })
  await expectSecretGone(page)

  // The picker lists Claude mode and every integration; a server that cannot save a custom provider is not offered one.
  await chapter.getByRole("button", { name: "Connect provider" }).click()
  await expect(connect.locator("[data-provider-id]")).toHaveCount(43)
  await expect(connect.locator('[data-provider-id="_custom"]')).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath("v2-light.png") })
})

test("v2: a failed reload after a disconnect tells the user", async ({ page }) => {
  const mock: Mock = { calls: [] }
  await setup(page, mock, "light")
  await openProviders(page)
  const chapter = page.locator('[data-chapter="providers"]')
  const signedIn = chapter.locator('.mx-card[data-provider-id="openai"]')
  await expect(signedIn.locator(".mx-badge")).toHaveText(["Connected", "Credential"])
  mock.failProviders = true
  await signedIn.getByRole("button", { name: "Disconnect" }).click()
  await page.locator(".providers-dialog").getByRole("button", { name: "Disconnect" }).click()
  await expect(page.getByText("Could not reload the providers list", { exact: true })).toBeVisible()
})

test("v2: OAuth code, automatic, prompted and unsafe-link flows", async ({ page }) => {
  const mock: Mock = { calls: [], auto: "pending" }
  await setup(page, mock)
  await openProviders(page)
  const chapter = page.locator('[data-chapter="providers"]')
  const card = chapter.locator('.mx-card[data-provider-id="openai"]')
  const dialog = page.locator('[data-component="dialog-v2"]')
  const method = (name: string) => dialog.getByRole("button", { name, exact: true })
  const oauth = (id: string) =>
    mock.calls.filter((call) => call.path === `/api/integration/openai/connect/oauth` && body(call).methodID === id)

  await card.getByRole("button", { name: "Configure" }).click()
  await expect(dialog.getByText("Select login method for OpenAI.", { exact: true })).toBeVisible()
  await method("Sign in with a code").click()
  await expect(dialog.getByRole("link", { name: "this link" })).toHaveAttribute(
    "href",
    "https://auth.example.test/code",
  )
  await dialog.getByRole("button", { name: "Continue" }).click()
  await expect(dialog.getByRole("alert")).toHaveText("Authorization code is required")
  await dialog.getByLabel("Sign in with a code authorization code", { exact: true }).fill("code-123")
  await dialog.getByRole("button", { name: "Continue" }).click()
  await expect(dialog).toHaveCount(0)
  expect(
    mock.calls.find((call) => call.path === "/api/integration/openai/connect/oauth/att-code/complete")?.body,
  ).toEqual({ code: "code-123" })

  // Automatic sign-in polls while it waits, can be cancelled, and starts over after a refusal.
  await card.getByRole("button", { name: "Configure" }).click()
  await method("Sign in on this device").click()
  await expect(dialog.getByLabel("Confirmation code", { exact: true })).toHaveValue("ABCD-1234")
  await expect(dialog.getByText("Waiting for authorization...", { exact: true })).toBeVisible()
  await expect.poll(() => statusPolls(mock)).toBeGreaterThan(1)
  expect(mock.calls.some((call) => call.path.endsWith("/att-auto/complete"))).toBe(false)
  const cancelled = page.waitForResponse(
    (response) =>
      response.request().method() === "DELETE" &&
      new URL(response.url()).pathname === "/api/integration/openai/connect/oauth/att-auto",
  )
  mock.auto = "failed"
  expect((await cancelled).status()).toBe(204)
  await expect(dialog.getByText("Authorization failed: Denied by user", { exact: true })).toBeVisible()
  mock.auto = "complete"
  await dialog.getByRole("button", { name: "Try again" }).click()
  await expect(dialog).toHaveCount(0)
  expect(oauth("auto")).toHaveLength(2)

  await card.getByRole("button", { name: "Configure" }).click()
  await method("Enterprise sign-in").click()
  await dialog.locator('[data-slot="list-item"]', { hasText: "Self-hosted" }).click()
  await dialog.getByLabel("Host", { exact: true }).fill("https://sso.example.test")
  await dialog.getByRole("button", { name: "Continue" }).click()
  await expect(dialog.getByLabel("Enterprise sign-in authorization code", { exact: true })).toBeVisible()
  expect(body(oauth("prompted")[0]).inputs).toEqual({ deployment: "self", host: "https://sso.example.test" })
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)

  // A link that is not a web address is refused, never rendered.
  await card.getByRole("button", { name: "Configure" }).click()
  await method("Broken link").click()
  await expect(
    dialog.getByText("Authorization failed: The server returned an authorization link that is not a web address.", {
      exact: true,
    }),
  ).toBeVisible()
  await expect(dialog.locator("a")).toHaveCount(0)
})

test("v2: Claude mode engine write and sign-in states", async ({ page }) => {
  const mock: Mock = { calls: [], claude: { signedIn: false } }
  await setup(page, mock)
  await openProviders(page)
  const section = page.locator("[data-providers-claude-mode]")
  await expect(section.getByRole("heading", { name: "Plugin Mode" })).toBeVisible()
  const engine = section.getByRole("combobox", { name: "Maestro execution mode" })
  await expect(engine).toHaveValue("orchestra")
  // Native HTMLOptionElement.disabled is the browser selection gate, not the combobox's accessibility state.
  await expect(engine.locator('option[value="claude-code"]')).toHaveJSProperty("disabled", true)
  expect(patches(mock)).toEqual([])

  // Claude Code opens the browser itself, so the app must not open the fallback URL on its own.
  await page.evaluate(() => {
    const opened: string[] = []
    Object.assign(window, { opened })
    window.open = (url) => {
      opened.push(String(url))
      return null
    }
  })
  const opened = () => page.evaluate(() => (window as unknown as { opened: string[] }).opened)
  await section.getByRole("button", { name: "Sign in to Claude" }).click()
  await expect(section.getByRole("status")).toHaveText("Waiting for your browser…")
  expect(mock.calls.filter((call) => call.path === "/api/provider/execution-hosts/claude-code/login")).toHaveLength(1)
  expect(mock.calls.filter((call) => call.path === "/api/provider/claude-code/login")).toHaveLength(0)
  expect(await opened()).toEqual([])
  await section.getByRole("button", { name: "Browser didn't open? Open the sign-in page" }).click()
  await expect.poll(opened).toEqual(["https://claude.example.test/login"])

  await section.getByRole("button", { name: "Cancel" }).click()
  await expect(section.getByRole("status")).toHaveCount(0)
  await section.getByRole("button", { name: "Sign in to Claude" }).click()
  const submit = section.getByRole("button", { name: "Submit code" })
  await expect(submit).toBeDisabled()
  await section.getByLabel("Paste the code from the sign-in page").fill(" abc#state ")
  await submit.click()
  await expect(section.getByText("Signed in as me@example.com · Max")).toBeVisible()
  await expect(engine.locator('option[value="claude-code"]')).toHaveJSProperty("disabled", false)
  await engine.selectOption("claude-code")
  await expect.poll(() => patches(mock).at(-1)).toEqual({ agents: { maestro: { engine: "claude-code" } } })
  await expect(engine).toHaveValue("claude-code")
  await expect(engine).toBeEnabled()
  expect(mock.calls.find((call) => call.path === "/api/provider/execution-hosts/claude-code/login/code")?.body).toEqual({
    code: "abc#state",
  })
  await expect(section.getByRole("button", { name: "Sign in to Claude" })).toHaveCount(0)
  await expect(section.getByRole("status")).toHaveCount(0)
})

test("v2: Claude mode shows the sign-in failure message", async ({ page }) => {
  const mock: Mock = { calls: [], legacyLogin: true, claude: { signedIn: false, loginError: "Managed settings block sign-in." } }
  await setup(page, mock)
  await openProviders(page)
  const section = page.locator("[data-providers-claude-mode]")
  await section.getByRole("button", { name: "Sign in to Claude" }).click()
  await expect(section.getByRole("alert")).toHaveText("Sign-in failed: Managed settings block sign-in.")
  await expect(section.getByRole("button", { name: "Sign in to Claude" })).toBeVisible()
  expect(mock.calls.filter((call) => call.path === "/api/provider/execution-hosts/claude-code/login")).toHaveLength(1)
  expect(mock.calls.filter((call) => call.path === "/api/provider/claude-code/login")).toHaveLength(1)
})

test("v2: plugin selector uses registered hosts and preserves an unavailable configured identity", async ({ page }) => {
  const mock: Mock = { calls: [], engine: "missing-engine", hosts: [
    { id: "fixture-ready", registration: "registered", providerID: "anthropic", qualification: "qualified",
      account: { installation: "installed", authentication: "signed-in" }, login: "supported" },
    { id: "fixture-unqualified", registration: "registered", providerID: "anthropic", qualification: "unqualified",
      account: { installation: "installed", authentication: "signed-in" }, login: "unsupported" },
  ] }
  await setup(page, mock)
  await openProviders(page)
  const engine = page.locator("[data-providers-claude-mode]").getByRole("combobox", { name: "Maestro execution mode" })
  await expect(engine).toHaveValue("missing-engine")
  await expect(engine.locator('option[value="missing-engine"]')).toContainText("Not registered")
  await expect(engine.locator('option[value="fixture-unqualified"]')).toHaveJSProperty("disabled", true)
  await expect(engine.locator('option[value="fixture-ready"]')).toHaveJSProperty("disabled", false)
  await expect(engine.locator('option[value="missing-engine"]')).toHaveJSProperty("disabled", true)
  await expect(engine.locator('option[value="claude-code"]')).toHaveCount(0)
  expect(patches(mock)).toEqual([])
  await engine.selectOption("fixture-ready")
  await expect.poll(() => patches(mock).at(-1)).toEqual({ agents: { maestro: { engine: "fixture-ready" } } })
  await expect(engine).toHaveValue("fixture-ready")
})

test("v2: another registered harness signs in without selecting an unqualified engine or calling Claude", async ({ page }) => {
  const mock: Mock = { calls: [], hosts: [
    { id: "fixture-other", registration: "registered", providerID: "google", qualification: "unqualified",
      account: { installation: "installed", authentication: "signed-out" }, login: "supported" },
  ] }
  await setup(page, mock)
  await openProviders(page)
  const section = page.locator("[data-providers-claude-mode]")
  const account = section.locator('[data-providers-host-account="fixture-other"]')
  await expect(account.getByText("Not signed in")).toBeVisible()
  await account.getByRole("button", { name: "Sign in to fixture-other" }).click()
  const form = section.locator('[data-providers-host-signin="fixture-other"]')
  await expect(form.getByLabel("Paste the code from the sign-in page")).toBeEnabled()
  await form.getByLabel("Paste the code from the sign-in page").fill("fixture#state")
  await form.getByRole("button", { name: "Submit code" }).click()
  await expect(account.getByText("Signed in", { exact: true })).toBeVisible()
  await expect(form).toHaveCount(0)
  const engine = section.getByRole("combobox", { name: "Maestro execution mode" })
  await expect(engine).toHaveValue("orchestra")
  await expect(engine.locator('option[value="fixture-other"]')).toHaveJSProperty("disabled", true)
  expect(mock.calls.filter((call) => call.path.includes("/login")).map((call) => call.path)).toEqual([
    "/api/provider/execution-hosts/fixture-other/login",
    "/api/provider/execution-hosts/fixture-other/login/code",
  ])
  expect(patches(mock)).toEqual([])
})

test("v2: browser-only harness authorization observes native completion without a code or engine switch", async ({ page }) => {
  const mock: Mock = { calls: [], loginKind: "browser-only", hosts: [
    { id: "fixture-browser", registration: "registered", providerID: "google", qualification: "unqualified",
      account: { installation: "installed", authentication: "signed-out" }, login: "supported" },
  ] }
  await setup(page, mock)
  await openProviders(page)
  const section = page.locator("[data-providers-claude-mode]")
  const account = section.locator('[data-providers-host-account="fixture-browser"]')
  await page.evaluate(() => {
    const opened: string[] = []
    Object.assign(window, { opened })
    window.open = (url) => { opened.push(String(url)); return null }
  })
  const opened = () => page.evaluate(() => (window as unknown as { opened: string[] }).opened)
  await account.getByRole("button", { name: "Sign in to fixture-browser" }).click()
  const form = section.locator('[data-providers-host-signin="fixture-browser"]')
  await expect(form.getByRole("button", { name: "Open the sign-in page" })).toBeEnabled()
  expect(await opened()).toEqual([])
  await expect(form.getByLabel("Paste the code from the sign-in page")).toHaveCount(0)
  await expect(form.getByRole("button", { name: "Submit code" })).toHaveCount(0)
  await expect(form.getByRole("button", { name: "Cancel" })).toHaveCount(0)
  await form.getByRole("button", { name: "Open the sign-in page" }).click()
  await expect.poll(opened).toEqual(["https://claude.example.test/login"])
  await expect(account.getByText("Not signed in")).toBeVisible()
  mock.hosts = mock.hosts?.map((host) => host.registration === "registered"
    ? { ...host, account: { ...host.account, authentication: "signed-in" } } : host)
  await expect(account.getByText("Signed in", { exact: true })).toBeVisible()
  await expect(form).toHaveCount(0)
  const engine = section.getByRole("combobox", { name: "Maestro execution mode" })
  await expect(engine).toHaveValue("orchestra")
  await expect(engine.locator('option[value="fixture-browser"]')).toHaveJSProperty("disabled", true)
  expect(mock.calls.filter((call) => call.path.includes("/login")).map((call) => call.path)).toEqual([
    "/api/provider/execution-hosts/fixture-browser/login",
  ])
  expect(patches(mock)).toEqual([])
})

test("v2: managed browser authorization cancels exactly one attempt and separates terminal receipt from account readiness", async ({ page }) => {
  const mock: Mock = { calls: [], loginKind: "browser-only", managedLogin: true, hosts: [
    { id: "fixture-managed", registration: "registered", providerID: "google", qualification: "unqualified",
      account: { installation: "installed", authentication: "unknown" }, login: "supported" },
  ] }
  await setup(page, mock)
  await openProviders(page)
  const section = page.locator("[data-providers-claude-mode]")
  const account = section.locator('[data-providers-host-account="fixture-managed"]')
  const signIn = account.getByRole("button", { name: "Sign in to fixture-managed" })
  const form = section.locator('[data-providers-host-signin="fixture-managed"]')
  await signIn.click()
  await expect(form.getByRole("button", { name: "Cancel" })).toBeEnabled()
  const first = mock.loginAttempt!.id
  await expect(form.getByRole("button", { name: "Submit code" })).toHaveCount(0)
  await form.getByRole("button", { name: "Cancel" }).click()
  await expect(section.getByRole("status")).toHaveText("Browser authorization cancelled.")
  await expect(form).toHaveCount(0)
  expect(mock.loginAttempt?.status).toBe("cancelled")
  expect(mock.calls.filter((call) => call.path.endsWith("/cancel")).map((call) => call.path)).toEqual([
    "/api/provider/execution-hosts/fixture-managed/login/" + first + "/cancel",
  ])
  await signIn.click()
  await expect(form.getByRole("button", { name: "Cancel" })).toBeEnabled()
  expect(mock.loginAttempt?.id).not.toBe(first)
  mock.loginAttempt!.status = "completed"
  await expect(section.getByRole("status")).toHaveText("Browser authorization completed. Account status is verified separately.")
  await expect(form).toHaveCount(0)
  await expect(account.getByText("Status unknown")).toBeVisible()
  const engine = section.getByRole("combobox", { name: "Maestro execution mode" })
  await expect(engine).toHaveValue("orchestra")
  await expect(engine.locator('option[value="fixture-managed"]')).toHaveJSProperty("disabled", true)
  expect(patches(mock)).toEqual([])
  expect(mock.calls.some((call) => call.path.endsWith("/login/code"))).toBe(false)
})

function body(call: Call) {
  return call.body as { methodID?: string; inputs?: Record<string, string> }
}

function statusPolls(mock: Mock) {
  return mock.calls.filter((call) => call.method === "GET" && call.path.endsWith("/connect/oauth/att-auto")).length
}

function patches(mock: Mock) {
  return mock.calls.filter((call) => call.method === "PATCH" && call.path === "/api/config").map((call) => call.body)
}

async function expectSecretGone(page: Page) {
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain(secret)
  expect(page.url()).not.toContain(secret)
  expect(await page.content()).not.toContain(secret)
}

async function openProviders(page: Page) {
  // Providers left the sidebar; the deep link is the entry point this helper exercises.
  await page.goto("/orchestra/providers", { waitUntil: "domcontentloaded" })
  await expect(page).toHaveURL(/\/orchestra\/providers$/)
}

async function setup(page: Page, mock: Mock, scheme: "dark" | "light" = "dark") {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.addInitScript(
    ({ server, directory, scheme }) => {
      localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
      localStorage.setItem("language.v1", JSON.stringify({ locale: "en" }))
      localStorage.setItem("orchestra-theme-id", "oc-2")
      localStorage.setItem("orchestra-color-scheme", scheme)
      localStorage.setItem("app-version.v1", JSON.stringify({ version: "1.18.27" }))
      localStorage.setItem(
        "orchestra.global.dat:server",
        JSON.stringify({ list: [], projects: { local: [{ worktree: directory }] } }),
      )
      localStorage.setItem(
        "orchestra.global.dat:layout",
        JSON.stringify({ home: { selection: { server, directory } } }),
      )
    },
    { server, directory, scheme },
  )
  const config = {
    provider: {
      local: { name: "Local LLM", npm: "@ai-sdk/openai-compatible", models: { qwen: { name: "Qwen" } } },
      lmstudio: { name: "LM Studio", npm: "@ai-sdk/openai-compatible", models: { gemma: { name: "Gemma" } } },
    },
    disabled_providers: ["local"],
  }
  const fillers = Array.from({ length: mock.fillers ?? 0 }, (_, index) => ({
    id: `filler-${String(index).padStart(2, "0")}`,
    name: `Filler ${String(index).padStart(2, "0")}`,
    methods: [{ type: "key" }],
    connections: [],
  }))
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== server) return route.fallback()
    const path = url.pathname
    const method = route.request().method()
    const raw = route.request().postData()
    if (method !== "GET" || path.includes("/connect/oauth/"))
      mock.calls.push({ method, path, body: raw ? JSON.parse(raw) : undefined })
    const project = {
      id: "project-a",
      name: "Providers project",
      worktree: directory,
      vcs: "git",
      time: { created: 1, updated: 1 },
      sandboxes: [],
    }
    if (path === "/global/event" || path === "/event" || path === "/api/event")
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: ": ok\n\n" })
    if (path === "/api/health") return json(route, { healthy: true, version: "2", pid: 1 })
    if (path === "/api/config" && method === "PATCH") {
      const patch = JSON.parse(raw ?? "{}")
      if (patch.agents) mock.engine = patch.agents.maestro.engine
      return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } })
    }
    if (path === "/api/config")
      return json(route, {
        disabledProviders: config.disabled_providers,
        agents: mock.engine ? { maestro: { engine: mock.engine } } : {},
      })
    if (path === "/api/provider/execution-hosts/status") {
      const data = mock.hosts !== undefined ? mock.hosts : mock.claude ? [{
        id: "claude-code", registration: "registered", providerID: "anthropic", qualification: "qualified",
        account: { installation: "installed", authentication: mock.claude.signedIn ? "signed-in" : "signed-out" },
        login: "supported",
      }] : []
      return json(route, { location, data })
    }
    const attempt = /^\/api\/provider\/execution-hosts\/([^/]+)\/login\/([^/]+)\/(status|cancel)$/.exec(path)
    if (attempt) {
      if (attempt[1] !== "fixture-managed" || attempt[2] !== mock.loginAttempt?.id)
        return json(route, { location, data: null })
      if (attempt[3] === "cancel" && mock.loginAttempt.status === "pending") mock.loginAttempt.status = "cancelled"
      return json(route, { location, data: mock.loginAttempt.status })
    }
    const login = /^\/api\/provider\/execution-hosts\/([^/]+)\/login(\/code)?$/.exec(path)
    if (login) {
      if (mock.legacyLogin) return json(route, { message: "Not found" }, 404)
      const id = decodeURIComponent(login[1])
      const host = mock.hosts?.find((item) => item.id === id && item.registration === "registered")
      const claude = id === "claude-code" ? mock.claude : undefined
      if (!claude && (!host || host.registration !== "registered" || host.login !== "supported"))
        return json(route, { _tag: "ServiceUnavailableError", message: "Official harness sign-in is unavailable" }, 503)
      if (login[2]) {
        if (mock.loginKind === "browser-only") return json(route, { _tag: "ServiceUnavailableError", message: "Code submission is unavailable" }, 503)
        if (claude) claude.signedIn = true
        if (host?.registration === "registered") mock.hosts = mock.hosts?.map((item) => item.id === id
          ? { ...host, account: { ...host.account, authentication: "signed-in" } } : item)
        return json(route, { location, data: true })
      }
      if (mock.managedLogin && mock.loginKind === "browser-only") {
        if (mock.loginAttempt?.status === "pending")
          return json(route, { _tag: "ServiceUnavailableError", message: "Attempt already running" }, 503)
        mock.loginAttempt = { id: crypto.randomUUID(), status: "pending" }
        return json(route, { location, data: { kind: "browser-only", url: "https://claude.example.test/login", attemptID: mock.loginAttempt.id } })
      }
      return claude?.loginError
        ? json(route, { _tag: "ServiceUnavailableError", message: claude.loginError }, 503)
        : json(route, { location, data: { kind: mock.loginKind ?? "browser-code", url: "https://claude.example.test/login" } })
    }
    if (path === "/api/provider/claude-code/account" && mock.claude)
      return json(
        route,
        mock.claude.signedIn ? { signedIn: true, email: "me@example.com", subscription: "Max" } : { signedIn: false },
      )
    if (path === "/api/provider/claude-code/login" && mock.claude)
      return mock.claude.loginError
        ? json(route, { _tag: "ServiceUnavailableError", message: mock.claude.loginError }, 503)
        : json(route, { url: "https://claude.example.test/login" })
    if (path === "/api/provider/claude-code/login/code" && mock.claude) {
      mock.claude.signedIn = true
      return json(route, true)
    }
    if (path === "/api/provider") {
      if (mock.failProviders) return json(route, { message: "boom" }, 500)
      return json(route, {
        location,
        data: [
          v2Provider("opencode", "OpenCode Zen", { request: { headers: {}, body: { apiKey: "public" } } }),
          v2Provider("openai", "OpenAI"),
          v2Provider("openai#work", "OpenAI (work)", { integrationID: "openai" }),
        ],
      })
    }
    if (path === "/api/integration") return json(route, { location, data: [openai, openrouter, ...fillers] })
    if (path === "/api/integration/openai") return json(route, { location, data: openai })
    if (path === "/api/integration/openrouter") return json(route, { location, data: openrouter })
    if (path === "/api/integration/openrouter/connect/key")
      return route.fulfill({ status: 204 })
    if (path === "/api/integration/openai/connect/oauth") {
      const methodID = JSON.parse(raw ?? "{}").methodID
      const time = { created: 1, expires: 9_999_999_999_999 }
      if (methodID === "auto")
        return json(route, {
          location,
          data: {
            attemptID: "att-auto",
            url: "https://auth.example.test/device",
            instructions: "Enter code: ABCD-1234",
            mode: "auto",
            time,
          },
        })
      return json(route, {
        location,
        data: {
          attemptID: "att-code",
          url: methodID === "bad" ? "javascript:alert(1)" : "https://auth.example.test/code",
          instructions: "Paste the code",
          mode: "code",
          time,
        },
      })
    }
    if (method === "DELETE" && /^\/api\/integration\/openai\/connect\/oauth\/[^/]+$/.test(path))
      return route.fulfill({ status: 204 })
    if (method === "GET" && path === "/api/integration/openai/connect/oauth/att-auto") {
      const time = { created: 1, expires: 9_999_999_999_999 }
      if (mock.auto === "failed")
        return json(route, { location, data: { status: "failed", message: "Denied by user", time } })
      return json(route, { location, data: { status: mock.auto === "complete" ? "complete" : "pending", time } })
    }
    if (path.endsWith("/complete")) return route.fulfill({ status: 204 })
    if (path.startsWith("/api/credential/")) return route.fulfill({ status: 204 })
    if (path === "/api/model")
      return json(route, { location, data: [v2Model("opencode", "big-pickle"), v2Model("openai#work", "gpt")] })
    if (path === "/api/model/default") return json(route, { location, data: v2Model("opencode", "big-pickle") })
    if (path === "/project" || path === "/api/project") return json(route, [project])
    if (path === "/project/current") return json(route, project)
    if (path === "/api/location") return json(route, { directory, project: { id: project.id, directory } })
    if (path === "/path" || path === "/api/path")
      return json(route, { state: directory, config: directory, worktree: directory, directory, home: "/home/user" })
    if (path === "/api/session") return json(route, { data: [], cursor: {} })
    if (path === "/api/session/active") return json(route, { data: {} })
    if (path === "/api/vcs") return json(route, { location, data: { branch: "dev" } })
    if (path === "/api/mcp/resource") return json(route, { location, data: { resources: [], templates: [] } })
    if (["/session", "/agent", "/command", "/lsp", "/formatter", "/permission", "/question"].includes(path))
      return json(route, [])
    if (path.startsWith("/api/")) return json(route, { location, data: [] })
    return json(route, {})
  })
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify(body),
  })
}
