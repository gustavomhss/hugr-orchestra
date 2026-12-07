import { expect, test } from "@playwright/test"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

test("Atlas 2 opens an Activity checkpoint without retaining another checkpoint's resume @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  let completed = false
  try {
    await h.go("memory", { checkpoint: "synthetic-checkpoint-2" }, `backend/task/${SYNTHETIC.task}`)
    const documents: string[] = []
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents.push(request.url())
    })
    const memory = h.surface("memory-workspace")
    const record = memory.locator(".atk-memory-record")
    const preparation = h.surface("host-preparation")
    const panel = h.workspace.locator(".atw-inspector")
    await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-2")
    await expect(record.locator("[data-memory-stopped]")).toHaveText("Pronto para revisão visual")
    await test.step("A narrow checkpoint keeps its reference readable and copies the exact identity", async () => {
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
      await page.setViewportSize({ width: 390, height: 844 })
      const origin = record.locator(".atk-record-origin")
      await origin.locator(":scope > summary").focus()
      await origin.locator(":scope > summary").press("Enter")
      const reference = origin.locator('[data-memory-origin-field="reference"]')
      await expect(reference.locator("[data-path-name]")).toHaveText("atlas-route.ts")
      await expect(reference.locator("[data-path-parent]")).toHaveText("Pasta pai: atlas")
      const full = reference.locator("details")
      await expect(full).toHaveJSProperty("open", false)
      await full.locator(":scope > summary").focus()
      await full.locator(":scope > summary").press("Enter")
      await expect(full.locator("code")).toHaveText(SYNTHETIC.anchor)
      expect(await full.locator("code").evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(14)
      expect(await full.locator("code").evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
      await full.getByRole("button", { name: "Copiar Ref", exact: true }).focus()
      await full.getByRole("button", { name: "Copiar Ref", exact: true }).press("Enter")
      await expect(full.getByRole("status")).toHaveText("Copiado")
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(SYNTHETIC.anchor)
      await origin.locator(":scope > summary").focus()
      await origin.locator(":scope > summary").press("Enter")
      await page.setViewportSize({ width: 1440, height: 900 })
      await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-2")
    })
    await memory.getByRole("button", { name: "Ver prévia deste checkpoint", exact: true }).click()
    const requested = page.waitForRequest(
      (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/atlas/workspace/prepare",
    )
    await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    expect((await requested).postDataJSON()).toEqual({
      request: {
        kind: "resume",
        mode: "origin-bound",
        member: "backend",
        taskId: SYNTHETIC.task,
        expectedManifestId: SYNTHETIC.manifest,
        eventId: "synthetic-checkpoint-2",
        previousSessionId: "synthetic-session-2",
      },
    })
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
    const memoryUrl = page.url()
    await h.capture("memory-resume-before-activity", preparation)

    // Use the application's navigation so the retained draft and its URL binding cross the actual surface boundary.
    const navigation = page.getByRole("navigation", { name: "Navegação do Atlas", exact: true })
    await navigation.locator("summary", { hasText: "Ferramentas" }).click()
    await navigation.getByRole("link", { name: "Atividade", exact: true }).click()
    const activity = h.surface("activity-workspace")
    const older = activity.locator('[data-native-event="synthetic-checkpoint-1"]')
    await expect(activity.getByRole("heading", { name: "Atividade", exact: true })).toBeVisible()
    await expect(older.getByRole("button", { name: SYNTHETIC.task, exact: true })).toBeEnabled()
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(originalPrompt)
    const activityUrl = page.url()
    await older.getByRole("button", { name: SYNTHETIC.task, exact: true }).click()
    await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-1")
    await expect(record.locator("[data-memory-stopped]")).toHaveText("Aguardar revisão do contrato")
    await expect(panel, "A different checkpoint must not keep the previous checkpoint's resume open").toHaveCount(0)
    h.identities({
      checkpoint: "synthetic-checkpoint-1",
      prepare: null,
      preparedRead: null,
      preparationOpen: null,
      hostKind: null,
      hostOperation: null,
      resumeMode: null,
      resumeMember: null,
      resumeTask: null,
      resumeEvent: null,
      resumeSession: null,
      scope: SYNTHETIC.scope,
      target: SYNTHETIC.scope,
    })
    await h.capture("memory-activity-checkpoint", memory)

    // Clearing the active binding must not discard the original draft or replace it with the newly read checkpoint.
    await page.goBack()
    await expect(page).toHaveURL(activityUrl)
    await expect(activity.getByRole("heading", { name: "Atividade", exact: true })).toBeVisible()
    await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.task)
    await expect(preparation.locator(".ath-identities dl").locator("dt, dd")).toHaveText(originalIdentity)
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(originalPrompt)
    await page.goBack()
    await expect(page).toHaveURL(memoryUrl)
    await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-2")
    await expect(preparation.locator(".ath-identities dl").locator("dt, dd")).toHaveText(originalIdentity)
    await expect(preparation.locator(".ath-prompt pre")).toHaveText(originalPrompt)
    h.identities({
      checkpoint: "synthetic-checkpoint-2",
      hostKind: "resume",
      resumeMember: "backend",
      resumeTask: SYNTHETIC.task,
      resumeEvent: "synthetic-checkpoint-2",
      resumeSession: "synthetic-session-2",
      preparationOpen: "1",
    })
    expect(documents, "The journey must remain in the same SPA document").toEqual([])
    expect(fixture.requests.filter((request) => request.method === "POST").map((request) => request.path)).toEqual([
      "/api/atlas/workspace/prepare",
    ])
    await h.capture("memory-resume-restored-after-activity", preparation)
    h.journeys.push("activity-checkpoint-detaches-another-resume-and-browser-history-restores-original-draft")
    h.healthy(["memory-resume-before-activity", "memory-activity-checkpoint", "memory-resume-restored-after-activity"])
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

test("Atlas 2 preserves memory search through Activity and browser history @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  let completed = false
  try {
    await h.go("memory", { memoryTab: "tasks" }, "backend")
    const documents: string[] = []
    page.on("request", (request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents.push(request.url())
    })
    const memory = h.surface("memory-workspace")
    const search = memory.getByRole("searchbox", { name: "Pesquisar tarefas e checkpoints", exact: true })
    const row = memory.locator(`[data-memory-task="${SYNTHETIC.task}"]`)
    const record = memory.locator(".atk-memory-record")
    const query = "Preservar o contexto"
    const lesson = "Preservar o contexto antes de retomar a implementação."
    await search.fill(query)
    await expect(row).toBeEnabled()
    await expect(row.locator("p")).toHaveText(lesson)
    await row.click()
    await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-1")
    await expect(record.locator("[data-memory-stopped]")).toHaveText("Aguardar revisão do contrato")
    const memoryUrl = page.url()
    await h.capture("memory-search-before-activity", memory)

    await memory.getByRole("button", { name: "Abrir Atividade", exact: true }).click()
    const activity = h.surface("activity-workspace")
    await expect(activity.getByRole("heading", { name: "Atividade", exact: true })).toBeVisible()
    await expect(activity.getByText(SYNTHETIC.delivery, { exact: true })).toBeVisible()
    await expect(memory).not.toBeVisible()

    await page.goBack()
    await expect(page).toHaveURL(memoryUrl)
    await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-1")
    await expect(record.locator("[data-memory-stopped]")).toHaveText("Aguardar revisão do contrato")
    await memory.getByRole("button", { name: "Voltar", exact: true }).click()
    await expect(search, "Returning through Activity must preserve the query that found this checkpoint").toHaveValue(query)
    await expect(row.locator("p")).toHaveText(lesson)
    await expect(row).toBeFocused()
    h.identities({ checkpoint: null, memoryTab: "tasks", scope: SYNTHETIC.scope, target: SYNTHETIC.scope })
    await h.capture("memory-search-returned-from-activity", memory)

    // The recovered result must still open the matching older checkpoint, not the unrelated latest record.
    await row.press("Enter")
    await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-1")
    await expect(record.locator("[data-memory-stopped]")).toHaveText("Aguardar revisão do contrato")
    const selectedUrl = page.url()
    await record.getByRole("button", { name: "Ver registros desta tarefa", exact: true }).click()
    await expect(activity.getByRole("list", { name: "Filtros ativos", exact: true })).toContainText(`Tarefa: ${SYNTHETIC.task}`)
    await expect(activity.locator('[data-native-event="synthetic-checkpoint-1"]')).toBeVisible()
    await expect(activity.locator('[data-native-event="synthetic-checkpoint-2"]')).toBeVisible()
    h.identities({ activityMember: "backend", activityTask: SYNTHETIC.task, show: "memory" })
    await h.capture("memory-related-task-activity", activity)
    await page.goBack()
    await expect(page).toHaveURL(selectedUrl)
    await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-1")
    expect(documents, "Browser Back must restore the SPA route without replacing the document").toEqual([])
    expect(fixture.requests.filter((request) => request.method === "POST")).toEqual([])
    h.journeys.push("memory-search-record-activity-browser-back-task-list-preserves-query-and-matching-checkpoint")
    h.healthy(["memory-search-before-activity", "memory-search-returned-from-activity", "memory-related-task-activity"])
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
