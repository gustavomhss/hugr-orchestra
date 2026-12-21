import { readFile } from "node:fs/promises"
import { expect } from "@playwright/test"
import { Schema } from "effect"
import { AtlasFlowDocument, AtlasProposalDocument } from "@orchestra/schema/atlas-narrative"
import { AtlasWorkspaceLabel } from "@orchestra/schema/atlas-workspace"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import type { CaptureHarness } from "./atlas-v2-capture.helpers"

// Focused user behavior over explicit synthetic transport. Native effects are
// qualified separately; these captures must retain the harness provenance.
export async function promotionMixedReceipt(h: CaptureHarness) {
  await h.go("review", { tab: "mined" })
  const review = h.surface("review-workspace")
  await expect(review.locator('[data-fact-key="synthetic-candidate"]')).toBeVisible()
  await expect(review.locator('[data-fact-key="synthetic-candidate-refused"]')).toBeVisible()
  const before = h.fixture.requests.filter((request) => request.path === "/api/atlas/promote").length
  await review.getByRole("button", { name: "Revisar lote", exact: true }).click()
  const preview = h.page.getByRole("dialog", { name: "Revisar aceitação de candidatos", exact: true })
  await expect(preview.locator(".atk-batch-preview > div")).toHaveCount(2)
  expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/promote")).toHaveLength(before)
  await preview.getByRole("button", { name: "Validar e aceitar candidatos", exact: true }).click()
  const receipt = h.page.getByRole("dialog", { name: "1 fato novo aceito", exact: true })
  await expect(receipt.getByText("1 sugestão foi recusada.", { exact: true })).toBeVisible()
  await expect(receipt.locator(".at-result-row.good b")).toHaveText("1")
  await receipt.locator(".at-result-group > summary").click()
  await expect(
    receipt.getByRole("button", { name: "A fonte deve ser revista antes da aceitação.", exact: true }),
  ).toBeVisible()
  await expect(receipt.locator(".at-result-group > summary")).toContainText("O código mudou desde então")
  await h.capture("review-mixed-receipt", receipt)
  const writes = h.fixture.requests.filter((request) => request.path === "/api/atlas/promote")
  expect(writes).toHaveLength(before + 1)
  expect(writes.at(-1)?.body).toMatchObject({ nodeKeys: ["synthetic-candidate", "synthetic-candidate-refused"] })
  await receipt.getByRole("button", { name: "Concluído", exact: true }).click()
  await expect(receipt).toHaveCount(0)
  await expect(review.locator(".atk-notice")).toContainText("admitidos: 1 · recusados: 1")
  await expect(review.locator('[data-fact-key="synthetic-candidate"]')).toHaveCount(0)
  await expect(review.locator('[data-fact-key="synthetic-candidate-refused"]')).toBeVisible()
  h.journeys.push("review-mixed-promotion-receipt")
}

