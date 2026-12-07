import { createHash } from "node:crypto"
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test"
import { SYNTHETIC, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

// The declared regression scenarios preserve identities and reading guarantees
// while Map uses a camera over stable world coordinates.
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
      const exclusive = await explorer.evaluate((element) => element.clientWidth < 928)
      await expect(explorer).toHaveAttribute("data-reading-layout", exclusive ? "exclusive" : "split")
      if (!exclusive) await expect(explorer.locator('.atv-canvas-scroll[data-presentation="map"]')).toHaveAttribute("data-ready", "true")
      await expect(explorer.locator(".atv-map-positioned-node[data-lane=inside] article[data-node-id]")).toHaveCount(3)
      await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
      await expect(node(explorer, SYNTHETIC.anchor)).toHaveAttribute("aria-pressed", "true")
      await page.evaluate(() => document.fonts.ready.then(() => undefined))

      // Keep the actual first reading before a geometry assertion can fail.
      await captureMap(page, testInfo, "object-first-reading", variant, insideIds)
      await expect.poll(async () => pageBounds(await observeMap(page, insideIds))).toEqual({
        documentFits: true,
        mainFits: true,
        workspaceFits: true,
      })
      if (!exclusive) {
        await expect.poll(async () => (await observeMap(page, [SYNTHETIC.anchor])).cards.map((card) => ({
          id: card.id,
          completeCard: card.completeCard,
          completeName: card.completeName,
        })), { message: "The selected object is readable beside the reader at its authored size" }).toEqual(
          [{ id: SYNTHETIC.anchor, completeCard: true, completeName: true }],
        )
        expect((await observeMap(page, insideIds)).camera.k).toBeGreaterThanOrEqual(1)
        const craft = await observeMapCraft(page)
        await testInfo.attach(`atlas-map-craft-first-reading-${variant.theme}.json`, {
          contentType: "application/json",
          body: JSON.stringify({ method: "Computed colors composited on the map surface; authored font size multiplied by actual world screen scale.", craft }, null, 2),
        })
        for (const name of craft.names) {
          expect(name.authoredPx, `Authored name size for ${name.id}`).toBeGreaterThanOrEqual(16)
          expect(name.screenPx, `Effective name size for ${name.id}, with 0.01 px measurement tolerance`).toBeGreaterThanOrEqual(15.99)
        }
        expect(craft.relations.length).toBeGreaterThan(0)
        for (const relation of craft.relations) expect(relation.contrast, `Meaningful relation ${relation.id} in ${variant.theme}`).toBeGreaterThanOrEqual(3)
      }
      if (exclusive) {
        await expect(explorer.locator(".atv-map-area")).toBeHidden()
        await expect(explorer.locator(".atv-map-area")).toHaveAttribute("inert", "")
        await expect(h.surface("inspector").getByRole("heading", { name: "atlas-route.ts", exact: true })).toBeInViewport({ ratio: 1 })
        await expect(h.surface("inspector").getByRole("button", { name: "Voltar ao mapa", exact: true })).toBeInViewport({ ratio: 1 })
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

// The installed Apple Silicon failure completed its click without opening
// the inspector. Reproduce the independently identifiable focus/pointer race:
// clicking a card exposed at the edge must not pan it away before release.
test("Atlas Map keeps a pressed object stationary until native pointer activation @production-channel", async ({ page }, info) => {
  requireProductionCI(info)
  const variant = { width: 1440, height: 900, theme: "light" as const }
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  const h = createCaptureHarness(page, info, fixture, variant)
  let completed = false
  try {
    await h.go("explore")
    const explorer = h.surface("explorer")
    const viewport = explorer.locator(".atv-canvas-scroll")
    const target = node(explorer, SYNTHETIC.anchor)
    await expect(viewport).toHaveAttribute("data-ready", "true")
    await expect(target).toBeEnabled()
    await target.focus()
    await expect.poll(async () => (await observeMap(page, [SYNTHETIC.anchor])).cards[0].completeCard).toBe(true)
    await viewport.focus()
    const beforePan = await observeMap(page, [SYNTHETIC.anchor])
    const current = await target.boundingBox()
    const frame = await viewport.boundingBox()
    if (!current || !frame) throw new Error("Map target and frame must be measurable")
    // Native wheel input puts a readable strip of the card at the right edge.
    // Its exposed strip is directly clickable; no forced locator click, CSS,
    // DOM camera rewrite or synthetic event dispatch is used.
    const wantedLeft = frame.x + frame.width - 64
    const delta = wantedLeft - current.x
    const hit = await viewport.evaluate((element) => {
      const box = element.getBoundingClientRect()
      for (const fy of [0.45, 0.55, 0.35, 0.65]) for (const fx of [0.5, 0.4, 0.6]) {
        const x = Math.round(box.left + box.width * fx)
        const y = Math.round(box.top + box.height * fy)
        const receiver = document.elementFromPoint(x, y)
        if (receiver && element.contains(receiver) && !receiver.closest("input, textarea, select, .atv-inspector"))
          return { x, y }
      }
      throw new Error("No exposed map wheel target")
    })
    await page.mouse.move(hit.x, hit.y)
    await page.mouse.wheel(-delta, 0)
    await expect.poll(async () => {
      const box = await target.boundingBox()
      return box ? Math.abs(box.x - wantedLeft) : Infinity
    }).toBeLessThanOrEqual(2)
    const pressed = await observeMap(page, [SYNTHETIC.anchor])
    expect(pressed.camera.k).toBe(beforePan.camera.k)
    expect(pressed.cards[0].completeCard).toBe(false)
    const point = await target.evaluate((button) => {
      const box = button.getBoundingClientRect()
      const frame = button.closest(".atv-canvas-scroll")!.getBoundingClientRect()
      const x = Math.floor(frame.right - 8)
      const y = Math.round(box.top + box.height / 2)
      if (!button.contains(document.elementFromPoint(x, y))) throw new Error("The actual pointer pixel is not an exposed part of the target")
      return { x, y }
    })
    const events: Array<{ type: string; target: string | null; trusted: boolean }> = []
    await page.exposeFunction("recordAtlasPressedObject", (event: { type: string; target: string | null; trusted: boolean }) => { events.push(event) })
    await page.evaluate(() => {
      for (const type of ["pointerdown", "focusin", "pointerup", "click"]) document.addEventListener(type, (event) => {
        const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-node-id]")?.dataset.nodeId ?? null : null
        void (window as unknown as { recordAtlasPressedObject: (event: unknown) => Promise<void> })
          .recordAtlasPressedObject({ type, target, trusted: event.isTrusted })
      }, true)
    })
    await page.mouse.move(point.x, point.y)
    await page.mouse.down()
    let during: Awaited<ReturnType<typeof observeMap>>
    try {
      // Deliberately span the real animation-frame boundary used by the
      // camera's focus-reveal scheduler. This is not a retry or a sleep.
      await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      during = await observeMap(page, [SYNTHETIC.anchor])
    } finally {
      await page.mouse.up()
    }
    await info.attach("atlas-pointer-focus-race.json", { contentType: "application/json",
      body: JSON.stringify({ beforePan, pressed, during, point, events }, null, 2) })
    await captureMap(page, info, "pointer-activation", variant, [SYNTHETIC.anchor])
    expect(during.camera, "A pointer press must not cause focus-driven camera movement before release").toEqual(pressed.camera)
    await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    expect(events.some((event) => event.type === "pointerdown" && event.target === SYNTHETIC.anchor && event.trusted)).toBe(true)
    expect(events.some((event) => event.type === "click" && event.target === SYNTHETIC.anchor && event.trusted)).toBe(true)
    await h.surface("inspector").getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
    await expect(h.surface("inspector")).toHaveCount(0)
    // Keyboard/programmatic focus still has to reveal a distant object.
    await node(explorer, SYNTHETIC.component).focus()
    await expect.poll(async () => (await observeMap(page, [SYNTHETIC.component])).cards[0].completeName).toBe(true)
    h.healthy([])
    completed = true
  } finally {
    try { await h.finish(completed) } finally { try { await page.close() } finally { await fixture.dispose() } }
  }
})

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
    await expect.poll(async () => (await observeMap(page, [SYNTHETIC.anchor])).cards.every((card) => card.completeCard && card.completeName)).toBe(true)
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
    await node(explorer, SYNTHETIC.component).focus()
    await expect.poll(async () => (await observeMap(page, [SYNTHETIC.component])).cards[0].completeCard).toBe(true)
    const before = await observeMap(page, insideIds)
    await node(explorer, SYNTHETIC.component).click()
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)
    await expect(node(explorer, SYNTHETIC.component)).toBeFocused()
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
        Math.abs(after.camera.x - before.camera.x),
        Math.abs(after.camera.y - before.camera.y),
        Math.abs(after.camera.k - before.camera.k),
        ...after.cards.map((card, index) => Math.abs(card.rect.top - before.cards[index].rect.top)),
        ...after.cards.map((card, index) => Math.abs(card.rect.left - before.cards[index].rect.left)),
      )
    }, { message: "Selecting an already visible card does not move the map" }).toBeLessThanOrEqual(1)
    await captureMap(page, testInfo, "after-selection", variant, insideIds)
    expect((await observeMap(page, insideIds)).world).toEqual(before.world)
    expect((await observeMap(page, insideIds)).camera.k).toBeGreaterThanOrEqual(1)

    const relation = explorer.locator("svg.atv-connectors g[data-relation-id]")
      .and(explorer.getByRole("button", { name: /atlas\.tsx.*atlas-route\.ts/ }))
    await expect(relation).toHaveAttribute("data-relation-id", relationId)
    await expect(relation).toHaveAttribute("tabindex", "-1")
    const relationAction = explorer.locator(".atv-explorer-relations-action")
    await relationAction.focus()
    await page.keyboard.press("Enter")
    const relationInspector = h.surface("relation-inspector")
    const relationRow = relationInspector.locator(".atv-relation-row").filter({ hasText: "atlas.tsx" }).filter({ hasText: "atlas-route.ts" })
    await expect(relationRow).toBeVisible()
    const relationTarget = await relationRow.boundingBox()
    expect(relationTarget?.width).toBeGreaterThanOrEqual(44)
    expect(relationTarget?.height).toBeGreaterThanOrEqual(44)
    await relationRow.focus()
    await page.keyboard.press("Enter")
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

    const relationWorld = (await observeMap(page, insideIds)).world
    for (const width of [1024, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(relationInspector).toHaveAttribute("data-selected-relation", relationId)
      await captureMap(page, testInfo, `relation-resize-${width}`, { ...variant, width }, insideIds)
      await expect.poll(async () => pageBounds(await observeMap(page, insideIds))).toEqual({
        documentFits: true,
        mainFits: true,
        workspaceFits: true,
      })
      const exclusive = await explorer.evaluate((element) => element.clientWidth < 928)
      await expect(explorer).toHaveAttribute("data-reading-layout", exclusive ? "exclusive" : "split")
      if (exclusive) {
        // Exclusive reading removes the map from both rendering and focus.
        // Qualify real map geometry only after a deliberate return.
        const heading = relationInspector.getByRole("heading", { name: "Detalhes da relação", exact: true })
        await expect(heading).toBeInViewport({ ratio: 1 })
        await expect(relationInspector.getByRole("button", { name: "Voltar ao mapa", exact: true })).toBeInViewport({ ratio: 1 })
        await expect(explorer.locator(".atv-map-area")).toHaveAttribute("inert", "")
        await expect(explorer.locator(".atv-map-area")).toBeHidden()
        await heading.focus()
        await page.keyboard.press("Escape")
        await expect(relationInspector).toHaveCount(0)
        await expect(relationAction).toBeFocused()
        await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
        await captureMap(page, testInfo, `relation-return-${width}`, { ...variant, width }, insideIds)
        await expect.poll(async () => (await observeMap(page, insideIds)).world).toEqual(relationWorld)
      }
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
      if (exclusive) {
        await relationAction.press("Enter")
        await relationRow.focus()
        await page.keyboard.press("Enter")
        await expect(relationInspector).toHaveAttribute("data-selected-relation", relationId)
      }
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
    // Direct list entry must work before any Map geometry has ever existed.
    await page.setViewportSize({ width: 1440, height: 600 })
    await h.go("explore", { mapMode: "list", object: SYNTHETIC.anchor, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
    const listExplorer = h.surface("explorer")
    await expect(listExplorer).toHaveAttribute("data-presentation", "list")
    const listOrder = await listExplorer.locator(".atv-lane article[data-node-id]").evaluateAll((nodes) =>
      nodes.map((node) => {
        const box = node.getBoundingClientRect()
        return { id: node.getAttribute("data-node-id")!, x: box.left, y: box.top }
      }).sort((a, b) => a.y - b.y || a.x - b.x),
    )
    expect(listOrder.length).toBeGreaterThan(1)
    const listNode = (id: string) => listExplorer.locator(`.atv-lane article[data-node-id="${id}"] .atv-node-select`)
    await listNode(listOrder[0].id).focus()
    await page.keyboard.press("ArrowDown")
    await expect(listNode(listOrder[1].id)).toBeFocused()
    await expectListRowVisible(listNode(listOrder[1].id))
    await page.keyboard.press("Home")
    await expect(listNode(listOrder[0].id)).toBeFocused()
    await page.keyboard.press("End")
    await expect(listNode(listOrder.at(-1)!.id)).toBeFocused()
    await expectListRowVisible(listNode(listOrder.at(-1)!.id))
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>("main.atw-main, .atv-canvas-scroll, .atv-lane-nodes")]
      .some((element) => element.scrollTop > 0))).toBe(true)
    await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    h.identities({ scope: SYNTHETIC.scope, object: SYNTHETIC.anchor, target: SYNTHETIC.component, impact: SYNTHETIC.consumer, mapMode: "list" })
    await page.setViewportSize({ width: 1440, height: 900 })
    await h.go("explore", { object: SYNTHETIC.anchor, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
    const explorer = h.surface("explorer")
    const inspector = h.surface("inspector")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
    await node(explorer, SYNTHETIC.anchor).focus()
    const order = await explorer.locator(".atv-map-positioned-node").evaluateAll((nodes) =>
      nodes.map((node) => {
        const element = node as HTMLElement
        return { id: element.dataset.layoutNode!, x: parseFloat(element.style.left), y: parseFloat(element.style.top) }
      }).sort((a, b) => a.x - b.x || a.y - b.y || a.id.localeCompare(b.id)),
    )
    await page.keyboard.press("Home")
    await expect(node(explorer, order[0].id)).toBeFocused()
    await page.keyboard.press("End")
    await expect(node(explorer, order.at(-1)!.id)).toBeFocused()
    await node(explorer, SYNTHETIC.component).focus()
    const componentPosition = order.find((node) => node.id === SYNTHETIC.component)!
    const direction = order.some((node) => node.x < componentPosition.x)
      ? "ArrowLeft" : "ArrowUp"
    await page.keyboard.press(direction)
    const moved = explorer.locator(".atv-map-positioned-node button.atv-node-select:focus")
    await expect(moved).toHaveCount(1)
    await expect(moved).not.toHaveAttribute("title", SYNTHETIC.component)
    const movedId = await moved.evaluate((element) => element.closest<HTMLElement>("[data-node-id]")!.dataset.nodeId)
    const movedPosition = order.find((node) => node.id === movedId)!
    expect(direction === "ArrowLeft"
      ? movedPosition.x < componentPosition.x
      : movedPosition.y < componentPosition.y).toBe(true)
    await node(explorer, SYNTHETIC.component).focus()
    await expect(node(explorer, SYNTHETIC.component)).toBeFocused()
    // Focus movement alone must not replace the inspected object.
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await page.keyboard.press("Space")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)
    await expect(node(explorer, SYNTHETIC.component)).toHaveAttribute("aria-pressed", "true")
    await expect(node(explorer, SYNTHETIC.component)).toBeFocused()
    await expect(explorer.locator(".atv-map-positioned-node .atv-node-select[tabindex='0']")).toHaveCount(1)
    await expect(explorer.locator("svg.atv-connectors [tabindex='0']")).toHaveCount(0)
    await page.keyboard.press("Tab")
    await expect(explorer.getByRole("button", { name: "Ler objeto selecionado", exact: true })).toBeFocused()
    await page.keyboard.press("Enter")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)
    await expect(inspector.getByRole("heading", { name: "atlas.tsx", exact: true })).toBeFocused()
    await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
    await expect(inspector).toHaveCount(0)
    await expect(node(explorer, SYNTHETIC.component)).toBeFocused()
    await page.keyboard.press("i")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)

    const presentation = explorer.getByRole("group", { name: "Apresentação", exact: true })
    await presentation.getByRole("button", { name: "Lista", exact: true }).click()
    await expect(explorer).toHaveAttribute("data-presentation", "list")
    await expect(node(explorer, SYNTHETIC.component)).toHaveAttribute("aria-pressed", "true")
    await presentation.getByRole("button", { name: "Mapa", exact: true }).click()
    await expect(explorer).toHaveAttribute("data-presentation", "map")
    await expect(node(explorer, SYNTHETIC.component)).toHaveAttribute("aria-pressed", "true")

    const search = explorer.locator(".atv-search input")
    await expect(search).toHaveAttribute("aria-label", /^Buscar em /)
    await expect(explorer.locator(".atv-search-scope")).toContainText(SYNTHETIC.scope)
    await search.fill("workspace.tsx")
    const results = h.surface("explorer-search")
    await expect(results.locator(`article[data-node-id="${SYNTHETIC.scope}/v2/workspace.tsx"]`)).toBeVisible()
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)
    const found = results.locator(`article[data-node-id="${SYNTHETIC.scope}/v2/workspace.tsx"] button.atv-node-select`)
    await found.focus()
    const resultIdentity = await found.elementHandle()
    expect(resultIdentity).not.toBeNull()
    await expect(explorer).toHaveAttribute("data-reading-layout", "split")
    await page.keyboard.press("Space")
    await expect(inspector).toHaveAttribute("data-selected-id", `${SYNTHETIC.scope}/v2/workspace.tsx`)
    expect(await resultIdentity!.evaluate((element) => element.isConnected)).toBe(true)
    await expect(found).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(explorer.getByRole("button", { name: "Ler objeto selecionado", exact: true })).toBeFocused()
    await page.keyboard.press("Enter")
    await expect(inspector.getByRole("heading", { name: "workspace.tsx", exact: true })).toBeFocused()
    await page.keyboard.press("Escape")
    await expect(inspector).toHaveCount(0)
    expect(await resultIdentity!.evaluate((element) => element.isConnected)).toBe(true)
    await expect(found).toBeFocused()
    await expect(search).toHaveValue("workspace.tsx")
    await resultIdentity!.dispose()
    await search.fill("map-refinement-no-such-object")
    await expect(results.locator("article[data-node-id]")).toHaveCount(0)
    await expect(results.locator(".atv-read-state")).toBeVisible()
    await explorer.getByRole("button", { name: "Limpar filtro", exact: true }).click()
    await expect(results).toHaveCount(0)
    await expect(explorer.locator(".atv-map-positioned-node[data-lane=inside] article[data-node-id]")).toHaveCount(3)

    await node(explorer, SYNTHETIC.component).focus()
    await page.keyboard.press("Space")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)
    await expect(node(explorer, SYNTHETIC.component)).toBeFocused()
    await page.keyboard.press("i")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)

    for (const detail of ["overview", "detail", "standard"] as const) {
      await setDetail(explorer, detail)
      await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)
      await expect(node(explorer, SYNTHETIC.component)).toHaveAttribute("aria-pressed", "true")
      await expect(explorer.locator(".atv-map-positioned-node[data-lane=inside] article[data-node-id]"))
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
    const inside = explorer.locator(".atv-map-positioned-node[data-lane=inside]")
    const pagination = explorer.locator('.atv-map-pagination > [data-map-pagination="inside"]').getByRole("navigation", { name: "Objetos e relações", exact: true })
    await expect(inside.locator("article[data-node-id]")).toHaveCount(36)
    await pagination.getByRole("button", { name: "Próxima página", exact: true }).click()
    await expect(inside.locator("article[data-node-id]")).toHaveCount(35)
    await expect(pagination).toContainText("37–71 de 71")
    await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
    const offscreenRelationId = JSON.stringify(["depends-on", branch, SYNTHETIC.anchor])
    const offscreenRelation = explorer.locator("svg.atv-connectors g[data-relation-id]")
      .filter({ has: page.locator("path.atv-relation-line") })
      .and(explorer.getByRole("button", { name: "Inspecionar a relação de zz-map-reading-67 com atlas-route.ts", exact: true }))
    await expect(offscreenRelation).toHaveAttribute("data-relation-id", offscreenRelationId)
    const beforeRelationFocus = await observeMap(page, [branch])
    expect(beforeRelationFocus.cards[0].completeCard).toBe(false)
    await offscreenRelation.focus()
    await expect(offscreenRelation).toBeFocused()
    await expect.poll(async () => (await observeMap(page, [branch])).cards[0].completeName).toBe(true)
    const afterRelationFocus = await observeMap(page, [branch])
    expect(Math.hypot(afterRelationFocus.camera.x - beforeRelationFocus.camera.x, afterRelationFocus.camera.y - beforeRelationFocus.camera.y)).toBeGreaterThan(1)
    expect({ top: afterRelationFocus.scroll.top, left: afterRelationFocus.scroll.left }).toEqual({ top: 0, left: 0 })
    await expect(h.surface("inspector")).toHaveCount(0)
    await expect(h.surface("relation-inspector")).toHaveCount(0)
    await expect(explorer.locator("svg.atv-connectors [tabindex='0']")).toHaveCount(0)
    await expect(explorer.locator(".atv-map-positioned-node .atv-node-select[tabindex='0']")).toHaveCount(1)
    await setDetail(explorer, "detail")
    await node(explorer, branch).focus()
    await page.keyboard.press("Space")
    await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", branch)
    await expect(node(explorer, branch)).toBeFocused()
    await explorer.getByRole("button", { name: "Mostrar seleção", exact: true }).click()
    await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", branch)
    await expect.poll(async () => (await observeMap(page, [branch])).cards[0].completeCard).toBe(true)
    const before = await observeMap(page, [branch])
    expect(before.world.height * before.camera.k).toBeGreaterThan(before.readingArea.height)
    expect(before.camera.k).toBeGreaterThanOrEqual(1)
    expect({ top: before.scroll.top, left: before.scroll.left }).toEqual({ top: 0, left: 0 })
    await captureMap(page, testInfo, "dense-before-drill", variant, [branch])
    await node(explorer, branch).focus()
    await page.keyboard.press("Enter")
    await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", branch)
    h.identities({ scope: SYNTHETIC.scope, object: branch, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
    await h.surface("inspector").getByRole("button", { name: "Entrar no escopo", exact: true }).click()
    await expect(h.workspace.locator(".atw-map-scope").getByRole("heading", { name: "zz-map-reading-67", level: 1, exact: true })).toBeVisible()
    await expect(inside.locator("article[data-node-id]")).toHaveCount(1)
    await expect(node(explorer, `${branch}/index.ts`)).toBeEnabled()
    h.identities({ scope: branch, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
    await h.workspace.locator(".atw-map-scope").getByRole("button", { name: "Subir um escopo", exact: true }).click()
    await expect(inside.locator("article[data-node-id]")).toHaveCount(35)
    await expect(pagination).toContainText("37–71 de 71")
    await expect(explorer).toHaveAttribute("data-detail-level", "detail")
    await expect.poll(async () => (await observeMap(page, [branch])).cards[0].completeName, {
      message: "Returning to the parent keeps the previously inspected directory in the reading viewport",
    }).toBe(true)
    await expect.poll(async () => (await observeMap(page, [branch])).world).toEqual(before.world)
    await expect.poll(async () => {
      const camera = (await observeMap(page, [branch])).camera
      return Math.max(Math.abs(camera.x - before.camera.x), Math.abs(camera.y - before.camera.y), Math.abs(camera.k - before.camera.k))
    }).toBeLessThanOrEqual(1)
    const after = await observeMap(page, [branch])
    expect({ top: after.scroll.top, left: after.scroll.left }).toEqual({ top: 0, left: 0 })
    await captureMap(page, testInfo, "dense-after-return", variant, [branch])
    await testInfo.attach("atlas-map-dense-return.json", {
      contentType: "application/json",
      body: JSON.stringify({
        snapshotDigest: fixture.provenance.snapshotDigest,
        branch,
        before,
        after,
        contract: "Same page, semantic detail, stable world coordinates, actual camera and visible reading identity after scope return.",
      }, null, 2),
    })
    h.identities({ scope: SYNTHETIC.scope, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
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
    const ancestors = h.workspace.locator("details.atw-map-breadcrumb")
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
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await expect(select).toHaveAttribute("aria-pressed", "true")
    const heading = inspector.getByRole("heading", { name: "atlas-route.ts", exact: true })
    const close = inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true })
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await expect(heading).toBeFocused()
    await expect(explorer).toHaveAttribute("data-reading-layout", "exclusive")
    await expect(explorer.locator(".atv-map-area")).toHaveAttribute("inert", "")
    await expect(explorer.locator(".atv-map-area")).toBeHidden()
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
    await h.go("explore", { target: SYNTHETIC.component })
    const explorer = h.surface("explorer")
    await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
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
    const camera = explorer.locator(".atv-canvas-scroll")
    const zoomIn = explorer.locator(".atv-map-camera > button").nth(1)
    const zoomOut = explorer.locator(".atv-map-camera > button").nth(0)
    const hitMeasurements: { phase: string; craft: Awaited<ReturnType<typeof observeMapCraft>> }[] = []
    for (const phase of ["reading", "zoomed", "minimum"] as const) {
      if (phase === "zoomed") {
        await zoomIn.click()
        await zoomIn.click()
        await expect.poll(async () => Number(await camera.getAttribute("data-camera-k"))).toBeGreaterThan(1)
      }
      if (phase === "minimum") {
        // Reach the declared camera minimum with the real controls; no test
        // writes a camera, style, connector coordinate, or hit corridor.
        for (let step = 0; step < 44; step++) await zoomOut.click()
        await expect(camera).toHaveAttribute("data-camera-k", "0.001")
      }
      const craft = await observeMapCraft(page)
      hitMeasurements.push({ phase, craft })
      for (const relation of craft.relations) expect(Math.abs(relation.hitScreenPx - 24), `${phase} corridor for ${relation.id}`).toBeLessThanOrEqual(0.1)
    }
    await testInfo.attach("atlas-map-hit-corridors.json", {
      contentType: "application/json",
      body: JSON.stringify({
        method: "Computed hit stroke multiplied by the rendered SVG screen transform, at authored, enlarged and minimum camera scale.",
        limitation: "This is a line corridor, not a claim of a 24 by 24 target. Named relation rows provide the equivalent keyboard and touch action.",
        measurements: hitMeasurements,
      }, null, 2),
    })
    await explorer.getByRole("button", { name: "Voltar à leitura", exact: true }).click()
    await expect.poll(async () => Number(await camera.getAttribute("data-camera-k"))).toBeGreaterThanOrEqual(1)
    await captureMap(page, testInfo, "after-scale-return", variant, insideIds)
    h.identities({ scope: SYNTHETIC.scope, relation: null, target: SYNTHETIC.component })
    h.healthy([])
    completed = true
  } finally {
    try { await h.finish(completed) } finally {
      try { await page.close() } finally { await fixture.dispose() }
    }
  }
})

test("Atlas Map distinguishes simultaneous homonyms at standard and overview detail @production-channel", async ({ page }, testInfo) => {
  requireProductionCI(testInfo)
  const variant = { width: 1440, height: 900, theme: "light" as const }
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  const catalog = syntheticSnapshot.catalog
  if (!catalog) throw new Error("The declared homonym scenario requires its catalog")
  const internal = `${SYNTHETIC.scope}/v2`
  const external = "modules/v2"
  const file = `${external}/index.ts`
  const directory = catalog.nodes.find((node) => node.id === internal)
  if (!directory) throw new Error("The internal v2 directory must exist before adding its homonym")
  const snapshot = {
    ...syntheticSnapshot,
    catalog: {
      ...catalog,
      nodes: [...catalog.nodes,
        { ...directory, id: "modules", path: "modules", label: "modules", parentId: ".", territoryIndex: null },
        { ...directory, id: external, path: external, label: "v2", parentId: "modules", territoryIndex: null },
        { ...directory, id: file, path: file, label: "index.ts", kind: "file" as const, parentId: external,
          indexed: true, dependencyId: file, territoryIndex: null },
      ],
      edges: [...catalog.edges,
        { from: ".", to: "modules", relation: "contains" as const, source: "git-index" as const },
        { from: "modules", to: external, relation: "contains" as const, source: "git-index" as const },
        { from: external, to: file, relation: "contains" as const, source: "git-index" as const },
        { from: file, to: SYNTHETIC.anchor, relation: "depends-on" as const, source: "code-index" as const },
      ],
      coverage: { ...catalog.coverage, extraction: { ...catalog.coverage.extraction,
        trackedFiles: (catalog.coverage.extraction.trackedFiles ?? 0) + 1,
        indexedFiles: (catalog.coverage.extraction.indexedFiles ?? 0) + 1,
      } },
    },
    children: { ...syntheticSnapshot.children,
      ".": [...(syntheticSnapshot.children["."] ?? []), "modules"],
      modules: ["v2"], [external]: ["index.ts"],
    },
  }
  fixture.setSnapshot(snapshot)
  fixture.provenance.snapshotDigest = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex")
  fixture.provenance.declaration += " This synthetic scenario adds modules/v2/index.ts as a consumer of atlas-route.ts, exposing two directories named v2 with distinct full paths in the same Map."
  const h = createCaptureHarness(page, testInfo, fixture, variant)
  let completed = false
  try {
    await h.go("explore", { target: SYNTHETIC.component })
    const explorer = h.surface("explorer")
    await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
    for (const detail of ["standard", "overview"] as const) {
      if (detail === "overview") await setDetail(explorer, detail)
      await expect(explorer).toHaveAttribute("data-detail-level", detail)
      await expect(explorer.locator('.atv-map-positioned-node article[data-path-required="true"]')).toHaveCount(2)
      for (const id of [internal, external]) {
        const card = explorer.locator(`.atv-map-positioned-node article[data-node-id="${id}"]`)
        const path = card.locator(".atv-node-path")
        await expect(card.locator(".atv-node-title strong")).toHaveText("v2")
        await expect(path).toHaveText(id)
        await expect(path).toBeVisible()
        await expect(path).toBeInViewport({ ratio: 1 })
        await expect.poll(() => path.evaluate((element) => {
          const bounds = element.getBoundingClientRect()
          const button = element.closest("button")!
          const hit = document.elementFromPoint((bounds.left + bounds.right) / 2, (bounds.top + bounds.bottom) / 2)
          return element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1 &&
            getComputedStyle(element).webkitLineClamp === "none" && !!hit && button.contains(hit)
        }), { message: `The complete discriminator ${id} stays visible and unobstructed at ${detail} detail` }).toBe(true)
      }
      h.identities({ scope: SYNTHETIC.scope, object: null, target: SYNTHETIC.component })
      await h.capture(`map-simultaneous-homonyms-${detail}`, explorer)
    }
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
  return explorer.locator(`:is(.atv-map-positioned-node, .atv-lane-inside) article[data-node-id="${id}"] button.atv-node-select`)
}

async function expectListRowVisible(row: Locator) {
  await expect.poll(() => row.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    const area = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent)
      const box = parent.getBoundingClientRect()
      const sx = box.width / parent.offsetWidth || 1
      const sy = box.height / parent.offsetHeight || 1
      if (/auto|scroll|hidden|clip/.test(style.overflowX)) {
        area.left = Math.max(area.left, box.left + parent.clientLeft * sx)
        area.right = Math.min(area.right, box.left + (parent.clientLeft + parent.clientWidth) * sx)
      }
      if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
        area.top = Math.max(area.top, box.top + parent.clientTop * sy)
        area.bottom = Math.min(area.bottom, box.top + (parent.clientTop + parent.clientHeight) * sy)
      }
    }
    const title = element.querySelector<HTMLElement>(".atv-node-title strong")!
    const range = document.createRange()
    range.selectNodeContents(title)
    const titleRects = [...range.getClientRects()]
    const within = (box: DOMRect) => box.left >= area.left - 1 && box.right <= area.right + 1
      && box.top >= area.top - 1 && box.bottom <= area.bottom + 1
    return {
      // Scroll offsets round to device pixels. This permits at most one CSS px
      // on an edge, while still requiring every name fragment to be uncovered.
      rowInside: bounds.width > 0 && bounds.height > 0 && within(bounds),
      nameVisible: titleRects.length > 0 && titleRects.every((box) => {
        const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2)
        return within(box) && !!hit && element.contains(hit)
      }),
    }
  }), { message: "Focused List row and its complete name remain visible within one CSS pixel of clipping edges" }).toEqual({ rowInside: true, nameVisible: true })
}

