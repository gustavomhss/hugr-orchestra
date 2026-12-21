import { createHash } from "node:crypto"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { Schema } from "effect"
import { AtlasHostExecuteInput, AtlasHostOperationResult, AtlasHostPreview } from "@orchestra/schema/atlas-host"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { SYNTHETIC, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { syntheticPreparation, syntheticReceipt } from "./atlas-v2-synthetic.workspace"
import { setupSyntheticAtlas, type SyntheticRequest } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

for (const width of [1440, 390]) {
  test(`Atlas 2 reviews local Ownership files and retains the materialized receipt without claiming publication at ${width}px @production-channel`, async ({ page }, testInfo) => {
    if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
    expect(testInfo.config.metadata.bundle).toBe("production")
    await page.setViewportSize({ width, height: 900 })
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
    const own = await ownershipFixture(page, "materialized")
    const h = createCaptureHarness(page, testInfo, own.fixture, { width, height: 900, theme: "light" })
    let completed = false
    try {
      await h.go("ownership", { own: SYNTHETIC.anchor, object: SYNTHETIC.anchor, impact: SYNTHETIC.anchor })
      const document = h.surface("ownership-document")
      await expect(document).toHaveAttribute("data-scope-id", SYNTHETIC.anchor)
      await expect(document.getByRole("heading", { name: "Documento de responsabilidades", exact: true })).toBeInViewport({ ratio: 1 })
      await expect(document.locator(".atv-evidence-row")).toHaveCount(2)
      await expect(document.locator('.atv-evidence-row[data-state="unknown"]')).toHaveCount(2)
      await document.getByRole("button", { name: "Preparar arquivos locais", exact: true }).click()
      const preparation = h.surface("host-preparation")
      await expect(h.workspace.locator(".atw-panel-head")).toContainText("Arquivos locais de responsabilidades")
      await assertStages(preparation, [false, false, false], "Preparar")
      await assertNoSession(preparation)
      const nextAction = preparation.getByRole("button", { name: "Ver próxima ação", exact: true })
      const actions = preparation.getByRole("group", { name: "Próxima ação", exact: true })
      await expect(nextAction).toBeInViewport({ ratio: 1 })
      await expect(nextAction).toBeEnabled()
      await nextAction.focus()
      await nextAction.press("Enter")
      await expect(actions).toBeFocused()
      await expect(preparation.getByRole("button", { name: "Preparar prévia", exact: true })).toBeInViewport({ ratio: 1 })
      expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])
      expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
      const requested = page.waitForRequest(
        (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/atlas/workspace/prepare",
      )
      await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
      expect((await requested).postDataJSON()).toEqual({
        request: { kind: "ownership", scope: SYNTHETIC.anchor, expectedManifestId: SYNTHETIC.manifest },
      })
      await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.anchor)
      await expect(preparation.getByRole("heading", { name: "atlas-route.ts", exact: true })).toBeVisible()
      await assertStages(preparation, [true, false, false], "Revisar")
      const content = preparation.locator("details.ath-prompt").filter({ has: page.locator("summary", { hasText: /^Responsabilidades e regras$/ }) })
      await expect(content).toHaveCount(1)
      await expect(content).toHaveJSProperty("open", true)
      await expect(content.locator("pre")).toBeVisible()
      await expect(content.locator("pre")).toHaveText(own.preview.prompt)
      await content.locator("summary").click()
      await expect(content).toHaveJSProperty("open", false)
      await expect(preparation.locator("summary", { hasText: /^Contexto a entregar$/ })).toHaveCount(0)
      await expect(preparation.locator(".ath-summary p")).toHaveText(
        "Esta prévia abrange arquivos locais. Commit, publicação da branch e pull request são ações separadas.",
      )
      await expect(preparation.locator(".ath-action-note")).toHaveText(
        "A ação abaixo grava os arquivos listados neste projeto.",
      )
      for (const file of own.preview.files) {
        const detail = preparation.locator("details.ath-prompt").filter({ has: page.locator("summary code", { hasText: file.path }) })
        await expect(detail).toHaveCount(1)
        await expect(detail.locator("summary small")).toHaveText(file.beforeDigest ? "Substituir arquivo existente" : "Criar arquivo")
        await detail.locator(":scope > summary").click()
        await expect(detail.locator("pre")).toHaveText(file.content)
        await detail.locator(".ath-file-identity summary").click()
        await expect(detail.locator("dd code")).toHaveText([file.beforeDigest ?? "∅", file.afterDigest])
        await detail.locator(".ath-file-identity summary").click()
        await detail.locator(":scope > summary").click()
      }
      await preparation.locator(".ath-identities summary").click()
      await expect(preparation.locator(".ath-identities")).toContainText(own.preview.manifestId)
      await expect(preparation.locator(".ath-identities")).toContainText(own.preview.governanceManifestId)
      await preparation.locator(".ath-identities summary").click()
      expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
      await nextAction.focus()
      await nextAction.press("Enter")
      await expect(actions).toBeFocused()
      await expect(preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toBeInViewport({ ratio: 1 })
      const destination = preparation.getByRole("region", { name: "Destino e efeito", exact: true })
      await expect(destination).toBeInViewport({ ratio: 1 })
      await expect(destination).toContainText(SYNTHETIC.project)
      await expect(destination.locator("dd code")).toHaveText(SYNTHETIC.anchor)
      await expect(destination).toContainText("1 arquivo novo")
      await expect(destination).toContainText("1 arquivo a substituir")
      for (const file of own.preview.files) {
        const review = destination.getByRole("button", { name: `Revisar ${file.path}`, exact: true })
        await expect(review).toContainText(file.path.split("/").at(-1)!)
        const path = destination.locator("li").filter({ has: page.getByRole("button", { name: `Revisar ${file.path}`, exact: true }) }).locator(".ath-destination-path")
        const pathSummary = path.locator(":scope > summary")
        await expect(pathSummary).toHaveText("Destino completo")
        await expect(pathSummary).toHaveAccessibleName(`Destino completo de ${file.path}`)
        await expect(path).toHaveJSProperty("open", false)
        await pathSummary.focus()
        await pathSummary.press("Enter")
        await expect(pathSummary).toBeFocused()
        await expect(path.locator("[data-source-path]")).toHaveText(file.path)
        await expect(path.locator("[data-source-path]")).toBeVisible()
        const copy = path.getByRole("button", { name: `Copiar ${file.path}`, exact: true })
        await copy.focus()
        await expect(copy).toBeFocused()
        await expect(path.locator("[data-source-path]")).toBeInViewport({ ratio: 1 })
        await copy.press("Enter")
        await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(file.path)
        await pathSummary.focus()
        await pathSummary.press("Enter")
        await expect(path).toHaveJSProperty("open", false)
        await review.focus()
        await review.press("Enter")
        const detail = preparation.locator("details.ath-prompt").filter({ has: page.locator("summary code", { hasText: file.path }) })
        await expect(detail).toHaveJSProperty("open", true)
        await expect(detail.locator(":scope > summary")).toBeFocused()
        await expect(detail.locator("pre")).toHaveText(file.content)
        await expect(detail.locator("summary code")).toHaveText(file.path)
        await detail.locator(":scope > summary").press("Enter")
        await nextAction.focus()
        await nextAction.press("Enter")
        await expect(actions).toBeFocused()
      }
      expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
      expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
      await h.capture("ownership-files-reviewed", preparation)

      const executed = page.waitForRequest(
        (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/atlas/workspace/execute",
      )
      await preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true }).click()
      const intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)((await executed).postDataJSON())
      expect(intent).toEqual({
        operationId: expect.any(String), preparedDigest: own.preview.preparedDigest, destination: "worktree", start: false,
      })
      const receipt = preparation.locator('.ath-receipt[data-state="materialized"]')
      await expect(receipt.getByRole("heading", { name: "Arquivos locais confirmados", exact: true })).toBeVisible()
      await expect(receipt.locator("p")).toHaveText(
        "O comprovante confirma que os arquivos foram gravados neste projeto. A publicação no Git continua sendo uma etapa separada.",
      )
      await expect(receipt).toContainText(intent.operationId)
      await assertReceiptIdentities(page, receipt, intent.operationId, own.preview.files.map((file) => file.path))
      await assertStages(preparation, [true, true, true])
      await assertNoSession(preparation)
      await expect(preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toHaveCount(0)
      await expect(nextAction).toHaveCount(0)
      const discard = preparation.getByRole("group", { name: "Descartar prévia", exact: true })
      await expect(discard).toHaveAccessibleDescription(
        "Descartar remove apenas esta prévia. Os arquivos já gravados permanecem no projeto.",
      )
      await expect(discard.getByText(
        "Descartar remove apenas esta prévia. Os arquivos já gravados permanecem no projeto.", { exact: true },
      )).toBeVisible()
      await h.closePanel()
      // A synthetic local-write receipt cannot promote Git publication or session delivery evidence.
      await expect(document.locator('.atv-evidence-row[data-state="unknown"]')).toHaveCount(2)
      await expect(document.locator('.atv-evidence-row[data-state="verified"]')).toHaveCount(0)
      await h.workspace.getByRole("button", { name: "Continuar prévia de atlas-route.ts", exact: true }).click()
      await expect(receipt).toContainText(intent.operationId)
      await assertReceiptIdentities(page, receipt, intent.operationId, own.preview.files.map((file) => file.path))
      await assertNoSession(preparation)
      await expect(discard).toHaveAccessibleDescription(
        "Descartar remove apenas esta prévia. Os arquivos já gravados permanecem no projeto.",
      )
      h.identities({ hostOperation: intent.operationId, hostKind: "ownership", scope: SYNTHETIC.scope, target: SYNTHETIC.scope, own: SYNTHETIC.anchor })
      expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
      expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
      await h.capture("ownership-materialized-reopened", preparation)
      h.journeys.push("ownership-review-local-files-write-fixture-reopen-without-publication-or-delivery")
      h.healthy(["ownership-files-reviewed", "ownership-materialized-reopened"])
      completed = true
    } finally {
      try {
        await h.finish(completed)
      } finally {
        await page.close()
        await own.fixture.dispose()
      }
    }
  })
}

