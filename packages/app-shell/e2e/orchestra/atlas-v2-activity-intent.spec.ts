import { createHash } from "node:crypto"
import { expect, test } from "@playwright/test"
import { Schema } from "effect"
import { AtlasHostExecuteInput, AtlasHostOperationResult, AtlasHostReceipt } from "@orchestra/schema/atlas-host"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { syntheticPreparation, syntheticReceipt } from "./atlas-v2-synthetic.workspace"
import { setupSyntheticAtlas, type SyntheticRequest } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

test("Atlas 2 preserves a requested start when Activity cannot confirm its outcome @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  const preview = {
    ...syntheticPreparation({ kind: "context", scope: SYNTHETIC.scope, member: "backend", expectedManifestId: SYNTHETIC.manifest }),
    preparedDigest: "synthetic-requested-start-preview",
  }
  const operations = new Map<string, Extract<AtlasHostOperationResult, { state: "ok" }>>()
  // A separate declared receipt provides a review frame for the known Ownership state/CTA spacing debt.
  // No native materialization created this receipt, and the journey never executes an Ownership action.
  const materialized = Schema.decodeUnknownSync(AtlasHostReceipt)({
    ...syntheticReceipt,
    operationId: "synthetic-existing-ownership-files",
    preparedDigest: "synthetic-existing-ownership-preview",
    kind: "ownership",
    state: "materialized",
    paths: [".orchestra/skills/own-synthetic/SKILL.md"],
    reason: null,
  })
  await page.route((url) => url.pathname.startsWith("/api/atlas/workspace/"), async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const method = request.method()
    if (!(
      (method === "POST" && ["/api/atlas/workspace/prepare", "/api/atlas/workspace/execute"].includes(path)) ||
      (method === "GET" && (path === "/api/atlas/workspace/activity" || path.startsWith("/api/atlas/workspace/operations/")))
    )) return route.fallback()
    const record: SyntheticRequest = { method, path, body: method === "GET" ? null : request.postDataJSON() }
    fixture.requests.push(record)
    const data = () => {
      if (path === "/api/atlas/workspace/prepare") return { state: "prepared", preview }
      if (path === "/api/atlas/workspace/activity")
        return { state: "ok", receipts: [...operations.values()].map((operation) => operation.receipt).concat(materialized) }
      if (path.startsWith("/api/atlas/workspace/operations/")) {
        const operationId = decodeURIComponent(path.slice("/api/atlas/workspace/operations/".length))
        return operations.get(operationId) ?? { state: "missing", operationId }
      }
      const intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)(record.body)
      const previous = operations.get(intent.operationId)
      // The native host records started:false while an effect is unknown, even if start:true was requested.
      // A second explicit execution reconciles this fixture only; it does not create a session or run a model.
      const operation = Schema.decodeUnknownSync(AtlasHostOperationResult)({
        state: "ok", request: intent, preview,
        receipt: {
          ...syntheticReceipt,
          operationId: intent.operationId,
          preparedDigest: intent.preparedDigest,
          state: previous ? "delivered" : "unknown",
          sessionId: "synthetic-requested-start-session",
          messageId: "synthetic-requested-start-message",
          started: previous ? intent.start : false,
          reason: previous ? null : "Synthetic start requested; delivery outcome not confirmed.",
        },
      })
      if (operation.state !== "ok") throw new Error("Expected a recorded synthetic operation")
      operations.set(intent.operationId, operation)
      return { state: "ok", receipt: operation.receipt, reconciled: !!previous }
    }
    const body = JSON.stringify({
      location: { directory: SYNTHETIC.directory, project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } },
      data: data(),
    })
    record.responseDigest = createHash("sha256").update(body).digest("hex")
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body })
  })
  let completed = false
  try {
    await h.go("explore", { surface: "map", object: SYNTHETIC.anchor })
    await h.workspace.locator(".atw-investigation-bar")
      .getByRole("button", { name: "Preparar contexto", exact: true }).click()
    const preparation = h.surface("host-preparation")
    await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(preview.prompt)
    const start = preparation.getByRole("checkbox", { name: /^Iniciar o agente após a entrega/ })
    await start.check()
    await expect(start).toBeChecked()
    const model = preparation.getByRole("combobox", { name: "Modelo", exact: true })
    await expect(model).toHaveValue("synthetic/fixture-model")
    const requested = page.waitForRequest(
      (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/atlas/workspace/execute",
    )
    await preparation.getByRole("button", { name: "Criar sessão e iniciar", exact: true }).click()
    const intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)((await requested).postDataJSON())
    expect(intent).toEqual({
      operationId: expect.any(String), preparedDigest: preview.preparedDigest,
      destination: "session", start: true, model: { providerID: "synthetic", id: "fixture-model" },
    })
    await expect(preparation.locator('.ath-receipt[data-state="unknown"]')).toContainText(intent.operationId)
    await expect(start).toBeChecked()
    await expect(start).toBeDisabled()
    await expect(model).toBeDisabled()
    await expect(preparation.getByRole("button", { name: "Abrir sessão", exact: true })).toHaveCount(0)
    await h.closePanel()

    const navigation = page.getByRole("navigation", { name: "Navegação do Atlas", exact: true })
    await navigation.locator("summary", { hasText: "Ferramentas" }).click()
    await navigation.getByRole("link", { name: "Atividade", exact: true }).click()
    const activity = h.surface("activity-workspace")
    await expect(activity.getByRole("heading", { name: "Atividade", exact: true })).toBeVisible()
    const recorded = activity.locator(`article[data-operation-id="${intent.operationId}"]`)
    await expect(recorded).toHaveAttribute("data-outcome", "unknown")
    await expect(recorded.getByText("Resultado não confirmado", { exact: true })).toBeVisible()
    await expect(recorded.getByText(
      "Abre a solicitação original e o resultado registrado. A execução exige outra ação no painel.",
      { exact: true },
    )).toBeVisible()
    await expect(recorded.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toHaveCount(0)
    await expect(recorded.getByRole("button", { name: "Abrir sessão", exact: true })).toHaveCount(0)

    // A document reload removes the SPA's retained draft. Recovery must read the original host-recorded intent.
    await page.reload()
    await h.ready()
    await expect(recorded).toHaveAttribute("data-outcome", "unknown")
    const readsBeforeRecovery = fixture.requests.filter(
      (request) => request.path === `/api/atlas/workspace/operations/${intent.operationId}`,
    ).length
    const restored = page.waitForResponse(
      (response) => response.request().method() === "GET" &&
        new URL(response.url()).pathname === `/api/atlas/workspace/operations/${intent.operationId}`,
    )
    await recorded.getByRole("button", { name: "Abrir operação registrada", exact: true }).click()
    await (await restored).finished()
    await expect(preparation.locator('.ath-receipt[data-state="unknown"]')).toContainText(intent.operationId)
    await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(preview.prompt)
    await expect(start).toBeChecked()
    await expect(start).toBeDisabled()
    await expect(model).toHaveValue("synthetic/fixture-model")
    await expect(model).toBeDisabled()
    await expect(preparation.getByRole("button", { name: "Descartar prévia", exact: true })).toBeDisabled()
    await preparation.locator(".ath-identities summary").click()
    await expect(preparation.locator(".ath-identities")).toContainText(preview.manifestId)
    await expect(preparation.locator(".ath-identities")).toContainText(preview.governanceManifestId)
    await expect(preparation.locator(".ath-identities")).toContainText(intent.operationId)
    await preparation.locator(".ath-identities summary").click()
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute").map((request) => request.body)).toEqual([intent])
    expect(fixture.requests.filter((request) => request.path === `/api/atlas/workspace/operations/${intent.operationId}`)).toHaveLength(readsBeforeRecovery + 1)
    h.identities({ hostOperation: intent.operationId, prepare: `operation:${intent.operationId}`, preparationOpen: "1" })
    await h.capture("activity-recovered-requested-start", preparation)
    await h.closePanel()

    const receiptDetails = recorded.locator("details.atk-event-evidence")
    await receiptDetails.locator(":scope > summary").click()
    await expect(receiptDetails).toHaveJSProperty("open", true)
    await expect(receiptDetails).toContainText(intent.operationId)
    await expect(receiptDetails).toContainText(preview.preparedDigest)
    await expect(recorded.getByRole("button", { name: "Abrir operação registrada", exact: true })).toBeEnabled()
    // Retain both states and their CTAs for direct visual review; no assertion prescribes CSS or a gap size.
    await recorded.scrollIntoViewIfNeeded()
    await expect(recorded.getByRole("button", { name: "Abrir operação registrada", exact: true })).toBeInViewport({ ratio: 1 })
    await h.capture("activity-unknown-requested-start", recorded)
    const ownership = activity.locator(`article[data-operation-id="${materialized.operationId}"]`)
    await expect(ownership).toHaveAttribute("data-outcome", "materialized")
    await expect(ownership.getByText("Arquivos gravados neste projeto", { exact: true })).toBeVisible()
    await expect(ownership.getByRole("button", { name: "Abrir operação registrada", exact: true })).toBeEnabled()
    await expect(ownership.getByRole("button", { name: "Abrir sessão", exact: true })).toHaveCount(0)
    await ownership.scrollIntoViewIfNeeded()
    await expect(ownership.getByRole("button", { name: "Abrir operação registrada", exact: true })).toBeInViewport({ ratio: 1 })
    await h.capture("activity-materialized-state-action", ownership)
    await recorded.scrollIntoViewIfNeeded()
    await expect(recorded.getByText("Esta operação não solicitou execução.", { exact: true }),
      "An unknown effect must not negate the user's original start request").toHaveCount(0)

    await recorded.getByRole("button", { name: "Abrir operação registrada", exact: true }).click()
    await expect(start).toBeChecked()
    await expect(start).toBeDisabled()
    const reconciled = page.waitForRequest(
      (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/atlas/workspace/execute",
    )
    await preparation.getByRole("button", { name: "Verificar e continuar operação", exact: true }).click()
    expect(Schema.decodeUnknownSync(AtlasHostExecuteInput)((await reconciled).postDataJSON())).toEqual(intent)
    await expect(preparation.locator('.ath-receipt[data-state="delivered"]')).toContainText(intent.operationId)
    await expect(preparation.getByRole("button", { name: "Abrir sessão", exact: true })).toBeEnabled()
    const discard = preparation.getByRole("group", { name: "Descartar prévia", exact: true })
    await expect(discard.locator(".ath-action-note")).toHaveText(
      "Descartar remove apenas esta prévia. Isso não exclui nem interrompe a sessão criada.",
    )
    await expect(discard).toHaveAccessibleDescription(
      "Descartar remove apenas esta prévia. Isso não exclui nem interrompe a sessão criada.",
    )
    await h.closePanel()
    await expect(recorded).toHaveAttribute("data-outcome", "delivered")
    await recorded.locator("details > summary").click()
    await expect(recorded.getByText("A execução foi solicitada. Este comprovante não confirma a conclusão do trabalho.", { exact: true })).toBeVisible()
    await expect(recorded.getByText("Esta operação não solicitou execução.", { exact: true })).toHaveCount(0)
    await h.capture("activity-delivered-requested-start", recorded)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute").map((request) => request.body)).toEqual([intent, intent])
    h.journeys.push("request-start-unknown-activity-reload-recover-original-intent-explicit-reconcile-delivered")
    h.healthy([
      "activity-recovered-requested-start", "activity-unknown-requested-start",
      "activity-materialized-state-action", "activity-delivered-requested-start",
    ])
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

test("Atlas 2 compact Activity exposes its first action and preserves collapsed filters @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  await page.setViewportSize({ width: 390, height: 900 })
  const fixture = await setupSyntheticAtlas(page, "dark")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 390, height: 900, theme: "dark" })
  let completed = false
  try {
    await h.go("activity")
    const activity = h.surface("activity-workspace")
    const navigation = page.locator('[data-atlas-v2="navigation"]')
    const filters = activity.locator("[data-atlas-activity-filters-toggle]")
    const first = activity.locator('article[data-operation-id="synthetic-recorded-operation"]')
    const open = first.getByRole("button", { name: "Abrir operação registrada", exact: true })
    await expect(navigation.locator("[data-atlas-nav-toggle]")).toContainText("Atividade")
    await expect(filters).toHaveAttribute("aria-expanded", "false")
    await expect(filters).toContainText("Nenhum filtro ativo")
    await expect(activity.locator(".atk-history-filters")).toBeHidden()
    await expect(first).toBeVisible()
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await expect(page.locator(".atlas-main.atw-main")).toHaveJSProperty("scrollTop", 0)
    await expect(open).toBeInViewport({ ratio: 1 })
    await testInfo.attach("Atlas compact Activity first viewport", {
      body: JSON.stringify({
        receipt: await first.boundingBox(),
        action: await open.boundingBox(),
        navigationHeight: await navigation.evaluate((element) => element.getBoundingClientRect().height),
        mainScrollTop: await page.locator(".atlas-main.atw-main").evaluate((element) => element.scrollTop),
      }, null, 2),
      contentType: "application/json",
    })
    await h.capture("activity-compact-first-action", activity)

    await filters.focus()
    await page.keyboard.press("Enter")
    await expect(filters).toHaveAttribute("aria-expanded", "true")
    const session = activity.getByRole("searchbox", { name: "Filtrar por ID de sessão", exact: true })
    await expect(session).toBeVisible()
    await session.fill("synthetic-no-receipt")
    await expect(filters).toContainText("1 filtro ativo")
    await activity.getByRole("group", { name: "Filtrar atividade", exact: true })
      .getByRole("button", { name: "Leituras de contexto", exact: true }).click()
    await expect(filters).toContainText("2 filtros ativos")
    h.identities({ activitySession: "synthetic-no-receipt", show: "reads", scope: SYNTHETIC.scope, target: SYNTHETIC.scope })
    const filteredUrl = page.url()
    await filters.click()
    await expect(filters).toHaveAttribute("aria-expanded", "false")
    await expect(session).toBeHidden()
    await expect(page).toHaveURL(filteredUrl)
    await expect(first).toHaveCount(0)
    await expect(activity.getByRole("heading", { name: "Nenhuma operação corresponde aos filtros", exact: true })).toBeVisible()
    await expect(activity.getByRole("heading", { name: "Nada registrado ainda.", exact: true })).toHaveCount(0)
    const values = activity.getByRole("list", { name: "Filtros ativos", exact: true })
    await expect(values).toContainText("Categoria: Leituras de contexto")
    await expect(values).toContainText("Sessão: synthetic-no-receipt")
    const clear = activity.getByRole("button", { name: "Limpar filtros", exact: true })
    await expect(clear).toBeVisible()
    await h.capture("activity-compact-filtered", activity)

    await filters.focus()
    await page.keyboard.press("Enter")
    await expect(session).toHaveValue("synthetic-no-receipt")
    await filters.click()
    await expect(session).toBeHidden()
    await clear.press("Enter")
    await expect(filters).toBeFocused()
    await expect(filters).toContainText("Nenhum filtro ativo")
    await expect(values).toHaveCount(0)
    await expect(first).toBeVisible()
    h.identities({ activitySession: null, show: "all", scope: SYNTHETIC.scope, target: SYNTHETIC.scope })
    expect(fixture.requests.filter((request) => request.method === "POST")).toEqual([])
    h.journeys.push("compact-activity-first-action-filter-values-empty-state-clear-and-focus-return")
    h.healthy(["activity-compact-first-action", "activity-compact-filtered"])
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
