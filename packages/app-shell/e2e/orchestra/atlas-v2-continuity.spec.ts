import { createHash } from "node:crypto"
import { expect, test, type Page, type TestInfo } from "@playwright/test"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { createCaptureHarness, type CaptureHarness } from "./atlas-v2-capture.helpers"
import { SYNTHETIC, syntheticManifest, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"

test.use({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

async function withAtlas(page: Page, testInfo: TestInfo, run: (h: CaptureHarness) => Promise<void>) {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  let completed = false
  try {
    await run(h)
    h.healthy([])
    completed = true
  } finally {
    try {
      await h.finish(completed)
    } finally {
      try {
        await page.close()
      } finally {
        await fixture.dispose()
      }
    }
  }
}

function replaceSnapshot(h: CaptureHarness, snapshot: typeof syntheticSnapshot, declaration: string) {
  h.fixture.setSnapshot(snapshot)
  h.fixture.provenance.snapshotDigest = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex")
  h.fixture.provenance.declaration += ` ${declaration}`
}

test("Atlas keeps an explicitly chosen target before preparation and lets the default follow scope @production-channel", async ({ page }, testInfo) => {
  await withAtlas(page, testInfo, async (h) => {
    await h.go("explore", { surface: "map", mapMode: "list" })
    const explorer = h.surface("explorer")
    const inspector = h.surface("inspector")
    const directory = `${SYNTHETIC.scope}/v2`
    const select = (id: string) => explorer.locator(`article[data-node-id="${id}"] button.atv-node-select`)
    const initial = page.url()
    for (const id of [SYNTHETIC.anchor, SYNTHETIC.component, directory]) {
      await select(id).click()
      await expect(inspector).toHaveAttribute("data-selected-id", id)
    }
    await page.goBack()
    await expect(page).toHaveURL(initial)
    await expect(inspector).toHaveCount(0)
    await select(SYNTHETIC.anchor).click()
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await inspector.getByRole("button", { name: "Usar como alvo do contexto", exact: true }).click()
    h.identities({ target: SYNTHETIC.anchor, prepare: null, scope: SYNTHETIC.scope })
    await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
    await select(directory).click()
    await expect(inspector).toHaveAttribute("data-selected-id", directory)
    await inspector.getByRole("button", { name: "Entrar no escopo", exact: true }).click()
    await expect(explorer.getByRole("searchbox", { name: "Buscar em v2", exact: true })).toBeEditable()
    h.identities({ scope: directory, object: null, target: SYNTHETIC.anchor, prepare: null })
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])

    // A fresh route without target exercises the default, independently of h.go's explicit target fixture.
    await page.goto(atlasHref("explore", "", { experience: "2", surface: "map", mapMode: "list", scope: SYNTHETIC.scope }))
    await h.ready()
    await select(directory).click()
    await expect(inspector).toHaveAttribute("data-selected-id", directory)
    await inspector.getByRole("button", { name: "Entrar no escopo", exact: true }).click()
    await expect(explorer.getByRole("searchbox", { name: "Buscar em v2", exact: true })).toBeEditable()
    h.identities({ scope: directory, target: null, prepare: null })
    await h.workspace.locator(".atw-prepare").click()
    await expect(h.surface("host-preparation")).toHaveAttribute("data-preparation-target", directory)
    h.identities({ scope: directory, target: null, prepare: directory, preparedRead: SYNTHETIC.manifest })
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    await h.capture("continuity-target-before-preview", h.surface("host-preparation"))
    h.journeys.push("explicit-target-before-preview-and-default-scope")
  })
})

test("Atlas distinguishes preview A, next target B and current reading C @production-channel", async ({ page }, testInfo) => {
  await withAtlas(page, testInfo, async (h) => {
    await h.go("explore", { surface: "map", mapMode: "list" })
    const preparation = h.surface("host-preparation")
    await h.workspace.locator(".atw-prepare").click()
    await expect(preparation).toHaveAttribute("data-preparation-target", SYNTHETIC.scope)
    await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    const prompt = preparation.getByLabel("Contexto a entregar", { exact: true })
    await expect(prompt).toContainText("Contexto sintético para revisão da interface")
    const originalPrompt = await prompt.innerText()
    await h.closePanel()
    const inspector = h.surface("inspector")
    await h.surface("explorer").locator(`article[data-node-id="${SYNTHETIC.anchor}"] button.atv-node-select`).click()
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await inspector.getByRole("button", { name: "Usar como alvo do contexto", exact: true }).click()
    h.identities({ target: SYNTHETIC.anchor, prepare: SYNTHETIC.scope, preparedRead: SYNTHETIC.manifest })
    await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
    await h.surface("explorer").locator(`article[data-node-id="${SYNTHETIC.component}"] button.atv-node-select`).click()
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)
    h.identities({ object: SYNTHETIC.component, target: SYNTHETIC.anchor, prepare: SYNTHETIC.scope })

    const currentRead = "synthetic-ui-manifest-current-c"
    const currentRevision = "3333333333333333333333333333333333333333"
    replaceSnapshot(h, {
      ...syntheticSnapshot,
      gen: syntheticSnapshot.gen + 1,
      readManifest: {
        ...syntheticManifest,
        manifestId: currentRead,
        code: { ...syntheticManifest.code!, revision: currentRevision },
      },
      catalog: { ...syntheticSnapshot.catalog!, manifestId: currentRead },
    }, "This scenario replaces the synthetic snapshot with a second manifest and code revision after preparing A; the mutated snapshot digest is recorded here. It reads object C while B remains the next target.")
    await page.locator("main.atw-main").focus()
    await page.keyboard.press("g")
    await page.keyboard.press("a")
    const activity = h.surface("activity-workspace")
    const refresh = activity.getByRole("button", { name: "Atualizar leitura", exact: true })
    await expect(refresh).toBeEnabled()
    await refresh.click()
    await expect(h.workspace).toHaveAttribute("data-manifest-id", currentRead)
    await expect(refresh).toBeEnabled()
    await page.locator('[data-atlas-destination="code-map"]').click()
    await expect(h.surface("explorer").getByRole("searchbox", { name: "Buscar em atlas", exact: true })).toBeEditable()
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)
    h.identities({ object: SYNTHETIC.component, target: SYNTHETIC.anchor, prepare: SYNTHETIC.scope, preparedRead: SYNTHETIC.manifest })
    const continuePreview = h.workspace.getByRole("button", { name: "Continuar prévia de atlas", exact: true })
    await expect(continuePreview).toBeEnabled()
    await continuePreview.click()
    await expect(preparation).toHaveAttribute("data-preparation-target", SYNTHETIC.scope)
    await expect(prompt).toHaveText(originalPrompt)
    await expect(preparation.locator(`[data-next-preparation-target="${SYNTHETIC.anchor}"]`)).toContainText("Prévia: atlas · Próximo alvo: atlas-route.ts")
    await expect(preparation).toContainText("A leitura atual mudou. Esta prévia conserva suas fontes de origem.")
    await expect(preparation.getByRole("button", { name: /^Criar sessão/ })).toBeDisabled()
    h.identities({ object: SYNTHETIC.component, target: SYNTHETIC.anchor, prepare: SYNTHETIC.scope, preparedRead: SYNTHETIC.manifest })
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    await h.capture("continuity-preview-a-target-b-read-c", preparation)

    await preparation.getByRole("button", { name: "Descartar a prévia de atlas e preparar atlas-route.ts", exact: true }).click()
    await expect(preparation).toHaveAttribute("data-preparation-target", SYNTHETIC.anchor)
    await expect(preparation.getByRole("button", { name: "Preparar prévia", exact: true })).toBeEnabled()
    h.identities({ target: SYNTHETIC.anchor, prepare: SYNTHETIC.anchor, preparedRead: currentRead })
    // Replacing the local preview opens review for B; generation and delivery still require their own actions.
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    h.journeys.push("preview-a-next-target-b-current-reading-c")
  })
})

