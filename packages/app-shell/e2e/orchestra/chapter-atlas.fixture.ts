import { createHash } from "node:crypto"
import base, { expect, type Page, type Request, type Route } from "@playwright/test"
import { Schema } from "effect"
import { AtlasReview, AtlasTerritoryInput } from "@orchestra/schema/atlas-review"
import {
  AtlasGenesisKnowledgeResult,
  AtlasReasoningResult,
  AtlasReviewWriteResult,
} from "@orchestra/schema/atlas-screen"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { SYNTHETIC, syntheticReview, syntheticSnapshot } from "./atlas-v2-synthetic.data"

// Private synthetic UI scenarios. No native indexing, store write or model execution is represented here.
export { expect, SYNTHETIC, syntheticSnapshot }
export const QUESTION = "Who owns the Atlas navigation contract?"
export const PROPOSED_RULE = "Always run the guard before a merge."
export const REASONING_ID = "chapter-atlas-recorded-reasoning"
export const REASONING_TEXT = "The retained derivation belongs to this exact fact."
const origin = `http://127.0.0.1:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`
const location = { directory: SYNTHETIC.directory, project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } }
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex")
const review = Schema.decodeUnknownSync(AtlasReview)({
  ...syntheticReview,
  memoryProposals: [{
    id: "chapter-atlas-memory-proposal",
    member: "backend",
    rule: PROPOSED_RULE,
    scope: SYNTHETIC.scope,
    by: "backend",
    at: SYNTHETIC.now,
  }],
  interview: {
    batch: [{
      id: "chapter-atlas-owner-question",
      kind: "owner",
      subject: SYNTHETIC.scope,
      ask: QUESTION,
      rank: 1,
      site: SYNTHETIC.scope,
      options: ["atlas-ui-reviewer", "a person on the team", "nobody yet"],
      nodeKey: null,
      draft: null,
    }],
    deferred: 0,
  },
})
type GenesisFailure =
  | { status: 404; body: { error: string } }
  | { status: 503; body: { _tag: "ServiceUnavailableError"; message: string } }
type Genesis = typeof AtlasGenesisKnowledgeResult.Type | "unavailable" | GenesisFailure
type RequestRecord = { method: string; path: string; url: string; body: unknown; failure?: string }
type ResponseRecord = RequestRecord & { status: number; digest: string; disposition: string }
type Hold = {
  requested: ReturnType<typeof Promise.withResolvers<void>>
  settled: ReturnType<typeof Promise.withResolvers<void>>
  pending: ReturnType<typeof Promise.withResolvers<void>>
  started: boolean
  released: boolean
  superseded: boolean
}
export function genesisFixture(digit: string, title: string) {
  return Schema.decodeUnknownSync(AtlasGenesisKnowledgeResult)({
    kind: "knowledge",
    generation: digit.repeat(64),
    documents: [{
      scope: "orchestra.s1",
      key: "fixture.entry",
      title,
      layer: 1,
      manifest: digit.repeat(64),
      artifact: digit.repeat(64),
      result: digit.repeat(64),
      body: digit.repeat(64),
      authority: "Approved fixture",
      receipt: digit.repeat(64),
      reviews: [{ hash: digit.repeat(64), reviewer: "Fixture reviewer", provenance: "Original fixture approval" }],
      inputs: [{ key: "file:src/example.ts", version: digit.repeat(64) }],
      evidence: [],
      gaps: [],
      text: "The recorded body contains the search phrase.",
    }],
  })
}

