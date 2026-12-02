import { expect, type Page, type Request } from "@playwright/test"
import type { ProviderListResponse } from "@/v2-wire"

import { mockOrchestraServer } from "../utils/mock-server"
import { agentProvider } from "./chapter-agents.models"

export const serverA = "http://127.0.0.1:4096"
export const serverB = "http://127.0.0.1:4097"
export const directory = "/repo/shared"
export const otherDirectory = "/repo/other"
type MockAgent = {
  name: string
  description?: string
  mode: string
  native?: boolean
  hidden?: boolean
  model?: { providerID: string; modelID: string }
  steps?: number
  prompt?: string
  permission: { permission: string; pattern: string; action: string }[]
  options: Record<string, unknown>
  skills?: { name: string; description?: string; when?: string; parent?: string }[]
}
// The server lists its default agent, maestro, first. The other names stand for any agent a profile defines.
const agents: MockAgent[] = [
  {
    name: "maestro",
    description: "Orchestrates repository work",
    mode: "primary",
    native: true,
    model: { providerID: "example", modelID: "reasoner" },
    permission: [{ permission: "*", pattern: "*", action: "allow" }],
    options: {},
  },
  {
    name: "build",
    description: "Implements repository changes",
    mode: "primary",
    native: true,
    permission: [{ permission: "*", pattern: "*", action: "allow" }],
    options: {},
  },
  {
    name: "plan",
    description: "Plans repository work",
    mode: "primary",
    native: true,
    model: { providerID: "example", modelID: "reasoner" },
    steps: 7,
    prompt: "Plan before acting.",
    permission: [
      { permission: "*", pattern: "*", action: "allow" },
      { permission: "bash", pattern: "git *", action: "ask" },
      { permission: "edit", pattern: "*", action: "deny" },
    ],
    options: {},
  },
  {
    name: "research",
    description: "Investigates dependencies",
    mode: "subagent",
    native: true,
    permission: [],
    options: {},
    // A seat's skill tree as the server sends it: depth first, each child naming its parent.
    skills: [
      { name: "research-survey", description: "Survey a dependency" },
      {
        name: "research-survey-licenses",
        description: "Check license terms",
        when: "the dependency ships under a license",
        parent: "research-survey",
      },
    ],
  },
  {
    name: "review",
    description: "Reviews repository changes",
    mode: "all",
    native: true,
    model: { providerID: "offline", modelID: "solo" },
    permission: [],
    options: {},
  },
  { name: "secret", mode: "primary", hidden: true, permission: [], options: {} },
]
export type AgentFile = { path: string; exists: boolean; revision: string } & Record<string, unknown>
type Write = { url: string; directory: string | null; body: Record<string, unknown> }

export function card(page: Page, name: string) {
  return page.getByRole("list", { name: "Configured agents" }).getByRole("listitem", { name, exact: true })
}

export function dialog(page: Page) {
  return page.locator("dialog.agents-dialog")
}

/** The agent page (`/orchestra/agents/<id>`) that a roster card opens. */
export function screen(page: Page) {
  return page.locator(".agent-screen")
}

export function saveBar(page: Page) {
  return page.getByRole("region", { name: "Unsaved changes", exact: true })
}

export function tab(page: Page, name: string) {
  return page.getByRole("tab", { name: new RegExp(`^${name}`) })
}

