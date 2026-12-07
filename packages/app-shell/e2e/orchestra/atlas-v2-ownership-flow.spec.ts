import { expect, test } from "@playwright/test"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({
  viewport: { width: 390, height: 900 },
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

test("Atlas 2 exposes ownership actions without retargeting the investigation @production-channel", async ({
  page,
}, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 390, height: 900, theme: "light" })
  let completed = false
  try {
    await h.go("explore", { surface: "map", object: SYNTHETIC.anchor, impact: SYNTHETIC.anchor })
    const inspector = h.surface("inspector")
    await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
    await inspector.getByRole("button", { name: "Ler responsabilidades", exact: true }).click()
    const ownership = h.surface("ownership-document")
    const scope = ownership.getByRole("combobox", { name: "Escopo", exact: true })
    await expect(ownership).toHaveAttribute("data-scope-id", SYNTHETIC.anchor)
    await expect(ownership.locator(".atv-ownership-path")).toHaveText(SYNTHETIC.anchor)
    await scope.selectOption(SYNTHETIC.scope)
    await expect(ownership).toHaveAttribute("data-scope-id", SYNTHETIC.scope)
    await scope.selectOption(SYNTHETIC.anchor)
    await expect(ownership).toHaveAttribute("data-scope-id", SYNTHETIC.anchor)
    await expect(ownership.locator(".atv-ownership-path")).toHaveText(SYNTHETIC.anchor)
    h.identities({
      own: SYNTHETIC.anchor,
      scope: SYNTHETIC.scope,
      target: SYNTHETIC.scope,
      object: SYNTHETIC.anchor,
      impact: SYNTHETIC.anchor,
    })

    const publication = ownership.getByRole("button", { name: "Preparar arquivos locais", exact: true })
    const identities = ownership.locator(".atv-ownership-scope-details")
    await expect(ownership.locator("[data-ownership-context-target]")).toHaveAttribute("data-ownership-context-target", SYNTHETIC.scope)
    await expect(ownership.locator("[data-ownership-context-target]")).toContainText("Em leitura: atlas-route.ts · Alvo do contexto: atlas")
    await identities.locator("summary").press("Enter")
    const territory = ownership.getByRole("button", { name: "Declarar território", exact: true })
    await expect(publication).toBeVisible()
    await expect(publication).toBeEnabled()
    await expect(territory).toBeVisible()
    await expect(territory).toBeEnabled()
    await expect(ownership.getByRole("button", { name: "Preparar contexto", exact: true })).toHaveCount(0)
    const context = h.workspace.getByRole("button", { name: "Preparar contexto", exact: true })
    await expect(context).toHaveCount(1)
    await expect(context).toBeEnabled()
    await expect(h.workspace.locator(".atw-context-labels > strong")).toHaveText("atlas")
    await publication.scrollIntoViewIfNeeded()
    await expect(publication).toBeInViewport({ ratio: 1 })
    await expect(territory).toBeInViewport({ ratio: 1 })
    await h.capture("ownership-actions", ownership.locator(".atv-page-head"))

    await context.click()
    const preview = h.surface("host-preparation")
    await expect(preview.getByLabel("Agente que receberá o contexto", { exact: true })).toHaveValue("backend")
    const nextAction = preview.getByRole("button", { name: "Ver próxima ação", exact: true })
    const actions = preview.getByRole("group", { name: "Próxima ação", exact: true })
    await expect(nextAction).toBeInViewport({ ratio: 1 })
    await expect(nextAction).toBeEnabled()
    await h.capture("preparation-next-action-entry", preview)
    await nextAction.focus()
    await nextAction.press("Enter")
    await expect(actions).toBeFocused()
    await expect(preview.getByRole("button", { name: "Preparar prévia", exact: true })).toBeInViewport({ ratio: 1 })
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    const contextRequest = page.waitForRequest(
      (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/atlas/workspace/prepare",
    )
    await preview.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    expect((await contextRequest).postDataJSON()).toEqual({
      request: {
        kind: "context",
        scope: SYNTHETIC.scope,
        member: "backend",
        expectedManifestId: SYNTHETIC.manifest,
      },
    })
    await expect(preview.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
    await h.closePanel()

    await publication.click()
    h.identities({
      hostKind: "ownership",
      prepare: SYNTHETIC.anchor,
      preparedRead: SYNTHETIC.manifest,
      preparationOpen: "1",
      own: SYNTHETIC.anchor,
      scope: SYNTHETIC.scope,
      target: SYNTHETIC.scope,
      object: SYNTHETIC.anchor,
      impact: SYNTHETIC.anchor,
    })
    await expect(preview.getByLabel("Agente que receberá o contexto", { exact: true })).toHaveCount(0)
    await expect(nextAction).toBeInViewport({ ratio: 1 })
    await nextAction.focus()
    await nextAction.press("Enter")
    await expect(actions).toBeFocused()
    await expect(preview.getByRole("button", { name: "Preparar prévia", exact: true })).toBeInViewport({ ratio: 1 })
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    const publicationRequest = page.waitForRequest(
      (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/atlas/workspace/prepare",
    )
    await preview.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    expect((await publicationRequest).postDataJSON()).toEqual({
      request: {
        kind: "ownership",
        scope: SYNTHETIC.anchor,
        expectedManifestId: SYNTHETIC.manifest,
      },
    })
    await expect(preview.locator(".ath-target-path")).toHaveText(SYNTHETIC.anchor)
    await expect(preview.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toHaveCount(0)
    await expect(actions.getByText("Arquivos nesta prévia: 0", { exact: true })).toBeVisible()
    await expect(actions.getByText("Esta prévia não informa destinos de arquivos.", { exact: true })).toBeVisible()
    await expect(actions.locator(".ath-destination-files")).toHaveCount(0)
    await expect(actions.locator(".ath-action-note")).toHaveCount(0)
    await expect(preview.getByRole("button", { name: "Criar sessão com contexto", exact: true })).toHaveCount(0)
    await h.capture("ownership-publication-preview", preview)
    await h.closePanel()
    await expect(ownership).toHaveAttribute("data-scope-id", SYNTHETIC.anchor)
    await expect(ownership.locator(".atv-ownership-path")).toHaveText(SYNTHETIC.anchor)
    await expect(publication).toBeEnabled()
    await expect(territory).toBeEnabled()

    const reopen = h.workspace.getByRole("button", { name: "Continuar prévia de atlas-route.ts", exact: true })
    await expect(reopen).toHaveCount(1)
    await reopen.click()
    await expect(preview.locator(".ath-target-path")).toHaveText(SYNTHETIC.anchor)
    await expect(preview.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toHaveCount(0)
    await expect(nextAction).toBeInViewport({ ratio: 1 })
    await nextAction.focus()
    await nextAction.press("Enter")
    await expect(actions).toBeFocused()
    await expect(actions.getByText("Arquivos nesta prévia: 0", { exact: true })).toBeInViewport({ ratio: 1 })
    await expect(actions.getByText("Esta prévia não informa destinos de arquivos.", { exact: true })).toBeInViewport({ ratio: 1 })
    await expect(actions.locator(".ath-empty-files")).toHaveText(
      "Descarte esta prévia, confira o projeto e o escopo e prepare uma nova prévia.",
    )
    await expect(actions.locator(".ath-empty-files")).toBeInViewport({ ratio: 1 })
    await expect(preview.getByRole("button", { name: "Descartar prévia", exact: true })).toBeEnabled()
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(2)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    await h.capture("ownership-next-action-keyboard", preview)
    await h.closePanel()
    h.identities({
      hostKind: "ownership",
      prepare: SYNTHETIC.anchor,
      preparationOpen: null,
      own: SYNTHETIC.anchor,
      scope: SYNTHETIC.scope,
      target: SYNTHETIC.scope,
      object: SYNTHETIC.anchor,
      impact: SYNTHETIC.anchor,
    })
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    const prepareCount = fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare").length
    await ownership.getByRole("button", { name: "Usar como alvo do contexto", exact: true }).press("Enter")
    await expect(ownership.getByRole("heading", { level: 2, name: "atlas-route.ts", exact: true })).toBeFocused()
    await expect(ownership.locator("[data-ownership-context-target]")).toHaveAttribute("data-ownership-context-target", SYNTHETIC.anchor)
    h.identities({ own: SYNTHETIC.anchor, target: SYNTHETIC.anchor, scope: SYNTHETIC.scope, prepare: SYNTHETIC.anchor })
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(prepareCount)
    h.journeys.push("ownership-context-publication")
    h.journeys.push("next-action-keyboard-navigation-without-host-posts")
    h.journeys.push("empty-ownership-preview-count-zero-no-destination-no-write-explicit-discard-and-reprepare-guidance")
    h.healthy(["ownership-actions", "preparation-next-action-entry", "ownership-publication-preview", "ownership-next-action-keyboard"])
    completed = true
  } finally {
    try {
      await h.finish(completed)
    } finally {
      await page.close()
      await fixture.dispose()
    }
  }
})
