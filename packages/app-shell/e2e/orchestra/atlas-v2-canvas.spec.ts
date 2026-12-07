import { createHash } from "node:crypto"
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test"
import { SYNTHETIC, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness, type CaptureHarness, type VisualVariant } from "./atlas-v2-capture.helpers"

// These journeys exercise the real production Map over the existing declared
// synthetic corpus. Captures never move the camera, focus, or scroll the page.
test.use({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  locale: "pt-BR",
  contextOptions: { reducedMotion: "reduce" },
})

const standard = { width: 1440, height: 900, theme: "light" as const }
const relationId = JSON.stringify(["depends-on", SYNTHETIC.component, SYNTHETIC.anchor])

for (const variant of [standard, { width: 1024, height: 900, theme: "dark" as const }]) {
  test(`Atlas canvas gives its initial dependency map usable space at ${variant.width} ${variant.theme} @production-channel`, async ({ page }, info) => {
    await canvasJourney(page, info, variant, async (h) => {
      const explorer = h.surface("explorer")
      await expect(h.surface("inspector")).toHaveCount(0)
      await expect(explorer.locator("svg.atv-connectors g[data-relation-id]")).toHaveCount(3)
      await captureCanvas(h, info, "initial")
      await expect.poll(async () => {
        const scene = await observeCanvas(page)
        return {
          beginsNearContext: scene.viewport.top <= 300,
          ownsUsefulHeight: scene.viewport.height >= variant.height * 0.55,
          readableScale: scene.camera.k >= 1,
          readableObject: scene.nodes.some((node) => node.complete && node.readable),
          nativeScroll: scene.nativeScroll,
          documentFits: scene.document.width <= variant.width + 1,
        }
      }).toEqual({
        beginsNearContext: true,
        ownsUsefulHeight: true,
        readableScale: true,
        readableObject: true,
        nativeScroll: { x: 0, y: 0 },
        documentFits: true,
      })
      await expect.poll(() => edgeViolations(page), {
        message: "Dependency edges meet their actual measured ports, retain routing space, and never cross card interiors",
      }).toEqual([])
      await node(explorer, SYNTHETIC.anchor).locator(".atv-node-select").focus()
      await page.keyboard.press("Enter")
      await expect(node(explorer, SYNTHETIC.anchor).locator(".atv-node-select")).toHaveAttribute("aria-pressed", "true")
      await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
      await expect(h.surface("inspector").getByRole("heading", { name: "atlas-route.ts", exact: true })).toBeInViewport({ ratio: 1 })
      await captureCanvas(h, info, "object-reading")
    })
  })
}

