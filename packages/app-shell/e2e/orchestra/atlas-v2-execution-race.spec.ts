import { createHash } from "node:crypto"
import { expect, test } from "@playwright/test"
import { Schema } from "effect"
import { AtlasHostExecuteInput } from "@orchestra/schema/atlas-host"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas, type SyntheticRequest } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

test("Atlas 2 keeps the historical operation open when another first admission is rejected late @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  const requestGate = deferred<SyntheticRequest>()
  const responseGate = deferred<void>()
  const lateReason = "synthetic-other-admission-rejected-before-effect"
  await page.route((url) => url.pathname === "/api/atlas/workspace/execute", async (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    const record: SyntheticRequest = {
      method: "POST", path: "/api/atlas/workspace/execute", body: route.request().postDataJSON(),
    }
    fixture.requests.push(record)
    requestGate.resolve(record)
    await responseGate.promise
    // The first admission is refused before any operation receipt exists. B remains the shared historical fixture.
    const body = JSON.stringify({
      location: { directory: SYNTHETIC.directory, project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } },
      data: { state: "blocked", reason: lateReason, details: ["No operation receipt was persisted."] },
    })
    record.responseDigest = createHash("sha256").update(body).digest("hex")
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body })
  })
  let completed = false
  try {
    await h.go("explore", { surface: "map", object: SYNTHETIC.anchor })
    const documents: string[] = []
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents.push(request.url())
    })
    await h.workspace.locator(".atw-investigation-bar")
      .getByRole("button", { name: "Preparar contexto", exact: true }).click()
    const preparation = h.surface("host-preparation")
    await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
    const contextContent = preparation.locator(".ath-prompt > summary", { hasText: /^Contexto a entregar$/ })
    await expect(contextContent.locator("..")).toHaveJSProperty("open", true)
    await expect(preparation.locator(".ath-prompt pre")).toBeVisible()
    const firstPrompt = await preparation.locator(".ath-prompt pre").innerText()
    expect(firstPrompt.trim(), "The reviewed context must not be empty").not.toBe("")
    await contextContent.click()
    await expect(contextContent.locator("..")).toHaveJSProperty("open", false)
    await preparation.getByRole("button", { name: "Criar sessão com contexto", exact: true }).click()
    const first = Schema.decodeUnknownSync(AtlasHostExecuteInput)((await requestGate.promise).body)
    await expect(preparation).toHaveAttribute("aria-busy", "true")
    h.identities({ hostOperation: first.operationId, preparationOpen: "1" })
    await h.closePanel()
    const firstClosedUrl = page.url()

    // A document reload would cancel the pending UI instance and would not exercise the late-response race.
    const navigation = page.getByRole("navigation", { name: "Navegação do Atlas", exact: true })
    await navigation.locator("summary", { hasText: "Ferramentas" }).click()
    await navigation.getByRole("link", { name: "Atividade", exact: true }).click()
    const activity = h.surface("activity-workspace")
    await expect(activity.getByRole("heading", { name: "Atividade", exact: true })).toBeVisible()
    const firstActivityUrl = page.url()
    const secondId = "synthetic-recorded-operation-b"
    const second = activity.locator(`[data-operation-id="${secondId}"]`)
    const loaded = page.waitForRequest(
      (request) => request.method() === "GET" && new URL(request.url()).pathname === `/api/atlas/workspace/operations/${secondId}`,
    )
    await second.getByRole("button", { name: "Abrir operação registrada", exact: true }).click()
    await loaded
    const receipt = preparation.locator('.ath-receipt[data-state="unknown"]')
    const reason = "Cenário sintético: resultado ainda não confirmado; sem prova de entrega."
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(`SYNTHETIC RECOVERY B: ${SYNTHETIC.scope}`)
    await expect(receipt).toContainText(secondId)
    await expect(receipt.locator("p")).toHaveText(reason)
    h.identities({ hostOperation: secondId, prepare: `operation:${secondId}`, preparationOpen: "1" })
    expect(first.operationId).not.toBe(secondId)

    const rejected = page.waitForResponse(
      (response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/atlas/workspace/execute",
    )
    responseGate.resolve(undefined)
    await (await rejected).finished()
    // Interact with B after A's response; retained text alone is not proof that B still owns the active panel.
    await preparation.locator(".ath-identities summary").click()
    await expect(preparation.locator(".ath-identities")).toContainText(secondId)
    await expect(preparation.locator(".ath-identities")).not.toContainText(first.operationId)
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(`SYNTHETIC RECOVERY B: ${SYNTHETIC.scope}`)
    await expect(receipt).toContainText(secondId)
    await expect(receipt.locator("p")).toHaveText(reason)
    await expect(preparation.locator(".ath-error")).toHaveCount(0)
    await expect(preparation).not.toContainText(lateReason)
    await expect(preparation.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toBeEnabled()
    await expect(preparation.getByRole("button", { name: "Descartar prévia", exact: true })).toBeDisabled()
    h.identities({ hostOperation: secondId, prepare: `operation:${secondId}`, preparationOpen: "1" })
    expect(documents, "The whole race must remain in the same SPA document").toEqual([])
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute").map((request) => request.body)).toEqual([first])
    await h.capture("late-rejection-preserves-other-operation", preparation)

    // The old URL is real browser history. Its local refusal must remain recoverable without a host receipt.
    await page.goBack()
    await expect(page).toHaveURL(firstActivityUrl)
    await expect(h.workspace.locator(".atw-inspector")).toHaveCount(0)
    await page.goBack()
    await expect(page).toHaveURL(firstClosedUrl)
    await h.workspace.getByRole("button", { name: "Continuar prévia de atlas", exact: true }).click()
    await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(firstPrompt)
    await expect(preparation.locator(".ath-error")).toContainText("Solicitação recusada")
    await expect(preparation.locator(".ath-error .ath-error-reason")).toContainText(lateReason)
    await expect(preparation.getByRole("button", { name: "Tentar novamente após a revisão", exact: true })).toBeEnabled()
    await expect(preparation.getByRole("button", { name: "Descartar prévia", exact: true })).toBeEnabled()
    await expect(preparation.locator(".ath-receipt")).toHaveCount(0)
    await expect(h.workspace.locator(".atw-inspector")).not.toContainText("Não foi possível restaurar esta operação.")
    h.identities({ hostOperation: first.operationId, prepare: SYNTHETIC.scope, preparationOpen: "1" })
    expect(documents).toEqual([])
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute").map((request) => request.body)).toEqual([first])
    await h.capture("late-rejection-restored-from-history", preparation)
    h.journeys.push("first-admission-rejected-after-spa-navigation-preserves-other-operation-and-restores-local-history")
    h.healthy(["late-rejection-preserves-other-operation", "late-rejection-restored-from-history"])
    completed = true
  } finally {
    try {
      await h.finish(completed)
    } finally {
      responseGate.resolve(undefined)
      await page.close()
      await fixture.dispose()
    }
  }
})

function deferred<T>() {
  const state: { resolve?: (value: T) => void } = {}
  return {
    promise: new Promise<T>((resolve) => { state.resolve = resolve }),
    resolve(value: T) { state.resolve!(value) },
  }
}
