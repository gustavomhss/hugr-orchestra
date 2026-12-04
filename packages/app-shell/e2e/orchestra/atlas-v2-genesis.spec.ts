import { createHash } from "node:crypto"
import { expect, test } from "@playwright/test"
import { Schema } from "effect"
import { AtlasGenesisKnowledge } from "@orchestra/schema/atlas-screen"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { SYNTHETIC, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"

// The approved-document shape and reading flow also exist in chapter-atlas.spec.ts.
// This case uses the current v2 snapshot/catalog fixture, with a separate Genesis channel.
const approved = {
  scope: "orchestra.s1",
  key: "fixture.entry",
  title: "Approved Genesis fixture",
  layer: 1,
  manifest: "2".repeat(64),
  artifact: "3".repeat(64),
  result: "4".repeat(64),
  body: "5".repeat(64),
  authority: "Approved fixture",
  receipt: "6".repeat(64),
  reviews: [{ hash: "7".repeat(64), reviewer: "Fixture reviewer", provenance: "Original fixture approval" }],
  inputs: [{ key: "file:src/example.ts", version: "8".repeat(64) }],
  evidence: ["Original fixture evidence"],
  gaps: ["Synthetic approval; no native store was read."],
  text: "The recorded body contains the search phrase.",
}
const observation = "The fixture preserves source identity for a cited observation."
const source = "src/evidence.ts"
const quote = 'export const observed = "stable source"'
const other = {
  ...approved,
  key: "fixture.other",
  title: "Other Genesis fixture",
  artifact: "a".repeat(64),
  text: JSON.stringify([
    {
      path: source,
      git_blob_sha: "1".repeat(40),
      evidence: [{ start_line: 18, end_line: 18, quote }],
      behavior: [observation],
      contracts: [],
      failures_or_limits: [],
    },
  ]),
}
const genesis = Schema.decodeUnknownSync(AtlasGenesisKnowledge)({
  kind: "knowledge",
  generation: "1".repeat(64),
  documents: [approved, other],
})
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex")

test.use({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

test("Atlas 2 reads approved Genesis documents beside an indexed project @production-channel", async ({
  page,
  baseURL,
}, testInfo) => {
  if (!process.env.CI) throw new Error("Run this regression through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(baseURL).toBeTruthy()
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const fixture = await setupSyntheticAtlas(page, "light", { genesis })
  const captures: { viewport: number; file: string; sha256: string; url: string; scrollTop: number }[] = []
  try {
    // No experience override: the default workspace must expose the operational entry.
    await page.goto(new URL(atlasHref("explore", "", { scope: SYNTHETIC.scope }), baseURL).href)
    const atlas = page.locator('[data-component="orchestra-atlas"][data-atlas-experience="2"]')
    const workspace = atlas.locator('.atw-workspace[data-atlas-experience="2"]')
    const navigation = atlas.locator('[data-atlas-v2="navigation"]')
    const explorer = workspace.locator('[data-atlas-v2="explorer"]')
    await expect(workspace).toHaveAttribute("data-manifest-id", SYNTHETIC.manifest)
    await expect(explorer.locator(`article[data-node-id="${SYNTHETIC.anchor}"] button.atv-node-select`)).toBeEnabled()
    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR")

    await navigation.getByRole("link", { name: "Biblioteca", exact: true }).click()
    const librarySearch = atlas.getByRole("searchbox", { name: "Buscar documentos e observações do Genesis" })
    await expect(librarySearch).toBeVisible()
    await expect(atlas.getByRole("heading", { name: "Biblioteca de conhecimento", exact: true })).toBeVisible()
    await expect(explorer).toBeHidden()
    await librarySearch.fill("recorded body")
    await atlas.getByRole("link", { name: new RegExp(approved.title) }).click()
    await expect(atlas.getByRole("heading", { name: approved.title, exact: true })).toBeFocused()
    await atlas.getByRole("link", { name: "Voltar aos resultados", exact: true }).click()
    await expect(librarySearch).toHaveValue("recorded body")

    await librarySearch.fill("preserves source identity")
    const result = atlas.getByRole("link", { name: new RegExp(observation) })
    await result.click()
    const reader = atlas.locator('[data-atlas-reading="reader"]')
    await expect(reader.getByRole("heading", { name: observation, exact: true })).toBeFocused()
    const excerpt = reader.getByRole("link", { name: `${source}:18–18`, exact: true })
    await excerpt.click()
    await expect(reader.locator(".atr-code pre")).toHaveText(quote)
    await reader.getByRole("link", { name: "Voltar à observação", exact: true }).click()
    await expect(excerpt).toBeFocused()
    await reader.getByRole("link", { name: "Voltar aos resultados", exact: true }).click()
    await expect(librarySearch).toHaveValue("preserves source identity")
    await expect(result).toBeFocused()

    await atlas.locator('[data-atlas-perspective="map"]').click()
    await expect(explorer).toBeVisible()

    await navigation.getByText("Ferramentas", { exact: true }).click()
    await navigation.getByRole("link", { name: "Operações", exact: true }).click()
    const operations = workspace.locator('[data-atlas-v2="operations-workspace"]')
    await operations.getByRole("button", { name: "Descoberta", exact: true }).click()
    const discovery = operations.locator('[data-atlas-v2="discovery-workspace"]')
    const collection = discovery.locator('[data-atlas-v2="genesis-knowledge"]')
    await expect(collection.getByRole("heading", { name: "2 documentos aprovados do Genesis", exact: true })).toBeVisible()
    const summary = collection.getByText(`${approved.title} · ${approved.key}`, { exact: true })
    const otherSummary = collection.getByText(`${other.title} · ${other.key}`, { exact: true })
    await expect(summary).toBeVisible()
    await expect(otherSummary).toBeVisible()

    // The phrase occurs only in the approved body, not its title, key, scope or inputs.
    await collection.getByRole("searchbox", { name: "Buscar", exact: true }).fill("  RECORDED BODY  ")
    await expect(collection.getByRole("heading", { name: "1 documentos aprovados do Genesis", exact: true })).toBeVisible()
    await expect(otherSummary).toHaveCount(0)
    await summary.click()
    const reading = collection.locator("details").filter({
      has: page.locator("summary").filter({ hasText: approved.title }),
    })
    await expect(reading).toHaveAttribute("open", "")
    await expect(reading.getByText(approved.text, { exact: true })).toBeVisible()
    for (const identity of [
      genesis.generation,
      approved.scope,
      approved.manifest,
      approved.artifact,
      approved.result,
      approved.body,
      approved.receipt,
    ])
      await expect(reading.locator("dd > code").filter({ hasText: identity })).toHaveText(identity)
    await reading.getByText(`${approved.reviews[0].reviewer} · ${approved.reviews[0].hash}`, { exact: true }).click()
    await expect(reading.getByText(approved.reviews[0].provenance, { exact: true })).toBeVisible()
    await reading.getByText("Fontes e versões", { exact: true }).click()
    await expect(reading.getByText(approved.inputs[0].key, { exact: true })).toBeVisible()
    await expect(reading.getByText(approved.inputs[0].version, { exact: true })).toBeVisible()
    await expect(reading.getByText(approved.authority, { exact: true })).toBeVisible()
    await expect(reading.getByText(approved.evidence[0], { exact: true })).toBeVisible()
    await expect(reading.getByText(approved.gaps[0], { exact: true })).toBeVisible()

    // Two views of this same expanded state, for human review; these are not golden images.
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 })
      const body = reading.getByText(approved.text, { exact: true })
      const review = reading.getByText(approved.reviews[0].provenance, { exact: true })
      await body.scrollIntoViewIfNeeded()
      await expect(body).toBeInViewport({ ratio: 1 })
      await expect(review).toBeInViewport({ ratio: 1 })
      await expect.poll(() => collection.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
      const file = `atlas-v2-genesis-expanded-${width}.png`
      const path = testInfo.outputPath(file)
      // A collection taller than the scrolling main is clipped by an element screenshot.
      // Keep the user's real scroll position and capture the viewport containing body and review.
      const scrollTop = await atlas.locator("main.atw-main").evaluate((element) => element.scrollTop)
      const image = await page.screenshot({ path, animations: "disabled" })
      await testInfo.attach(file, { path, contentType: "image/png" })
      captures.push({ viewport: width, file, sha256: hash(image), url: page.url(), scrollTop })
    }

    await page.setViewportSize({ width: 1440, height: 900 })
    await navigation.getByRole("link", { name: "Fatos", exact: true }).click()
    const library = workspace.locator('[data-atlas-v2="knowledge-library"]')
    const original = syntheticSnapshot.facts.find((fact) => fact.key === SYNTHETIC.fact)!
    await expect(library.locator(`[data-fact-key="${original.key}"]`)).toContainText(original.claim)
    await expect(library.getByText(approved.title, { exact: true })).toHaveCount(0)
    await expect(workspace).toHaveAttribute("data-manifest-id", SYNTHETIC.manifest)
    expect(new URL(page.url()).searchParams.get("scope")).toBe(SYNTHETIC.scope)
    expect(fixture.unexpected).toEqual([])
    expect(errors).toEqual([])
    await testInfo.attach("atlas-v2-genesis-provenance.json", {
      contentType: "application/json",
      body: Buffer.from(
        JSON.stringify(
          {
            provenance: fixture.provenance,
            bundle: testInfo.config.metadata.bundle,
            catalogManifestId: fixture.manifest.manifestId,
            genesis: { generation: genesis.generation, responseDigest: hash(JSON.stringify(genesis)) },
            captures,
            requests: fixture.requests,
            unexpected: fixture.unexpected,
            pageErrors: errors,
          },
          null,
          2,
        ),
      ),
    })
  } finally {
    await page.close()
    await fixture.dispose()
  }
})

test("Atlas 2 replaces Genesis generations and recovers an unavailable reading @production-channel", async ({
  page,
  baseURL,
}, testInfo) => {
  if (!process.env.CI) throw new Error("Run this regression through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  expect(baseURL).toBeTruthy()
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const fixture = await setupSyntheticAtlas(page, "light", { genesis })
  const releases: (() => void)[] = []
  const updated = Schema.decodeUnknownSync(AtlasGenesisKnowledge)({
    ...genesis,
    generation: "9".repeat(64),
    documents: [
      {
        ...approved,
        title: "Updated approved Genesis fixture",
        manifest: "a".repeat(64),
        body: "b".repeat(64),
        receipt: "c".repeat(64),
        reviews: [{ hash: "d".repeat(64), reviewer: "Updated fixture reviewer", provenance: "Updated fixture approval" }],
        text: "This approved body belongs to the updated Genesis generation.",
      },
    ],
  })
  const document = updated.documents[0]
  try {
    await page.goto(new URL(atlasHref("genesis", "", { operationTab: "discovery" }), baseURL).href)
    const workspace = page.locator('.atw-workspace[data-atlas-experience="2"]')
    const operations = workspace.locator('[data-atlas-v2="operations-workspace"]')
    const collection = operations.locator('[data-atlas-v2="genesis-knowledge"]')
    await expect(workspace).toHaveAttribute("data-manifest-id", SYNTHETIC.manifest)
    await collection.getByText(`${approved.title} · ${approved.key}`, { exact: true }).click()
    await collection.getByText(`${approved.reviews[0].reviewer} · ${approved.reviews[0].hash}`, { exact: true }).click()
    await expect(collection.getByText(approved.text, { exact: true })).toBeVisible()
    await expect(collection.getByText(approved.reviews[0].provenance, { exact: true })).toBeVisible()

    const refresh = fixture.holdNext("GET", "/api/atlas/genesis/knowledge")
    releases.push(refresh.release)
    fixture.setGenesis(updated)
    await operations.getByRole("button", { name: "Atualizar leitura", exact: true }).click()
    await refresh.requested
    await expect(collection).toHaveAttribute("aria-busy", "true")
    await expect(collection.getByRole("status")).toHaveText("Verificando o índice de conhecimento do Genesis…")
    await expect(collection.getByText(approved.text, { exact: true })).toHaveCount(0)
    await expect(collection.getByText(approved.reviews[0].provenance, { exact: true })).toHaveCount(0)
    refresh.release()

    const summary = collection.getByText(`${document.title} · ${document.key}`, { exact: true })
    await expect(summary).toBeVisible()
    await expect(collection.getByText(`${approved.title} · ${approved.key}`, { exact: true })).toHaveCount(0)
    // The same document key must not carry an expanded body from the preceding generation.
    await expect(collection.getByText(document.text, { exact: true })).toHaveCount(0)
    await summary.click()
    await expect(collection.getByText(document.text, { exact: true })).toBeVisible()
    await expect(collection.locator("dd > code").filter({ hasText: updated.generation })).toHaveText(updated.generation)
    await expect(collection.locator("dd > code").filter({ hasText: document.manifest })).toHaveText(document.manifest)
    await expect(collection.getByText(approved.text, { exact: true })).toHaveCount(0)
    await collection.getByText(`${document.reviews[0].reviewer} · ${document.reviews[0].hash}`, { exact: true }).click()
    await expect(collection.getByText(document.reviews[0].provenance, { exact: true })).toBeVisible()

    fixture.setGenesis("unavailable")
    const failed = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/atlas/genesis/knowledge")
    await operations.getByRole("button", { name: "Atualizar leitura", exact: true }).click()
    const failure = await failed
    expect(failure.status()).toBe(503)
    await expect(collection.getByRole("alert")).toHaveText("Não foi possível verificar o índice de conhecimento do Genesis.")
    await expect(collection.getByText(document.text, { exact: true })).toHaveCount(0)
    await expect(collection.getByText(document.reviews[0].provenance, { exact: true })).toHaveCount(0)
    await expect(collection.getByRole("heading")).toHaveCount(0)

    const retry = fixture.holdNext("GET", "/api/atlas/genesis/knowledge")
    releases.push(retry.release)
    fixture.setGenesis(updated)
    await collection.getByRole("button", { name: "Tentar novamente", exact: true }).click()
    await retry.requested
    await expect(collection.getByRole("status")).toHaveText("Verificando o índice de conhecimento do Genesis…")
    await expect(collection.getByRole("alert")).toHaveCount(0)
    await expect(collection.getByText(document.text, { exact: true })).toHaveCount(0)
    retry.release()
    await expect(summary).toBeVisible()
    await summary.click()
    await expect(collection.getByText(document.text, { exact: true })).toBeVisible()
    await expect(collection.locator("dd > code").filter({ hasText: updated.generation })).toHaveText(updated.generation)
    await expect(workspace).toHaveAttribute("data-manifest-id", SYNTHETIC.manifest)
    expect(fixture.unexpected).toEqual([])
    expect(errors).toEqual([])
    await testInfo.attach("atlas-v2-genesis-refresh-provenance.json", {
      contentType: "application/json",
      body: Buffer.from(
        JSON.stringify(
          {
            provenance: fixture.provenance,
            catalogManifestId: fixture.manifest.manifestId,
            originalGeneration: genesis.generation,
            updatedGeneration: updated.generation,
            unavailableStatus: failure.status(),
            recoveredGeneration: updated.generation,
            requests: fixture.requests,
            unexpected: fixture.unexpected,
            pageErrors: errors,
          },
          null,
          2,
        ),
      ),
    })
  } finally {
    for (const release of releases) release()
    await page.close()
    await fixture.dispose()
  }
})