test("Atlas canvas pans and zooms around the pointer, frames the graph and restores readable scale @production-channel", async ({ page }, info) => {
  await canvasJourney(page, info, standard, async (h) => {
    const initial = await observeCanvas(page)
    const point = await blankPoint(h.surface("explorer"))
    await page.mouse.move(point.x, point.y)
    await page.mouse.down()
    await page.mouse.move(point.x + 96, point.y + 54, { steps: 5 })
    await page.mouse.up()
    await expect.poll(async () => {
      const scene = await observeCanvas(page)
      return Math.max(Math.abs(scene.camera.x - initial.camera.x - 96), Math.abs(scene.camera.y - initial.camera.y - 54))
    }, { message: "Dragging blank canvas moves the camera by the actual pointer displacement" }).toBeLessThanOrEqual(1)
    const dragged = await observeCanvas(page)
    expect(dragged.layout).toEqual(initial.layout)
    expect(dragged.nodes[0].screen.left - initial.nodes[0].screen.left).toBeCloseTo(96, 0)
    expect(dragged.nodes[0].screen.top - initial.nodes[0].screen.top).toBeCloseTo(54, 0)
    expect(dragged.document).toEqual(initial.document)
    expect(dragged.nativeScroll).toEqual({ x: 0, y: 0 })
    expect(cameraDistance(dragged.transform, dragged.camera)).toBeLessThanOrEqual(0.01)
    await captureCanvas(h, info, "panned")

    await page.mouse.move(point.x, point.y)
    await page.mouse.wheel(52, 81)
    await expect.poll(async () => {
      const scene = await observeCanvas(page)
      return Math.max(Math.abs(scene.camera.x - dragged.camera.x + 52), Math.abs(scene.camera.y - dragged.camera.y + 81))
    }, { message: "Trackpad scrolling pans the world rather than the enclosing document" }).toBeLessThanOrEqual(1)
    const beforeZoom = await observeCanvas(page)
    const anchor = {
      x: (point.x - beforeZoom.viewport.left - beforeZoom.camera.x) / beforeZoom.camera.k,
      y: (point.y - beforeZoom.viewport.top - beforeZoom.camera.y) / beforeZoom.camera.k,
    }
    await page.keyboard.down("Control")
    await page.mouse.wheel(0, -120)
    await page.keyboard.up("Control")
    await expect.poll(async () => (await observeCanvas(page)).camera.k).toBeGreaterThan(beforeZoom.camera.k)
    const zoomed = await observeCanvas(page)
    expect(Math.abs((point.x - zoomed.viewport.left - zoomed.camera.x) / zoomed.camera.k - anchor.x)).toBeLessThanOrEqual(1)
    expect(Math.abs((point.y - zoomed.viewport.top - zoomed.camera.y) / zoomed.camera.k - anchor.y)).toBeLessThanOrEqual(1)
    expect(zoomed.document).toEqual(initial.document)
    expect(zoomed.nativeScroll).toEqual({ x: 0, y: 0 })
    expect(zoomed.layout).toEqual(initial.layout)
    await captureCanvas(h, info, "pointer-zoom")

    await h.surface("explorer").getByRole("button", { name: "Ajustar mapa à tela", exact: true }).click()
    await expect.poll(async () => (await observeCanvas(page)).nodes.every((node) => node.complete), {
      message: "Explicit overview contains the graph; it does not claim that reduced text is a reading size",
    }).toBe(true)
    await captureCanvas(h, info, "graph-overview")
    const overview = await observeCanvas(page)
    if (overview.camera.k < 1) {
      await h.surface("explorer").getByRole("button", { name: "Voltar à leitura", exact: true }).click()
    }
    await expect.poll(async () => (await observeCanvas(page)).camera.k).toBeGreaterThanOrEqual(1)
    await expect.poll(async () => (await observeCanvas(page)).nodes.some((node) => node.complete && node.readable)).toBe(true)
    await captureCanvas(h, info, "reading-recovered")
  })
})

test("Atlas canvas keeps world coordinates stable through selection, inspection and resize @production-channel", async ({ page }, info) => {
  await canvasJourney(page, info, standard, async (h) => {
    const explorer = h.surface("explorer")
    const original = await observeCanvas(page)
    const selected = node(explorer, SYNTHETIC.component)
    await selected.locator(".atv-node-select").focus()
    const focused = await observeCanvas(page)
    await page.keyboard.press("Enter")
    await expect(selected.locator(".atv-node-select")).toHaveAttribute("aria-pressed", "true")
    await expect.poll(async () => (await observeCanvas(page)).camera.k).toBe(focused.camera.k)
    await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", SYNTHETIC.component)
    await expect(h.surface("inspector").getByRole("heading", { name: "atlas.tsx", exact: true })).toBeInViewport({ ratio: 1 })
    expect((await observeCanvas(page)).layout).toEqual(original.layout)
    await captureCanvas(h, info, "stable-open")
    await page.setViewportSize({ width: 1024, height: 900 })
    await expect(explorer).toHaveAttribute("data-reading-layout", "exclusive")
    await expect(explorer.locator(".atv-map-area")).toBeHidden()
    await expect(explorer.locator(".atv-map-area")).toHaveAttribute("inert", "")
    await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", SYNTHETIC.component)
    await expect(h.surface("inspector").getByRole("button", { name: "Fechar detalhes do objeto", exact: true })).toBeInViewport({ ratio: 1 })
    await captureCanvas(h, info, "stable-resized")
    await h.surface("inspector").getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
    await expect(h.surface("inspector")).toHaveCount(0)
    await expect(selected.locator(".atv-node-select")).toBeFocused()
    await expect.poll(async () => (await observeCanvas(page)).nodes.find((node) => node.id === SYNTHETIC.component)?.readable).toBe(true)
    expect((await observeCanvas(page)).layout).toEqual(original.layout)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect.poll(async () => (await observeCanvas(page)).viewport.width).toBeCloseTo(original.viewport.width, 0)
    expect((await observeCanvas(page)).layout).toEqual(original.layout)
    await captureCanvas(h, info, "stable-returned")
    const scopeDetails = h.workspace.locator(".atw-map-scope-info")
    await scopeDetails.locator(":scope > summary").click()
    await scopeDetails.getByRole("button", { name: "Inspecionar atlas", exact: true }).click()
    await expect(scopeDetails).not.toHaveAttribute("open", "")
    await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", SYNTHETIC.scope)
    await h.surface("inspector").getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
    await expect(h.surface("inspector")).toHaveCount(0)
    await expect(explorer.locator(".atv-canvas-scroll")).toBeFocused()
    expect((await observeCanvas(page)).layout).toEqual(original.layout)
  })
})

