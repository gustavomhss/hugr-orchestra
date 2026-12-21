import { expect, test } from "@playwright/test"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { armClick, captureUsefulBitmap, nodeCard } from "../performance/atlas/atlas-measurement"
import type { AtlasSample } from "../performance/atlas/atlas-measurement"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"

test.use({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

// This exercises the real measurement helper against the production UI with synthetic data.
// It qualifies element/manifest binding and trusted input, never native performance or budgets.
test("Atlas bitmap measurement binds the current workspace and selection @production-channel", async ({
  page,
  baseURL,
}, testInfo) => {
  if (!process.env.CI) throw new Error("Run this regression through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(baseURL).toBeTruthy()
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const fixture = await setupSyntheticAtlas(page, "light")
  const cdp = await page.context().newCDPSession(page)
  const samples: AtlasSample[] = [
    {
      operation: "indexedFirstUsefulMap",
      index: 0,
      expected: { manifestId: SYNTHETIC.manifest, scope: SYNTHETIC.scope, card: SYNTHETIC.anchor, selection: null },
      state: "measuring",
    },
    {
      operation: "localSelection",
      index: 0,
      expected: {
        manifestId: SYNTHETIC.manifest,
        scope: SYNTHETIC.scope,
        card: SYNTHETIC.anchor,
        selection: SYNTHETIC.anchor,
      },
      state: "measuring",
    },
  ]
  try {
    await page.goto(new URL(atlasHref("explore", "", { scope: SYNTHETIC.scope }), baseURL).href)
    await captureUsefulBitmap(page, cdp, testInfo, samples[0]!)

    const action = nodeCard(page, SYNTHETIC.anchor).locator(".atv-node-select")
    await armClick(action)
    await action.click()
    await captureUsefulBitmap(page, cdp, testInfo, samples[1]!)

    for (const sample of samples) {
      expect(sample.state).toBe("observed")
      expect(sample.before?.manifestId).toBe(SYNTHETIC.manifest)
      expect(sample.after?.manifestId).toBe(SYNTHETIC.manifest)
      expect(sample.before?.selection).toBe(sample.expected.selection)
      expect(sample.after?.selection).toBe(sample.expected.selection)
      await testInfo.attach(`${sample.operation}.png`, { path: sample.bitmap!.path, contentType: "image/png" })
    }
    expect(samples[1]!.input?.isTrusted).toBe(true)
    expect(fixture.unexpected).toEqual([])
    expect(errors).toEqual([])
    await testInfo.attach("atlas-measurement-binding.json", {
      contentType: "application/json",
      body: Buffer.from(
        JSON.stringify(
          {
            qualification: "INSTRUMENTATION_REGRESSION_ONLY_NOT_PERFORMANCE",
            provenance: fixture.provenance,
            bundle: testInfo.config.metadata.bundle,
            samples,
            unexpected: fixture.unexpected,
            pageErrors: errors,
          },
          null,
          2,
        ),
      ),
    })
  } finally {
    try {
      await cdp.detach()
    } finally {
      try {
        await page.close()
      } finally {
        await fixture.dispose()
      }
    }
  }
})
