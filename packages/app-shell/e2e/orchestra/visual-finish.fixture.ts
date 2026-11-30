import type { Page, Route } from "@playwright/test"
import { atlasFixture } from "../../src/orchestra/chapters/atlas/atlas-model.fixture"
import { mockOrchestraServer } from "../utils/mock-server"

// Normal server DTOs used by the production visual regressions.
export const server = `http://${process.env.PLAYWRIGHT_SERVER_HOST ?? "127.0.0.1"}:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`
const directory = "/repo/atlas"
const project = {
  id: "project-a",
  name: "Atlas project",
  worktree: directory,
  vcs: "git",
  time: { created: 1, updated: 1 },
  sandboxes: [],
}
const location = { directory, project: { id: project.id, directory } }

export function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify(body),
  })
}

export async function setupApp(page: Page, scheme: "dark" | "light", palette = scheme as string, locale = "en") {
  await page.addInitScript(
    ({ server, directory, scheme, palette, locale }) => {
      localStorage.setItem(
        "settings.v3",
        JSON.stringify({ general: { newLayoutDesigns: true, shouldDisplayTabsToast: false } }),
      )
      localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale }))
      localStorage.setItem("orchestra-theme-id", "oc-2")
      localStorage.setItem("orchestra-color-scheme", scheme)
      localStorage.setItem("orchestra-palette", palette)
      localStorage.setItem("app-version.v1", JSON.stringify({ version: "1.18.27" }))
      localStorage.setItem(
        "orchestra.global.dat:server",
        JSON.stringify({ list: [], projects: { local: [{ worktree: directory, expanded: true }] } }),
      )
      localStorage.setItem(
        "orchestra.global.dat:layout",
        JSON.stringify({ home: { selection: { server, directory } } }),
      )
    },
    { server, directory, scheme, palette, locale },
  )
  await mockOrchestraServer(page, {
    directory,
    project,
    provider: { all: [], connected: [], default: {} },
    sessions: [],
    pageMessages: () => ({ items: [] }),
  })
}

export async function setupAtlas(page: Page, scheme: "dark" | "light", palette = scheme as string, locale = "en") {
  await setupApp(page, scheme, palette, locale)
  const snapshot = atlasFixture()
  await page.route(
    (url) => url.origin === server && url.pathname.startsWith("/api/atlas/"),
    (route) => {
      const parts = new URL(route.request().url()).pathname.split("/")
      const call = parts[3]
      if (call === "snapshot") return json(route, { location, data: snapshot })
      if (call === "review")
        return json(route, {
          location,
          data: {
            state: "ok",
            unreadable: false,
            held: [],
            proposals: [],
            memoryProposals: [],
            interview: { batch: [], deferred: 0 },
          },
        })
      if (call === "reasoning") return json(route, { location, data: { state: "missing", id: parts[4] ?? "" } })
      if (call === "health")
        return json(route, {
          location,
          data: {
            state: "ok",
            actor: "you@example.com",
            provenance: "trusted",
            readRefusal: null,
            readAdvisory: null,
            cas: { objects: 5, corrupt: [], unreadable: [], missing: [], orphan: 1, referenced: 4, sound: true },
            proofs: { sealedProven: 0, reProven: 0, broken: 0, unverifiable: 0, dangling: 0 },
            index: { scipRel: ".atlas/index.scip", scip: { kind: "present", documents: 6 }, configured: [], holes: [] },
            hotSet: 4,
          },
        })
      return json(route, { location, data: { state: "empty" } })
    },
  )
}

export function boardFixture() {
  const day = 86_400_000
  const now = Date.now()
  const midnight = Math.floor(now / day) * day
  const target = midnight + 12 * day
  const dates = { p50: midnight + 3 * day, p85: midnight + 5 * day }
  const project = {
    id: "prj_LCH",
    key: "LCH",
    name: "Launch",
    goal: "Launch goal",
    targetDate: target,
    budgetUsd: null,
    repoProjectID: null,
    githubRepo: null,
    status: "active",
    pausedReason: null,
    autoAcceptIntake: false,
    githubState: "off",
    githubError: null,
    githubSyncedAt: null,
  }
  const issue = (number: number, stage: string, extra: Record<string, unknown> = {}) => ({
    id: `iss_${number}`,
    number,
    ref: `LCH-${number}`,
    epic: null,
    title: `Issue ${number}`,
    body: "",
    type: "feature",
    stage,
    position: number,
    estimate: null,
    seat: null,
    sessionID: null,
    branch: null,
    prNumber: null,
    holdBeforeMerge: false,
    paused: false,
    stageEnteredAt: now,
    githubNumber: null,
    steps: [],
    dependsOn: [],
    ...extra,
  })
  const epic = (number: number, title: string, status = "open") => ({
    id: `epc_${number}`,
    number,
    ref: `LCH-E${number}`,
    title,
    goal: `${title} goal`,
    position: number,
    status,
    githubMilestone: null,
  })
  const issues = [
    issue(1, "shipped", { epic: 1, stageEnteredAt: now - 9 * day }),
    issue(2, "shipped", { epic: 1, stageEnteredAt: now - 7 * day }),
    issue(3, "shipped", { epic: 1, stageEnteredAt: now - 5 * day }),
    issue(4, "shipped", { epic: 1, stageEnteredAt: now - 3 * day }),
    issue(5, "ready", { epic: 1 }),
    issue(10, "shipped", { epic: 3, stageEnteredAt: now - day }),
  ]
  const forecast = {
    shipped: 5,
    remaining: 1,
    targetDate: target,
    forecast: { kind: "dates", ...dates, vsTarget: { p50: -9, p85: -7 } },
  }
  const snapshot = {
    project,
    epics: [epic(1, "Accounts"), epic(3, "Docs", "shipped")],
    issues,
    questions: [],
    cursor: null,
    forecast,
    epicForecasts: [
      {
        epic: 1,
        ref: "LCH-E1",
        shipped: 4,
        remaining: 1,
        forecast: { kind: "dates", ...dates, vsTarget: null },
        setsDate: true,
      },
      { epic: 3, ref: "LCH-E3", shipped: 1, remaining: 0, forecast: { kind: "done" }, setsDate: false },
    ],
    scope: [
      { at: now - 10 * day, scope: 6, shipped: 0, reason: null },
      { at: now, scope: 6, shipped: 5, reason: null },
    ],
  }
  const listed = [{ project, stages: { ready: 1, shipped: 5 }, openQuestions: 0, health: "on_track", forecast }]
  const spend = {
    models: { kind: "usd", usd: 15 },
    infra: { kind: "usd", usd: 3 },
    byModel: [{ model: "test-model", usd: 15 }],
    usd: 18,
    partial: false,
  }
  const report = {
    project: spend,
    budget: { budgetUsd: null, spentUsd: 18, percent: null, state: "none", forecastUsd: null, forecastPercent: null },
    cards: [],
    epics: [],
    seats: [],
    infraSyncedAt: now,
  }
  return { snapshot, listed, report }
}