test("Atlas canvas restores dense-scope camera, page and detail after entering a directory @production-channel", async ({ page }, info) => {
  await canvasJourney(page, info, standard, async (h) => {
    const explorer = h.surface("explorer")
    const pagination = explorer.locator('.atv-map-pagination > [data-map-pagination="inside"]')
    await expect(pagination).toContainText("1–36 de 71")
    await captureCanvas(h, info, "dense-initial")
    const initial = await observeCanvas(page)
    expect(initial.camera.k, "Dense scopes retain nominal reading size").toBeGreaterThanOrEqual(1)
    expect(initial.nodes.filter((node) => node.complete && node.readable).length).toBeGreaterThanOrEqual(1)
    await pagination.getByRole("button", { name: "Próxima página", exact: true }).click()
    await expect(pagination).toContainText("37–71 de 71")
    await expect.poll(async () => (await observeCanvas(page)).nodes.filter((node) => node.id.startsWith(`${SYNTHETIC.scope}/`)).length).toBe(35)
    await explorer.locator("details.atv-map-options > summary").click()
    await explorer.getByRole("combobox", { name: "Detalhe do mapa", exact: true }).selectOption("detail")
    await explorer.getByRole("combobox", { name: "Detalhe do mapa", exact: true }).press("Escape")
    await expect(explorer).toHaveAttribute("data-detail-level", "detail")
    const branch = `${SYNTHETIC.scope}/zz-map-reading-67`
    const select = node(explorer, branch).locator(".atv-node-select")
    await select.focus()
    await page.keyboard.press("Space")
    await expect(select).toHaveAttribute("aria-pressed", "true")
    await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", branch)
    await explorer.getByRole("button", { name: "Mostrar seleção", exact: true }).click()
    await expect.poll(async () => {
      const scene = await observeCanvas(page)
      const chosen = scene.nodes.find((node) => node.id === branch)
      return scene.camera.k >= 1 && chosen?.complete && chosen.readable
    }).toBe(true)
    const before = await observeCanvas(page)
    await captureCanvas(h, info, "dense-before-drill")
    await h.surface("inspector").getByRole("button", { name: "Entrar no escopo", exact: true }).click()
    await expect(h.workspace.locator(".atw-map-scope").getByRole("heading", { name: "zz-map-reading-67", exact: true, level: 1 })).toBeVisible()
    await expect(node(explorer, `${branch}/index.ts`).locator(".atv-node-select")).toBeEnabled()
    await expect(explorer.locator('.atv-canvas-scroll[data-ready="true"]')).toBeVisible()
    h.identities({ scope: branch, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
    await explorer.locator("details.atv-map-options > summary").click()
    await explorer.getByRole("combobox", { name: "Detalhe do mapa", exact: true }).selectOption("overview")
    await explorer.getByRole("combobox", { name: "Detalhe do mapa", exact: true }).press("Escape")
    await expect(explorer).toHaveAttribute("data-detail-level", "overview")
    await h.workspace.locator(".atw-map-scope").getByRole("button", { name: "Subir um escopo", exact: true }).click()
    await expect(pagination).toContainText("37–71 de 71")
    await expect(explorer).toHaveAttribute("data-detail-level", "detail")
    await expect.poll(async () => (await observeCanvas(page)).layout).toEqual(before.layout)
    await expect.poll(async () => cameraDistance((await observeCanvas(page)).camera, before.camera), {
      message: "Scope return restores the actual camera, not a position inferred from a reordered list",
    }).toBeLessThanOrEqual(1)
    await expect.poll(async () => (await observeCanvas(page)).nodes.find((node) => node.id === branch)?.readable).toBe(true)
    await captureCanvas(h, info, "dense-return")
    h.identities({ scope: SYNTHETIC.scope, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
  }, true)
})

test("Atlas canvas opens a single reader on ordinary keyboard activation and restores phone map focus @production-channel", async ({ page }, info) => {
  await canvasJourney(page, info, { width: 390, height: 900, theme: "light" }, async (h) => {
    const explorer = h.surface("explorer")
    const selected = node(explorer, SYNTHETIC.anchor)
    await selected.locator(".atv-node-select").focus()
    await expect.poll(async () => (await observeCanvas(page)).nodes.find((node) => node.id === SYNTHETIC.anchor)?.readable).toBe(true)
    const before = await observeCanvas(page)
    await captureCanvas(h, info, "mobile-focused")
    await page.keyboard.press("Space")
    await expect(selected.locator(".atv-node-select")).toHaveAttribute("aria-pressed", "true")
    const inspector = h.surface("inspector")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await expect(explorer).toHaveAttribute("data-reading-layout", "exclusive")
    await expect(explorer.locator(".atv-map-area")).toBeHidden()
    await expect(explorer.locator(".atv-map-area")).toHaveAttribute("inert", "")
    const heading = inspector.getByRole("heading", { name: "atlas-route.ts", exact: true })
    await expect(heading).toBeFocused()
    await expect(heading).toBeInViewport({ ratio: 1 })
    await expect(inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true })).toBeInViewport({ ratio: 1 })
    await captureCanvas(h, info, "mobile-inspected")
    await page.keyboard.press("Escape")
    await expect(inspector).toHaveCount(0)
    await expect(selected.locator(".atv-node-select")).toBeFocused()
    await expect.poll(async () => (await observeCanvas(page)).layout).toEqual(before.layout)
    await expect.poll(async () => cameraDistance((await observeCanvas(page)).camera, before.camera)).toBeLessThanOrEqual(1)
    await expect.poll(async () => (await observeCanvas(page)).nodes.find((node) => node.id === SYNTHETIC.anchor)?.readable).toBe(true)
    await captureCanvas(h, info, "mobile-return")
    h.identities({ scope: SYNTHETIC.scope, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
  })
})

test("Atlas canvas frames a selected dependency and preserves its port alignment @production-channel", async ({ page }, info) => {
  await canvasJourney(page, info, standard, async (h) => {
    const explorer = h.surface("explorer")
    const relation = explorer.locator("svg.atv-connectors g[data-relation-id]")
      .and(explorer.getByRole("button", { name: "Inspecionar a relação de atlas.tsx com atlas-route.ts", exact: true }))
    await expect(relation).toHaveAttribute("data-relation-id", relationId)
    await relation.focus()
    await page.keyboard.press("Enter")
    const inspector = h.surface("relation-inspector")
    await expect(inspector).toHaveAttribute("data-selected-relation", relationId)
    await expect(inspector.getByRole("heading", { name: "Detalhes da relação", exact: true })).toBeFocused()
    await expect(inspector.locator(".atv-relation-direction .atv-relation-endpoint code")).toHaveText([
      SYNTHETIC.component, SYNTHETIC.anchor,
    ])
    await expect.poll(async () => (await observeCanvas(page)).nodes
      .filter((node) => node.id === SYNTHETIC.component || node.id === SYNTHETIC.anchor)
      .map((node) => ({ id: node.id, complete: node.complete, readable: node.readable }))).toEqual([
        { id: SYNTHETIC.component, complete: true, readable: true },
        { id: SYNTHETIC.anchor, complete: true, readable: true },
      ].sort((a, b) => a.id.localeCompare(b.id)))
    await expect.poll(() => edgeViolations(page)).toEqual([])
    await captureCanvas(h, info, "relation-inspected")
    const beforeClose = await observeCanvas(page)
    await page.keyboard.press("Escape")
    await expect(inspector).toHaveCount(0)
    // The SVG corridor is supplementary pointer access, outside the Tab order.
    // Closing it returns to the visible map without moving the deliberate camera.
    // The textual Relationships control has its own keyboard-return regression.
    await expect(explorer.locator(".atv-canvas-scroll")).toBeFocused()
    await expect.poll(async () => cameraDistance((await observeCanvas(page)).camera, beforeClose.camera)).toBeLessThanOrEqual(1)
    h.identities({ scope: SYNTHETIC.scope, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
  })
})

async function canvasJourney(
  page: Page,
  info: TestInfo,
  variant: VisualVariant,
  journey: (h: CaptureHarness) => Promise<void>,
  dense = false,
) {
  if (!process.env.CI) throw new Error("Run Atlas canvas journeys through GitHub Actions test-ci, not locally")
  expect(info.config.metadata.bundle).toBe("production")
  await page.setViewportSize({ width: variant.width, height: variant.height })
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  if (dense) {
    const snapshot = denseSnapshot()
    fixture.setSnapshot(snapshot)
    fixture.provenance.snapshotDigest = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex")
    fixture.provenance.declaration += " This scenario adds the same 68 declared directories and child dependency edges as the prior dense Map regression."
  }
  const h = createCaptureHarness(page, info, fixture, variant)
  let completed = false
  try {
    await h.go("explore", { target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
    await expect(h.surface("explorer").locator('.atv-canvas-scroll[data-presentation="map"]')).toHaveAttribute("data-ready", "true")
    await expect(h.surface("explorer").locator(".atv-map-positioned-node[data-layout-node]")).toHaveCount(dense ? 37 : 4)
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await journey(h)
    h.healthy([])
    completed = true
  } finally {
    try { await h.finish(completed) } finally {
      try { await page.close() } finally { await fixture.dispose() }
    }
  }
}

function node(explorer: Locator, id: string) {
  return explorer.locator(`.atv-map-positioned-node article[data-node-id="${id}"]`)
}

function cameraDistance(a: { x: number; y: number; k: number }, b: { x: number; y: number; k: number }) {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.k - b.k))
}

async function blankPoint(explorer: Locator) {
  return explorer.locator(".atv-canvas-scroll").evaluate((viewport) => {
    const area = viewport.getBoundingClientRect()
    const points = [
      { x: area.left + 24, y: area.top + 24 },
      { x: area.left + area.width / 2, y: area.top + 24 },
      { x: area.left + 24, y: area.top + area.height / 2 },
      { x: area.left + area.width / 2, y: area.bottom - 24 },
    ]
    const point = points.find((point) => {
      const hit = document.elementFromPoint(point.x, point.y)
      return !!hit && viewport.contains(hit) && !hit.closest("article, button, a, input, select, [role=button]")
    })
    if (!point) throw new Error("Canvas has no reachable blank-space pan target")
    return point
  })
}

async function observeCanvas(page: Page) {
  return page.evaluate(() => {
    const explorer = document.querySelector<HTMLElement>('[data-atlas-v2="explorer"]')!
    const viewport = explorer.querySelector<HTMLElement>(".atv-canvas-scroll")!
    const world = viewport.querySelector<HTMLElement>(".atv-canvas")!
    const main = explorer.closest<HTMLElement>("main.atw-main")!
    const bounds = (element: Element) => {
      const box = element.getBoundingClientRect()
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height }
    }
    const area = bounds(viewport)
    const within = (box: ReturnType<typeof bounds>) => box.width > 0 && box.height > 0 &&
      box.left >= area.left - 1 && box.right <= area.right + 1 && box.top >= area.top - 1 && box.bottom <= area.bottom + 1
    const matrix = new DOMMatrix(getComputedStyle(world).transform)
    const nodes = [...world.querySelectorAll<HTMLElement>(".atv-map-positioned-node[data-layout-node]")].map((position) => {
      const card = position.querySelector<HTMLElement>("article[data-node-id]")!
      const title = card.querySelector<HTMLElement>(".atv-node-title strong")!
      const range = document.createRange()
      range.selectNodeContents(title)
      const text = [...range.getClientRects()]
      const titleBox = bounds(title)
      const hit = document.elementFromPoint(titleBox.left + titleBox.width / 2, titleBox.top + titleBox.height / 2)
      return {
        id: position.dataset.layoutNode!,
        world: { x: position.offsetLeft, y: position.offsetTop, width: position.offsetWidth, height: card.offsetHeight },
        screen: bounds(card),
        complete: within(bounds(card)),
        readable: text.length > 0 && text.every((box) => within(box)) && title.scrollWidth <= title.clientWidth + 1 && !!hit && card.contains(hit),
      }
    }).sort((a, b) => a.id.localeCompare(b.id))
    return {
      viewport: area,
      camera: { x: Number(viewport.dataset.cameraX), y: Number(viewport.dataset.cameraY), k: Number(viewport.dataset.cameraK) },
      transform: { x: matrix.e, y: matrix.f, k: matrix.a },
      nativeScroll: { x: viewport.scrollLeft, y: viewport.scrollTop },
      document: { x: scrollX, y: scrollY, mainX: main.scrollLeft, mainY: main.scrollTop, width: document.documentElement.scrollWidth },
      nodes,
      layout: nodes.map((node) => ({ id: node.id, ...node.world })),
    }
  })
}

async function edgeViolations(page: Page) {
  return page.evaluate(() => {
    const viewport = document.querySelector<HTMLElement>('[data-atlas-v2="explorer"] .atv-canvas-scroll')!
    const scale = Number(viewport.dataset.cameraK)
    const nodes = [...viewport.querySelectorAll<HTMLElement>(".atv-map-positioned-node article[data-node-id]")]
      .map((card) => ({
        id: card.dataset.nodeId!, box: card.getBoundingClientRect(),
        ports: [...card.querySelectorAll<HTMLElement>(".atv-node-port")].map((port) => ({
          box: port.getBoundingClientRect(), outgoing: port.classList.contains("atv-node-port-out"),
        })),
      }))
    return [...viewport.querySelectorAll<SVGGElement>("svg.atv-connectors g[data-relation-id]")].flatMap((group) => {
      const identity: unknown = JSON.parse(group.dataset.relationId!)
      if (!Array.isArray(identity) || identity[0] !== "depends-on") return ["Non-dependency edge painted on dependency canvas"]
      const from = nodes.find((node) => node.id === identity[1])!
      const to = nodes.find((node) => node.id === identity[2])!
      const line = group.querySelector<SVGPathElement>("path.atv-relation-line")!
      const transform = line.getScreenCTM()!
      const length = line.getTotalLength()
      const point = (distance: number) => {
        const p = line.getPointAtLength(distance)
        return new DOMPoint(p.x, p.y).matrixTransform(transform)
      }
      const start = point(0)
      const end = point(length)
      const violations: string[] = []
      const attached = (point: DOMPoint, node: typeof from, outgoing: boolean) => {
        const box = node.box
        const boundary = Math.min(
          Math.hypot(point.x - box.left, Math.max(box.top - point.y, point.y - box.bottom, 0)),
          Math.hypot(point.x - box.right, Math.max(box.top - point.y, point.y - box.bottom, 0)),
          Math.hypot(point.y - box.top, Math.max(box.left - point.x, point.x - box.right, 0)),
          Math.hypot(point.y - box.bottom, Math.max(box.left - point.x, point.x - box.right, 0)),
        )
        return boundary / scale <= 4 && node.ports.some((port) =>
          (!outgoing || port.outgoing) &&
          Math.hypot(point.x - (port.box.left + port.box.width / 2), point.y - (port.box.top + port.box.height / 2)) / scale <= 4)
      }
      if (!attached(start, from, true)) violations.push(`Source port misaligned: ${group.dataset.relationId}`)
      if (!attached(end, to, false)) violations.push(`Target port misaligned: ${group.dataset.relationId}`)
      const gap = Math.max(to.box.left - from.box.right, from.box.left - to.box.right,
        to.box.top - from.box.bottom, from.box.top - to.box.bottom, 0)
      if (from.id !== to.id && gap / scale < 79)
        violations.push(`Dependency gutter below 80 world pixels: ${group.dataset.relationId}`)
      const crossed = new Set<string>()
      for (let distance = 0; distance <= length; distance += 2) {
        const sample = point(distance)
        for (const node of nodes) {
          if (crossed.has(node.id)) continue
          if (sample.x > node.box.left + 2 * scale && sample.x < node.box.right - 2 * scale && sample.y > node.box.top + 2 * scale && sample.y < node.box.bottom - 2 * scale)
            crossed.add(node.id)
        }
      }
      return [...violations, ...[...crossed].map((id) => `Dependency crosses card ${id}: ${group.dataset.relationId}`)]
    })
  })
}

async function captureCanvas(h: CaptureHarness, info: TestInfo, phase: string) {
  const name = `atlas-v2-canvas-${phase}-${h.page.viewportSize()!.width}-${h.variant.theme}`
  const path = info.outputPath(`${name}.png`)
  const geometry = await observeCanvas(h.page)
  const bytes = await h.page.screenshot({ path, fullPage: false, animations: "disabled" })
  await info.attach(`${name}.png`, { path, contentType: "image/png" })
  await info.attach(`${name}.json`, {
    contentType: "application/json",
    body: JSON.stringify({
      schemaVersion: 1, purpose: "Canvas camera, graph legibility and interaction evidence; no owner visual acceptance claim.",
      provenance: h.fixture.provenance, adjustedByCapture: false, url: h.page.url(),
      sha256: createHash("sha256").update(bytes).digest("hex"), geometry,
    }, null, 2),
  })
}

function denseSnapshot() {
  const catalog = syntheticSnapshot.catalog
  if (!catalog) throw new Error("Dense canvas scenario requires the declared synthetic catalog")
  const branches = Array.from({ length: 68 }, (_, index) => {
    const label = `zz-map-reading-${String(index + 1).padStart(2, "0")}`
    return { id: `${SYNTHETIC.scope}/${label}`, label }
  })
  const nodes = branches.flatMap((branch) => [
    { id: branch.id, path: branch.id, label: branch.label, parentId: SYNTHETIC.scope, kind: "directory" as const, tracked: true, indexed: false, dependencyId: null, territoryIndex: 0 },
    { id: `${branch.id}/index.ts`, path: `${branch.id}/index.ts`, label: "index.ts", parentId: branch.id, kind: "file" as const, tracked: true, indexed: true, dependencyId: `${branch.id}/index.ts`, territoryIndex: 0 },
  ])
  return {
    ...syntheticSnapshot,
    catalog: {
      ...catalog,
      nodes: [...catalog.nodes, ...nodes],
      edges: [...catalog.edges,
        ...nodes.map((node) => ({ from: node.parentId, to: node.id, relation: "contains" as const, source: "git-index" as const })),
        ...branches.map((branch) => ({ from: `${branch.id}/index.ts`, to: SYNTHETIC.anchor, relation: "depends-on" as const, source: "code-index" as const })),
      ],
      coverage: { ...catalog.coverage, extraction: {
        ...catalog.coverage.extraction,
        trackedFiles: (catalog.coverage.extraction.trackedFiles ?? 0) + branches.length,
        indexedFiles: (catalog.coverage.extraction.indexedFiles ?? 0) + branches.length,
      } },
    },
    children: { ...syntheticSnapshot.children,
      [SYNTHETIC.scope]: [...(syntheticSnapshot.children[SYNTHETIC.scope] ?? []), ...branches.map((branch) => branch.label)],
      ...Object.fromEntries(branches.map((branch) => [branch.id, ["index.ts"]])),
    },
    dependents: { ...syntheticSnapshot.dependents,
      [SYNTHETIC.anchor]: [...(syntheticSnapshot.dependents[SYNTHETIC.anchor] ?? []), ...branches.map((branch) => `${branch.id}/index.ts`)],
    },
    dependentCount: { ...syntheticSnapshot.dependentCount,
      [SYNTHETIC.anchor]: (syntheticSnapshot.dependentCount[SYNTHETIC.anchor] ?? 0) + branches.length,
    },
  }
}
