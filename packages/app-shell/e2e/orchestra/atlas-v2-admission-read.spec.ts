import { createHash } from "node:crypto"
import { expect, test } from "@playwright/test"
import { Schema } from "effect"
import { AtlasHostExecuteInput, AtlasHostOperationResult, AtlasHostReceipt } from "@orchestra/schema/atlas-host"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { syntheticReceipt } from "./atlas-v2-synthetic.workspace"
import { setupSyntheticAtlas, type SyntheticRequest } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

test("Atlas 2 does not turn a pre-admission lookup into a restoration failure after an uncertain receipt @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  const requestGate = deferred<SyntheticRequest>()
  const responseGate = deferred<void>()
  const reason = "Synthetic admission returned an uncertain effect; this receipt does not prove delivery."
  await page.route((url) => url.pathname === "/api/atlas/workspace/execute", async (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    const record: SyntheticRequest = {
      method: "POST", path: "/api/atlas/workspace/execute", body: route.request().postDataJSON(),
    }
    const intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)(record.body)
    fixture.requests.push(record)
    requestGate.resolve(record)
    // The shared fixture has no recorded operation for this newly generated ID.
    // Keep the POST pending until the test has observed that GET and the pending UI.
    await responseGate.promise
    const receipt = Schema.decodeUnknownSync(AtlasHostReceipt)({
      ...syntheticReceipt,
      operationId: intent.operationId,
      preparedDigest: intent.preparedDigest,
      reason,
    })
    const body = JSON.stringify({
      location: { directory: SYNTHETIC.directory, project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } },
      data: { state: "ok", receipt, reconciled: false },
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
    const panel = h.workspace.locator(".atw-inspector")
    const unavailable = panel.getByText(
      "Não foi possível restaurar esta operação. Consulte novamente sua identidade registrada antes de criar outra operação.",
      { exact: true },
    )
    await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
    await preparation.locator(".ath-identities summary").click()
    await expect(preparation.locator(".ath-identities").getByText(SYNTHETIC.manifest, { exact: true })).toBeVisible()
    await expect(preparation.locator(".ath-identities").getByText("synthetic-governance", { exact: true })).toBeVisible()
    const originalIdentity = await preparation.locator(".ath-identities dl").locator("dt, dd").allTextContents()
    const contextContent = preparation.locator(".ath-prompt > summary", { hasText: /^Contexto a entregar$/ })
    await expect(contextContent.locator("..")).toHaveJSProperty("open", true)
    await expect(preparation.locator(".ath-prompt pre")).toBeVisible()
    const originalPrompt = await preparation.locator(".ath-prompt pre").innerText()
    expect(originalPrompt.trim(), "The reviewed context must not be empty").not.toBe("")
    await contextContent.click()
    await expect(contextContent.locator("..")).toHaveJSProperty("open", false)
    const initialLookup = page.waitForResponse(
      (response) => response.request().method() === "GET" &&
        new URL(response.url()).pathname.startsWith("/api/atlas/workspace/operations/"),
    )
    await preparation.getByRole("button", { name: "Criar sessão com contexto", exact: true }).click()
    const intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)((await requestGate.promise).body)
    expect(intent).toEqual({
      operationId: expect.any(String), preparedDigest: "synthetic-prepared-context", destination: "session", start: false,
    })
    const lookup = await initialLookup
    expect(new URL(lookup.url()).pathname).toBe(`/api/atlas/workspace/operations/${intent.operationId}`)
    expect(lookup.status()).toBe(200)
    expect(Schema.decodeUnknownSync(Schema.Struct({ data: AtlasHostOperationResult }))(await lookup.json()).data).toEqual({
      state: "missing", operationId: intent.operationId,
    })
    await lookup.finished()
    await expect(preparation).toHaveAttribute("aria-busy", "true")
    await expect(preparation.locator(".ath-receipt")).toHaveCount(0)
    await expect(unavailable).toHaveCount(0)
    h.identities({ hostOperation: intent.operationId, prepare: SYNTHETIC.scope, preparationOpen: "1" })

    const admitted = page.waitForResponse(
      (response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/atlas/workspace/execute",
    )
    responseGate.resolve(undefined)
    const response = await admitted
    expect(response.status()).toBe(200)
    await response.finished()
    await expect(preparation).toHaveAttribute("aria-busy", "false")
    const receipt = preparation.locator('.ath-receipt[data-state="unknown"]')
    await expect(receipt).toContainText(intent.operationId)
    await expect(receipt.locator("p")).toHaveText(reason)
    await expect(preparation.locator(".ath-identities dl").locator("dt, dd")).toHaveText(originalIdentity)
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(originalPrompt)
    await expect(preparation.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toBeEnabled()
    await expect(preparation.getByRole("button", { name: "Abrir sessão", exact: true })).toHaveCount(0)
    expect(fixture.requests.filter((request) => request.method === "POST").map((request) => request.path)).toEqual([
      "/api/atlas/workspace/prepare", "/api/atlas/workspace/execute",
    ])
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute").map((request) => request.body)).toEqual([intent])
    expect(fixture.requests.filter((request) => request.path === `/api/atlas/workspace/operations/${intent.operationId}`)).toHaveLength(1)
    h.identities({ hostOperation: intent.operationId, prepare: SYNTHETIC.scope, preparationOpen: "1" })
    // Capture the settled UI before closing, reopening, scrolling, or retrying any operation.
    // The harness does not reposition an inspector while capturing it.
    await h.capture("admission-missing-read-after-unknown-receipt", panel)
    await expect(unavailable, "A lookup begun before admission must not become a later restoration failure").toHaveCount(0)
    h.journeys.push("pending-admission-missing-lookup-then-unknown-receipt-without-false-restoration-error-or-extra-effect")
    h.healthy(["admission-missing-read-after-unknown-receipt"])
    completed = true
  } finally {
    responseGate.resolve(undefined)
    try {
      await h.finish(completed)
    } finally {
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
