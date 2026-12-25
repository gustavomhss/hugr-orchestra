import { expect, test } from "@playwright/test"
import { Schema } from "effect"
import { AtlasHostExecuteInput } from "@orchestra/schema/atlas-host"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({ viewport: { width: 1440, height: 900 }, locale: "pt-BR", colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" } })

test("Atlas origin draft can select a destination model without starting inference @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light", { deliverOrigin: true })
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  await h.go("memory", { checkpoint: "synthetic-checkpoint-2" }, `backend/task/${SYNTHETIC.task}`)
  const memory = h.surface("memory-workspace")
  const preparation = h.surface("host-preparation")
  await memory.getByRole("button", { name: "Ver prévia deste checkpoint", exact: true }).click()
  await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
  await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.task)
  const start = preparation.getByRole("checkbox", { name: /^Iniciar o agente após a entrega/ })
  const model = preparation.getByRole("combobox", { name: "Modelo", exact: true })
  await expect(start).not.toBeChecked()
  await expect(model).toHaveValue("")
  await expect(model.locator("option").first()).toHaveText("Usar o modelo registrado na origem")
  const originalPrompt = await preparation.locator(".ath-prompt pre").innerText()
  let refused = false
  await page.route((url) => url.pathname === "/api/atlas/workspace/execute", async (route) => {
    if (route.request().method() !== "POST" || refused) return route.fallback()
    refused = true
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ location: { directory: SYNTHETIC.directory,
        project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } },
        data: { state: "blocked", reason: "origin-payload-over-budget", details: ["prompt-bytes:35405", "max-prompt-bytes:18000"] } }) })
  })
  const firstRequest = page.waitForRequest((request) => request.method() === "POST" &&
    new URL(request.url()).pathname === "/api/atlas/workspace/execute")
  await preparation.getByRole("button", { name: "Criar sessão com contexto", exact: true }).click()
  const first = Schema.decodeUnknownSync(AtlasHostExecuteInput)((await firstRequest).postDataJSON())
  expect(first).toMatchObject({ destination: "session", start: false })
  expect(first.model).toBeUndefined()
  const alert = preparation.getByRole("alert")
  await expect(alert).toContainText("Selecione um modelo maior")
  await expect(alert).toContainText("35405 bytes")
  await expect(alert).toContainText("18000 bytes")
  await expect(preparation.locator(".ath-prompt pre")).toHaveText(originalPrompt)
  await model.selectOption("synthetic/fixture-model")
  await expect(start).not.toBeChecked()
  const requested = page.waitForRequest((request) => request.method() === "POST" &&
    new URL(request.url()).pathname === "/api/atlas/workspace/execute")
  await preparation.getByRole("button", { name: "Tentar novamente após a revisão", exact: true }).click()
  const intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)((await requested).postDataJSON())
  expect(intent).toMatchObject({ destination: "session", preparedDigest: first.preparedDigest, start: false,
    model: { providerID: "synthetic", id: "fixture-model" } })
  await expect(preparation.locator('.ath-receipt[data-state="delivered"]')).toBeVisible()
  expect(fixture.requests.filter((request) => request.method === "POST" && request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
  expect(fixture.unexpected).toEqual([])
})