for (const emptyFiles of [false, true]) {
  test(`Atlas 2 reopens an uncertain Ownership receipt from Activity and reconciles the same local operation with ${emptyFiles ? "zero" : "two"} preview files @production-channel`, async ({ page }, testInfo) => {
    if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
    expect(testInfo.config.metadata.bundle).toBe("production")
    const own = await ownershipFixture(page, "unknown", emptyFiles)
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
    const h = createCaptureHarness(page, testInfo, own.fixture, { width: 1440, height: 900, theme: "light" })
    const captures = emptyFiles
      ? ["ownership-empty-unknown-receipt", "ownership-empty-reconciled-same-operation"] as const
      : ["ownership-unknown-receipt", "ownership-reconciled-same-operation"] as const
    let completed = false
    try {
      // A prior context route must not rename a recovered Ownership operation.
      await h.go("activity", { hostKind: "context", prepare: SYNTHETIC.scope, preparedRead: SYNTHETIC.manifest })
      const recorded = h.workspace.locator(`.atk-event[data-operation-id="${own.operationId}"]`)
      await expect(recorded).toHaveAttribute("data-outcome", "unknown")
      await recorded.getByRole("button", { name: "Abrir operação registrada", exact: true }).click()
      const preparation = h.surface("host-preparation")
      const receipt = preparation.locator('.ath-receipt[data-state="unknown"]')
      await expect(receipt).toContainText(own.operationId)
      await expect(receipt.locator("p")).toHaveText(
        "Não foi possível confirmar o resultado. Verifique e continue esta mesma operação antes de iniciar outra.",
      )
      await expect(receipt.getByRole("heading", { name: "Resultado ainda não confirmado", exact: true })).toBeVisible()
      await expect(receipt.locator("[data-source-path]")).toHaveCount(0)
      await expect(h.workspace.locator(".atw-panel-head")).toContainText("Arquivos locais de responsabilidades")
      await expect(recorded.getByRole("heading", { name: "Arquivos locais de responsabilidades", exact: true })).toBeVisible()
      await assertStages(preparation, [true, true, false], "Gravar arquivos")
      await assertNoSession(preparation)
      await expect(preparation.getByRole("heading", { name: "Arquivos locais confirmados", exact: true })).toHaveCount(0)
      const nextAction = preparation.getByRole("button", { name: "Ver próxima ação", exact: true })
      const reconcile = preparation.getByRole("button", { name: "Verificar e continuar operação", exact: true })
      await expect(reconcile).toBeEnabled()
      await expect(preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toHaveCount(0)
      await expect(preparation.locator(".ath-empty-files")).toHaveCount(0)
      if (emptyFiles) {
        expect(own.preview.files).toEqual([])
        await expect(preparation.getByText("Arquivos nesta prévia: 0", { exact: true })).toBeVisible()
        await expect(preparation.getByText("Esta prévia não informa destinos de arquivos.", { exact: true })).toBeVisible()
      }
      await expect(nextAction).toBeInViewport({ ratio: 1 })
      await nextAction.focus()
      await nextAction.press("Enter")
      await expect(preparation.getByRole("group", { name: "Próxima ação", exact: true })).toBeFocused()
      await expect(preparation.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toBeInViewport({ ratio: 1 })
      await expect(preparation.getByRole("button", { name: "Descartar prévia", exact: true })).toBeDisabled()
      expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])
      expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
      await h.capture(captures[0], preparation)
      await h.closePanel()
      await recorded.getByRole("button", { name: "Abrir operação registrada", exact: true }).click()
      await expect(receipt).toContainText(own.operationId)
      await expect(receipt.locator("p")).toHaveText(
        "Não foi possível confirmar o resultado. Verifique e continue esta mesma operação antes de iniciar outra.",
      )
      expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])
      expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
      await expect(preparation.locator(".ath-action-note")).toHaveText(
        "Reenvia a solicitação original com a mesma identidade. Recupera o resultado registrado ou tenta concluir o trabalho pendente após verificar novamente suas fontes.",
      )
      const executed = page.waitForRequest(
        (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/atlas/workspace/execute",
      )
      await expect(reconcile).toBeEnabled()
      await reconcile.click()
      expect((await executed).postDataJSON()).toEqual(own.originalIntent)
      const confirmed = preparation.locator('.ath-receipt[data-state="materialized"]')
      await expect(confirmed).toContainText(own.operationId)
      await expect(confirmed.getByRole("heading", { name: emptyFiles ? "Operação registrada" : "Arquivos locais confirmados", exact: true })).toBeVisible()
      if (emptyFiles) {
        await expect(confirmed.locator(".ath-receipt-count")).toHaveText("Destinos de arquivos no comprovante: 0")
        await expect(confirmed.locator("p")).toHaveText("Este comprovante registra a operação sem listar destinos de arquivos.")
      }
      await assertReceiptIdentities(page, confirmed, own.operationId, own.preview.files.map((file) => file.path))
      await assertStages(preparation, [true, true, true])
      await assertNoSession(preparation)
      await expect(recorded).toHaveAttribute("data-outcome", "materialized")
      await expect(recorded.getByRole("button", { name: "Abrir sessão", exact: true })).toHaveCount(0)
      h.identities({ hostOperation: own.operationId, hostKind: "context", prepare: `operation:${own.operationId}`, preparationOpen: "1" })
      expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])
      expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
      await h.capture(captures[1], preparation)
      h.journeys.push("activity-ownership-unknown-close-reopen-reconcile-original-worktree-intent")
      if (emptyFiles) h.journeys.push("empty-preview-retained-intent-remains-reconcilable-no-new-preparation-or-operation-identity")
      h.healthy(captures)
      completed = true
    } finally {
      try {
        await h.finish(completed)
      } finally {
        await page.close()
        await own.fixture.dispose()
      }
    }
  })
}

