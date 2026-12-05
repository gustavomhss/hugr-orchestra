import { createHash } from "node:crypto"
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test"
import { SYNTHETIC, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

// The same declared data and assertions run against the previous and revised Map.
// Screenshots retain the product's actual scroll position; capture never focuses,
// scrolls, changes styles, or frames an element to make the composition pass.
test.use({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  locale: "pt-BR",
  contextOptions: { reducedMotion: "reduce" },
})

const insideIds = [SYNTHETIC.anchor, SYNTHETIC.component, `${SYNTHETIC.scope}/v2`]
const relationId = JSON.stringify(["depends-on", SYNTHETIC.component, SYNTHETIC.anchor])
const variants = [
  { width: 1440, height: 900, theme: "light" },
  { width: 1440, height: 900, theme: "dark" },
  { width: 1024, height: 900, theme: "light" },
  { width: 390, height: 900, theme: "light" },
  { width: 390, height: 900, theme: "dark" },
] as const

for (const variant of variants) {
  test(`Atlas Map exposes its actual first reading with an inspector at ${variant.width} ${variant.theme} @production-channel`, async ({ page }, testInfo) => {
    requireProductionCI(testInfo)
    await page.setViewportSize({ width: variant.width, height: variant.height })
    const fixture = await setupSyntheticAtlas(page, variant.theme)
    const h = createCaptureHarness(page, testInfo, fixture, variant)
    let completed = false
    try {
      await h.go("explore", { object: SYNTHETIC.anchor, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
      const explorer = h.surface("explorer")
      await expect(explorer.locator('.atv-canvas-scroll[data-presentation="map"]')).toBeVisible()
      await expect(explorer.locator(".atv-lane-inside article[data-node-id]")).toHaveCount(3)
      await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
      await expect(node(explorer, SYNTHETIC.anchor)).toHaveAttribute("aria-pressed", "true")
      await page.evaluate(() => document.fonts.ready.then(() => undefined))

      // Keep the evidence before an assertion can fail on the baseline.
      await captureMap(page, testInfo, "object-first-reading", variant, insideIds)
      await expect.poll(async () => pageBounds(await observeMap(page, insideIds))).toEqual({
        documentFits: true,
        mainFits: true,
        workspaceFits: true,
      })
      if (variant.width === 1440) {
        await expect.poll(async () => (await observeMap(page, insideIds)).cards.map((card) => ({
          id: card.id,
          completeCard: card.completeCard,
          completeName: card.completeName,
        })), { message: "All three objects remain fully readable beside the desktop inspector without corrective scrolling" }).toEqual(
          insideIds.map((id) => ({ id, completeCard: true, completeName: true })),
        )
      }
      h.identities({
        scope: SYNTHETIC.scope,
        object: SYNTHETIC.anchor,
        target: SYNTHETIC.component,
        impact: SYNTHETIC.consumer,
      })
      h.healthy([])
      completed = true
    } finally {
      try { await h.finish(completed) } finally {
        try { await page.close() } finally { await fixture.dispose() }
      }
    }
  })
}

test("Atlas Map preserves a visible selection and shows both ends of a selected relation @production-channel", async ({ page }, testInfo) => {
  requireProductionCI(testInfo)
  const variant = { width: 1440, height: 900, theme: "light" as const }
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  const h = createCaptureHarness(page, testInfo, fixture, variant)
  let completed = false
  try {
    await h.go("explore", { object: SYNTHETIC.anchor, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
    const explorer = h.surface("explorer")
    const inspector = h.surface("inspector")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await captureMap(page, testInfo, "before-selection", variant, insideIds)
    await expect.poll(async () => (await observeMap(page, insideIds)).cards.every((card) => card.completeCard && card.completeName)).toBe(true)
    await expect(explorer.locator("svg.atv-connectors path.atv-relation-line")).toHaveCount(3)
    await testInfo.attach("atlas-map-wire-clearance.json", {
      contentType: "application/json",
      body: JSON.stringify({
        method: "Sample rendered dependency paths in screen coordinates and compare against unrelated card interiors.",
        crossings: await crossedCards(page),
      }, null, 2),
    })
    await expect.poll(() => crossedCards(page), {
      message: "Dependency connectors cannot pass through the interior of an unrelated object card",
    }).toEqual([])
    const before = await observeMap(page, insideIds)
    await node(explorer, SYNTHETIC.component).click()
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)
    await expect(node(explorer, SYNTHETIC.component)).toHaveAttribute("aria-pressed", "true")
    const incomingToComponent = explorer.locator("svg.atv-connectors g[data-relation-id]")
      .and(explorer.getByRole("button", { name: "Inspecionar a relação de v2 com atlas.tsx", exact: true }))
      .locator("path.atv-relation-line")
    // The highlight changes in the Map's geometry update. Waiting for it avoids
    // accepting an unchanged offset before the pending selection reveal runs.
    await expect(incomingToComponent).toHaveClass(/selected/)
    await expect.poll(async () => {
      const after = await observeMap(page, insideIds)
      return Math.max(
        Math.abs(after.scroll.top - before.scroll.top),
        Math.abs(after.scroll.left - before.scroll.left),
        ...after.cards.map((card, index) => Math.abs(card.rect.top - before.cards[index].rect.top)),
        ...after.cards.map((card, index) => Math.abs(card.rect.left - before.cards[index].rect.left)),
      )
    }, { message: "Selecting an already visible card does not move the map" }).toBeLessThanOrEqual(1)
    await captureMap(page, testInfo, "after-selection", variant, insideIds)

    const relation = explorer.locator("svg.atv-connectors g[data-relation-id]")
      .and(explorer.getByRole("button", { name: /atlas\.tsx.*atlas-route\.ts/ }))
    await expect(relation).toHaveAttribute("data-relation-id", relationId)
    await relation.focus()
    await expect(relation).toBeFocused()
    await page.keyboard.press("Enter")
    const relationInspector = h.surface("relation-inspector")
    await expect(relationInspector).toHaveAttribute("data-selected-relation", relationId)
    await expect(relationInspector.getByRole("heading", { name: "Detalhes da relação", exact: true })).toBeFocused()
    await expect(relationInspector.locator(".atv-relation-direction .atv-relation-endpoint code"))
      .toHaveText([SYNTHETIC.component, SYNTHETIC.anchor])
    await expect(incomingToComponent).not.toHaveClass(/selected/)
    await captureMap(page, testInfo, "relation-selected", variant, insideIds)
    await expect.poll(async () => (await observeMap(page, [SYNTHETIC.component, SYNTHETIC.anchor])).cards.map((card) => ({
      id: card.id,
      completeCard: card.completeCard,
      completeName: card.completeName,
    })), { message: "Selecting the relation keeps both endpoints readable when their union fits the map viewport" }).toEqual([
      { id: SYNTHETIC.component, completeCard: true, completeName: true },
      { id: SYNTHETIC.anchor, completeCard: true, completeName: true },
    ])
    h.identities({ scope: SYNTHETIC.scope, object: null, relation: relationId, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })

    for (const width of [1024, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(relationInspector).toHaveAttribute("data-selected-relation", relationId)
      await captureMap(page, testInfo, `relation-resize-${width}`, { ...variant, width }, insideIds)
      await expect.poll(async () => pageBounds(await observeMap(page, insideIds))).toEqual({
        documentFits: true,
        mainFits: true,
        workspaceFits: true,
      })
      await expect.poll(async () => {
        const reading = await observeMap(page, [SYNTHETIC.component, SYNTHETIC.anchor])
        const [source, target] = reading.cards
        const union = {
          width: Math.max(source.rect.right, target.rect.right) - Math.min(source.rect.left, target.rect.left),
          height: Math.max(source.rect.bottom, target.rect.bottom) - Math.min(source.rect.top, target.rect.top),
        }
        const fits = union.width <= reading.readingArea.width + 1 && union.height <= reading.readingArea.height + 1
        return {
          sourceReadable: source.completeCard && source.completeName,
          bothReadableWhenTheyFit: !fits || (target.completeCard && target.completeName),
        }
      }, { message: "Resize preserves a readable relation origin and both endpoints whenever their union fits the visible map area" }).toEqual({
        sourceReadable: true,
        bothReadableWhenTheyFit: true,
      })
      h.identities({ scope: SYNTHETIC.scope, object: null, relation: relationId, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
    }
    h.healthy([])
    completed = true
  } finally {
    try { await h.finish(completed) } finally {
      try { await page.close() } finally { await fixture.dispose() }
    }
  }
})

test("Atlas Map retains keyboard, search, list and semantic-detail identities @production-channel", async ({ page }, testInfo) => {
  requireProductionCI(testInfo)
  const variant = { width: 1440, height: 900, theme: "dark" as const }
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  const h = createCaptureHarness(page, testInfo, fixture, variant)
  let completed = false
  try {
    await h.go("explore", { object: SYNTHETIC.anchor, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
    const explorer = h.surface("explorer")
    const inspector = h.surface("inspector")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await node(explorer, SYNTHETIC.anchor).focus()
    await page.keyboard.press("Home")
    await expect(node(explorer, `${SYNTHETIC.scope}/v2`)).toBeFocused()
    await page.keyboard.press("End")
    await expect(node(explorer, SYNTHETIC.component)).toBeFocused()
    const componentBounds = (await node(explorer, SYNTHETIC.component).boundingBox())!
    const otherBounds = (await Promise.all([
      node(explorer, SYNTHETIC.anchor).boundingBox(),
      node(explorer, `${SYNTHETIC.scope}/v2`).boundingBox(),
    ])).filter((box): box is NonNullable<typeof box> => box !== null)
    const direction = otherBounds.some((box) => box.x + box.width / 2 < componentBounds.x + componentBounds.width / 2 - 1)
      ? "ArrowLeft" : "ArrowUp"
    await page.keyboard.press(direction)
    const moved = explorer.locator(".atv-lane-inside button.atv-node-select:focus")
    await expect(moved).toHaveCount(1)
    await expect(moved).not.toHaveAttribute("title", SYNTHETIC.component)
    const movedBounds = (await moved.boundingBox())!
    expect(direction === "ArrowLeft"
      ? movedBounds.x + movedBounds.width / 2 < componentBounds.x + componentBounds.width / 2
      : movedBounds.y + movedBounds.height / 2 < componentBounds.y + componentBounds.height / 2).toBe(true)
    await page.keyboard.press("End")
    await expect(node(explorer, SYNTHETIC.component)).toBeFocused()
    // Focus movement alone must not replace the inspected object.
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await page.keyboard.press("Space")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)
    await expect(inspector.getByRole("heading", { name: "atlas.tsx", exact: true })).toBeFocused()
    await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
    await expect(inspector).toHaveCount(0)
    await expect(node(explorer, SYNTHETIC.component)).toBeFocused()
    await page.keyboard.press("Space")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)

    const presentation = explorer.getByRole("group", { name: "Apresentação", exact: true })
    await presentation.getByRole("button", { name: "Lista", exact: true }).click()
    await expect(explorer).toHaveAttribute("data-presentation", "list")
    await expect(node(explorer, SYNTHETIC.component)).toHaveAttribute("aria-pressed", "true")
    await presentation.getByRole("button", { name: "Mapa", exact: true }).click()
    await expect(explorer).toHaveAttribute("data-presentation", "map")
    await expect(node(explorer, SYNTHETIC.component)).toHaveAttribute("aria-pressed", "true")

    const search = explorer.getByRole("searchbox", { name: "Encontrar dentro deste escopo", exact: true })
    await search.fill("workspace.tsx")
    const results = h.surface("explorer-search")
    await expect(results.locator(`article[data-node-id="${SYNTHETIC.scope}/v2/workspace.tsx"]`)).toBeVisible()
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)
    const found = results.locator(`article[data-node-id="${SYNTHETIC.scope}/v2/workspace.tsx"] button.atv-node-select`)
    await found.focus()
    await page.keyboard.press("Space")
    await expect(inspector).toHaveAttribute("data-selected-id", `${SYNTHETIC.scope}/v2/workspace.tsx`)
    await expect(inspector.getByRole("heading", { name: "workspace.tsx", exact: true })).toBeFocused()
    await page.keyboard.press("Escape")
    await expect(inspector).toHaveCount(0)
    await expect(found).toBeFocused()
    await expect(search).toHaveValue("workspace.tsx")
    await search.fill("map-refinement-no-such-object")
    await expect(results.locator("article[data-node-id]")).toHaveCount(0)
    await expect(results.locator(".atv-read-state")).toBeVisible()
    await explorer.getByRole("button", { name: "Limpar filtro", exact: true }).click()
    await expect(results).toHaveCount(0)
    await expect(explorer.locator(".atv-lane-inside article[data-node-id]")).toHaveCount(3)

    await node(explorer, SYNTHETIC.component).focus()
    await page.keyboard.press("Space")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)

    for (const detail of ["overview", "detail", "standard"] as const) {
      await setDetail(explorer, detail)
      await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)
      await expect(node(explorer, SYNTHETIC.component)).toHaveAttribute("aria-pressed", "true")
      await expect(explorer.locator(".atv-lane-inside article[data-node-id]"))
        .toHaveCount(3)
      h.identities({ scope: SYNTHETIC.scope, object: SYNTHETIC.component, target: SYNTHETIC.component, impact: SYNTHETIC.consumer, mapDetail: detail })
    }
    await captureMap(page, testInfo, "keyboard-search-detail-return", variant, insideIds)
    h.healthy([])
    completed = true
  } finally {
    try { await h.finish(completed) } finally {
      try { await page.close() } finally { await fixture.dispose() }
    }
  }
})

test("Atlas Map returns to its reading location and page after entering a dense child scope @production-channel", async ({ page }, testInfo) => {
  requireProductionCI(testInfo)
  const variant = { width: 1440, height: 900, theme: "light" as const }
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  const snapshot = denseMapSnapshot()
  fixture.setSnapshot(snapshot)
  fixture.provenance.snapshotDigest = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex")
  fixture.provenance.declaration += " This scenario adds 68 declared synthetic directories, one child file each, and explicit dependency edges."
  const h = createCaptureHarness(page, testInfo, fixture, variant)
  const branch = `${SYNTHETIC.scope}/zz-map-reading-67`
  let completed = false
  try {
    await h.go("explore", { target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
    const explorer = h.surface("explorer")
    const inside = explorer.locator(".atv-lane-inside")
    const pagination = inside.getByRole("navigation", { name: "Objetos e relações", exact: true })
    await expect(inside.locator("article[data-node-id]")).toHaveCount(36)
    await pagination.getByRole("button", { name: "Próxima página", exact: true }).click()
    await expect(inside.locator("article[data-node-id]")).toHaveCount(35)
    await expect(pagination).toContainText("37–71 de 71")
    await setDetail(explorer, "detail")
    await node(explorer, branch).click()
    await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", branch)
    await expect.poll(async () => (await observeMap(page, [branch])).cards[0].completeCard).toBe(true)
    const before = await observeMap(page, [branch])
    expect(before.scroll.contentHeight).toBeGreaterThan(before.scroll.height)
    expect(before.scroll.top).toBeGreaterThan(0)
    // An overflowing map has one reading scroll, not independent lane offsets.
    expect(before.lanes.map((lane) => ({ top: lane.scrollTop, left: lane.scrollLeft })))
      .toEqual(before.lanes.map(() => ({ top: 0, left: 0 })))
    await captureMap(page, testInfo, "dense-before-drill", variant, [branch])
    await node(explorer, branch).focus()
    await page.keyboard.press("Enter")
    await expect(explorer.getByRole("heading", { name: "zz-map-reading-67", level: 1, exact: true })).toBeVisible()
    await expect(inside.locator("article[data-node-id]")).toHaveCount(1)
    await expect(node(explorer, `${branch}/index.ts`)).toBeEnabled()
    h.identities({ scope: branch, target: branch, impact: SYNTHETIC.consumer })
    await explorer.getByRole("button", { name: "Subir um escopo", exact: true }).click()
    await expect(inside.locator("article[data-node-id]")).toHaveCount(35)
    await expect(pagination).toContainText("37–71 de 71")
    await expect(explorer).toHaveAttribute("data-detail-level", "detail")
    await expect.poll(async () => (await observeMap(page, [branch])).cards[0].completeName, {
      message: "Returning to the parent keeps the previously inspected directory in the reading viewport",
    }).toBe(true)
    const after = await observeMap(page, [branch])
    expect(after.scroll.top).toBeGreaterThan(0)
    await captureMap(page, testInfo, "dense-after-return", variant, [branch])
    await testInfo.attach("atlas-map-dense-return.json", {
      contentType: "application/json",
      body: JSON.stringify({
        snapshotDigest: fixture.provenance.snapshotDigest,
        branch,
        before,
        after,
        contract: "Same page, semantic detail and visible reading identity. Exact pixel offsets may change when the inspector closes.",
      }, null, 2),
    })
    h.identities({ scope: SYNTHETIC.scope, target: SYNTHETIC.scope, impact: SYNTHETIC.consumer })
    h.healthy([])
    completed = true
  } finally {
    try { await h.finish(completed) } finally {
      try { await page.close() } finally { await fixture.dispose() }
    }
  }
})

test("Atlas Map keeps a mobile keyboard inspection and its return in the reading viewport @production-channel", async ({ page }, testInfo) => {
  requireProductionCI(testInfo)
  const variant = { width: 390, height: 900, theme: "light" as const }
  await page.setViewportSize({ width: variant.width, height: variant.height })
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  const h = createCaptureHarness(page, testInfo, fixture, variant)
  let completed = false
  try {
    await h.go("explore", { target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
    const explorer = h.surface("explorer")
    const select = node(explorer, SYNTHETIC.anchor)
    const ancestors = explorer.locator("details.atv-breadcrumb-ancestors")
    const summary = ancestors.locator("summary")
    await expect(ancestors).toHaveJSProperty("open", false)
    await summary.focus()
    await page.keyboard.press("Enter")
    await expect(ancestors).toHaveJSProperty("open", true)
    const packages = ancestors.getByRole("button", { name: "packages", exact: true })
    await expect(packages).toBeVisible()
    await expect(packages).toBeInViewport({ ratio: 1 })
    await packages.focus()
    await page.keyboard.press("Escape")
    await expect(ancestors).toHaveJSProperty("open", false)
    await expect(summary).toBeFocused()
    h.identities({ scope: SYNTHETIC.scope, object: null, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
    await expect(select).toBeEnabled()
    await select.focus()
    await expect(select).toBeFocused()
    await page.keyboard.press("Space")
    const inspector = h.surface("inspector")
    const heading = inspector.getByRole("heading", { name: "atlas-route.ts", exact: true })
    const close = inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true })
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await expect(heading).toBeFocused()
    await captureMap(page, testInfo, "mobile-keyboard-inspect", variant, insideIds)
    await expect(heading).toBeInViewport({ ratio: 1 })
    await expect(close).toBeInViewport({ ratio: 1 })
    h.identities({ scope: SYNTHETIC.scope, object: SYNTHETIC.anchor, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
    await page.keyboard.press("Escape")
    await expect(inspector).toHaveCount(0)
    await expect(select).toBeFocused()
    await captureMap(page, testInfo, "mobile-keyboard-return", variant, insideIds)
    await expect.poll(async () => {
      const selected = (await observeMap(page, [SYNTHETIC.anchor])).cards[0]
      return selected.completeCard && selected.completeName
    }, { message: "Closing the mobile inspector returns focus to a readable card without a capture helper scrolling it" }).toBe(true)
    await select.click()
    await expect(heading).toBeFocused()
    await captureMap(page, testInfo, "mobile-pointer-inspect", variant, insideIds)
    await expect(heading).toBeInViewport({ ratio: 1 })
    await expect(close).toBeInViewport({ ratio: 1 })
    await close.click()
    await expect(inspector).toHaveCount(0)
    await expect(select).toBeFocused()
    await expect.poll(async () => (await observeMap(page, [SYNTHETIC.anchor])).cards[0].completeCard).toBe(true)
    h.identities({ scope: SYNTHETIC.scope, object: null, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
    h.healthy([])
    completed = true
  } finally {
    try { await h.finish(completed) } finally {
      try { await page.close() } finally { await fixture.dispose() }
    }
  }
})

test("Atlas Map connectors stay attached to their objects under CSS scale @production-channel", async ({ page }, testInfo) => {
  requireProductionCI(testInfo)
  const variant = { width: 1440, height: 900, theme: "light" as const }
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  const h = createCaptureHarness(page, testInfo, fixture, variant)
  let completed = false
  try {
    await h.go("explore", { relation: relationId, target: SYNTHETIC.component })
    const explorer = h.surface("explorer")
    await expect(h.surface("relation-inspector")).toHaveAttribute("data-selected-relation", relationId)
    const line = explorer.locator("svg.atv-connectors g[data-relation-id]")
      .and(explorer.getByRole("button", { name: /atlas\.tsx.*atlas-route\.ts/ }))
      .locator("path.atv-relation-line")
    await expect(line).toHaveCount(1)
    for (const scale of [1, 0.8, 1.25, 1]) {
      // An explicit environmental zoom scenario, never a repair for a capture.
      // No node positions, connector coordinates or overflow styles are patched.
      await explorer.evaluate((element, scale) => { element.style.zoom = String(scale) }, scale)
      await expect.poll(async () => Math.abs((await readConnector(page)).scale - scale)).toBeLessThan(0.01)
      await expect.poll(async () => {
        const observed = await readConnector(page)
        return Math.max(observed.sourceDistance, observed.targetDistance)
      }, { message: "Rendered SVG endpoints remain beside the exact source and target card boundaries at the active CSS scale" })
        .toBeLessThanOrEqual(8)
      const observed = await readConnector(page)
      await testInfo.attach(`atlas-map-connector-scale-${scale}.json`, {
        contentType: "application/json",
        body: JSON.stringify({ environment: { cssZoom: scale }, relationId, observed }, null, 2),
      })
    }
    await captureMap(page, testInfo, "after-scale-return", variant, insideIds)
    h.identities({ scope: SYNTHETIC.scope, relation: relationId, target: SYNTHETIC.component })
    h.healthy([])
    completed = true
  } finally {
    try { await h.finish(completed) } finally {
      try { await page.close() } finally { await fixture.dispose() }
    }
  }
})

function requireProductionCI(info: TestInfo) {
  if (!process.env.CI) throw new Error("Run Atlas Map regressions through GitHub Actions test-ci, not locally")
  expect(info.config.metadata.bundle).toBe("production")
}

function node(explorer: Locator, id: string) {
  return explorer.locator(`.atv-lane-inside article[data-node-id="${id}"] button.atv-node-select`)
}

async function setDetail(explorer: Locator, detail: "overview" | "standard" | "detail") {
  await expect(explorer).toHaveAttribute("data-detail-level", /^(overview|standard|detail)$/)
  const select = explorer.getByRole("combobox", { name: "Detalhe do mapa", exact: true })
  // The baseline exposes the same three semantic levels through two buttons.
  // Only this toolbar migration is adapted; outcomes and geometry stay identical.
  const count = await select.count()
  expect([0, 1]).toContain(count)
  if (count === 1) await select.selectOption(detail)
  else {
    const levels = ["overview", "standard", "detail"]
    const current = levels.indexOf((await explorer.getAttribute("data-detail-level"))!)
    const destination = levels.indexOf(detail)
    const label = destination < current ? "Mostrar menos detalhes" : "Mostrar mais detalhes"
    for (let step = 0; step < Math.abs(destination - current); step++)
      await explorer.getByRole("button", { name: label, exact: true }).click()
  }
  await expect(explorer).toHaveAttribute("data-detail-level", detail)
}

function denseMapSnapshot() {
  const catalog = syntheticSnapshot.catalog
  if (!catalog) throw new Error("The declared synthetic Map scenario requires its catalog")
  const branches = Array.from({ length: 68 }, (_, index) => {
    const label = `zz-map-reading-${String(index + 1).padStart(2, "0")}`
    return { id: `${SYNTHETIC.scope}/${label}`, label }
  })
  const nodes = branches.flatMap((branch) => [
    {
      id: branch.id, path: branch.id, label: branch.label, parentId: SYNTHETIC.scope,
      kind: "directory" as const, tracked: true, indexed: false, dependencyId: null, territoryIndex: 0,
    },
    {
      id: `${branch.id}/index.ts`, path: `${branch.id}/index.ts`, label: "index.ts", parentId: branch.id,
      kind: "file" as const, tracked: true, indexed: true, dependencyId: `${branch.id}/index.ts`, territoryIndex: 0,
    },
  ])
  return {
    ...syntheticSnapshot,
    catalog: {
      ...catalog,
      nodes: [...catalog.nodes, ...nodes],
      edges: [
        ...catalog.edges,
        ...nodes.map((node) => ({ from: node.parentId, to: node.id, relation: "contains" as const, source: "git-index" as const })),
        ...branches.map((branch) => ({ from: `${branch.id}/index.ts`, to: SYNTHETIC.anchor, relation: "depends-on" as const, source: "code-index" as const })),
      ],
      coverage: {
        ...catalog.coverage,
        extraction: {
          ...catalog.coverage.extraction,
          trackedFiles: (catalog.coverage.extraction.trackedFiles ?? 0) + branches.length,
          indexedFiles: (catalog.coverage.extraction.indexedFiles ?? 0) + branches.length,
        },
      },
    },
    children: {
      ...syntheticSnapshot.children,
      [SYNTHETIC.scope]: [...(syntheticSnapshot.children[SYNTHETIC.scope] ?? []), ...branches.map((branch) => branch.label)],
      ...Object.fromEntries(branches.map((branch) => [branch.id, ["index.ts"]])),
    },
    dependents: {
      ...syntheticSnapshot.dependents,
      [SYNTHETIC.anchor]: [...(syntheticSnapshot.dependents[SYNTHETIC.anchor] ?? []), ...branches.map((branch) => `${branch.id}/index.ts`)],
    },
    dependentCount: {
      ...syntheticSnapshot.dependentCount,
      [SYNTHETIC.anchor]: (syntheticSnapshot.dependentCount[SYNTHETIC.anchor] ?? 0) + branches.length,
    },
  }
}

async function crossedCards(page: Page) {
  return page.evaluate(() => {
    const explorer = document.querySelector<HTMLElement>('[data-atlas-v2="explorer"]')!
    const cards = [...explorer.querySelectorAll<HTMLElement>(".atv-lane article[data-node-id]")]
      .map((card) => ({ id: card.dataset.nodeId!, box: card.getBoundingClientRect() }))
    return [...explorer.querySelectorAll<SVGGElement>("svg.atv-connectors g[data-relation-id]")].flatMap((group) => {
      const relationId = group.dataset.relationId!
      const identity: unknown = JSON.parse(relationId)
      if (!Array.isArray(identity) || identity[0] !== "depends-on") return []
      const unrelated = cards.filter((card) => card.id !== identity[1] && card.id !== identity[2])
      const path = group.querySelector<SVGPathElement>("path.atv-relation-line")!
      const transform = path.getScreenCTM()!
      const length = path.getTotalLength()
      const crossed = new Map<string, { relationId: string; card: string; x: number; y: number }>()
      // This observes the painted SVG, independently of how the application
      // routes it. Two-pixel sampling detects an interior crossing; the small
      // inset excludes the card's border and subpixel contact with its edge.
      for (let distance = 0; distance <= length; distance += 2) {
        const point = path.getPointAtLength(distance)
        const screen = new DOMPoint(point.x, point.y).matrixTransform(transform)
        for (const card of unrelated) {
          if (crossed.has(card.id)) continue
          if (screen.x <= card.box.left + 2 || screen.x >= card.box.right - 2 ||
              screen.y <= card.box.top + 2 || screen.y >= card.box.bottom - 2) continue
          crossed.set(card.id, { relationId, card: card.id, x: screen.x, y: screen.y })
        }
      }
      return [...crossed.values()]
    })
  })
}

async function readConnector(page: Page) {
  return page.evaluate(({ relationId, source, target }) => {
    const explorer = document.querySelector<HTMLElement>('[data-atlas-v2="explorer"]')!
    const canvas = explorer.querySelector<HTMLElement>(".atv-canvas")!
    const relation = [...explorer.querySelectorAll<SVGGElement>("svg.atv-connectors g[data-relation-id]")]
      .find((element) => element.dataset.relationId === relationId)!
    const line = relation.querySelector<SVGPathElement>("path.atv-relation-line")!
    const transform = line.getScreenCTM()!
    const point = (distance: number) => {
      const value = line.getPointAtLength(distance)
      const screen = new DOMPoint(value.x, value.y).matrixTransform(transform)
      return { x: screen.x, y: screen.y }
    }
    const boundary = (id: string) => {
      const card = explorer.querySelector<HTMLElement>(`.atv-lane-inside article[data-node-id="${CSS.escape(id)}"]`)!
      const box = card.getBoundingClientRect()
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom }
    }
    const distance = (point: { x: number; y: number }, box: ReturnType<typeof boundary>) => {
      const outsideX = Math.max(box.left - point.x, 0, point.x - box.right)
      const outsideY = Math.max(box.top - point.y, 0, point.y - box.bottom)
      if (outsideX || outsideY) return Math.hypot(outsideX, outsideY)
      return Math.min(point.x - box.left, box.right - point.x, point.y - box.top, box.bottom - point.y)
    }
    const start = point(0)
    const end = point(line.getTotalLength())
    const sourceBox = boundary(source)
    const targetBox = boundary(target)
    return {
      scale: canvas.getBoundingClientRect().width / canvas.offsetWidth,
      start, end, sourceBox, targetBox,
      sourceDistance: distance(start, sourceBox),
      targetDistance: distance(end, targetBox),
    }
  }, { relationId, source: SYNTHETIC.component, target: SYNTHETIC.anchor })
}

function pageBounds(reading: Awaited<ReturnType<typeof observeMap>>) {
  return {
    documentFits: reading.documentWidth <= reading.viewport.width + 1,
    mainFits: reading.main.scrollWidth <= reading.main.clientWidth + 1,
    workspaceFits: reading.workspace.left >= -1 && reading.workspace.right <= reading.viewport.width + 1,
  }
}

async function observeMap(page: Page, ids: readonly string[]) {
  return page.evaluate((ids) => {
    const workspace = document.querySelector<HTMLElement>('.atw-workspace[data-atlas-experience="2"]')!
    const explorer = workspace.querySelector<HTMLElement>('[data-atlas-v2="explorer"]')!
    const main = workspace.closest<HTMLElement>("main.atw-main")!
    const scroller = explorer.querySelector<HTMLElement>(".atv-canvas-scroll")!
    const bar = workspace.querySelector<HTMLElement>(":scope > .atw-investigation-bar")
    const rect = (element: Element) => {
      const value = element.getBoundingClientRect()
      return { left: value.left, right: value.right, top: value.top, bottom: value.bottom, width: value.width, height: value.height }
    }
    // This observes the browser's clipping ancestors, including the old per-lane
    // scrollports. It does not reproduce the Map's viewport or connector algorithm.
    const clip = (element: HTMLElement) => {
      const area = { left: 0, right: innerWidth, top: Math.max(0, bar?.getBoundingClientRect().bottom ?? 0), bottom: innerHeight }
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent)
        const box = parent.getBoundingClientRect()
        if (/auto|scroll|hidden|clip/.test(style.overflowX)) {
          area.left = Math.max(area.left, box.left)
          area.right = Math.min(area.right, box.right)
        }
        if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
          area.top = Math.max(area.top, box.top)
          area.bottom = Math.min(area.bottom, box.bottom)
        }
      }
      return area
    }
    const within = (box: { left: number; right: number; top: number; bottom: number; width: number; height: number }, area: ReturnType<typeof clip>) =>
      box.width > 0 && box.height > 0 && box.left >= area.left - 1 && box.right <= area.right + 1 && box.top >= area.top - 1 && box.bottom <= area.bottom + 1
    const scrollBounds = rect(scroller)
    const scrollClip = clip(scroller)
    const scaleX = scrollBounds.width / scroller.offsetWidth || 1
    const scaleY = scrollBounds.height / scroller.offsetHeight || 1
    const startX = scrollBounds.left + scroller.clientLeft * scaleX
    const startY = scrollBounds.top + scroller.clientTop * scaleY
    const readingArea = {
      left: Math.max(scrollClip.left, startX),
      right: Math.min(scrollClip.right, startX + scroller.clientWidth * scaleX),
      top: Math.max(scrollClip.top, startY),
      bottom: Math.min(scrollClip.bottom, startY + scroller.clientHeight * scaleY),
    }
    return {
      viewport: { width: innerWidth, height: innerHeight },
      documentWidth: document.documentElement.scrollWidth,
      workspace: rect(workspace),
      main: { ...rect(main), clientWidth: main.clientWidth, scrollWidth: main.scrollWidth, scrollTop: main.scrollTop },
      readingArea: { ...readingArea, width: Math.max(0, readingArea.right - readingArea.left), height: Math.max(0, readingArea.bottom - readingArea.top) },
      scroll: { top: scroller.scrollTop, left: scroller.scrollLeft, height: scroller.clientHeight, width: scroller.clientWidth, contentHeight: scroller.scrollHeight },
      lanes: [...explorer.querySelectorAll<HTMLElement>(".atv-lane-nodes")].map((lane) => ({
        name: lane.closest(".atv-lane")?.className,
        scrollTop: lane.scrollTop,
        scrollLeft: lane.scrollLeft,
        clientHeight: lane.clientHeight,
        scrollHeight: lane.scrollHeight,
      })),
      cards: ids.map((id) => {
        const card = explorer.querySelector<HTMLElement>(`.atv-lane-inside article[data-node-id="${CSS.escape(id)}"]`)!
        const title = card.querySelector<HTMLElement>(".atv-node-title strong")!
        const range = document.createRange()
        range.selectNodeContents(title)
        const textRects = [...range.getClientRects()]
        return {
          id,
          name: title.textContent,
          rect: rect(card),
          clip: clip(card),
          title: rect(title),
          completeCard: within(rect(card), clip(card)),
          completeName: textRects.length > 0 && textRects.every((box) => within(box, clip(title))) && title.scrollWidth <= title.clientWidth + 1,
        }
      }),
    }
  }, [...ids])
}

async function captureMap(
  page: Page,
  info: TestInfo,
  phase: string,
  variant: { width: number; height: number; theme: "light" | "dark" },
  ids: readonly string[],
) {
  const geometry = await observeMap(page, ids)
  const name = `atlas-v2-map-refinement-${phase}-${variant.width}-${variant.theme}`
  const path = info.outputPath(`${name}.png`)
  const bytes = await page.screenshot({ path, fullPage: false, animations: "disabled" })
  await info.attach(`${name}.png`, { path, contentType: "image/png" })
  await info.attach(`${name}.json`, {
    contentType: "application/json",
    body: JSON.stringify({
      schemaVersion: 1,
      purpose: "Focal Map regression and visual evidence; no whole-Atlas or performance acceptance claim.",
      provenance: "synthetic-ui-fixture",
      manifestId: SYNTHETIC.manifest,
      adjustedByCapture: false,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      url: page.url(),
      variant,
      geometry,
    }, null, 2),
  })
}
