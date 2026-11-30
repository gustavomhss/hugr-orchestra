import { createHash } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { expect, test, type Page, type TestInfo } from "@playwright/test"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { ATLAS_CORPUS_ANCHOR, ATLAS_CORPUS_OWNER, ATLAS_CORPUS_SCOPE, createAtlasCorpus } from "./atlas-v2-corpus.fixture"

type Capture = {
  file: string
  surface: string
  viewport: { width: number; height: number }
  theme: "light" | "dark"
  sha256: string
  url: string
  catalogManifestId: string
  viewRead: "snapshot-manifest" | "current-own-unbound"
  ui: { coverage: string | null; scope: string | null; selectedId: string | null; externalObjectIds: string[] }
}

// Selected by the existing test-ci Playwright runner with e2e/playwright.production.config.ts.
// This is captured evidence for review, not a golden-image approval or a claim that BASE has passed.
test("Atlas 2 captures native corpus exploration, ownership and reading @production-channel", async ({ browser, baseURL }, testInfo) => {
  test.setTimeout(600_000)
  if (!process.env.CI) throw new Error("Run this capture through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(baseURL).toBeTruthy()
  const corpus = await createAtlasCorpus()
  const captures: Capture[] = []
  const outcome = { completed: false }
  const errors: string[] = []
  try {
    for (const width of [1440, 1024]) for (const theme of ["light", "dark"] as const) {
      const context = await browser.newContext({
        viewport: { width, height: 900 }, deviceScaleFactor: 1, colorScheme: theme, locale: "pt-BR", reducedMotion: "reduce",
      })
      try {
        const page = await context.newPage()
        page.on("pageerror", (error) => errors.push(error.message))
        await corpus.setupPage(page, theme)
        await page.goto(new URL(atlasHref("explore", "", {
          experience: "2", scope: ATLAS_CORPUS_SCOPE, target: ATLAS_CORPUS_SCOPE, impact: ATLAS_CORPUS_ANCHOR,
        }), baseURL).href)
        const workspace = page.locator('[data-atlas-experience="2"]')
        await expect(workspace).toHaveAttribute("data-manifest-id", corpus.snapshot.readManifest.manifestId)
        await expect(page.locator("html")).toHaveAttribute("data-color-scheme", theme)
        const explorer = workspace.locator('[data-atlas-v2="explorer"]')
        const select = explorer.locator(`article[data-node-id="${ATLAS_CORPUS_ANCHOR}"] button.atv-node-select`)
        await expect(select).toBeEnabled()
        await select.focus()
        await page.keyboard.press("Enter")
        const inspector = explorer.locator('[data-atlas-v2="inspector"]')
        await expect(inspector).toHaveAttribute("data-selected-id", ATLAS_CORPUS_ANCHOR)
        await expect(select).toHaveAttribute("aria-pressed", "true")
        await expect(explorer.locator("[data-preparation-target]")).toHaveAttribute("data-preparation-target", ATLAS_CORPUS_SCOPE)
        await expect(explorer.locator("[data-impact-origin]")).toHaveAttribute("data-impact-origin", ATLAS_CORPUS_ANCHOR)
        await expect(inspector).toContainText(ATLAS_CORPUS_OWNER)
        const external = explorer.locator(".atv-lane-consumers article[data-node-id]")
        await expect(external).toHaveCount(1)
        const externalId = await external.getAttribute("data-node-id")
        expect(corpus.snapshot.catalog.nodes.some((node) => node.id === externalId)).toBe(true)
        await external.locator("button.atv-node-select").click()
        await expect(inspector).toHaveAttribute("data-selected-id", externalId!)
        expect(new URL(page.url()).searchParams.get("scope")).toBe(ATLAS_CORPUS_SCOPE)
        expect(new URL(page.url()).searchParams.get("target")).toBe(ATLAS_CORPUS_SCOPE)
        expect(new URL(page.url()).searchParams.get("impact")).toBe(ATLAS_CORPUS_ANCHOR)
        await select.click()
        await expect(inspector).toHaveAttribute("data-selected-id", ATLAS_CORPUS_ANCHOR)
        await inspector.getByRole("button", { name: /^Fatos/ }).click()
        for (const fact of corpus.snapshot.facts) await expect(inspector.locator(`button[data-fact-key="${fact.key}"]`)).toContainText(fact.claim)
        await inspector.getByRole("button", { name: "Resumo", exact: true }).click()
        await expect(explorer.locator("details[data-coverage]")).toHaveAttribute("data-coverage", "partial")
        captures.push(await capture(page, testInfo, { surface: "explorer", width, theme, manifestId: corpus.snapshot.readManifest.manifestId }))

        const ownershipResponse = page.waitForResponse((response) => {
          const url = new URL(response.url())
          return url.origin === corpus.origin && url.pathname === "/api/atlas/own" && url.searchParams.get("scope") === ATLAS_CORPUS_ANCHOR
        })
        await inspector.getByRole("button", { name: "Ler ownership", exact: true }).click()
        const response = await ownershipResponse
        expect(response.status()).toBe(200)
        expect((await response.json()).data).toEqual(corpus.own)
        const ownership = workspace.locator('[data-atlas-v2="ownership-document"]')
        await expect(ownership).toHaveAttribute("data-scope-id", ATLAS_CORPUS_ANCHOR)
        await expect(ownership).toContainText("Leitura do conhecimento atual")
        await expect(ownership).toContainText(ATLAS_CORPUS_OWNER)
        for (const fact of corpus.snapshot.facts) await expect(ownership.locator(`button[data-fact-key="${fact.key}"]`)).toContainText(fact.claim)
        await expect(ownership.locator('.atv-evidence-row[data-state="unknown"]')).toHaveCount(2)
        await expect(ownership.locator('.atv-evidence-row[data-state="verified"]')).toHaveCount(0)
        await expect(ownership.locator("details[data-coverage]")).toHaveAttribute("data-coverage", "unknown")
        captures.push(await capture(page, testInfo, { surface: "ownership-document", width, theme, manifestId: corpus.snapshot.readManifest.manifestId }))

        await ownership.getByRole("button", { name: "Voltar à exploração", exact: true }).click()
        await expect(inspector).toHaveAttribute("data-selected-id", ATLAS_CORPUS_ANCHOR)
        expect(new URL(page.url()).searchParams.get("scope")).toBe(ATLAS_CORPUS_SCOPE)
        expect(new URL(page.url()).searchParams.get("target")).toBe(ATLAS_CORPUS_SCOPE)
        expect(new URL(page.url()).searchParams.get("impact")).toBe(ATLAS_CORPUS_ANCHOR)
        await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).focus()
        await page.keyboard.press("Escape")
        await expect(inspector).toHaveCount(0)
        await expect(select).toBeFocused()
        await page.keyboard.press("Enter")
        await expect(inspector).toHaveAttribute("data-selected-id", ATLAS_CORPUS_ANCHOR)
        await inspector.getByRole("button", { name: "Consultar este escopo", exact: true }).click()
        const query = workspace.locator('[data-atlas-v2="read-answer"]')
        await expect(query.getByLabel("Escopo", { exact: true })).toHaveValue(ATLAS_CORPUS_ANCHOR)
        await expect(query.getByLabel("Leitura", { exact: true })).toHaveValue("facts")
        await query.getByRole("button", { name: "Executar leitura", exact: true }).click()
        const answer = query.locator(".atv-answer")
        await expect(answer).toHaveAttribute("data-result-scope", ATLAS_CORPUS_ANCHOR)
        for (const fact of corpus.snapshot.facts) await expect(answer.locator(`button[data-fact-key="${fact.key}"]`)).toContainText(fact.claim)
        await expect(answer.locator("details[data-coverage]")).toHaveAttribute("data-coverage", "partial")
        captures.push(await capture(page, testInfo, { surface: "read-answer", width, theme, manifestId: corpus.snapshot.readManifest.manifestId }))
        // Editing a question must not silently relabel a result already read for another scope.
        await query.getByLabel("Escopo", { exact: true }).selectOption(ATLAS_CORPUS_SCOPE)
        await expect(answer).toHaveAttribute("data-result-scope", ATLAS_CORPUS_ANCHOR)
      } finally {
        await context.close()
      }
    }
    expect(captures).toHaveLength(12)
    expect(corpus.requests.some((request) => request.path === "/api/atlas/snapshot" && request.status === 200)).toBe(true)
    expect(corpus.requests.some((request) => request.path === "/api/atlas/own" && request.scope === ATLAS_CORPUS_ANCHOR && request.status === 200)).toBe(true)
    expect(corpus.requests.filter((request) => request.status !== 200 && !(request.path === "/api/atlas/genesis/knowledge" && request.status === 501))).toEqual([])
    expect(errors).toEqual([])
    outcome.completed = true
  } finally {
    const manifest = testInfo.outputPath("atlas-v2-capture-manifest.json")
    await writeFile(manifest, `${JSON.stringify({
      schemaVersion: 1, contract: "AT2-R1", purpose: "B08 candidate evidence; independent visual acceptance remains pending",
      automatedCapture: outcome.completed ? "PASS" : "INCOMPLETE", visualReview: "PENDING", baseGate: "PENDING",
      producedAt: new Date().toISOString(), runtime: { node: process.version, browser: browser.version(), bundle: testInfo.config.metadata.bundle },
      provenance: corpus.provenance, readManifest: corpus.snapshot.readManifest, catalogCoverage: corpus.snapshot.catalog.coverage,
      nativeFacts: corpus.snapshot.facts, nativeOwn: corpus.own, ownReadManifest: null,
      ownReadLimit: "Current native briefing is not bound to the catalog snapshot manifest; UI must show unknown coverage and unverified publication/delivery",
      captures, nativeHttpRequests: corpus.requests,
      optionalUnsupportedServices: corpus.requests.filter((request) => request.path === "/api/atlas/genesis/knowledge" && request.status === 501),
      browserErrors: errors,
    }, null, 2)}\n`)
    await testInfo.attach("Atlas native corpus and capture provenance", { path: manifest, contentType: "application/json" })
    await corpus.dispose()
  }
})

