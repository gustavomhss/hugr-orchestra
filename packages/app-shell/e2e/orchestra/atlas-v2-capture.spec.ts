import { createHash } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { performance } from "node:perf_hooks"
import { expect, test, type Page, type TestInfo } from "@playwright/test"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import {
  ATLAS_CORPUS_ANCHOR,
  ATLAS_CORPUS_OWNER,
  ATLAS_CORPUS_SCOPE,
  createAtlasCorpus,
} from "./atlas-v2-corpus.fixture"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"
import { exploreFactSource, knowledgeSurfaces, queryPlanResultSave, screensAndFlows } from "./atlas-v2-capture.journeys"
import { hostOperationLifetime, impactWitnessDiffSource, proposalContextPreview } from "./atlas-v2-capture.impact-host"
import { promotionMixedReceipt, proposalAcceptanceSave, queryArtifactLifecycle } from "./atlas-v2-capture.extensions"

type Capture = {
  file: string
  surface: string
  viewport: { width: number; height: number }
  theme: "light" | "dark"
  sha256: string
  url: string
  catalogManifestId: string
  viewRead: "snapshot-manifest" | "current-own-unbound"
  ui: { coverage: string | null; scope: string | null; selectedId: string | null; externalObjectIds: string[] }
}

type Variant = { width: number; theme: "light" | "dark" }
type InteractionObservation = Variant & {
  id: string
  action: string
  elapsedMs: number
  from: string
  to: string
}
type LayoutObservation = {
  presentation: "map" | "list"
  nodeCards: number
  uniqueObjects: number
  objectIds: string[]
}
type LayoutExperiment = Variant & {
  afterCapture: string
  scope: string
  selectedId: string
  before: LayoutObservation
  list: LayoutObservation
  after: LayoutObservation
  interactions: string[]
}

