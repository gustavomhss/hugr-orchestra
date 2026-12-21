import { createHash } from "node:crypto"
import { expect, test, type Locator, type TestInfo } from "@playwright/test"
import { SYNTHETIC, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({ locale: "pt-BR", contextOptions: { reducedMotion: "reduce" } })

const missing = `${SYNTHETIC.scope}/removed/atlas-route.ts`
const homonym = `${SYNTHETIC.scope}/v2/atlas-route.ts`
const unavailableTitle = "Objeto indisponível nesta leitura"

for (const variant of [
  { width: 1440, height: 900, theme: "light" as const, mode: "map" as const, filter: "", back: "Voltar ao mapa" },
  { width: 390, height: 900, theme: "light" as const, mode: "list" as const, filter: "", back: "Voltar à lista" },
  { width: 390, height: 900, theme: "dark" as const, mode: "map" as const, filter: "atlas-route", back: "Voltar aos resultados" },
]) {
  test(`Atlas preserves an unavailable object identity and returns to ${variant.mode}${variant.filter ? " results" : ""} at ${variant.width}px @production-channel`, async ({ page }, testInfo) => {
    requireProductionCI(testInfo)
    await page.setViewportSize({ width: variant.width, height: variant.height })
    const fixture = await setupSyntheticAtlas(page, variant.theme)
    const h = createCaptureHarness(page, testInfo, fixture, variant)
    let completed = false
    try {
      await h.go("explore", {
        object: missing,
        target: SYNTHETIC.component,
        impact: SYNTHETIC.consumer,
        mapMode: variant.mode,
        ...(variant.filter ? { mapFilter: variant.filter } : {}),
      })
      const explorer = h.surface("explorer")
      const unavailable = h.surface("object-unavailable")
      await expect(unavailable).toHaveAttribute("data-requested-object", missing)
      await expect(unavailable.getByRole("heading", { name: unavailableTitle, exact: true })).toBeFocused()
      await expect(unavailable.locator(".atv-identity-code")).toHaveText(missing)
      await expect(h.surface("inspector")).toHaveCount(0)
      await expect(explorer.locator('.atv-node-select[aria-pressed="true"]')).toHaveCount(0)
      const back = unavailable.getByRole("button", { name: variant.back, exact: true })
      await expect(back).toBeInViewport({ ratio: 1 })
      h.identities({ scope: SYNTHETIC.scope, object: missing, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
      await testInfo.attach(`atlas-unavailable-deep-link-${variant.mode}-${variant.width}.png`, {
        body: await page.screenshot({ fullPage: false, animations: "disabled" }),
        contentType: "image/png",
      })

      if (variant.width === 1440) await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
      const before = variant.width === 1440 ? await camera(explorer) : undefined
      await back.click()
      await expect(unavailable).toHaveCount(0)
      await expect(explorer.locator(".atv-map-area")).toBeVisible()
      await expect(explorer.locator(".atv-map-area")).not.toHaveAttribute("inert", "")
      h.identities({ scope: SYNTHETIC.scope, object: null, target: SYNTHETIC.component, impact: SYNTHETIC.consumer, mapMode: variant.mode })
      if (variant.mode === "map" && !variant.filter) {
        await expect(explorer.locator(".atv-canvas-scroll")).toBeFocused()
        await expect.poll(() => camera(explorer)).toEqual(before)
      } else {
        await expect(explorer.locator(".atv-search input")).toBeFocused()
        await expect(explorer.locator(".atv-search input")).toHaveValue(variant.filter)
      }
      if (variant.filter) {
        h.identities({ mapFilter: variant.filter })
        await expect(h.surface("explorer-search").locator(`article[data-node-id="${SYNTHETIC.anchor}"]`)).toBeVisible()
      }
      await expect(h.surface("inspector")).toHaveCount(0)
      await expect(explorer.locator('.atv-node-select[aria-pressed="true"]')).toHaveCount(0)
      h.healthy([])
      completed = true
    } finally {
      try { await h.finish(completed) } finally {
        try { await page.close() } finally { await fixture.dispose() }
      }
    }
  })
}

for (const width of [1440, 390]) {
  test(`Atlas explains an object removed by an in-place read refresh at ${width}px @production-channel`, async ({ page }, testInfo) => {
    requireProductionCI(testInfo)
    const variant = { width, height: 900, theme: "light" as const }
    await page.setViewportSize({ width, height: variant.height })
    // The production controller rereads on window focus once the previous read
    // is at least one minute old. Advance its clock, not application state.
    await page.clock.install({ time: new Date("2026-12-05T18:00:00.000Z") })
    const fixture = await setupSyntheticAtlas(page, variant.theme)
    const initial = withHomonym()
    fixture.setSnapshot(initial)
    fixture.provenance.snapshotDigest = createHash("sha256").update(JSON.stringify(initial)).digest("hex")
    fixture.provenance.declaration += " This scenario includes a second atlas-route.ts at a distinct full path before removing only the selected object from a later read."
    const h = createCaptureHarness(page, testInfo, fixture, variant)
    let pending: ReturnType<typeof fixture.holdNext> | undefined
    let completed = false
    try {
      await h.go("explore", { target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
      const explorer = h.surface("explorer")
      await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
      const object = explorer.locator(`article[data-node-id="${SYNTHETIC.anchor}"] .atv-node-select`)
      await object.focus()
      await object.press("Space")
      const reader = h.surface("inspector")
      await expect(reader).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
      if (width === 1440) await explorer.locator(".atv-reader-entry").press("Enter")
      await expect(reader.getByRole("heading", { name: "atlas-route.ts", exact: true })).toBeFocused()
      const before = await camera(explorer)
      const href = page.url()
      const removed = withoutSelected(initial)
      fixture.setSnapshot(removed)
      pending = fixture.holdNext("GET", "/api/atlas/snapshot")
      await page.clock.setSystemTime(new Date("2026-12-05T18:02:00.000Z"))
      await page.evaluate(() => window.dispatchEvent(new Event("focus")))
      await pending.requested
      await expect(h.surface("object-unavailable")).toHaveCount(0)
      pending.release()
      pending = undefined

      const unavailable = h.surface("object-unavailable")
      await expect(unavailable).toHaveAttribute("data-requested-object", SYNTHETIC.anchor)
      await expect(unavailable.getByRole("heading", { name: unavailableTitle, exact: true })).toBeFocused()
      await expect(unavailable.locator(".atv-identity-code")).toHaveText(SYNTHETIC.anchor)
      await expect(reader).toHaveCount(0)
      await expect(page).toHaveURL(href)
      await expect.poll(() => camera(explorer)).toEqual(before)
      await expect(explorer.locator('.atv-node-select[aria-pressed="true"]')).toHaveCount(0)
      h.identities({ scope: SYNTHETIC.scope, object: SYNTHETIC.anchor, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
      await testInfo.attach(`atlas-unavailable-refresh-${width}.json`, {
        contentType: "application/json",
        body: JSON.stringify({
          oldManifest: initial.readManifest?.manifestId,
          newManifest: removed.readManifest?.manifestId,
          removedIdentity: SYNTHETIC.anchor,
          remainingHomonym: homonym,
          refreshedSnapshotDigest: createHash("sha256").update(JSON.stringify(removed)).digest("hex"),
          before,
          after: await camera(explorer),
          method: "Production window-focus revalidation after its 60-second freshness interval, with a held real snapshot response; no reload or camera injection.",
        }, null, 2),
      })
      await testInfo.attach(`atlas-unavailable-refresh-${width}.png`, {
        body: await page.screenshot({ fullPage: false, animations: "disabled" }),
        contentType: "image/png",
      })
      await unavailable.getByRole("button", { name: "Voltar ao mapa", exact: true }).click()
      await expect(unavailable).toHaveCount(0)
      await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
      await expect(explorer.locator(".atv-canvas-scroll")).toBeFocused()
      await expect.poll(() => camera(explorer)).toEqual(before)
      h.identities({ scope: SYNTHETIC.scope, object: null, target: SYNTHETIC.component, impact: SYNTHETIC.consumer })
      await explorer.locator(".atv-search input").fill("atlas-route.ts")
      await expect(h.surface("explorer-search").locator(`article[data-node-id="${homonym}"]`)).toBeVisible()
      await expect(h.surface("explorer-search").locator(`article[data-node-id="${SYNTHETIC.anchor}"]`)).toHaveCount(0)
      await expect(h.surface("inspector")).toHaveCount(0)
      await expect(explorer.locator('.atv-node-select[aria-pressed="true"]')).toHaveCount(0)
      h.healthy([])
      completed = true
    } finally {
      pending?.release()
      try { await h.finish(completed) } finally {
        try { await page.close() } finally { await fixture.dispose() }
      }
    }
  })
}

function requireProductionCI(info: TestInfo) {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(info.config.metadata.bundle).toBe("production")
}

async function camera(explorer: Locator) {
  return explorer.locator(".atv-canvas-scroll").evaluate((element) => {
    const viewport = element as HTMLElement
    return { k: Number(viewport.dataset.cameraK), x: Number(viewport.dataset.cameraX), y: Number(viewport.dataset.cameraY) }
  })
}

function withHomonym() {
  const catalog = syntheticSnapshot.catalog
  if (!catalog) throw new Error("The object-removal scenario requires its declared catalog")
  const template = catalog.nodes.find((node) => node.id === SYNTHETIC.anchor)
  if (!template) throw new Error("The selected object must exist before the removal scenario")
  return {
    ...syntheticSnapshot,
    catalog: {
      ...catalog,
      nodes: [...catalog.nodes, { ...template, id: homonym, path: homonym, parentId: `${SYNTHETIC.scope}/v2`, dependencyId: homonym }],
      edges: [...catalog.edges, { from: `${SYNTHETIC.scope}/v2`, to: homonym, relation: "contains" as const, source: "git-index" as const }],
      coverage: {
        ...catalog.coverage,
        extraction: {
          ...catalog.coverage.extraction,
          trackedFiles: (catalog.coverage.extraction.trackedFiles ?? 0) + 1,
          indexedFiles: (catalog.coverage.extraction.indexedFiles ?? 0) + 1,
        },
      },
    },
    children: { ...syntheticSnapshot.children, [`${SYNTHETIC.scope}/v2`]: [...(syntheticSnapshot.children[`${SYNTHETIC.scope}/v2`] ?? []), "atlas-route.ts"] },
  }
}

function withoutSelected(snapshot: ReturnType<typeof withHomonym>) {
  const manifest = snapshot.readManifest
  if (!manifest?.code) throw new Error("The object-removal scenario requires its declared manifest and code reading")
  const revision = "3333333333333333333333333333333333333333"
  const manifestId = "synthetic-ui-manifest-object-removed"
  return {
    ...snapshot,
    head: revision,
    builtAt: revision,
    gen: snapshot.gen + 1,
    readManifest: {
      ...manifest,
      manifestId,
      code: { ...manifest.code, revision, tree: "synthetic-tree-object-removed", trackedDigest: "synthetic-tracked-object-removed" },
      consistency: { ...manifest.consistency, state: "mixed" as const },
    },
    catalog: {
      ...snapshot.catalog,
      manifestId,
      nodes: snapshot.catalog.nodes.filter((node) => node.id !== SYNTHETIC.anchor),
      edges: snapshot.catalog.edges.filter((edge) => edge.from !== SYNTHETIC.anchor && edge.to !== SYNTHETIC.anchor),
      coverage: {
        ...snapshot.catalog.coverage,
        universe: { ...snapshot.catalog.coverage.universe, revisions: [revision] },
        extraction: {
          ...snapshot.catalog.coverage.extraction,
          trackedFiles: (snapshot.catalog.coverage.extraction.trackedFiles ?? 0) - 1,
          indexedFiles: (snapshot.catalog.coverage.extraction.indexedFiles ?? 0) - 1,
        },
      },
    },
    children: { ...snapshot.children, [SYNTHETIC.scope]: (snapshot.children[SYNTHETIC.scope] ?? []).filter((name) => name !== "atlas-route.ts") },
    dependents: Object.fromEntries(Object.entries(snapshot.dependents).filter(([id]) => id !== SYNTHETIC.anchor)),
    dependentCount: Object.fromEntries(Object.entries(snapshot.dependentCount).filter(([id]) => id !== SYNTHETIC.anchor)),
  }
}