test("Atlas 2 keeps blocked Ownership recovery explicit without a current catalog or a new write @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const own = await ownershipFixture(page, "blocked")
  const h = createCaptureHarness(page, testInfo, own.fixture, { width: 1440, height: 900, theme: "light" })
  own.fixture.setSnapshot({ ...syntheticSnapshot, catalog: undefined })
  let completed = false
  try {
    await page.goto(atlasHref("explore", "", {
      experience: "2", scope: SYNTHETIC.scope, target: SYNTHETIC.scope,
      hostKind: "context", hostOperation: own.operationId, prepare: `operation:${own.operationId}`, preparationOpen: "1",
    }))
    const recovery = page.locator('[data-atlas-v2="operation-recovery"]')
    const preparation = recovery.locator('[data-atlas-v2="host-preparation"]')
    const receipt = preparation.locator('.ath-receipt[data-state="blocked"]')
    await expect(receipt).toContainText(own.operationId)
    await expect(receipt.locator("p")).toHaveText(
      "Este recibo registra uma operação bloqueada. Ele não confirma nenhuma alteração.",
    )
    await expect(receipt.getByRole("heading", { name: "Operação bloqueada", exact: true })).toBeVisible()
    await expect(recovery.getByRole("heading", { name: "Arquivos locais de responsabilidades", exact: true })).toBeVisible()
    await expect(receipt.locator("[data-source-path]")).toHaveCount(0)
    await assertStages(preparation, [true, true, false], "Gravar arquivos")
    await assertNoSession(preparation)
    await expect(preparation.getByRole("heading", { name: "Arquivos locais confirmados", exact: true })).toHaveCount(0)
    await expect(preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toBeDisabled()
    await expect(preparation.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toHaveCount(0)
    const nextAction = preparation.getByRole("button", { name: "Ver próxima ação", exact: true })
    await expect(nextAction).toBeEnabled()
    await nextAction.focus()
    await nextAction.press("Enter")
    await expect(preparation.getByRole("group", { name: "Próxima ação", exact: true })).toBeFocused()
    await expect(preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toBeInViewport({ ratio: 1 })
    await expect(preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toBeDisabled()
    expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])
    expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    await recovery.getByRole("button", { name: "Fechar", exact: true }).click()
    await expect(recovery).toHaveCount(0)
    h.identities({ hostOperation: own.operationId, preparationOpen: null, hostKind: "context" })
    await page.goBack()
    await expect(receipt).toContainText(own.operationId)
    await expect(receipt.locator("p")).toHaveText(
      "Este recibo registra uma operação bloqueada. Ele não confirma nenhuma alteração.",
    )
    await expect(preparation.getByRole("button", { name: "Gravar arquivos revisados", exact: true })).toBeDisabled()
    await assertNoSession(preparation)
    h.identities({ hostOperation: own.operationId, preparationOpen: "1", hostKind: "context" })
    expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])
    expect(own.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    const recoveredRules = preparation.locator("details.ath-prompt").filter({ has: page.locator("summary", { hasText: /^Responsabilidades e regras$/ }) })
    await expect(recoveredRules).toHaveJSProperty("open", true)
    await expect(recoveredRules.locator("pre")).toBeVisible()
    await expect(recoveredRules.locator("pre")).toHaveText(own.preview.prompt)
    await receipt.scrollIntoViewIfNeeded()
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    // Recovery has no workspace. Retain its PNG without implying the workspace geometry checks ran.
    const file = "atlas-v2-synthetic-ownership-blocked-recovery-1440-light.png"
    const path = testInfo.outputPath(file)
    const bytes = await page.screenshot({ path, fullPage: false, animations: "disabled" })
    await testInfo.attach(file, { path, contentType: "image/png" })
    h.captures.push({
      file, surface: "ownership-blocked-recovery", sha256: createHash("sha256").update(bytes).digest("hex"),
      url: new URL(page.url()).pathname + new URL(page.url()).search,
      viewport: h.variant, provenance: "synthetic-ui-fixture", catalogManifestId: null,
      identities: Object.fromEntries(new URL(page.url()).searchParams),
      layout: null, geometryChecks: "Not collected: recovery without workspace",
    })
    h.journeys.push("ownership-blocked-root-recovery-close-back-no-confirmation-no-write")
    h.healthy(["ownership-blocked-recovery"])
    completed = true
  } finally {
    try {
      await h.finish(completed)
    } finally {
      await page.close()
      await own.fixture.dispose()
    }
  }
})