test("Atlas returns from source to the same fact reading, position and source control @production-channel", async ({ page }, testInfo) => {
  await withAtlas(page, testInfo, async (h) => {
    replaceSnapshot(h, {
      ...syntheticSnapshot,
      facts: syntheticSnapshot.facts.map((fact) => fact.key === SYNTHETIC.fact ? {
        ...fact,
        claim: `${fact.claim} ${"Esta afirmação longa exercita a leitura contínua, a referência de origem e o retorno à posição anterior. ".repeat(16)}`,
      } : fact),
    }, "This scenario lengthens one synthetic fact claim solely to exercise nested reading scroll, expansion and focus restoration; the mutated snapshot digest is recorded here. The fact and reading identifiers remain fixture identities, without native evidence.")
    await h.go("explore", { surface: "map", mapMode: "list", object: SYNTHETIC.anchor })
    const inspector = h.surface("inspector")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await inspector.getByRole("button", { name: /^Fatos e candidatos/ }).click()
    const factRow = inspector.locator(`button[data-fact-key="${SYNTHETIC.fact}"]`)
    await factRow.click()
    const panel = h.workspace.locator(".atw-inspector")
    const fact = panel.locator(`[data-fact-detail="${SYNTHETIC.fact}"]`)
    const body = panel.locator(".atw-panel-body")
    await expect(fact.getByRole("heading", { level: 2 })).toContainText("A navegação preserva")
    const identity = fact.locator("[data-fact-identity]")
    await identity.locator(":scope > summary").click()
    await expect(identity).toHaveJSProperty("open", true)
    const source = fact.getByRole("button", { name: `Abrir fonte: ${SYNTHETIC.anchor}`, exact: true })
    await source.scrollIntoViewIfNeeded()
    await source.focus()
    const top = await body.evaluate((element) => element.scrollTop)
    expect(top).toBeGreaterThan(0)
    await source.click()
    await expect(h.surface("source-reader")).toBeVisible()
    h.identities({ source: SYNTHETIC.fact, sourceRead: SYNTHETIC.manifest, sourceRevision: SYNTHETIC.head })
    await panel.getByRole("button", { name: "Voltar para a afirmação", exact: true }).click()
    await expect(fact).toBeVisible()
    await expect(identity).toHaveJSProperty("open", true)
    await expect(source).toBeFocused()
    await expect.poll(async () => Math.abs((await body.evaluate((element) => element.scrollTop)) - top)).toBeLessThanOrEqual(1)
    h.identities({ fact: SYNTHETIC.fact, factRead: SYNTHETIC.manifest, source: null })
    await source.click()
    await expect(h.surface("source-reader")).toBeVisible()
    await page.goBack()
    await expect(fact).toBeVisible()
    await expect(source).toBeFocused()
    await expect(identity).toHaveJSProperty("open", true)
    await expect.poll(async () => Math.abs((await body.evaluate((element) => element.scrollTop)) - top)).toBeLessThanOrEqual(1)
    await h.capture("continuity-source-fact-position", fact)
    await panel.getByRole("button", { name: "Fechar", exact: true }).click()
    await expect(panel).toHaveCount(0)
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await expect(inspector.getByRole("button", { name: /^Fatos e candidatos/ })).toHaveAttribute("aria-pressed", "true")
    await expect(factRow).toBeFocused()
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    h.journeys.push("source-fact-reader-position-and-focus")
  })
})

