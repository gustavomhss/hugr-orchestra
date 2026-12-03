import { expect, test, type Page, type Route } from "@playwright/test"
import { expandAdvanced } from "./compact-navigation.fixture"

// The Atlas chapter against a fake server. The `/api/atlas/*` routes (D4) answer one small store, the one of
// src/orchestra/chapters/atlas/atlas-model.fixture.ts; a server without them answers 404, so the chapter says so.
const server = "http://127.0.0.1:4096"
const directory = "/repo/atlas"

const fact = (
  key: string,
  file: string,
  tier: string,
  scope: string,
  claim: string,
  extra: Record<string, unknown> = {},
) => ({
  key,
  hash: `h-${key}`,
  claim,
  file,
  family: "advisory",
  tier,
  scope,
  derivedAt: "927f47e8",
  subtree: "df4a6c0c0cd1900b",
  obvious: null,
  promoted: true,
  why: null,
  kind: "advisory",
  authoring: "ADVISORY",
  storedFreshness: "FRESH",
  obviousBy: null,
  anchor: { kind: "file", qualifiedPath: file },
  slot: null,
  seal: null,
  supersededBy: null,
  sameAs: null,
  provenance: null,
  ...extra,
})

const snapshot = {
  state: "ok",
  project: "demo",
  head: "abc12345",
  builtAt: "927f47e8",
  gen: 3,
  stagingGen: 5,
  identity: "demo-identity",
  casObjects: 5,
  policy: { packages: ["seat:orchestrator"], "atlas:mined": ["seat:orchestrator"] },
  t0Keywords: ["invariant"],
  scip: true,
  tracked: { projection: false, cas: 0, staging: false, policy: true, memory: false },
  sealed: 0,
  casAudit: { objects: 5, referenced: 4, missing: 0, orphan: 1 },
  generations: ["projection.json", "staging.json"],
  abstained: 0,
  langs: { ts: 3, mjs: 1, py: 2, sh: 1 },
  facts: [
    fact("k1", "packages/a/src/x.ts", "T1", "packages", "Writes are atomic.", { slot: "invariant" }),
    fact("k2", "packages/a/src/x.ts", "T2", "packages", "Reads are cached per call.", {
      drift: {
        hunks: [{ at: "-1,2 +1,3", lines: ["+const a = 1"] }],
        stat: "1 file changed, 1 insertion(+)",
        commits: [["c0ffee1", "fix x"]],
      },
    }),
    fact("k3", "packages/b/src/y.ts", "T0", "packages", "Never call y twice.", { slot: "gotcha", authoring: "SUPERSEDED" }),
    fact("k4", "README.md", "T2", "atlas:mined", "The readme explains setup."),
  ],
  candidates: [fact("k5", "packages/a/src/w.ts", "T2", "atlas:mined", "w exports one helper.", { promoted: false })],
  dependents: { "packages/a/src/x.ts": ["packages/b/src/y.ts"], "packages/b/src/y.ts": ["packages/c/src/z.ts"] },
  dependentCount: { "packages/a/src/x.ts": 1, "packages/b/src/y.ts": 1 },
  children: { ".": ["README.md", "packages"], packages: ["a", "b", "c"], "packages/a": ["src"] },
  own: null,
  memory: {},
  orientation: [],
  territories: [],
}

const health = {
  state: "ok",
  actor: "you@example.com",
  provenance: "trusted",
  readRefusal: null,
  readAdvisory: null,
  cas: { objects: 5, corrupt: [], unreadable: [], missing: [], orphan: 1, referenced: 4, sound: true },
  proofs: { sealedProven: 0, reProven: 0, broken: 0, unverifiable: 0, dangling: 0 },
  index: { scipRel: ".atlas/index.scip", scip: { kind: "present", documents: 6 }, configured: [], holes: [] },
  hotSet: 4,
}

