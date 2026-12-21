import { expect } from "@playwright/test"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { SYNTHETIC_IMPACT_HISTORY } from "./atlas-v2-synthetic.impact"
import type { CaptureHarness } from "./atlas-v2-capture.helpers"

export async function impactWitnessDiffSource(h: CaptureHarness) {
  await h.go("explore", { surface: "changes", impact: SYNTHETIC.anchor })
  const impact = h.surface("impact-workspace")
  await impact.getByLabel("Base", { exact: true }).fill(SYNTHETIC.base)
  await impact.getByLabel("Destino", { exact: true }).fill(SYNTHETIC.head)
  await impact.getByLabel("Origem da mudança", { exact: true }).fill(SYNTHETIC.scope)
  await expect(impact.locator("[data-impact-scope-summary] [data-path-name]")).toHaveText("atlas")
  await expect(impact.locator("[data-impact-scope-summary] [data-path-parent]")).toHaveText("Pasta pai: chapters")
  await impact.getByRole("button", { name: "Comparar revisões", exact: true }).click()
  const objects = impact.getByRole("list", { name: "Objetos incluídos na comparação", exact: true })
  await expect(objects.getByRole("listitem")).toHaveCount(6)
  await expect(impact.locator("[data-atlas-impact-coverage]")).toContainText("Cobertura parcial")
  await expect(impact.locator("[data-atlas-impact-coverage]")).toContainText("Estes totais não determinam o impacto completo.")
  await impact.locator(".ati-input-identities > summary").press("Enter")
  await expect(impact.locator(".ati-input-identities")).toContainText(SYNTHETIC.base)
  await expect(impact.locator(".ati-input-identities")).toContainText(SYNTHETIC.head)
  await expect(impact.locator(".ati-input-identities")).toContainText(SYNTHETIC.scope)
  await h.page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  await impact.locator(".ati-input-identities").getByRole("button", { name: "Copiar Origem da mudança", exact: true }).focus()
  await h.page.keyboard.press("Enter")
  await expect.poll(() => h.page.evaluate(() => navigator.clipboard.readText())).toBe(SYNTHETIC.scope)
  await impact.locator(".ati-input-identities > summary").press("Enter")
  // Editable aliases belong to a proposed comparison; the captured result keeps its full revision.
  await impact.getByLabel("Destino", { exact: true }).fill("HEAD")
  await impact.locator(".ati-captured-identities > summary").focus()
  await impact.locator(".ati-captured-identities > summary").press("Enter")
  await expect(impact.locator(".ati-captured-identities code")).toHaveText([SYNTHETIC.base, SYNTHETIC.head])
  await impact.locator(".ati-captured-identities").getByRole("button", { name: "Copiar Destino", exact: true }).focus()
  await h.page.keyboard.press("Enter")
  await expect.poll(() => h.page.evaluate(() => navigator.clipboard.readText())).toBe(SYNTHETIC.head)
  await expect(impact.getByLabel("Destino", { exact: true })).toHaveValue("HEAD")
  await impact.locator(".ati-captured-identities > summary").press("Enter")
  await impact.locator("details.ati-coverage > summary").press("Enter")
  await expect(impact.locator("details.ati-coverage").getByText(SYNTHETIC.head, { exact: true })).toBeVisible()
  await impact.locator("details.ati-coverage > summary").press("Enter")
  await impact.getByLabel("Destino", { exact: true }).fill(SYNTHETIC.head)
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
  await impactHistoricalEvidence(h)
  h.journeys.push("impact-witness-diff-source-history")
}

