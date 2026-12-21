import { createHash } from "node:crypto"
import { expect, test, type Page, type TestInfo } from "@playwright/test"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"
import { SYNTHETIC, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"

// The same authored topology is captured before and after connector changes.
// Screenshots preserve real UI state; only named camera/detail controls change it.
test.use({ deviceScaleFactor: 1, locale: "pt-BR", contextOptions: { reducedMotion: "reduce" } })

const scope = `${SYNTHETIC.scope}/connector-fixture`
const nodes = [
  { label: "a-source.ts", purpose: "Inicia a leitura desta topologia sintética." },
  { label: "b-transform.ts", purpose: "Preserva a identidade da leitura enquanto organiza as referências e decisões necessárias para continuar a investigação sem confundir origem, destino e contexto. Esta descrição longa é conteúdo declarado da fixture." },
  { label: "c-validate.ts", purpose: "Confere as referências da leitura antes de encaminhar o resultado desta topologia sintética." },
  { label: "d-result.ts", purpose: "Retém o resultado e a referência de retorno." },
].map((node) => ({ ...node, id: `${scope}/${node.label}` }))
const edges = [[0, 1], [1, 2], [2, 3], [0, 3], [3, 1]].map(([from, to]) => ({
  from: nodes[from].id,
  to: nodes[to].id,
  relation: "depends-on" as const,
  source: "code-index" as const,
}))
const variants = [
  { width: 1440, height: 900, theme: "light" },
  { width: 1440, height: 900, theme: "dark" },
  { width: 390, height: 900, theme: "light" },
  { width: 390, height: 900, theme: "dark" },
] as const

for (const variant of variants) {
  test(`Atlas Map preserves long and return relation identities at ${variant.width} ${variant.theme} @production-channel`, async ({ page }, info) => {
    if (!process.env.CI) throw new Error("Run Atlas finish captures through GitHub Actions test-ci, not locally")
    expect(info.config.metadata.bundle).toBe("production")
    await page.setViewportSize({ width: variant.width, height: variant.height })
    const fixture = await setupSyntheticAtlas(page, variant.theme)
    const snapshot = routingSnapshot()
    fixture.setSnapshot(snapshot)
    fixture.provenance.snapshotDigest = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex")
    fixture.provenance.declaration += " Four declared synthetic files form a→b→c→d, a→d and d→b; b has a longer authored purpose. No native observation is claimed."
    const h = createCaptureHarness(page, info, fixture, variant)
    const explorer = h.surface("explorer")
    const camera = explorer.locator(".atv-canvas-scroll")
    let completed = false
    try {
      await h.go("explore", { scope, target: scope })
      await expect(camera).toHaveAttribute("data-ready", "true")
      await expect(explorer.locator(".atv-map-positioned-node article[data-node-id]")).toHaveCount(4)
      await expect(explorer.locator("svg.atv-connectors path.atv-relation-line")).toHaveCount(5)
      await expect.poll(async () => (await observeRouting(page)).relations.map((edge) => edge.id).sort()).toEqual(
        edges.map((edge) => JSON.stringify(["depends-on", edge.from, edge.to])).sort(),
      )
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      await captureRouting(page, info, "initial", variant, fixture.provenance.snapshotDigest)

      const detailOptions = explorer.locator("details.atv-map-options")
      await detailOptions.locator("summary").click()
      const detail = explorer.getByRole("combobox", { name: "Detalhe do mapa", exact: true })
      await detail.selectOption("detail")
      await detail.press("Escape")
      await expect(detailOptions).toHaveJSProperty("open", false)
      await expect(explorer).toHaveAttribute("data-detail-level", "detail")
      await expect(explorer.locator(`article[data-node-id="${nodes[1].id}"] .atv-node-purpose`)).toHaveText(nodes[1].purpose)
      await explorer.getByRole("button", { name: "Ajustar mapa à tela", exact: true }).click()
      await expect.poll(async () => (await observeRouting(page)).cards.every((card) => card.inside)).toBe(true)
      await captureRouting(page, info, "overview-detail", variant, fixture.provenance.snapshotDigest)
      await expect.poll(async () => Math.max(...(await observeRouting(page)).relations.flatMap((edge) => [edge.sourceDistance ?? Infinity, edge.targetDistance ?? Infinity]))).toBeLessThanOrEqual(8)
      await expect.poll(async () => (await observeRouting(page)).relations.every((edge) => edge.sourceOutside && edge.targetOutside)).toBe(true)
      await expect.poll(async () => (await observeRouting(page)).relations.every((edge) => edge.hitMatches)).toBe(true)
      await expect.poll(async () => (await observeRouting(page)).relations.flatMap((edge) => edge.crossings)).toEqual([])

      for (const selection of [
        { phase: "long-skip", from: nodes[0], to: nodes[3] },
        { phase: "backward", from: nodes[3], to: nodes[1] },
      ]) {
        const relationId = JSON.stringify(["depends-on", selection.from.id, selection.to.id])
        const relation = explorer.locator("svg.atv-connectors g[data-relation-id]").and(
          explorer.getByRole("button", { name: `Inspecionar a relação de ${selection.from.label} com ${selection.to.label}`, exact: true }),
        )
        await expect(relation).toHaveAttribute("data-relation-id", relationId)
        const relationAction = explorer.locator(".atv-explorer-relations-action")
        await relationAction.focus()
        await page.keyboard.press("Enter")
        const inspector = h.surface("relation-inspector")
        const row = inspector.locator(".atv-relation-row").filter({ hasText: selection.from.label }).filter({ hasText: selection.to.label })
        await expect(row).toBeVisible()
        await row.focus()
        await page.keyboard.press("Enter")
        await expect(inspector).toHaveAttribute("data-selected-relation", relationId)
        await expect(inspector.getByRole("heading", { name: "Detalhes da relação", exact: true })).toBeFocused()
        await expect(inspector.locator(".atv-relation-direction .atv-relation-endpoint code")).toHaveText([selection.from.id, selection.to.id])
        h.identities({ scope, target: scope, object: null, relation: relationId })
        await captureRouting(page, info, `${selection.phase}-inspected`, variant, fixture.provenance.snapshotDigest)
        await page.keyboard.press("Escape")
        await expect(inspector).toHaveCount(0)
        await expect(relationAction).toBeFocused()
        await expect(camera).toHaveAttribute("data-ready", "true")
        h.identities({ scope, target: scope, object: null, relation: null })
        await captureRouting(page, info, `${selection.phase}-returned`, variant, fixture.provenance.snapshotDigest)
      }
      h.healthy([])
      completed = true
    } finally {
      try { await h.finish(completed) } finally {
        try { await page.close() } finally { await fixture.dispose() }
      }
    }
  })
}

function routingSnapshot() {
  const catalog = syntheticSnapshot.catalog
  const seed = syntheticSnapshot.facts.find((fact) => fact.slot === "definition")
  if (!catalog || !seed) throw new Error("The routing fixture requires the declared catalog and a definition fact")
  const directory = {
    id: scope, path: scope, label: "connector-fixture", parentId: SYNTHETIC.scope,
    kind: "directory" as const, tracked: true, indexed: false, dependencyId: null, territoryIndex: 0,
  }
  const files = nodes.map((node) => ({
    id: node.id, path: node.id, label: node.label, parentId: scope,
    kind: "file" as const, tracked: true, indexed: true, dependencyId: node.id, territoryIndex: 0,
  }))
  return {
    ...syntheticSnapshot,
    catalog: {
      ...catalog,
      nodes: [...catalog.nodes, directory, ...files],
      edges: [
        ...catalog.edges,
        { from: SYNTHETIC.scope, to: scope, relation: "contains" as const, source: "git-index" as const },
        ...files.map((file) => ({ from: scope, to: file.id, relation: "contains" as const, source: "git-index" as const })),
        ...edges,
      ],
    },
    facts: [...syntheticSnapshot.facts, ...nodes.map((node) => ({
      ...seed,
      key: `synthetic-map-finish-${node.label}`,
      hash: createHash("sha256").update(node.purpose).digest("hex"),
      file: node.id,
      scope: node.id,
      claim: node.purpose,
      anchor: { kind: "file" as const, qualifiedPath: node.id },
    }))],
    children: {
      ...syntheticSnapshot.children,
      [SYNTHETIC.scope]: [...(syntheticSnapshot.children[SYNTHETIC.scope] ?? []), "connector-fixture"],
      [scope]: nodes.map((node) => node.label),
    },
    dependents: {
      ...syntheticSnapshot.dependents,
      ...Object.fromEntries(nodes.map((node) => [node.id, edges.filter((edge) => edge.to === node.id).map((edge) => edge.from)])),
    },
    dependentCount: {
      ...syntheticSnapshot.dependentCount,
      ...Object.fromEntries(nodes.map((node) => [node.id, edges.filter((edge) => edge.to === node.id).length])),
    },
  }
}

async function observeRouting(page: Page) {
  return page.locator('[data-atlas-v2="explorer"]').evaluate((explorer) => {
    const camera = explorer.querySelector<HTMLElement>(".atv-canvas-scroll")!
    const viewport = camera.getBoundingClientRect()
    const visible = viewport.width > 0 && viewport.height > 0
    const cards = [...explorer.querySelectorAll<HTMLElement>(".atv-map-positioned-node article[data-node-id]")].map((card) => {
      const box = card.getBoundingClientRect()
      return {
        id: card.dataset.nodeId!, left: box.left, right: box.right, top: box.top, bottom: box.bottom,
        width: box.width, height: box.height,
        inside: box.left >= viewport.left - 1 && box.right <= viewport.right + 1 && box.top >= viewport.top - 1 && box.bottom <= viewport.bottom + 1,
      }
    })
    const relations = [...explorer.querySelectorAll<SVGGElement>("svg.atv-connectors g[data-relation-id]")].map((group) => {
      const id = group.dataset.relationId!
      const [, from, to] = JSON.parse(id) as string[]
      const line = group.querySelector<SVGPathElement>("path.atv-relation-line")!
      const hit = group.querySelector<SVGPathElement>("path.atv-relation-hit")!
      const transform = line.getScreenCTM()
      const length = line.getTotalLength()
      const screenPoint = (position: number) => {
        if (!visible || !transform) return undefined
        const point = line.getPointAtLength(position)
        return new DOMPoint(point.x, point.y).matrixTransform(transform)
      }
      const start = screenPoint(0)
      const end = screenPoint(length)
      const sourceCard = cards.find((card) => card.id === from)!
      const targetCard = cards.find((card) => card.id === to)!
      const distance = (point: DOMPoint | undefined, card: typeof cards[number]) => {
        if (!point) return null
        const outsideX = Math.max(card.left - point.x, 0, point.x - card.right)
        const outsideY = Math.max(card.top - point.y, 0, point.y - card.bottom)
        if (outsideX || outsideY) return Math.hypot(outsideX, outsideY)
        return Math.min(point.x - card.left, card.right - point.x, point.y - card.top, card.bottom - point.y)
      }
      const outside = (point: DOMPoint | undefined, card: typeof cards[number]) => point ?
        point.x < card.left - 0.0001 || point.x > card.right + 0.0001 ||
        point.y < card.top - 0.0001 || point.y > card.bottom + 0.0001 : null
      // Observe the painted path just outside each endpoint, without assuming a
      // port face or importing the application's routing calculation.
      const step = transform ? Math.min(length / 4, 4 / Math.hypot(transform.a, transform.b)) : 0
      const sourceSample = screenPoint(step)
      const targetSample = screenPoint(length - step)
      const crossings = visible ? cards.flatMap((card) => {
        // Include the source and target interiors; only the exact endpoints
        // are excluded. A route may not re-enter its own cards along the way.
        for (let position = 3; position < length; position += 3) {
          const point = screenPoint(position)
          if (point && point.x > card.left + 2 && point.x < card.right - 2 && point.y > card.top + 2 && point.y < card.bottom - 2)
            return [{ relation: id, card: card.id, x: point.x, y: point.y }]
        }
        return []
      }) : []
      const style = getComputedStyle(line)
      let effectiveOpacity = parseFloat(style.strokeOpacity)
      for (let element: Element | null = line; element && element !== camera; element = element.parentElement)
        effectiveOpacity *= parseFloat(getComputedStyle(element).opacity)
      return {
        id, from, to, path: line.getAttribute("d"), length,
        selected: group.getAttribute("aria-pressed") === "true",
        paint: {
          stroke: style.stroke, strokeWidth: style.strokeWidth, strokeOpacity: style.strokeOpacity,
          opacity: style.opacity, effectiveOpacity,
          dashArray: style.strokeDasharray, dashOffset: style.strokeDashoffset,
          lineCap: style.strokeLinecap, lineJoin: style.strokeLinejoin,
          markerEnd: style.markerEnd, markerAttribute: line.getAttribute("marker-end"),
        },
        hitMatches: hit.getAttribute("d") === line.getAttribute("d"),
        sourcePort: start ? { x: start.x, y: start.y } : null,
        targetPort: end ? { x: end.x, y: end.y } : null,
        sourceDistance: distance(start, sourceCard), targetDistance: distance(end, targetCard),
        sourceOutside: outside(sourceSample, sourceCard), targetOutside: outside(targetSample, targetCard),
        crossings,
      }
    })
    return {
      camera: { x: Number(camera.dataset.cameraX), y: Number(camera.dataset.cameraY), k: Number(camera.dataset.cameraK) },
      visible,
      detail: explorer.getAttribute("data-detail-level"),
      cards,
      relations,
    }
  })
}

async function captureRouting(page: Page, info: TestInfo, phase: string, variant: typeof variants[number], snapshotDigest: string) {
  const name = `atlas-v2-map-finish-${phase}-${variant.width}-${variant.theme}`
  const path = info.outputPath(`${name}.png`)
  const geometry = await observeRouting(page)
  const bytes = await page.screenshot({ path, fullPage: false, animations: "disabled" })
  await info.attach(`${name}.png`, { path, contentType: "image/png" })
  await info.attach(`${name}.json`, {
    contentType: "application/json",
    body: JSON.stringify({
      schemaVersion: 1, provenance: "synthetic-ui-fixture", snapshotDigest,
      purpose: "Comparable long/skip/backward connector evidence, with original viewport and real UI camera actions.",
      adjustedByCapture: false, variant, url: page.url(),
      sha256: createHash("sha256").update(bytes).digest("hex"),
      topology: { nodes, edges }, geometry,
    }, null, 2),
  })
}