// D34: the review log's read. One open interview question and one proposed Backend rule.
const review = {
  state: "ok",
  unreadable: false,
  held: [],
  proposals: [],
  memoryProposals: [
    {
      id: "mp1",
      member: "backend",
      rule: "Always run the guard before a merge.",
      scope: "*",
      by: "backend",
      at: "2026-10-19T00:00:00Z",
    },
  ],
  interview: {
    batch: [
      {
        id: "q1",
        kind: "owner",
        subject: "packages/a",
        ask: "Who owns packages/a?",
        rank: 1,
        site: "packages/a",
        options: ["seat:orchestrator", "a person on the team", "nobody yet"],
        nodeKey: null,
        draft: null,
      },
    ],
    deferred: 0,
  },
}

test("every Atlas view renders the store", async ({ page }) => {
  const requests: string[] = []
  await setup(page, { atlas: true, requests })
  await openAtlas(page)
  const main = page.locator(".atlas-main")
  const rail = page.locator(".atlas-context")
  const pending = "This view is not built yet."

  await expect(rail).toContainText("project demo")
  await expect(main).not.toContainText(pending)
  const first = new URL(requests[0])
  expect(first.pathname).toBe("/api/atlas/snapshot")
  expect(first.searchParams.get("location[directory]")).toBe(directory)
  expect(requests.some((url) => new URL(url).pathname === "/api/atlas/review")).toBe(true)

  await rail.getByRole("link", { name: "Explore" }).click()
  await expect(page).toHaveURL(/\/orchestra\/atlas\/explore$/)
  await expect(main).not.toContainText(pending)

  await rail.getByRole("link", { name: "Review" }).click()
  await expect(page).toHaveURL(/\/orchestra\/atlas\/review$/)
  await expect(main.locator("h1")).toHaveText("Review")
  await expect(main).toContainText("2 things wait for a decision.")
  await expect(main).toContainText("Reads are cached per call.")
  await expect(main).toContainText("1 commit")
  await main.getByRole("tab", { name: /Mined/ }).click()
  await expect(main).toContainText("w exports one helper.")
  await main.getByRole("tab", { name: /To ratify/ }).click()
  await expect(main).toContainText("Nothing proposed")
  await main.getByRole("tab", { name: /Changed code/ }).click()
  await main.getByRole("button", { name: "Merge check…" }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.locator("h2")).toHaveText("Merge check")
  await expect(dialog).toContainText("Would block the merge: 1 fact lost its code")
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)

  await rail.getByRole("link", { name: "Activity" }).click()
  await expect(main).toContainText("What agents read from Atlas, what they saved, and when they were held.")
  await expect(main).toContainText("Nothing recorded yet.")
  await main.getByRole("button", { name: /^Code/ }).click()
  await expect(main).toContainText("Commit c0ffee1 changed 1 fact")

  await rail.getByRole("link", { name: "History" }).click()
  await expect(main.locator("h1")).toHaveText("History")
  await expect(main).toContainText("The ratification interview")
  await expect(main).toContainText("Who owns packages/a?")
  await expect(main).not.toContainText("New capability · R11")
  await main.getByRole("button", { name: "Delegate…" }).click()
  await expect(page.locator(".at-toast")).toHaveText("Select one or more questions first.")
  await main.getByRole("checkbox", { name: "Select question 1" }).check()
  await main.getByRole("button", { name: "Delegate 1…" }).click()
  await expect(dialog.locator("h2")).toHaveText("Delegate 1 question")
  await expect(dialog).toContainText("Who owns packages/a?")
  await expect(dialog).toContainText("No connected model")
  await expect(dialog.getByRole("button", { name: "Draft answers" })).toBeDisabled()
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)

  await rail.getByRole("link", { name: "Architecture" }).click()
  await expect(main.locator("h1")).toHaveText("How Atlas keeps knowledge")
  await main.locator(".at-chapters").getByRole("link", { name: /Store/ }).click()
  await expect(page).toHaveURL(/ch=store/)
  await expect(main).toContainText("5 objects")

  await rail.getByRole("link", { name: "Ownership" }).click()
  await expect(main.locator("h1")).toHaveText("Ownership, packaged as skills")
  await expect(main).toContainText("own_a")

  await rail.getByRole("link", { name: "Follow one fact" }).click()
  await expect(main.locator("h1")).toHaveText("Follow one fact")
  await expect(main).toContainText("“Writes are atomic.”")
  await main.getByRole("button", { name: "Next: Checked" }).click()
  await expect(main).toContainText("Well-formed")

  await rail.getByRole("link", { name: "Backend" }).click()
  await expect(page).toHaveURL(/\/orchestra\/atlas\/memory\/backend$/)
  await expect(main.locator("h1")).toHaveText("Backend")
  await expect(main).toContainText("Memory on")
  await expect(main).toContainText("Always run the guard before a merge.")
  await expect(main).toContainText("proposed by backend")
  await rail.getByRole("link", { name: /Maestro/ }).click()
  await expect(main).toContainText("Not bound yet")

  await main.click({ position: { x: 4, y: 4 } })
  await page.keyboard.press("g")
  await page.keyboard.press("r")
  await expect(page).toHaveURL(/\/orchestra\/atlas\/review$/)

  await page.goto("/orchestra/atlas/unit/packages%2Fa", { waitUntil: "domcontentloaded" })
  await expect(main).toContainText("Writes are atomic.")
  await expect(main).not.toContainText(pending)
  await main.getByRole("button", { name: "Declare territory" }).click()
  await expect(dialog.locator("h2")).toHaveText("Declare territory")
  await expect(dialog.getByRole("button", { name: "Declare", exact: true })).toBeDisabled()
  await page.keyboard.press("Escape")
  await expect(dialog).toHaveCount(0)

  await page.goto("/orchestra/atlas/fact/k1", { waitUntil: "domcontentloaded" })
  await expect(main).toContainText("Writes are atomic.")
  await expect(main).not.toContainText(pending)
})

