import { expect, test } from "@playwright/test"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import type { CaptureHarness } from "./atlas-v2-capture.helpers"

export async function exploreFactSource(h: CaptureHarness) {
  const { page } = h
  await h.go("explore", { surface: "map", impact: SYNTHETIC.anchor })
  const explorer = h.surface("explorer")
  const select = explorer.locator(`article[data-node-id="${SYNTHETIC.anchor}"] button.atv-node-select`)
  await expect(select).toBeEnabled()
  await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
  await select.focus()
  await page.keyboard.press("Enter")
  const inspector = h.surface("inspector")
  await expect(select).toHaveAttribute("aria-pressed", "true")
  await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
  h.identities({ scope: SYNTHETIC.scope, object: SYNTHETIC.anchor, target: SYNTHETIC.scope, impact: SYNTHETIC.anchor })
  await h.capture("map-selection", explorer)
  await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
  await expect(inspector).toHaveCount(0)
  await expect(select).toBeFocused()
  const presentation = explorer.getByRole("group", { name: "Apresentação", exact: true })
  await presentation.getByRole("button", { name: "Lista", exact: true }).click()
  await expect(explorer.locator("[data-presentation]")).toHaveAttribute("data-presentation", "list")
  await expect(select).toHaveAttribute("aria-pressed", "true")
  await h.capture("map-list", explorer)
  await presentation.getByRole("button", { name: "Mapa", exact: true }).click()
  await expect(explorer.locator("[data-presentation]")).toHaveAttribute("data-presentation", "map")
  await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
  await expect.poll(async () => {
    const selected = (await mapNames()).find((card) => card.id === SYNTHETIC.anchor)
    return selected && {
      completeCard: selected.completeCard,
      completePrimary: selected.completePrimary,
      completeText: selected.completeText,
      unobstructed: selected.unobstructed,
    }
  }, { message: "Returning to Map keeps the selected card, control and full name readable without clipping or overlays" })
    .toEqual({ completeCard: true, completePrimary: true, completeText: true, unobstructed: true })
  // The focusable SVG relation is a <g>, with separate hit and visible paths.
  const relation = explorer
    .locator("svg.atv-connectors g[data-relation-id]")
    .filter({ has: page.locator("path.atv-relation-line") })
    .and(explorer.getByRole("button", { name: /atlas\.tsx.*atlas-route\.ts/ }))
  // Relation focus and activation own their camera reveal. No native scrolling
  // or capture-time framing can hide an unreadable endpoint.
  await expect(select).toHaveAttribute("aria-pressed", "true")
  h.identities({
    scope: SYNTHETIC.scope,
    object: null,
    target: SYNTHETIC.scope,
    impact: SYNTHETIC.anchor,
  })
  await expect(relation).toHaveCount(1)
  const relationId = JSON.stringify(["depends-on", SYNTHETIC.component, SYNTHETIC.anchor])
  await expect(relation).toHaveAttribute("data-relation-id", relationId)
  await relation.focus()
  await expect(relation).toBeFocused()
  await page.keyboard.press("Enter")
  const relationInspector = h.surface("relation-inspector")
  await expect(relationInspector).toHaveAttribute("data-selected-relation", relationId)
  await expect(relationInspector.locator(".atv-relation-direction .atv-relation-endpoint code"))
    .toHaveText([SYNTHETIC.component, SYNTHETIC.anchor])
  const relationHeading = relationInspector.getByRole("heading", { name: "Detalhes da relação", exact: true })
  await expect(relationHeading).toBeFocused()
  h.identities({
    scope: SYNTHETIC.scope,
    object: null,
    relation: relationId,
    target: SYNTHETIC.scope,
    impact: SYNTHETIC.anchor,
  })
  function mapNames() {
    return explorer.locator(".atv-map-positioned-node article[data-node-id]").evaluateAll((cards) =>
      cards.map((card) => {
        const scroller = card.closest<HTMLElement>(".atv-canvas-scroll")!
        const viewport = scroller.getBoundingClientRect()
        const main = card.closest(".atw-main")!.getBoundingClientRect()
        const bar = card.closest(".atw-workspace")?.querySelector(".atw-investigation-bar")?.getBoundingClientRect()
        const box = card.getBoundingClientRect()
        const primary = card.querySelector<HTMLElement>(".atv-node-select")!
        const primaryBox = primary.getBoundingClientRect()
        const name = card.querySelector<HTMLElement>(".atv-node-title strong")!
        const title = name.getBoundingClientRect()
        const reading = {
          top: Math.max(0, viewport.top, main.top, bar?.bottom ?? 0),
          bottom: Math.min(window.innerHeight, viewport.bottom, main.bottom),
          left: Math.max(0, viewport.left, main.left),
          right: Math.min(window.innerWidth, viewport.right, main.right),
        }
        // Observe actual clipping ancestors and the inspector overlay; a name
        // painted underneath the drawer does not count as a readable endpoint.
        for (let parent = card.parentElement; parent; parent = parent.parentElement) {
          const style = getComputedStyle(parent)
          const bounds = parent.getBoundingClientRect()
          const scaleX = bounds.width / parent.offsetWidth || 1
          const scaleY = bounds.height / parent.offsetHeight || 1
          if (/auto|scroll|hidden|clip/.test(style.overflowX)) {
            const start = bounds.left + parent.clientLeft * scaleX
            reading.left = Math.max(reading.left, start)
            reading.right = Math.min(reading.right, start + parent.clientWidth * scaleX)
          }
          if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
            const start = bounds.top + parent.clientTop * scaleY
            reading.top = Math.max(reading.top, start)
            reading.bottom = Math.min(reading.bottom, start + parent.clientHeight * scaleY)
          }
        }
        const inspector = card.closest('[data-atlas-v2="explorer"]')?.querySelector(".atv-inspector")
        const overlay = inspector?.getBoundingClientRect()
        if (overlay && overlay.width > 0 && overlay.height > 0 && overlay.left < viewport.right && overlay.right > viewport.left) {
          if (overlay.width > viewport.width * 0.75 && overlay.height > viewport.height * 0.65) reading.right = reading.left
          else if (overlay.height > viewport.height * 0.55 && overlay.left > viewport.left + viewport.width / 3)
            reading.right = Math.min(reading.right, overlay.left)
          else if (overlay.width > viewport.width * 0.65 && overlay.top > viewport.top + viewport.height / 3)
            reading.bottom = Math.min(reading.bottom, overlay.top)
        }
        const { top, bottom, left, right } = reading
        const visible = bottom > top && right > left &&
          box.bottom > top + 1 && box.top < bottom - 1 && box.right > left + 1 && box.left < right - 1
        const clipWithinCard = (element: HTMLElement, includeSelf = false) => {
          const area = { ...reading }
          for (let parent: HTMLElement | null = includeSelf ? element : element.parentElement;
            parent && parent !== card.parentElement; parent = parent.parentElement) {
            const style = getComputedStyle(parent)
            const bounds = parent.getBoundingClientRect()
            const scaleX = bounds.width / parent.offsetWidth || 1
            const scaleY = bounds.height / parent.offsetHeight || 1
            if (/auto|scroll|hidden|clip/.test(style.overflowX)) {
              const start = bounds.left + parent.clientLeft * scaleX
              area.left = Math.max(area.left, start)
              area.right = Math.min(area.right, start + parent.clientWidth * scaleX)
            }
            if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
              const start = bounds.top + parent.clientTop * scaleY
              area.top = Math.max(area.top, start)
              area.bottom = Math.min(area.bottom, start + parent.clientHeight * scaleY)
            }
          }
          return area
        }
        const within = (rect: DOMRect, area: typeof reading) => rect.width > 0 && rect.height > 0 &&
          rect.left >= area.left - 0.01 && rect.right <= area.right + 0.01 &&
          rect.top >= area.top - 0.01 && rect.bottom <= area.bottom + 0.01
        const primaryArea = clipWithinCard(primary)
        const textArea = clipWithinCard(name, true)
        const range = document.createRange()
        range.selectNodeContents(name)
        const textRects = [...range.getClientRects()]
        // CSS transforms can round IntersectionObserver's ratio below 1 even
        // when the title is wholly visible. Require every painted text box to fit
        // its actual clipping area to 0.01 CSS px, including drawer occlusion.
        const completeText = textRects.length > 0 && textRects.every((rect) => {
          const hit = document.elementFromPoint((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2)
          return rect.width > 0 && rect.height > 0 && rect.left >= textArea.left - 0.01 && rect.right <= textArea.right + 0.01 &&
            rect.top >= textArea.top - 0.01 && rect.bottom <= textArea.bottom + 0.01 && !!hit && card.contains(hit)
        }) && name.scrollWidth <= name.clientWidth
        const hitInside = (x: number, y: number) => {
          const hit = document.elementFromPoint(x, y)
          return !!hit && card.contains(hit)
        }
        const inset = Math.min(8, box.width / 4, box.height / 4)
        const xs = [box.left + inset, (box.left + box.right) / 2, box.right - inset]
        const ys = [box.top + inset, (box.top + box.bottom) / 2, box.bottom - inset]
        const occluders = [...(card.closest('[data-atlas-v2="explorer"]')?.querySelectorAll(
          ".atv-inspector, .atv-map-toolbar, .atv-map-camera, .atv-map-footer",
        ) ?? [])].map((element) => element.getBoundingClientRect()).filter((rect) => rect.width > 0 && rect.height > 0)
        const occluded = occluders.some((rect) => Math.min(rect.right, box.right) - Math.max(rect.left, box.left) > 0.01 &&
          Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top) > 0.01)
        return {
          id: card.getAttribute("data-node-id"),
          name: name.textContent,
          visible,
          nameVisible: title.top >= top - 1 && title.bottom <= bottom + 1 && title.left >= left - 1 && title.right <= right + 1,
          completeText,
          completeCard: within(box, reading),
          completePrimary: within(primaryBox, primaryArea),
          unobstructed: !occluded && xs.every((x) => ys.every((y) => hitInside(x, y))),
          primary: { top: primaryBox.top, bottom: primaryBox.bottom, left: primaryBox.left, right: primaryBox.right },
          primaryArea,
          textArea,
          textRects: textRects.map((rect) => ({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom })),
          clippedAbove: visible && box.top < top - 1,
          card: { top: box.top, bottom: box.bottom, left: box.left, right: box.right },
          title: { top: title.top, bottom: title.bottom, left: title.left, right: title.right },
          viewport: { top, bottom, left, right },
          scrollContainer: "atv-canvas-scroll",
          camera: { x: Number(scroller.dataset.cameraX), y: Number(scroller.dataset.cameraY), k: Number(scroller.dataset.cameraK) },
          scrollTop: scroller.scrollTop,
          scrollLeft: scroller.scrollLeft,
          scrollHeight: scroller.scrollHeight,
          scrollWidth: scroller.scrollWidth,
          clientHeight: scroller.clientHeight,
          clientWidth: scroller.clientWidth,
        }
      }),
    )
  }
  if (await explorer.getAttribute("data-reading-layout") === "split") {
    // Relation reading reveals both endpoints at the current readable scale.
    // Peripheral objects remain in the pannable world; fitting every margin
    // would undo the explicit zoom and camera contract of the reading mode.
    await expect(relationHeading).toBeInViewport({ ratio: 1 })
    for (const id of [SYNTHETIC.component, SYNTHETIC.anchor]) {
      await expect.poll(async () => {
        const endpoint = (await mapNames()).find((card) => card.id === id)
        return endpoint && {
          completeCard: endpoint.completeCard, completePrimary: endpoint.completePrimary,
          completeText: endpoint.completeText, unobstructed: endpoint.unobstructed,
        }
      }, { message: `Relation endpoint ${id} keeps its complete card, control and text unobstructed` })
        .toEqual({ completeCard: true, completePrimary: true, completeText: true, unobstructed: true })
    }
  }
  await test.info().attach(`atlas-map-relation-names-${h.variant.width}-${h.variant.theme}`, {
    body: JSON.stringify({
      relationId,
      viewport: h.variant,
      contained: await explorer.getAttribute("data-contained"),
      method: "After relation focus and readiness; before capture; no corrective scrolling",
      cards: await mapNames(),
      scope: SYNTHETIC.scope,
      object: null,
      endpoints: { from: SYNTHETIC.component, to: SYNTHETIC.anchor },
      target: SYNTHETIC.scope,
      impact: SYNTHETIC.anchor,
    }, null, 2),
    contentType: "application/json",
  })
  await h.capture("map-relation", h.surface("relation-inspector"))
  await relationHeading.focus()
  await page.keyboard.press("Escape")
  await expect(relationInspector).toHaveCount(0)
  await select.focus()
  await page.keyboard.press("Space")
  await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
  await inspector.getByRole("button", { name: /^Fatos/ }).click()
  const panel = h.workspace.locator(".atw-inspector")
  const noAuthority = inspector.locator(`button[data-fact-key="${SYNTHETIC.noAuthority}"]`)
  await expect(noAuthority).toContainText("Autoridade não registrada")
  await expect(noAuthority).not.toContainText("Governante")
  const changedSource = inspector.locator(`button[data-fact-key="${SYNTHETIC.staleNoDiff}"]`)
  await expect(changedSource).toContainText("Atualização da fonte")
  await expect(changedSource).toContainText("Alterado")
  await expect(changedSource).toContainText("Sem prova registrada")
  await noAuthority.click()
  const unclassifiedDetail = panel.locator(`[data-fact-detail="${SYNTHETIC.noAuthority}"]`)
  await expect(unclassifiedDetail).toContainText("Autoridade não registrada")
  await expect(unclassifiedDetail).not.toContainText("Governante")
  await expect(
    unclassifiedDetail.getByRole("button", { name: `Abrir fonte: ${SYNTHETIC.anchor}`, exact: true }),
  ).toBeEnabled()
  h.identities({ fact: SYNTHETIC.noAuthority, factRead: SYNTHETIC.manifest })
  await h.capture("fact-authority-unknown", unclassifiedDetail)
  await h.closePanel()
  await inspector.getByRole("button", { name: /^Fatos/ }).click()
  await inspector.locator(`button[data-fact-key="${SYNTHETIC.fact}"]`).click()
  const fact = panel.locator(`[data-fact-detail="${SYNTHETIC.fact}"]`)
  await expect(fact.getByRole("heading", { level: 2 })).toContainText("A navegação preserva")
  h.identities({ fact: SYNTHETIC.fact, factRead: SYNTHETIC.manifest, scope: SYNTHETIC.scope, object: SYNTHETIC.anchor })
  await h.panelChrome("fact-open-before-capture")
  await expect(panel.locator(".atw-panel-head strong")).toBeFocused()
  await expect(fact.getByRole("heading", { level: 2 })).toBeInViewport({ ratio: 1 })
  await h.capture("fact-detail", fact)
  await page.keyboard.press("Escape")
  await expect(panel).toHaveCount(0)
  await h.returnedFocus()
  h.identities({ fact: null, scope: SYNTHETIC.scope, object: SYNTHETIC.anchor, target: SYNTHETIC.scope })
  await inspector.getByRole("button", { name: /^Fatos/ }).click()
  await inspector.locator(`button[data-fact-key="${SYNTHETIC.fact}"]`).click()
  await h.panelChrome("fact-reopen-before-capture")
  const sourceOpener = fact.getByRole("button", { name: `Abrir fonte: ${SYNTHETIC.anchor}`, exact: true })
  await sourceOpener.focus()
  await expect(sourceOpener).toBeInViewport({ ratio: 1 })
  const factScrollTop = await panel.locator(".atw-panel-body").evaluate((element) => element.scrollTop)
  await sourceOpener.click()
  await expect(panel.locator("code[data-source-path]")).toHaveText(SYNTHETIC.anchor)
  await h.panelChrome("source-open-before-capture")
  await expect.poll(() => panel.locator(".atw-panel-body").evaluate((element) => element.scrollTop)).toBe(0)
  h.identities({
    source: SYNTHETIC.fact,
    sourcePath: SYNTHETIC.anchor,
    sourceKind: "knowledge",
    sourceRead: SYNTHETIC.manifest,
    sourceRevision: SYNTHETIC.head,
  })
  await page.goBack()
  await expect(fact).toBeVisible()
  await h.panelChrome("history-back-fact-before-capture")
  await expect.poll(() => panel.locator(".atw-panel-body").evaluate((element) => element.scrollTop)).toBeCloseTo(factScrollTop, 0)
  await expect(sourceOpener).toBeFocused()
  await expect(sourceOpener).toBeInViewport({ ratio: 1 })
  await page.goForward()
  await expect(panel.locator("code[data-source-path]")).toHaveText(SYNTHETIC.anchor)
  await h.panelChrome("history-forward-source-before-capture")
  await panel.getByRole("button", { name: "Ler arquivo atual", exact: true }).click()
  await expect(panel.locator("pre.atw-code")).toContainText("CURRENT SYNTHETIC WORKING-TREE CONTENT")
  await expect(panel.getByRole("heading", { name: "Arquivo atual do projeto", exact: true })).toBeVisible()
  h.identities({ sourceRevision: SYNTHETIC.head, sourceRead: SYNTHETIC.manifest, target: SYNTHETIC.scope })
  await h.capture("source-current-file", panel)
  await panel.getByRole("button", { name: "Voltar para a afirmação", exact: true }).click()
  await expect(fact).toBeVisible()
  h.identities({ fact: SYNTHETIC.fact, factRead: SYNTHETIC.manifest, source: null, sourceRead: null })
  await expect(fact.getByRole("button", { name: `Abrir fonte: ${SYNTHETIC.anchor}`, exact: true })).toBeFocused()
  await h.closePanel()
  await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
  await inspector.getByRole("button", { name: "Resumo", exact: true }).click()
  await inspector.getByRole("button", { name: "Ler responsabilidades", exact: true }).click()
  const ownership = h.surface("ownership-document")
  await expect(ownership).toHaveAttribute("data-scope-id", SYNTHETIC.anchor)
  const ownershipTitle = ownership.locator(".atv-ownership-target").getByRole("heading", {
    level: 2,
    name: "atlas-route.ts",
    exact: true,
  })
  await expect(ownershipTitle).toBeInViewport({ ratio: 1 })
  await expect(ownership.locator(".atv-ownership-path")).toHaveText(SYNTHETIC.anchor)
  await expect(ownership.getByRole("button", { name: "Código desta tela do Atlas", exact: true })).toBeVisible()
  const ownershipScope = ownership.getByRole("combobox", { name: "Escopo", exact: true })
  await ownershipScope.selectOption(SYNTHETIC.scope)
  await expect(ownership).toHaveAttribute("data-scope-id", SYNTHETIC.scope)
  await expect(ownership.locator(".atv-ownership-path")).toHaveText(SYNTHETIC.scope)
  await ownershipScope.selectOption(SYNTHETIC.anchor)
  await expect(ownership).toHaveAttribute("data-scope-id", SYNTHETIC.anchor)
  await expect(ownershipTitle).toBeInViewport({ ratio: 1 })
  h.identities({
    own: SYNTHETIC.anchor,
    scope: SYNTHETIC.scope,
    object: SYNTHETIC.anchor,
    target: SYNTHETIC.scope,
    impact: SYNTHETIC.anchor,
  })
  await expect(ownership).toContainText("atlas-ui-reviewer")
  await expect(ownership.getByText(SYNTHETIC.governingWarning, { exact: true })).toBeVisible()
  await expect(ownership.locator("details[data-coverage]")).toHaveAttribute("data-coverage", "unknown")
  await expect(ownership.locator(".atv-evidence-row[data-state='unknown']")).toHaveCount(2)
  await h.capture("ownership", ownership)
  for (const source of [
    { section: ".atk-ownership-responsibility", kind: "ownership", path: ".atlas/own/TERRITORY-CATALOG.json" },
    { section: ".atk-ownership-policy", kind: "policy", path: ".atlas/policy.json" },
  ]) {
    await ownership.locator(source.section).getByRole("button", { name: /^Abrir fonte:/ }).click()
    await expect(panel.locator("code[data-source-path]")).toHaveText(source.path)
    h.identities({
      sourceKind: source.kind,
      sourcePath: source.path,
      sourceRead: SYNTHETIC.manifest,
      own: SYNTHETIC.anchor,
      scope: SYNTHETIC.scope,
      target: SYNTHETIC.scope,
    })
    await h.closePanel()
    await expect(ownership).toHaveAttribute("data-scope-id", SYNTHETIC.anchor)
  }
  await ownership.getByRole("button", { name: "Voltar à exploração", exact: true }).click()
  await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
  await expect(select).toHaveAttribute("aria-pressed", "true")
  h.identities({ scope: SYNTHETIC.scope, object: SYNTHETIC.anchor, target: SYNTHETIC.scope, impact: SYNTHETIC.anchor })
  h.journeys.push("explore-fact-source-history")
}

