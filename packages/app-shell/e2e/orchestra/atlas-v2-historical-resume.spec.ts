import { createHash } from "node:crypto"
import { expect, test } from "@playwright/test"
import { Schema } from "effect"
import { AtlasHostOperationResult } from "@orchestra/schema/atlas-host"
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

for (const origin of ["absent", "stale"] as const)
  test(`Atlas 2 releases a historical resume before opening another checkpoint with ${origin} URL origin @production-channel`, async ({ page }, testInfo) => {
    if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
    expect(testInfo.config.metadata.bundle).toBe("production")
    const fixture = await setupSyntheticAtlas(page, "light")
    const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
    const operationId = "synthetic-historical-resume-operation"
    const operationPath = `/api/atlas/workspace/operations/${operationId}`
    const preview = {
      ...syntheticPreparation({
        kind: "resume", mode: "origin-bound", member: "backend", taskId: SYNTHETIC.task,
        expectedManifestId: SYNTHETIC.manifest, eventId: "synthetic-checkpoint-2", previousSessionId: "synthetic-session-2",
      }),
      preparedDigest: "synthetic-historical-resume-preview",
    }
    const operation = Schema.decodeUnknownSync(AtlasHostOperationResult)({
      state: "ok",
      request: { operationId, preparedDigest: preview.preparedDigest, destination: "session", start: false },
      preview,
      receipt: { ...syntheticReceipt, kind: "resume", operationId, preparedDigest: preview.preparedDigest },
    })
    if (operation.state !== "ok") throw new Error("Expected a recorded synthetic resume")
    await page.route((url) => ["/api/atlas/workspace/activity", operationPath].includes(url.pathname), async (route) => {
      if (route.request().method() !== "GET") return route.fallback()
      const path = new URL(route.request().url()).pathname
      const record: SyntheticRequest = { method: "GET", path, body: null }
      fixture.requests.push(record)
      const body = JSON.stringify({
        location: { directory: SYNTHETIC.directory, project: { id: SYNTHETIC.projectId, directory: SYNTHETIC.directory } },
        data: path === operationPath ? operation : { state: "ok", receipts: [operation.receipt] },
      })
      record.responseDigest = createHash("sha256").update(body).digest("hex")
      await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body })
    })
    let completed = false
    try {
      // A historical operation owns its origin. These URL fields either do not identify one or name
      // another checkpoint; they must not be treated as authority for the recovered preparation.
      await h.go("activity", origin === "absent" ? {} : {
        hostKind: "resume", resumeMode: "origin-bound", resumeMember: "backend", resumeTask: SYNTHETIC.task,
        resumeEvent: "synthetic-checkpoint-1", resumeSession: "synthetic-session-1",
      })
      const documents: string[] = []
      page.on("request", (request) => {
        if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents.push(request.url())
      })
      const activity = h.surface("activity-workspace")
      const recorded = activity.locator(`[data-operation-id="${operationId}"]`)
      const preparation = h.surface("host-preparation")
      const panel = h.workspace.locator(".atw-inspector")
      await expect(recorded).toHaveAttribute("data-outcome", "unknown")
      await recorded.getByRole("button", { name: "Abrir operação registrada", exact: true }).click()
      await expect(preparation.locator('.ath-receipt[data-state="unknown"]')).toContainText(operationId)
      await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.task)
      await preparation.locator(".ath-identities summary").click()
      await expect(preparation.locator(".ath-identities").getByText("synthetic-checkpoint-2", { exact: true })).toBeVisible()
      await expect(preparation.locator(".ath-identities").getByText("synthetic-session-2", { exact: true })).toBeVisible()
      const originalIdentity = await preparation.locator(".ath-identities dl").locator("dt, dd").allTextContents()
      const contextContent = preparation.locator(".ath-prompt > summary", { hasText: /^Contexto a entregar$/ })
      await expect(contextContent.locator("..")).toHaveJSProperty("open", true)
      await expect(preparation.locator(".ath-prompt pre")).toBeVisible()
      const originalPrompt = await preparation.locator(".ath-prompt pre").innerText()
      expect(originalPrompt.trim(), "The reviewed context must not be empty").not.toBe("")
      await contextContent.click()
      await expect(contextContent.locator("..")).toHaveJSProperty("open", false)
      const originalUrl = page.url()
      await h.capture(`historical-resume-${origin}-url-origin`, preparation)

      const older = activity.locator('[data-native-event="synthetic-checkpoint-1"]')
      await older.getByRole("button", { name: SYNTHETIC.task, exact: true }).click()
      const memory = h.surface("memory-workspace")
      const checkpoint = memory.locator(".atk-memory-record")
      await expect(checkpoint).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-1")
      await expect(checkpoint.locator("[data-memory-stopped]")).toHaveText("Aguardar revisão do contrato")
      await expect(panel, "Another checkpoint must detach the restored resume's actual origin, regardless of URL hints").toHaveCount(0)
      h.identities({
        checkpoint: "synthetic-checkpoint-1", prepare: null, preparedRead: null, preparationOpen: null,
        hostKind: null, hostOperation: null, resumeMode: null, resumeMember: null, resumeTask: null,
        resumeEvent: null, resumeSession: null, scope: SYNTHETIC.scope, target: SYNTHETIC.scope,
      })
      await h.capture(`historical-resume-${origin}-checkpoint-detached`, memory)

      // Detaching is reversible navigation, not deletion or execution of the recorded operation.
      await page.goBack()
      await expect(page).toHaveURL(originalUrl)
      await expect(activity.getByRole("heading", { name: "Atividade", exact: true })).toBeVisible()
      await expect(preparation.locator('.ath-receipt[data-state="unknown"]')).toContainText(operationId)
      await preparation.locator(".ath-identities summary").click()
      await expect(preparation.locator(".ath-identities dl").locator("dt, dd")).toHaveText(originalIdentity)
      await expect(preparation.locator(".ath-prompt pre")).toHaveText(originalPrompt)
      h.identities({ hostOperation: operationId, prepare: `operation:${operationId}`, preparationOpen: "1" })
      expect(documents, "The navigation must retain the same SPA document").toEqual([])
      expect(fixture.requests.filter((request) => request.method === "POST")).toEqual([])
      await h.capture(`historical-resume-${origin}-history-restored`, preparation)
      h.journeys.push(`historical-resume-${origin}-url-origin-other-checkpoint-detaches-and-history-restores-without-effect`)
      h.healthy([
        `historical-resume-${origin}-url-origin`, `historical-resume-${origin}-checkpoint-detached`,
        `historical-resume-${origin}-history-restored`,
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
