import { writeFile } from "node:fs/promises"
import { cpus, totalmem } from "node:os"
import { expect, test } from "@playwright/test"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { ATLAS_CORPUS_ANCHOR, ATLAS_CORPUS_SCOPE, createAtlasCorpus } from "./atlas-v2-corpus.fixture"
import { measureAtlasPaint } from "./atlas-v2-paint.probe"

// The targets were frozen at BASE. This profile extends the original real-source corpus to the whole
// Atlas UI source tree before measurement; it is not a synthetic graph or a claim of universal scale.
test("Atlas 2 meets fixed interaction budgets on the indexed Atlas source tree @production-channel", async ({
  browser,
  baseURL,
}, testInfo) => {
  test.setTimeout(600_000)
  if (!process.env.CI) throw new Error("Run Atlas budgets through the GitHub Actions test-ci runner")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const corpus = await createAtlasCorpus({ profile: "atlas-ui-source-tree" })
  const samples: { kind: "initial" | "selection" | "cachedScope"; milliseconds: number; [key: string]: unknown }[] = []
  const results = () =>
    Object.entries({ initial: 2000, selection: 100, cachedScope: 500 }).map(([kind, budgetMs]) => {
      const values = samples
        .filter((sample) => sample.kind === kind)
        .map((sample) => sample.milliseconds)
        .sort((a, b) => a - b)
      return { kind, count: values.length, budgetMs, p95Ms: values[Math.ceil(values.length * 0.95) - 1] ?? null }
    })
  const scope = ATLAS_CORPUS_SCOPE
  const nested = `${scope}/v2`
  const node = (id: string) => `[data-atlas-v2="explorer"] article[data-node-id="${id}"] button.atv-node-select`
  const heading = (id: string) => `[data-atlas-v2="explorer"] .atv-page-heading h1[title="${id}"]`
  const href = new URL(atlasHref("explore", "", { experience: "2", scope, target: scope }), baseURL).href
  try {
    for (let index = 0; index < 20; index++) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        reducedMotion: "reduce",
        locale: "pt-BR",
      })
      try {
        const page = await context.newPage()
        await corpus.setupPage(page, "light")
        samples.push({
          kind: "initial",
          ...(await measureAtlasPaint(
            page,
            {
              name: `atlas-initial-${index}`,
              navigation: true,
              ready: [heading(scope), '[data-atlas-v2="explorer"] .atv-lane-inside article'],
            },
            async () => {
              await page.goto(href)
              await expect(page.locator('.atw-workspace[data-atlas-experience="2"]')).toHaveAttribute(
                "data-manifest-id",
                corpus.snapshot.readManifest.manifestId,
              )
              await expect(page.locator(node(ATLAS_CORPUS_ANCHOR))).toBeEnabled()
            },
          )),
        })
      } finally {
        await context.close()
      }
    }
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
      locale: "pt-BR",
    })
    try {
      const page = await context.newPage()
      await corpus.setupPage(page, "light")
      await page.goto(href)
      await expect(page.locator(node(ATLAS_CORPUS_ANCHOR))).toBeEnabled()
      for (let index = 0; index < 40; index++) {
        const id = index % 2 === 0 ? ATLAS_CORPUS_ANCHOR : `${scope}/atlas-api.ts`
        samples.push({
          kind: "selection",
          ...(await measureAtlasPaint(
            page,
            {
              name: `atlas-selection-${index}`,
              trigger: node(id),
              ready: [`[data-atlas-v2="inspector"][data-selected-id="${id}"]`, `${node(id)}[aria-pressed="true"]`],
            },
            async () => {
              await page.locator(node(id)).click()
              await expect(page.locator('[data-atlas-v2="inspector"]')).toHaveAttribute("data-selected-id", id)
            },
          )),
        })
      }
      // Visit each scope before the measured alternation. Both views use the same captured native catalog.
      const drill = `[data-atlas-v2="explorer"] article[data-node-id="${nested}"] button.atv-node-drill`
      await page.locator(drill).click()
      await expect(page.locator(heading(nested))).toBeVisible()
      await page.locator(".atv-breadcrumb").getByRole("button", { name: "atlas", exact: true }).click()
      await expect(page.locator(heading(scope))).toBeVisible()
      const requests = corpus.requests.length
      for (let index = 0; index < 40; index++) {
        const down = index % 2 === 0
        const id = down ? nested : scope
        const trigger = down ? drill : ".atv-breadcrumb button"
        samples.push({
          kind: "cachedScope",
          ...(await measureAtlasPaint(
            page,
            {
              name: `atlas-scope-${index}`,
              trigger,
              ready: [heading(id), '[data-atlas-v2="explorer"] .atv-lane-inside article'],
            },
            async () => {
              if (down) await page.locator(drill).click()
              else await page.locator(".atv-breadcrumb").getByRole("button", { name: "atlas", exact: true }).click()
              await expect(page.locator(heading(id))).toBeVisible()
            },
          )),
        })
      }
      expect(corpus.requests.slice(requests).filter((request) => request.path === "/api/atlas/snapshot")).toEqual([])
    } finally {
      await context.close()
    }
  } finally {
    const path = testInfo.outputPath("atlas-v2-budget-receipt.json")
    await writeFile(
      path,
      JSON.stringify(
        {
          schemaVersion: 1,
          contract: "AT2-R1",
          source: process.env.GITHUB_SHA,
          method:
            "Renderer Paint after exact DOM readiness; navigation uses browser time origin, interactions use the capture-phase click. Playwright/assertion/screenshot completion time is excluded.",
          statistic:
            "Nearest-rank p95; all samples retained, no outlier removal; 20 initial and 40 per local interaction.",
          limits: [
            "Production bundle in Linux Chromium, 1440×900/light/reduced motion",
            "Whole Atlas UI real source corpus with native SCIP; partial extraction remains explicit",
            "Not a full production-store or other-machine scale certificate",
          ],
          environment: { browser: browser.version(), cpus: cpus().length, cpu: cpus()[0]?.model, ramBytes: totalmem() },
          corpus: corpus.provenance,
          manifest: corpus.snapshot.readManifest,
          objects: corpus.snapshot.catalog.nodes.length,
          relations: corpus.snapshot.catalog.edges.length,
          results: results(),
          samples,
        },
        null,
        2,
      ) + "\n",
    )
    await testInfo.attach("Atlas fixed product budget receipt", { path, contentType: "application/json" })
    await corpus.dispose()
  }
  for (const result of results()) {
    expect(result.count, `${result.kind}: complete sample`).toBe(result.kind === "initial" ? 20 : 40)
    expect(result.p95Ms, `${result.kind}: fixed p95 budget`).not.toBeNull()
    expect(result.p95Ms!, `${result.kind}: fixed p95 budget`).toBeLessThanOrEqual(result.budgetMs)
  }
})