test("Atlas looping animations and smooth scrolling stop under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setup(page, { atlas: true, requests: [] })
  await openAtlas(page)
  // Wait for the store view before inserting probes so the loading transition cannot replace them.
  await expect(page.locator(".atlas-context")).toContainText("project demo")
  // The skeleton, the building spinner and the travel arrow are not on screen in this fixture, so probe them in place.
  await page.locator(".atlas-main").evaluate((main) =>
    main.insertAdjacentHTML(
      "beforeend",
      `<div class="at-skel" id="probe-skel"></div><div class="at-building"><span class="spin" id="probe-spin"></span></div><div class="at-travel-arrow" id="probe-arrow"></div>`,
    ),
  )
  await expect(page.locator("#probe-skel")).toHaveCSS("animation-name", "none")
  await expect(page.locator("#probe-spin")).toHaveCSS("animation-name", "none")
  await expect(page.locator("#probe-arrow")).toHaveCSS("animation-name", "none")
  await expect(page.locator(".atlas-main")).toHaveCSS("scroll-behavior", "auto")

  // The same probes run when motion is allowed, so the assertions above cannot pass for another reason.
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await expect(page.locator("#probe-skel")).toHaveCSS("animation-name", "at-shimmer")
  await expect(page.locator("#probe-spin")).toHaveCSS("animation-name", "at-spin")
  await expect(page.locator("#probe-arrow")).toHaveCSS("animation-name", "at-travel-pulse")
  await expect(page.locator(".atlas-main")).toHaveCSS("scroll-behavior", "smooth")
})

