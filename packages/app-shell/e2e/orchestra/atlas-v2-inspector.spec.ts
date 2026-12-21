import { createHash } from "node:crypto"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { readyView } from "../performance/atlas/atlas-measurement"
import { ATLAS_CORPUS_ANCHOR, ATLAS_CORPUS_SCOPE, createAtlasCorpus } from "./atlas-v2-corpus.fixture"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

// A deliberately short window exercises one complete reader scroll while Map
// retains its camera/world; a narrower Explorer uses exclusive reading.
test.use({
  viewport: { width: 1440, height: 600 },
  deviceScaleFactor: 1,
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

// Actual production UI over the existing indexed source corpus. This qualifies
// inspector reading and camera independence, never whole-checkout performance.
test("Atlas keeps a long object inspector readable over a desktop canvas @production-channel", async ({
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
    const card = explorer.locator(`.atv-map-positioned-node article[data-node-id="${selected}"]`)
    const select = card.locator("button.atv-node-select")
    const inspector = explorer.locator('[data-atlas-v2="inspector"]')
    const body = inspector.locator(".atv-inspector-body")
    const close = inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true })
    await expect(workspace).toHaveAttribute("data-manifest-id", corpus.snapshot.readManifest.manifestId)
    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR")
    await expect(explorer.locator('[data-presentation="map"]')).toBeVisible()
    const viewport = explorer.locator('.atv-canvas-scroll[data-presentation="map"]')
    await expect(viewport).toHaveAttribute("data-ready", "true")
    await expect(select).toBeEnabled()
    await select.focus()
    await expect(select).toBeInViewport({ ratio: 1 })
    await page.keyboard.press("Enter")

    // Reuse the original completion assertion, including inspector intersection >=0.5.
    await readyView(page, {
      manifestId: corpus.snapshot.readManifest.manifestId,
      scope: ATLAS_CORPUS_SCOPE,
      card: selected,
      selection: selected,
    })
    await expect(explorer).toHaveAttribute("data-contained", "true")
    await expect(select).toBeFocused()
    await select.press("i")
    await expect(inspector.getByRole("heading", { name: "atlas-api.ts", exact: true })).toBeFocused()
    await expect(inspector.getByRole("heading", { name: "atlas-api.ts", exact: true })).toBeInViewport({ ratio: 1 })
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await expect.poll(() => body.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
    await expect.poll(() => viewport.evaluate((element) => element.clientHeight > 200)).toBe(true)

    const capture = async (name: string) => {
      await expect(inspector).toHaveAttribute("data-selected-id", selected)
      await expect(inspector).toBeInViewport({ ratio: 0.5 })
      await expect(close).toBeInViewport({ ratio: 1 })
      await expect.poll(async () => {
        const reading = await readInspector(page)
        return {
          bodyHasReadingSpace: reading.body.clientHeight > 0,
          exitInsideReadingViewport: reading.header.height > 0
            && reading.header.top >= Math.max(0, reading.main.top, reading.bar.bottom) - 1
            && reading.header.bottom <= Math.min(reading.viewport.height, reading.main.bottom) + 1,
          readerInsideHorizontalViewport: reading.inspector.left >= reading.main.left - 1
            && reading.inspector.right <= Math.min(reading.viewport.width, reading.main.right) + 1,
        }
      }).toEqual({ bodyHasReadingSpace: true, exitInsideReadingViewport: true, readerInsideHorizontalViewport: true })
      const geometry = await readInspector(page)
      const file = `atlas-v2-inspector-${name}.png`
      const path = testInfo.outputPath(file)
      const image = await page.screenshot({ path, animations: "disabled" })
      await testInfo.attach(file, { path, contentType: "image/png" })
      captures.push({ name, file, sha256: createHash("sha256").update(image).digest("hex"), url: page.url(), geometry })
      return geometry
    }

    const purpose = body.locator('[data-reader-section="purpose"]')
    const lastAction = inspector.getByRole("button", { name: "Consultar este escopo", exact: true })
    await expect(purpose.getByRole("heading", { name: "Finalidade", exact: true })).toBeInViewport({ ratio: 1 })
    await expect(purpose.locator(":scope > p")).toBeInViewport({ ratio: 1 })
    await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBe(0)
    await expect.poll(() => body.evaluate((element) => {
      const purpose = element.querySelector('[data-reader-section="purpose"]')!
      const context = element.querySelector('[data-reader-section="context"]')!
      const actions = element.querySelector(".atv-inspector-actions")!
      return Boolean(purpose.compareDocumentPosition(context) & Node.DOCUMENT_POSITION_FOLLOWING)
        && Boolean(context.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING)
    })).toBe(true)
    await expect(explorer).toHaveAttribute("data-reading-layout", "split")
    await expect.poll(() => inspector.evaluate((element) => element.getBoundingClientRect().width)).toBe(360)
    // This first reading is captured before any inspector scroll or framing adjustment.
    await capture("purpose-first")

    // Move the camera through its keyboard control. The drawer keeps its frame
    // and the document remains still; only the canvas transform may change.
    const beforePan = await capture("before-camera-pan")
    expect(beforePan.map.top).toBeGreaterThanOrEqual(beforePan.bar.bottom - 1)
    await viewport.focus()
    await page.keyboard.press("ArrowDown")
    await expect.poll(async () => Math.abs((await readInspector(page)).camera.y - beforePan.camera.y)).toBeGreaterThan(1)
    const afterPan = await capture("panned-map")
    expect(afterPan.world).toEqual(beforePan.world)
    expect(afterPan.main.scrollTop).toBe(beforePan.main.scrollTop)
    expect(afterPan.inspector).toEqual(beforePan.inspector)
    expect({ top: afterPan.camera.nativeTop, left: afterPan.camera.nativeLeft }).toEqual({ top: 0, left: 0 })

    // The final real action belongs to the reader scroll, not a fixed footer
    // that hides content. Trial action checks visibility and lack of occlusion.
    const mainScroll = await main.evaluate((element) => element.scrollTop)
    await body.evaluate((element) => element.scrollTo({ top: element.scrollHeight, behavior: "instant" }))
    await expect(lastAction).toBeInViewport({ ratio: 1 })
    await lastAction.click({ trial: true })
    await expect(body.getByRole("heading", { name: "Contexto de trabalho", exact: true })).toBeInViewport({ ratio: 1 })
    await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
    expect(await main.evaluate((element) => element.scrollTop)).toBe(mainScroll)
    const bodyReading = await capture("last-action-reachable")
    expect(bodyReading.camera).toEqual(afterPan.camera)
    expect(bodyReading.world).toEqual(beforePan.world)

    // Reopen the same object at the retained reading position. A cached title
    // above the scroll must not receive invisible focus.
    await viewport.focus()
    await page.keyboard.press("ArrowUp")
    await expect.poll(async () => (await readInspector(page)).camera).toEqual(beforePan.camera)
    await expect(select).toBeInViewport({ ratio: 1 })
    const retainedScroll = await body.evaluate((element) => element.scrollTop)
    const retainedCamera = (await readInspector(page)).camera
    await close.click()
    await expect(inspector).toHaveCount(0)
    await expect(select).toBeFocused()
    await select.press("Enter")
    await expect(inspector).toHaveAttribute("data-selected-id", selected)
    await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeCloseTo(retainedScroll, 0)
    await expect(lastAction).toBeInViewport({ ratio: 1 })
    await expect(select).toBeFocused()
    await select.press("i")
    await expect.poll(() => readerHasVisibleFocus(page)).toBe(true)
    await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeCloseTo(retainedScroll, 0)
    await expect.poll(async () => (await readInspector(page)).camera).toEqual(retainedCamera)
    const reopened = await capture("reopened-reading")

    // Effective width, including the global sidebar, determines exclusive reading.
    // Hiding the map must not overwrite the stored camera or its world coordinates.
    await page.setViewportSize({ width: 1024, height: 600 })
    await expect(explorer).toHaveAttribute("data-contained", "true")
    await expect(explorer).toHaveAttribute("data-reading-layout", "exclusive")
    await expect(explorer.locator(".atv-map-area")).toBeHidden()
    await expect(explorer.locator(".atv-map-area")).toHaveAttribute("inert", "")
    const returnToMap = inspector.getByRole("button", { name: "Voltar ao mapa", exact: true })
    await expect(returnToMap).toBeInViewport({ ratio: 1 })
    await expect(lastAction).toBeInViewport({ ratio: 1 })
    await lastAction.click({ trial: true })
    await expect.poll(async () => (await readInspector(page)).camera).toEqual(reopened.camera)
    const resized = await capture("exclusive-1024")
    expect(resized.positions).toEqual(beforePan.positions)
    await returnToMap.click()
    await expect(inspector).toHaveCount(0)
    await expect(explorer.locator(".atv-map-area")).toBeVisible()
    await expect(explorer.locator(".atv-map-area")).not.toHaveAttribute("inert", "")
    await expect(select).toHaveAttribute("aria-pressed", "true")
    // The object is exposed beside the dock despite being outside reveal's
    // conservative rectangle. Return to that button without moving the camera.
    await expect(select).toBeFocused()
    await expect(select).toBeInViewport({ ratio: 1 })
    await expect.poll(() => mapObjectExposed(select)).toBe(true)
    await expect.poll(() => readMapCamera(viewport)).toEqual(reopened.camera)
    const next = explorer.locator(`.atv-map-positioned-node article[data-node-id="${ATLAS_CORPUS_ANCHOR}"] button.atv-node-select`)
    await next.focus()
    await expect(next).toBeInViewport({ ratio: 1 })
    await page.keyboard.press("Space")
    await expect(inspector).toHaveAttribute("data-selected-id", ATLAS_CORPUS_ANCHOR)
    await expect(next).toHaveAttribute("aria-pressed", "true")
    await expect(inspector.locator(".atv-inspector-heading h2")).toBeFocused()
    await expect(inspector.locator(".atv-inspector-heading h2")).toBeInViewport({ ratio: 1 })
    const nextCamera = await readMapCamera(viewport)
    await close.click()
    await expect(inspector).toHaveCount(0)
    await expect(next).toBeFocused()
    await expect(next).toBeInViewport({ ratio: 1 })
    await expect.poll(() => mapObjectExposed(next)).toBe(true)
    const returnedCamera = await readMapCamera(viewport)
    expect(returnedCamera.k).toBe(nextCamera.k)
    expect({ top: returnedCamera.nativeTop, left: returnedCamera.nativeLeft }).toEqual({ top: 0, left: 0 })
    const returnedPositions = await explorer.locator(".atv-map-positioned-node").evaluateAll((nodes) =>
      nodes.map((element) => {
        const node = element as HTMLElement
        return { id: node.dataset.layoutNode, x: parseFloat(node.style.left), y: parseFloat(node.style.top), width: parseFloat(node.style.width) }
      }),
    )
    expect(returnedPositions).toEqual(beforePan.positions)
    // The second opener may be occluded by a dock that returns with the Map.
    // A minimal camera pan is allowed only to expose it, never a zoom or relayout.
    await testInfo.attach("atlas-inspector-return-camera.json", {
      contentType: "application/json",
      body: JSON.stringify({ before: nextCamera, after: returnedCamera }, null, 2),
    })
    const returnedImage = testInfo.outputPath("atlas-v2-inspector-return-exposed-1024.png")
    await page.screenshot({ path: returnedImage, animations: "disabled" })
    await testInfo.attach("atlas-v2-inspector-return-exposed-1024.png", { path: returnedImage, contentType: "image/png" })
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
        schemaVersion: 2,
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
    const viewport = explorer?.querySelector<HTMLElement>(".atv-canvas-scroll")
    const world = explorer?.querySelector<HTMLElement>(".atv-canvas")
    const inspector = explorer?.querySelector<HTMLElement>('[data-atlas-v2="inspector"]')
    const header = inspector?.querySelector<HTMLElement>(".atv-inspector-top")
    const heading = inspector?.querySelector<HTMLElement>(".atv-inspector-heading")
    const tabs = inspector?.querySelector<HTMLElement>(".atv-inspector-tabs")
    const actions = inspector?.querySelector<HTMLElement>(".atv-inspector-actions")
    const body = inspector?.querySelector<HTMLElement>(".atv-inspector-body")
    if (!main || !workspace || !bar || !explorer || !map || !viewport || !world || !inspector || !header || !heading || !tabs || !actions || !body)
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
      readingLayout: explorer.dataset.readingLayout,
      main: { ...rect(main), scrollTop: main.scrollTop, clientHeight: main.clientHeight, scrollHeight: main.scrollHeight },
      bar: rect(bar),
      map: rect(map),
      camera: { x: Number(viewport.dataset.cameraX), y: Number(viewport.dataset.cameraY), k: Number(viewport.dataset.cameraK), nativeTop: viewport.scrollTop, nativeLeft: viewport.scrollLeft },
      world: [...world.querySelectorAll<HTMLElement>(".atv-map-positioned-node")].map((node) => ({
        id: node.dataset.layoutNode,
        x: parseFloat(node.style.left),
        y: parseFloat(node.style.top),
        width: node.offsetWidth,
        height: node.querySelector<HTMLElement>("article")!.offsetHeight,
      })),
      positions: [...world.querySelectorAll<HTMLElement>(".atv-map-positioned-node")].map((node) => ({
        id: node.dataset.layoutNode,
        x: parseFloat(node.style.left),
        y: parseFloat(node.style.top),
        width: parseFloat(node.style.width),
      })),
      inspector: rect(inspector),
      header: rect(header),
      heading: rect(heading),
      tabs: rect(tabs),
      actions: rect(actions),
      body: { ...rect(body), scrollTop: body.scrollTop, clientHeight: body.clientHeight, scrollHeight: body.scrollHeight },
    }
  })
}


