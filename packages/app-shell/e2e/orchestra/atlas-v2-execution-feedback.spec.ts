import { createHash } from "node:crypto"
import { expect, test } from "@playwright/test"
import { Schema } from "effect"
import { AtlasHostExecuteInput } from "@orchestra/schema/atlas-host"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { syntheticPreparation } from "./atlas-v2-synthetic.workspace"
import { setupSyntheticAtlas, type SyntheticRequest } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

test("Atlas 2 shows a rejected admission beside its retry without losing the reviewed content @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  const preview = {
    ...syntheticPreparation({ kind: "context", scope: SYNTHETIC.scope, member: "backend", expectedManifestId: SYNTHETIC.manifest }),
    preparedDigest: "synthetic-execution-feedback-preview",
    prompt: [
      "# Contexto sintético longo para revisar antes da admissão",
      ...Array.from({ length: 24 }, (_, index) => `${index + 1}. Preserve a origem das evidências e confira o escopo antes de criar a sessão.`),
      "Fixture de interface; nenhuma sessão será criada neste cenário.",
    ].join("\n\n"),
  }
  const reason = "synthetic-admission-feedback-blocked"
  const responseGate = deferred<void>()
  await page.route((url) => ["/api/atlas/workspace/prepare", "/api/atlas/workspace/execute"].includes(url.pathname), async (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    const record: SyntheticRequest = {
      method: "POST", path: new URL(route.request().url()).pathname, body: route.request().postDataJSON(),
    }
    fixture.requests.push(record)
    if (record.path === "/api/atlas/workspace/execute") await responseGate.promise
    // A first admission may be refused before a receipt exists; this fixture creates no session or receipt.
    const body = JSON.stringify({
      location: { directory: SYNTHETIC.directory, project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } },
      data: record.path === "/api/atlas/workspace/prepare"
        ? { state: "prepared", preview }
        : { state: "blocked", reason, details: ["Fixture: no receipt or session was created."] },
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
    const body = h.workspace.locator(".atw-panel-body")
    const heading = h.workspace.locator(".atw-panel-head strong")
    const execute = preparation.getByRole("button", { name: "Criar sessão com contexto", exact: true })
    await execute.scrollIntoViewIfNeeded()
    await execute.focus()
    await expect(execute).toBeFocused()
    await expect(execute).toBeInViewport({ ratio: 1 })
    const before = await body.evaluate((element) => element.scrollTop)
    expect(before, "The reviewed action must start below the top of a scrollable preparation").toBeGreaterThan(100)
    await h.capture("execution-feedback-before-admission", preparation)

    const requested = page.waitForRequest(
      (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/atlas/workspace/execute",
    )
    await execute.press("Enter")
    const intent = Schema.decodeUnknownSync(AtlasHostExecuteInput)((await requested).postDataJSON())
    expect(intent.preparedDigest).toBe(preview.preparedDigest)
    expect(intent.destination).toBe("session")
    expect(intent.start).toBe(false)
    await expect(preparation).toHaveAttribute("aria-busy", "true")
    await expect(preparation.getByRole("button", { name: "Confirmando operação…", exact: true })).toBeDisabled()
    await expect(heading).not.toBeFocused()
    await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(before / 2)

    const rejected = page.waitForResponse(
      (response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/atlas/workspace/execute",
    )
    responseGate.resolve(undefined)
    await (await rejected).finished()
    const error = preparation.getByRole("alert")
    await expect(error).toHaveClass(/ath-error/)
    await expect(error).toContainText("A operação não foi confirmada. Confira o motivo antes de continuar.")
    await expect(preparation).toHaveAttribute("aria-busy", "false")
    await expect(execute).toBeEnabled()
    await expect(heading).not.toBeFocused()
    await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(before / 2)
    await expect(page).not.toHaveURL(/hostOperation=/)
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(preview.prompt)
    await expect(preparation.locator(".ath-receipt")).toHaveCount(0)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
    // Capture and assert before touching the alert: locator actions must not scroll an offscreen error into view.
    await h.capture("execution-feedback-blocked-at-action", preparation)
    await expect(error, "The refusal must be readable where the user attempted the action").toBeInViewport({ ratio: 1 })
    await expect(execute, "The retry must remain visible beside its explanation").toBeInViewport({ ratio: 1 })

    const disclosure = error.locator("summary")
    await expect(disclosure).toHaveText("Motivo registrado")
    await disclosure.focus()
    await expect(disclosure).toBeFocused()
    await disclosure.press("Enter")
    await expect(error.locator("code")).toHaveText(reason)
    await expect(error.locator("code")).toBeInViewport({ ratio: 1 })
    await expect(error).toContainText("Fixture: no receipt or session was created.")
    await disclosure.press("Enter")
    await expect(error.locator("code")).toBeHidden()
    await expect(execute).toBeEnabled()
    await expect(execute).toBeInViewport({ ratio: 1 })

    await h.closePanel()
    await h.workspace.getByRole("button", { name: "Reabrir prévia", exact: true }).click()
    await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
    await expect(error).toContainText("A operação não foi confirmada. Confira o motivo antes de continuar.")
    const nextAction = preparation.getByRole("button", { name: "Ver próxima ação", exact: true })
    await expect(nextAction).toBeInViewport({ ratio: 1 })
    const content = preparation.locator("details.ath-prompt")
    await expect(content).toHaveJSProperty("open", false)
    await content.locator(":scope > summary").click()
    await expect(content.locator("pre")).toHaveText(preview.prompt)
    await expect(content.locator("pre")).toBeVisible()
    await nextAction.focus()
    await nextAction.press("Enter")
    await expect(preparation.getByRole("group", { name: "Próxima ação", exact: true })).toBeFocused()
    await expect(error, "The restored refusal must stay beside its action, even with the long preview open").toBeInViewport({ ratio: 1 })
    await expect(execute).toBeEnabled()
    await expect(execute).toBeInViewport({ ratio: 1 })
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute").map((request) => request.body)).toEqual([intent])
    await h.capture("execution-feedback-reopened-next-action", preparation)

    // This is an explicit retry of the reviewed content, not an automatic request or a new preparation.
    const retried = page.waitForResponse(
      (response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/atlas/workspace/execute",
    )
    await execute.focus()
    await expect(execute).toBeFocused()
    await execute.press("Enter")
    const retry = await retried
    expect(Schema.decodeUnknownSync(AtlasHostExecuteInput)(retry.request().postDataJSON())).toEqual(intent)
    await retry.finished()
    await expect(preparation).toHaveAttribute("aria-busy", "false")
    await expect(error).toContainText("A operação não foi confirmada.")
    await expect(error).toBeInViewport({ ratio: 1 })
    await expect(execute).toBeEnabled()
    await expect(heading).not.toBeFocused()
    await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(before / 2)
    await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(preview.prompt)
    await expect(preparation.locator(".ath-receipt")).toHaveCount(0)
    h.identities({ prepare: SYNTHETIC.scope, preparedRead: SYNTHETIC.manifest, hostOperation: null, preparationOpen: "1" })
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute").map((request) => request.body)).toEqual([intent, intent])
    h.journeys.push("open-first-admission-refused-feedback-visible-at-action-reason-accessible-explicit-retry-same-content")
    h.journeys.push("reopened-rejection-long-preview-next-action-keeps-refusal-and-retry-visible")
    h.healthy(["execution-feedback-before-admission", "execution-feedback-blocked-at-action", "execution-feedback-reopened-next-action"])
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
