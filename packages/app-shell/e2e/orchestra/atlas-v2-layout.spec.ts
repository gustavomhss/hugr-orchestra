import { writeFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import {
  ATLAS_CORPUS_ANCHOR,
  ATLAS_CORPUS_OWNER,
  ATLAS_CORPUS_SCOPE,
  createAtlasCorpus,
} from "./atlas-v2-corpus.fixture"
import { captureAtlasLayoutExperiment } from "./atlas-v2-layout.fixture"

// Camera comparison v2 is independent of B08 captures and does not replace the historical B06 receipt.
test("Atlas compares current camera-world layout with ELK @production-channel", async ({
  browser,
  baseURL,
}, testInfo) => {
  test.setTimeout(600_000)
  if (!process.env.CI) throw new Error("Run this experiment through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(baseURL).toBeTruthy()
  const cleanup: (() => Promise<void>)[] = []
  const outcome = { primaryFailed: false }
  const errors: string[] = []
  try {
    const corpus = await createAtlasCorpus()
    cleanup.push(() => corpus.dispose())
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: "light",
      locale: "pt-BR",
      reducedMotion: "reduce",
    })
    cleanup.unshift(() => context.close())
    const page = await context.newPage()
    page.setDefaultTimeout(10_000)
    page.setDefaultNavigationTimeout(30_000)
    page.on("pageerror", (error) => errors.push(error.message))
    await corpus.setupPage(page, "light")
    await page.goto(
      new URL(
        atlasHref("explore", "", {
          experience: "2",
          scope: ATLAS_CORPUS_SCOPE,
          target: ATLAS_CORPUS_SCOPE,
          impact: ATLAS_CORPUS_ANCHOR,
        }),
        baseURL,
      ).href,
    )
    const workspace = page.locator('.atw-workspace[data-atlas-experience="2"]')
    const explorer = workspace.locator('[data-atlas-v2="explorer"]')
    await expect(workspace).toHaveAttribute("data-manifest-id", corpus.snapshot.readManifest.manifestId)
    await expect(page.locator("html")).toHaveAttribute("data-color-scheme", "light")
    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR")
    await expect(explorer.locator("[data-presentation]")).toHaveAttribute("data-presentation", "map")
    await expect(explorer.locator("details[data-coverage]")).toHaveAttribute("data-coverage", "partial")
    const select = explorer.locator(`article[data-node-id="${ATLAS_CORPUS_ANCHOR}"] button.atv-node-select`)
    // The map owns its camera; locator.click's implicit DOM scroll must not
    // move the viewport away from that camera. Reveal the object via the
    // supported focus path before delivering a real pointer activation.
    const viewport = explorer.locator('.atv-canvas-scroll[data-presentation="map"]')
    await expect(viewport).toHaveAttribute("data-ready", "true")
    await expect(select).toBeEnabled()
    await select.focus()
    await expect(select).toBeFocused()
    await expect(select).toBeInViewport({ ratio: 1 })
    await expect.poll(() => select.evaluate((button) => {
      const rect = button.getBoundingClientRect()
      const target = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
      const viewport = button.closest(".atv-canvas-scroll")!
      return { exposed: !!target && button.contains(target), left: viewport.scrollLeft, top: viewport.scrollTop }
    })).toEqual({ exposed: true, left: 0, top: 0 })
    await select.click()
    const inspector = explorer.locator('[data-atlas-v2="inspector"]')
    await expect(inspector).toHaveAttribute("data-selected-id", ATLAS_CORPUS_ANCHOR)
    await expect(select).toHaveAttribute("aria-pressed", "true")
    await expect(inspector).toContainText(ATLAS_CORPUS_OWNER)
    expect(new URL(page.url()).searchParams.get("scope")).toBe(ATLAS_CORPUS_SCOPE)
    expect(new URL(page.url()).searchParams.get("object")).toBe(ATLAS_CORPUS_ANCHOR)
    const experiment = await captureAtlasLayoutExperiment(page, testInfo, corpus.snapshot)
    await expect(workspace).toHaveAttribute("data-manifest-id", corpus.snapshot.readManifest.manifestId)
    await expect(inspector).toHaveAttribute("data-selected-id", ATLAS_CORPUS_ANCHOR)
    expect(new URL(page.url()).searchParams.get("scope")).toBe(ATLAS_CORPUS_SCOPE)
    expect(corpus.requests.some((request) => request.path === "/api/atlas/snapshot" && request.status === 200)).toBe(
      true,
    )
    expect(
      corpus.requests.filter(
        (request) =>
          request.status !== 200 && !(request.path === "/api/atlas/genesis/knowledge" && request.status === 501),
      ),
    ).toEqual([])
    expect(errors).toEqual([])
    const manifest = testInfo.outputPath("atlas-v2-camera-layout-manifest.json")
    await writeFile(
      manifest,
      JSON.stringify(
        {
          schemaVersion: 2,
          contract: "AT2-R1 / camera layout diagnostic v2",
          purpose: "Bounded camera-world engine comparison, independent of B06 historical acceptance and B08 product captures",
          status: "MEASURED_PENDING_REVIEW",
          baseGate: "NOT_REASSESSED",
          producedAt: new Date().toISOString(),
          runtime: { node: process.version, browser: browser.version(), bundle: testInfo.config.metadata.bundle },
          provenance: corpus.provenance,
          readManifest: corpus.snapshot.readManifest,
          catalogCoverage: corpus.snapshot.catalog.coverage,
          experiment,
          nativeHttpRequests: corpus.requests,
          browserErrors: errors,
        },
        null,
        2,
      ) + "\n",
    )
    await testInfo.attach("Atlas native corpus and bounded camera layout experiment v2", {
      path: manifest,
      contentType: "application/json",
    })
  } catch (error) {
    outcome.primaryFailed = true
    throw error
  } finally {
    const failures: unknown[] = []
    // Close the browser before the native server/store, and try both even when the first close fails.
    for (const close of cleanup) {
      try {
        await close()
      } catch (error) {
        failures.push(error)
      }
    }
    if (failures.length && outcome.primaryFailed)
      console.error("Atlas layout cleanup also failed; preserving the original test error", failures)
    if (failures.length && !outcome.primaryFailed) throw new AggregateError(failures, "Atlas layout cleanup failed")
  }
})