async function setDetail(explorer: Locator, detail: "overview" | "standard" | "detail") {
  await expect(explorer).toHaveAttribute("data-detail-level", /^(overview|standard|detail)$/)
  const options = explorer.locator("details.atv-map-options")
  await options.locator("summary").click()
  const select = explorer.getByRole("combobox", { name: "Detalhe do mapa", exact: true })
  await select.selectOption(detail)
  await select.press("Escape")
  await expect(options).toHaveJSProperty("open", false)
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
    const cards = [...explorer.querySelectorAll<HTMLElement>(".atv-map-positioned-node article[data-node-id]")]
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
      const card = explorer.querySelector<HTMLElement>(`.atv-map-positioned-node article[data-node-id="${CSS.escape(id)}"]`)!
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
      scale: canvas.getBoundingClientRect().width / canvas.offsetWidth / Number(explorer.querySelector<HTMLElement>(".atv-canvas-scroll")!.dataset.cameraK),
      cameraScale: Number(explorer.querySelector<HTMLElement>(".atv-canvas-scroll")!.dataset.cameraK),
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

async function observeMapCraft(page: Page) {
  return page.evaluate(() => {
    const explorer = document.querySelector<HTMLElement>('[data-atlas-v2="explorer"]')!
    const viewport = explorer.querySelector<HTMLElement>(".atv-canvas-scroll")!
    const world = explorer.querySelector<HTMLElement>(".atv-canvas")!
    const pixel = document.createElement("canvas")
    pixel.width = 1
    pixel.height = 1
    const context = pixel.getContext("2d", { willReadFrequently: true })!
    const paint = (color: string, base: number[], opacity = 1) => {
      context.clearRect(0, 0, 1, 1)
      context.globalAlpha = 1
      context.fillStyle = `rgb(${base[0]}, ${base[1]}, ${base[2]})`
      context.fillRect(0, 0, 1, 1)
      context.globalAlpha = opacity
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      context.globalAlpha = 1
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
    const screenScale = world.getBoundingClientRect().width / world.offsetWidth
    return {
      cameraScale: Number(viewport.dataset.cameraK),
      screenScale,
      surface,
      names: [...world.querySelectorAll<HTMLElement>("article[data-node-id]")].map((card) => {
        const title = card.querySelector<HTMLElement>(".atv-node-title strong")!
        const authoredPx = parseFloat(getComputedStyle(title).fontSize)
        return { id: card.dataset.nodeId, authoredPx, screenPx: authoredPx * screenScale }
      }),
      relations: [...world.querySelectorAll<SVGGElement>("svg.atv-connectors g[data-relation-id]")].map((group) => {
        const line = group.querySelector<SVGPathElement>(".atv-relation-line")!
        const hit = group.querySelector<SVGPathElement>(".atv-relation-hit")!
        const lineStyle = getComputedStyle(line)
        const transform = hit.getScreenCTM()!
        let opacity = parseFloat(lineStyle.strokeOpacity)
        for (let element: Element | null = line; element && element !== viewport; element = element.parentElement)
          opacity *= parseFloat(getComputedStyle(element).opacity)
        const stroke = paint(lineStyle.stroke, surface, opacity)
        const foreground = luminance(stroke)
        return {
          id: group.dataset.relationId,
          selected: line.classList.contains("selected"),
          stroke: lineStyle.stroke,
          compositedStroke: stroke,
          contrast: (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
          hitScreenPx: parseFloat(getComputedStyle(hit).strokeWidth) * Math.hypot(transform.a, transform.b),
        }
      }),
    }
  })
}

async function observeMap(page: Page, ids: readonly string[], tolerance = 1) {
  return page.evaluate(({ ids, tolerance }) => {
    const workspace = document.querySelector<HTMLElement>('.atw-workspace[data-atlas-experience="2"]')!
    const explorer = workspace.querySelector<HTMLElement>('[data-atlas-v2="explorer"]')!
    const main = workspace.closest<HTMLElement>("main.atw-main")!
    const scroller = explorer.querySelector<HTMLElement>(".atv-canvas-scroll")!
    const bar = workspace.querySelector<HTMLElement>(":scope > .atw-investigation-bar")
    const rect = (element: Element) => {
      const value = element.getBoundingClientRect()
      return { left: value.left, right: value.right, top: value.top, bottom: value.bottom, width: value.width, height: value.height }
    }
    const inspector = explorer.querySelector<HTMLElement>(".atv-inspector")
    const overlay = inspector?.getBoundingClientRect()
    const viewportBox = scroller.getBoundingClientRect()
    const excludeOverlay = (area: { left: number; right: number; top: number; bottom: number }) => {
      if (!overlay || overlay.width === 0 || overlay.height === 0 ||
          overlay.right <= area.left || overlay.left >= area.right || overlay.bottom <= area.top || overlay.top >= area.bottom) return area
      if (overlay.width > viewportBox.width * 0.75 && overlay.height > viewportBox.height * 0.65)
        return { ...area, right: area.left }
      if (overlay.height > viewportBox.height * 0.55 && overlay.left > viewportBox.left + viewportBox.width / 3)
        area.right = Math.min(area.right, overlay.left)
      if (overlay.width > viewportBox.width * 0.65 && overlay.top > viewportBox.top + viewportBox.height / 3)
        area.bottom = Math.min(area.bottom, overlay.top)
      return area
    }
    // Observe actual clipping and drawer occlusion, independently of the
    // camera's fit/reveal implementation. A covered card is not readable.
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
      return element !== scroller && scroller.contains(element) ? excludeOverlay(area) : area
    }
    const within = (box: { left: number; right: number; top: number; bottom: number; width: number; height: number }, area: ReturnType<typeof clip>) =>
      box.width > 0 && box.height > 0 && box.left >= area.left - tolerance && box.right <= area.right + tolerance &&
        box.top >= area.top - tolerance && box.bottom <= area.bottom + tolerance
    const scrollBounds = rect(scroller)
    const scrollClip = clip(scroller)
    const scaleX = scrollBounds.width / scroller.offsetWidth || 1
    const scaleY = scrollBounds.height / scroller.offsetHeight || 1
    const startX = scrollBounds.left + scroller.clientLeft * scaleX
    const startY = scrollBounds.top + scroller.clientTop * scaleY
    const readingArea = excludeOverlay({
      left: Math.max(scrollClip.left, startX),
      right: Math.min(scrollClip.right, startX + scroller.clientWidth * scaleX),
      top: Math.max(scrollClip.top, startY),
      bottom: Math.min(scrollClip.bottom, startY + scroller.clientHeight * scaleY),
    })
    const world = explorer.querySelector<HTMLElement>(".atv-canvas")!
    return {
      viewport: { width: innerWidth, height: innerHeight },
      documentWidth: document.documentElement.scrollWidth,
      workspace: rect(workspace),
      main: { ...rect(main), clientWidth: main.clientWidth, scrollWidth: main.scrollWidth, scrollTop: main.scrollTop },
      camera: { x: Number(scroller.dataset.cameraX), y: Number(scroller.dataset.cameraY), k: Number(scroller.dataset.cameraK) },
      world: {
        width: world.offsetWidth,
        height: world.offsetHeight,
        nodes: [...world.querySelectorAll<HTMLElement>(".atv-map-positioned-node")].map((node) => ({
          id: node.dataset.layoutNode,
          x: parseFloat(node.style.left),
          y: parseFloat(node.style.top),
          width: node.offsetWidth,
          height: node.querySelector<HTMLElement>("article")!.offsetHeight,
        })),
      },
      inspector: inspector ? rect(inspector) : null,
      readingArea: { ...readingArea, width: Math.max(0, readingArea.right - readingArea.left), height: Math.max(0, readingArea.bottom - readingArea.top) },
      scroll: { top: scroller.scrollTop, left: scroller.scrollLeft, height: scroller.clientHeight, width: scroller.clientWidth, contentHeight: scroller.scrollHeight },
      cards: ids.map((id) => {
        const card = explorer.querySelector<HTMLElement>(`.atv-map-positioned-node article[data-node-id="${CSS.escape(id)}"]`)!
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
          completeName: textRects.length > 0 && textRects.every((box) => {
            const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2)
            return within(box, clip(title)) && !!hit && card.contains(hit)
          }) && title.scrollWidth <= title.clientWidth + tolerance,
        }
      }),
    }
  }, { ids: [...ids], tolerance })
}

async function captureMap(
  page: Page,
  info: TestInfo,
  phase: string,
  variant: { width: number; height: number; theme: "light" | "dark" },
  ids: readonly string[],
  tolerance = 1,
) {
  const geometry = await observeMap(page, ids, tolerance)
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
      geometryToleranceCssPixels: tolerance,
      geometry,
    }, null, 2),
  })
}