test("Atlas keeps the executed query and edited form through semantic map navigation @production-channel", async ({ page }, testInfo) => {
  await withAtlas(page, testInfo, async (h) => {
    await h.go("queries", { mode: "dependents", queryScope: SYNTHETIC.anchor })
    const queries = h.surface("queries-workspace")
    await queries.getByRole("button", { name: "Executar leitura", exact: true }).click()
    const answer = queries.locator(".atv-answer")
    await expect(answer).toHaveAttribute("data-result-scope", SYNTHETIC.anchor)
    await expect(queries.getByRole("button", { name: "Editar consulta", exact: true })).toBeEnabled()
    const execution = new URL(page.url()).searchParams.get("execution")
    expect(execution).toBeTruthy()
    await queries.getByRole("button", { name: "Editar consulta", exact: true }).click()
    await queries.getByRole("combobox", { name: "Escopo", exact: true }).selectOption(".")
    await queries.getByRole("combobox", { name: "Profundidade da busca", exact: true }).selectOption("1")
    await expect(queries.locator("[data-atlas-query-unexecuted]")).toBeVisible()
    await expect(answer).toHaveAttribute("data-result-scope", SYNTHETIC.anchor)
    const origin = page.url()
    const selected = answer.locator(`article[data-node-id="${SYNTHETIC.consumer}"] button.atv-node-select`)
    await selected.click()
    const inspector = h.surface("inspector")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.consumer)
    await expect(inspector.getByRole("heading", { name: "atlas.ts", exact: true })).toBeFocused()
    h.identities({ object: SYNTHETIC.consumer, target: SYNTHETIC.scope, execution, queryScope: "." })
    await h.workspace.locator(".atw-origin-return").getByRole("button", { name: "Voltar para Consultas", exact: true }).click()
    await expect(page).toHaveURL(origin)
    await expect(answer).toHaveAttribute("data-result-scope", SYNTHETIC.anchor)
    await expect(queries.getByRole("combobox", { name: "Escopo", exact: true })).toHaveValue(".")
    await expect(queries.getByRole("combobox", { name: "Profundidade da busca", exact: true })).toHaveValue("1")
    await expect(queries.locator("[data-atlas-query-unexecuted]")).toBeVisible()
    await expect(selected).toBeFocused()
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/query")).toHaveLength(1)
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])
    await h.capture("continuity-query-map-return", queries)
    h.journeys.push("executed-result-edited-form-map-return")
  })
})

