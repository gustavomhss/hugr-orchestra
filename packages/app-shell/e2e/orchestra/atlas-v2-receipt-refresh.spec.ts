import { createHash } from "node:crypto"
import { expect, test } from "@playwright/test"
import { Schema } from "effect"
import { AtlasHostExecuteInput, AtlasHostOperationResult } from "@orchestra/schema/atlas-host"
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

test("Atlas 2 reports a failed operation lookup without losing its uncertain local intent @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  const preview = {
    ...syntheticPreparation({ kind: "context", scope: SYNTHETIC.scope, member: "backend", expectedManifestId: SYNTHETIC.manifest }),
    preparedDigest: "synthetic-lookup-failure-preview",
    prompt: "SYNTHETIC RETAINED INTENT: keep this original context when its receipt cannot be read.",
  }
  const host: { intent?: AtlasHostExecuteInput; lookup: "missing" | "unavailable" | "confirmed" } = { lookup: "missing" }
  const failures = { execution: 0, lookup: 0, http: 0 }
  page.on("console", (message) => {
    if (message.type() !== "error") return
    const text = message.text()
    const expected = text.startsWith("Atlas host result could not be confirmed ")
      ? "execution"
      : text.startsWith("Atlas operation could not be restored ")
        ? "lookup"
        : /^Failed to load resource: the server responded with a status of 503(?: \([^)]*\))?$/.test(text) &&
            /^https?:\/\/[^/]+\/api\/atlas\/workspace\/(execute|operations\/[^/?]+)(?:\?|$)/.test(message.location().url)
          ? "http"
          : undefined
    if (!expected) return
    failures[expected]++
    h.expectConsoleError(text)
  })
  await page.route((url) => ["/api/atlas/workspace/prepare", "/api/atlas/workspace/execute"].includes(url.pathname) ||
    url.pathname.startsWith("/api/atlas/workspace/operations/"), async (route) => {
    const method = route.request().method()
    if (method === "OPTIONS") return route.fallback()
    const path = new URL(route.request().url()).pathname
    const body: unknown = method === "GET" ? null : route.request().postDataJSON()
    const record: SyntheticRequest = { method, path, body }
    fixture.requests.push(record)
    let status = 200
    let data: unknown
    if (path === "/api/atlas/workspace/prepare" && method === "POST") data = { state: "prepared", preview }
    else if (path === "/api/atlas/workspace/execute" && method === "POST") {
      host.intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)(body)
      status = 503
      data = { error: "Synthetic execution response unavailable; no receipt was observed by the client." }
    } else if (method === "GET" && path.startsWith("/api/atlas/workspace/operations/")) {
      const operationId = decodeURIComponent(path.slice("/api/atlas/workspace/operations/".length))
      if (host.lookup === "unavailable") {
        status = 503
        data = { error: "Synthetic operation lookup unavailable." }
      } else if (host.lookup === "confirmed" && host.intent?.operationId === operationId)
        data = Schema.decodeUnknownSync(AtlasHostOperationResult)({
          state: "ok", request: host.intent, preview,
          receipt: {
            ...syntheticReceipt, operationId, preparedDigest: preview.preparedDigest, state: "delivered",
            sessionId: "synthetic-lookup-recovered-session", messageId: "synthetic-lookup-recovered-message", reason: null,
          },
        })
      else data = { state: "missing", operationId }
    } else return route.fallback()
    const response = JSON.stringify(status === 200 ? {
      location: { directory: SYNTHETIC.directory, project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } }, data,
    } : data)
    record.responseDigest = createHash("sha256").update(response).digest("hex")
    await route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: response })
  })
  let completed = false
  try {
    await h.go("explore", { surface: "map", object: SYNTHETIC.anchor })
    await h.workspace.locator(".atw-investigation-bar").getByRole("button", { name: "Preparar contexto", exact: true }).click()
    const preparation = h.surface("host-preparation")
    await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(preview.prompt)
    const failedExecution = page.waitForResponse(
      (value) => value.request().method() === "POST" && new URL(value.url()).pathname === "/api/atlas/workspace/execute",
    )
    const initialLookup = page.waitForResponse(
      (value) => value.request().method() === "GET" && new URL(value.url()).pathname.startsWith("/api/atlas/workspace/operations/"),
    )
    await preparation.getByRole("button", { name: "Criar sessão com contexto", exact: true }).click()
    expect((await failedExecution).status()).toBe(503)
    const initial = await initialLookup
    expect(initial.status()).toBe(200)
    await initial.finished()
    await expect(preparation).toHaveAttribute("aria-busy", "false")
    await expect(preparation.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toBeEnabled()
    await expect(preparation.locator(".ath-receipt")).toHaveCount(0)
    if (!host.intent) throw new Error("The explicit execution must retain its original intent")
    const intent = host.intent
    const operationPath = `/api/atlas/workspace/operations/${intent.operationId}`
    expect(intent).toEqual({ operationId: intent.operationId, preparedDigest: preview.preparedDigest, destination: "session", start: false })
    await h.closePanel()

    host.lookup = "unavailable"
    const failedLookup = page.waitForResponse(
      (value) => value.request().method() === "GET" && new URL(value.url()).pathname === operationPath,
    )
    await h.workspace.getByRole("button", { name: "Continuar prévia de atlas", exact: true }).click()
    const failed = await failedLookup
    expect(failed.status()).toBe(503)
    await failed.finished()
    // This failure is separate from a cached unknown receipt: the initial execution left an intent but no receipt.
    const panel = h.workspace.locator(".atw-inspector")
    const feedback = panel.getByRole("alert").filter({ hasText: "Não foi possível restaurar esta operação." })
    await expect(feedback).toBeVisible()
    await expect(feedback).toBeInViewport({ ratio: 1 })
    const retry = feedback.getByRole("button", { name: "Tentar novamente", exact: true })
    await expect(retry).toBeEnabled()
    await expect(retry).toBeInViewport({ ratio: 1 })
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(preview.prompt)
    await expect(preparation.locator(".ath-target-path")).toHaveText(preview.target)
    await expect(preparation.locator(".ath-receipt")).toHaveCount(0)
    await expect(preparation.getByRole("checkbox")).not.toBeChecked()
    await expect(preparation.getByRole("checkbox")).toBeDisabled()
    await expect(preparation.getByRole("button", { name: "Descartar prévia", exact: true })).toBeDisabled()
    await h.capture("operation-lookup-failure-retains-original-preview", panel)

    host.lookup = "confirmed"
    const recoveredLookup = page.waitForResponse(
      (value) => value.request().method() === "GET" && new URL(value.url()).pathname === operationPath,
    )
    await retry.click()
    const restored = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasHostOperationResult }))(await (await recoveredLookup).json()).data
    if (restored.state !== "ok") throw new Error("Expected the original operation on explicit lookup retry")
    expect(restored.request).toEqual(intent)
    expect(restored.preview).toEqual(preview)
    await expect(feedback).toHaveCount(0)
    await expect(preparation.locator('.ath-receipt[data-state="delivered"]')).toContainText(intent.operationId)
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(preview.prompt)
    await expect(preparation.getByRole("button", { name: "Abrir sessão", exact: true })).toBeEnabled()
    await expect(preparation.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toHaveCount(0)
    h.identities({ hostOperation: intent.operationId, prepare: SYNTHETIC.scope, preparationOpen: "1" })
    expect(fixture.requests.filter((request) => request.method === "POST" && request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(fixture.requests.filter((request) => request.method === "POST" && request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
    expect(host.intent).toEqual(intent)
    await expect.poll(() => failures).toEqual({ execution: 1, lookup: 1, http: 2 })
    const receipt = preparation.locator('.ath-receipt[data-state="delivered"]')
    await receipt.locator(".ath-receipt-identities > summary").click()
    await receipt.scrollIntoViewIfNeeded()
    // The outer border can meet the scrollport on a fractional pixel. Require all meaningful
    // receipt content and its action to be fully in view, without lowering the viewport ratio.
    await expect(receipt.getByRole("heading", { name: "Contexto entregue", exact: true })).toBeInViewport({ ratio: 1 })
    await expect(receipt.locator("p")).toHaveText("A sessão está pronta com o contexto revisado.")
    await expect(receipt.locator("p")).toBeInViewport({ ratio: 1 })
    await expect(receipt.getByText(intent.operationId, { exact: true })).toBeInViewport({ ratio: 1 })
    await expect(receipt.getByRole("button", { name: "Abrir sessão", exact: true })).toBeInViewport({ ratio: 1 })
    await h.capture("operation-lookup-retry-restores-confirmed-receipt", preparation)
    h.journeys.push("operation-lookup-error-visible-original-intent-retained-explicit-read-retry-without-another-effect")
    h.healthy(["operation-lookup-failure-retains-original-preview", "operation-lookup-retry-restores-confirmed-receipt"])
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

test("Atlas 2 refreshes an uncertain operation from its host record after Activity reports delivery @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  const operationId = "synthetic-receipt-refresh-operation"
  const operationPath = `/api/atlas/workspace/operations/${operationId}`
  const preview = {
    ...syntheticPreparation({ kind: "context", scope: SYNTHETIC.scope, member: "backend", expectedManifestId: SYNTHETIC.manifest }),
    preparedDigest: "synthetic-receipt-refresh-preview",
    prompt: "SYNTHETIC ORIGINAL CONTEXT: preserve this recorded preview while checking the receipt again.",
  }
  const intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)({
    operationId, preparedDigest: preview.preparedDigest, destination: "session", start: false,
  })
  const original = Schema.decodeUnknownSync(AtlasHostOperationResult)({
    state: "ok", request: intent, preview,
    receipt: { ...syntheticReceipt, operationId, preparedDigest: preview.preparedDigest },
  })
  if (original.state !== "ok") throw new Error("Expected a recorded synthetic operation")
  const confirmed = Schema.decodeUnknownSync(AtlasHostOperationResult)({
    ...original,
    receipt: {
      ...original.receipt, state: "delivered", sessionId: "synthetic-confirmed-session",
      messageId: "synthetic-confirmed-message", reason: null,
    },
  })
  if (confirmed.state !== "ok") throw new Error("Expected a confirmed synthetic operation")
  const host = { confirmed: false, release: () => {} }
  const secondRead = new Promise<void>((resolve) => { host.release = () => resolve() })
  await page.route((url) => ["/api/atlas/workspace/activity", operationPath].includes(url.pathname), async (route) => {
    if (route.request().method() !== "GET") return route.fallback()
    const path = new URL(route.request().url()).pathname
    const record: SyntheticRequest = { method: "GET", path, body: null }
    fixture.requests.push(record)
    const operation = host.confirmed ? confirmed : original
    // The list is available before the complete operation. Its receipt alone must not replace a pinned intent.
    if (path === operationPath && host.confirmed) await secondRead
    const body = JSON.stringify({
      location: { directory: SYNTHETIC.directory, project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } },
      data: path === operationPath ? operation : { state: "ok", receipts: [operation.receipt] },
    })
    record.responseDigest = createHash("sha256").update(body).digest("hex")
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body })
  })
  let completed = false
  try {
    await h.go("activity")
    const activity = h.surface("activity-workspace")
    const row = activity.locator(`[data-operation-id="${operationId}"]`)
    const preparation = h.surface("host-preparation")
    await expect(row).toHaveAttribute("data-outcome", "unknown")
    await row.getByRole("button", { name: "Abrir operação registrada", exact: true }).click()
    await expect(preparation.locator('.ath-receipt[data-state="unknown"]')).toContainText(operationId)
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(preview.prompt)
    await expect(preparation.getByRole("checkbox")).not.toBeChecked()
    await expect(preparation.getByRole("checkbox")).toBeDisabled()
    expect(fixture.requests.filter((request) => request.path === operationPath)).toHaveLength(1)
    await h.closePanel()

    host.confirmed = true
    const refresh = activity.getByRole("button", { name: "Atualizar leitura", exact: true })
    await refresh.click()
    await expect(row).toHaveAttribute("data-outcome", "delivered")
    await expect(row.getByRole("button", { name: "Abrir sessão", exact: true })).toBeEnabled()
    await expect(row.getByText(confirmed.receipt.sessionId!, { exact: true })).toBeVisible()
    await expect(refresh).toBeEnabled()
    await expect(activity).toHaveAttribute("aria-busy", "false")
    await row.getByText("Recibo da operação", { exact: true }).click()
    await expect(row.locator(".atw-source-data code").filter({ hasText: preview.preparedDigest })).toHaveText(preview.preparedDigest)
    await row.getByText("Recibo da operação", { exact: true }).click()
    await h.capture("activity-confirmed-receipt-before-reopen", row)
    await row.getByRole("button", { name: "Abrir operação registrada", exact: true }).click()

    // Reopening an uncertain cached operation requires its complete host record, not another execution.
    await expect.poll(() => fixture.requests.filter((request) => request.path === operationPath).length).toBe(2)
    await expect(preparation.locator('.ath-receipt[data-state="delivered"]')).toHaveCount(0)
    const response = page.waitForResponse(
      (value) => value.request().method() === "GET" && new URL(value.url()).pathname === operationPath,
    )
    host.release()
    const received = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasHostOperationResult }))(await (await response).json()).data
    expect(received).toEqual(confirmed)
    if (received.state !== "ok") throw new Error("Expected the complete refreshed operation")
    expect(received.request).toEqual(intent)
    expect(received.preview).toEqual(preview)
    await expect(preparation.locator('.ath-receipt[data-state="delivered"]')).toContainText(operationId)
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(preview.prompt)
    await expect(preparation.locator(".ath-target-path")).toHaveText(preview.target)
    await expect(preparation.getByRole("button", { name: "Abrir sessão", exact: true })).toBeEnabled()
    await expect(preparation.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toHaveCount(0)
    await expect(preparation.getByRole("button", { name: "Criar sessão com contexto", exact: true })).toHaveCount(0)
    await expect(preparation.getByRole("button", { name: "Preparar prévia", exact: true })).toHaveCount(0)
    await preparation.locator(".ath-identities summary").click()
    for (const identity of [operationId, preview.manifestId, preview.governanceManifestId])
      await expect(preparation.locator(".ath-identities code").filter({ hasText: identity })).toHaveText(identity)
    await preparation.locator(".ath-identities summary").click()
    h.identities({ hostOperation: operationId, prepare: `operation:${operationId}`, preparationOpen: "1" })
    expect(fixture.requests.filter((request) => request.path === operationPath)).toHaveLength(2)
    expect(fixture.requests.filter((request) => request.method === "POST" &&
      ["/api/atlas/workspace/prepare", "/api/atlas/workspace/execute"].includes(request.path))).toEqual([])
    await preparation.locator(".ath-receipt").scrollIntoViewIfNeeded()
    await expect(preparation.locator(".ath-receipt")).toBeInViewport({ ratio: 1 })
    await h.capture("activity-reopened-confirmed-operation", preparation)
    h.journeys.push("activity-updated-delivery-reopens-uncertain-operation-through-host-read-without-new-effect")
    h.healthy(["activity-confirmed-receipt-before-reopen", "activity-reopened-confirmed-operation"])
    completed = true
  } finally {
    host.release()
    try {
      await h.finish(completed)
    } finally {
      await page.close()
      await fixture.dispose()
    }
  }
})