// Selected by the existing test-ci Playwright runner with e2e/playwright.production.config.ts.
// This is captured evidence for review, not a golden-image approval or a claim that BASE has passed.
test("Atlas 2 captures native corpus exploration, ownership and reading @production-channel", async ({
  browser,
  baseURL,
}, testInfo) => {
  test.setTimeout(600_000)
  if (!process.env.CI) throw new Error("Run this capture through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(baseURL).toBeTruthy()
  const corpus = await createAtlasCorpus()
  const captures: Capture[] = []
  const panelCaptures: { file: string; sha256: string; sourceRead: string | null; factRead: string | null }[] = []
  const interactions: InteractionObservation[] = []
  const layouts: LayoutExperiment[] = []
  const mapViewports: (Variant & { geometry: Awaited<ReturnType<typeof observeMapViewport>> })[] = []
  const fact = corpus.snapshot.facts.find((entry) => entry.file === ATLAS_CORPUS_ANCHOR)
  const outcome = { completed: false }
  const errors: string[] = []
  try {
    if (!fact) throw new Error("Native corpus returned no fact anchored to the selected object")
    for (const width of [1440, 1024])
      for (const theme of ["light", "dark"] as const) {
        const context = await browser.newContext({
          viewport: { width, height: 900 },
          deviceScaleFactor: 1,
          colorScheme: theme,
          locale: "pt-BR",
          reducedMotion: "reduce",
        })
        let failed = false
        try {
          const page = await context.newPage()
          page.setDefaultTimeout(10_000)
          page.setDefaultNavigationTimeout(30_000)
          page.on("pageerror", (error) => errors.push(error.message))
          await corpus.setupPage(page, theme)
          const workspace = page.locator('.atw-workspace[data-atlas-experience="2"]')
          const explorer = workspace.locator('[data-atlas-v2="explorer"]')
          const select = explorer.locator(`article[data-node-id="${ATLAS_CORPUS_ANCHOR}"] button.atv-node-select`)
          const inspector = explorer.locator('[data-atlas-v2="inspector"]')
          const observe = (action: string, run: () => Promise<void>) =>
            observeInteraction(page, interactions, { width, theme }, action, run)
          await observe("initial-map-ready", async () => {
            await page.goto(
              new URL(
                atlasHref("explore", "", {
                  experience: "2",
                  scope: ATLAS_CORPUS_SCOPE,
                  target: ATLAS_CORPUS_SCOPE,
                  impact: ATLAS_CORPUS_ANCHOR,
                }),
                baseURL,
              ).href,
            )
            await expect(workspace).toHaveAttribute("data-manifest-id", corpus.snapshot.readManifest.manifestId)
            await expect(page.locator("html")).toHaveAttribute("data-color-scheme", theme)
            await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR")
            await expect(select).toBeEnabled()
            await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
            await expect(explorer.locator("details[data-coverage]")).toHaveAttribute("data-coverage", "partial")
            await expect(explorer.locator('.atv-map-positioned-node[data-lane="consumers"] article[data-node-id]')).toHaveCount(1)
          })
          // Preserve the actual native landing before selection or inspection moves the camera.
          await page.evaluate(() => document.fonts.ready.then(() => undefined))
          const initialFile = `atlas-v2-map-native-initial-${width}-${theme}.png`
          const initialPath = testInfo.outputPath(initialFile)
          const initialBytes = await page.screenshot({ path: initialPath, fullPage: false, animations: "disabled" })
          await testInfo.attach(initialFile, { path: initialPath, contentType: "image/png" })
          await testInfo.attach(initialFile.replace(".png", ".json"), {
            contentType: "application/json",
            body: JSON.stringify({
              file: initialFile, sha256: createHash("sha256").update(initialBytes).digest("hex"),
              provenance: "isolated-indexed-source-corpus", manifestId: corpus.snapshot.readManifest.manifestId,
              width, height: 900, theme, adjustedByCapture: false,
              camera: await explorer.locator(".atv-canvas-scroll").evaluate((element) => ({
                x: Number((element as HTMLElement).dataset.cameraX),
                y: Number((element as HTMLElement).dataset.cameraY),
                k: Number((element as HTMLElement).dataset.cameraK),
              })),
            }, null, 2),
          })
          await select.focus()
          await observe("open-object-reader", async () => {
            await page.keyboard.press("Enter")
            await expect(select).toHaveAttribute("aria-pressed", "true")
            await expect(inspector).toHaveAttribute("data-selected-id", ATLAS_CORPUS_ANCHOR)
          })
          await expect(explorer.locator("[data-preparation-target]")).toHaveAttribute(
            "data-preparation-target",
            ATLAS_CORPUS_SCOPE,
          )
          await expect(explorer.locator("[data-impact-origin]")).toHaveAttribute(
            "data-impact-origin",
            ATLAS_CORPUS_ANCHOR,
          )
          await expect(inspector).toContainText(ATLAS_CORPUS_OWNER)
          const external = explorer.locator('.atv-map-positioned-node[data-lane="consumers"] article[data-node-id]')
          await expect(external).toHaveCount(1)
          const externalId = await external.getAttribute("data-node-id")
          expect(corpus.snapshot.catalog.nodes.some((node) => node.id === externalId)).toBe(true)
          await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
          await expect(inspector).toHaveCount(0)
          await external.locator("button.atv-node-select").focus()
          await page.keyboard.press("Space")
          await expect(inspector).toHaveAttribute("data-selected-id", externalId!)
          expect(new URL(page.url()).searchParams.get("scope")).toBe(ATLAS_CORPUS_SCOPE)
          expect(new URL(page.url()).searchParams.get("target")).toBe(ATLAS_CORPUS_SCOPE)
          expect(new URL(page.url()).searchParams.get("impact")).toBe(ATLAS_CORPUS_ANCHOR)
          await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
          await expect(inspector).toHaveCount(0)
          await select.focus()
          await page.keyboard.press("Space")
          await expect(inspector).toHaveAttribute("data-selected-id", ATLAS_CORPUS_ANCHOR)
          await inspector.getByRole("button", { name: /^Fatos/ }).click()
          for (const fact of corpus.snapshot.facts)
            await expect(inspector.locator(`button[data-fact-key="${fact.key}"]`)).toContainText(fact.claim)
          await inspector.getByRole("button", { name: "Resumo", exact: true }).click()
          await expect(explorer.locator("details[data-coverage]")).toHaveAttribute("data-coverage", "partial")
          const mapViewport = {
            width,
            theme,
            geometry: await observeMapViewport(page, ATLAS_CORPUS_ANCHOR, externalId!),
          }
          mapViewports.push(mapViewport)
          await testInfo.attach(`atlas-explorer-viewport-${width}-${theme}`, {
            body: JSON.stringify(mapViewport, null, 2),
            contentType: "application/json",
          })
          if (await explorer.getAttribute("data-reading-layout") === "split") {
            await expect.poll(async () => (await observeMapViewport(page, ATLAS_CORPUS_ANCHOR, externalId!)).localReading.checks, {
              message: "The inspected object retains its whole card, control and name in the map's reading area",
            }).toEqual({ completeCard: true, completePrimary: true, completeName: true, unobstructed: true })
          } else {
            await expect(explorer.locator(".atv-map-area")).toBeHidden()
            await expect(explorer.locator(".atv-map-area")).toHaveAttribute("inert", "")
          }
          await expect(
            inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }),
          ).toBeInViewport({ ratio: 1 })
          const explorerCapture = await capture(page, testInfo, {
            surface: "explorer",
            width,
            theme,
            manifestId: corpus.snapshot.readManifest.manifestId,
          })
          captures.push(explorerCapture)

          // One reversible layout comparison per viewport/theme, with the same native data and selected object.
          await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
          await expect(inspector).toHaveCount(0)
          const before = await observeLayout(page, "map")
          const presentation = explorer.getByRole("group", { name: "Apresentação", exact: true })
          const toList = await observe("map-to-list", async () => {
            await presentation.getByRole("button", { name: "Lista", exact: true }).click()
            await expect(explorer.locator("[data-presentation]")).toHaveAttribute("data-presentation", "list")
            await expect(presentation.getByRole("button", { name: "Lista", exact: true })).toHaveAttribute(
              "aria-pressed",
              "true",
            )
            expect(new URL(page.url()).searchParams.get("scope")).toBe(ATLAS_CORPUS_SCOPE)
            expect(new URL(page.url()).searchParams.get("object")).toBe(null)
          })
          const list = await observeLayout(page, "list")
          expect(list.objectIds).toEqual(before.objectIds)
          const toMap = await observe("list-to-map", async () => {
            await presentation.getByRole("button", { name: "Mapa", exact: true }).click()
            await expect(explorer.locator("[data-presentation]")).toHaveAttribute("data-presentation", "map")
            await expect(presentation.getByRole("button", { name: "Mapa", exact: true })).toHaveAttribute(
              "aria-pressed",
              "true",
            )
            await expect(select).toHaveAttribute("aria-pressed", "true")
            expect(new URL(page.url()).searchParams.get("scope")).toBe(ATLAS_CORPUS_SCOPE)
            expect(new URL(page.url()).searchParams.get("object")).toBe(null)
          })
          const after = await observeLayout(page, "map")
          expect(after).toEqual(before)
          layouts.push({
            width,
            theme,
            afterCapture: explorerCapture.file,
            scope: ATLAS_CORPUS_SCOPE,
            selectedId: ATLAS_CORPUS_ANCHOR,
            before,
            list,
            after,
            interactions: [toList.id, toMap.id],
          })

          await select.focus()
          await page.keyboard.press("Enter")
          await expect(inspector).toHaveAttribute("data-selected-id", ATLAS_CORPUS_ANCHOR)
          await inspector.getByRole("button", { name: /^Fatos/ }).click()
          const panel = workspace.locator(".atw-inspector")
          const detail = panel.locator(`[data-fact-detail="${fact.key}"]`)
          await observe("open-fact-detail", async () => {
            await inspector.locator(`button[data-fact-key="${fact.key}"]`).click()
            await expect(detail).toBeVisible()
            await expect(detail.getByRole("heading", { name: fact.claim, exact: true })).toBeVisible()
            await expect(
              detail.locator(".atw-source-data code").filter({ hasText: corpus.snapshot.readManifest.manifestId }),
            ).toHaveText(corpus.snapshot.readManifest.manifestId)
            expect(new URL(page.url()).searchParams.get("factRead")).toBe(corpus.snapshot.readManifest.manifestId)
          })
          await expect(panel.getByRole("button", { name: "Fechar", exact: true })).toBeInViewport({ ratio: 1 })
          if (width === 1440 && theme === "light") panelCaptures.push(await capturePanel(page, testInfo, "fact-detail"))
          await observe("open-fact-source-reference", async () => {
            await detail.getByRole("button", { name: `Abrir fonte: ${fact.file}`, exact: true }).click()
            await expect(panel.locator("[data-fact-detail]")).toHaveCount(0)
            await expect(panel.getByRole("heading", { name: fact.file.split("/").at(-1)!, exact: true })).toBeVisible()
            await expect(panel.locator("code[data-source-path]")).toHaveText(fact.file)
            await expect(panel.locator(".atw-source-data code")).toHaveText([
              fact.file,
              fact.derivedAt,
              corpus.snapshot.readManifest.manifestId,
              fact.key,
            ])
            const query = new URL(page.url()).searchParams
            expect(query.get("source")).toBe(fact.key)
            expect(query.get("sourcePath")).toBe(fact.file)
            expect(query.get("sourceKind")).toBe("knowledge")
            expect(query.get("sourceRevision")).toBe(fact.derivedAt)
            expect(query.get("sourceRead")).toBe(corpus.snapshot.readManifest.manifestId)
            expect(query.get("scope")).toBe(ATLAS_CORPUS_SCOPE)
            expect(query.get("object")).toBe(ATLAS_CORPUS_ANCHOR)
          })
          if (width === 1440 && theme === "light")
            panelCaptures.push(await capturePanel(page, testInfo, "source-reference"))
          // Only the native reference and its manifest are exercised; this bridge does not read file contents.
          await observe("close-source-reference", async () => {
            await panel.getByRole("button", { name: "Fechar", exact: true }).click()
            await expect(detail).toBeVisible()
            expect(new URL(page.url()).searchParams.get("factRead")).toBe(corpus.snapshot.readManifest.manifestId)
            expect(new URL(page.url()).searchParams.get("fact")).toBe(fact.key)
            await expect(detail.locator(`[data-atlas-source-id="${fact.key}"]`)).toBeFocused()
            await panel.getByRole("button", { name: "Fechar", exact: true }).click()
            await expect(panel).toHaveCount(0)
            await expect(inspector).toHaveAttribute("data-selected-id", ATLAS_CORPUS_ANCHOR)
            await expect(select).toHaveAttribute("aria-pressed", "true")
            const restoredFact = inspector.locator(`button[data-fact-key="${fact.key}"]`)
            await expect(restoredFact).toBeFocused()
            await expect(restoredFact).toBeInViewport({ ratio: 1 })
            const query = new URL(page.url()).searchParams
            expect(query.get("scope")).toBe(ATLAS_CORPUS_SCOPE)
            expect(query.get("object")).toBe(ATLAS_CORPUS_ANCHOR)
            expect(query.get("target")).toBe(ATLAS_CORPUS_SCOPE)
            expect(query.get("impact")).toBe(ATLAS_CORPUS_ANCHOR)
            expect(query.has("sourceRead")).toBe(false)
            expect(query.has("source")).toBe(false)
            expect(query.has("fact")).toBe(false)
          })

          const ownershipResponse = page.waitForResponse((response) => {
            const url = new URL(response.url())
            return (
              url.origin === corpus.origin &&
              url.pathname === "/api/atlas/own" &&
              url.searchParams.get("scope") === ATLAS_CORPUS_ANCHOR
            )
          })
          const ownership = workspace.locator('[data-atlas-v2="ownership-document"]')
          await observe("open-native-ownership", async () => {
            await inspector.getByRole("button", { name: "Resumo", exact: true }).click()
            await inspector.getByRole("button", { name: "Ler responsabilidades", exact: true }).click()
            const response = await ownershipResponse
            expect(response.status()).toBe(200)
            expect((await response.json()).data).toEqual(corpus.own)
            await expect(ownership).toHaveAttribute("data-scope-id", ATLAS_CORPUS_ANCHOR)
            await expect(ownership).toContainText("Briefing retornado nesta leitura")
            await expect(ownership).toContainText(ATLAS_CORPUS_OWNER)
            for (const fact of corpus.snapshot.facts)
              await expect(ownership.locator(`button[data-fact-key="${fact.key}"]`)).toContainText(fact.claim)
            await expect(ownership.locator('.atv-evidence-row[data-state="unknown"]')).toHaveCount(2)
            await expect(ownership.locator('.atv-evidence-row[data-state="verified"]')).toHaveCount(0)
            await expect(ownership.locator("details[data-coverage]")).toHaveAttribute("data-coverage", "unknown")
          })
          captures.push(
            await capture(page, testInfo, {
              surface: "ownership-document",
              width,
              theme,
              manifestId: corpus.snapshot.readManifest.manifestId,
            }),
          )

          await observe("return-to-exploration", async () => {
            await ownership.getByRole("button", { name: "Voltar à exploração", exact: true }).click()
            await expect(inspector).toHaveAttribute("data-selected-id", ATLAS_CORPUS_ANCHOR)
            await expect(explorer.locator("[data-presentation]")).toHaveAttribute("data-presentation", "map")
            expect(new URL(page.url()).searchParams.get("scope")).toBe(ATLAS_CORPUS_SCOPE)
            expect(new URL(page.url()).searchParams.get("target")).toBe(ATLAS_CORPUS_SCOPE)
            expect(new URL(page.url()).searchParams.get("impact")).toBe(ATLAS_CORPUS_ANCHOR)
          })
          const readerBody = inspector.locator(".atv-inspector-body")
          await expect(readerBody).toHaveAttribute("data-reading-restored", "true")
          const cachedReaderScroll = await readerBody.evaluate((element) => element.scrollTop)
          expect(cachedReaderScroll).toBeGreaterThan(0)
          await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).focus()
          await page.keyboard.press("Escape")
          await expect(inspector).toHaveCount(0)
          await expect(select).toBeFocused()
          await page.keyboard.press("Enter")
          await expect(inspector).toHaveAttribute("data-selected-id", ATLAS_CORPUS_ANCHOR)
          if (await explorer.getAttribute("data-reading-layout") === "split") {
            await expect(select).toBeFocused()
            await explorer.getByRole("button", { name: "Ler objeto selecionado", exact: true }).focus()
            await page.keyboard.press("Enter")
          }
          // Returning to a cached reading keeps the ownership section in view.
          // The title is above that position; enter through the fixed, visible
          // exit control instead of moving the reading back to the heading.
          const readerExit = inspector.getByRole("button", {
            name: await explorer.getAttribute("data-reading-layout") === "split"
              ? "Fechar detalhes do objeto" : "Voltar ao mapa",
            exact: true,
          })
          await expect(readerExit).toBeFocused()
          await expect(readerExit).toBeInViewport({ ratio: 1 })
          await expect(inspector.getByRole("heading", { level: 2 })).not.toBeInViewport()
          await expect.poll(() => readerBody.evaluate((element) => element.scrollTop)).toBe(cachedReaderScroll)
          captures.push(await capture(page, testInfo, {
            surface: "explorer",
            fileLabel: "native-cached-reader-focus",
            width,
            theme,
            manifestId: corpus.snapshot.readManifest.manifestId,
          }))
          await inspector.getByRole("button", { name: "Consultar este escopo", exact: true }).click()
          const query = workspace.locator('[data-atlas-v2="read-answer"]')
          await expect(query.getByLabel("Escopo", { exact: true })).toHaveValue(ATLAS_CORPUS_ANCHOR)
          await expect(query.getByLabel("Leitura", { exact: true })).toHaveValue("facts")
          const answer = query.locator(".atv-answer")
          await observe("execute-facts-query", async () => {
            await query.getByRole("button", { name: "Executar leitura", exact: true }).click()
            await expect(answer).toHaveAttribute("data-result-scope", ATLAS_CORPUS_ANCHOR)
            for (const fact of corpus.snapshot.facts)
              await expect(answer.locator(`button[data-fact-key="${fact.key}"]`)).toContainText(fact.claim)
            await expect(answer.locator("details[data-coverage]")).toHaveAttribute("data-coverage", "partial")
            await expect(answer.locator(`button[data-fact-key="${fact.key}"]`)).toBeInViewport({ ratio: 1 })
          })
          captures.push(
            await capture(page, testInfo, {
              surface: "read-answer",
              width,
              theme,
              manifestId: corpus.snapshot.readManifest.manifestId,
            }),
          )
          // Editing a question must not silently relabel a result already read for another scope.
          await query.getByRole("button", { name: "Editar consulta", exact: true }).click()
          await query.getByLabel("Escopo", { exact: true }).selectOption(".")
          await expect(answer).toHaveAttribute("data-result-scope", ATLAS_CORPUS_ANCHOR)
        } catch (error) {
          failed = true
          throw error
        } finally {
          // Preserve the failed action if the timeout already disposed the browser context.
          await context.close().catch((error) => {
            if (!failed) throw error
          })
        }
      }
    // Four variants retain exploration, ownership, cached reading focus and query.
    expect(captures.map((capture) => capture.file).sort()).toEqual(
      [1440, 1024].flatMap((width) => ["light", "dark"].flatMap((theme) =>
        ["explorer", "ownership-document", "native-cached-reader-focus", "read-answer"]
          .map((surface) => `atlas-v2-${surface}-${width}-${theme}.png`),
      )).sort(),
    )
    expect(layouts).toHaveLength(4)
    // Ordinary activation opens reading in one action in each of four variants.
    expect(interactions).toHaveLength(40)
    expect(corpus.requests.some((request) => request.path === "/api/atlas/snapshot" && request.status === 200)).toBe(
      true,
    )
    expect(
      corpus.requests.some(
        (request) =>
          request.path === "/api/atlas/own" && request.scope === ATLAS_CORPUS_ANCHOR && request.status === 200,
      ),
    ).toBe(true)
    expect(
      corpus.requests.filter(
        (request) =>
          request.status !== 200 && !(request.path === "/api/atlas/genesis/knowledge" && request.status === 501),
      ),
    ).toEqual([])
    expect(errors).toEqual([])
    outcome.completed = true
  } finally {
    const manifest = testInfo.outputPath("atlas-v2-capture-manifest.json")
    await writeFile(
      manifest,
      `${JSON.stringify(
        {
          schemaVersion: 1,
          contract: "AT2-R1",
          purpose: "B08 candidate evidence; independent visual acceptance remains pending",
          automatedCapture: outcome.completed ? "PASS" : "INCOMPLETE",
          visualReview: "PENDING",
          baseGate: "PENDING",
          producedAt: new Date().toISOString(),
          runtime: { node: process.version, browser: browser.version(), bundle: testInfo.config.metadata.bundle },
          provenance: corpus.provenance,
          readManifest: corpus.snapshot.readManifest,
          catalogCoverage: corpus.snapshot.catalog.coverage,
          nativeFacts: corpus.snapshot.facts,
          nativeOwn: corpus.own,
          ownReadManifest: null,
          ownReadLimit:
            "Current native briefing is not bound to the catalog snapshot manifest; UI must show unknown coverage and unverified publication/delivery",
          captures,
          panelCaptures,
          nativeHttpRequests: corpus.requests,
          interactionMeasurements: {
            method:
              "Monotonic Playwright observation envelope: immediately before the action until its identity/readiness assertions complete; includes automation transport, auto-wait and assertion overhead",
            clock: "node:perf_hooks.performance.now",
            unit: "milliseconds",
            samplesPerActionPerVariant: 1,
            excludes: ["corpus creation and indexing", "screenshot capture", "layout object counting"],
            limits:
              "Descriptive samples on an isolated corpus; not pure render/paint time, p95, a production budget or B06 acceptance",
            thresholdsApplied: false,
            samples: interactions,
          },
          layoutExperiment: {
            method:
              "One map-to-list-to-map cycle after each explorer capture, preserving scope, selection and native object IDs",
            objectCountMethod:
              "Node cards with a rendered layout box and visible CSS visibility; uniqueObjects deduplicates their data-node-id. Includes scrollable content, not only pixels inside the viewport, and excludes the enclosing scope caption",
            repetitionsPerVariant: 1,
            results: layouts,
          },
          mapViewportObservations: {
            method:
              "Bounding rectangles and scroll state after external-to-local selection and Facts-to-Summary, before the three viewport assertions and without corrective scrolling",
            results: mapViewports,
          },
          sourceJourney: {
            factKey: fact?.key ?? null,
            manifestId: corpus.snapshot.readManifest.manifestId,
            scope: ATLAS_CORPUS_SCOPE,
            selectedId: ATLAS_CORPUS_ANCHOR,
            method:
              "Native fact detail to SourceLink reference, revision/sourceRead/manifest validation, then close and restore the same selection and scope",
            completedVariants: interactions
              .filter((sample) => sample.action === "close-source-reference")
              .map((sample) => ({ width: sample.width, theme: sample.theme })),
            limit: "No current-file-content read; the bridge supports native Atlas reads only",
          },
          optionalUnsupportedServices: corpus.requests.filter(
            (request) => request.path === "/api/atlas/genesis/knowledge" && request.status === 501,
          ),
          browserErrors: errors,
        },
        null,
        2,
      )}\n`,
    )
    await testInfo.attach("Atlas native corpus and capture provenance", {
      path: manifest,
      contentType: "application/json",
    })
    await corpus.dispose()
  }
})