async function capture(page: Page, testInfo: TestInfo, input: { surface: string; width: number; theme: "light" | "dark"; manifestId: string }): Promise<Capture> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const surface = page.locator(`[data-atlas-v2="${input.surface}"]`)
  await expect(surface).toBeVisible()
  const file = `atlas-v2-${input.surface}-${input.width}-${input.theme}.png`
  const path = testInfo.outputPath(file)
  const bytes = await page.screenshot({ path, fullPage: false, animations: "disabled" })
  await testInfo.attach(file, { path, contentType: "image/png" })
  return {
    file, surface: input.surface, viewport: { width: input.width, height: 900 }, theme: input.theme,
    sha256: createHash("sha256").update(bytes).digest("hex"), url: new URL(page.url()).pathname + new URL(page.url()).search,
    catalogManifestId: input.manifestId, viewRead: input.surface === "ownership-document" ? "current-own-unbound" : "snapshot-manifest",
    ui: {
      coverage: await surface.locator("details[data-coverage]").getAttribute("data-coverage"),
      scope: input.surface === "ownership-document" ? await surface.getAttribute("data-scope-id") : input.surface === "read-answer" ? await surface.locator("[data-result-scope]").getAttribute("data-result-scope") : new URL(page.url()).searchParams.get("scope"),
      selectedId: input.surface === "explorer" ? await surface.locator('[data-atlas-v2="inspector"]').getAttribute("data-selected-id") : null,
      externalObjectIds: input.surface === "explorer" ? await surface.locator(".atv-lane-consumers article[data-node-id]").evaluateAll((elements) => elements.map((element) => element.getAttribute("data-node-id")!)) : [],
    },
  }
}