async function setupChapter(page: Page) {
  await page.setViewportSize({ width: 1440, height: 960 })
  const shared = await setupSyntheticAtlas(page, "light", { locale: "en" })
  const requests: RequestRecord[] = []
  const responses: ResponseRecord[] = []
  const raceEvents: string[] = []
  const errors: string[] = []
  const records = new Map<Request, RequestRecord>()
  const holds: Hold[] = []
  let waiting: Hold | undefined
  let genesis: Genesis = { kind: "not-configured" }
  let unsupported = false
  let reasoningFails = true
  let snapshot = syntheticSnapshot
  const observe = (request: Request) => {
    const url = new URL(request.url())
    if (url.origin !== origin || !url.pathname.startsWith("/api/atlas/")) return
    const record = {
      method: request.method(),
      path: url.pathname,
      url: request.url(),
      body: request.postData() ? request.postDataJSON() : null,
    }
    records.set(request, record)
    requests.push(record)
  }
  const failed = (request: Request) => {
    const record = records.get(request)
    if (record) record.failure = request.failure()?.errorText
  }
  const pageError = (error: Error) => errors.push(error.message)
  page.on("request", observe)
  page.on("requestfailed", failed)
  page.on("pageerror", pageError)
  async function reply(route: Route, data: unknown, status = 200, rawBody = false) {
    const body = rawBody ? data : status === 200 ? { location, data } : { error: data }
    await route.fulfill({
      status,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(body),
    })
  }
  // Preserve the original no-connected-model prerequisite without changing the shared catalog fixture.
  await page.route((url) => url.origin === origin && ["/api/provider", "/api/model", "/api/model/default"].includes(url.pathname),
    (route) => route.request().method() === "GET"
      ? reply(route, new URL(route.request().url()).pathname === "/api/model/default" ? null : [])
      : route.fallback(),
  )
  await page.route(`${origin}/api/atlas/**`, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    const path = url.pathname
    if (method === "OPTIONS") return route.fallback()
    let data: unknown
    let status = 200
    let rawBody = false
    let held: Hold | undefined
    if (method === "GET" && ["/api/atlas/snapshot", "/api/atlas/review"].includes(path)) {
      status = unsupported ? 404 : 200
      data = unsupported ? "Unsupported project Atlas route" : path.endsWith("/snapshot") ? snapshot : review
    } else if (method === "GET" && path === "/api/atlas/genesis/knowledge") {
      held = waiting
      waiting = undefined
      for (const hold of holds) if (hold.started && !hold.released) hold.superseded = true
      const ordinal = requests.filter((record) => record.path === path).length
      raceEvents.push(`requested:${ordinal}`)
      const failure = typeof genesis === "object" && "status" in genesis ? genesis : undefined
      data = failure ? failure.body : genesis === "unavailable" ? "Synthetic Genesis verification failed" : genesis
      status = failure ? failure.status : genesis === "unavailable" ? 503 : 200
      rawBody = failure !== undefined
      if (held) {
        held.started = true
        held.requested.resolve()
        raceEvents.push(`held:${ordinal}`)
        await held.pending.promise
      }
    } else if (method === "GET" && path === `/api/atlas/reasoning/${REASONING_ID}`) {
      status = reasoningFails ? 500 : 200
      data = reasoningFails ? "Synthetic derivation read failed"
        : Schema.decodeUnknownSync(AtlasReasoningResult)({ state: "ok", id: REASONING_ID, text: REASONING_TEXT })
    } else if (method === "POST" && path === "/api/atlas/territory") {
      Schema.decodeUnknownSync(AtlasTerritoryInput)(request.postDataJSON())
      data = Schema.decodeUnknownSync(AtlasReviewWriteResult)({
        state: "ok",
        ok: true,
        guidance: { next: "Read the declared synthetic territory", invariant: "Synthetic UI response only" },
      })
    } else return route.fallback()
    const response: ResponseRecord = {
      method, path, url: request.url(), body: request.postData() ? request.postDataJSON() : null,
      status, digest: digest(data), disposition: "responding",
    }
    responses.push(response)
    try {
      await reply(route, data, status, rawBody)
      response.disposition = "fulfilled"
    } catch (error) {
      if (!held?.superseded || request.failure()?.errorText !== "net::ERR_ABORTED") {
        errors.push(String(error))
        throw error
      }
      response.disposition = "superseded-request-aborted"
    } finally {
      if (held) {
        raceEvents.push("first-settled")
        held.settled.resolve()
      }
    }
  })
  return {
    requests, responses, raceEvents, errors, shared,
    get snapshot() { return snapshot },
    setUnsupported() { unsupported = true },
    setGenesis(value: Genesis) { genesis = value },
    failReasoning() {
      snapshot = { ...syntheticSnapshot, facts: syntheticSnapshot.facts.map((fact) =>
        fact.key === SYNTHETIC.fact ? { ...fact, why: REASONING_ID } : fact) }
    },
    recoverReasoning() { reasoningFails = false },
    holdNextGenesis() {
      if (waiting) throw new Error("Only one next Genesis response can be held")
      const hold: Hold = {
        requested: Promise.withResolvers<void>(),
        settled: Promise.withResolvers<void>(),
        pending: Promise.withResolvers<void>(),
        started: false, released: false, superseded: false,
      }
      holds.push(hold)
      waiting = hold
      return {
        requested: hold.requested.promise,
        settled: hold.settled.promise,
        get pending() { return hold.started && !hold.released },
        release() {
          if (!hold.released) raceEvents.push("release-first")
          hold.released = true
          hold.pending.resolve()
        },
      }
    },
    evidence() {
      return {
        provenance: { ...shared.provenance, snapshotDigest: digest(snapshot), reviewDigest: digest(review) },
        requests, responses, raceEvents, errors, unexpected: shared.unexpected,
        sharedRequests: shared.requests,
      }
    },
    async dispose() {
      for (const hold of holds) {
        hold.released = true
        hold.pending.resolve()
      }
      await page.close()
      await shared.dispose()
      await Promise.all(holds.filter((hold) => hold.started).map((hold) => hold.settled.promise))
      page.off("request", observe)
      page.off("requestfailed", failed)
      page.off("pageerror", pageError)
    },
  }
}
type ChapterAtlas = Awaited<ReturnType<typeof setupChapter>>
export const test = base.extend<{ atlas: ChapterAtlas }>({
  atlas: async ({ page }, use, testInfo) => {
    const atlas = await setupChapter(page)
    try {
      await use(atlas)
    } finally {
      await atlas.dispose()
      await testInfo.attach("chapter-atlas-synthetic-evidence.json", {
        body: Buffer.from(JSON.stringify({ test: testInfo.title, ...atlas.evidence() }, null, 2)),
        contentType: "application/json",
      })
      expect(atlas.shared.unexpected).toEqual([])
      expect(atlas.errors).toEqual([])
    }
  },
})