async function impactHistoricalEvidence(h: CaptureHarness) {
  const comparisons = h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/impact").length
  const impact = h.surface("impact-workspace")
  const history = impact.getByRole("region", { name: "Evidência histórica", exact: true })
  const orientationRead = history.locator('[data-impact-layer="orientation"]')
  const contextRead = history.locator('[data-impact-layer="context"]')
  const openReadings = async () => {
    for (const reading of [orientationRead, contextRead]) {
      if ((await reading.getAttribute("open")) === null) await reading.locator(":scope > summary").click()
    }
  }
  await expect(orientationRead).toHaveAttribute("data-read-state", "unreported")
  await expect(contextRead).toHaveAttribute("data-read-state", "unreported")
  await openReadings()
  await expect(
    history.getByText(
      "Esta comparação não registra esta leitura histórica. A ausência desses campos não comprova um histórico vazio.",
      { exact: true },
    ),
  ).toHaveCount(2)
  await expect(history).not.toContainText("A enumeração registrada foi concluída")
  await h.capture("impact-history-unreported", history)
  await orientationRead.locator(":scope > summary").click()
  await contextRead.locator(":scope > summary").click()

  const compare = async (scenario: Parameters<typeof h.fixture.setImpactHistory>[0]) => {
    h.fixture.setImpactHistory(scenario)
    await impact.getByRole("button", { name: "Comparar revisões", exact: true }).click()
    await expect(h.page).toHaveURL(new RegExp(`comparison=synthetic-impact-${scenario}(?:&|$)`))
  }
  const objects = impact.getByRole("list", { name: "Objetos incluídos na comparação", exact: true })
  const detail = impact.getByRole("complementary", { name: "Motivo e evidência da inclusão", exact: true })
  const object = (id: string) =>
    objects.getByRole("button").filter({
      has: h.page.locator("code").filter({ hasText: new RegExp(`^${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }),
    })
  const writes = h.fixture.requests.filter(
    (request) =>
      request.method === "POST" &&
      ["/api/atlas/workspace/prepare", "/api/atlas/workspace/execute"].includes(request.path),
  ).length
  const fileReads = h.fixture.files.length
  await compare("recorded")
  await expect(objects.getByRole("listitem")).toHaveCount(10)
  await impact.getByLabel("Encontrar um objeto afetado", { exact: true }).fill(SYNTHETIC_IMPACT_HISTORY.nativeOwn)
  await expect(objects.getByRole("listitem")).toHaveCount(1)
  await expect(object(SYNTHETIC_IMPACT_HISTORY.own)).toBeVisible()
  await impact.getByLabel("Encontrar um objeto afetado", { exact: true }).fill("")
  await expect(objects.getByRole("listitem")).toHaveCount(10)
  await impact.getByLabel("Motivo da inclusão", { exact: true }).selectOption("orientation-composition")
  await expect(objects.getByRole("listitem")).toHaveCount(3)
  await impact.getByLabel("Motivo da inclusão", { exact: true }).selectOption("all")
  await object(SYNTHETIC_IMPACT_HISTORY.own).click()
  const own = detail.locator(`[data-impact-orientation="${SYNTHETIC_IMPACT_HISTORY.own}"]`)
  await expect(own.locator(".ati-record-status")).toHaveText("Verificado")
  const ownIdentity = own.locator("[data-impact-record-identity]")
  await expect(ownIdentity).toHaveJSProperty("open", false)
  await expect(own.locator(".ati-artifact-summaries [data-path-name]")).toBeVisible()
  await h.capture("impact-orientation", own)
  await ownIdentity.locator(":scope > summary").focus()
  await ownIdentity.locator(":scope > summary").press("Enter")
  await expect(
    ownIdentity.getByText(SYNTHETIC_IMPACT_HISTORY.ownVersion, { exact: true }),
  ).toBeVisible()
  await expect(own.getByText(SYNTHETIC_IMPACT_HISTORY.nativeRevision, { exact: true })).toBeVisible()
  await expect(own.getByText(SYNTHETIC.head, { exact: true })).toBeVisible()
  await ownIdentity.getByRole("button", { name: "Copiar Digest da versão registrada", exact: true }).focus()
  await h.page.keyboard.press("Enter")
  await expect.poll(() => h.page.evaluate(() => navigator.clipboard.readText())).toBe(SYNTHETIC_IMPACT_HISTORY.ownVersion)
  await ownIdentity.locator(":scope > summary").press("Enter")
  await expect(detail.getByRole("button", { name: "Diff de código", exact: true })).toHaveCount(0)
  await own.getByText("Artefatos registrados", { exact: true }).click()
  await own
    .getByRole("button", { name: `Inspecionar artefato: ${SYNTHETIC_IMPACT_HISTORY.ownArtifact}`, exact: true })
    .click()
  const panel = h.workspace.locator(".atw-inspector")
  await expect(panel.locator("code[data-source-path]")).toHaveText(SYNTHETIC_IMPACT_HISTORY.ownArtifact)
  h.identities({
    sourceRevision: SYNTHETIC.head,
    sourceRead: SYNTHETIC.manifest,
    sourceKind: "ownership",
    comparison: "synthetic-impact-recorded",
  })
  await h.capture("impact-orientation-source", panel)
  await h.closePanel()

  await object(SYNTHETIC_IMPACT_HISTORY.memory).click()
  await expect(detail.locator(".ati-record-status")).toHaveText("Interpretado")
  await expect(detail).toContainText("Isso, por si só, não verifica seu conteúdo nem suas fontes.")
  await object(SYNTHETIC_IMPACT_HISTORY.hold).click()
  await expect(detail.locator(".ati-record-status")).toHaveText("Retido")
  await expect(detail.locator(".ati-witness-revision")).toHaveText(SYNTHETIC.base.slice(0, 12))
  await expect(detail).toContainText("retido por invalidação ou desatualização")

  await impact.getByLabel("Motivo da inclusão", { exact: true }).selectOption("context-delivery")
  await expect(objects.getByRole("listitem")).toHaveCount(1)
  await object(SYNTHETIC_IMPACT_HISTORY.session).click()
  const delivery = detail.locator(`[data-impact-delivery="${SYNTHETIC_IMPACT_HISTORY.delivery}"]`)
  await expect(delivery.locator(".ati-record-status")).toHaveText("Entrega registrada")
  await expect(delivery).toContainText("Ele não comprova que o modelo o executou.")
  await expect(delivery).toContainText("Início solicitado para a sessão")
  const deliveryIdentity = delivery.locator("[data-impact-delivery-identity]")
  await expect(deliveryIdentity).toHaveJSProperty("open", false)
  await expect(delivery.locator(":scope > .ati-record-fields")).toContainText("backend")
  await h.capture("impact-delivery", delivery)
  await deliveryIdentity.locator(":scope > summary").focus()
  await deliveryIdentity.locator(":scope > summary").press("Enter")
  await expect(delivery.getByText(SYNTHETIC_IMPACT_HISTORY.preparedDigest, { exact: true })).toBeVisible()
  await deliveryIdentity.getByRole("button", { name: "Copiar Digest do conteúdo preparado", exact: true }).focus()
  await h.page.keyboard.press("Enter")
  await expect.poll(() => h.page.evaluate(() => navigator.clipboard.readText())).toBe(SYNTHETIC_IMPACT_HISTORY.preparedDigest)
  await deliveryIdentity.locator(":scope > summary").press("Enter")
  await expect(detail.getByRole("button", { name: "Diff de código", exact: true })).toHaveCount(0)
  await delivery.getByText("Leituras de origem", { exact: true }).click()
  await expect(delivery.getByText(SYNTHETIC_IMPACT_HISTORY.originalManifest, { exact: true })).toBeVisible()
  await expect(
    delivery.getByRole("button", {
      name: `Inspecionar leitura: ${SYNTHETIC_IMPACT_HISTORY.originalManifest}`,
      exact: true,
    }),
  ).toHaveCount(0)
  await delivery
    .getByRole("button", { name: `Inspecionar leitura: ${SYNTHETIC_IMPACT_HISTORY.hostManifest}`, exact: true })
    .click()
  await expect(panel.locator("code[data-source-path]")).toHaveCount(0)
  await panel.locator(".atw-source-identity > summary").click()
  await expect(panel.locator("pre.atw-code")).toContainText('"host":')
  await expect(panel.locator("pre.atw-code")).toContainText("synthetic-historical-host-access")
  h.identities({ sourceRead: SYNTHETIC_IMPACT_HISTORY.hostManifest, sourceKind: "manifest", sourcePath: null })
  await h.closePanel()
  await delivery.getByRole("button", { name: "Abrir operação registrada", exact: true }).click()
  const preview = h.surface("host-preparation")
  await expect(preview.locator('.ath-receipt[data-state="delivered"]')).toContainText(
    SYNTHETIC_IMPACT_HISTORY.operation,
  )
  await expect(preview.locator(".ath-receipt")).toContainText("seu início foi solicitado")
  h.identities({
    hostOperation: SYNTHETIC_IMPACT_HISTORY.operation,
    comparison: "synthetic-impact-recorded",
    source: null,
  })
  await h.closePanel()
  await detail.getByRole("button", { name: "Inspecionar evidência anterior", exact: true }).click()
  await expect(own).toBeVisible()
  await expect(objects.getByRole("listitem")).toHaveCount(10)
  expect(h.fixture.files).toHaveLength(fileReads)
  expect(
    h.fixture.requests.filter(
      (request) =>
        request.method === "POST" &&
        ["/api/atlas/workspace/prepare", "/api/atlas/workspace/execute"].includes(request.path),
    ),
  ).toHaveLength(writes)
  await impactHistoricalIntent(h)

  await compare("empty")
  await expect(objects.getByRole("listitem")).toHaveCount(6)
  await expect(orientationRead).toHaveAttribute("data-read-state", "absent")
  await expect(contextRead).toHaveAttribute("data-read-state", "absent")
  await openReadings()
  const empty = "A enumeração registrada foi concluída e não encontrou registros históricos nestas fontes."
  await expect(orientationRead.getByText(empty, { exact: true })).toBeVisible()
  await expect(contextRead).toContainText("A enumeração registrada foi concluída sem um recibo de entrega confirmada.")
  await expect(contextRead.getByText("3", { exact: true })).toBeVisible()
  await expect(contextRead.getByText(empty, { exact: true })).toHaveCount(0)
  await h.capture("impact-history-empty", orientationRead)

  await compare("partial")
  await expect(orientationRead).toHaveAttribute("data-read-state", "partial")
  await expect(contextRead).toHaveAttribute("data-read-state", "unreadable")
  await openReadings()
  await expect(history.getByText(empty, { exact: true })).toHaveCount(0)
  await expect(orientationRead).toContainText("Esta leitura não comprova um inventário histórico completo.")
  await expect(contextRead).toContainText("Fontes ilegíveis")
  await h.capture("impact-history-partial", orientationRead)

  await compare("unmatched")
  await expect(objects.getByRole("listitem")).toHaveCount(6)
  await expect(orientationRead).toHaveAttribute("data-read-state", "available")
  await expect(contextRead).toHaveAttribute("data-read-state", "available")
  await openReadings()
  await expect(
    history.getByText(
      "Nenhum registro foi vinculado a esta mudança. Isso não significa que as fontes históricas estejam vazias.",
      { exact: true },
    ),
  ).toHaveCount(2)
  await expect(history.getByText(empty, { exact: true })).toHaveCount(0)
  await expect(objects).not.toContainText(SYNTHETIC_IMPACT_HISTORY.session)
  await expect(objects).not.toContainText(SYNTHETIC_IMPACT_HISTORY.own)
  await h.capture("impact-history-unmatched", orientationRead)
  expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/impact")).toHaveLength(
    comparisons + 4,
  )
  h.fixture.setImpactHistory("legacy")
}

async function impactHistoricalIntent(h: CaptureHarness) {
  const impact = h.surface("impact-workspace")
  const before = h.fixture.requests.length
  const fileReads = h.fixture.files.length
  await impact.getByRole("button", { name: "Associar campanha Atlas 2.0", exact: true }).click()
  const intent = impact.locator(".ati-intent")
  await expect(intent).toContainText("Atlas 2.0 · declaração sintética")
  await intent.locator("details.ati-intent-declaration > summary").click()
  await intent.locator(".ati-intent-packages > details > summary").click()
  await expect(intent.locator('[data-impact-intent-kind="own-pack"]')).toHaveCount(1)
  await expect(intent.locator('[data-impact-intent-kind="memory-record"]')).toHaveCount(1)
  await expect(intent.locator('[data-impact-intent-kind="session"]')).toHaveCount(1)
  const row = (id: string) => intent.locator(`[data-impact-intent-id="${id}"]`)
  const detail = impact.getByRole("complementary", { name: "Motivo e evidência da inclusão", exact: true })
  await expect(row(SYNTHETIC_IMPACT_HISTORY.hold)).toHaveCount(0)
  for (const subject of [
    {
      id: SYNTHETIC_IMPACT_HISTORY.own,
      kind: "Pacote Own",
      label: SYNTHETIC_IMPACT_HISTORY.nativeOwn,
      revision: SYNTHETIC.head,
      capture: "own",
    },
    {
      id: SYNTHETIC_IMPACT_HISTORY.memory,
      kind: "Registro de memória",
      label: "synthetic-memory-event",
      revision: SYNTHETIC.head,
      capture: "memory",
    },
    {
      id: SYNTHETIC_IMPACT_HISTORY.session,
      kind: "Sessão",
      label: SYNTHETIC_IMPACT_HISTORY.session,
      revision: SYNTHETIC.head,
      capture: "session",
    },
  ]) {
    await expect(row(subject.id).getByText(subject.kind, { exact: true })).toBeVisible()
    await expect(row(subject.id).getByText(subject.label, { exact: true })).toBeVisible()
    await expect(row(subject.id).getByRole("button", { name: "Diff de código", exact: true })).toHaveCount(0)
    await row(subject.id).getByRole("button", { name: "Evidências", exact: true }).click()
    const objectIdentity = detail.locator(":scope > header [data-impact-object-identity]")
    await expect(objectIdentity.locator("code")).toHaveText(subject.id)
    await objectIdentity.locator(":scope > summary").focus()
    await objectIdentity.locator(":scope > summary").press("Enter")
    await expect(objectIdentity.locator("code")).toBeVisible()
    await objectIdentity.locator(":scope > summary").press("Enter")
    await expect(detail.locator(".ati-object-kind")).toHaveText(subject.kind)
    await expect(detail.locator(".ati-witness-revision")).toHaveText(subject.revision.slice(0, 12))
    await expect(detail.getByRole("button", { name: "Diff de código", exact: true })).toHaveCount(0)
    // Read the association row after inspecting its separate evidence detail; never reposition a panel.
    await row(subject.id).evaluate((element) => {
      if (element.closest(".atw-inspector")) throw new Error("Historical intention capture must remain outside panels")
      element.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" })
    })
    for (const content of [
      row(subject.id).getByText(subject.kind, { exact: true }),
      row(subject.id).getByText(subject.label, { exact: true }),
      row(subject.id).getByRole("button", { name: "Evidências", exact: true }),
    ])
      await expect
        .poll(() =>
          content.evaluate((element) => {
            const bounds = element.getBoundingClientRect()
            if (
              bounds.width <= 0 ||
              bounds.height <= 0 ||
              bounds.left < 0 ||
              bounds.right > innerWidth ||
              bounds.top < 0 ||
              bounds.bottom > innerHeight
            )
              return false
            const x = (bounds.left + bounds.right) / 2
            const y = (bounds.top + bounds.bottom) / 2
            return [
              { x, y },
              { x, y: bounds.top + 1 },
              { x, y: bounds.bottom - 1 },
              { x: bounds.left + 1, y },
              { x: bounds.right - 1, y },
            ].every((point) => {
              const hit = document.elementFromPoint(point.x, point.y)
              return !!hit && element.contains(hit)
            })
          }),
        )
        .toBe(true)
    await h.capture(`impact-historical-intent-${subject.capture}`, row(subject.id))
  }
  await expect(row(SYNTHETIC.anchor).getByRole("button", { name: "Diff de código", exact: true })).toBeVisible()
  await expect(row(SYNTHETIC.fact).getByRole("button", { name: "Diff de código", exact: true })).toBeVisible()
  // The held Own version follows a Server consumer outside the declaration's app-shell scope.
  const objects = impact.getByRole("list", { name: "Objetos incluídos na comparação", exact: true })
  await expect(objects.getByRole("listitem")).toHaveCount(10)
  await objects
    .getByRole("button")
    .filter({ has: h.page.getByText(SYNTHETIC_IMPACT_HISTORY.hold, { exact: true }) })
    .click()
  const holdIdentity = detail.locator(":scope > header [data-impact-object-identity]")
  await expect(holdIdentity.locator("code")).toHaveText(SYNTHETIC_IMPACT_HISTORY.hold)
  await holdIdentity.locator(":scope > summary").focus()
  await holdIdentity.locator(":scope > summary").press("Enter")
  await expect(holdIdentity.locator("code")).toBeVisible()
  await holdIdentity.locator(":scope > summary").press("Enter")
  await expect(detail.locator(".ati-object-kind")).toHaveText("Pacote Own")
  await expect(detail.locator(".ati-witness-revision")).toHaveText(SYNTHETIC.base.slice(0, 12))
  await expect(detail.locator(".ati-record-status")).toHaveText("Retido")
  const holdWitness = detail.locator("[data-impact-witness-identity]")
  await holdWitness.locator(":scope > summary").focus()
  await holdWitness.locator(":scope > summary").press("Enter")
  await expect(holdWitness.getByText("synthetic-consumer-base", { exact: true })).toBeVisible()
  await expect(holdWitness.getByText(SYNTHETIC.consumer, { exact: true })).toBeVisible()
  await holdWitness.locator(":scope > summary").press("Enter")
  await h.capture("impact-historical-intent", row(SYNTHETIC_IMPACT_HISTORY.own))
  h.identities({ comparison: "synthetic-impact-recorded", base: SYNTHETIC.base, head: SYNTHETIC.head })
  expect(h.fixture.files.slice(fileReads)).toEqual(["docs/specs/atlas-2/execution/change-intent.json"])
  expect(h.fixture.requests.slice(before).filter((request) => request.method === "POST")).toHaveLength(0)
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
  await h.workspace
    .locator('[data-atlas-v2="explorer"] .atv-preparation')
    .getByRole("button", { name: /^Preparar contexto para / })
    .click()
  const preview = h.surface("host-preparation")
  await expect(preview.getByLabel("Agente que receberá o contexto", { exact: true })).toHaveValue("backend")
  await preview.getByRole("button", { name: "Preparar prévia", exact: true }).click()
  await expect(preview.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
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
  // The rebuilt workspace keeps the pending preview in the explorer header; reopening it
  // reuses the retained draft and must not prepare a second time.
  await h.workspace
    .locator('[data-atlas-v2="explorer"] .atv-preparation')
    .getByRole("button", { name: /^Preparar contexto para / })
    .click()
  await expect(preview.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
  expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare")).toHaveLength(1)
  await h.closePanel()
  h.journeys.push("proposal-context-preview")
}

export async function hostOperationLifetime(h: CaptureHarness) {
  // A controlled network gate proves pending UI state; no delay or simulated elapsed time is involved.
  await h.go("explore", { surface: "map", object: SYNTHETIC.anchor })
  await h.workspace
    .locator('[data-atlas-v2="explorer"] .atv-preparation')
    .getByRole("button", { name: /^Preparar contexto para / })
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
    await expect(preview.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toHaveCount(0)
    expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
    await h.capture("context-operation-pending", preview)
    const preparations = h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/prepare").length
    await h.closePanel()
    await expect(preview).toHaveCount(0)
    h.identities({ hostOperation: input.operationId, prepare: SYNTHETIC.scope, preparedRead: SYNTHETIC.manifest })
    await h.workspace
      .locator('[data-atlas-v2="explorer"] .atv-preparation')
      .getByRole("button", { name: /^Preparar contexto para / })
      .click()
    await expect(preview).toHaveAttribute("aria-busy", "true")
    await expect(preview.getByRole("button", { name: "Confirmando operação…", exact: true })).toBeDisabled()
    await expect(preview.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toHaveCount(0)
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
  await expect(preview.getByRole("button", { name: "Verificar e continuar operação", exact: true })).toBeEnabled()
  expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(1)
  await h.go("activity")
  const activity = h.surface("activity-workspace")
  await activity
    .locator('[data-operation-id="synthetic-recorded-operation"]')
    .getByRole("button", { name: "Abrir operação registrada", exact: true })
    .click()
  await expect(preview.locator(".ath-prompt pre")).toContainText("SYNTHETIC RECOVERY A:")
  await h.closePanel()
  const second = h.fixture.holdNext("GET", "/api/atlas/workspace/operations/synthetic-recorded-operation-b")
  try {
    await activity
      .locator('[data-operation-id="synthetic-recorded-operation-b"]')
      .getByRole("button", { name: "Abrir operação registrada", exact: true })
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
  await expect(preview.locator(".ath-target-path")).toHaveText(SYNTHETIC.scope)
  await expect(preview).not.toContainText("SYNTHETIC RECOVERY A:")
  h.journeys.push("host-operation-lifetime-and-stale-recovery")
}