/** Opens an agent's page from its roster card; `loaded: false` returns without waiting for the agent file. */
export async function openAgent(page: Page, name: string, loaded = true) {
  await card(page, name).getByRole("button", { name, exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/orchestra/agents/${name}$`))
  await expect(screen(page).getByRole("heading", { level: 1, name, exact: true })).toBeVisible()
  if (loaded) await expect(page.getByText("Loading configuration…", { exact: true })).toHaveCount(0)
}

/** Saves through the save bar, which only shows while the draft differs from the loaded file. */
export async function saveChanges(page: Page) {
  await saveBar(page).getByRole("button", { name: "Save", exact: true }).click()
}

export async function openAgents(page: Page, ready = true) {
  await page.goto("/", { waitUntil: "domcontentloaded" })
  await page
    .locator('[data-component="orchestra-sidebar"]')
    .getByRole("button", { name: "Agents", exact: true })
    .click()
  await expect(page).toHaveURL(/\/orchestra\/agents$/)
  const debug = page.getByRole("button", { name: "Toggle debug tools", exact: true })
  if ((await debug.isVisible()) && (await debug.getAttribute("aria-pressed")) === "true") await debug.click()
  const notice = page.getByRole("button", { name: "Dismiss Tabs information", exact: true })
  if (await notice.isVisible()) await notice.click()
  if (ready) await expect(page.getByRole("list", { name: "Configured agents" })).toBeVisible()
}

function requestDirectory(request: Request) {
  const url = new URL(request.url())
  // `directory` is the Session list filter, not a Location.
  return url.searchParams.get("location[directory]") ?? url.searchParams.get("directory")
}

// The V2 catalog: connected providers list their models through `/api/model`.
const catalogModels = Object.values(agentProvider.models).map((model) => ({
  id: model.id,
  modelID: model.id,
  providerID: "example",
  name: model.name,
  capabilities: { input: ["text"], output: ["text"], tools: true },
  variants: [],
  time: { released: 1 },
  cost: [],
  status: "active",
  enabled: true,
  limit: { context: 200_000, output: 16_000 },
}))

export async function setup(
  page: Page,
  input: {
    scheme?: "dark" | "light"
    wait?: Promise<void>
    waitOther?: Promise<void>
    response?: { state: string }
    models?: boolean
    files?: Record<string, AgentFile>
    // `html`: an older server answers unknown routes with its web app and status 200.
    fileApi?: false | "html"
    fileGate?: Promise<void>
    fileFailures?: number
    writeStatus?: number
    sessionStatus?: Record<string, unknown>
    sessions?: ({ id: string } & Record<string, unknown>)[]
  } = {},
) {
  const requests: Array<{ url: string; method: string; directory: string | null }> = []
  const writes: Write[] = []
  const disposed: (string | null)[] = []
  const answered: string[] = []
  const failures = { left: input.fileFailures ?? 0 }
  const roster = agents.map((agent) => ({ ...agent }))
  const files = { ...input.files }
  const project = (name: string, worktree = directory) => ({
    id: name,
    name,
    worktree,
    // A project without an avatar color makes the layout PATCH one in the background; already colored
    // projects keep the specs' "sends nothing" oracles about the agent flows themselves.
    icon: { color: "mint" },
    vcs: "git",
    sandboxes: [],
    time: { created: 1, updated: 1 },
  })
  await page.addInitScript(
    ({ serverA, serverB, directory, otherDirectory, scheme }) => {
      localStorage.setItem("orchestra.settings.dat:defaultServerUrl", serverA)
      localStorage.setItem(
        "settings.v3",
        JSON.stringify({
          general: { shouldDisplayTabsToast: false },
        }),
      )
      localStorage.setItem("orchestra-theme-id", "oc-2")
      localStorage.setItem("orchestra-color-scheme", scheme)
      localStorage.setItem(
        "orchestra.global.dat:server",
        JSON.stringify({
          list: [serverA, serverB],
          projects: {
            local: [
              { worktree: directory, expanded: true },
              { worktree: otherDirectory, expanded: true },
            ],
            [serverA]: [
              { worktree: directory, expanded: true },
              { worktree: otherDirectory, expanded: true },
            ],
            [serverB]: [{ worktree: directory, expanded: true }],
          },
        }),
      )
      localStorage.setItem(
        "orchestra.global.dat:layout",
        JSON.stringify({ home: { selection: { server: serverA, directory } } }),
      )
      localStorage.setItem(
        `orchestra.global.dat:${serverA}\0layout`,
        JSON.stringify({ home: { selection: { server: serverA, directory } } }),
      )
    },
    { serverA, serverB, directory, otherDirectory, scheme: input.scheme ?? "dark" },
  )
  await mockOrchestraServer(page, {
    eventRetry: 60_000,
    provider: input.models
      ? ({
          all: [agentProvider],
          connected: ["example"],
          default: { example: "builder" },
        } satisfies ProviderListResponse)
      : { all: [], connected: [], default: {} },
    directory,
    project: project("Atlas"),
    sessions: input.sessions ?? [],
    sessionStatus: input.sessionStatus,
    pageMessages: () => ({ items: [] }),
  })
  await page.route("**/*", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== serverA && url.origin !== serverB) return route.fallback()
    requests.push({ url: url.toString(), method: request.method(), directory: requestDirectory(request) })
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify(body),
      })
    const selectedDirectory = requestDirectory(request) ?? directory
    if (url.pathname === "/api/project")
      return json(
        url.origin === serverB ? [project("Boreal")] : [project("Atlas"), project("Other worktree", otherDirectory)],
      )
    if (url.pathname === "/api/location")
      return json({
        directory: selectedDirectory,
        project: {
          id: url.origin === serverB ? "Boreal" : selectedDirectory === otherDirectory ? "Other worktree" : "Atlas",
          directory: selectedDirectory,
        },
      })
    const catalog = { location: { directory: selectedDirectory } }
    if (url.pathname === "/api/provider")
      return json({ ...catalog, data: input.models ? [{ id: "example", name: "Example", settings: {} }] : [] })
    if (url.pathname === "/api/model") return json({ ...catalog, data: input.models ? catalogModels : [] })
    if (url.pathname === "/api/model/default") return json({ ...catalog, data: input.models ? catalogModels[0] : null })
    const file = /^\/api\/agent\/([^/]+)\/file$/.exec(url.pathname)
    if (file) {
      if (input.fileApi === false) return json({ message: "Not found" }, 404)
      if (input.fileApi === "html")
        return route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>app</title>" })
      const name = decodeURIComponent(file[1])
      const location = { directory, project: { id: "Atlas", directory } }
      const fallback = { path: `${directory}/.orchestra/agent/${name}.md`, exists: false, revision: "" }
      if (request.method() === "GET") {
        await input.fileGate
        answered.push(name)
        if (failures.left > 0) {
          failures.left -= 1
          return json({ _tag: "UnknownError", message: "boom" }, 500)
        }
        return json({ location, data: files[name] ?? fallback })
      }
      const body = request.postDataJSON() as Record<string, unknown>
      writes.push({ url: url.toString(), directory: requestDirectory(request), body })
      if (input.writeStatus) return json({ _tag: "ConflictError", message: "changed" }, input.writeStatus)
      // Mirror the server: the next roster read reflects the written definition.
      const index = roster.findIndex((agent) => agent.name === name)
      if (body.disable === true && index !== -1) roster.splice(index, 1)
      if (body.disable !== true && index === -1)
        roster.push({
          name,
          description: String(body.description),
          mode: String(body.mode),
          permission: [],
          options: {},
        })
      files[name] = { ...fallback, ...body, exists: true, revision: `${name}-${writes.length}` }
      return json({ location, data: files[name] })
    }
    if (url.pathname === "/instance/dispose" && request.method() === "POST") {
      disposed.push(requestDirectory(request))
      return json(true)
    }
    if (url.pathname === "/agent" || url.pathname === "/api/agent") {
      const state = input.response?.state
      if (url.origin === serverA && selectedDirectory === directory) await input.wait
      if (url.origin === serverA && selectedDirectory === otherDirectory) await input.waitOther
      if (state === "error" || state === "unavailable")
        return json({ message: "Agent endpoint failed" }, state === "error" ? 500 : 404)
      const data =
        state === "empty"
          ? []
          : url.origin === serverB
            ? [{ ...agents[0], name: "boreal-agent" }]
            : selectedDirectory === otherDirectory
              ? [{ ...agents[0], name: "other-agent" }]
              : roster
      return json({
        location: { directory: selectedDirectory },
        data: data.map((agent) => ({
          id: agent.name,
          name: agent.name,
          description: agent.description,
          mode: agent.mode,
          hidden: agent.hidden ?? false,
          // The shape this fork's server sends: no `settings`.
          request: { headers: {}, body: {} },
          steps: agent.steps,
          system: agent.prompt,
          model: agent.model ? { providerID: agent.model.providerID, id: agent.model.modelID } : undefined,
          skills: agent.skills,
          permissions: agent.permission.map((rule) => ({
            action: rule.permission,
            resource: rule.pattern,
            effect: rule.action,
          })),
        })),
      })
    }
    if (url.pathname === "/path" || url.pathname === "/api/path")
      return json({
        state: selectedDirectory,
        config: selectedDirectory,
        worktree: selectedDirectory,
        directory: selectedDirectory,
        home: "/repo",
      })
    if (url.origin === serverA) return route.fallback()
    if (["/global/event", "/event", "/api/event"].includes(url.pathname))
      return route.fulfill({ contentType: "text/event-stream", body: "retry: 60000\n\n: ok\n\n" })
    if (url.pathname === "/api/health") return json({ healthy: true, version: "2", pid: 1 })
    if (["/skill", "/command", "/lsp", "/formatter", "/permission", "/question", "/vcs/diff"].includes(url.pathname))
      return json([])
    if (url.pathname === "/api/session") return json({ data: [], cursor: {} })
    if (url.pathname === "/api/session/active") return json({ data: {} })
    if (url.pathname === "/provider") return json({ all: [], connected: [], default: {} })
    return json({})
  })
  return { requests, writes, disposed, answered }
}