export async function proposalAcceptanceSave(h: CaptureHarness) {
  const original = JSON.stringify(h.fixture.artifacts.get(SYNTHETIC.proposal))
  await h.go("explore", {
    surface: "proposals",
    proposal: SYNTHETIC.proposal,
    element: "navigation",
    dataContext: "compare",
  })
  const proposals = h.surface("proposal-workspace")
  const mapping = proposals.locator(".atp-mapping")
  await expect(mapping).toHaveAttribute("data-state", "suggested")
  await mapping.getByRole("button", { name: "Abrir fonte", exact: true }).click()
  const panel = h.workspace.locator(".atw-inspector")
  await expect(panel.locator("code[data-source-path]")).toHaveText(SYNTHETIC.anchor)
  h.identities({ proposal: SYNTHETIC.proposal, sourceRead: SYNTHETIC.manifest, sourceRevision: SYNTHETIC.head })
  await panel.getByRole("button", { name: "Ler arquivo atual", exact: true }).click()
  await expect(panel.locator("pre.atw-code")).toContainText("CURRENT SYNTHETIC WORKING-TREE CONTENT")
  await h.closePanel()
  await mapping.getByRole("button", { name: "Revisar correspondência", exact: true }).click()
  const review = h.page.getByRole("dialog", { name: "Revisar a evidência de implementação", exact: true })
  const accept = review.getByRole("button", { name: "Aceitar correspondência", exact: true })
  await expect(accept).toBeDisabled()
  await review.getByLabel("Revisado por", { exact: true }).fill("synthetic-human-reviewer")
  const reason = "Revisei a referência indicada e registrei este aceite manual da fixture, sem alegar prova nativa."
  await review.getByLabel("O que na fonte satisfaz estes critérios?", { exact: true }).fill(reason)
  await expect(accept).toBeDisabled()
  await review.getByRole("checkbox", { name: "Escopo, objeto e alvo permanecem independentes.", exact: true }).check()
  await expect(accept).toBeEnabled()
  await expect(review).toContainText("declaração de revisão")
  await h.capture("proposal-manual-review", review)
  await accept.click()
  await expect(review).toHaveCount(0)
  await expect(mapping).toHaveAttribute("data-state", "accepted")
  await expect(mapping).toContainText("synthetic-human-reviewer")
  await expect(mapping).toContainText(reason)
  await expect(proposals.locator(".atp-review-note")).not.toContainText("orchestra.atlas.")
  expect(JSON.stringify(h.fixture.artifacts.get(SYNTHETIC.proposal))).toBe(original)
  await proposals.getByRole("button", { name: "Salvar proposta", exact: true }).click()
  const save = h.page.getByRole("dialog", { name: "Salvar proposta", exact: true })
  await save.getByLabel("Título", { exact: true }).fill("Correspondência revisada · exemplo sintético")
  await save.getByRole("button", { name: "Salvar proposta", exact: true }).click()
  await expect(save).toHaveCount(0)
  await expect(h.page).toHaveURL(/proposal=synthetic-saved-/)
  const id = new URL(h.page.url()).searchParams.get("proposal")
  if (!id) throw new Error("Saved proposal identity is missing")
  const artifact = h.fixture.artifacts.get(id)
  expect(artifact?.kind).toBe("proposal")
  const document = Schema.decodeUnknownSync(AtlasProposalDocument)(artifact?.payload)
  expect(document.mappings[0]).toMatchObject({
    state: "accepted",
    actor: "synthetic-human-reviewer",
    evidence: reason,
    criteria: ["identity"],
    objectId: SYNTHETIC.anchor,
    sourceRef: `synthetic-source:${SYNTHETIC.anchor}`,
    manifestId: SYNTHETIC.manifest,
  })
  expect(document.mappings[0].acceptedAt).toBeTruthy()
  expect(document.origin.id).toBe("synthetic-proposal-origin")
  expect(document.manifests.map((manifest) => manifest.manifestId)).toContain(SYNTHETIC.manifest)
  const writes = h.fixture.requests.filter(
    (request) => request.method === "POST" && request.path === "/api/atlas/workspace/artifacts",
  ).length
  await h.ready()
  await h.go("explore", { surface: "proposals", proposal: id, element: "navigation", dataContext: "compare" })
  await expect(mapping).toHaveAttribute("data-state", "accepted")
  await expect(mapping).toContainText("synthetic-human-reviewer")
  await expect(mapping).toContainText(reason)
  expect(
    h.fixture.requests.filter(
      (request) => request.method === "POST" && request.path === "/api/atlas/workspace/artifacts",
    ),
  ).toHaveLength(writes)
  expect(JSON.stringify(h.fixture.artifacts.get(SYNTHETIC.proposal))).toBe(original)
  h.identities({ proposal: id, element: "navigation", dataContext: "compare" })
  await h.capture("proposal-review-restored", proposals)
  h.journeys.push("proposal-inspect-accept-save-reopen")
}

