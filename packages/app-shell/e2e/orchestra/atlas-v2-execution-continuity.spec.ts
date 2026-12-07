import { createHash } from "node:crypto"
import { expect, test, type Page, type Route } from "@playwright/test"
import { Schema } from "effect"
import { AtlasHostExecuteInput, AtlasHostOperationResult } from "@orchestra/schema/atlas-host"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { syntheticPreparation, syntheticReceipt } from "./atlas-v2-synthetic.workspace"
import { setupSyntheticAtlas, type SyntheticAtlas, type SyntheticRequest } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness, type CaptureHarness } from "./atlas-v2-capture.helpers"

test.use({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

test("Atlas 2 keeps the same preparation in place while recording and rejecting a first execution @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const scenario = await rejectedAdmission(page)
  const h = createCaptureHarness(page, testInfo, scenario.fixture, { width: 1440, height: 900, theme: "light" })
  let completed = false
  try {
    const preparation = await openContext(h)
    const body = h.workspace.locator(".atw-panel-body")
    const heading = h.workspace.locator(".atw-panel-head strong")
    const execute = preparation.getByRole("button", { name: "Criar sessão com contexto", exact: true })
    await execute.scrollIntoViewIfNeeded()
    await execute.focus()
    await expect(execute).toBeFocused()
    await expect(execute).toBeInViewport({ ratio: 1 })
    const before = await body.evaluate((element) => element.scrollTop)
    expect(before, "The action must start below the top of a genuinely scrollable preparation").toBeGreaterThan(100)
    await execute.press("Enter")
    const intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)((await scenario.requested).body)
    await expect(page).toHaveURL(new RegExp(`hostOperation=${intent.operationId}`))
    await expect(preparation).toHaveAttribute("aria-busy", "true")
    await expect(preparation.getByRole("button", { name: "Confirmando operação…", exact: true })).toBeDisabled()
    // Publishing an operation ID is not a new document. Do not prescribe focus on a disabled control.
    await expect(heading).not.toBeFocused()
    await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(before / 2)
    expect(scenario.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
    await h.capture("execution-keeps-reading-position", preparation)

    const response = page.waitForResponse(
      (value) => value.request().method() === "POST" && new URL(value.url()).pathname === "/api/atlas/workspace/execute",
    )
    scenario.release()
    await (await response).finished()
    await expect(preparation.locator(".ath-error")).toContainText("Solicitação recusada")
    await expect(preparation.getByRole("button", { name: "Tentar novamente após a revisão", exact: true })).toBeEnabled()
    await expect(page).not.toHaveURL(/hostOperation=/)
    await expect(heading).not.toBeFocused()
    await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(before / 2)
    await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
    await expect(preparation.locator(".ath-receipt")).toHaveCount(0)
    h.identities({ prepare: SYNTHETIC.scope, preparedRead: SYNTHETIC.manifest, hostOperation: null, preparationOpen: "1" })
    expect(scenario.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(scenario.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
    await h.capture("rejected-admission-keeps-reading-position", preparation)
    h.journeys.push("first-execution-keeps-panel-position-on-operation-identity-add-and-removal")
    h.healthy(["execution-keeps-reading-position", "rejected-admission-keeps-reading-position"])
    completed = true
  } finally {
    try {
      await h.finish(completed)
    } finally {
      scenario.release()
      await page.close()
      await scenario.fixture.dispose()
    }
  }
})

test("Atlas 2 reopens a locally retained preview after its first admission was rejected while closed @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const scenario = await rejectedAdmission(page)
  const h = createCaptureHarness(page, testInfo, scenario.fixture, { width: 1440, height: 900, theme: "light" })
  let completed = false
  try {
    const preparation = await openContext(h)
    await preparation.getByRole("button", { name: "Criar sessão com contexto", exact: true }).click()
    const intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)((await scenario.requested).body)
    expect(intent.destination).toBe("session")
    expect(intent.start).toBe(false)
    await expect(preparation).toHaveAttribute("aria-busy", "true")
    await h.closePanel()
    h.identities({ hostOperation: intent.operationId, preparationOpen: null, prepare: SYNTHETIC.scope })

    const response = page.waitForResponse(
      (value) => value.request().method() === "POST" && new URL(value.url()).pathname === "/api/atlas/workspace/execute",
    )
    scenario.release()
    await (await response).finished()
    await h.workspace.getByRole("button", { name: "Continuar prévia de atlas", exact: true }).click()
    await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(scenario.preview.prompt)
    await expect(preparation.locator(".ath-error")).toContainText("Solicitação recusada")
    await expect(preparation.locator(".ath-error code")).toHaveText("synthetic-admission-blocked-before-effect")
    await expect(preparation.getByRole("button", { name: "Tentar novamente após a revisão", exact: true })).toBeEnabled()
    await expect(preparation.getByRole("button", { name: "Descartar prévia", exact: true })).toBeEnabled()
    await expect(preparation.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toHaveCount(0)
    await expect(h.workspace.locator(".atw-inspector")).not.toContainText("Não foi possível restaurar esta operação.")
    await expect(preparation.locator(".ath-receipt")).toHaveCount(0)
    await preparation.locator(".ath-identities summary").click()
    await expect(preparation.locator(".ath-identities")).toContainText(intent.operationId)
    await preparation.locator(".ath-identities summary").click()
    h.identities({ hostOperation: null, prepare: SYNTHETIC.scope, preparedRead: SYNTHETIC.manifest, preparationOpen: "1" })
    expect(scenario.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(scenario.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
    await h.capture("rejected-admission-reopened-preview", preparation)
    h.journeys.push("close-pending-first-admission-blocked-without-receipt-reopen-original-preview")
    h.healthy(["rejected-admission-reopened-preview"])
    completed = true
  } finally {
    try {
      await h.finish(completed)
    } finally {
      scenario.release()
      await page.close()
      await scenario.fixture.dispose()
    }
  }
})

for (const kind of ["context", "resume"] as const) {
  test(`Atlas 2 reconciles uncertain ${kind} against its original intent after the reading changed @production-channel`, async ({ page }, testInfo) => {
    if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
    expect(testInfo.config.metadata.bundle).toBe("production")
    const scenario = await staleOperation(page, kind)
    const h = createCaptureHarness(page, testInfo, scenario.fixture, { width: 1440, height: 900, theme: "light" })
    let completed = false
    try {
      await h.go("activity")
      await h.workspace.locator(`.atk-event[data-operation-id="${scenario.operationId}"]`)
        .getByRole("button", { name: "Abrir operação registrada", exact: true }).click()
      const preparation = h.surface("host-preparation")
      await expect(preparation.locator('.ath-receipt[data-state="unknown"]')).toContainText(scenario.operationId)
      const changed = preparation.locator(".ath-notice").filter({ hasText: "A leitura atual mudou." })
      await expect(changed).toHaveCount(1)
      await expect(changed).toContainText(/Verifique e continue (?:a |esta )?mesma operação/)
      await expect(changed).not.toContainText(/Prepare.*prévia/)
      await expect(preparation.getByRole("button", { name: "Preparar a partir da leitura atual", exact: true })).toHaveCount(0)
      await expect(preparation.getByRole("button", { name: "Preparar prévia", exact: true })).toHaveCount(0)
      await expect(preparation.getByRole("button", { name: "Descartar prévia", exact: true })).toBeDisabled()
      await expect(preparation.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toBeEnabled()
      await preparation.locator(".ath-identities summary").click()
      await expect(preparation.locator(".ath-identities")).toContainText(SYNTHETIC.baseManifest)
      await expect(preparation.locator(".ath-identities")).toContainText(scenario.operationId)
      if (kind === "resume") {
        await expect(preparation.locator(".ath-identities")).toContainText("synthetic-checkpoint-1")
        await expect(preparation.locator(".ath-identities")).toContainText("synthetic-session-1")
      }
      await preparation.locator(".ath-identities summary").click()
      await h.capture(`uncertain-${kind}-changed-reading`, preparation)
      await h.closePanel()
      await h.workspace.getByRole("button", { name: `Continuar prévia de ${kind === "resume" ? SYNTHETIC.task : "atlas"}`, exact: true }).click()
      await expect(preparation.locator(".ath-target-path")).toHaveText(scenario.preview.target)
      await expect(changed).toContainText(/Verifique e continue (?:a |esta )?mesma operação/)
      expect(scenario.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])
      expect(scenario.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
      const executed = page.waitForRequest(
        (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/atlas/workspace/execute",
      )
      await preparation.getByRole("button", { name: "Verificar e continuar operação", exact: true }).click()
      expect((await executed).postDataJSON()).toEqual(scenario.intent)
      await expect(preparation).toHaveAttribute("aria-busy", "false")
      await expect(preparation.locator('.ath-receipt[data-state="unknown"]')).toContainText(scenario.operationId)
      await expect(preparation.getByRole("button", { name: "Descartar prévia", exact: true })).toBeDisabled()
      await expect(preparation.getByRole("button", { name: "Abrir sessão", exact: true })).toHaveCount(0)
      h.identities({ hostOperation: scenario.operationId, prepare: `operation:${scenario.operationId}`, preparationOpen: "1" })
      expect(scenario.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])
      expect(scenario.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
      h.journeys.push(`uncertain-${kind}-changed-reading-reconcile-original-intent-without-new-preparation`)
      h.healthy([`uncertain-${kind}-changed-reading`])
      completed = true
    } finally {
      try {
        await h.finish(completed)
      } finally {
        await page.close()
        await scenario.fixture.dispose()
      }
    }
  })
}

async function openContext(h: CaptureHarness) {
  await h.go("explore", { surface: "map", object: SYNTHETIC.anchor })
  await h.workspace.locator(".atw-investigation-bar").getByRole("button", { name: "Preparar contexto", exact: true }).click()
  const preparation = h.surface("host-preparation")
  await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
  await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
  return preparation
}

async function rejectedAdmission(page: Page) {
  const fixture = await setupSyntheticAtlas(page, "light")
  const preview = {
    ...syntheticPreparation({ kind: "context", scope: SYNTHETIC.scope, member: "backend", expectedManifestId: SYNTHETIC.manifest }),
    preparedDigest: "synthetic-rejected-admission-preview",
    prompt: [
      "# Contexto sintético longo para revisar antes da admissão",
      ...Array.from({ length: 24 }, (_, index) => `${index + 1}. Preserve a origem das evidências e confira o escopo antes de criar a sessão.`),
      "Fixture de interface; nenhuma sessão será criada neste cenário.",
    ].join("\n\n"),
  }
  const requested = deferred<SyntheticRequest>()
  const response = deferred<void>()
  await page.route((url) => ["/api/atlas/workspace/prepare", "/api/atlas/workspace/execute"].includes(url.pathname), async (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    const reply = syntheticResponse(route, fixture)
    if (reply.record.path === "/api/atlas/workspace/prepare") return reply.fulfill({ state: "prepared", preview })
    requested.resolve(reply.record)
    await response.promise
    // Native first admission can be rejected before an operation receipt is persisted.
    // The shared fixture's operation lookup therefore continues to return missing for this new ID.
    return reply.fulfill({ state: "blocked", reason: "synthetic-admission-blocked-before-effect", details: ["No receipt was persisted and no session was created."] })
  })
  return { fixture, preview, requested: requested.promise, release: () => response.resolve(undefined) }
}

async function staleOperation(page: Page, kind: "context" | "resume") {
  const fixture = await setupSyntheticAtlas(page, "light")
  const operationId = `synthetic-uncertain-old-reading-${kind}`
  const preview = {
    ...syntheticPreparation(kind === "context"
      ? { kind, scope: SYNTHETIC.scope, member: "backend", expectedManifestId: SYNTHETIC.baseManifest }
      : { kind, mode: "origin-bound", member: "backend", taskId: SYNTHETIC.task, expectedManifestId: SYNTHETIC.baseManifest,
        eventId: "synthetic-checkpoint-1", previousSessionId: "synthetic-session-1", attempt: 1 }),
    preparedDigest: `synthetic-uncertain-old-reading-${kind}-preview`,
  }
  const intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)({
    operationId, preparedDigest: preview.preparedDigest, destination: "session", start: false,
  })
  const operation = Schema.decodeUnknownSync(AtlasHostOperationResult)({
    state: "ok", request: intent, preview,
    receipt: { ...syntheticReceipt, operationId, preparedDigest: preview.preparedDigest, kind, reason: null },
  })
  if (operation.state !== "ok") throw new Error("Expected a recorded synthetic operation")
  await page.route((url) => [
    "/api/atlas/workspace/activity", `/api/atlas/workspace/operations/${operationId}`, "/api/atlas/workspace/execute",
  ].includes(url.pathname), (route) => {
    const method = route.request().method()
    if (method === "OPTIONS") return route.fallback()
    const path = new URL(route.request().url()).pathname
    if (path === "/api/atlas/workspace/execute" && method !== "POST") return route.fallback()
    if (path !== "/api/atlas/workspace/execute" && method !== "GET") return route.fallback()
    const reply = syntheticResponse(route, fixture)
    if (path === "/api/atlas/workspace/activity") return reply.fulfill({ state: "ok", receipts: [operation.receipt] })
    if (path === "/api/atlas/workspace/execute") return reply.fulfill({ state: "ok", receipt: operation.receipt, reconciled: true })
    return reply.fulfill(operation)
  })
  return { fixture, operationId, preview, intent }
}

function syntheticResponse(route: Route, fixture: SyntheticAtlas) {
  const request = route.request()
  const record: SyntheticRequest = {
    method: request.method(), path: new URL(request.url()).pathname,
    body: request.method() === "GET" ? null : request.postDataJSON(),
  }
  fixture.requests.push(record)
  return {
    record,
    fulfill(data: unknown) {
      const body = JSON.stringify({
        location: { directory: SYNTHETIC.directory, project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } }, data,
      })
      record.responseDigest = createHash("sha256").update(body).digest("hex")
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body })
    },
  }
}

function deferred<T>() {
  const state: { resolve?: (value: T) => void } = {}
  return {
    promise: new Promise<T>((resolve) => { state.resolve = resolve }),
    resolve(value: T) { state.resolve!(value) },
  }
}
