import { writeFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { AtlasDraftResult, AtlasEmitResult } from "@orchestra/schema/atlas-screen"
import { Schema } from "effect"
import { atlasHref, parseAtlasRoute } from "../../src/orchestra/chapters/atlas/atlas-route"
import { ATLAS_CORPUS_ANCHOR, ATLAS_CORPUS_SCOPE, createAtlasCorpus } from "./atlas-v2-corpus.fixture"

test.use({ viewport: { width: 1440, height: 900 }, locale: "pt-BR", contextOptions: { reducedMotion: "reduce" } })

// AT2-MIG-WRITE: one representative authored write, through the production UI and generated client,
// reaches the actual governed native ports. Legacy URL compatibility retains that same persistent fact.
// The genuine previous-interface read remains preserved in the R1 evidence at bb1be13.
test("Atlas 2 authored fact retains legacy URL compatibility and history without duplication @production-channel", async ({
  page,
  baseURL,
}, testInfo) => {
  test.setTimeout(600_000)
  if (!process.env.CI) throw new Error("Run Atlas migration through the GitHub Actions test-ci runner")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const corpus = await createAtlasCorpus({ writes: true })
  const reads: { phase: string; snapshot: ReturnType<typeof corpus.readSnapshot> }[] = []
  const errors: string[] = []
  const observed = { completed: false, nodeKey: "", contentHash: "" }
  const claim = "atlasHref omite parâmetros vazios e preserva os valores de consulta fornecidos."
  const read = (phase: string) => {
    const snapshot = corpus.readSnapshot()
    reads.push({ phase, snapshot })
    return snapshot
  }
  page.on("pageerror", (error) => errors.push(error.message))
  try {
    const before = read("before-ui-write")
    expect(before.facts.some((fact) => fact.file === ATLAS_CORPUS_ANCHOR && fact.slot === "contract")).toBe(false)
    await corpus.setupPage(page, "light")
    await page.goto(new URL(atlasHref("facts", "", { experience: "2", scope: ATLAS_CORPUS_SCOPE }), baseURL).href)
    const library = page.locator('[data-atlas-v2="knowledge-library"]')
    await expect(library.locator("[data-fact-key]")).toHaveCount(before.facts.length)
    const add = library.getByRole("button", { name: "Adicionar fato", exact: true })
    await expect(add).toBeEnabled()
    await add.click()
    const dialog = page.getByRole("dialog", { name: "Adicionar um fato", exact: true })
    await expect(dialog.getByRole("combobox", { name: /^Sobre/ })).toHaveValue(ATLAS_CORPUS_ANCHOR)
    await expect(dialog.getByRole("combobox", { name: /^Tipo/ })).toHaveValue("contract")
    await dialog.getByRole("textbox", { name: "Frase", exact: true }).fill(claim)
    const drafted = page.waitForResponse(
      (response) => new URL(response.url()).pathname === "/api/atlas/draft" && response.request().method() === "POST",
    )
    const emitted = page.waitForResponse(
      (response) => new URL(response.url()).pathname === "/api/atlas/emit" && response.request().method() === "POST",
    )
    await dialog.getByRole("button", { name: "Adicionar", exact: true }).click()
    const [draftResponse, emitResponse] = await Promise.all([drafted, emitted])
    expect(draftResponse.status()).toBe(200)
    expect(emitResponse.status()).toBe(200)
    expect(draftResponse.request().postDataJSON()).toMatchObject({
      anchor: ATLAS_CORPUS_ANCHOR,
      slot: "contract",
      claim,
    })
    const draft = Schema.decodeUnknownSync(AtlasDraftResult)((await draftResponse.json()).data)
    const emit = Schema.decodeUnknownSync(AtlasEmitResult)((await emitResponse.json()).data)
    if (draft.state !== "ok" || !draft.ok || !draft.data)
      throw new Error(`Native draft refused: ${JSON.stringify(draft)}`)
    if (emit.state !== "ok" || !emit.ok || !emit.data?.emitted || !emit.data.nodeKey || !emit.data.id)
      throw new Error(`Native emit refused: ${JSON.stringify(emit)}`)
    expect(draft.data.draft.operation).toBe("CREATE")
    expect(draft.data.check?.wouldEmit).toBe(true)
    observed.nodeKey = emit.data.nodeKey
    observed.contentHash = emit.data.id
    await expect(dialog).toHaveCount(0)
    const afterWrite = read("after-ui-write")
    const fact = afterWrite.facts.find((entry) => entry.key === observed.nodeKey)
    expect(fact).toMatchObject({
      key: observed.nodeKey,
      hash: observed.contentHash,
      claim,
      file: ATLAS_CORPUS_ANCHOR,
      slot: "contract",
    })
    expect(afterWrite.facts).toHaveLength(before.facts.length + 1)
    expect(afterWrite.gen).toBeGreaterThan(before.gen)
    for (const preserved of before.facts)
      expect(afterWrite.facts.find((entry) => entry.key === preserved.key)).toEqual(preserved)
    const row = library.locator(`[data-fact-key="${observed.nodeKey}"]`)
    await expect(row).toHaveCount(1)
    await expect(row.locator("strong")).toHaveText(claim)
    await row.getByRole("button").click()
    await expect(
      page.locator(`[data-fact-detail="${observed.nodeKey}"]`).getByRole("heading", { level: 2 }),
    ).toHaveText(claim)

    // Old bookmarks now resolve to Atlas 2, preserving the link's own identities and filters.
    const compatibility = {
      experience: "1",
      scope: ATLAS_CORPUS_SCOPE,
      object: ATLAS_CORPUS_ANCHOR,
      target: ATLAS_CORPUS_SCOPE,
      read: afterWrite.readManifest.manifestId,
      mapMode: "list",
      mapFilter: "atlas-route",
    }
    const canonical = new URL(atlasHref("fact", observed.nodeKey, { ...compatibility, experience: "2" }), baseURL).href
    await page.goto(new URL(atlasHref("fact", observed.nodeKey, compatibility), baseURL).href)
    await expect(page).toHaveURL(canonical)
    const frame = page.locator('[data-component="orchestra-atlas"]')
    await expect(frame).toHaveAttribute("data-atlas-experience", "2")
    const compatible = frame.locator(`[data-fact-detail="${observed.nodeKey}"]`)
    await expect(compatible).toHaveCount(1)
    await expect(compatible.getByRole("heading", { level: 2 })).toHaveText(claim)
    await expect(compatible.getByRole("button", { name: "Editar", exact: true })).toBeEnabled()
    await compatible.getByText("Identidade do fato", { exact: true }).click()
    const identity = compatible.locator("details.atw-raw")
    await expect(identity.getByText(observed.nodeKey, { exact: true })).toBeVisible()
    await expect(identity.getByText(observed.contentHash, { exact: true })).toBeVisible()
    expect(parseAtlasRoute(new URL(page.url()).pathname, new URL(page.url()).search).param).toBe(observed.nodeKey)
    const compatibilityRead = read("legacy-url-compatibility")
    expect(compatibilityRead.facts).toEqual(afterWrite.facts)
    expect(compatibilityRead.gen).toBe(afterWrite.gen)
    expect(compatibilityRead.casObjects).toBe(afterWrite.casObjects)

    const currentURL = new URL(atlasHref("fact", observed.nodeKey, { experience: "2" }), baseURL).href
    await page.goto(currentURL)
    const returned = page.locator(`[data-fact-detail="${observed.nodeKey}"]`)
    await expect(returned).toHaveCount(1)
    await expect(returned.getByRole("heading", { level: 2 })).toHaveText(claim)
    await expect(returned.getByRole("button", { name: "Editar", exact: true })).toBeEnabled()
    await page.goBack()
    await expect(page).toHaveURL(canonical)
    await expect(frame).toHaveAttribute("data-atlas-experience", "2")
    await expect(returned.getByRole("heading", { level: 2 })).toHaveText(claim)
    await page.goForward()
    await expect(page).toHaveURL(currentURL)
    await expect(returned.getByRole("button", { name: "Editar", exact: true })).toBeEnabled()
    const roundTrip = read("returned-to-atlas-2")
    expect(roundTrip.facts).toEqual(afterWrite.facts)
    expect(roundTrip.gen).toBe(afterWrite.gen)
    expect(roundTrip.casObjects).toBe(afterWrite.casObjects)
    expect(corpus.requests.filter((request) => request.method === "POST").map((request) => request.path)).toEqual([
      "/api/atlas/draft",
      "/api/atlas/emit",
    ])
    expect(errors).toEqual([])
    observed.completed = true
  } finally {
    const path = testInfo.outputPath("atlas-v2-legacy-url-compatibility-receipt.json")
    await writeFile(
      path,
      JSON.stringify(
        {
          schemaVersion: 1,
          contract: "AT2-R1",
          acceptance: "AT2-MIG-WRITE",
          proof: "legacy-url-compatibility-recurrence",
          source: process.env.GITHUB_SHA,
          corpus: corpus.provenance,
          observed,
          reads,
          requests: corpus.requests,
          errors,
          limits: [
            "One representative additive fact write through the new UI and native draft/emit ports",
            "Legacy URL redirects to Atlas 2 with native key, content hash, claim, filters and scope retained",
            "History and return preserve the native facts, generation and CAS without repeating a write",
            "This run does not execute the previous renderer; that R1 evidence remains tied to bb1be13",
            "Host HttpApi/auth/session integration and all other migration formats are outside this test",
          ],
        },
        null,
        2,
      ) + "\n",
    )
    await testInfo.attach("Atlas native write and legacy URL compatibility receipt", {
      path,
      contentType: "application/json",
    })
    await page.close()
    await corpus.dispose()
  }
})
