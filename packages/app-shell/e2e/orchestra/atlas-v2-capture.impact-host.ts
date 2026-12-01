import { expect } from "@playwright/test"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import type { CaptureHarness } from "./atlas-v2-capture.helpers"

export async function impactWitnessDiffSource(h: CaptureHarness) {
  await h.go("explore", { surface: "changes", impact: SYNTHETIC.anchor })
  const impact = h.surface("impact-workspace")
  await impact.getByLabel("Base", { exact: true }).fill(SYNTHETIC.base)
  await impact.getByLabel("Destino", { exact: true }).fill(SYNTHETIC.head)
  await impact.getByLabel("Origem da mudança", { exact: true }).fill(SYNTHETIC.scope)
  await impact.getByRole("button", { name: "Comparar revisões", exact: true }).click()
  const objects = impact.getByRole("list", { name: "Objetos incluídos na comparação", exact: true })
  await expect(objects.getByRole("listitem")).toHaveCount(6)
  h.identities({
    comparison: "synthetic-impact-result",
    base: SYNTHETIC.base,
    head: SYNTHETIC.head,
    impactScope: SYNTHETIC.scope,
    target: SYNTHETIC.scope,
    impact: SYNTHETIC.anchor,
  })
  await h.capture("impact", impact)
  const detail = impact.getByRole("complementary", { name: "Motivo e evidência da inclusão", exact: true })
  const object = (path: string) =>
    objects.getByRole("button").filter({
      has: h.page.locator("code").filter({ hasText: new RegExp(`^${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }),
    })
  await object(SYNTHETIC.consumer).click()
  await expect(detail.locator(".ati-witness-revision")).toHaveText(SYNTHETIC.base.slice(0, 12))
  await expect(detail.locator(".ati-path")).toContainText(SYNTHETIC.consumer)
  await expect(detail.locator(".ati-path")).toContainText(SYNTHETIC.anchor)
  await expect(detail.locator(".ati-path")).not.toContainText(SYNTHETIC.component)
  await h.capture("impact-base-path", detail)
  await object(SYNTHETIC.removed).click()
  await expect(detail.locator(".ati-removed")).toBeVisible()
  await expect(detail.locator(".ati-witness-revision")).toHaveText(SYNTHETIC.base.slice(0, 12))
  await detail.getByRole("button", { name: "Diff de código", exact: true }).click()
  await expect(detail.locator("pre")).toContainText("deleted file mode 100644")
  await h.capture("impact-removed-diff", detail)
  await object(SYNTHETIC.anchor).click()
  await detail.getByRole("button", { name: "Diff de código", exact: true }).click()
  await expect(detail.locator("pre")).toContainText("+const scope = route.scope")
  await expect(detail.locator("pre")).not.toContainText("CURRENT SYNTHETIC WORKING-TREE CONTENT")
  await h.capture("impact-change-diff", detail)
  await detail.getByRole("button", { name: "Evidências", exact: true }).click()
  await detail.getByRole("button", { name: "Abrir fonte", exact: true }).click()
  const panel = h.workspace.locator(".atw-inspector")
  await expect(panel.locator("code[data-source-path]")).toHaveText(SYNTHETIC.anchor)
  h.identities({
    sourceRevision: SYNTHETIC.head,
    sourceRead: SYNTHETIC.manifest,
    comparison: "synthetic-impact-result",
  })
  await h.page.goBack()
  await expect(panel).toHaveCount(0)
  await expect(objects.getByRole("listitem")).toHaveCount(6)
  await h.page.goForward()
  await expect(panel.locator("code[data-source-path]")).toHaveText(SYNTHETIC.anchor)
  await h.closePanel()
  const count = h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/impact").length
  expect(count).toBe(1)
  await impact.getByRole("button", { name: "Associar campanha Atlas 2.0", exact: true }).click()
  const intent = impact.locator(".ati-intent")
  await expect(intent).toContainText("Atlas 2.0 · declaração sintética")
  await intent.locator("details.ati-intent-declaration > summary").click()
  await expect(intent).toContainText("sha256-utf8-text-v1")
  await h.capture("impact-declared-intent", impact)
  expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/impact")).toHaveLength(count)
  h.journeys.push("impact-witness-diff-source-history")
}

export async function proposalContextPreview(h: CaptureHarness) {
  await h.go("explore", { surface: "proposals", object: SYNTHETIC.anchor })
  const proposals = h.surface("proposal-workspace")
  await proposals.getByRole("button", { name: /Contexto claro antes da execução · exemplo sintético/ }).click()
  await expect(proposals.getByRole("heading", { level: 1 })).toHaveText(
    "Contexto claro antes da execução · exemplo sintético",
  )
  await h.capture("proposal", proposals)
  await proposals.getByRole("button", { name: "Comparar com código", exact: true }).click()
  await expect(proposals.locator(".atp-mapping")).toHaveAttribute("data-state", "suggested")
  await h.capture("proposal-comparison", proposals)
  const prepare = h.workspace
    .locator(".atw-investigation-bar")
    .getByRole("button", { name: "Preparar contexto", exact: true })
  await prepare.click()
  const preview = h.surface("host-preparation")
  await expect(preview.getByLabel("Agente que receberá o contexto", { exact: true })).toHaveValue("backend")
  await preview.getByRole("button", { name: "Preparar prévia", exact: true }).click()
  await expect(preview.locator(".ath-summary h3")).toHaveText(SYNTHETIC.scope)
  await expect(preview.locator(".ath-prompt pre")).toContainText("Contexto sintético para revisão da interface")
  h.identities({
    object: SYNTHETIC.anchor,
    scope: SYNTHETIC.scope,
    target: SYNTHETIC.scope,
    prepare: SYNTHETIC.scope,
    preparedRead: SYNTHETIC.manifest,
    proposal: SYNTHETIC.proposal,
  })
  await expect(preview.getByRole("button", { name: "Criar sessão com contexto", exact: true })).toBeEnabled()
  expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(0)
  await h.capture("context-preview", preview)
  await h.closePanel()
  await expect(proposals.getByRole("heading", { level: 1 })).toHaveText(
    "Contexto claro antes da execução · exemplo sintético",
  )
  h.identities({ prepare: SYNTHETIC.scope, preparedRead: SYNTHETIC.manifest, object: SYNTHETIC.anchor })
  await h.workspace
    .locator(".atw-investigation-bar")
    .getByRole("button", { name: "Reabrir prévia", exact: true })
    .click()
  await expect(preview.locator(".ath-summary h3")).toHaveText(SYNTHETIC.scope)
  expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
  await h.closePanel()
  h.journeys.push("proposal-context-preview")
}

export async function hostOperationLifetime(h: CaptureHarness) {
  // A controlled network gate proves pending UI state; no delay or simulated elapsed time is involved.
  await h.go("explore", { surface: "map", object: SYNTHETIC.anchor })
  await h.workspace
    .locator(".atw-investigation-bar")
    .getByRole("button", { name: "Preparar contexto", exact: true })
    .click()
  const preview = h.surface("host-preparation")
  await preview.getByRole("button", { name: "Preparar prévia", exact: true }).click()
  const execute = preview.getByRole("button", { name: "Criar sessão com contexto", exact: true })
  await expect(execute).toBeEnabled()
  const hold = h.fixture.holdNext("POST", "/api/atlas/workspace/execute")
  try {
    await execute.click()
    const submitted = await hold.requested
    const input = submitted.body as { operationId: string; preparedDigest: string; start: boolean }
    expect(input.start).toBe(false)
    await expect(h.page).toHaveURL(new RegExp(`hostOperation=${input.operationId}`))
    await expect(preview).toHaveAttribute("aria-busy", "true")
    await expect(preview.getByRole("button", { name: "Confirmando operação…", exact: true })).toBeDisabled()
    await expect(preview.getByRole("button", { name: "Reconciliar operação", exact: true })).toHaveCount(0)
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
    await h.capture("context-operation-pending", preview)
    const preparations = h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare").length
    await h.closePanel()
    await expect(preview).toHaveCount(0)
    h.identities({ hostOperation: input.operationId, prepare: SYNTHETIC.scope, preparedRead: SYNTHETIC.manifest })
    await h.workspace
      .locator(".atw-investigation-bar")
      .getByRole("button", { name: "Reabrir prévia", exact: true })
      .click()
    await expect(preview).toHaveAttribute("aria-busy", "true")
    await expect(preview.getByRole("button", { name: "Confirmando operação…", exact: true })).toBeDisabled()
    await expect(preview.getByRole("button", { name: "Reconciliar operação", exact: true })).toHaveCount(0)
    h.identities({ hostOperation: input.operationId })
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(
      preparations,
    )
    await h.capture("context-operation-reopened-pending", preview)
  } finally {
    hold.release()
  }
  await expect(preview).toHaveAttribute("aria-busy", "false")
  await expect(preview.getByRole("button", { name: "Reconciliar operação", exact: true })).toBeEnabled()
  expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
  await h.go("activity")
  const activity = h.surface("activity-workspace")
  await activity
    .locator('[data-operation-id="synthetic-recorded-operation"]')
    .getByRole("button", { name: "Reconciliar operação", exact: true })
    .click()
  await expect(preview.locator(".ath-prompt pre")).toContainText("SYNTHETIC RECOVERY A:")
  await h.closePanel()
  const second = h.fixture.holdNext("GET", "/api/atlas/workspace/operations/synthetic-recorded-operation-b")
  try {
    await activity
      .locator('[data-operation-id="synthetic-recorded-operation-b"]')
      .getByRole("button", { name: "Reconciliar operação", exact: true })
      .click()
    await second.requested
    h.identities({ hostOperation: "synthetic-recorded-operation-b" })
    await expect(h.workspace.locator(".atw-inspector")).not.toContainText("SYNTHETIC RECOVERY A:")
    await expect(preview).toHaveCount(0)
    await h.capture("context-recovery-pending", h.workspace.locator(".atw-inspector"))
  } finally {
    second.release()
  }
  await expect(preview.locator(".ath-prompt pre")).toContainText("SYNTHETIC RECOVERY B:")
  await expect(preview.locator(".ath-summary h3")).toHaveText(SYNTHETIC.scope)
  await expect(preview).not.toContainText("SYNTHETIC RECOVERY A:")
  h.journeys.push("host-operation-lifetime-and-stale-recovery")
}