async function assertReceiptIdentities(page: Page, receipt: Locator, operationId: string, paths: readonly string[]) {
  const files = receipt.locator(".ath-receipt-file")
  await expect(receipt.locator(".ath-receipt-count")).toHaveText(`Destinos de arquivos no comprovante: ${paths.length}`)
  await expect(files).toHaveCount(paths.length)
  await expect(receipt.locator("[data-source-path]")).toHaveText([...paths])
  for (const [index, path] of paths.entries()) {
    const file = files.nth(index)
    const summary = file.locator(":scope > summary")
    await expect(summary.locator("strong")).toHaveText(path.split("/").at(-1)!)
    await expect(summary).toContainText("Destino completo")
    await expect(summary).toHaveAccessibleName(`Destino completo de ${path}`)
    await expect(file).toHaveJSProperty("open", false)
    await summary.focus()
    await summary.press("Enter")
    await expect(summary).toBeFocused()
    const value = file.locator("[data-source-path]")
    await expect(value).toHaveText(path)
    const copy = file.getByRole("button", { name: `Copiar ${path}`, exact: true })
    await copy.focus()
    await expect(copy).toBeFocused()
    await expect(value).toBeInViewport({ ratio: 1 })
    await copy.press("Enter")
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(path)
    await summary.focus()
    await summary.press("Enter")
    await expect(file).toHaveJSProperty("open", false)
  }
  const identity = receipt.locator(".ath-receipt-identities")
  const summary = identity.locator(":scope > summary")
  await expect(summary).toHaveText("Identidade completa da operação")
  await expect(identity).toHaveJSProperty("open", false)
  await summary.focus()
  await summary.press("Enter")
  await expect(summary).toBeFocused()
  await expect(identity.locator("code")).toHaveText(operationId)
  const copy = identity.getByRole("button", { name: "Copiar Operação", exact: true })
  await copy.focus()
  await expect(identity.locator("code")).toBeInViewport({ ratio: 1 })
  await copy.press("Enter")
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(operationId)
  await summary.focus()
  await summary.press("Enter")
  await expect(identity).toHaveJSProperty("open", false)
}