// Broader product coverage has deliberately synthetic responses, kept separate from the native test above.
// Every new context has its own requests, artifact collection, holds and storage. Screenshots require review;
// these tests do not confer visual acceptance, a native correctness verdict or formative user evidence.
for (const width of [1440, 1024, 390]) {
  for (const theme of ["light", "dark"] as const) {
    test.describe(`Atlas 2 synthetic UI ${width}/${theme}`, () => {
      test.use({
        viewport: { width, height: 900 },
        colorScheme: theme,
        locale: "pt-BR",
        contextOptions: { reducedMotion: "reduce" },
      })
      test("captures every workspace and critical journeys @production-channel", async ({ page }, testInfo) => {
        test.setTimeout(300_000)
        if (!process.env.CI) throw new Error("Run Atlas captures through GitHub Actions test-ci, not locally")
        expect(testInfo.config.metadata.bundle).toBe("production")
        const fixture = await setupSyntheticAtlas(page, theme)
        const h = createCaptureHarness(page, testInfo, fixture, { width, height: 900, theme })
        const extended = width === 1440 && theme === "light"
        let completed = false
        try {
          await test.step("Home", async () => {
            await h.go("overview")
            const home = h.surface("home-workspace")
            await expect(home.locator(".athome-intent")).toHaveCount(4)
            await expect(home.locator(".athome-search input")).toBeEditable()
            await h.capture("home", home)
          })
          await test.step("Map, ownership, fact, source and browser history", () => exploreFactSource(h))
          await test.step("Knowledge, review, memory, activity, operations and discovery", () => knowledgeSurfaces(h))
          if (extended) await test.step("Mixed promotion receipt and retained refusal", () => promotionMixedReceipt(h))
          await test.step("Explicit query plan, execution and saved result", () => queryPlanResultSave(h))
          if (extended)
            await test.step("Query label conflict, linked rerun and explanatory flow", () => queryArtifactLifecycle(h))
          await test.step("Screen mapping and explanatory flow", () => screensAndFlows(h))
          await test.step("Comparison, side-local paths, removed object and diff", () => impactWitnessDiffSource(h))
          await test.step("Proposal and explicit context preview", () => proposalContextPreview(h))
          if (extended) await test.step("Manual proposal review, save and reopen", () => proposalAcceptanceSave(h))
          if (extended) await test.step("Pending operation identity and stale recovery", () => hostOperationLifetime(h))
          expect(h.journeys).toEqual([
            "explore-fact-source-history",
            ...(extended ? ["review-mixed-promotion-receipt"] : []),
            "query-plan-result-save",
            ...(extended ? ["query-label-conflict-linked-rerun-flow"] : []),
            "impact-witness-diff-source-history",
            "proposal-context-preview",
            ...(extended ? ["proposal-inspect-accept-save-reopen", "host-operation-lifetime-and-stale-recovery"] : []),
          ])
          h.healthy()
          completed = true
        } finally {
          try {
            await h.finish(completed)
          } finally {
            try {
              await page.close()
            } finally {
              await fixture.dispose()
              const eventTransport = fixture.eventStream.snapshot()
              await testInfo.attach("Atlas synthetic event transport teardown", {
                body: JSON.stringify(eventTransport, null, 2),
                contentType: "application/json",
              })
              expect(eventTransport).toMatchObject({
                closed: true,
                active: 0,
                sockets: 0,
                heartbeats: 0,
                listening: false,
              })
            }
          }
        }
      })
    })
  }
}

