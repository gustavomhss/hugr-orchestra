import { createHash } from "node:crypto"
import { expect, test, type Page } from "@playwright/test"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { readyView } from "../performance/atlas/atlas-measurement"
import { ATLAS_CORPUS_ANCHOR, ATLAS_CORPUS_SCOPE, createAtlasCorpus } from "./atlas-v2-corpus.fixture"

// Exercise the desktop fallback in a shorter window with unchanged corpus and card detail.
test.use({
  viewport: { width: 1440, height: 800 },
  deviceScaleFactor: 1,
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

// Actual production UI over the existing indexed source corpus. This qualifies
// reading and scrolling in the desktop fallback, never whole-checkout performance.
test("Atlas keeps a long object inspector readable beside a scrolling desktop map @production-channel", async ({
  page,
  baseURL,
}, testInfo) => {
  // The existing native source-corpus specs use this same preparation bound.
  test.setTimeout(600_000)
  if (!process.env.CI) throw new Error("Run this regression through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(baseURL).toBeTruthy()
  const corpus = await createAtlasCorpus({ profile: "atlas-ui-source-tree" })
  const selected = `${ATLAS_CORPUS_SCOPE}/atlas-api.ts`
  const errors: string[] = []
  const outcome = { completed: false, primaryFailed: false, cleanupJoined: false }
  const captures: {
    name: string
    file: string
    sha256: string
    url: string
    geometry: Awaited<ReturnType<typeof readInspector>>
  }[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  try {
    expect(corpus.snapshot.catalog.nodes.some((node) => node.id === selected && node.indexed)).toBe(true)
    expect(
      corpus.snapshot.catalog.edges.some(
        (edge) => edge.relation === "depends-on" && (edge.from === selected || edge.to === selected),
      ),
    ).toBe(true)
    await corpus.setupPage(page, "light")
    await page.goto(
      new URL(atlasHref("explore", "", { scope: ATLAS_CORPUS_SCOPE, target: ATLAS_CORPUS_SCOPE }), baseURL).href,
    )
    const workspace = page.locator('.atw-workspace[data-atlas-experience="2"]')
    const explorer = workspace.locator('[data-atlas-v2="explorer"]')
    const main = page.locator("main.atw-main")
    const card = explorer.locator(`.atv-lane-inside article[data-node-id="${selected}"]`)
    const select = card.locator("button.atv-node-select")
    const inspector = explorer.locator('[data-atlas-v2="inspector"]')
    const body = inspector.locator(".atv-inspector-body")
    const close = inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true })
    await expect(workspace).toHaveAttribute("data-manifest-id", corpus.snapshot.readManifest.manifestId)
    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR")
    await expect(explorer.locator('[data-presentation="map"]')).toBeVisible()
    await expect(select).toBeEnabled()
    await select.click()

    // Reuse the original completion assertion, including inspector intersection >=0.5.
    await readyView(page, {
      manifestId: corpus.snapshot.readManifest.manifestId,
      scope: ATLAS_CORPUS_SCOPE,
      card: selected,
      selection: selected,
    })
    await expect(explorer).toHaveAttribute("data-contained", "false")
    await expect(inspector.getByRole("heading", { name: "atlas-api.ts", exact: true })).toBeVisible()
    await expect.poll(() => body.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
    await expect.poll(() => main.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)

    const capture = async (name: string) => {
      await expect(inspector).toHaveAttribute("data-selected-id", selected)
      await expect(inspector).toBeInViewport({ ratio: 0.5 })
      await expect(close).toBeInViewport({ ratio: 1 })
      await expect.poll(async () => {
        const reading = await readInspector(page)
        return {
          bodyHasReadingSpace: reading.body.clientHeight > 0,
          controlsInsideReadingViewport: [reading.heading, reading.tabs, reading.actions].every(
            (box) =>
              box.height > 0 &&
              box.top >= Math.max(0, reading.main.top, reading.bar.bottom) &&
              box.bottom <= Math.min(reading.viewport.height, reading.main.bottom) &&
              box.left >= Math.max(0, reading.main.left) &&
              box.right <= Math.min(reading.viewport.width, reading.main.right),
          ),
        }
      }).toEqual({ bodyHasReadingSpace: true, controlsInsideReadingViewport: true })
      const geometry = await readInspector(page)
      const file = `atlas-v2-inspector-${name}.png`
      const path = testInfo.outputPath(file)
      const image = await page.screenshot({ path, animations: "disabled" })
      await testInfo.attach(file, { path, contentType: "image/png" })
      captures.push({ name, file, sha256: createHash("sha256").update(image).digest("hex"), url: page.url(), geometry })
      return geometry
    }

    await expect(body.getByRole("heading", { name: "Finalidade", exact: true })).toBeInViewport({ ratio: 1 })
    await capture("selected")

    // Scroll the real outer container, without changing CSS, DOM content or the selected object.
    await main.evaluate((element) => element.scrollTo({ top: 0, behavior: "instant" }))
    await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBe(0)
    const beforePin = await capture("before-pin")
    expect(beforePin.map.top).toBeGreaterThan(beforePin.bar.bottom)
    await main.evaluate((element) => element.scrollBy({ top: element.clientHeight / 2, behavior: "instant" }))
    await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
    await expect.poll(async () => (await readInspector(page)).inspector.height).toBeGreaterThan(beforePin.inspector.height)

    // The lower section must be reachable inside the inspector; its chrome stays in view.
    const mainScroll = await main.evaluate((element) => element.scrollTop)
    const lowerReading = body.getByRole("heading", { name: "Fatos", exact: true })
    await body.evaluate((element) => element.scrollTo({ top: element.scrollHeight, behavior: "instant" }))
    await expect(lowerReading).toBeInViewport({ ratio: 1 })
    await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
    expect(await main.evaluate((element) => element.scrollTop)).toBe(mainScroll)
    const scrolled = await capture("scrolled-body")

    // Cross the existing responsive investigation-bar breakpoint while retaining this reading.
    await page.setViewportSize({ width: 1024, height: 800 })
    await expect(explorer).toHaveAttribute("data-contained", "false")
    await expect.poll(async () => (await readInspector(page)).bar.height).toBeGreaterThan(scrolled.bar.height)
    await capture("responsive-1024")
    await close.click()
    await expect(inspector).toHaveCount(0)
    await expect(select).toHaveAttribute("aria-pressed", "false")
    const next = explorer.locator(`.atv-lane-inside article[data-node-id="${ATLAS_CORPUS_ANCHOR}"] button.atv-node-select`)
    await next.click()
    await expect(inspector).toHaveAttribute("data-selected-id", ATLAS_CORPUS_ANCHOR)
    await expect(next).toHaveAttribute("aria-pressed", "true")
    await close.click()
    await expect(inspector).toHaveCount(0)
    expect(new URL(page.url()).searchParams.get("scope")).toBe(ATLAS_CORPUS_SCOPE)
    await expect(workspace).toHaveAttribute("data-manifest-id", corpus.snapshot.readManifest.manifestId)
    expect(corpus.requests.some((request) => request.path === "/api/atlas/snapshot" && request.status === 200)).toBe(true)
    expect(
      corpus.requests.filter(
        (request) => request.status !== 200 && !(request.path === "/api/atlas/genesis/knowledge" && request.status === 501),
      ),
    ).toEqual([])
    expect(errors).toEqual([])
    outcome.completed = true
  } catch (error) {
    outcome.primaryFailed = true
    throw error
  } finally {
    const failures: unknown[] = []
    for (const dispose of [() => page.close(), () => corpus.dispose()]) {
      try {
        await dispose()
      } catch (error) {
        failures.push(error)
      }
    }
    outcome.cleanupJoined = failures.length === 0
    await testInfo.attach("atlas-v2-inspector-reading.json", {
      contentType: "application/json",
      body: Buffer.from(JSON.stringify({
        schemaVersion: 1,
        qualification: "FOCAL_PRODUCTION_UI_READING_NOT_PERFORMANCE_OR_BASE_ACCEPTANCE",
        outcome,
        bundle: testInfo.config.metadata.bundle,
        provenance: corpus.provenance,
        readManifest: corpus.snapshot.readManifest,
        selectedObject: selected,
        captures,
        nativeHttpRequests: corpus.requests,
        pageErrors: errors,
        cleanupErrors: failures.map((error) => error instanceof Error ? error.message : String(error)),
      }, null, 2) + "\n"),
    })
    if (failures.length && outcome.primaryFailed)
      console.error("Atlas inspector cleanup also failed; preserving the original test error", failures)
    if (failures.length && !outcome.primaryFailed) throw new AggregateError(failures, "Atlas inspector cleanup failed")
  }
})

async function readInspector(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector<HTMLElement>("main.atw-main")
    const workspace = main?.querySelector<HTMLElement>('.atw-workspace[data-atlas-experience="2"]')
    const bar = workspace?.querySelector<HTMLElement>(":scope > .atw-investigation-bar")
    const explorer = workspace?.querySelector<HTMLElement>('[data-atlas-v2="explorer"]')
    const map = explorer?.querySelector<HTMLElement>(".atv-map-area")
    const inspector = explorer?.querySelector<HTMLElement>('[data-atlas-v2="inspector"]')
    const heading = inspector?.querySelector<HTMLElement>(".atv-inspector-heading")
    const tabs = inspector?.querySelector<HTMLElement>(".atv-inspector-tabs")
    const actions = inspector?.querySelector<HTMLElement>(".atv-inspector-actions")
    const body = inspector?.querySelector<HTMLElement>(".atv-inspector-body")
    if (!main || !workspace || !bar || !explorer || !map || !inspector || !heading || !tabs || !actions || !body)
      throw new Error("The selected Atlas object has no complete reading surface")
    const rect = (element: HTMLElement) => {
      const box = element.getBoundingClientRect()
      return { top: box.top, bottom: box.bottom, left: box.left, right: box.right, width: box.width, height: box.height }
    }
    return {
      viewport: { width: innerWidth, height: innerHeight },
      manifestId: workspace.dataset.manifestId,
      selectedId: inspector.dataset.selectedId,
      contained: explorer.dataset.contained,
      main: { ...rect(main), scrollTop: main.scrollTop, clientHeight: main.clientHeight, scrollHeight: main.scrollHeight },
      bar: rect(bar),
      map: rect(map),
      inspector: rect(inspector),
      heading: rect(heading),
      tabs: rect(tabs),
      actions: rect(actions),
      body: { ...rect(body), scrollTop: body.scrollTop, clientHeight: body.clientHeight, scrollHeight: body.scrollHeight },
    }
  })
}