async function readerHasVisibleFocus(page: Page) {
  return page.locator('[data-atlas-v2="inspector"]').evaluate((reader) => {
    const active = document.activeElement
    if (!(active instanceof HTMLElement) || !reader.contains(active)) return false
    const body = active.closest<HTMLElement>(".atv-inspector-body")
    const clip = (body ?? reader).getBoundingClientRect()
    const bounds = active.getBoundingClientRect()
    const hit = document.elementFromPoint((bounds.left + bounds.right) / 2, (bounds.top + bounds.bottom) / 2)
    return bounds.width > 0 && bounds.height > 0
      && bounds.top >= Math.max(0, clip.top) - 1
      && bounds.bottom <= Math.min(innerHeight, clip.bottom) + 1
      && !!hit && active.contains(hit)
  })
}

async function mapObjectExposed(button: Locator) {
  return button.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const x = (box.left + box.right) / 2
    const y = (box.top + box.bottom) / 2
    return ([[x, y], [box.left + 2, y], [box.right - 2, y], [x, box.top + 2], [x, box.bottom - 2]] as const)
      .every(([x, y]) => element.contains(document.elementFromPoint(x, y)))
  })
}

async function readMapCamera(viewport: Locator) {
  return viewport.evaluate(async (element) => {
    // Include queued focus/resize work in the observation; never repair the map.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    const map = element as HTMLElement
    return {
      x: Number(map.dataset.cameraX), y: Number(map.dataset.cameraY), k: Number(map.dataset.cameraK),
      nativeTop: map.scrollTop, nativeLeft: map.scrollLeft,
    }
  })
}