// Two supplementary contextual-panel inspections, separate from the sixteen native reading captures.
async function capturePanel(page: Page, testInfo: TestInfo, kind: string) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const file = `atlas-v2-${kind}-1440-light.png`
  const path = testInfo.outputPath(file)
  const bytes = await page.screenshot({ path, fullPage: false, animations: "disabled" })
  await testInfo.attach(file, { path, contentType: "image/png" })
  const query = new URL(page.url()).searchParams
  return {
    file,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    sourceRead: query.get("sourceRead"),
    factRead: query.get("factRead"),
  }
}

async function observeInteraction(
  page: Page,
  samples: InteractionObservation[],
  variant: Variant,
  action: string,
  run: () => Promise<void>,
): Promise<InteractionObservation> {
  const from = page.url()
  const started = performance.now()
  await run()
  const elapsedMs = performance.now() - started
  const observation = {
    ...variant,
    id: `${variant.width}-${variant.theme}:${action}`,
    action,
    elapsedMs,
    from,
    to: page.url(),
  }
  samples.push(observation)
  return observation
}

async function observeLayout(page: Page, presentation: "map" | "list"): Promise<LayoutObservation> {
  const canvas = page.locator('[data-atlas-v2="explorer"] [data-presentation]')
  await expect(canvas).toHaveAttribute("data-presentation", presentation)
  const objects = await canvas.locator("article[data-node-id]").evaluateAll((elements) => {
    const shown = elements.filter(
      (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility === "visible",
    )
    const objectIds = [
      ...new Set(
        shown.flatMap((element) => {
          const id = element.getAttribute("data-node-id")
          return id === null ? [] : [id]
        }),
      ),
    ].sort()
    return { nodeCards: shown.length, uniqueObjects: objectIds.length, objectIds }
  })
  return { presentation, ...objects }
}

async function observeMapViewport(page: Page, localId: string, externalId: string) {
  return page.locator('[data-atlas-v2="explorer"]').evaluate((root, ids) => {
    const bounds = (element: Element | null) => {
      if (!element) return null
      const box = element.getBoundingClientRect()
      return { x: box.x, y: box.y, width: box.width, height: box.height, right: box.right, bottom: box.bottom }
    }
    const main = root.closest(".atw-main, .atlas-main")
    const boundary = root.querySelector('.atv-map-positioned-node[data-lane="consumers"]')
    const viewport = root.querySelector<HTMLElement>(".atv-canvas-scroll")
    const world = root.querySelector<HTMLElement>(".atv-canvas")
    const rect = (element: Element) => {
      const box = element.getBoundingClientRect()
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height }
    }
    const clip = (element: HTMLElement, includeSelf = false) => {
      const area = { left: 0, right: innerWidth, top: 0, bottom: innerHeight }
      for (let parent: HTMLElement | null = includeSelf ? element : element.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent)
        const box = parent.getBoundingClientRect()
        const sx = box.width / parent.offsetWidth || 1
        const sy = box.height / parent.offsetHeight || 1
        if (/auto|scroll|hidden|clip/.test(style.overflowX)) {
          const left = box.left + parent.clientLeft * sx
          area.left = Math.max(area.left, left)
          area.right = Math.min(area.right, left + parent.clientWidth * sx)
        }
        if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
          const top = box.top + parent.clientTop * sy
          area.top = Math.max(area.top, top)
          area.bottom = Math.min(area.bottom, top + parent.clientHeight * sy)
        }
      }
      return area
    }
    // A transformed, fully visible card can report an IntersectionObserver
    // ratio fractionally below 1. Compare its actual clipping and text geometry
    // to 0.01 CSS px; a covered or genuinely clipped object still fails.
    const within = (box: ReturnType<typeof rect>, area: ReturnType<typeof clip>) =>
      box.width > 0 && box.height > 0 && box.left >= area.left - 0.01 && box.right <= area.right + 0.01 &&
      box.top >= area.top - 0.01 && box.bottom <= area.bottom + 0.01
    const objectReading = (id: string) => {
      const card = root.querySelector<HTMLElement>(`.atv-map-positioned-node article[data-node-id="${CSS.escape(id)}"]`)!
      const primary = card.querySelector<HTMLElement>(".atv-node-select")!
      const name = card.querySelector<HTMLElement>(".atv-node-title strong")!
      const cardBox = rect(card)
      const primaryBox = rect(primary)
      const nameBox = rect(name)
      const nameClip = clip(name, true)
      const range = document.createRange()
      range.selectNodeContents(name)
      const textRects = [...range.getClientRects()].map((box) => ({
        left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height,
      }))
      const hitInside = (x: number, y: number) => {
        const hit = document.elementFromPoint(x, y)
        return !!hit && card.contains(hit)
      }
      const inset = Math.min(8, cardBox.width / 4, cardBox.height / 4)
      const xs = [cardBox.left + inset, (cardBox.left + cardBox.right) / 2, cardBox.right - inset]
      const ys = [cardBox.top + inset, (cardBox.top + cardBox.bottom) / 2, cardBox.bottom - inset]
      const drawer = root.querySelector<HTMLElement>(".atv-inspector")
      const drawerBox = drawer ? rect(drawer) : null
      const occluders = [...root.querySelectorAll<HTMLElement>(".atv-inspector, .atv-map-toolbar, .atv-map-camera, .atv-map-footer")]
        .map((element) => ({ className: element.className, ...rect(element) }))
        .filter((box) => box.width > 0 && box.height > 0)
      const occluded = occluders.some((box) => Math.min(cardBox.right, box.right) - Math.max(cardBox.left, box.left) > 0.01 &&
        Math.min(cardBox.bottom, box.bottom) - Math.max(cardBox.top, box.top) > 0.01)
      return {
        id,
        name: name.textContent,
        card: cardBox,
        primary: primaryBox,
        title: nameBox,
        cardClip: clip(card),
        primaryClip: clip(primary),
        nameClip,
        textRects,
        drawer: drawerBox,
        occluders,
        checks: {
          completeCard: within(cardBox, clip(card)),
          completePrimary: within(primaryBox, clip(primary)),
          completeName: textRects.length > 0 && name.scrollWidth <= name.clientWidth &&
            textRects.every((box) => within(box, nameClip) && hitInside((box.left + box.right) / 2, (box.top + box.bottom) / 2)),
          unobstructed: !occluded && xs.every((x) => ys.every((y) => hitInside(x, y))),
        },
      }
    }
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      contained: root.getAttribute("data-contained"),
      presentation: root.getAttribute("data-presentation"),
      camera: viewport ? { x: Number(viewport.dataset.cameraX), y: Number(viewport.dataset.cameraY), k: Number(viewport.dataset.cameraK), ready: viewport.dataset.ready } : null,
      world: world ? { width: world.offsetWidth, height: world.offsetHeight, transform: getComputedStyle(world).transform } : null,
      main: {
        bounds: bounds(main),
        scrollTop: main?.scrollTop ?? null,
        clientHeight: main?.clientHeight ?? null,
        scrollHeight: main?.scrollHeight ?? null,
      },
      local: bounds(root.querySelector(`article[data-node-id="${ids.localId}"] button.atv-node-select`)),
      external: bounds(root.querySelector(`article[data-node-id="${ids.externalId}"] button.atv-node-select`)),
      localReading: objectReading(ids.localId),
      externalReading: objectReading(ids.externalId),
      close: bounds(root.querySelector(".atv-inspector .atv-inspector-top button")),
      boundary: {
        bounds: bounds(boundary),
        position: boundary ? getComputedStyle(boundary).position : null,
        nativeScrollTop: viewport?.scrollTop ?? null,
        nativeScrollLeft: viewport?.scrollLeft ?? null,
      },
    }
  }, { localId, externalId })
}

