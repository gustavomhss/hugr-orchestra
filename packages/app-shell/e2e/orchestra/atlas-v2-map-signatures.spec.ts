import { createHash } from "node:crypto"
import { expect, test, type Page } from "@playwright/test"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"
import { SYNTHETIC, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"

test.use({ deviceScaleFactor: 1, locale: "pt-BR", contextOptions: { reducedMotion: "reduce" } })

// These are declared synthetic files, including valid extensionless filenames.
// Twelve origins exhaust the finite palette without copying the product's ID hash.
const scope = `${SYNTHETIC.scope}/wire-signatures`
const origins = Array.from({ length: 12 }, (_, index) => `${scope}/source-${index}`)
const targets = [`${scope}/sink-a`, `${scope}/sink-b`]
const ids = [...origins, ...targets]
const edges = [
  ...origins.map((from) => ({ from, to: targets[0] })),
  { from: origins[0], to: targets[1] },
  { from: origins[0], to: origins[1] },
  { from: origins[1], to: origins[2] },
  { from: origins[2], to: origins[0] },
  { from: origins[0], to: origins[2] },
].map((edge) => ({ ...edge, relation: "depends-on" as const, source: "code-index" as const }))
const selectedId = JSON.stringify(["depends-on", origins[0], targets[0]])

for (const theme of ["light", "dark"] as const) {
  test(`Atlas Map preserves origin signatures through inspection and dashed-gap clicks in ${theme} @production-channel`, async ({ page }, info) => {
    if (!process.env.CI) throw new Error("Run Atlas signature checks through GitHub Actions test-ci, not locally")
    expect(info.config.metadata.bundle).toBe("production")
    const variant = { width: 1440, height: 900, theme }
    await page.setViewportSize({ width: variant.width, height: variant.height })
    const fixture = await setupSyntheticAtlas(page, theme)
    const snapshot = signatureSnapshot()
    fixture.setSnapshot(snapshot)
    fixture.provenance.snapshotDigest = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex")
    fixture.provenance.declaration += " Twelve declared synthetic source files depend on sink-a; source-0 also depends on sink-b, and source-0/source-1/source-2 form a reciprocal cycle. This fixture exercises visible-origin signatures, not native index coverage."
    const h = createCaptureHarness(page, info, fixture, variant)
    const explorer = h.surface("explorer")
    const camera = explorer.locator(".atv-canvas-scroll")
    let completed = false
    try {
      await h.go("explore", { scope, target: scope })
      await expect(camera).toHaveAttribute("data-ready", "true")
      await expect(explorer.locator(".atv-map-positioned-node article[data-node-id]")).toHaveCount(ids.length)
      await expect(explorer.locator("svg.atv-connectors g[data-relation-id]")).toHaveCount(edges.length)
      await expect(explorer.locator("article[data-node-id] svg.atv-origin-swatch")).toHaveCount(origins.length)
      const distribution = await explorer.locator(".atv-map-positioned-node[data-layout-node]").evaluateAll((elements) =>
        elements.map((element) => {
          const node = element as HTMLElement
          return { id: node.dataset.layoutNode, x: node.offsetLeft, y: node.offsetTop, width: node.offsetWidth, height: node.offsetHeight }
        }),
      )
      const peripheral = distribution.filter((node) => origins.slice(3).includes(node.id ?? ""))
      expect(peripheral).toHaveLength(9)
      expect(new Set(peripheral.map((node) => node.x)).size, "Peripheral sources must not remain stacked in one column").toBeGreaterThan(1)
      const left = Math.min(...distribution.map((node) => node.x))
      const right = Math.max(...distribution.map((node) => node.x + node.width))
      const top = Math.min(...distribution.map((node) => node.y))
      const bottom = Math.max(...distribution.map((node) => node.y + node.height))
      await info.attach("atlas-compact-node-distribution.json", {
        contentType: "application/json",
        body: JSON.stringify({ provenance: fixture.provenance, distribution, bounds: { width: right - left, height: bottom - top } }, null, 2),
      })
      const bands = await explorer.locator(".atv-map-band-label").evaluateAll((elements) =>
        elements.map((element) => ({
          side: element.getAttribute("data-band-side"), direction: element.getAttribute("data-band-direction"),
          hub: element.getAttribute("data-band-hub"), label: element.textContent,
        })),
      )
      // The ranked reciprocal core can occupy a lateral or vertical side. A
      // single genuinely free band is valid; never fill a semantically wrong
      // side to meet an arbitrary band count. Check every actual placement.
      expect(bands.length).toBeGreaterThanOrEqual(1)
      expect(bands.every((band) => band.direction === "incoming" && band.side !== "right" &&
        band.hub === targets[0] && band.label?.toLowerCase().includes("consumidores") &&
        band.label?.includes("sink-a"))).toBe(true)
      await expect(explorer.locator(".atv-map-positioned-node[data-compact-hub='true']")).toHaveAttribute("data-layout-node", targets[0])
      const hub = distribution.find((node) => node.id === targets[0])!
      for (const node of peripheral) {
        expect(bands.some((band) =>
          band.side === "left" ? node.x + node.width < hub.x
          : band.side === "top" ? node.y + node.height < hub.y
          : band.side === "bottom" && node.y > hub.y + hub.height),
          `Peripheral ${node.id} must occupy a named consumer band`).toBe(true)
      }
      const initial = await observeSignatures(page)
      expect(initial.map((edge) => edge.id).sort()).toEqual(edges.map((edge) => JSON.stringify([edge.relation, edge.from, edge.to])).sort())
      expect([...new Set(initial.map((edge) => edge.tone))].sort(), "All three tone families are rendered by this fixture").toEqual(["blue", "green", "warm"])
      expect(new Set(initial.map((edge) => edge.stroke)).size, "Three tone labels must produce three distinct visible paints").toBe(3)
      const originStyles = new Map(initial.map((edge) => [edge.origin, `${edge.tone}:${edge.pattern}`]))
      expect(originStyles.size).toBe(origins.length)
      expect(new Set(originStyles.values()).size, "Every finite visual slot is used before reuse").toBe(origins.length)
      expect(initial.every((edge) => !edge.collision)).toBe(true)
      const forward = initial.find((edge) => edge.id === JSON.stringify(["depends-on", origins[0], origins[2]]))!
      const reverse = initial.find((edge) => edge.id === JSON.stringify(["depends-on", origins[2], origins[0]]))!
      expect(Math.hypot(forward.middle.x - reverse.middle.x, forward.middle.y - reverse.middle.y)).toBeGreaterThanOrEqual(8)
      for (const edge of initial) {
        expect(edge.origin).toBe(edges.find((declared) => JSON.stringify([declared.relation, declared.from, declared.to]) === edge.id)?.from)
        expect(edge.contrast, `Meaningful connector ${edge.id} in ${theme}`).toBeGreaterThanOrEqual(3)
        expect(edge.hitDash, `The pointer corridor is continuous for ${edge.id}`).toBe("none")
        expect(edge.hitMatches, `Paint and pointer corridor follow the same relation ${edge.id}`).toBe(true)
        expect(edge.swatch, `The card's origin sample describes ${edge.origin}`).toEqual({
          origin: edge.origin, tone: edge.tone, pattern: edge.pattern, stroke: edge.stroke, dash: edge.dash,
        })
        expect(edge.port, `The output port keeps the origin's tone for ${edge.origin}`).toEqual({ origin: edge.origin, tone: edge.tone, stroke: edge.stroke })
      }
      const shared = initial.filter((edge) => edge.origin === origins[0])
      expect(shared).toHaveLength(4)
      expect(shared.map((edge) => ({ tone: edge.tone, pattern: edge.pattern, stroke: edge.stroke, dash: edge.dash })))
        .toEqual(Array.from({ length: shared.length }, () => ({ tone: shared[0].tone, pattern: shared[0].pattern, stroke: shared[0].stroke, dash: shared[0].dash })))
      const signature = initial.map(({ id, origin, tone, pattern, stroke, dash }) => ({ id, origin, tone, pattern, stroke, dash }))

      await explorer.getByRole("button", { name: "Ajustar mapa à tela", exact: true }).click()
      await h.capture("map-wire-signatures", explorer, { preserveViewport: true })
      const scale = Number(await camera.getAttribute("data-camera-k"))
      await explorer.getByRole("button", { name: "Aproximar (+)", exact: true }).click()
      await expect.poll(async () => Number(await camera.getAttribute("data-camera-k"))).toBeGreaterThan(scale)
      const options = explorer.locator("details.atv-map-options")
      await options.locator("summary").click()
      const detail = explorer.getByRole("combobox", { name: "Detalhe do mapa", exact: true })
      await detail.selectOption("detail")
      await detail.press("Escape")
      await expect(options).toHaveJSProperty("open", false)
      await expect(explorer).toHaveAttribute("data-detail-level", "detail")
      await expect.poll(async () => (await observeSignatures(page)).map(({ id, origin, tone, pattern, stroke, dash }) => ({ id, origin, tone, pattern, stroke, dash })))
        .toEqual(signature)

      const relationAction = explorer.locator(".atv-explorer-relations-action")
      await relationAction.focus()
      await page.keyboard.press("Enter")
      const inspector = h.surface("relation-inspector")
      await expect(inspector.getByRole("heading", { name: "Relações", exact: true })).toBeFocused()
      const row = inspector.locator(".atv-relation-row").filter({ hasText: "source-0" }).filter({ hasText: "sink-a" })
      await expect(row).toHaveAttribute("data-relation-id", selectedId)
      await expect(row.locator("svg.atv-origin-swatch")).toHaveAttribute("data-wire-origin", origins[0])
      await expect(row.locator("svg.atv-origin-swatch")).toHaveAttribute("data-wire-tone", shared[0].tone!)
      await expect(row.locator("svg.atv-origin-swatch")).toHaveAttribute("data-wire-pattern", shared[0].pattern!)
      await expect.poll(async () => row.locator("svg.atv-origin-swatch").evaluate((swatch) => {
        const style = getComputedStyle(swatch.querySelector("path, line")!)
        return { stroke: style.stroke, dash: style.strokeDasharray }
      })).toEqual({ stroke: shared[0].stroke, dash: shared[0].dash })
      await row.focus()
      await page.keyboard.press("Enter")
      await expect(inspector).toHaveAttribute("data-selected-relation", selectedId)
      await expect(inspector.getByRole("heading", { name: "Detalhes da relação", exact: true })).toBeFocused()
      await expect(inspector.locator(".atv-relation-direction .atv-relation-endpoint code")).toHaveText([origins[0], targets[0]])
      await expect(inspector.locator(".atv-relation-direction svg.atv-origin-swatch")).toHaveAttribute("data-wire-origin", origins[0])
      await expect.poll(async () => (await observeSignatures(page)).map(({ id, origin, tone, pattern, stroke, dash }) => ({ id, origin, tone, pattern, stroke, dash })))
        .toEqual(signature)
      await h.capture("map-wire-signature-selected", explorer, { preserveViewport: true })
      await page.keyboard.press("Escape")
      await expect(inspector).toHaveCount(0)
      await expect(relationAction).toBeFocused()
      await expect.poll(async () => (await observeSignatures(page)).map(({ id, origin, tone, pattern, stroke, dash }) => ({ id, origin, tone, pattern, stroke, dash })))
        .toEqual(signature)

      await explorer.getByRole("button", { name: "Ajustar mapa à tela", exact: true }).click()
      // Exact pointer selection uses the authored reading view. At overview
      // scale, overlapping corridors intentionally open the relation chooser.
      await explorer.getByRole("button", { name: "Voltar à leitura", exact: true }).click()
      await expect(camera).toHaveAttribute("data-camera-k", "1")
      // Observe a real gap, with exactly one receiving relation. No styles,
      // camera coordinates, path geometry or pointer targets are repaired.
      await info.attach("atlas-map-gap-diagnostic.json", {
        contentType: "application/json",
        body: JSON.stringify({ provenance: fixture.provenance, initial, observation: await observeGaps(page) }, null, 2),
      })
      await expect.poll(async () => (await observeGaps(page)).gap !== undefined, { message: "A rendered dashed gap retains its own continuous pointer corridor" }).toBe(true)
      const gap = (await observeGaps(page)).gap!
      const expected = edges.find((edge) => JSON.stringify([edge.relation, edge.from, edge.to]) === gap.id)
      if (!expected) throw new Error("The observed pointer gap must belong to one declared synthetic relation")
      await info.attach("atlas-map-origin-signatures.json", {
        contentType: "application/json",
        body: JSON.stringify({ provenance: fixture.provenance, initial, gap }, null, 2),
      })
      await page.mouse.move(gap.x, gap.y)
      await expect.poll(async () => (await observeSignatures(page)).find((edge) => edge.id === gap.id)?.hovered).toBe(true)
      await expect.poll(async () => (await observeSignatures(page)).map(({ id, origin, tone, pattern, stroke, dash }) => ({ id, origin, tone, pattern, stroke, dash })))
        .toEqual(signature)
      await page.mouse.click(gap.x, gap.y)
      await expect(inspector).toHaveAttribute("data-selected-relation", gap.id)
      await expect(inspector.locator(".atv-relation-direction .atv-relation-endpoint code")).toHaveText([expected.from, expected.to])
      await expect.poll(async () => (await observeSignatures(page)).map(({ id, origin, tone, pattern, stroke, dash }) => ({ id, origin, tone, pattern, stroke, dash })))
        .toEqual(signature)
      h.identities({ scope, target: scope, object: null, relation: gap.id })
      h.healthy(["map-wire-signatures", "map-wire-signature-selected"])
      completed = true
    } finally {
      try { await h.finish(completed) } finally {
        try { await page.close() } finally { await fixture.dispose() }
      }
    }
  })
}

function signatureSnapshot() {
  const catalog = syntheticSnapshot.catalog
  if (!catalog) throw new Error("The signature fixture requires the declared synthetic catalog")
  const directory = { id: scope, path: scope, label: "wire-signatures", parentId: SYNTHETIC.scope, kind: "directory" as const, tracked: true, indexed: false, dependencyId: null, territoryIndex: 0 }
  const files = ids.map((id) => ({ id, path: id, label: id.slice(scope.length + 1), parentId: scope, kind: "file" as const, tracked: true, indexed: true, dependencyId: id, territoryIndex: 0 }))
  return {
    ...syntheticSnapshot,
    catalog: {
      ...catalog,
      nodes: [...catalog.nodes, directory, ...files],
      edges: [...catalog.edges,
        { from: SYNTHETIC.scope, to: scope, relation: "contains" as const, source: "git-index" as const },
        ...files.map((file) => ({ from: scope, to: file.id, relation: "contains" as const, source: "git-index" as const })),
        ...edges,
      ],
    },
    children: { ...syntheticSnapshot.children, [SYNTHETIC.scope]: [...(syntheticSnapshot.children[SYNTHETIC.scope] ?? []), "wire-signatures"], [scope]: files.map((file) => file.label) },
    dependents: { ...syntheticSnapshot.dependents, ...Object.fromEntries(ids.map((id) => [id, edges.filter((edge) => edge.to === id).map((edge) => edge.from)])) },
    dependentCount: { ...syntheticSnapshot.dependentCount, ...Object.fromEntries(ids.map((id) => [id, edges.filter((edge) => edge.to === id).length])) },
  }
}

async function observeSignatures(page: Page) {
  return page.locator('[data-atlas-v2="explorer"]').evaluate((explorer) => {
    const viewport = explorer.querySelector<HTMLElement>(".atv-canvas-scroll")!
    const pixel = document.createElement("canvas")
    pixel.width = 1
    pixel.height = 1
    const context = pixel.getContext("2d", { willReadFrequently: true })!
    const paint = (color: string, base: number[], opacity = 1) => {
      context.globalAlpha = 1
      context.fillStyle = `rgb(${base[0]}, ${base[1]}, ${base[2]})`
      context.fillRect(0, 0, 1, 1)
      context.globalAlpha = opacity
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      return [...context.getImageData(0, 0, 1, 1).data]
    }
    const layers: Element[] = []
    for (let element: Element | null = viewport; element; element = element.parentElement) layers.unshift(element)
    const surface = layers.reduce((color, element) => paint(getComputedStyle(element).backgroundColor, color), [255, 255, 255, 255])
    const luminance = (color: number[]) => color.slice(0, 3).map((value) => {
      const channel = value / 255
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    }).reduce((value, channel, index) => value + channel * [0.2126, 0.7152, 0.0722][index], 0)
    const background = luminance(surface)
    const cards = [...explorer.querySelectorAll<HTMLElement>("article[data-node-id]")]
    return [...explorer.querySelectorAll<SVGGElement>("svg.atv-connectors g[data-relation-id]")].map((group) => {
      const line = group.querySelector<SVGPathElement>(".atv-relation-line")!
      const hit = group.querySelector<SVGPathElement>(".atv-relation-hit")!
      const style = getComputedStyle(line)
      let opacity = parseFloat(style.strokeOpacity)
      for (let element: Element | null = line; element && element !== viewport; element = element.parentElement) opacity *= parseFloat(getComputedStyle(element).opacity)
      const foreground = luminance(paint(style.stroke, surface, opacity))
      const card = cards.find((card) => card.dataset.nodeId === group.dataset.wireOrigin)
      const swatch = card?.querySelector<SVGSVGElement>("svg.atv-origin-swatch")
      const sample = swatch?.querySelector<SVGElement>("path, line")
      const port = card?.querySelector<HTMLElement>(".atv-node-port-out")
      return {
        id: group.dataset.relationId!, origin: group.dataset.wireOrigin, tone: group.dataset.wireTone, pattern: group.dataset.wirePattern,
        collision: group.dataset.wireCollision === "true",
        middle: (() => {
          const point = line.getPointAtLength(line.getTotalLength() / 2)
          const screen = new DOMPoint(point.x, point.y).matrixTransform(line.getScreenCTM()!)
          return { x: screen.x, y: screen.y }
        })(),
        stroke: style.stroke, dash: style.strokeDasharray, hovered: group.matches(":hover"),
        contrast: (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
        hitDash: getComputedStyle(hit).strokeDasharray, hitMatches: hit.getAttribute("d") === line.getAttribute("d"),
        swatch: swatch && sample ? { origin: swatch.dataset.wireOrigin, tone: swatch.dataset.wireTone, pattern: swatch.dataset.wirePattern, stroke: getComputedStyle(sample).stroke, dash: getComputedStyle(sample).strokeDasharray } : null,
        port: port ? { origin: port.dataset.wireOrigin, tone: port.dataset.wireTone, stroke: getComputedStyle(port).backgroundColor } : null,
      }
    }).sort((a, b) => a.id.localeCompare(b.id))
  })
}

async function observeGaps(page: Page) {
  return page.locator('[data-atlas-v2="explorer"]').evaluate((explorer) => {
    const camera = explorer.querySelector<HTMLElement>(".atv-canvas-scroll")!
    const viewport = camera.getBoundingClientRect()
    let gap: { id: string; origin: string | undefined; x: number; y: number; painted: false; hit: true } | undefined
    const paths = [...explorer.querySelectorAll<SVGGElement>("svg.atv-connectors g[data-relation-id]")].map((group) => {
      const line = group.querySelector<SVGPathElement>(".atv-relation-line")!
      const hit = group.querySelector<SVGPathElement>(".atv-relation-hit")!
      const style = getComputedStyle(line)
      const transform = line.getScreenCTM()!
      const inverse = transform.inverse()
      const scale = Math.hypot(transform.a, transform.b)
      const length = line.getTotalLength()
      const counts = { sampled: 0, painted: 0, hitMissing: 0, nativeGap: 0, marginRejected: 0, offscreen: 0, wrongReceiver: 0, multipleCandidates: 0, neighborhoodRejected: 0, exclusive: 0 }
      const examples: { stage: string; distance: number; x: number; y: number; painted: boolean; hit: boolean; receiver: string | null; candidates: string[] }[] = []
      // Leave ports and arrowheads clear, then sample about one screen pixel at
      // a time. Probe the same integer CSS pixel used by click coordinates;
      // SVG's native stroke query takes that point in the path's local space.
      for (let distance = 16 / scale; distance < length - 16 / scale; distance += 1 / scale) {
        counts.sampled++
        const point = line.getPointAtLength(distance)
        const projected = new DOMPoint(point.x, point.y).matrixTransform(transform)
        const screen = new DOMPoint(Math.round(projected.x), Math.round(projected.y))
        const clicked = screen.matrixTransform(inverse)
        const painted = line.isPointInStroke(clicked)
        const insideHit = hit.isPointInStroke(clicked)
        const onscreen = screen.x - 1 >= Math.max(0, viewport.left) && screen.x + 1 <= Math.min(innerWidth, viewport.right) && screen.y - 1 >= Math.max(0, viewport.top) && screen.y + 1 <= Math.min(innerHeight, viewport.bottom)
        const record = (stage: string) => {
          if (examples.filter((example) => example.stage === stage).length >= 2) return
          const top = onscreen ? document.elementFromPoint(screen.x, screen.y) : null
          const receiver = top?.closest<SVGElement>("g[data-relation-id]")?.dataset.relationId ?? (top ? `${top.tagName}.${top.getAttribute("class") ?? ""}` : null)
          const candidates = onscreen ? [...new Set(document.elementsFromPoint(screen.x, screen.y).flatMap((element) => {
            const id = element.closest<SVGElement>("g[data-relation-id]")?.dataset.relationId
            return id ? [id] : []
          }))] : []
          examples.push({ stage, distance, x: screen.x, y: screen.y, painted, hit: insideHit, receiver, candidates })
        }
        if (painted) { counts.painted++; if (onscreen) record("painted-control"); continue }
        if (!insideHit) { counts.hitMissing++; record("missing-hit"); continue }
        if (style.strokeDasharray === "none") continue
        counts.nativeGap++
        // Keep the original centerline gap and its half-pixel ink margin, then
        // require the same margin around the integer point that will be clicked.
        if (line.isPointInStroke(point) || line.isPointInStroke(line.getPointAtLength(distance - 0.5 / scale)) || line.isPointInStroke(line.getPointAtLength(distance + 0.5 / scale)) ||
          [-0.5, 0, 0.5].some((x) => [-0.5, 0, 0.5].some((y) => line.isPointInStroke(new DOMPoint(screen.x + x, screen.y + y).matrixTransform(inverse))))) {
          counts.marginRejected++; record("gap-margin"); continue
        }
        if (!onscreen) { counts.offscreen++; record("offscreen"); continue }
        const receiving = document.elementFromPoint(screen.x, screen.y)?.closest("g[data-relation-id]")
        if (receiving !== group) { counts.wrongReceiver++; record("wrong-receiver"); continue }
        const candidates = new Set(document.elementsFromPoint(screen.x, screen.y).flatMap((element) => {
          const id = element.closest<SVGElement>("g[data-relation-id]")?.dataset.relationId
          return id ? [id] : []
        }))
        if (candidates.size !== 1) { counts.multipleCandidates++; record("multiple-candidates"); continue }
        const isolated = [-1, 0, 1].every((x) => [-1, 0, 1].every((y) => {
          if (x === 0 && y === 0) return true
          if (document.elementFromPoint(screen.x + x, screen.y + y)?.closest("g[data-relation-id]") !== group) return false
          const nearby = new Set(document.elementsFromPoint(screen.x + x, screen.y + y).flatMap((element) => {
            const id = element.closest<SVGElement>("g[data-relation-id]")?.dataset.relationId
            return id ? [id] : []
          }))
          return nearby.size === 1 && nearby.has(group.dataset.relationId!)
        }))
        if (!isolated) { counts.neighborhoodRejected++; record("neighboring-corridor"); continue }
        counts.exclusive++
        record("exclusive")
        gap ??= { id: group.dataset.relationId!, origin: group.dataset.wireOrigin, x: screen.x, y: screen.y, painted: false, hit: true }
      }
      return {
        id: group.dataset.relationId!, origin: group.dataset.wireOrigin, tone: group.dataset.wireTone, pattern: group.dataset.wirePattern,
        dash: style.strokeDasharray, dashOffset: style.strokeDashoffset, strokeWidth: style.strokeWidth, vectorEffect: style.vectorEffect,
        hitWidth: getComputedStyle(hit).strokeWidth, hitDash: getComputedStyle(hit).strokeDasharray,
        scale, length, screenLength: length * scale, transform: { a: transform.a, b: transform.b, c: transform.c, d: transform.d, e: transform.e, f: transform.f },
        counts, examples,
      }
    })
    return { gap, sampling: { coordinates: "integer CSS pixels", inkMargin: 0.5, receiverMargin: 1 }, cameraScale: Number(camera.dataset.cameraK), viewport: { left: viewport.left, top: viewport.top, right: viewport.right, bottom: viewport.bottom }, paths }
  })
}
