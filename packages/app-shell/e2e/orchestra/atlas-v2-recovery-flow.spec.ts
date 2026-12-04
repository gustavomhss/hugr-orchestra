import { expect, test } from "@playwright/test"
import { Schema } from "effect"
import { AtlasHostOperationResult } from "@orchestra/schema/atlas-host"
import { atlasHref } from "../../src/orchestra/chapters/atlas/atlas-route"
import { SYNTHETIC, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { syntheticPreparation, syntheticReceipt } from "./atlas-v2-synthetic.workspace"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

test("Atlas 2 closes recovery without discarding and clears its origin before new context @production-channel", async ({
  page,
}, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  const operationId = "synthetic-confirmed-resume"
  const original = {
    hostOperation: operationId,
    prepare: SYNTHETIC.task,
    preparedRead: SYNTHETIC.baseManifest,
    hostKind: "resume",
    resumeMode: "origin-bound",
    resumeMember: "backend",
    resumeTask: SYNTHETIC.task,
    resumeEvent: "synthetic-checkpoint-1",
    resumeSession: "synthetic-session-1",
  }
  const preview = syntheticPreparation({
    kind: "resume",
    mode: "origin-bound",
    member: "backend",
    taskId: SYNTHETIC.task,
    expectedManifestId: SYNTHETIC.baseManifest,
    eventId: original.resumeEvent,
    previousSessionId: original.resumeSession,
  })
  // A declared fixture receipt makes discard eligible. No execute or native delivery creates it.
  const recorded = Schema.decodeUnknownSync(AtlasHostOperationResult)({
    state: "ok",
    preview,
    request: { operationId, preparedDigest: preview.preparedDigest, destination: "session", start: false },
    receipt: {
      ...syntheticReceipt,
      operationId,
      preparedDigest: preview.preparedDigest,
      kind: "resume",
      state: "delivered",
      sessionId: "synthetic-resumed-session",
      messageId: "synthetic-resumed-message",
      reason: "Synthetic recorded receipt; no live delivery occurred.",
    },
  })
  fixture.setSnapshot({ ...syntheticSnapshot, catalog: undefined })
  await page.route(
    (url) => url.pathname === `/api/atlas/workspace/operations/${operationId}`,
    (route) => {
      if (route.request().method() !== "GET") return route.fallback()
      fixture.requests.push({ method: "GET", path: new URL(route.request().url()).pathname, body: null })
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({
          location: { directory: SYNTHETIC.directory, project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } },
          data: recorded,
        }),
      })
    },
  )
  let completed = false
  try {
    await page.goto(atlasHref("explore", "", {
      experience: "2",
      surface: "map",
      scope: SYNTHETIC.scope,
      target: SYNTHETIC.scope,
      object: SYNTHETIC.anchor,
      ...original,
      preparationOpen: "1",
    }))
    const atlas = page.locator('[data-component="orchestra-atlas"][data-atlas-experience="2"]')
    const recovery = atlas.locator('[data-atlas-v2="operation-recovery"]')
    const discard = recovery.getByRole("button", { name: "Descartar prévia", exact: true })
    await expect(recovery.locator(".ath-target-path")).toHaveText(SYNTHETIC.task)
    await expect(recovery.locator('.ath-receipt[data-state="delivered"]')).toContainText(operationId)
    await expect(discard).toBeEnabled()
    await recovery.getByRole("button", { name: "Fechar", exact: true }).click()
    await expect(recovery).toHaveCount(0)
    h.identities({ ...original, preparationOpen: null, scope: SYNTHETIC.scope, target: SYNTHETIC.scope })

    // Browser Back reopens the retained operation, without preparing or executing another one.
    await page.goBack()
    await expect(recovery.locator(".ath-target-path")).toHaveText(SYNTHETIC.task)
    await expect(recovery.locator('.ath-receipt[data-state="delivered"]')).toContainText(operationId)
    await expect(discard).toBeEnabled()
    h.identities({ ...original, preparationOpen: "1" })
    await discard.click()
    await expect(recovery).toHaveCount(0)
    h.identities({
      ...Object.fromEntries(Object.keys(original).map((key) => [key, null])),
      preparationOpen: null,
      scope: SYNTHETIC.scope,
      target: SYNTHETIC.scope,
      object: SYNTHETIC.anchor,
    })
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toEqual([])

    fixture.setSnapshot(syntheticSnapshot)
    await atlas.locator(".atw-unavailable").getByRole("button", { name: "Tentar novamente", exact: true }).click()
    await h.ready()
    await h.workspace.locator(".atw-investigation-bar")
      .getByRole("button", { name: "Preparar contexto", exact: true }).click()
    const next = h.surface("host-preparation")
    await expect(next.getByLabel("Agente que receberá o contexto", { exact: true })).toHaveValue("backend")
    const requested = page.waitForRequest(
      (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/atlas/workspace/prepare",
    )
    await next.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    expect((await requested).postDataJSON()).toEqual({
      request: { kind: "context", scope: SYNTHETIC.scope, member: "backend", expectedManifestId: SYNTHETIC.manifest },
    })
    await expect(next.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
    await expect(next.locator(".ath-mode")).toHaveCount(0)
    h.identities({ prepare: SYNTHETIC.scope, preparedRead: SYNTHETIC.manifest, hostKind: null, hostOperation: null })
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    await h.capture("recovery-new-context", next)
    h.journeys.push("recovery-close-retains-origin-discard-clears-origin-new-context")
    h.healthy(["recovery-new-context"])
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

test("Atlas 2 returns keyboard focus after discarding a context preview @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  await page.setViewportSize({ width: 390, height: 900 })
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 390, height: 900, theme: "light" })
  let completed = false
  try {
    await h.go("explore", { surface: "map", object: SYNTHETIC.anchor })
    const prepare = h.workspace.locator(".atw-investigation-bar")
      .getByRole("button", { name: "Preparar contexto", exact: true })
    const main = page.locator("main.atw-main")
    await prepare.focus()
    await expect(prepare).toBeFocused()
    const scrollTop = await main.evaluate((element) => element.scrollTop)
    await prepare.press("Enter")
    const preview = h.surface("host-preparation")
    await preview.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    await expect(preview.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
    const discard = preview.getByRole("button", { name: "Descartar prévia", exact: true })
    await discard.focus()
    await discard.press("Enter")
    await expect(h.workspace.locator(".atw-inspector")).toHaveCount(0)
    await expect(prepare).toBeFocused()
    await expect(prepare).toBeInViewport({ ratio: 1 })
    await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBe(scrollTop)
    h.identities({ prepare: null, preparedRead: null, preparationOpen: null, hostKind: null, hostOperation: null })
    await h.capture("context-discard-return", h.surface("explorer"))
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    h.journeys.push("context-discard-restores-focus-and-scroll")
    h.healthy(["context-discard-return"])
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
