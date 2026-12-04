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
    await memory.getByRole("button", { name: "Retomar deste checkpoint", exact: true }).click()
    await expect(
      h.workspace.locator(".atw-inspector").getByRole("button", { name: "Preparar prévia", exact: true }),
    ).toBeEnabled()
    h.identities({
      checkpoint: "synthetic-checkpoint-1",
      hostKind: "resume",
      resumeMember: "backend",
      resumeTask: SYNTHETIC.task,
      resumeEvent: "synthetic-checkpoint-1",
      resumeSession: "synthetic-session-1",
    })

    await memory.getByRole("button", { name: "Voltar", exact: true }).click()
    await expect(h.workspace.locator(".atw-inspector")).toHaveCount(0)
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
    expect(fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toEqual([])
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
    await memory.getByRole("button", { name: "Retomar deste checkpoint", exact: true }).click()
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