export async function knowledgeSurfaces(h: CaptureHarness) {
  await h.go("facts")
  const facts = h.surface("knowledge-library")
  await expect(facts.locator(`[data-fact-key="${SYNTHETIC.fact}"]`)).toBeVisible()
  if (h.variant.width === 390) {
    const firstClaim = facts.locator(`[data-fact-key="${SYNTHETIC.fact}"] .atk-fact-copy > strong`)
    await h.firstReading("facts", firstClaim)
    await expect(firstClaim).toBeInViewport({ ratio: 1 })
  }
  await h.capture("facts", facts)
  await h.go("review")
  const review = h.surface("review-workspace")
  await expect(review.locator('[data-fact-key="synthetic-fact-drifted"]')).toBeVisible()
  await h.capture("review-changed", review)
  await review.locator("#atk-review-mined").click()
  await expect(review.locator('[data-fact-key="synthetic-candidate"]')).toBeVisible()
  await h.capture("review-candidate", review)
  await h.go("memory", {}, "backend")
  const memory = h.surface("memory-workspace")
  const backend = memory.locator('[data-memory-seat="backend"]')
  const otherAgent = memory.locator('[data-memory-seat="jimmy"]')
  const agentToggle = memory.getByRole("button", { name: /^Trocar agente: / })
  const byTask = memory.getByRole("button", { name: "Memória por tarefa", exact: true })
  await expect(backend).toHaveAttribute("aria-pressed", "true")
  await expect(memory.getByText(SYNTHETIC.projectRule, { exact: true })).toBeVisible()
  await expect(memory.getByText(SYNTHETIC.delivery, { exact: true })).toHaveCount(0)
  if (h.variant.width === 390) {
    await expect(agentToggle).toHaveAttribute("aria-expanded", "false")
    await agentToggle.click()
    await expect(agentToggle).toHaveAttribute("aria-expanded", "true")
  }
  await otherAgent.click()
  await expect(otherAgent).toHaveAttribute("aria-pressed", "true")
  if (h.variant.width === 390) await expect(agentToggle).toHaveAttribute("aria-expanded", "false")
  await expect(memory.getByText(SYNTHETIC.otherProjectRule, { exact: true })).toBeVisible()
  await expect(memory.getByText(SYNTHETIC.projectRule, { exact: true })).toHaveCount(0)
  await byTask.click()
  await expect(memory.getByRole("button", { name: new RegExp(SYNTHETIC.task) })).toHaveCount(0)
  if (h.variant.width === 390) {
    await expect(agentToggle).toHaveAttribute("aria-expanded", "false")
    await agentToggle.click()
    await expect(agentToggle).toHaveAttribute("aria-expanded", "true")
  }
  await backend.click()
  await expect(backend).toHaveAttribute("aria-pressed", "true")
  if (h.variant.width === 390) await expect(agentToggle).toHaveAttribute("aria-expanded", "false")
  await expect(byTask).toHaveAttribute("aria-pressed", "true")
  const taskRow = memory.locator(`[data-memory-task="${SYNTHETIC.task}"]`)
  const taskSearch = memory.getByRole("searchbox", { name: "Pesquisar tarefas e checkpoints", exact: true })
  await taskSearch.fill(SYNTHETIC.task)
  await expect(taskRow).toBeEnabled()
  await h.capture("memory", memory)
  await taskRow.focus()
  await h.page.keyboard.press("Enter")
  const taskTitle = memory.getByRole("heading", { name: SYNTHETIC.task, exact: true })
  const checkpointHistory = memory.locator(".atk-checkpoint-history")
  const checkpointSummary = checkpointHistory.locator(":scope > summary")
  const checkpointRecord = memory.locator(".atk-memory-record")
  await expect(taskTitle).toBeFocused()
  await expect(checkpointHistory).toHaveJSProperty("open", false)
  await expect(checkpointRecord).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-2")
  await expect(checkpointRecord.locator("[data-memory-stopped]")).toHaveText("Pronto para revisão visual")
  // Assert the content reached through the real task action before capture()
  // repositions a heading for a screenshot.
  await expect(checkpointRecord.locator("[data-memory-stopped]")).toBeInViewport({ ratio: 1 })
  await h.capture("memory-checkpoint", memory)
  const panel = h.workspace.locator(".atw-inspector")
  const returnToMemory = async (resumeEvent: string) => {
    // The effective workspace width determines whether preparation owns the
    // content area. Observe that layout instead of assuming a viewport cutoff.
    const exclusive = await h.workspace.locator(".atw-layout.has-panel > .atw-content")
      .evaluate((element) => getComputedStyle(element).display === "none")
    if (!exclusive) return
    await expect(memory).toBeHidden()
    await h.closePanel()
    await expect(memory.getByRole("button", { name: "Ver prévia deste checkpoint", exact: true })).toBeFocused()
    h.identities({ preparationOpen: null, resumeEvent })
  }
  const beforeExecutions = h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute").length
  await memory.getByRole("button", { name: "Ver prévia deste checkpoint", exact: true }).click()
  await expect(panel.getByRole("button", { name: "Preparar prévia", exact: true })).toBeEnabled()
  h.identities({
    hostKind: "resume",
    resumeMember: "backend",
    resumeTask: SYNTHETIC.task,
    resumeEvent: "synthetic-checkpoint-2",
    resumeSession: "synthetic-session-2",
  })
  await returnToMemory("synthetic-checkpoint-2")
  await expect(checkpointSummary).toBeVisible()
  await checkpointSummary.focus()
  await expect(checkpointSummary).toBeFocused()
  await h.page.keyboard.press("Enter")
  await expect(checkpointHistory).toHaveJSProperty("open", true)
  await expect(memory.locator('[data-memory-checkpoint="synthetic-checkpoint-2"]')).toHaveAttribute("aria-pressed", "true")
  await memory.locator('[data-memory-checkpoint="synthetic-checkpoint-1"]').focus()
  await h.page.keyboard.press("Enter")
  await expect(panel).toHaveCount(0)
  await expect(checkpointHistory).toHaveJSProperty("open", false)
  await expect(taskTitle).toBeFocused()
  await expect(checkpointRecord).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-1")
  await expect(checkpointRecord.locator("[data-memory-stopped]")).toHaveText("Aguardar revisão do contrato")
  await expect(checkpointRecord.locator("[data-memory-stopped]")).toBeInViewport({ ratio: 1 })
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
  const checkpointOrigin = checkpointRecord.locator(".atk-record-origin")
  await checkpointOrigin.locator(":scope > summary").click()
  for (const [field, value] of Object.entries({
    member: "backend",
    task: SYNTHETIC.task,
    event: "synthetic-checkpoint-1",
    manifest: SYNTHETIC.manifest,
    digest: "synthetic-memory",
    reference: SYNTHETIC.anchor,
    locator: ".atlas/members/backend/memory/task/",
  }))
    await expect(checkpointOrigin.locator(`[data-memory-origin-field="${field}"] code`)).toHaveText(value)
  await h.capture("memory-checkpoint-origin", checkpointOrigin)
  await checkpointOrigin.locator(":scope > summary").click()
  await memory.getByRole("button", { name: "Ver prévia deste checkpoint", exact: true }).click()
  await expect(panel.getByRole("button", { name: "Preparar prévia", exact: true })).toBeEnabled()
  h.identities({ resumeEvent: "synthetic-checkpoint-1", resumeSession: "synthetic-session-1" })
  await returnToMemory("synthetic-checkpoint-1")
  await memory.getByRole("button", { name: "Voltar", exact: true }).click()
  await expect(panel).toHaveCount(0)
  await expect(byTask).toHaveAttribute("aria-pressed", "true")
  await expect(taskSearch).toHaveValue(SYNTHETIC.task)
  await expect(taskRow).toBeFocused()
  h.identities({ checkpoint: null, prepare: null, hostKind: null, resumeEvent: null, resumeSession: null })
  await h.page.keyboard.press("Enter")
  await expect(taskTitle).toBeFocused()
  await expect(checkpointHistory).toHaveJSProperty("open", false)
  await expect(checkpointRecord).toHaveAttribute("data-checkpoint-event", "synthetic-checkpoint-2")
  await expect(checkpointRecord.locator("[data-memory-stopped]")).toHaveText("Pronto para revisão visual")
  await memory.getByRole("button", { name: "Ver prévia deste checkpoint", exact: true }).click()
  await expect(panel.getByRole("button", { name: "Preparar prévia", exact: true })).toBeEnabled()
  h.identities({ resumeEvent: "synthetic-checkpoint-2", resumeSession: "synthetic-session-2" })
  await returnToMemory("synthetic-checkpoint-2")
  if (h.variant.width === 390) {
    await expect(agentToggle).toHaveAttribute("aria-expanded", "false")
    await agentToggle.click()
    await expect(agentToggle).toHaveAttribute("aria-expanded", "true")
  }
  await otherAgent.click()
  await expect(otherAgent).toHaveAttribute("aria-pressed", "true")
  if (h.variant.width === 390) await expect(agentToggle).toHaveAttribute("aria-expanded", "false")
  await expect(byTask).toHaveAttribute("aria-pressed", "true")
  await expect(panel).toHaveCount(0)
  await expect(memory.getByRole("heading", { name: SYNTHETIC.task, exact: true })).toHaveCount(0)
  h.identities({
    memoryTab: "tasks",
    checkpoint: null,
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
  expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/execute")).toHaveLength(
    beforeExecutions,
  )
  await h.capture("memory-agent-switch", memory)
  await h.go("activity")
  const activity = h.surface("activity-workspace")
  await expect(activity.locator('[data-operation-id="synthetic-recorded-operation"]')).toBeVisible()
  await expect(activity.getByText(SYNTHETIC.delivery, { exact: true })).toBeVisible()
  await h.capture("activity", activity)
  await h.go("genesis")
  const operations = h.surface("operations-workspace")
  await expect(operations).toContainText("synthetic-reviewer@example.invalid")
  await h.capture("operations-health", operations)
  await operations.getByRole("button", { name: "Descoberta", exact: true }).click()
  const discovery = h.surface("discovery-workspace")
  await expect(discovery.locator(".atd-empty")).toBeVisible()
  await expect(discovery.locator("[data-question-id]")).toHaveCount(0)
  h.identities({ operationTab: "discovery" })
  await h.capture("discovery-empty", discovery)
}

export async function queryPlanResultSave(h: CaptureHarness) {
  await h.go("queries")
  const query = h.surface("queries-workspace")
  const answer = query.locator(".atv-answer")
  await expect(query.getByRole("button", { name: "Executar leitura", exact: true })).toBeEnabled()
  await h.capture("query-composer", query)
  await query.getByRole("button", { name: "Fazer uma pergunta", exact: true }).click()
  const question = "Quais fatos explicam a navegação deste escopo?"
  const prompt = query.getByLabel("Sua pergunta", { exact: true })
  await prompt.fill(question)
  const before = h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/query").length
  const location = h.page.url()
  // An unsaved question must survive a first visit to another area in this SPA.
  const navigation = h.page.getByRole("navigation", { name: "Navegação do Atlas", exact: true })
  const sectionToggle = navigation.getByRole("button", { name: /^Trocar seção: / })
  if (h.variant.width === 390) {
    await expect(sectionToggle).toHaveAttribute("aria-expanded", "false")
    await sectionToggle.click()
    await expect(sectionToggle).toHaveAttribute("aria-expanded", "true")
  }
  await navigation.getByRole("link", { name: "Visão geral", exact: true }).click()
  if (h.variant.width === 390) await expect(sectionToggle).toHaveAttribute("aria-expanded", "false")
  await expect(h.page.getByRole("heading", { name: "Encontre seu caminho pelo sistema.", exact: true })).toBeVisible()
  await expect(query).toBeHidden()
  await h.page.goBack()
  await expect(h.page).toHaveURL(location)
  await expect(prompt).toBeVisible()
  await expect(prompt).toHaveValue(question)
  await query.getByRole("button", { name: "Interpretar pergunta", exact: true }).click()
  await expect(query.locator(".atq-plan")).toContainText("Plano sintético")
  expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/query")).toHaveLength(before)
  await h.capture("query-plan", query)
  await query.getByRole("button", { name: "Usar esta consulta", exact: true }).click()
  await expect(query.locator(".atq-plan")).toHaveCount(0)
  expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/query")).toHaveLength(before)
  await query.getByRole("button", { name: "Executar leitura", exact: true }).click()
  await expect(answer).toHaveAttribute("data-result-scope", SYNTHETIC.scope)
  await expect(answer.locator(`button[data-fact-key="${SYNTHETIC.fact}"]`)).toBeVisible()
  await expect(answer.locator("details[data-coverage]")).toHaveAttribute("data-coverage", "partial")
  await expect(answer.locator("[data-atlas-query-coverage]")).toContainText("Resultados conhecidos nesta leitura")
  if (h.variant.width === 390) {
    const firstClaim = answer.locator(`button[data-fact-key="${SYNTHETIC.fact}"] .atv-fact-claim`)
    await h.firstReading("query-result", firstClaim)
    await expect(firstClaim).toBeInViewport({ ratio: 1 })
  }
  const scopeIdentity = answer.locator(".atq-scope-details")
  await expect(scopeIdentity).toHaveJSProperty("open", false)
  await scopeIdentity.locator(":scope > summary").press("Enter")
  await expect(scopeIdentity.locator("code")).toHaveText(SYNTHETIC.scope)
  await expect(scopeIdentity.locator("code")).toBeVisible()
  await scopeIdentity.locator(":scope > summary").press("Enter")
  await expect(query.locator(".atq-question-details")).toHaveJSProperty("open", false)
  await query.locator(".atq-question-details > summary").press("Enter")
  await expect(query.locator(".atq-question-details > p")).toHaveText(question)
  await query.locator(".atq-question-details > summary").press("Enter")
  await h.capture("query-result", query)
  await query.getByRole("button", { name: "Salvar investigação", exact: true }).click()
  const dialog = h.page.getByRole("dialog", { name: "Salvar investigação", exact: true })
  await expect(dialog.getByLabel("Título", { exact: true })).toBeEditable()
  await dialog.getByLabel("Título", { exact: true }).fill("Navegação preservada · leitura sintética")
  await h.capture("query-save-dialog", dialog)
  await dialog.getByRole("button", { name: "Salvar investigação", exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(query.getByRole("button", { name: "Investigação salva", exact: true })).toBeDisabled()
  await expect(h.page).toHaveURL(/saved=synthetic-saved-/)
  const saved = new URL(h.page.url()).searchParams.get("saved")
  expect(saved).toBeTruthy()
  expect(new URL(h.page.url()).searchParams.has("execution")).toBe(false)
  await query.getByRole("button", { name: "Investigações salvas", exact: true }).click()
  await query.getByRole("button", { name: /^Navegação preservada · leitura sintética/ }).click()
  await expect(answer).toHaveAttribute("data-result-scope", SYNTHETIC.scope)
  expect(new URL(h.page.url()).searchParams.get("saved")).toBe(saved)
  const write = h.fixture.requests.find(
    (request) => request.path === "/api/atlas/workspace/artifacts" && request.method === "POST",
  )
  expect(write?.body).toMatchObject({
    kind: "investigation",
    manifestRefs: [SYNTHETIC.manifest],
    payload: {
      schemaVersion: 2,
      question: "Quais fatos explicam a navegação deste escopo?",
      previous: null,
      result: { manifest: { manifestId: SYNTHETIC.manifest }, operation: { text: "", scope: SYNTHETIC.scope } },
    },
  })
  const count = h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/query").length
  await h.page.reload()
  await h.ready()
  await expect(answer).toHaveAttribute("data-result-scope", SYNTHETIC.scope)
  h.identities({ saved })
  expect(h.fixture.requests.filter((request) => request.path === "/api/atlas/workspace/query")).toHaveLength(count)
  await h.capture("query-restored", query)
  h.journeys.push("query-plan-result-save")
}

export async function screensAndFlows(h: CaptureHarness) {
  await h.go("explore", { surface: "screens" })
  const screens = h.surface("screen-workspace")
  const chapters = screens.getByRole("navigation", { name: "Por tela", exact: true })
  await expect(chapters.getByRole("button", { name: /Atlas/ })).toBeEnabled()
  await chapters.getByRole("button", { name: /Atlas/ }).click()
  h.identities({ screen: "orchestra:chapter:atlas" })
  await expect(screens.locator(".ats-component code")).toHaveText(SYNTHETIC.component)
  await h.capture("screens", screens)
  await h.go("explore", { surface: "flows" })
  const flows = h.surface("flow-workspace")
  await flows.getByRole("button", { name: /Da navegação à fonte · exemplo sintético/ }).click()
  await expect(flows.getByRole("heading", { name: "Preservar a intenção da leitura", exact: true })).toBeVisible()
  await h.capture("flow-step-one", flows)
  await flows.getByRole("button", { name: "Próximo passo", exact: true }).click()
  await expect(flows.getByRole("heading", { name: "Abrir o contexto e suas fontes", exact: true })).toBeVisible()
  h.identities({ flow: SYNTHETIC.flow, step: "workspace" })
  await h.page.goBack()
  await expect(flows.getByRole("heading", { name: "Preservar a intenção da leitura", exact: true })).toBeVisible()
  await h.page.goForward()
  await expect(flows.getByRole("heading", { name: "Abrir o contexto e suas fontes", exact: true })).toBeVisible()
  await h.capture("flow-step-two", flows)
}