test("Atlas expands a scoped search explicitly and restores its origin @production-channel", async ({ page }, testInfo) => {
  await withAtlas(page, testInfo, async (h) => {
    await h.go("explore", { surface: "map", mapMode: "list" })
    const explorer = h.surface("explorer")
    const search = explorer.getByRole("searchbox", { name: "Buscar em atlas", exact: true })
    await search.fill("README.md")
    const expand = explorer.getByRole("button", { name: "Buscar no repositório inteiro", exact: true })
    await expect(expand).toBeEnabled()
    await expect(explorer.locator('article[data-node-id="README.md"]')).toHaveCount(0)
    const origin = page.url()
    await expand.click()
    h.identities({ scope: ".", mapFilter: "README.md", mapMode: "list", target: SYNTHETIC.scope })
    await expect(explorer.locator('article[data-node-id="README.md"]')).toBeVisible()
    await h.workspace.locator(".atw-origin-return").getByRole("button", { name: "Voltar para a busca em atlas", exact: true }).click()
    await expect(page).toHaveURL(origin)
    await expect(search).toHaveValue("README.md")
    await expect(search).toBeFocused()
    await expect(explorer.locator('article[data-node-id="README.md"]')).toHaveCount(0)
    await expect(expand).toBeEnabled()
    await h.capture("continuity-scoped-search-return", explorer)
    h.journeys.push("scoped-search-repository-return")
  })
})

test("Atlas palette and legacy links have canonical Map, List and Library destinations @production-channel", async ({ page }, testInfo) => {
  await withAtlas(page, testInfo, async (h) => {
    await h.go("explore", { surface: "knowledge", corpus: "genesis", mapMode: "list" })
    for (const destination of [
      { label: "Explorar · mapa", surface: "map", mode: "map" },
      { label: "Explorar · lista", surface: "map", mode: "list" },
      { label: "Biblioteca", surface: "knowledge", mode: undefined },
      { label: "Explorar · mapa", surface: "map", mode: "map" },
    ]) {
      await page.locator("main.atw-main").focus()
      await page.keyboard.press("/")
      const palette = page.getByRole("dialog", { name: "Buscar", exact: true })
      await expect(palette.getByRole("textbox")).toBeFocused()
      await palette.getByRole("option", { name: destination.label, exact: true }).click()
      await expect(h.workspace).toHaveAttribute("data-atlas-surface", destination.surface)
      h.identities({ surface: destination.surface, target: SYNTHETIC.scope })
      if (destination.mode) {
        await expect(h.surface("explorer")).toHaveAttribute("data-presentation", destination.mode)
        h.identities({ mapMode: destination.mode, view: null, corpus: null })
      } else await expect(page.locator('[data-atlas-reading="library"]')).toBeVisible()
    }
    for (const mode of ["list", "map"]) {
      await page.goto(atlasHref("explore", "", {
        experience: "1", surface: "knowledge", corpus: "genesis", view: mode,
        scope: SYNTHETIC.scope, target: SYNTHETIC.anchor,
      }))
      await h.ready()
      await expect(h.surface("explorer")).toHaveAttribute("data-presentation", mode)
      h.identities({ experience: "2", surface: "map", mapMode: mode, view: null, corpus: null, target: SYNTHETIC.anchor })
    }
    await h.capture("continuity-canonical-destinations", h.surface("explorer"))
    h.journeys.push("palette-map-list-library-and-legacy-destinations")
  })
})
