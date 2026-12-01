import { expect, test, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { parseColor } from "../../src/orchestra/palette/color"
import { DAY, directory, now, serverA, serverB, setup, type PullRequestMode } from "./chapter-kpis.fixture"
import { expandAdvanced } from "./compact-navigation.fixture"

const home = (page: Page) => page.locator('[data-component="orchestra-kpis"]')
const tile = (page: Page, id: string) => home(page).locator(`[data-tile="${id}"]`)
const value = (page: Page, id: string) => tile(page, id).locator(".home-kpi-value")
const rows = (page: Page) => home(page).locator('[data-component="home-impact-row"]')

test.use({ viewport: { width: 1440, height: 1200 }, timezoneId: "UTC" })

for (const scheme of ["dark", "light"] as const) {
  test(`${scheme}: Home paints before activity, then shows exact KPIs, ranks sessions and exports the displayed data`, async ({
    page,
  }, testInfo) => {
    const gate = Promise.withResolvers<void>()
    const requests: URL[] = []
    await setup(page, { scheme, gate: gate.promise, requests })
    await page.goto("/")
    await expect(page.locator('[data-component="orchestra-home"]')).toBeVisible()
    await expect(home(page).locator(".home-kicker")).toHaveText("Project · Recorded repo A")
    await expect(home(page).locator("h1")).toHaveText("What the agentsactually shipped.")
    await expect(home(page).getByRole("button", { name: "30d", exact: true })).toHaveAttribute("aria-pressed", "true")
    // The mock's 520-580 weights render as static Inter Medium with synthetic bold.
    await expect(home(page).locator(".home-kpi-label").first()).toHaveCSS("font-weight", "600")
    expect(
      await home(page)
        .locator(".home-kpi-label")
        .first()
        .evaluate((element) => getComputedStyle(element).fontFamily),
    ).toMatch(/^"Mx Inter Medium"/)
    // Held activity: Orchestra tiles show no number, Export is unavailable, git and PR tiles stand alone.
    for (const id of ["tokens", "hours", "messages", "models", "failed"])
      await expect(value(page, id)).toHaveAttribute("data-state", "loading")
    await expect(home(page).locator(".home-kpi-value:not([data-state])")).toHaveText(["12", "6", "3"])
    await expect(home(page).getByRole("button", { name: "Export" })).toBeDisabled()
    await expect(rows(page)).toHaveCount(0)
    gate.resolve()
    await expect(value(page, "tokens")).toHaveText("1.8M")
    expect(await home(page).locator(".home-kpi-label").allTextContents()).toEqual([
      "Tokens used",
      "Hours worked",
      "Messages",
      "Commits",
      "Pull requests",
      "Merges",
      "Models run",
      "Failed runs",
    ])
    expect(await home(page).locator(".home-kpi-value").allTextContents()).toEqual([
      "1.8M",
      "2.0h",
      "20",
      "12",
      "6",
      "3",
      "2",
      "1",
    ])
    expect(await home(page).locator(".home-kpi-foot").allTextContents()).toEqual([
      "↗ 23%vs previous",
      "↘ 20%agent turn wall clock",
      "↗ 567%human + agent",
      "↗ 20%on main",
      "open on GitHub",
      "merge commits",
      "2 providers",
      "of 13 total7.7%",
    ])
    expect(await bars(page, "commits")).toEqual(["50%", "0%", "0%", "0%", "0%", "0%", "0%", "100%"])
    expect(await bars(page, "tokens")).toEqual(["100%", "0%", "0%", "1%", "0%", "0%", "0%", "53%"])
    expect(await bars(page, "hours")).toEqual(["100%", "0%", "0%", "0%", "0%", "0%", "0%", "33%"])
    expect(await rows(page).locator(".home-row-title").allTextContents()).toEqual([
      "Recorded session 1running",
      "Recorded session 2",
      "Recorded session 3",
      "Recorded session 7",
      "Recorded session 6",
    ])
    expect(await rows(page).locator(".home-row-sub").allTextContents()).toEqual([
      "Oct 4 · 6 files · +230/−88",
      "Oct 4 · 4 messages",
      "Oct 4 · 1 message",
      "Oct 4 · 2 messages",
      "Oct 4 · 2 messages",
    ])
    expect(await rows(page).locator(".home-row-value").allTextContents()).toEqual([
      "1.2M tokens",
      "600k tokens",
      "30k tokens",
      "4.0k tokens",
      "3.0k tokens",
    ])
    await expect(home(page).getByRole("heading", { name: "Sessions by token usage", exact: true })).toBeVisible()
    await expect(home(page).getByRole("heading", { name: "Tokens by model", exact: true })).toBeVisible()
    const models = home(page).locator('[data-component="home-model-row"]')
    expect(await models.locator(".home-chip").allTextContents()).toEqual(["gpt", "sonnet"])
    expect(await models.locator(".home-row-value").allTextContents()).toEqual(["1.2M tokens", "600k tokens"])
    expect(requests.map((url) => [url.origin, url.pathname, url.searchParams.get("location[directory]")])).toEqual([
      [serverA, "/api/activity/session", directory],
    ])
    expect(requests[0]!.searchParams.get("period")).toBe("30d")
    await home(page).getByRole("button", { name: "View all" }).click()
    await expect(rows(page)).toHaveCount(7)
    await home(page).getByRole("button", { name: "Top 5" }).click()
    await expect(rows(page)).toHaveCount(5)
    const download = page.waitForEvent("download")
    await home(page).getByRole("button", { name: "Export" }).click()
    const file = await download
    expect(file.suggestedFilename()).toBe("Recorded repo A-metrics-30d.csv")
    // Numbers are written as-is, negative changes included; only text is guarded against formulas.
    expect(await readFile((await file.path())!, "utf8")).toBe(
      [
        ["Period", "30d"],
        ["From", "2026-09-05"],
        ["To", "2026-10-04"],
        ["Metric", "Value", "Unit", "Change vs previous (%)"],
        ["Tokens used", "1840000", "tokens", "23"],
        ["Hours worked", "2", "hours", "-20"],
        ["Messages", "20", "count", "567"],
        ["Commits", "12", "count", "20"],
        ["Pull requests", "6", "count", ""],
        ["Merges", "3", "count", ""],
        ["Models run", "2", "count", ""],
        ["Failed runs", "1", "count", ""],
        ["Session", "Tokens", "Messages", "Files", "Additions", "Deletions"],
        ["Recorded session 1", "1200000", "7", "6", "230", "88"],
        ["Recorded session 2", "600000", "4", "", "", ""],
        ["Recorded session 3", "30000", "1", "", "", ""],
        ["Recorded session 7", "4000", "2", "", "", ""],
        ["Recorded session 6", "3000", "2", "", "", ""],
        ["Model", "Tokens", "Runs"],
        ["openai/gpt", "1240000", "10"],
        ["anthropic/sonnet", "600000", "3"],
      ]
        .map((row) => row.map((cell) => `"${cell}"`).join(","))
        .join("\r\n") + "\r\n",
    )
    await page.screenshot({ path: testInfo.outputPath(`${scheme}.png`) })
    await testInfo.attach(`${scheme} home`, { path: testInfo.outputPath(`${scheme}.png`), contentType: "image/png" })
    await rows(page).first().click()
    await expect(page).toHaveURL(/\/session\/ses_recorded_001/)
  })
}

test("period switch reads each period once while fresh, keeps the choice per profile and has no stale numbers", async ({
  page,
}) => {
  const requests: URL[] = []
  const gitRequests: URL[] = []
  const pullRequests = { mode: "github" as const, requests: [] as URL[] }
  await setup(page, { requests, gitRequests, pullRequests })
  await page.goto("/")
  await expect(value(page, "tokens")).toHaveText("1.8M")
  await home(page).getByRole("button", { name: "7d", exact: true }).click()
  await expect(home(page).getByRole("button", { name: "7d", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(value(page, "tokens")).toHaveText("50k")
  await expect(tile(page, "tokens").locator(".home-kpi-foot")).toHaveText("↗ newvs previous")
  await expect(value(page, "commits")).toHaveText("8")
  // Back to 30d inside the stale time: the cached read answers.
  await home(page).getByRole("button", { name: "30d", exact: true }).click()
  await expect(value(page, "tokens")).toHaveText("1.8M")
  expect(requests.map((url) => url.searchParams.get("period"))).toEqual(["30d", "7d"])
  // The open count is the same for every period, so one read serves them all.
  await expect(value(page, "pullRequests")).toHaveText("6")
  expect(pullRequests.requests.map((url) => url.searchParams.get("location[directory]"))).toEqual([directory])
  // Git windows cover the previous period in any time zone; days outside it are not counted.
  expect(gitRequests.map((url) => [url.searchParams.get("since"), url.searchParams.get("until")])).toEqual([
    [String(now - 62 * DAY), String(now)],
    [String(now - 16 * DAY), String(now)],
  ])
  await home(page).getByRole("button", { name: "7d", exact: true }).click()
  await expect(value(page, "tokens")).toHaveText("50k")
  await page.reload()
  await expect(home(page).getByRole("button", { name: "7d", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(value(page, "tokens")).toHaveText("50k")
  // "All" is one read; the server starts it on the first recorded day.
  await home(page).getByRole("button", { name: "All", exact: true }).click()
  await expect(value(page, "tokens")).toHaveText("1.8M")
  await expect(tile(page, "tokens").locator(".home-kpi-foot")).toHaveText("since Sep 1, 2026")
  await expect(tile(page, "tokens").locator(".home-delta")).toHaveCount(0)
  expect(requests.map((url) => url.searchParams.get("period"))).toEqual(["30d", "7d", "7d", "all"])
  expect(gitRequests.at(-1)!.searchParams.get("since")).toBe("0")
})

test("app locale formats numbers while CSV keeps raw values", async ({ page }) => {
  await setup(page, { locale: "de" })
  await page.goto("/")
  await expect(page.locator("html")).toHaveAttribute("lang", "de")
  await expect(value(page, "tokens")).toHaveText("1,8M")
  await expect(value(page, "hours")).toHaveText("2,0h")
  await expect(tile(page, "failed").locator(".home-kpi-foot")).toHaveText("of 13 total7,7%")
  const download = page.waitForEvent("download")
  await home(page).getByRole("button", { name: "Export" }).click()
  const csv = await readFile((await (await download).path())!, "utf8")
  expect(csv).toContain('"Tokens used","1840000","tokens","23"\r\n')
  expect(csv).toContain('"Hours worked","2","hours","-20"\r\n')
  expect(csv).toContain('"Recorded session 1","1200000","7","6","230","88"\r\n')
})

for (const switchKind of ["server", "worktree"] as const) {
  test(`${switchKind} profile switch mid-load cancels the old profile read`, async ({ page }) => {
    const gate = Promise.withResolvers<void>()
    const requests: URL[] = []
    const completed = Promise.withResolvers<void>()
    await setup(page, {
      gate: gate.promise,
      requests,
      secondServer: switchKind === "server",
      secondDirectory: switchKind === "worktree",
      finished: completed.resolve,
    })
    await page.goto("/")
    await expect(value(page, "tokens")).toHaveAttribute("data-state", "loading")
    await page.getByRole("button", { name: "Choose project" }).click()
    await page.getByRole("menuitemradio", { name: "Recorded repo B" }).click()
    await expect(value(page, "tokens")).toHaveText("777")
    gate.resolve()
    // Wait for the held response and another paint before asserting isolation.
    await completed.promise
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
    await expect(value(page, "tokens")).toHaveText("777")
    await expect(home(page)).not.toContainText("1.8M")
    await expect(home(page)).not.toContainText("Recorded session 1")
    expect(
      requests.some(
        (url) =>
          url.origin === (switchKind === "server" ? serverB : serverA) &&
          url.searchParams.get("location[directory]") === (switchKind === "server" ? directory : `${directory}-other`),
      ),
    ).toBe(true)
  })
}

test("failed activity hides totals and Retry reads the profile again", async ({ page }) => {
  const requests: URL[] = []
  const failure = { enabled: true }
  await setup(page, { requests, failure })
  await page.goto("/")
  await expect(home(page).getByRole("alert")).toContainText("No totals are shown")
  for (const id of ["tokens", "hours", "messages", "models", "failed"])
    await expect(value(page, id)).toHaveText("Unavailable")
  await expect(rows(page)).toHaveCount(0)
  await expect(home(page).getByRole("button", { name: "Export" })).toBeDisabled()
  failure.enabled = false
  await home(page).getByRole("button", { name: "Retry" }).click()
  await expect(value(page, "tokens")).toHaveText("1.8M")
  await expect(home(page).getByRole("alert")).toHaveCount(0)
  expect(requests).toHaveLength(2)
})

test("empty, unavailable, partial, non-git and partial-git states are explicit", async ({ page }) => {
  test.slow()
  const git = { mode: "ok" as "ok" | "missing" | "none" | "truncated" | "lines" }
  const activity = { mode: "empty" as "empty" | "missing" | "truncated" }
  await setup(page, { git, activity })
  await page.goto("/")
  await expect(value(page, "tokens")).toHaveText("0")
  await expect(tile(page, "tokens").locator(".home-kpi-foot")).toHaveText("vs previous")
  await expect(home(page)).toContainText("No session activity in this period.")
  await expect(home(page)).toContainText("No model runs in this period.")
  await expect(home(page).getByRole("button", { name: "View all" })).toBeDisabled()
  activity.mode = "missing"
  git.mode = "missing"
  await page.reload()
  await expect(home(page).getByRole("status")).toContainText("Recorded activity is unavailable on this server.")
  await expect(value(page, "tokens")).toHaveText("Unavailable")
  await expect(value(page, "commits")).toHaveText("Unavailable")
  await expect(tile(page, "commits").locator(".home-kpi-foot")).toHaveText("this server cannot read commits")
  activity.mode = "truncated"
  git.mode = "none"
  await page.reload()
  for (const id of ["tokens", "hours", "messages", "models", "failed"])
    await expect(value(page, id)).toHaveText("Partial")
  await expect(rows(page)).toHaveCount(0)
  await expect(home(page).getByRole("button", { name: "Export" })).toBeDisabled()
  await expect(value(page, "merges")).toHaveText("No repository")
  await expect(tile(page, "merges").locator(".home-kpi-foot")).toHaveText("not a git repository")
  // Partial line totals do not affect commit counts.
  activity.mode = "empty"
  git.mode = "lines"
  await page.reload()
  await expect(value(page, "commits")).toHaveText("12")
  await expect(value(page, "merges")).toHaveText("3")
  git.mode = "truncated"
  await page.reload()
  await expect(value(page, "commits")).toHaveText("Partial")
  await expect(value(page, "merges")).toHaveText("Partial")
  await expect(tile(page, "commits").locator(".home-kpi-foot")).toHaveText("the history scan stopped at its limit")
  await expect(tile(page, "commits").locator(".home-bars i")).toHaveCount(0)
})

test("the pull request tile shows the host's open count, or why it cannot know it, never a guess", async ({ page }) => {
  test.slow()
  const pullRequests = { mode: "gitlab" as PullRequestMode }
  await setup(page, { pullRequests })
  await page.goto("/")
  await expect(value(page, "pullRequests")).toHaveText("3")
  await expect(tile(page, "pullRequests").locator(".home-kpi-foot")).toHaveText("open on GitLab")
  await expect(tile(page, "pullRequests").locator(".home-bars i")).toHaveCount(0)
  const states: [PullRequestMode, string, string][] = [
    // The host's total counts, not the page of pull requests it listed.
    ["truncated", "240", "open on GitHub"],
    ["not_installed", "Not connected", "gh is not installed on this server"],
    ["not_authenticated", "Not connected", "glab is not signed in on this server"],
    ["no_remote", "Not connected", "no GitHub or GitLab remote"],
    ["cli_failed", "Unavailable", "could not read pull requests"],
    ["missing", "Unavailable", "this server cannot read pull requests"],
    ["malformed", "Unavailable", "could not read pull requests"],
  ]
  for (const [mode, state, note] of states) {
    pullRequests.mode = mode
    await page.reload()
    await expect(value(page, "tokens")).toHaveText("1.8M")
    await expect(value(page, "pullRequests")).toHaveText(state)
    await expect(tile(page, "pullRequests").locator(".home-kpi-foot")).toHaveText(note)
  }
  // The export writes the tile's state, not a number.
  const download = page.waitForEvent("download")
  await home(page).getByRole("button", { name: "Export" }).click()
  const csv = await readFile((await (await download).path())!, "utf8")
  expect(csv).toContain('"Pull requests","Unavailable","",""\r\n')
})

test("Configure tracking opens Providers and Manage opens the models settings", async ({ page }) => {
  await setup(page)
  await page.goto("/")
  await expect(value(page, "tokens")).toHaveText("1.8M")
  await home(page).getByRole("button", { name: "Manage" }).click()
  await expect(page).toHaveURL(/\/orchestra\/settings\?section=models$/)
  const settings = page.locator('[data-mx-page="settings"]')
  await expect(settings.getByRole("button", { name: "Models", exact: true })).toHaveAttribute("aria-current", "page")
  await expect(
    settings.locator('[data-section="models"]').getByRole("heading", { name: "Models", exact: true }),
  ).toBeVisible()
  await page.locator('[data-component="orchestra-sidebar"]').getByRole("button", { name: "Home", exact: true }).click()
  await expect(page).toHaveURL(new URL("/", page.url()).toString())
  await expect(value(page, "tokens")).toHaveText("1.8M")
  await home(page).getByRole("button", { name: "Configure tracking" }).click()
  await expect(page).toHaveURL(/\/orchestra\/providers$/)
  await expect(page.locator('[data-component="orchestra-chapter"][data-chapter="providers"]')).toBeVisible()
})

test("at 700px Home keeps the project list and lays tiles in two columns without horizontal scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 700, height: 900 })
  await setup(page)
  await page.goto("/")
  await expect(page.getByRole("button", { name: "Add project" }).first()).toBeVisible()
  await expect(value(page, "tokens")).toHaveText("1.8M")
  const boxes = await home(page)
    .locator(".home-kpi")
    .evaluateAll((items) => items.slice(0, 3).map((item) => item.getBoundingClientRect().toJSON() as DOMRect))
  expect(boxes[0]!.top).toBe(boxes[1]!.top)
  expect(boxes[1]!.left).toBeGreaterThan(boxes[0]!.right)
  expect(boxes[2]!.top).toBeGreaterThanOrEqual(boxes[0]!.bottom)
  expect(boxes[2]!.left).toBe(boxes[0]!.left)
  expect(
    await page.evaluate(() => ({
      page: document.documentElement.scrollWidth <= window.innerWidth,
      home: [...document.querySelectorAll('[data-component="orchestra-home"] *')].every(
        (element) => element.getBoundingClientRect().right <= window.innerWidth + 0.5,
      ),
    })),
  ).toEqual({ page: true, home: true })
})

test("no selected profile shows no KPIs and reads nothing", async ({ page }) => {
  const requests: URL[] = []
  const gitRequests: URL[] = []
  const pullRequests = { mode: "github" as const, requests: [] as URL[] }
  await setup(page, { requests, gitRequests, pullRequests, noSelection: true })
  await page.goto("/")
  await expect(page.locator('[data-component="orchestra-home"]')).toBeVisible()
  await expect(page.locator('[data-component="orchestra-kpis-empty"]')).toContainText(
    "Choose a project to see what its agents shipped.",
  )
  // Nothing is read for an empty selection. The page holds its event stream open, so it is never network-idle; a
  // request made now reaches the route handler after any read the page already started, so once it answers, a read
  // that was going to record itself has.
  await page.evaluate((origin) => fetch(`${origin}/api/health`, { mode: "no-cors" }).then(() => undefined), serverA)
  await expect(home(page)).toHaveCount(0)
  expect(requests).toHaveLength(0)
  expect(gitRequests).toHaveLength(0)
  expect(pullRequests.requests).toHaveLength(0)
})

for (const [palette, scheme] of [
  ["dark", "dark"],
  ["light", "light"],
  ["github", "light"],
] as const) {
  test(`Home project action and picker title use the shared finish in ${palette}`, async ({ page }, testInfo) => {
    await setup(page, { noSelection: true, scheme, palette })
    await page.goto("/")
    await expect(page.locator("html")).toHaveAttribute("data-color-scheme", scheme)
    if (palette === "github") await expect(page.locator("html")).toHaveAttribute("data-orchestra-palette", palette)
    const primary = page
      .locator('[data-component="orchestra-kpis-empty"]')
      .getByRole("button", { name: "Open project", exact: true })
    await expect(primary).toBeEnabled()
    const style = await primary.evaluate((element) => {
      const css = getComputedStyle(element)
      return {
        fill: css.backgroundColor,
        ink: css.color,
        primary: css.getPropertyValue("--mx-primary").trim(),
        onPrimary: css.getPropertyValue("--mx-primary-text").trim(),
      }
    })
    expect(parseColor(style.fill)).toEqual(parseColor(style.primary))
    expect(parseColor(style.ink)).toEqual(parseColor(style.onPrimary))
    await expect(primary).toHaveCSS("min-block-size", "30px")
    await expect(primary).toHaveCSS("border-radius", "6px")
    await expect(primary).toHaveCSS("background-image", "none")
    await expect(primary.locator("svg")).toHaveCSS("color", style.ink)
    await expect(primary.locator("svg")).toHaveCSS("width", "16px")
    await testInfo.attach(`home-primary-${palette}`, {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })
    await primary.click()
    const dialog = page.getByRole("dialog", { name: "Open project", exact: true })
    const title = dialog.locator('[data-slot="dialog-title"]')
    await expect(title).toHaveText("Open project")
    await expect(title).toHaveCSS("letter-spacing", "-0.16px")
    expect(await title.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    const surface = await dialog.evaluate((element) => {
      const container = element.closest('[data-slot="dialog-container"]')!
      const positioning = getComputedStyle(container)
      const content = getComputedStyle(element)
      return {
        positioning: {
          color: positioning.backgroundColor,
          image: positioning.backgroundImage,
          shadow: positioning.boxShadow,
          blur: positioning.backdropFilter,
        },
        content: { image: content.backgroundImage, radius: parseFloat(content.borderTopLeftRadius) },
      }
    })
    // The fixed-height positioning box can be taller than its dialog; it must not paint a second surface.
    expect(surface.positioning).toEqual({ color: "rgba(0, 0, 0, 0)", image: "none", shadow: "none", blur: "none" })
    expect(surface.content.image).not.toBe("none")
    expect(surface.content.radius).toBeGreaterThan(0)
    await testInfo.attach(`project-picker-tracking-${palette}`, {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })
    await testInfo.attach(`project-picker-surface-${palette}`, {
      body: JSON.stringify(surface, null, 2),
      contentType: "application/json",
    })
  })
}

test("Home names token rankings and model units in Brazilian Portuguese", async ({ page }, testInfo) => {
  await setup(page, { locale: "br" })
  await page.goto("/")
  await expect(rows(page)).toHaveCount(5)
  await expect(tile(page, "tokens").locator(".home-kpi-label")).toHaveText("Tokens usados")
  await expect(home(page).getByRole("heading", { name: "Sessões por consumo de tokens", exact: true })).toBeVisible()
  await expect(home(page).getByRole("heading", { name: "Tokens por modelo", exact: true })).toBeVisible()
  await expect(home(page).locator('[data-component="home-model-row"] .home-row-value')).toHaveText([
    /tokens$/,
    /tokens$/,
  ])
  await expect(rows(page).first().locator(".home-row-title")).toContainText("Recorded session 1")
  await testInfo.attach("home-br-token-units", {
    body: await page.screenshot({ animations: "disabled" }),
    contentType: "image/png",
  })
})

for (const noSelection of [false, true]) {
  test(`Home keeps fallback sentence punctuation attached in RTL (${noSelection ? "empty" : "populated"})`, async ({
    page,
  }, testInfo) => {
    await setup(page, { locale: "ar", noSelection })
    await page.goto("/")
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl")
    const heading = page.locator('[data-component="orchestra-home"] h1')
    await expect(heading).toHaveText("What the agentsactually shipped.")
    await expect(heading).toHaveCSS("direction", "rtl")
    await page.evaluate(() => document.fonts.ready)
    // Arabic has no Home translation yet. English fallback remains an isolated sentence inside the RTL layout.
    const sentences = [heading.locator("span")]
    if (noSelection) {
      const empty = page.locator('[data-component="orchestra-kpis-empty"] .home-status')
      await expect(empty).toHaveText("Choose a project to see what its agents shipped.")
      sentences.push(empty)
    }
    for (const sentence of sentences) {
      const punctuation = await sentence.evaluate((element) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
        const text = walker.nextNode()!
        const end = text.textContent!.length
        const previous = document.createRange()
        previous.setStart(text, end - 2)
        previous.setEnd(text, end - 1)
        const period = document.createRange()
        period.setStart(text, end - 1)
        period.setEnd(text, end)
        return { previous: previous.getBoundingClientRect().right, period: period.getBoundingClientRect().left }
      })
      expect(punctuation.period).toBeGreaterThanOrEqual(punctuation.previous - 0.5)
    }
    await testInfo.attach(`home-rtl-${noSelection ? "empty" : "populated"}`, {
      body: await page.screenshot({ animations: "disabled" }),
      contentType: "image/png",
    })
  })
}

test("opening a chapter right after choosing a profile replaces Home while activity loads", async ({ page }) => {
  const gate = Promise.withResolvers<void>()
  const requests: URL[] = []
  await setup(page, { noSelection: true, gate: gate.promise, requests })
  await page.goto("/")
  await expect(page.locator('[data-component="orchestra-home"]')).toBeVisible()
  await page.getByRole("button", { name: "Choose project" }).click()
  await page.getByRole("menuitemradio", { name: "Recorded repo A" }).click()
  await expect(page.locator('[data-slot="orchestra-profile"]')).toContainText("Recorded repo A")
  await expect.poll(() => requests.length).toBe(1)
  await expandAdvanced(page)
  await page.locator('[data-component="orchestra-sidebar"]').getByRole("button", { name: ".env", exact: true }).click()
  await expect(page).toHaveURL(/\/orchestra\/env$/)
  await expect(page.locator('[data-component="orchestra-chapter"][data-chapter="env"]')).toBeVisible()
  await expect(page.locator('[data-component="orchestra-home"]')).toHaveCount(0)
  const loaded = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/activity/session")
  gate.resolve()
  await loaded
  await expect(home(page)).toHaveCount(0)
})

async function bars(page: Page, id: string) {
  return tile(page, id)
    .locator(".home-bars i")
    .evaluateAll((items) => items.map((item) => (item as HTMLElement).style.height))
}
