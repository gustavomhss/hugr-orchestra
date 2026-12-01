import type { Page, Route } from "@playwright/test"
import { currentSession, mockOrchestraServer } from "../utils/mock-server"

export const serverA = "http://127.0.0.1:4096"
export const serverB = "http://127.0.0.1:4097"
export const directory = "/recorded-repo"
const project = {
  id: "project-recorded",
  name: "Recorded repo A",
  worktree: directory,
  vcs: "git",
  sandboxes: [],
  time: { created: 1, updated: 1 },
}
export const DAY = 86_400_000
// Fixed clock: 2026-10-04 15:00 UTC with the browser in UTC, the same calendar the mocked server reports.
export const now = Date.UTC(2026, 9, 4, 15)
// Server-local days of each bucket edge, as session.activity reports them.
const days30 = [
  "2026-08-06",
  "2026-09-05",
  "2026-09-08",
  "2026-09-12",
  "2026-09-16",
  "2026-09-20",
  "2026-09-23",
  "2026-09-27",
  "2026-10-01",
  "2026-10-05",
]
const days7 = [
  "2026-09-21",
  "2026-09-28",
  "2026-09-29",
  "2026-09-30",
  "2026-10-01",
  "2026-10-02",
  "2026-10-03",
  "2026-10-04",
  "2026-10-05",
]
const daysAll = [
  "2026-09-01",
  "2026-09-05",
  "2026-09-09",
  "2026-09-13",
  "2026-09-18",
  "2026-09-22",
  "2026-09-26",
  "2026-09-30",
  "2026-10-05",
]
const records = Array.from({ length: 7 }, (_, index) => session(index + 1))

function session(value: number) {
  return {
    id: `ses_recorded_${String(value).padStart(3, "0")}`,
    directory,
    projectID: project.id,
    title: `Recorded session ${value}`,
    cost: 0,
    tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
    time: { created: Date.UTC(2026, 8, value), updated: Date.UTC(2026, 9, 4) },
  }
}

const fact = (bucket: number, value: number, input: Record<string, unknown>) => ({
  bucket,
  sessionID: session(value).id,
  providerID: null,
  modelID: null,
  user: 0,
  assistant: 0,
  failed: 0,
  tokens: 0,
  ...input,
})
const gpt = { providerID: "openai", modelID: "gpt" }

function response(period: string, days: string[], previous: boolean, facts: unknown[], activeMs?: number[]) {
  return {
    period,
    edges: days.map((day) => Date.parse(`${day}T00:00:00Z`)),
    days,
    previous,
    activeMs: activeMs ?? days.slice(1).map(() => 0),
    truncated: false,
    sessions: records.map((item) => ({
      id: item.id,
      title: item.title,
      parentID: null,
      created: item.time.created,
      updated: item.time.updated,
      additions: item.id === "ses_recorded_001" ? 230 : null,
      deletions: item.id === "ses_recorded_001" ? 88 : null,
      files: item.id === "ses_recorded_001" ? 6 : null,
    })),
    facts,
  }
}

// The 30d period: bucket 0 is the previous window, buckets 1..8 the bars.
const facts30 = [
  fact(0, 1, { ...gpt, user: 1, assistant: 2, tokens: 1_500_000 }),
  fact(1, 1, { user: 2 }),
  fact(1, 1, { ...gpt, assistant: 5, failed: 1, tokens: 1_200_000 }),
  ...[4, 5, 6, 7].map((value) => fact(4, value, { ...gpt, user: 1, assistant: 1, tokens: (value - 3) * 1000 })),
  fact(8, 2, { user: 1 }),
  fact(8, 2, { providerID: "anthropic", modelID: "sonnet", assistant: 3, tokens: 600_000 }),
  fact(8, 3, { ...gpt, assistant: 1, tokens: 30_000 }),
]

function activityFor(period: string) {
  if (period === "7d") return response("7d", days7, true, [fact(7, 2, { ...gpt, assistant: 1, tokens: 50_000 })])
  if (period === "all")
    return response(
      "all",
      daysAll,
      false,
      facts30.filter((item) => item.bucket > 0).map((item) => ({ ...item, bucket: 7 })),
    )
  return response("30d", days30, true, facts30, [9_000_000, 5_400_000, 0, 0, 0, 0, 0, 0, 1_800_000])
}

