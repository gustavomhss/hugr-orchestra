import { expect, test, type Locator } from "@playwright/test"
import { SYNTHETIC, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

// Topology transcribed from the original native disposable @atlas/contracts
// catalogue in run 47942059445, artifact 16116452937, response SHA256
// 50834c513a967fe392f53120167430e9ea26336221b9d265c0fe3db514ebfeb2.
// Rebind only geometry-driving fields to a synthetic browser fixture; no
// claim of native index, installed artifact or original fact qualification.
const scope = "src"
const anchor = "src/status.ts"
const names = ["hash", "index", "pack", "status", "struct", "territory", "tier", "tool"] as const
const files = [".gitignore", "README.md", "TERRITORY-CATALOG.json", "package.json",
  ...names.map((name) => `src/${name}.ts`), "tsconfig.json"]
const dependencies = [
  ["struct", "hash"], ["territory", "tier"], ["index", "status"], ["index", "tool"],
  ["index", "struct"], ["index", "territory"], ["index", "tier"], ["index", "hash"],
  ["index", "pack"], ["hash", "hash"], ["pack", "status"], ["pack", "tier"], ["pack", "hash"], ["pack", "pack"],
] as const
const nodes = [".", scope, ...files].map((path) => ({
  id: path, path, label: path === "." ? "contracts" : path.split("/").at(-1)!,
  kind: path === "." ? "repo" as const : path === scope ? "directory" as const : "file" as const,
  parentId: path === "." ? null : path.startsWith("src/") ? scope : ".",
  tracked: true, indexed: path.startsWith("src/"), dependencyId: path.startsWith("src/") ? path : null,
  territoryIndex: null,
}))
const fixtureSnapshot: typeof syntheticSnapshot = {
  ...syntheticSnapshot,
  catalog: {
    ...syntheticSnapshot.catalog!,
    nodes,
    edges: [
      ...nodes.flatMap((node) => node.parentId ? [{ from: node.parentId, to: node.id, relation: "contains" as const, source: "git-index" as const }] : []),
      ...dependencies.map(([from, to]) => ({ from: `src/${from}.ts`, to: `src/${to}.ts`, relation: "depends-on" as const, source: "code-index" as const })),
    ],
  },
  facts: [{ ...syntheticSnapshot.facts[0]!, file: anchor, scope, tier: "T2", anchor: { kind: "file", qualifiedPath: anchor } }],
}

async function exposedCards(explorer: Locator) {
  return explorer.locator(".atv-map-positioned-node article[data-node-id]").evaluateAll((cards) => cards.flatMap((card) => {
    const button = card.querySelector<HTMLElement>(".atv-node-select")
    const title = card.querySelector<HTMLElement>(".atv-node-title strong")
    const view = card.closest(".atv-canvas-scroll")?.getBoundingClientRect()
    if (!button || !title || !view) return []
    const bounds = card.getBoundingClientRect()
    const text = title.getBoundingClientRect()
    const click = button.getBoundingClientRect()
    const inFrame = bounds.left >= Math.max(0, view.left) && bounds.right <= Math.min(innerWidth, view.right)
      && bounds.top >= Math.max(0, view.top) && bounds.bottom <= Math.min(innerHeight, view.bottom)
    const hit = (x: number, y: number) => button.contains(document.elementFromPoint(x, y))
    const usable = inFrame && hit((click.left + click.right) / 2, (click.top + click.bottom) / 2)
      && hit(text.left + 2, (text.top + text.bottom) / 2)
      && hit(text.right - 2, (text.top + text.bottom) / 2)
    return usable ? [(card as HTMLElement).dataset.nodeId] : []
  }))
}

for (const height of [684, 720]) {
  test(`Atlas first reading starts on a real card in the retained native topology at 1024x${height} @production-channel`, async ({ page }, info) => {
    if (!process.env.CI) throw new Error("Run through GitHub Actions test-ci")
    expect(info.config.metadata.bundle).toBe("production")
    await page.setViewportSize({ width: 1024, height })
    const variant = { width: 1024, height, theme: "light" as const, locale: "en" as const }
    const fixture = await setupSyntheticAtlas(page, variant.theme, { locale: "en" })
    fixture.setSnapshot(fixtureSnapshot)
    const h = createCaptureHarness(page, info, fixture, variant)
    let completed = false
    try {
      await h.go("explore", { scope: ".", target: "." })
      const explorer = h.surface("explorer")
      const canvas = explorer.locator(".atv-canvas-scroll")
      await expect(canvas).toHaveAttribute("data-ready", "true")
      const directory = explorer.locator('.atv-map-positioned-node article[data-node-id="src"] button.atv-node-select')
      await directory.click()
      await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", scope)
      await h.surface("inspector").getByRole("button", { name: "Enter scope", exact: true }).click()
      await expect(explorer.getByRole("searchbox")).toHaveAttribute("aria-label", "Search in src")
      await expect(canvas).toHaveAttribute("data-ready", "true")
      await expect(explorer.locator(".atv-map-positioned-node article[data-node-id]")).toHaveCount(8)
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      await h.capture("native-topology-initial", explorer)
      await expect(canvas).toHaveAttribute("data-camera-k", "1")
      await expect.poll(() => exposedCards(explorer), { message: "Initial 100% reading must expose an actual complete clickable card, not just the arcs" }).not.toEqual([])
      // A distant file is not necessarily on screen at reading scale. Navigate
      // explicitly with the public Fit action rather than asking Playwright to
      // scroll a transformed/overflow-hidden map behind the user's back.
      await explorer.getByRole("button", { name: "Fit graph", exact: true }).click()
      await expect.poll(() => exposedCards(explorer)).toContain(anchor)
      const target = explorer.locator(`.atv-map-positioned-node article[data-node-id="${anchor}"] button.atv-node-select`)
      await target.click()
      await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", anchor)
      await expect(h.surface("inspector").getByRole("heading", { name: "status.ts", exact: true })).toBeVisible()
      await h.capture("native-topology-selected", h.surface("inspector"))
      await h.surface("inspector").getByRole("button", { name: "Close object details", exact: true }).click()
      await expect(h.surface("inspector")).toHaveCount(0)
      await expect(target).toBeFocused()
      await expect.poll(() => canvas.evaluate((element) => [element.scrollLeft, element.scrollTop])).toEqual([0, 0])
      expect(fixture.requests.filter((request) => request.method === "POST")).toEqual([])
      h.healthy(["native-topology-initial", "native-topology-selected"])
      completed = true
    } finally {
      try { await h.finish(completed) } finally { try { await page.close() } finally { await fixture.dispose() } }
    }
  })
}
