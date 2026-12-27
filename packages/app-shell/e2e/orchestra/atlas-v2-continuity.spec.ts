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
  const viewport = page.viewportSize()
  if (!viewport) throw new Error("Atlas continuity captures require an explicit viewport")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { ...viewport, theme: "light" })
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

async function preparationDecision(h: CaptureHarness, preview: string, next: string) {
  const bar = h.workspace.locator(":scope > .atw-investigation-bar")
  const target = bar.locator(".atw-target > summary:visible, .atw-context-compact > summary:visible")
  const targetLabel = target.getByText("Próximo alvo", { exact: true })
  const targetName = target.locator("strong")
  const continuation = bar.locator(".atw-prepare-label")
  await expect(target).toHaveCount(1)
  await expect(targetName).toHaveText(next)
  await expect(continuation).toHaveText(`Continuar prévia de ${preview}`)
  for (const label of [targetLabel, targetName, continuation]) {
    await expect(label).toBeVisible()
    await expect(label).toBeInViewport({ ratio: 1 })
    await expect.poll(() => label.evaluate((element) =>
      element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1,
    ), { message: "The preview and next target are readable without hover, clipping or an expanded disclosure" }).toBe(true)
  }
  return bar
}

async function refreshAnotherReading(h: CaptureHarness, codeRevision = "4444444444444444444444444444444444444444") {
  const manifestId = "synthetic-ui-manifest-other-reading"
  replaceSnapshot(h, {
    ...syntheticSnapshot,
    gen: syntheticSnapshot.gen + 1,
    readManifest: {
      ...syntheticManifest,
      manifestId,
      code: { ...syntheticManifest.code!, revision: codeRevision },
    },
    catalog: { ...syntheticSnapshot.catalog!, manifestId },
    facts: syntheticSnapshot.facts.map((fact) => fact.key === SYNTHETIC.fact
      ? { ...fact, claim: "CURRENT READING ONLY: this replacement claim must not overwrite a retained fact." } : fact),
  }, codeRevision === SYNTHETIC.head
    ? "This scenario changes the synthetic manifest and one fact claim while preserving the exact code revision and code paths. Equal code revisions do not make retained comparison evidence compatible with another reading."
    : "This scenario changes the synthetic manifest, code revision and one fact claim while retaining identical code paths. Historical evidence must remain bound to its original reading; equal paths do not establish compatibility.")
  await h.page.locator("main.atw-main").focus()
  await h.page.keyboard.press("g")
  await h.page.keyboard.press("a")
  const refresh = h.surface("activity-workspace").getByRole("button", { name: "Atualizar leitura", exact: true })
  await expect(refresh).toBeEnabled()
  await refresh.click()
  await expect(h.workspace).toHaveAttribute("data-manifest-id", manifestId)
  await expect(refresh).toBeEnabled()
  await h.page.goBack()
  await expect(h.workspace).toHaveAttribute("data-manifest-id", manifestId)
  return manifestId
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
    await page.locator('[data-atlas-destination="explore"]').click()
    await expect(h.surface("explorer").getByRole("searchbox", { name: "Buscar em atlas", exact: true })).toBeEditable()
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.component)
    h.identities({ object: SYNTHETIC.component, target: SYNTHETIC.anchor, prepare: SYNTHETIC.scope, preparedRead: SYNTHETIC.manifest })
    const continuePreview = h.workspace.getByRole("button", { name: "Continuar prévia de atlas", exact: true })
    await expect(continuePreview).toBeEnabled()
    await h.capture("continuity-preview-a-target-b-decision", await preparationDecision(h, "atlas", "atlas-route.ts"))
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
    await factRow.scrollIntoViewIfNeeded()
    await factRow.focus()
    const readerBody = inspector.locator(".atv-inspector-body")
    const readerTop = await readerBody.evaluate((element) => element.scrollTop)
    expect(readerTop).toBeGreaterThan(0)
    await factRow.press("Enter")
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
    await expect.poll(async () => Math.abs((await readerBody.evaluate((element) => element.scrollTop)) - readerTop)).toBeLessThanOrEqual(1)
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
    // The rebuilt workspace keeps view-local query state in Consultas; only the investigation
    // core (scope, selection, target) travels into the map.
    h.identities({ object: SYNTHETIC.consumer, target: SYNTHETIC.scope, execution: null, queryScope: null })
    await h.surface("explorer").getByRole("button", { name: "Lista", exact: true }).click()
    await expect(h.surface("explorer")).toHaveAttribute("data-presentation", "list")
    await expect(h.workspace.locator(".atw-origin-return")).toBeVisible()
    await h.workspace.locator(".atw-origin-return").getByRole("button", { name: "Voltar para Consultas", exact: true }).click()
    await expect(page).toHaveURL(origin)
    await expect(answer).toHaveAttribute("data-result-scope", SYNTHETIC.anchor)
    await expect(queries.getByRole("combobox", { name: "Escopo", exact: true })).toHaveValue(".")
    await expect(queries.getByRole("combobox", { name: "Profundidade da busca", exact: true })).toHaveValue("1")
    await expect(queries.getByRole("combobox", { name: "Profundidade da busca", exact: true }).locator("option:checked")).toHaveText("Até 1 relação")
    await expect(queries.locator("[data-atlas-query-unexecuted]")).toBeVisible()
    await expect(selected).toBeFocused()
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/query")).toHaveLength(1)
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])
    await h.returnedFocus()
    await h.capture("continuity-query-map-return", queries, { preserveViewport: true })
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
    await explorer.getByRole("button", { name: "Mapa", exact: true }).click()
    await expect(explorer).toHaveAttribute("data-presentation", "map")
    await expect(h.workspace.locator(".atw-origin-return")).toBeVisible()
    await h.workspace.locator(".atw-origin-return").getByRole("button", { name: "Voltar para a busca em atlas", exact: true }).click()
    await expect(page).toHaveURL(origin)
    await expect(explorer).toHaveAttribute("data-presentation", "list")
    await expect(search).toHaveValue("README.md")
    await expect(search).toBeFocused()
    await expect(explorer.locator('article[data-node-id="README.md"]')).toHaveCount(0)
    await expect(expand).toBeEnabled()
    await h.returnedFocus()
    await h.capture("continuity-scoped-search-return", explorer, { preserveViewport: true })
    h.journeys.push("scoped-search-repository-return")
  })
})