// Call immediately after queryPlanResultSave: this extends that same investigation.
export async function queryArtifactLifecycle(h: CaptureHarness) {
  const originalId = new URL(h.page.url()).searchParams.get("saved")
  if (!originalId) throw new Error("The query artifact extension requires the saved investigation journey")
  const original = h.fixture.artifacts.get(originalId)
  if (!original || original.kind !== "investigation") throw new Error("Missing original investigation")
  const originalBytes = JSON.stringify(original)
  const query = h.surface("queries-workspace")
  await query.getByRole("button", { name: "Investigações salvas", exact: true }).click()
  const row = query.locator(".atq-saved-row").filter({ hasText: "Navegação preservada · leitura sintética" })
  await row.getByRole("button", { name: "Renomear Navegação preservada · leitura sintética", exact: true }).click()
  const rename = h.page.getByRole("dialog", { name: "Renomear", exact: true })
  const title = "Investigação com histórico preservado"
  await rename.getByLabel("Título", { exact: true }).fill(title)
  h.fixture.renameExternally(originalId, "Rótulo alterado por outro revisor")
  h.expectConsoleError("Atlas investigation label update refused conflict")
  await rename.getByRole("button", { name: "Renomear", exact: true }).click()
  await expect(rename.getByRole("alert")).toContainText("A coleção mudou durante a edição")
  await expect(rename.getByLabel("Título", { exact: true })).toHaveValue(title)
  await expect(rename.getByRole("button", { name: "Renomear", exact: true })).toBeDisabled()
  expect(JSON.stringify(h.fixture.artifacts.get(originalId))).toBe(originalBytes)
  await h.capture("query-rename-conflict", rename)
  await rename.getByRole("button", { name: "Recarregar rótulo atual", exact: true }).click()
  await expect(rename).toContainText("Rótulo salvo atual: Rótulo alterado por outro revisor")
  await expect(rename.getByLabel("Título", { exact: true })).toHaveValue(title)
  await rename.getByRole("button", { name: "Renomear", exact: true }).click()
  await expect(rename).toHaveCount(0)
  const labels = h.fixture.requests.filter(
    (request) => request.method === "PUT" && request.path === `/api/atlas/workspace/artifacts/${originalId}/label`,
  )
  expect(labels).toHaveLength(2)
  expect(labels[0].body).toMatchObject({ title })
  expect(labels[1].body).toMatchObject({ title })
  expect(Schema.decodeUnknownSync(AtlasWorkspaceLabel)(labels[1].body).expectedRevision).toBeGreaterThan(
    Schema.decodeUnknownSync(AtlasWorkspaceLabel)(labels[0].body).expectedRevision,
  )
  expect(h.fixture.entries.find((entry) => entry.artifactId === originalId)?.title).toBe(title)
  expect(JSON.stringify(h.fixture.artifacts.get(originalId))).toBe(originalBytes)
  await query.locator("button.atq-saved-entry").filter({ hasText: title }).click()
  await expect(query.locator(".atv-answer")).toHaveAttribute("data-result-scope", SYNTHETIC.scope)
  const before = h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/query").length
  await query.getByRole("button", { name: "Reexecutar e salvar nova versão", exact: true }).click()
  await expect.poll(() => new URL(h.page.url()).searchParams.get("saved")).not.toBe(originalId)
  await expect(query.getByRole("button", { name: "Investigação salva", exact: true })).toBeDisabled()
  const nextId = new URL(h.page.url()).searchParams.get("saved")
  if (!nextId) throw new Error("The linked execution was not saved")
  const next = h.fixture.artifacts.get(nextId)
  expect(next?.kind).toBe("investigation")
  expect(next?.payload).toMatchObject({
    schemaVersion: 2,
    previous: { artifactId: originalId, executionId: original.provenance.executionId, manifestId: SYNTHETIC.manifest },
  })
  expect(next?.provenance.executionId).not.toBe(original.provenance.executionId)
  expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/query")).toHaveLength(before + 1)
  await expect(query.locator(".atq-lineage")).toContainText(original.provenance.executionId)
  expect(JSON.stringify(h.fixture.artifacts.get(originalId))).toBe(originalBytes)
  await h.capture("query-linked-rerun", query)
  const download = h.page.waitForEvent("download")
  await query.getByRole("button", { name: "Exportar JSON", exact: true }).click()
  const path = await (await download).path()
  if (!path) throw new Error("Investigation export did not produce a file")
  const exported = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json))(await readFile(path, "utf8"))
  expect(exported).toMatchObject({
    schemaVersion: 2,
    previous: { artifactId: originalId, executionId: original.provenance.executionId },
  })
  await query.getByRole("button", { name: "Salvar como fluxo explicativo", exact: true }).click()
  const save = h.page.getByRole("dialog", { name: "Salvar como fluxo explicativo", exact: true })
  await save.getByLabel("Título", { exact: true }).fill("Explicar a investigação preservada")
  await expect(save).toContainText(SYNTHETIC.manifest)
  await save.getByRole("button", { name: "Salvar como fluxo explicativo", exact: true }).click()
  await expect(save).toHaveCount(0)
  await expect(h.page).toHaveURL(/surface=flows/)
  const flowId = new URL(h.page.url()).searchParams.get("flow")
  if (!flowId) throw new Error("Saved explanatory flow identity is missing")
  const flow = Schema.decodeUnknownSync(AtlasFlowDocument)(h.fixture.artifacts.get(flowId)?.payload)
  expect(flow.classification).toBe("explanatory")
  expect(flow.origin.investigationId).toBe(nextId)
  expect(flow.manifest.manifestId).toBe(SYNTHETIC.manifest)
  expect(flow.evidenceRefs).toEqual([])
  expect(flow.sources.some((source) => source.id === `investigation:${nextId}`)).toBe(true)
  const flows = h.surface("flow-workspace")
  await expect(flows.getByRole("heading", { name: "Explicar a investigação preservada", exact: true })).toBeVisible()
  await h.capture("query-saved-as-explanation", flows)
  await flows.getByRole("button", { name: "Abrir investigação vinculada", exact: true }).click()
  await expect(query.locator(".atq-lineage")).toContainText(original.provenance.executionId)
  h.identities({ saved: nextId, execution: null, collection: null })
  await query.getByRole("button", { name: "Abrir resultado anterior", exact: true }).click()
  await expect(h.page).toHaveURL(new RegExp(`saved=${originalId}`))
  await expect(query.locator(".atv-answer")).toHaveAttribute("data-result-scope", SYNTHETIC.scope)
  expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/query")).toHaveLength(before + 1)
  expect(JSON.stringify(h.fixture.artifacts.get(originalId))).toBe(originalBytes)
  h.journeys.push("query-label-conflict-linked-rerun-flow")
}