async function capture(
  page: Page,
  testInfo: TestInfo,
  input: { surface: string; fileLabel?: string; width: number; theme: "light" | "dark"; manifestId: string },
): Promise<Capture> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const surface = page.locator(`[data-atlas-v2="${input.surface}"]`)
  await expect(surface).toBeVisible()
  const file = `atlas-v2-${input.fileLabel ?? input.surface}-${input.width}-${input.theme}.png`
  const path = testInfo.outputPath(file)
  const bytes = await page.screenshot({ path, fullPage: false, animations: "disabled" })
  await testInfo.attach(file, { path, contentType: "image/png" })
  return {
    file,
    surface: input.surface,
    viewport: { width: input.width, height: 900 },
    theme: input.theme,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    url: new URL(page.url()).pathname + new URL(page.url()).search,
    catalogManifestId: input.manifestId,
    viewRead: input.surface === "ownership-document" ? "current-own-unbound" : "snapshot-manifest",
    ui: {
      coverage: await surface.locator("details[data-coverage]").getAttribute("data-coverage"),
      scope:
        input.surface === "ownership-document"
          ? await surface.getAttribute("data-scope-id")
          : input.surface === "read-answer"
            ? await surface.locator("[data-result-scope]").getAttribute("data-result-scope")
            : new URL(page.url()).searchParams.get("scope"),
      selectedId:
        input.surface === "explorer"
          ? await surface.locator('[data-atlas-v2="inspector"]').getAttribute("data-selected-id")
          : null,
      externalObjectIds:
        input.surface === "explorer"
          ? await surface
              .locator('.atv-map-positioned-node[data-lane="consumers"] article[data-node-id]')
              .evaluateAll((elements) => elements.map((element) => element.getAttribute("data-node-id")!))
          : [],
    },
  }
}