async function assertNoSession(preparation: Locator) {
  await expect(preparation.getByRole("combobox")).toHaveCount(0)
  await expect(preparation.getByRole("checkbox")).toHaveCount(0)
  await expect(preparation.getByLabel("Agente que receberá o contexto", { exact: true })).toHaveCount(0)
  await expect(preparation.getByRole("checkbox", { name: /^Iniciar o agente após a entrega/ })).toHaveCount(0)
  await expect(preparation.getByRole("button", { name: /^Criar sessão/ })).toHaveCount(0)
  await expect(preparation.getByRole("button", { name: "Abrir sessão", exact: true })).toHaveCount(0)
}

async function assertStages(preparation: Locator, complete: readonly boolean[], current?: string) {
  const stages = preparation.getByRole("list", { name: "Etapas da preparação", exact: true }).getByRole("listitem")
  await expect(stages).toHaveText([/^1\s*Preparar$/, /^2\s*Revisar$/, /^3\s*Gravar arquivos$/])
  for (const [index, value] of complete.entries()) await expect(stages.nth(index)).toHaveAttribute("data-complete", String(value))
  const active = preparation.locator('.ath-stages [aria-current="step"]')
  if (current) await expect(active).toHaveText(new RegExp(`^[123]\\s*${current}$`))
  if (!current) await expect(active).toHaveCount(0)
}

