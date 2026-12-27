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

test("Atlas 2 preserves the reopened chapter when its previous instance receives a late admission rejection @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  const requestGate = deferred<SyntheticRequest>()
  const responseGate = deferred<void>()
  const lateReason = "synthetic-disposed-chapter-admission-blocked"
  await page.route((url) => url.pathname === "/api/atlas/workspace/execute", async (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    const record: SyntheticRequest = {
      method: "POST", path: "/api/atlas/workspace/execute", body: route.request().postDataJSON(),
    }
    fixture.requests.push(record)
    requestGate.resolve(record)
    await responseGate.promise
    // Native first admission may be refused before a receipt is persisted. This fixture performs no effect.
    const body = JSON.stringify({
      location: { directory: SYNTHETIC.directory, project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } },
      data: { state: "blocked", reason: lateReason, details: ["No receipt was persisted and no session was created."] },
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
    await preparation.getByRole("button", { name: "Criar sessão com contexto", exact: true }).click()
    const first = Schema.decodeUnknownSync(AtlasHostExecuteInput)((await requestGate.promise).body)
    await expect(preparation).toHaveAttribute("aria-busy", "true")
    h.identities({ hostOperation: first.operationId, preparationOpen: "1" })

    // Use actual chapter navigation to dispose Atlas. This stays in one project; it does not qualify a server or directory switch.
    const sidebar = page.locator('[data-component="orchestra-sidebar"]')
    const profile = sidebar.getByRole("button", { name: "Escolher projeto", exact: true })
    await expect(profile.locator("small")).toHaveAttribute("title", SYNTHETIC.directory)
    await sidebar.getByRole("button", { name: "Configurações", exact: true }).click()
    await expect(page).toHaveURL(/\/orchestra\/settings(?:\?|$)/)
    const settings = page.locator('[data-mx-page="settings"]')
    await expect(settings.getByRole("heading", { name: "Configurações", exact: true })).toBeVisible()
    await expect(page.locator('[data-component="orchestra-atlas"]')).toHaveCount(0)
    await expect(h.workspace).toHaveCount(0)

    const advanced = sidebar.getByRole("button", { name: "Mais", exact: true })
    if ((await advanced.getAttribute("aria-expanded")) !== "true") await advanced.click()
    await expect(advanced).toHaveAttribute("aria-expanded", "true")
    const reloadedCatalog = page.waitForResponse(
      (response) => response.request().method() === "GET" && new URL(response.url()).pathname === "/api/atlas/snapshot",
    )
    await sidebar.getByRole("button", { name: "Atlas", exact: true }).click()
    const catalogResponse = await reloadedCatalog
    expect(new URL(catalogResponse.url()).searchParams.get("location[directory]")).toBe(SYNTHETIC.directory)
    expect(catalogResponse.status()).toBe(200)
    expect(await catalogResponse.json()).toMatchObject({
      location: { directory: SYNTHETIC.directory, project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } },
      data: { readManifest: { manifestId: SYNTHETIC.manifest } },
    })
    await expect(settings).toHaveCount(0)
    // The default chapter entry is the standalone Genesis Library, even when the project projection has loaded.
    await expect(page).toHaveURL(/\/orchestra\/atlas\/explore\?experience=2&surface=knowledge&corpus=genesis$/)
    const library = page.locator('[data-component="orchestra-atlas"] [data-atlas-reading="library"]')
    await expect(library).toBeVisible()
    await expect(library).toHaveAttribute("aria-busy", "false")
    await expect(profile.locator("small")).toHaveAttribute("title", SYNTHETIC.directory)
    const navigation = page.getByRole("navigation", { name: "Navegação do Atlas", exact: true })
    await navigation.locator("summary", { hasText: "Ferramentas" }).click()
    await navigation.getByRole("link", { name: "Atividade", exact: true }).click()
    await expect(h.workspace).toHaveAttribute("data-manifest-id", SYNTHETIC.manifest)
    const activity = h.surface("activity-workspace")
    await expect(activity.getByRole("heading", { name: "Atividade", exact: true })).toBeVisible()
    const secondId = "synthetic-recorded-operation-b"
    const loaded = page.waitForRequest(
      (request) => request.method() === "GET" && new URL(request.url()).pathname === `/api/atlas/workspace/operations/${secondId}`,
    )
    await activity.locator(`[data-operation-id="${secondId}"]`)
      .getByRole("button", { name: "Abrir operação registrada", exact: true }).click()
    expect(new URL((await loaded).url()).searchParams.get("location[directory]")).toBe(SYNTHETIC.directory)
    const receipt = preparation.locator('.ath-receipt[data-state="unknown"]')
    const reason = "Cenário sintético: resultado ainda não confirmado; sem prova de entrega."
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(`SYNTHETIC RECOVERY B: ${SYNTHETIC.scope}`)
    await expect(receipt).toContainText(secondId)
    await expect(receipt.locator("p")).toHaveText(reason)
    await expect(preparation).toHaveAttribute("aria-busy", "false")
    h.identities({ hostOperation: secondId, prepare: `operation:${secondId}`, preparationOpen: "1" })
    expect(first.operationId).not.toBe(secondId)
    const secondUrl = page.url()
    expect(documents, "Both chapter transitions must remain in the same SPA document").toEqual([])
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute").map((request) => request.body)).toEqual([first])
    await h.capture("lifecycle-reopened-chapter-operation-before-late-rejection", preparation)

    const rejected = page.waitForResponse(
      (response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/atlas/workspace/execute",
    )
    responseGate.resolve(undefined)
    await (await rejected).finished()
    // No navigation, locator action or scroll repair follows the late response. Observe its effect on the current chapter.
    await expect(page).toHaveURL(secondUrl)
    await h.capture("lifecycle-reopened-chapter-operation-after-late-rejection", preparation)
    await expect(page).toHaveURL(secondUrl)
    await expect(h.workspace).toHaveAttribute("data-manifest-id", SYNTHETIC.manifest)
    await expect(profile.locator("small")).toHaveAttribute("title", SYNTHETIC.directory)
    await expect(activity.getByRole("heading", { name: "Atividade", exact: true })).toBeVisible()
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(`SYNTHETIC RECOVERY B: ${SYNTHETIC.scope}`)
    await expect(receipt).toContainText(secondId)
    await expect(receipt.locator("p")).toHaveText(reason)
    await expect(preparation).toHaveAttribute("aria-busy", "false")
    await expect(preparation.locator(".ath-error")).toHaveCount(0)
    await expect(preparation).not.toContainText(lateReason)
    await expect(preparation.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toBeEnabled()
    await expect(preparation.getByRole("button", { name: "Descartar prévia", exact: true })).toBeDisabled()
    h.identities({ hostOperation: secondId, prepare: `operation:${secondId}`, preparationOpen: "1" })
    expect(documents).toEqual([])
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute").map((request) => request.body)).toEqual([first])
    h.journeys.push("same-project-chapter-disposal-and-remount-retains-new-operation-after-old-admission-rejection")
    h.healthy(["lifecycle-reopened-chapter-operation-before-late-rejection", "lifecycle-reopened-chapter-operation-after-late-rejection"])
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