function gitFor(since: number, mode: string) {
  return {
    repository: mode !== "none",
    since,
    until: now,
    totals: { commits: 0, merges: 0, authors: 0, additions: 0, deletions: 0, filesChanged: 0 },
    days:
      since === now - 16 * DAY
        ? [
            { day: "2026-09-25", commits: 2, merges: 0, additions: 1, deletions: 1 },
            { day: "2026-10-04", commits: 8, merges: 2, additions: 1, deletions: 1 },
          ]
        : [
            { day: "2026-08-20", commits: 10, merges: 1, additions: 1, deletions: 1 },
            { day: "2026-09-06", commits: 4, merges: 1, additions: 1, deletions: 1 },
            { day: "2026-10-04", commits: 8, merges: 2, additions: 1, deletions: 1 },
          ],
    topPaths: [],
    recent: [],
    ahead: null,
    behind: null,
    truncated: mode === "truncated" || mode === "lines",
    partial: { commits: mode === "truncated", lines: mode === "lines" },
  }
}

export async function setup(
  page: Page,
  input: {
    scheme?: "dark" | "light"
    palette?: string
    locale?: "en" | "de" | "br" | "ar"
    gate?: Promise<void>
    finished?: () => void
    requests?: URL[]
    gitRequests?: URL[]
    secondServer?: boolean
    secondDirectory?: boolean
    failure?: { enabled: boolean }
    git?: { mode: "ok" | "missing" | "none" | "truncated" | "lines" }
    activity?: { mode: "empty" | "missing" | "truncated" }
    pullRequests?: { mode: PullRequestMode; requests?: URL[] }
    noSelection?: boolean
  } = {},
) {
  await page.clock.setFixedTime(now)
  await mockOrchestraServer(page, {
    directory,
    project,
    // Home shows the KPIs only for a project that has sessions, so the second worktree has one too.
    sessions: input.secondDirectory ? [...records, { ...session(8), directory: `${directory}-other` }] : records,
    provider: { all: [], connected: [], default: {} },
    findFiles: () => [],
    fileList: () => [],
    pageMessages: () => ({ items: [] }),
    sessionStatus: { ses_recorded_001: { type: "busy" } },
  })
  await page.addInitScript(
    ({ directory, serverA, serverB, secondServer, secondDirectory, noSelection, scheme, palette, locale }) => {
      localStorage.setItem("settings.v3", JSON.stringify({ general: { shouldDisplayTabsToast: false } }))
      localStorage.setItem("orchestra-theme-id", "oc-2")
      localStorage.setItem("orchestra-color-scheme", scheme)
      localStorage.setItem("orchestra-palette", palette)
      localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale }))
      localStorage.setItem(
        "orchestra.global.dat:server",
        JSON.stringify({
          list: secondServer ? [serverB] : [],
          projects: {
            local: [{ worktree: directory }, ...(secondDirectory ? [{ worktree: `${directory}-other` }] : [])],
            ...(secondServer ? { [serverB]: [{ worktree: directory }] } : {}),
          },
          lastProject: { local: directory },
        }),
      )
      if (sessionStorage.getItem("kpis-seeded")) return
      sessionStorage.setItem("kpis-seeded", "1")
      localStorage.setItem(
        "orchestra.global.dat:layout",
        JSON.stringify({ home: { selection: { server: serverA, ...(noSelection ? {} : { directory }) } } }),
      )
    },
    {
      directory,
      serverA,
      serverB,
      secondServer: input.secondServer,
      secondDirectory: input.secondDirectory,
      noSelection: input.noSelection,
      scheme: input.scheme ?? "dark",
      palette: input.palette ?? input.scheme ?? "dark",
      locale: input.locale ?? "en",
    },
  )
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== serverA && url.origin !== serverB) return route.fallback()
    if (input.secondDirectory && url.origin === serverA && ["/project", "/api/project"].includes(url.pathname))
      return json(route, [
        project,
        { ...project, id: "project-other", name: "Recorded repo B", worktree: `${directory}-other` },
      ])
    // The V2 server's location answers: the data wrapped with the location it was read in.
    const located = (data: unknown) => ({ location: { directory, project: { id: project.id, directory } }, data })
    if (url.pathname === "/api/activity/session") {
      input.requests?.push(url)
      const period = url.searchParams.get("period")!
      if (url.origin === serverB || url.searchParams.get("location[directory]") === `${directory}-other`)
        return json(route, located(response(period, days30, true, [fact(8, 7, { ...gpt, assistant: 1, tokens: 777 })])))
      if (input.activity?.mode === "missing") return json(route, {}, 404)
      if (input.activity?.mode === "empty") return json(route, located(response(period, days30, true, [])))
      if (input.activity?.mode === "truncated")
        return json(route, located({ ...response(period, days30, true, facts30), truncated: true }))
      await input.gate
      if (input.failure?.enabled) return json(route, {}, 500)
      await json(route, located(activityFor(period)))
      input.finished?.()
      return
    }
    if (url.pathname === "/api/pull-request") {
      input.pullRequests?.requests?.push(url)
      const reply = pullRequestReply(input.pullRequests?.mode ?? "github")
      return json(route, reply.body, reply.status)
    }
    if (url.pathname === "/api/vcs/activity") {
      input.gitRequests?.push(url)
      const mode = input.git?.mode ?? "ok"
      if (mode === "missing") return json(route, {}, 404)
      return json(route, located(gitFor(Number(url.searchParams.get("since")), mode)))
    }
    if (url.origin !== serverB) return route.fallback()
    if (url.pathname === "/api/health") return json(route, { healthy: true, pid: 2 })
    if (["/api/event", "/event", "/global/event"].includes(url.pathname))
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: ": ok\n\n" })
    if (["/project", "/api/project"].includes(url.pathname))
      return json(route, [{ ...project, name: "Recorded repo B" }])
    if (url.pathname === "/api/session")
      return json(route, { data: [currentSession(session(8), directory)], cursor: {} })
    if (url.pathname === "/api/session/active") return json(route, { data: {} })
    if (["/path", "/api/path"].includes(url.pathname))
      return json(route, { directory, worktree: directory, home: "/", config: directory, state: directory })
    if (url.pathname === "/api/location") return json(route, { directory, project: { id: project.id, directory } })
    if (url.pathname === "/project/current") return json(route, { ...project, name: "Recorded repo B" })
    if (
      [
        "/api/agent",
        "/api/command",
        "/api/reference",
        "/api/skill",
        "/api/permission/request",
        "/api/question/request",
        "/api/vcs/status",
        "/api/vcs/diff",
      ].includes(url.pathname)
    )
      return json(route, { location: { directory }, data: [] })
    if (url.pathname === "/api/vcs") return json(route, { location: { directory }, data: { branch: "dev" } })
    if (url.pathname === "/vcs") return json(route, { branch: "dev" })
    if (
      ["/skill", "/command", "/agent", "/lsp", "/formatter", "/permission", "/question", "/vcs/diff"].includes(
        url.pathname,
      )
    )
      return json(route, [])
    if (url.pathname === "/provider") return json(route, { all: [], connected: [], default: {} })
    return json(route, {})
  })
}