async function ownershipFixture(page: Page, outcome: "materialized" | "unknown" | "blocked", emptyFiles = false) {
  const fixture = await setupSyntheticAtlas(page, "light")
  const operationId = `synthetic-own-${outcome}`
  const preview = Schema.decodeUnknownSync(AtlasHostPreview)({
    ...syntheticPreparation({ kind: "ownership", scope: SYNTHETIC.anchor, expectedManifestId: SYNTHETIC.manifest }),
    preparedDigest: `synthetic-own-${outcome}-preview`,
    prompt: "Ownership sintético da navegação Atlas. Revise os arquivos locais e seus efeitos antes de gravar.",
    files: (emptyFiles ? [] : [
      { path: ".orchestra/skills/own/atlas-synthetic/SKILL.md", beforeDigest: null, content: "# Ownership sintético\n\nEscopo: navegação Atlas.\n" },
      { path: "OWN-SNAPSHOT.json", beforeDigest: createHash("sha256").update("synthetic previous snapshot").digest("hex"), content: '{"synthetic":true,"scope":"atlas-navigation","publication":"unknown"}\n' },
    ]).map((file) => ({ ...file, afterDigest: createHash("sha256").update(file.content).digest("hex") })),
    limitations: ["Fixture de interface: nenhum arquivo nativo foi gravado, nenhuma publicação ocorreu e nenhuma sessão foi criada."],
  })
  const originalIntent = Schema.decodeUnknownSync(AtlasHostExecuteInput)({
    operationId, preparedDigest: preview.preparedDigest, destination: "worktree", start: false,
  })
  const operations = new Map<string, Extract<AtlasHostOperationResult, { state: "ok" }>>()
  if (outcome !== "materialized") operations.set(operationId, {
    state: "ok", request: originalIntent, preview,
    receipt: { ...syntheticReceipt, operationId, preparedDigest: preview.preparedDigest, kind: "ownership", state: outcome, reason: null },
  })
  // Spec-local host responses keep the shared fixture unchanged. They do not write files or create sessions.
  await page.route((url) => url.pathname.startsWith("/api/atlas/workspace/"), async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const method = request.method()
    if (method === "OPTIONS") return route.fallback()
    const handled = (method === "POST" && ["/api/atlas/workspace/prepare", "/api/atlas/workspace/execute"].includes(path)) ||
      (method === "GET" && (path === "/api/atlas/workspace/activity" || path.startsWith("/api/atlas/workspace/operations/")))
    if (!handled) return route.fallback()
    const record: SyntheticRequest = { method, path, body: method === "GET" ? null : request.postDataJSON() }
    fixture.requests.push(record)
    const response = () => {
      if (path === "/api/atlas/workspace/prepare") return { state: "prepared", preview }
      if (path === "/api/atlas/workspace/activity") return { state: "ok", receipts: [...operations.values()].map((operation) => operation.receipt) }
      if (path.startsWith("/api/atlas/workspace/operations/")) {
        const id = decodeURIComponent(path.slice("/api/atlas/workspace/operations/".length))
        return operations.get(id) ?? { state: "missing", operationId: id }
      }
      const intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)(request.postDataJSON())
      const reconciled = operations.has(intent.operationId)
      const receipt = {
        ...syntheticReceipt, operationId: intent.operationId, preparedDigest: intent.preparedDigest,
        kind: "ownership" as const, state: "materialized" as const, reason: null,
        paths: preview.files.map((file) => file.path),
      }
      operations.set(intent.operationId, { state: "ok", request: intent, preview, receipt })
      return { state: "ok", receipt, reconciled }
    }
    const body = JSON.stringify({
      location: { directory: SYNTHETIC.directory, project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } },
      data: response(),
    })
    record.responseDigest = createHash("sha256").update(body).digest("hex")
    return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body })
  })
  return { fixture, preview, operationId, originalIntent }
}