for (const width of [1440, 390] as const) {
  test(`Atlas distinguishes purpose and exposes code before source metadata at ${width} @production-channel`, async ({
    page, context,
  }, testInfo) => {
    if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
    expect(testInfo.config.metadata.bundle).toBe("production")
    const height = 900
    await page.setViewportSize({ width, height })
    await context.grantPermissions(["clipboard-read", "clipboard-write"])
    const fixture = await setupSyntheticAtlas(page, "light")
    const h = createCaptureHarness(page, testInfo, fixture, { width, height, theme: "light" })
    let completed = false
    try {
      await h.go("explore", { object: SYNTHETIC.anchor, target: SYNTHETIC.component })
      const explorer = h.surface("explorer")
      const inspector = h.surface("inspector")
      await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
      const body = inspector.locator(".atv-inspector-body")
      const purpose = inspector.locator('[data-reader-section="purpose"]')
      const sourceAction = purpose.getByRole("button", { name: `Abrir fonte: ${SYNTHETIC.anchor}`, exact: true })
      await expect(purpose).toContainText("Esta leitura não retornou uma declaração de finalidade")
      await expect(purpose).not.toContainText("A fonte deste fato não registra autoridade")
      await expect(sourceAction).toBeEnabled()
      await expect(purpose).toContainText("Examine a referência de código registrada.")
      await expect(purpose.locator(":scope > p")).toBeInViewport({ ratio: 1 })
      const relationCoverage = inspector.locator('.atv-object-relations > [data-atlas-relation-coverage="partial"]')
      await expect(relationCoverage).toContainText("Relações desta leitura")
      await expect(relationCoverage).toContainText("Outras dependências podem não aparecer")
      await expect(inspector.locator(".atv-object-relations > details")).toHaveJSProperty("open", false)
      await expect(relationCoverage).toBeVisible()
      await h.firstReading("object-purpose-first", purpose.locator(":scope > p"))
      await h.capture("object-reader-initial", inspector)
      if (width === 390) {
        await expect(explorer).toHaveAttribute("data-reading-layout", "exclusive")
        await expect(explorer.locator(".atv-map-area")).toBeHidden()
        await expect(explorer.locator(".atv-map-area")).toHaveAttribute("inert", "")
        await expect(inspector.getByRole("button", { name: "Voltar ao mapa", exact: true })).toBeInViewport({ ratio: 1 })
      }
      const identity = inspector.locator("details[data-object-identity]")
      await identity.locator("summary").focus()
      await page.keyboard.press("Enter")
      await expect(identity.locator("code")).toHaveText(SYNTHETIC.anchor)
      await expect(identity.locator("code")).toBeVisible()
      await identity.getByRole("button", { name: "Copiar Caminho completo", exact: true }).focus()
      await page.keyboard.press("Enter")
      await expect(identity.getByRole("status")).toHaveText("Copiado")
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(SYNTHETIC.anchor)
      h.identities({ object: SYNTHETIC.anchor, target: SYNTHETIC.component, scope: SYNTHETIC.scope })
      await identity.locator("summary").press("Enter")

      if (width === 390) {
        await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
        await expect(inspector).toHaveCount(0)
      }
      await explorer.getByRole("group", { name: "Apresentação", exact: true })
        .getByRole("button", { name: "Lista", exact: true }).click()
      await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-presentation", "list")
      await expect(explorer).toHaveAttribute("data-contained", "true")
      const inside = explorer.getByRole("region", { name: "Dentro deste escopo", exact: true })
      await expect(inside.locator("article[data-node-id]")).toHaveCount(3)
      for (const id of [SYNTHETIC.anchor, SYNTHETIC.component, `${SYNTHETIC.scope}/v2`]) {
        const title = inside.locator(`article[data-node-id="${id}"] .atv-node-title strong`)
        await expect(title).toBeVisible()
        await expect.poll(() => title.evaluate((element) => {
          const row = element.closest<HTMLElement>("article")!
          const column = row.parentElement!
          const style = getComputedStyle(column)
          const available = column.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
          return {
            fullWidth: row.getBoundingClientRect().width >= available - 1,
            readableType: parseFloat(getComputedStyle(element).fontSize) >= 16,
            unclippedTitle: element.scrollWidth <= element.clientWidth + 1,
          }
        })).toEqual({ fullWidth: true, readableType: true, unclippedTitle: true })
      }
      await expect.poll(() => explorer.locator(".atv-canvas").evaluate((canvas) => {
        const sections = [...canvas.children].filter((element): element is HTMLElement =>
          element instanceof HTMLElement && element.matches(".atv-scope-boundary, .atv-lane"),
        )
        const bounds = sections.map((section) => {
          const rows = [...section.querySelectorAll<HTMLElement>("article[data-node-id]")]
            .map((row) => row.getBoundingClientRect())
          return {
            top: section.getBoundingClientRect().top,
            bottom: Math.max(section.getBoundingClientRect().bottom, ...rows.map((row) => row.bottom)),
            rowsSeparate: rows.every((row, index) => index === 0 || row.top >= rows[index - 1].bottom - 1),
          }
        })
        return {
          rowsSeparate: bounds.every((section) => section.rowsSeparate),
          sectionsSeparate: bounds.every((section, index) => index === 0 || section.top >= bounds[index - 1].bottom - 1),
        }
      }), { message: "List rows and the following section heading have separate vertical bounds" })
        .toEqual({ rowsSeparate: true, sectionsSeparate: true })
      await expect(inside.locator(`article[data-node-id="${SYNTHETIC.component}"]`))
        .toContainText("O Atlas conecta o mapa de código às fontes de conhecimento e às decisões.")
      const listCoverage = explorer.locator('.atv-map-footer > [data-atlas-relation-coverage="partial"]')
      await expect(listCoverage).toContainText("Cobertura parcial")
      await expect(listCoverage).toBeInViewport({ ratio: 1 })
      await h.capture("compact-comparative-list", explorer)

      if (width === 390) {
        await inside.locator(`article[data-node-id="${SYNTHETIC.anchor}"] .atv-node-select`).click()
        await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
      }
      await sourceAction.scrollIntoViewIfNeeded()
      await expect(sourceAction).toBeInViewport({ ratio: 1 })
      const sourceOriginScroll = await body.evaluate((element) => element.scrollTop)
      await sourceAction.click()
      const reader = h.surface("source-reader")
      await expect(reader.getByRole("heading", { name: "atlas-route.ts", exact: true })).toBeInViewport({ ratio: 1 })
      await reader.getByRole("button", { name: "Ler arquivo atual", exact: true }).click()
      const code = reader.locator("pre.atw-code")
      await expect(code).toContainText("CURRENT SYNTHETIC WORKING-TREE CONTENT")
      await expect(code).toBeInViewport({ ratio: 1 })
      await expect(reader.locator("[data-current-file-note]")).toContainText("não comprova a revisão registrada")
      const sourceIdentity = reader.locator("details[data-source-identity]")
      await expect(sourceIdentity).toHaveJSProperty("open", false)
      await expect.poll(() => code.evaluate((element) => {
        const body = element.closest<HTMLElement>(".atw-panel-body")!
        return element.getBoundingClientRect().width >= body.clientWidth * 0.85
      })).toBe(true)
      if (width === 1440) {
        await expect.poll(() => h.workspace.locator(".atw-inspector").evaluate((element) => element.getBoundingClientRect().width))
          .toBeGreaterThanOrEqual(560)
      }
      await h.firstReading("source-code-first", code)
      await h.capture("source-code-first", reader)
      await sourceIdentity.locator("summary").focus()
      await page.keyboard.press("Enter")
      await expect(reader.locator("code[data-source-path]")).toBeVisible()
      await expect(sourceIdentity.locator("code").filter({ hasText: SYNTHETIC.head })).toHaveText(SYNTHETIC.head)
      await expect(sourceIdentity.locator("code").filter({ hasText: SYNTHETIC.manifest })).toHaveText(SYNTHETIC.manifest)
      h.identities({ sourcePath: SYNTHETIC.anchor, sourceRevision: SYNTHETIC.head, sourceKind: "code", target: SYNTHETIC.component })
      await h.capture("source-full-identity", reader)
      expect(fixture.files).toEqual([SYNTHETIC.anchor])
      await sourceIdentity.locator("summary").press("Enter")
      await h.closePanel()
      await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
      await expect(sourceAction).toBeFocused()
      await expect(sourceAction).toBeInViewport({ ratio: 1 })
      await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeCloseTo(sourceOriginScroll, 0)
      const tabs = inspector.getByRole("group", { name: "Detalhes do objeto", exact: true })
      const sourcesTab = tabs.getByRole("button", { name: "Fontes", exact: true })
      await sourcesTab.click()
      await expect(sourcesTab).toHaveAttribute("aria-pressed", "true")
      const tabSource = inspector.locator('[data-reader-section="sources"]')
        .getByRole("button", { name: `Abrir fonte: ${SYNTHETIC.anchor}`, exact: true })
      await tabSource.scrollIntoViewIfNeeded()
      const tabOriginScroll = await body.evaluate((element) => element.scrollTop)
      await tabSource.click()
      await expect(reader.getByRole("heading", { name: "atlas-route.ts", exact: true })).toBeVisible()
      await h.closePanel()
      await expect(sourcesTab).toHaveAttribute("aria-pressed", "true")
      await expect(tabSource).toBeFocused()
      await expect(tabSource).toBeInViewport({ ratio: 1 })
      await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeCloseTo(tabOriginScroll, 0)
      await h.capture("source-return-retained", inspector, { preserveViewport: true })

      // Ownership is a navigation detour; returning restores the same list,
      // object, preparation target and object-reader position.
      await tabs.getByRole("button", { name: "Resumo", exact: true }).click()
      const ownershipAction = inspector.getByRole("button", { name: "Ler responsabilidades", exact: true })
      await ownershipAction.scrollIntoViewIfNeeded()
      await expect(ownershipAction).toBeInViewport({ ratio: 1 })
      const ownershipScroll = await body.evaluate((element) => element.scrollTop)
      const listScroll = await explorer.locator(".atv-canvas-scroll").evaluate((element) => element.scrollTop)
      await ownershipAction.click()
      const ownership = h.surface("ownership-document")
      await expect(ownership).toHaveAttribute("data-scope-id", SYNTHETIC.anchor)
      await expect(ownership.getByText("A navegação preserva escopo, seleção e leitura como identidades independentes.", { exact: true })).toBeVisible()
      await ownership.getByRole("button", { name: "Voltar à exploração", exact: true }).click()
      await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
      await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-presentation", "list")
      await expect(tabs.getByRole("button", { name: "Resumo", exact: true })).toHaveAttribute("aria-pressed", "true")
      await expect(ownershipAction).toBeFocused()
      await expect(ownershipAction).toBeInViewport({ ratio: 1 })
      await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeCloseTo(ownershipScroll, 0)
      await expect.poll(() => explorer.locator(".atv-canvas-scroll").evaluate((element) => element.scrollTop)).toBeCloseTo(listScroll, 0)
      h.identities({ object: SYNTHETIC.anchor, target: SYNTHETIC.component, scope: SYNTHETIC.scope })
      if (width === 390) {
        await expect(inspector.getByRole("button", { name: "Voltar à lista", exact: true })).toBeInViewport({ ratio: 1 })
      }
      await h.capture("ownership-return-retained", inspector, { preserveViewport: true })
      h.healthy(["object-reader-initial", "compact-comparative-list", "source-code-first", "source-full-identity", "source-return-retained", "ownership-return-retained"])
      completed = true
    } finally {
      try {
        await h.finish(completed)
      } finally {
        await page.close()
        await fixture.dispose()
      }
    }
  })
}

