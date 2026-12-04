import { createHash } from "node:crypto"
import { expect, test, type Locator } from "@playwright/test"
import { Schema } from "effect"
import { AtlasSnapshot } from "@orchestra/schema/atlas-screen"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { ATLAS_ICONS, type AtlasIconName } from "../../src/orchestra/chapters/atlas/kit/icons"
import { nodeCard, readyView } from "../performance/atlas/atlas-measurement"
import { SYNTHETIC, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import type { SyntheticAtlas } from "./atlas-v2-synthetic.fixture"

test.describe.configure({ retries: 0 })
test.use({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

// The shipped AtlasPage consumes synthetic HTTP responses. No controller, model or memo is rebuilt in the test.
test("Atlas refresh replaces label and relations under the same HEAD and manifest while keeping selection @production-channel", async ({
  page,
  baseURL,
}, testInfo) => {
  if (!process.env.CI) throw new Error("Run through GitHub Actions test-ci, never locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(testInfo.retry).toBe(0)
  expect(baseURL).toBeTruthy()
  const original = JSON.stringify(syntheticSnapshot)
  const catalog = syntheticSnapshot.catalog
  if (!catalog) throw new Error("The existing synthetic fixture must provide its catalog")
  const partner = `${SYNTHETIC.scope}/v2/explorer.tsx`
  const label = "Navegação atualizada · cenário sintético"
  expect(catalog.nodes.filter((node) => node.id === SYNTHETIC.anchor)).toHaveLength(1)
  expect(catalog.nodes.filter((node) => node.id === partner)).toHaveLength(1)
  expect(catalog.edges.filter((edge) =>
    edge.relation === "depends-on" && edge.from === SYNTHETIC.consumer && edge.to === SYNTHETIC.anchor,
  )).toHaveLength(1)
  const replacement = Schema.decodeUnknownSync(AtlasSnapshot)({
    ...syntheticSnapshot,
    catalog: {
      ...catalog,
      coverage: { ...catalog.coverage, classification: "unknown" },
      nodes: catalog.nodes.map((node) => node.id === SYNTHETIC.anchor ? { ...node, label } : node),
      edges: catalog.edges.map((edge) =>
        edge.relation === "depends-on" && edge.from === SYNTHETIC.consumer && edge.to === SYNTHETIC.anchor
          ? { ...edge, from: SYNTHETIC.anchor, to: partner }
          : edge,
      ),
    },
    dependents: {
      ...syntheticSnapshot.dependents,
      [SYNTHETIC.anchor]: [SYNTHETIC.component],
      [partner]: [SYNTHETIC.anchor],
    },
    dependentCount: {
      ...syntheticSnapshot.dependentCount,
      [SYNTHETIC.anchor]: 1,
      [partner]: 1,
    },
  })
  expect(replacement.head).toBe(syntheticSnapshot.head)
  expect(replacement.readManifest).toEqual(syntheticSnapshot.readManifest)
  expect(replacement.catalog?.manifestId).toBe(catalog.manifestId)
  expect(JSON.stringify(replacement)).not.toBe(original)
  const errors: string[] = []
  const completed: string[] = []
  const captures: { stage: string; sha256: string; url: string }[] = []
  const cleanup: { resource: string; complete: boolean; error?: string }[] = []
  let fixture: SyntheticAtlas | undefined
  let failure: unknown
  page.on("pageerror", (error) => errors.push(error.message))
  try {
    const input = await setupSyntheticAtlas(page, "light")
    fixture = input
    // Only Date is fixed. Timers and renderer clocks keep running; this is a functional refresh scenario.
    await page.clock.setFixedTime(new Date(SYNTHETIC.now))
    await page.goto(new URL(atlasHref("explore", "", { scope: SYNTHETIC.scope }), baseURL).href)
    const workspace = page.locator('.atw-workspace[data-atlas-experience="2"]')
    const explorer = workspace.locator('[data-atlas-v2="explorer"]')
    const selected = nodeCard(page, SYNTHETIC.anchor)
    const coverage = explorer.locator(":scope > .atv-read-strip > details.atv-read-context")
    const coverageIcon = coverage.locator(".atv-coverage > svg")
    const fileIcons = selected.locator(".atv-node-icon > svg, .atv-kind > svg")
    const checkGlyph = async (icon: Locator, name: AtlasIconName) => {
      await expect(icon).toHaveAttribute("viewBox", "0 0 16 16")
      await expect(icon).toHaveAttribute("aria-hidden", "true")
      await expect(icon).toHaveClass("wf-ic")
      const content = await icon.evaluate((element, markup) => {
        const original = document.createElementNS("http://www.w3.org/2000/svg", "svg")
        original.innerHTML = markup
        return {
          observed: element.innerHTML,
          original: original.innerHTML,
          namespace: [element, ...element.querySelectorAll("*")].map((node) => node.namespaceURI),
        }
      }, ATLAS_ICONS[name])
      expect(content.observed).toBe(content.original)
      expect(content.namespace.every((namespace) => namespace === "http://www.w3.org/2000/svg")).toBe(true)
    }
    const checkFileIcons = async () => {
      await expect(fileIcons).toHaveCount(2)
      for (const icon of await fileIcons.all()) await checkGlyph(icon, "code")
    }
    const inspector = explorer.locator('[data-atlas-v2="inspector"]')
    const relations = inspector.locator(".atv-object-relations")
    const paths = relations.locator("button.atv-relation-row code")
    await expect(selected.locator("button.atv-node-select")).toBeEnabled()
    await selected.locator("button.atv-node-select").click()
    const view = {
      manifestId: SYNTHETIC.manifest,
      scope: SYNTHETIC.scope,
      card: SYNTHETIC.anchor,
      selection: SYNTHETIC.anchor,
    }
    await readyView(page, view)
    // Repeated glyphs own their children; parsing reuse must not move one icon into another.
    await checkFileIcons()
    await expect(coverage).toHaveCount(1)
    await expect(coverage).toHaveAttribute("data-coverage", "partial")
    await checkGlyph(coverageIcon, "warning")
    await expect(inspector.getByRole("heading", { name: "atlas-route.ts", exact: true })).toBeVisible()
    await relations.locator("summary").click()
    await expect(paths).toHaveText([SYNTHETIC.consumer, SYNTHETIC.component])
    const selectedUrl = page.url()
    const capture = async (stage: string) => {
      const file = testInfo.outputPath(`atlas-snapshot-refresh-${stage}.png`)
      const bytes = await page.screenshot({ path: file, animations: "disabled" })
      captures.push({ stage, sha256: createHash("sha256").update(bytes).digest("hex"), url: page.url() })
      await testInfo.attach(`atlas-snapshot-refresh-${stage}.png`, { path: file, contentType: "image/png" })
    }
    await capture("before")
    completed.push("initial-selected-reading")
    for (const [index, response] of [replacement, structuredClone(replacement)].entries()) {
      input.setSnapshot(response)
      // Register both waits before the existing focus listener triggers its paired refresh.
      const snapshotRead = page.waitForResponse((value) =>
        value.request().method() === "GET" && new URL(value.url()).pathname === "/api/atlas/snapshot",
      )
      const reviewRead = page.waitForResponse((value) =>
        value.request().method() === "GET" && new URL(value.url()).pathname === "/api/atlas/review",
      )
      await page.clock.setFixedTime(new Date(Date.parse(SYNTHETIC.now) + (index + 1) * 120_000))
      // This exercises AtlasPage's real focus handler without reloading or reaching into its controller.
      await page.evaluate(() => window.dispatchEvent(new Event("focus")))
      const [snapshotResult, reviewResult] = await Promise.all([snapshotRead, reviewRead])
      expect(snapshotResult.status()).toBe(200)
      expect(reviewResult.status()).toBe(200)
      expect(await snapshotResult.finished()).toBeNull()
      expect(await reviewResult.finished()).toBeNull()
      expect(await snapshotResult.json()).toEqual({
        location: {
          directory: SYNTHETIC.directory,
          project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory },
        },
        data: response,
      })
      // Response completion is not rendering completion: wait for the real card, inspector and relation contents.
      await readyView(page, view)
      await checkFileIcons()
      // The live coverage change switches warning to info, including after an identical refresh.
      await expect(coverage).toHaveAttribute("data-coverage", "unknown")
      await checkGlyph(coverageIcon, "info")
      await expect(selected.locator(".atv-node-title > strong")).toHaveText(label)
      await expect(inspector.getByRole("heading", { name: label, exact: true })).toBeVisible()
      await expect(inspector.locator(".atv-inspector-heading > code")).toHaveText(SYNTHETIC.anchor)
      await expect(paths).toHaveText([partner, SYNTHETIC.component])
      await expect(relations.getByText(SYNTHETIC.consumer, { exact: true })).toHaveCount(0)
      await expect(workspace.locator(".atw-investigation-bar .atw-project > code"))
        .toHaveAttribute("title", SYNTHETIC.head)
      await expect(page).toHaveURL(selectedUrl)
      completed.push(index === 0 ? "replacement-visible-with-selection" : "identical-response-preserves-visible-result")
    }
    await capture("after-identical-refresh")
    expect(input.requests.filter((request) =>
      request.method === "GET" && request.path === "/api/atlas/snapshot",
    )).toHaveLength(3)
    expect(input.requests.filter((request) =>
      request.method === "GET" && request.path === "/api/atlas/review",
    )).toHaveLength(3)
    expect(input.unexpected).toEqual([])
    expect(errors).toEqual([])
    expect(JSON.stringify(syntheticSnapshot)).toBe(original)
  } catch (error) {
    failure = error
  } finally {
    for (const [resource, dispose] of [
      ["page", () => page.close()],
      ["synthetic-event-stream", () => fixture?.dispose()],
    ] as const) {
      try {
        await dispose()
        cleanup.push({ resource, complete: true })
      } catch (error) {
        cleanup.push({ resource, complete: false, error: error instanceof Error ? error.message : String(error) })
        failure = failure ? new AggregateError([failure, error], "Refresh regression and cleanup failed") : error
      }
    }
    await testInfo.attach("atlas-snapshot-refresh-receipt.json", {
      contentType: "application/json",
      body: Buffer.from(JSON.stringify({
        schemaVersion: 1,
        qualification: "FOCAL_PRODUCTION_PAGE_REFRESH_WITH_SYNTHETIC_HTTP_DATA",
        outcome: failure ? "FAILED" : "COMPLETED",
        source: process.env.GITHUB_SHA ?? null,
        bundle: testInfo.config.metadata.bundle,
        provenance: fixture?.provenance,
        trigger: "Simulated window focus through the installed AtlasPage listener; fixed Date advances past its existing throttle.",
        limits: [
          "No real repository/store or native HTTP server qualification.",
          "No performance, physical focus, human findability or global acceptance claim.",
          "The identical-response step verifies visible stability, not internal object or memo identity.",
        ],
        head: SYNTHETIC.head,
        manifestId: SYNTHETIC.manifest,
        selectedObject: SYNTHETIC.anchor,
        snapshotDigests: {
          original: createHash("sha256").update(original).digest("hex"),
          replacement: createHash("sha256").update(JSON.stringify(replacement)).digest("hex"),
        },
        completed,
        captures,
        requests: fixture?.requests,
        unexpected: fixture?.unexpected,
        pageErrors: errors,
        cleanup,
        failure: failure instanceof Error ? failure.message : failure ? String(failure) : null,
      }, null, 2) + "\n"),
    })
  }
  if (failure) throw failure
})