test("the Atlas review tabs move with the arrow keys", async ({ page }) => {
  await setup(page, { atlas: true, requests: [] })
  await openAtlas(page)
  await page.locator(".atlas-context").getByRole("link", { name: "Review" }).click()
  const list = page.locator(".atlas-main").getByRole("tablist")
  const changed = list.getByRole("tab", { name: /Changed code/ })
  const mined = list.getByRole("tab", { name: /Mined/ })
  const ratify = list.getByRole("tab", { name: /To ratify/ })

  // One tab stop: only the selected tab is in the Tab order.
  await expect(changed).toHaveAttribute("tabindex", "0")
  await expect(mined).toHaveAttribute("tabindex", "-1")
  await expect(ratify).toHaveAttribute("tabindex", "-1")

  await changed.focus()
  await page.keyboard.press("ArrowRight")
  await expect(page).toHaveURL(/tab=mined/)
  await expect(mined).toBeFocused()
  await expect(mined).toHaveAttribute("aria-selected", "true")
  await expect(mined).toHaveAttribute("tabindex", "0")
  await expect(changed).toHaveAttribute("tabindex", "-1")

  await page.keyboard.press("End")
  await expect(ratify).toBeFocused()
  await expect(ratify).toHaveAttribute("aria-selected", "true")

  await page.keyboard.press("ArrowRight")
  await expect(changed).toBeFocused()
  await page.keyboard.press("ArrowLeft")
  await expect(ratify).toBeFocused()
  await page.keyboard.press("Home")
  await expect(changed).toBeFocused()
})

test("the command palette input is a combobox and announces its empty state", async ({ page }) => {
  await setup(page, { atlas: true, requests: [] })
  await openAtlas(page)
  await page.keyboard.press("ControlOrMeta+k")
  const palette = page.locator(".command-palette-v2")
  const input = palette.getByRole("combobox", { name: "Search commands and sessions" })
  await expect(input).toBeFocused()

  // With results the combobox is expanded and controls the listbox.
  const listbox = palette.getByRole("listbox")
  await expect(listbox).toBeVisible()
  await expect(input).toHaveAttribute("aria-expanded", "true")
  await expect(input).toHaveAttribute("aria-controls", (await listbox.getAttribute("id")) ?? "")

  // Without results the text lives in a live region, not inside the listbox.
  await input.fill("zzzz-no-such-command")
  await expect(palette.getByRole("status")).toHaveText("No results found")
  await expect(palette.getByRole("listbox")).toHaveCount(0)
  await expect(input).toHaveAttribute("aria-expanded", "false")
})

// Enter in a field of a sheet confirms it like a click on the primary button; while that button is disabled it does nothing.
test("Enter in an Atlas sheet field confirms the sheet", async ({ page }) => {
  const writes: string[] = []
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname
    if (request.method() === "POST" && path.startsWith("/api/atlas/")) writes.push(path)
  })
  await setup(page, { atlas: true, requests: [] })
  await openAtlas(page)
  await page.goto("/orchestra/atlas/unit/packages%2Fa", { waitUntil: "domcontentloaded" })
  await page.locator(".atlas-main").getByRole("button", { name: "Declare territory" }).click()
  const dialog = page.getByRole("dialog")
  const name = dialog.getByLabel("Name", { exact: true })
  await expect(dialog.getByRole("button", { name: "Declare", exact: true })).toBeDisabled()
  await name.press("Enter")
  await expect(dialog).toHaveCount(1)
  expect(writes).toEqual([])
  await dialog.getByLabel("Owner", { exact: true }).fill("seat:orchestrator")
  await expect(dialog.getByRole("button", { name: "Declare", exact: true })).toBeEnabled()
  await name.press("Enter")
  await expect.poll(() => writes).toEqual(["/api/atlas/territory"])
})

test("a server without the atlas routes says so", async ({ page }) => {
  const requests: string[] = []
  await setup(page, { atlas: false, requests })
  await openAtlas(page)
  await expect(page.locator(".atlas-main")).toContainText("This server does not provide Atlas.")
  // The first read learns the routes are missing; the chapter does not ask again.
  expect(requests.map((url) => new URL(url).pathname).toSorted()).toEqual(["/api/atlas/review", "/api/atlas/snapshot"])
})