test("Atlas palette and legacy links reach canonical Map and List destinations and the Explore Library perspective @production-channel", async ({ page }, testInfo) => {
  await withAtlas(page, testInfo, async (h) => {
    // A bare library deep link opens the standalone reader; the palette journeys start from the
    // Explore workspace so the perspective tab below is reachable.
    await h.go("explore", { surface: "map", mapMode: "list" })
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
      if (!destination.mode) {
        await expect(page.locator('[data-atlas-reading="library"]')).toBeVisible()
        h.identities({ corpus: "genesis", view: null })
        continue
      }
      await expect(h.surface("explorer")).toHaveAttribute("data-presentation", destination.mode)
      h.identities({ mapMode: destination.mode, view: null, corpus: null })
    }
    await page.locator('[data-atlas-perspective="knowledge"]').click()
    await expect(h.workspace).toHaveAttribute("data-atlas-surface", "knowledge")
    await expect(page.locator('[data-atlas-reading="library"]')).toBeVisible()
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

test("Atlas keeps historical query objects readable without locating them in a newer map @production-channel", async ({ page }, testInfo) => {
  await withAtlas(page, testInfo, async (h) => {
    await h.go("queries", { mode: "dependents", queryScope: SYNTHETIC.anchor })
    const queries = h.surface("queries-workspace")
    await queries.getByRole("button", { name: "Executar leitura", exact: true }).click()
    const answer = queries.locator(".atv-answer")
    const object = answer.locator(`article[data-node-id="${SYNTHETIC.consumer}"] button.atv-node-select`)
    await expect(answer).toHaveAttribute("data-result-scope", SYNTHETIC.anchor)
    await expect(object).toBeEnabled()
    const execution = new URL(page.url()).searchParams.get("execution")
    expect(execution).toBeTruthy()
    const origin = page.url()
    await refreshAnotherReading(h)
    await expect(page).toHaveURL(origin)
    await expect(answer).toHaveAttribute("data-result-scope", SYNTHETIC.anchor)
    await expect(object).toBeDisabled()
    await expect(answer.locator(`[data-node-id="${SYNTHETIC.consumer}"]`).locator("..").locator("[data-atlas-location-unavailable]"))
      .toHaveAttribute("data-atlas-location-unavailable", "incompatible-reading")
    await expect(queries).toContainText("Este resultado preserva uma leitura anterior.")
    await expect(h.surface("explorer")).toHaveCount(0)
    h.identities({ execution, object: null, queryScope: SYNTHETIC.anchor })
    expect(syntheticSnapshot.catalog!.nodes.some((node) => node.id === SYNTHETIC.consumer)).toBe(true)
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/query")).toHaveLength(1)
    await h.capture("continuity-historical-query-location-blocked", queries)
    h.journeys.push("historical-result-does-not-locate-equal-path-in-current-map")
  })
})

test("Atlas blocks a retained comparison from another manifest even when the code revision is unchanged @production-channel", async ({ page }, testInfo) => {
  await withAtlas(page, testInfo, async (h) => {
    await h.go("explore", {
      surface: "changes", base: SYNTHETIC.base, head: SYNTHETIC.head, impactScope: SYNTHETIC.anchor,
    })
    const comparison = h.surface("impact-workspace")
    await comparison.getByRole("button", { name: "Comparar revisões", exact: true }).click()
    const detail = comparison.locator(".ati-detail")
    await expect(detail.getByRole("heading", { name: "atlas-route.ts", exact: true })).toBeVisible()
    const inspect = detail.getByRole("button", { name: "Inspecionar objeto", exact: true })
    await expect(inspect).toBeEnabled()
    await expect(page).toHaveURL(/comparison=synthetic-impact-result/)
    const origin = page.url()
    await refreshAnotherReading(h, SYNTHETIC.head)
    await expect(page).toHaveURL(origin)
    await expect(h.workspace.locator(".atw-project .atw-revision code")).toHaveAttribute("title", SYNTHETIC.head)
    await expect(comparison.locator(`.ati-revisions code[title="${SYNTHETIC.head}"]`)).toHaveText(SYNTHETIC.head.slice(0, 10))
    await expect(comparison.locator("[data-atlas-comparison-result-scope] code")).toHaveText(SYNTHETIC.anchor)
    await expect(detail.getByRole("heading", { name: "atlas-route.ts", exact: true })).toBeVisible()
    await expect(inspect).toBeDisabled()
    const reason = detail.locator("[data-atlas-location-unavailable]")
    await expect(reason).toHaveAttribute("data-atlas-location-unavailable", "incompatible-reading")
    await expect(reason).toBeVisible()
    await expect(inspect).toHaveAccessibleDescription("Este objeto só pode ser localizado no mapa da mesma leitura. O conteúdo e as fontes da leitura original continuam disponíveis.")
    await expect(h.surface("explorer")).toHaveCount(0)
    h.identities({
      comparison: "synthetic-impact-result", base: SYNTHETIC.base, head: SYNTHETIC.head,
      impactScope: SYNTHETIC.anchor, object: null,
    })
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/impact")).toHaveLength(1)
    await h.capture("continuity-comparison-same-revision-other-manifest", comparison)
    // A separate, explicitly framed record shows the disabled decision and its
    // explanation; the preceding capture preserves the report's overall frame.
    await reason.scrollIntoViewIfNeeded()
    await expect(inspect).toBeInViewport({ ratio: 1 })
    await expect(reason).toBeInViewport({ ratio: 1 })
    await h.capture("continuity-comparison-incompatible-decision", detail, { reviewViewport: true })
    h.journeys.push("comparison-needs-exact-head-manifest-not-only-code-revision")
  })
})

test("Atlas keeps a retained fact and source bound to their old reading after refresh @production-channel", async ({ page }, testInfo) => {
  await withAtlas(page, testInfo, async (h) => {
    await h.go("queries", { mode: "facts", queryScope: SYNTHETIC.scope })
    const queries = h.surface("queries-workspace")
    await queries.getByRole("button", { name: "Executar leitura", exact: true }).click()
    const resultFact = queries.locator(`button[data-fact-key="${SYNTHETIC.fact}"]`)
    await expect(resultFact).toBeEnabled()
    await resultFact.click()
    const panel = h.workspace.locator(".atw-inspector")
    const fact = panel.locator(`[data-fact-detail="${SYNTHETIC.fact}"]`)
    const locate = fact.getByRole("button", { name: "Localizar no mapa", exact: true })
    const source = fact.getByRole("button", { name: `Abrir fonte: ${SYNTHETIC.anchor}`, exact: true })
    await expect(locate).toBeEnabled()
    await source.click()
    await expect(h.surface("source-reader")).toBeVisible()
    const sourceUrl = page.url()
    await refreshAnotherReading(h)
    await expect(page).toHaveURL(sourceUrl)
    await expect(h.surface("source-reader")).toBeVisible()
    h.identities({ sourceRead: SYNTHETIC.manifest, sourceRevision: SYNTHETIC.head, factRead: SYNTHETIC.manifest })
    await panel.getByRole("button", { name: "Voltar para a afirmação", exact: true }).click()
    await expect(fact.getByRole("heading", { level: 2 })).toHaveText("A navegação preserva escopo, seleção e leitura como identidades independentes.")
    await expect(locate).toBeDisabled()
    await expect(fact.locator("[data-atlas-location-unavailable]")).toHaveAttribute("data-atlas-location-unavailable", "incompatible-reading")
    await expect(source).toBeEnabled()
    await expect(source).toBeFocused()
    h.identities({ fact: SYNTHETIC.fact, factRead: SYNTHETIC.manifest, source: null, object: null })
    await source.click()
    await expect(h.surface("source-reader")).toBeVisible()
    await panel.getByRole("button", { name: "Voltar para a afirmação", exact: true }).click()
    await expect(locate).toBeDisabled()
    await expect(fact).not.toContainText("CURRENT READING ONLY")
    await expect(h.surface("explorer")).toHaveCount(0)
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/query")).toHaveLength(1)
    await h.capture("continuity-historical-fact-location-blocked", fact)
    h.journeys.push("retained-fact-source-reading-after-refresh")
  })
})

test("Atlas binds a direct fact link before a source round trip can encounter a newer reading @production-channel", async ({ page }, testInfo) => {
  await withAtlas(page, testInfo, async (h) => {
    await h.go("fact", {}, SYNTHETIC.fact)
    const factPage = h.surface("fact-page")
    const fact = factPage.locator(`[data-fact-detail="${SYNTHETIC.fact}"]`)
    await expect(fact).toBeVisible()
    h.identities({ factRead: SYNTHETIC.manifest })
    await fact.getByRole("button", { name: `Abrir fonte: ${SYNTHETIC.anchor}`, exact: true }).click()
    await expect(h.surface("source-reader")).toBeVisible()
    await refreshAnotherReading(h)
    await expect(h.surface("source-reader")).toBeVisible()
    await h.workspace.locator(".atw-panel-head").getByRole("button", { name: "Voltar para a afirmação", exact: true }).click()
    await expect(fact).toHaveCount(0)
    await expect(factPage.getByRole("status")).toContainText("Esta leitura registrada não está mais disponível")
    await expect(factPage).not.toContainText("CURRENT READING ONLY")
    await expect(factPage.locator(".atw-source-data code").filter({ hasText: SYNTHETIC.manifest })).toHaveText(SYNTHETIC.manifest)
    h.identities({ factRead: SYNTHETIC.manifest, source: null, object: null })
    await expect(factPage.getByRole("button", { name: "Localizar no mapa", exact: true })).toHaveCount(0)
    await h.capture("continuity-direct-fact-reading-bound", factPage)
    h.journeys.push("direct-fact-link-does-not-rebind-after-refresh")
  })
})

for (const width of [1440, 390]) {
  test(`Atlas distinguishes homonymous preview and next-target paths before the decision at ${width} @production-channel`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await withAtlas(page, testInfo, async (h) => {
      const preview = `${SYNTHETIC.scope}/index.ts`
      const next = `${SYNTHETIC.scope}/v2/index.ts`
      const template = syntheticSnapshot.catalog!.nodes.find((node) => node.id === SYNTHETIC.anchor)!
      const additions = [preview, next].map((path) => ({
        ...template, id: path, path, label: "index.ts", parentId: path.slice(0, path.lastIndexOf("/")), dependencyId: path,
      }))
      replaceSnapshot(h, {
        ...syntheticSnapshot,
        catalog: {
          ...syntheticSnapshot.catalog!,
          nodes: [...syntheticSnapshot.catalog!.nodes, ...additions],
          edges: [...syntheticSnapshot.catalog!.edges, ...additions.map((node) => ({
            from: node.parentId, to: node.id, relation: "contains" as const, source: "git-index" as const,
          }))],
        },
      }, "This scenario adds two synthetic files named index.ts under distinct existing directories to qualify preview/target disambiguation; no native index or preparation evidence is implied.")
      await h.go("explore", { surface: "map", mapMode: "list", target: preview })
      await h.workspace.locator(".atw-prepare").click()
      const preparation = h.surface("host-preparation")
      await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
      await expect(preparation.getByLabel("Contexto a entregar", { exact: true })).toBeVisible()
      await h.closePanel()
      const explorer = h.surface("explorer")
      const inspector = h.surface("inspector")
      await explorer.locator(`article[data-node-id="${SYNTHETIC.scope}/v2"] button.atv-node-select`).click()
      await inspector.getByRole("button", { name: "Entrar no escopo", exact: true }).click()
      await expect(explorer.getByRole("searchbox", { name: "Buscar em v2", exact: true })).toBeEditable()
      await explorer.locator(`article[data-node-id="${next}"] button.atv-node-select`).click()
      await inspector.getByRole("button", { name: "Usar como alvo do contexto", exact: true }).click()
      await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
      await explorer.getByRole("button", { name: "Mapa", exact: true }).click()
      await expect(explorer).toHaveAttribute("data-presentation", "map")
      await expect(h.workspace).toHaveAttribute("data-map-canvas", "true")
      const continuePreview = h.workspace.locator(".atw-prepare")
      await expect(continuePreview).toHaveAccessibleName(`Continuar prévia de ${preview}`)
      await expect(continuePreview).toHaveAttribute("title", `Continuar prévia de ${preview}`)
      const header = await preparationDecision(h, "atlas/index.ts", "v2/index.ts")
      h.identities({ target: next, prepare: preview, preparedRead: SYNTHETIC.manifest })
      await h.capture("continuity-homonymous-header-decision", header)
      await continuePreview.click()
      await expect(preparation).toHaveAttribute("data-preparation-target", preview)
      await expect(preparation.locator("[data-preparation-target-identities] dd code")).toHaveText([preview, next])
      const replace = preparation.getByRole("button", { name: `Descartar a prévia de ${preview} e preparar ${next}`, exact: true })
      await expect(replace).toBeEnabled()
      h.identities({ target: next, prepare: preview, preparedRead: SYNTHETIC.manifest })
      await h.capture("continuity-homonymous-preview-target", preparation)
      await replace.click()
      await expect(preparation).toHaveAttribute("data-preparation-target", next)
      expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
      expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
      h.journeys.push("homonymous-preview-and-target-are-disambiguated")
    })
  })
}

test("Atlas names the existing preview and different next target before a mobile decision @production-channel", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await withAtlas(page, testInfo, async (h) => {
    await h.go("explore", { surface: "map", mapMode: "list" })
    const preparation = h.surface("host-preparation")
    await h.workspace.locator(".atw-prepare").click()
    await expect(preparation).toHaveAttribute("data-preparation-target", SYNTHETIC.scope)
    await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    await expect(preparation.getByLabel("Contexto a entregar", { exact: true })).toContainText("Contexto sintético para revisão da interface")
    await h.closePanel()
    await h.surface("explorer").locator(`article[data-node-id="${SYNTHETIC.anchor}"] button.atv-node-select`).click()
    const inspector = h.surface("inspector")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await inspector.getByRole("button", { name: "Usar como alvo do contexto", exact: true }).click()
    await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
    await h.surface("explorer").getByRole("button", { name: "Mapa", exact: true }).click()
    await expect(h.surface("explorer")).toHaveAttribute("data-presentation", "map")
    await expect(h.workspace).toHaveAttribute("data-map-canvas", "true")
    const header = await preparationDecision(h, "atlas", "atlas-route.ts")
    h.identities({ target: SYNTHETIC.anchor, prepare: SYNTHETIC.scope, preparedRead: SYNTHETIC.manifest })
    await h.capture("continuity-mobile-preview-a-target-b-decision", header)
    await h.workspace.getByRole("button", { name: "Continuar prévia de atlas", exact: true }).click()
    await expect(preparation).toHaveAttribute("data-preparation-target", SYNTHETIC.scope)
    await expect(preparation.locator(`[data-next-preparation-target="${SYNTHETIC.anchor}"]`)).toContainText("Prévia: atlas · Próximo alvo: atlas-route.ts")
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    h.journeys.push("mobile-preview-a-next-target-b-visible-before-decision")
  })
})

test("Atlas abandons a pending query response when history restores an earlier execution @production-channel", async ({ page }, testInfo) => {
  await withAtlas(page, testInfo, async (h) => {
    await h.go("queries", { mode: "facts", queryScope: SYNTHETIC.anchor })
    const queries = h.surface("queries-workspace")
    const answer = queries.locator(".atv-answer")
    await queries.getByRole("button", { name: "Executar leitura", exact: true }).click()
    await expect(answer).toHaveAttribute("data-result-scope", SYNTHETIC.anchor)
    await expect(queries.getByRole("button", { name: "Editar consulta", exact: true })).toBeEnabled()
    const executionA = new URL(page.url()).searchParams.get("execution")
    expect(executionA).toBeTruthy()
    await queries.getByRole("button", { name: "Editar consulta", exact: true }).click()
    await queries.getByRole("combobox", { name: "Escopo", exact: true }).selectOption(".")
    const originA = page.url()
    await queries.getByRole("button", { name: "Executar leitura", exact: true }).click()
    await expect(answer).toHaveAttribute("data-result-scope", ".")
    await expect(queries.getByRole("button", { name: "Editar consulta", exact: true })).toBeEnabled()
    const executionB = new URL(page.url()).searchParams.get("execution")
    expect(executionB).not.toBe(executionA)
    await queries.getByRole("button", { name: "Editar consulta", exact: true }).click()
    await queries.getByRole("combobox", { name: "Leitura", exact: true }).selectOption("dependents")
    const held = h.fixture.holdNext("POST", "/api/atlas/workspace/query")
    try {
      await queries.getByRole("button", { name: "Executar leitura", exact: true }).click()
      const request = await held.requested
      const executionC = (request.body as { executionId: string }).executionId
      expect(executionC).toBeTruthy()
      expect(executionC).not.toBe(executionA)
      await expect(answer).toHaveAttribute("aria-busy", "true")
      const aborted = page.waitForEvent("requestfailed", {
        predicate: (request) => new URL(request.url()).pathname === "/api/atlas/workspace/query"
          && (request.postDataJSON() as { executionId: string }).executionId === executionC,
      })
      await page.goBack()
      await expect(page).toHaveURL(originA)
      await expect(answer).toHaveAttribute("data-result-scope", SYNTHETIC.anchor)
      await expect(answer).toHaveAttribute("aria-busy", "false")
      held.release()
      await aborted
      await expect.poll(() => request.responseDigest).toBeTruthy()
      await expect(page).toHaveURL(originA)
      await expect(answer).toHaveAttribute("data-result-scope", SYNTHETIC.anchor)
      h.identities({ execution: executionA })
      await expect(answer.locator(`article[data-node-id="${SYNTHETIC.consumer}"]`)).toHaveCount(0)
      expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/query")).toHaveLength(3)
      await h.capture("continuity-pending-query-history-return", queries)
      h.journeys.push("pending-query-c-cannot-replace-restored-execution-a")
    } finally {
      held.release()
    }
  })
})
