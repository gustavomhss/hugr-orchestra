import { expect, test } from "@playwright/test"
import { SYNTHETIC, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

test.use({
  viewport: { width: 1440, height: 900 },
  locale: "pt-BR",
  colorScheme: "light",
  contextOptions: { reducedMotion: "reduce" },
})

test("Atlas 2 memory search opens the checkpoint whose content matched @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  let completed = false
  try {
    await h.go("memory", { memoryTab: "tasks" }, "backend")
    const memory = h.surface("memory-workspace")
    const search = memory.getByRole("searchbox", { name: "Pesquisar tarefas e checkpoints", exact: true })
    const row = memory.locator(`[data-memory-task="${SYNTHETIC.task}"]`)
    const record = memory.locator(".atk-memory-record")
    const title = memory.getByRole("heading", { name: SYNTHETIC.task, exact: true })
    const panel = h.workspace.locator(".atw-inspector")
    const preparation = h.surface("host-preparation")
    const stopped = "Aguardar revisão do contrato"
    const lesson = "Preservar o contexto antes de retomar a implementação."

    await search.fill(stopped)
    await expect(row).toBeEnabled()
    await expect(row.locator("p")).toHaveText(stopped)
    await expect(row).not.toContainText("Pronto para revisão visual")
    await row.focus()
    await page.keyboard.press("Enter")
    await expect(title).toBeFocused()
    await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-1")
    await expect(record.locator("[data-memory-stopped]")).toHaveText(stopped)
    h.identities({ checkpoint: "synthetic-checkpoint-1", scope: SYNTHETIC.scope, target: SYNTHETIC.scope })
    await h.capture("memory-search-old-checkpoint", memory)

    await memory.getByRole("button", { name: "Voltar", exact: true }).click()
    await expect(search).toHaveValue(stopped)
    await expect(row).toBeFocused()
    await search.fill("Preservar o contexto")
    await expect(row).toBeEnabled()
    // A lesson match must explain the match, rather than display the unrelated latest stopping point.
    await expect(row.locator("p")).toHaveText(lesson)
    await h.capture("memory-search-lesson-result", memory)
    await row.click()
    await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-1")
    await expect(record.getByText(lesson, { exact: true })).toBeVisible()
    await memory.getByRole("button", { name: "Ver prévia deste checkpoint", exact: true }).click()
    await expect(preparation.getByRole("button", { name: "Preparar prévia", exact: true })).toBeEnabled()
    h.identities({
      checkpoint: "synthetic-checkpoint-1",
      hostKind: "resume",
      resumeMember: "backend",
      resumeTask: SYNTHETIC.task,
      resumeEvent: "synthetic-checkpoint-1",
      resumeSession: "synthetic-session-1",
    })

    const requested = page.waitForRequest(
      (request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/atlas/workspace/prepare",
    )
    await preparation.getByRole("button", { name: "Preparar prévia", exact: true }).click()
    expect((await requested).postDataJSON()).toEqual({
      request: {
        kind: "resume", mode: "origin-bound", member: "backend", taskId: SYNTHETIC.task,
        expectedManifestId: SYNTHETIC.manifest, eventId: "synthetic-checkpoint-1", previousSessionId: "synthetic-session-1",
      },
    })
    await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.task)
    await preparation.locator(".ath-identities summary").click()
    await expect(preparation.locator(".ath-identities").getByText("synthetic-checkpoint-1", { exact: true })).toBeVisible()
    const originalIdentity = await preparation.locator(".ath-identities dl").locator("dt, dd").allTextContents()
    const contextContent = preparation.locator(".ath-prompt > summary", { hasText: /^Contexto a entregar$/ })
    await expect(contextContent.locator("..")).toHaveJSProperty("open", true)
    await expect(preparation.locator(".ath-prompt pre")).toBeVisible()
    const originalPrompt = await preparation.locator(".ath-prompt pre").innerText()
    expect(originalPrompt.trim(), "The reviewed context must not be empty").not.toBe("")
    await contextContent.click()
    await expect(contextContent.locator("..")).toHaveJSProperty("open", false)
    await panel.getByRole("button", { name: "Fechar", exact: true }).click()
    await expect(panel).toHaveCount(0)
    await row.press("Enter")
    await expect(title).toBeFocused()
    h.identities({ resumeEvent: "synthetic-checkpoint-1", preparationOpen: null })

    // The retained desktop row can select the latest checkpoint or a different search match in the same task.
    for (const query of ["", "Pronto para revisão visual"]) {
      await search.fill(query)
      await expect(row.locator("p")).toHaveText("Pronto para revisão visual")
      const originalUrl = page.url()
      await row.press("Enter")
      await expect(title).toBeFocused()
      await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-2")
      await expect(record.locator("[data-memory-stopped]")).toHaveText("Pronto para revisão visual")
      await expect(panel).toHaveCount(0)
      h.identities({
        checkpoint: query ? "synthetic-checkpoint-2" : null,
        prepare: null, preparedRead: null, preparationOpen: null, hostKind: null, hostOperation: null,
        resumeMode: null, resumeMember: null, resumeTask: null, resumeEvent: null, resumeSession: null,
        scope: SYNTHETIC.scope, target: SYNTHETIC.scope,
      })

      // History restores the original draft; reading another checkpoint must not delete or retarget it.
      await page.goBack()
      await expect(page).toHaveURL(originalUrl)
      await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-1")
      h.identities({ resumeEvent: "synthetic-checkpoint-1", resumeSession: "synthetic-session-1", preparationOpen: null })
      // Memory reopens the retained draft through its checkpoint action; it has no global context bar.
      await record.getByRole("button", { name: "Ver prévia deste checkpoint", exact: true }).click()
      await expect(preparation.locator(".ath-target-path")).toHaveText(SYNTHETIC.task)
      h.identities({ resumeEvent: "synthetic-checkpoint-1", resumeSession: "synthetic-session-1", preparationOpen: "1" })
      await preparation.locator(".ath-identities summary").click()
      await expect(preparation.locator(".ath-identities dl").locator("dt, dd")).toHaveText(originalIdentity)
      await expect(preparation.locator(".ath-prompt pre")).toHaveText(originalPrompt)
      await panel.getByRole("button", { name: "Fechar", exact: true }).click()
      await expect(panel).toHaveCount(0)
    }

    await search.fill("Preservar o contexto")
    await memory.getByRole("button", { name: "Voltar", exact: true }).click()
    await expect(panel).toHaveCount(0)
    await expect(search).toHaveValue("Preservar o contexto")
    await expect(row).toBeFocused()
    await search.fill(SYNTHETIC.task)
    await expect(row.locator("p")).toHaveText("Pronto para revisão visual")
    await row.click()
    await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-2")
    await memory.locator('[data-memory-seat="jimmy"]').click()
    await expect(memory.locator('[data-memory-seat="jimmy"]')).toHaveAttribute("aria-pressed", "true")
    await expect(memory.getByRole("button", { name: "Memória por tarefa", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    await expect(search).toHaveValue("")
    await expect(row).toHaveCount(0)
    h.identities({ checkpoint: null, hostKind: null, resumeEvent: null, resumeSession: null })
    expect(fixture.requests.filter((request) => request.method === "POST").map((request) => request.path)).toEqual([
      "/api/atlas/workspace/prepare",
    ])
    h.journeys.push("same-task-row-changes-checkpoint-detaches-resume-and-history-restores-original-draft")
    h.healthy(["memory-search-old-checkpoint", "memory-search-lesson-result"])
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

test("Atlas 2 memory origin identifies its record without offering a directory as a file @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  await page.setViewportSize({ width: 390, height: 900 })
  const fixture = await setupSyntheticAtlas(page, "light")
  const h = createCaptureHarness(page, testInfo, fixture, { width: 390, height: 900, theme: "light" })
  let completed = false
  try {
    await h.go("memory", { checkpoint: "synthetic-checkpoint-1" }, `backend/task/${SYNTHETIC.task}`)
    const memory = h.surface("memory-workspace")
    const record = memory.locator(".atk-memory-record")
    const origin = record.locator(".atk-record-origin")
    await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-1")
    await origin.locator(":scope > summary").click()
    const collection = origin.locator('[data-memory-origin-field="locator"]')
    await expect(collection.locator("[data-path-name]")).toHaveText("task")
    const collectionDetails = collection.locator(".atk-origin-identity")
    const collectionSummary = collectionDetails.locator(":scope > summary")
    await expect(collectionDetails).toHaveJSProperty("open", false)
    await collectionSummary.focus()
    await collectionSummary.press("Enter")
    await expect(collectionDetails).toHaveJSProperty("open", true)
    await expect(origin.getByText(".atlas/members/backend/memory/task/", { exact: true })).toBeVisible()
    await expect(origin.getByRole("button", { name: "Abrir fonte", exact: true })).toHaveCount(0)
    await expect(origin.getByRole("button", { name: "Ler arquivo atual", exact: true })).toHaveCount(0)
    for (const [field, value] of Object.entries({
      member: "backend",
      task: SYNTHETIC.task,
      event: "synthetic-checkpoint-1",
      manifest: SYNTHETIC.manifest,
      digest: "synthetic-memory",
      reference: SYNTHETIC.anchor,
      locator: ".atlas/members/backend/memory/task/",
    }))
      await expect(origin.locator(`[data-memory-origin-field="${field}"] code`)).toHaveText(value)
    await expect(
      origin.getByText(
        "Este caminho localiza a coleção do agente. Esta leitura não identifica o arquivo deste checkpoint.",
        { exact: true },
      ),
    ).toBeVisible()
    await collectionSummary.focus()
    await collectionSummary.press("Enter")
    await expect(collectionDetails).toHaveJSProperty("open", false)
    h.identities({
      checkpoint: "synthetic-checkpoint-1",
      source: null,
      sourcePath: null,
      scope: SYNTHETIC.scope,
      target: SYNTHETIC.scope,
    })
    await h.capture("memory-record-origin", origin)
    await origin.locator(":scope > summary").click()
    await expect(origin).toHaveJSProperty("open", false)
    await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-1")
    await memory.getByRole("button", { name: "Ver prévia deste checkpoint", exact: true }).click()
    await expect(
      h.workspace.locator(".atw-inspector").getByRole("button", { name: "Preparar prévia", exact: true }),
    ).toBeEnabled()
    h.identities({
      resumeMember: "backend",
      resumeTask: SYNTHETIC.task,
      resumeEvent: "synthetic-checkpoint-1",
      resumeSession: "synthetic-session-1",
    })
    expect(fixture.files).toEqual([])
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
    h.healthy(["memory-record-origin"])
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

for (const width of [1440, 390])
  test(`Atlas 2 memory offers a scoped continuation and preserves task reading at ${width}px @production-channel`, async ({ page }, testInfo) => {
    if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
    expect(testInfo.config.metadata.bundle).toBe("production")
    await page.setViewportSize({ width, height: 900 })
    const fixture = await setupSyntheticAtlas(page, "light")
    const h = createCaptureHarness(page, testInfo, fixture, { width, height: 900, theme: "light" })
    let completed = false
    try {
      await h.go("memory", { memoryTab: "tasks" }, "jimmy")
      const memory = h.surface("memory-workspace")
      const member = memory.locator('[data-memory-seat="jimmy"]')
      await expect(member).toHaveAttribute("aria-pressed", "true")
      const name = await member.locator("strong").innerText()
      const agentToggle = memory.locator("[data-atlas-memory-agent-toggle]")
      if (width === 390) {
        await expect(agentToggle).toBeVisible()
        await expect(agentToggle).toContainText(name)
        await expect(agentToggle).toHaveAttribute("aria-expanded", "false")
        await expect(member).toBeHidden()
        await expect(memory.getByRole("button", { name: "Memória por tarefa", exact: true })).toBeInViewport({ ratio: 1 })
      }
      await expect(memory.getByRole("heading", { name: `Nenhum checkpoint de tarefa de ${name}`, exact: true })).toBeVisible()
      const project = memory.getByRole("button", { name: "Memória do projeto", exact: true })
      const openProject = memory.getByRole("button", { name: "Ver memória do projeto", exact: true })
      await expect(openProject).toBeEnabled()
      await h.capture("memory-empty-continuation", memory)
      await openProject.click()
      await expect(project).toHaveAttribute("aria-pressed", "true")
      await expect(project).toBeFocused()
      await expect(memory.getByText(SYNTHETIC.otherProjectRule, { exact: true })).toBeVisible()
      await expect(memory.getByText(SYNTHETIC.projectRule, { exact: true })).toHaveCount(0)
      h.identities({ checkpoint: null, memoryTab: null, scope: SYNTHETIC.scope, target: SYNTHETIC.scope })

      if (width === 390) {
        const originalUrl = page.url()
        await agentToggle.focus()
        await page.keyboard.press("Enter")
        await expect(agentToggle).toHaveAttribute("aria-expanded", "true")
        await expect(memory.locator('[data-memory-seat="backend"]')).toBeVisible()
        await expect(page).toHaveURL(originalUrl)
      }
      await memory.locator('[data-memory-seat="backend"]').click()
      if (width === 390) {
        await expect(agentToggle).toHaveAttribute("aria-expanded", "false")
        await expect(agentToggle).toContainText("Backend")
        await expect(agentToggle).toBeFocused()
        await expect(member).toBeHidden()
        h.identities({ scope: SYNTHETIC.scope, target: SYNTHETIC.scope, checkpoint: null, memoryTab: null })
      }
      await memory.getByRole("button", { name: "Memória por tarefa", exact: true }).click()
      const search = memory.getByRole("searchbox", { name: "Pesquisar tarefas e checkpoints", exact: true })
      const row = memory.locator(`[data-memory-task="${SYNTHETIC.task}"]`)
      await search.fill("synthetic-no-matching-checkpoint")
      await expect(row).toHaveCount(0)
      await memory.getByRole("button", { name: "Limpar busca", exact: true }).click()
      await expect(search).toHaveValue("")
      await expect(search).toBeFocused()
      await expect(row).toBeEnabled()

      const query = "Preservar o contexto"
      await search.fill(query)
      await expect(row.locator("p")).toHaveText("Preservar o contexto antes de retomar a implementação.")
      await row.press("Enter")
      const record = memory.getByRole("article", { name: SYNTHETIC.task, exact: true })
      await expect(record).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-1")
      await expect(record.getByRole("heading", { name: SYNTHETIC.task, exact: true })).toBeFocused()
      await expect(record.locator("[data-memory-stopped]")).toHaveText("Aguardar revisão do contrato")
      await expect(record.getByRole("button", { name: "Ver prévia deste checkpoint", exact: true })).toBeEnabled()
      if (width === 390) {
        await expect(row).toBeHidden()
        await expect(search).toBeHidden()
        await expect(agentToggle).toContainText("Backend")
        await expect(agentToggle).toHaveAttribute("aria-expanded", "false")
        await expect(record.locator("[data-memory-stopped]")).toBeInViewport({ ratio: 1 })
        const previewAction = record.getByRole("button", { name: "Ver prévia deste checkpoint", exact: true })
        await h.firstReading("memory-checkpoint", previewAction)
        await expect(previewAction).toBeInViewport({ ratio: 1 })
        await testInfo.attach("Memory first reading viewport", {
          body: JSON.stringify({
            stopped: await record.locator("[data-memory-stopped]").boundingBox(),
            action: await previewAction.boundingBox(),
            scrollTop: await page.locator(".atlas-main.atw-main").evaluate((element) => element.scrollTop),
            viewport: page.viewportSize(),
          }, null, 2),
          contentType: "application/json",
        })
      }
      if (width === 1440) {
        await expect(row).toBeVisible()
        await expect(search).toBeVisible()
        await expect(row).toHaveAttribute("aria-current", "page")
      }
      await h.capture("memory-reader-refined", record)
      const returnQuery = width === 1440 ? "synthetic-no-matching-checkpoint" : query
      if (width === 1440) {
        await search.fill(returnQuery)
        await expect(row).toHaveCount(0)
      }
      await memory.getByRole("button", { name: "Voltar", exact: true }).click()
      await expect(search).toHaveValue(returnQuery)
      await expect(width === 1440 ? search : row).toBeFocused()
      await expect(record).toHaveCount(0)
      h.identities({ checkpoint: null, memoryTab: "tasks", scope: SYNTHETIC.scope, target: SYNTHETIC.scope })
      await h.capture("memory-list-returned", memory)
      expect(fixture.requests.filter((request) => request.method === "POST")).toEqual([])
      h.journeys.push("memory-empty-project-continuation-search-clear-selected-reader-and-return-preserve-agent-and-query")
      h.healthy(["memory-empty-continuation", "memory-reader-refined", "memory-list-returned"])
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

test("Atlas 2 shows multiline instructions as one recorded entry with a labelled scope @production-channel", async ({ page }, testInfo) => {
  if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
  expect(testInfo.config.metadata.bundle).toBe("production")
  const fixture = await setupSyntheticAtlas(page, "light")
  const text = [
    "1. Check the source. [Source: AGENTS.md:8]",
    "2. Preserve  double spaces.",
    "3. Keep <code> literal.",
    "4. Preserve the original wording.",
    "5. Review the result.",
  ].join("\n")
  fixture.setSnapshot({
    ...syntheticSnapshot,
    memory: {
      ...syntheticSnapshot.memory,
      backend: syntheticSnapshot.memory.backend.map((record) =>
        record.kind === "project" ? { ...record, text, scope: "*" } : record,
      ),
    },
  })
  const h = createCaptureHarness(page, testInfo, fixture, { width: 1440, height: 900, theme: "light" })
  let completed = false
  try {
    await h.go("memory", {}, "backend")
    const project = h.surface("memory-workspace").locator(".atk-project-rules")
    await expect(project.getByText("Registros: 1", { exact: true })).toBeVisible()
    const rule = project.locator(".atk-memory-rule")
    await expect(rule).toHaveCount(1)
    await expect(rule.locator("p")).toHaveJSProperty("innerText", text)
    await expect(rule.locator(".atk-rule-scope")).toContainText("Escopo registrado")
    await expect(rule.locator(".atk-rule-scope code")).toHaveText("*")
    await h.capture("memory-record-lines", project)
    h.healthy(["memory-record-lines"])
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