const genesisFixture = (digit: string, title: string) => ({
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

test("Genesis Home preserves facts and Explore reads the approved body and review", async ({ page }) => {
  await setup(page, { atlas: true, requests: [], genesis: async () => ({ data: genesisFixture("a", "Approved entry") }) })
  await openAtlas(page)
  const main = page.locator(".atlas-main")
  await expect(main.getByRole("heading", { name: /Atlas knows/ })).toBeVisible()
  await main.getByRole("link", { name: "1 approved Genesis documents" }).click()
  await main.getByRole("textbox", { name: "Search facts and Genesis documents" }).fill("search phrase")
  await main.getByRole("link", { name: "Approved entry · fixture.entry" }).click()
  await main.getByText("Original evidence and approval", { exact: true }).click()
  await expect(main.getByText("The recorded body contains the search phrase.", { exact: true })).toBeVisible()
  await main.getByText("Fixture reviewer", { exact: false }).click()
  await expect(main.getByText("Original fixture approval", { exact: true })).toBeVisible()
})

test("Genesis replaces the empty graph and navigates from documents and observations to evidence", async ({ page }) => {
  const genesis = genesisFixture("a", "Automation guide")
  genesis.documents[0].text = "# Guide\n\n## Admission\nRead `fixture.source` for the recorded observations."
  genesis.documents.push({
    ...genesis.documents[0],
    scope: "s5-isolated-20261129",
    artifact: "b".repeat(64),
    key: "fixture.source",
    title: "Automation source",
    text: JSON.stringify([{
      path: "src/example.ts",
      git_blob_sha: "c".repeat(40),
      behavior: ['Writes are serialized by the "queue".'],
      contracts: [],
      failures_or_limits: [],
      evidence: [{ start_line: 8, end_line: 9, quote: "return queue.run(write)" }],
    }]),
  })
  await setup(page, { atlas: true, zeroFacts: true, requests: [], genesis: async () => ({ data: genesis }) })
  await openAtlas(page)
  const main = page.locator(".atlas-main")
  await expect(main.getByRole("heading", { name: "2 approved Genesis documents" })).toBeVisible()
  await page.locator(".atlas-context").getByRole("link", { name: "Explore" }).click()
  await expect(main.getByText("0 units · 0 facts · 0 dependency links")).toHaveCount(0)
  await expect(main.getByText("1 structured observation")).toBeVisible()
  await main.getByRole("link", { name: "S1 · Core and API 1" }).click()
  await main.getByRole("link", { name: "Automation guide · fixture.entry" }).click()
  await main.getByRole("link", { name: "Admission" }).click()
  await expect(main.getByText("Read `fixture.source` for the recorded observations.", { exact: true })).toBeVisible()
  await main.getByRole("link", { name: /Automation source.*fixture.source/ }).click()
  await main.getByRole("link", { name: "src/example.ts", exact: true }).click()
  await main.getByRole("link", { name: 'Writes are serialized by the "queue".', exact: true }).click()
  const observation = main.getByRole("region", { name: "Selected observation" })
  await observation.getByText("src/example.ts:8–9", { exact: true }).click()
  await expect(observation.getByText("return queue.run(write)", { exact: true })).toBeVisible()
  await page.reload()
  await expect(observation.getByText("return queue.run(write)", { exact: true })).toBeVisible()
  await main.getByRole("textbox", { name: "Search facts and Genesis documents" }).fill('"queue"')
  await main.getByRole("link", { name: /Writes are serialized.*src\/example.ts/ }).click()
  await expect(observation).toBeVisible()
  await main.getByRole("link", { name: "Repository facts" }).click()
  await expect(main.getByRole("button", { name: "Check a claim…" })).toBeVisible()
  await main.getByRole("button", { name: "List", exact: true }).click()
  await expect(page).toHaveURL(/corpus=repository.*view=list/)
  await expect(main.getByRole("button", { name: "Check a claim…" })).toBeVisible()
})

test("a Genesis deep link without a configured corpus keeps repository navigation", async ({ page }) => {
  await setup(page, { atlas: true, requests: [] })
  await openAtlas(page)
  await page.goto("/orchestra/atlas/explore?corpus=genesis&gdoc=missing", { waitUntil: "domcontentloaded" })
  await expect(page.locator(".atlas-main").getByRole("button", { name: "Check a claim…" })).toBeVisible()
})

test("Genesis refresh supersedes an in-flight generation and shows verification failure", async ({ page }) => {
  const delayed = Promise.withResolvers<void>()
  const requests: string[] = []
  const state = { reads: 0 }
  await setup(page, {
    atlas: true,
    empty: true,
    requests,
    genesis: async () => {
      state.reads++
      if (state.reads === 1) {
        await delayed.promise
        return { data: genesisFixture("a", "Superseded entry") }
      }
      if (state.reads === 2) return { data: genesisFixture("b", "Current entry") }
      return { status: 500 }
    },
  })
  try {
    await openAtlas(page)
    const main = page.locator(".atlas-main")
    const refresh = page.locator(".atlas-context").getByRole("button", { name: "Refresh" })
    await expect(main.getByRole("status")).toContainText("Verifying the Genesis knowledge index")
    await expect.poll(() => state.reads).toBe(1)
    await refresh.click()
    await expect(main.getByRole("link", { name: "1 approved Genesis documents" })).toBeVisible()
    delayed.resolve()
    await page.locator(".atlas-context").getByRole("link", { name: "Explore" }).click()
    await expect(main.getByRole("link", { name: "Current entry · fixture.entry" })).toBeVisible()
    await expect(main.getByRole("link", { name: "Superseded entry · fixture.entry" })).toHaveCount(0)
    await refresh.click()
    await expect(main.getByRole("alert")).toHaveText("Could not verify the Genesis knowledge index.")
    await expect(main.getByRole("link", { name: "Current entry · fixture.entry" })).toHaveCount(0)
  } finally {
    delayed.resolve()
  }
})

test("a failed reasoning read says so and offers a retry", async ({ page }) => {
  const requests: string[] = []
  await setup(page, { atlas: true, requests, failReasoning: true })
  await openAtlas(page)
  await page.locator(".atlas-context").getByRole("link", { name: "Follow one fact" }).click()
  const card = page.locator(".at-how-card")
  await expect(card).toContainText("“Writes are atomic.”")
  await expect(card).toContainText("The stored reasoning could not be read.")
  await expect(card).not.toContainText("No stored reasoning.")
  await expect(card.getByRole("button", { name: "Try again" })).toBeVisible()
})

async function openAtlas(page: Page) {
  await page.goto("/", { waitUntil: "domcontentloaded" })
  await expandAdvanced(page)
  await page.locator(".orchestra-sidebar").getByRole("button", { name: "Atlas", exact: true }).click()
  await expect(page).toHaveURL(/\/orchestra\/atlas$/)
}

async function setup(page: Page, input: {
  atlas: boolean
  requests: string[]
  failReasoning?: boolean
  empty?: boolean
  zeroFacts?: boolean
  genesis?: () => Promise<{ data?: unknown; status?: number }>
}) {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.addInitScript(
    ({ server, directory }) => {
      localStorage.setItem(
        "settings.v3",
        JSON.stringify({ general: { newLayoutDesigns: true, shouldDisplayTabsToast: false } }),
      )
      localStorage.setItem("language.v1", JSON.stringify({ locale: "en" }))
      localStorage.setItem("orchestra-theme-id", "oc-2")
      localStorage.setItem("orchestra-color-scheme", "dark")
      localStorage.setItem("app-version.v1", JSON.stringify({ version: "1.18.27" }))
      localStorage.setItem(
        "orchestra.global.dat:server",
        JSON.stringify({ list: [], projects: { local: [{ worktree: directory }] } }),
      )
      localStorage.setItem("orchestra.global.dat:layout", JSON.stringify({ home: { selection: { server, directory } } }))
    },
    { server, directory },
  )
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== server) return route.fallback()
    const path = url.pathname
    const project = {
      id: "project-a",
      name: "Atlas project",
      worktree: directory,
      vcs: "git",
      time: { created: 1, updated: 1 },
      sandboxes: [],
    }
    const location = { directory, project: { id: project.id, directory } }
    if (path.startsWith("/api/atlas/")) {
      input.requests.push(url.toString())
      // A server that predates the routes answers with an undeclared 404.
      if (!input.atlas) return json(route, { error: "Not Found" }, 404)
      if (path === "/api/atlas/genesis/knowledge") {
        const result = await input.genesis?.()
        if (!result) return json(route, { location, data: { kind: "not-configured" } })
        // The browser may cancel a superseded route before its delayed fixture responds.
        return json(route, { location, data: result.data }, result.status).catch((error: unknown) => {
          if (route.request().failure()?.errorText !== "net::ERR_ABORTED") throw error
        })
      }
      const call = path.split("/")[3] ?? ""
      if (input.empty && call === "snapshot") return json(route, { location, data: { state: "empty" } })
      if (input.zeroFacts && call === "snapshot")
        return json(route, { location, data: { ...snapshot, facts: [], candidates: [], dependents: {}, dependentCount: {} } })
      // The failing run gives the followed fact stored reasoning, then refuses to read it.
      if (input.failReasoning && call === "snapshot")
        return json(route, {
          location,
          data: { ...snapshot, facts: snapshot.facts.map((x) => (x.key === "k1" ? { ...x, why: "r1" } : x)) },
        })
      if (input.failReasoning && call === "reasoning") return json(route, { error: "boom" }, 500)
      return atlas(route, location, call, path.split("/")[4] ?? "")
    }
    if (path.startsWith("/api/atlas/")) return json(route, {}, 404)
    if (path === "/global/event" || path === "/event" || path === "/api/event")
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: ": ok\n\n" })
    if (path === "/api/health") return json(route, { healthy: true, version: "2", pid: 1 })
    if (path === "/project" || path === "/api/project") return json(route, [project])
    if (path === "/project/current") return json(route, project)
    if (path === "/api/location") return json(route, { directory, project: { id: project.id, directory } })
    if (path === "/path" || path === "/api/path")
      return json(route, { state: directory, config: directory, worktree: directory, directory, home: "/home/user" })
    if (path === "/provider") return json(route, { all: [], connected: [], default: {} })
    if (path === "/api/session") return json(route, { data: [], cursor: {} })
    if (path === "/api/session/active") return json(route, { data: {} })
    if (path === "/api/vcs") return json(route, { location, data: { branch: "dev" } })
    if (path === "/api/mcp/resource") return json(route, { location, data: { resources: [], templates: [] } })
    if (["/session", "/agent", "/command", "/lsp", "/formatter", "/permission", "/question", "/skill"].includes(path))
      return json(route, [])
    if (path.startsWith("/api/")) return json(route, { location, data: [] })
    return json(route, {})
  })
}

// The `/api/atlas/*` routes: the snapshot, the review, a missing reasoning entry, health; every other call answers empty.
function atlas(route: Route, location: unknown, call: string, id: string) {
  const data = (value: unknown) => json(route, { location, data: value })
  if (call === "snapshot") return data(snapshot)
  if (call === "reasoning") return data({ state: "missing", id })
  if (call === "health") return data(health)
  if (call === "review") return data(review)
  return data({ state: "empty" })
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify(body),
  })
}