export async function openAtlas(page: Page, suffix = "") {
  await page.goto("/orchestra/atlas" + suffix, { waitUntil: "domcontentloaded" })
  await expect(page.locator('[data-component="orchestra-atlas"]')).toHaveAttribute("data-atlas-experience", "2")
  await expect(page.locator("html")).toHaveAttribute("lang", "en")
  if (!suffix) await expect(page).toHaveURL((url) => url.pathname === "/orchestra/atlas/explore"
    && url.searchParams.get("experience") === "2" && url.searchParams.get("surface") === "knowledge"
    && url.searchParams.get("corpus") === "genesis")
}
export async function navigate(page: Page, destination: string) {
  const nav = page.locator('[data-atlas-v2="navigation"]')
  const link = nav.locator(`[data-atlas-destination="${destination}"]`)
  const toggle = nav.locator("[data-atlas-nav-toggle]")
  if (await toggle.isVisible() && await toggle.getAttribute("aria-expanded") !== "true") await toggle.click()
  if (!await link.isVisible()) await nav.locator("summary").click()
  await link.click()
}
export async function openTerritory(page: Page) {
  const ownership = page.locator('[data-atlas-v2="ownership-document"]')
  const details = ownership.locator(".atv-ownership-scope-details")
  if (await details.getAttribute("open") === null) await details.locator("summary").click()
  await ownership.getByRole("button", { name: "Declare territory", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByRole("heading", { name: "Declare territory", exact: true })).toBeVisible()
  return dialog
}