export type PullRequestMode =
  | "github"
  | "gitlab"
  | "truncated"
  | "not_installed"
  | "not_authenticated"
  | "no_remote"
  | "cli_failed"
  | "missing"
  | "malformed"

// What the server's /api/pull-request answers in each mode: open pull requests from the host CLI, or its reason.
function pullRequestReply(mode: PullRequestMode) {
  const location = { directory, project: { id: project.id, directory } }
  const list = (host: string, count: number, shown = count) => ({
    status: 200,
    body: {
      location,
      data: {
        host,
        repository: "acme/widgets",
        count,
        truncated: shown < count,
        items: Array.from({ length: shown }, (_, index) => ({
          number: index + 1,
          title: `Change ${index + 1}`,
          url: `https://example.test/${index + 1}`,
          state: host === "gitlab" ? "opened" : "open",
          author: "ada",
        })),
      },
    },
  })
  const failure = (kind: string, host?: string) => ({
    status: 400,
    body: { name: "PullRequestError", data: { kind, message: `${kind} on the server`, host } },
  })
  if (mode === "github") return list("github", 6)
  if (mode === "gitlab") return list("gitlab", 3)
  if (mode === "truncated") return list("github", 240, 100)
  if (mode === "missing") return { status: 404, body: {} }
  if (mode === "malformed") return { status: 200, body: { location, data: { host: "github", count: "six" } } }
  return failure(mode, mode === "not_authenticated" ? "gitlab" : "github")
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify(body),
  })
}
