import { expect, test, type Locator, type TestInfo } from "@playwright/test"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"

async function expectReadableConfidenceNote(note: Locator, testInfo: TestInfo, phase: string) {
  await expect(note).toBeVisible()
  const measure = () => note.evaluate(async (element) => {
    // The intersection includes the viewport and ancestor clips. Bound lost CSS pixels instead of an exact area ratio.
    const entry = await new Promise<IntersectionObserverEntry>((resolve) => {
      const observer = new IntersectionObserver((entries) => {
        const value = entries.find((item) => item.target === element)
        if (!value) return
        observer.disconnect()
        resolve(value)
      })
      observer.observe(element)
    })
    const rect = (value: DOMRectReadOnly) => ({
      left: value.left, top: value.top, right: value.right, bottom: value.bottom,
      width: value.width, height: value.height,
    })
    const box = rect(entry.boundingClientRect)
    const intersection = rect(entry.intersectionRect)
    const clippedCssPx = {
      left: Math.max(0, intersection.left - box.left),
      top: Math.max(0, intersection.top - box.top),
      right: Math.max(0, box.right - intersection.right),
      bottom: Math.max(0, box.bottom - intersection.bottom),
    }
    const ancestors: Element[] = []
    for (let parent = element.parentElement; parent; parent = parent.parentElement) ancestors.push(parent)
    const ancestorClips = ancestors.flatMap((parent) => {
      const style = getComputedStyle(parent)
      if (!/(auto|scroll|hidden|clip)/.test(style.overflowX + " " + style.overflowY)) return []
      return [{
        tag: parent.tagName, class: parent.getAttribute("class"),
        overflowX: style.overflowX, overflowY: style.overflowY, box: rect(parent.getBoundingClientRect()),
        clientLeft: parent.clientLeft, clientTop: parent.clientTop,
        clientWidth: parent.clientWidth, clientHeight: parent.clientHeight,
        scrollLeft: parent.scrollLeft, scrollTop: parent.scrollTop,
      }]
    })
    const internalOverflowCssPx = {
      x: Math.max(0, element.scrollWidth - element.clientWidth),
      y: Math.max(0, element.scrollHeight - element.clientHeight),
    }
    return {
      schemaVersion: 1, toleranceCssPx: 1, text: element.textContent,
      viewport: { width: innerWidth, height: innerHeight }, box, intersection,
      rootBounds: entry.rootBounds ? rect(entry.rootBounds) : null,
      intersectionRatio: entry.intersectionRatio, isIntersecting: entry.isIntersecting,
      clippedCssPx, internalOverflowCssPx, ancestorClips,
      maxClippedCssPx: Math.max(...Object.values(clippedCssPx), ...Object.values(internalOverflowCssPx)),
    }
  })
  let measurement: Awaited<ReturnType<typeof measure>> | undefined
  try {
    await expect.poll(async () => {
      measurement = await measure()
      return measurement.isIntersecting && measurement.rootBounds &&
        measurement.box.width > 0 && measurement.box.height > 0 &&
        measurement.intersection.width > 0 && measurement.intersection.height > 0
        ? measurement.maxClippedCssPx : Number.POSITIVE_INFINITY
    }, { message: "The complete confidence note fits the viewport and ancestor clips within 1 CSS pixel" })
      .toBeLessThanOrEqual(1)
  } finally {
    if (measurement) await testInfo.attach("atlas-confidence-note-" + phase + ".json", {
      contentType: "application/json",
      body: JSON.stringify({ phase, ...measurement }, null, 2),
    })
  }
}

for (const variant of [
  { width: 1440, height: 900, theme: "light" as const },
  { width: 390, height: 900, theme: "dark" as const },
]) {
  test(`Atlas first use explains entry, selection and confidence at ${variant.width} @production-channel`, async ({ page }, testInfo) => {
    if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
    expect(testInfo.config.metadata.bundle).toBe("production")
    await page.setViewportSize({ width: variant.width, height: variant.height })
    const fixture = await setupSyntheticAtlas(page, variant.theme)
    const h = createCaptureHarness(page, testInfo, fixture, variant)
    let completed = false
    let factNavigation: Record<string, unknown> | undefined
    try {
      await h.go("explore", { surface: "map" })
      await h.workspace.getByRole("button", { name: "Conhecimento", exact: true }).click()
      const library = page.locator('[data-atlas-reading="library"]')
      await expect(library.getByRole("status")).toContainText("Nenhum corpus aprovado")
      await expect(library.getByText(
        "Esta Biblioteca exibe documentos de corpus Genesis aprovados. Abra Fatos para consultar afirmações e suas fontes.",
        { exact: true },
      )).toBeVisible()
      const libraryUrl = page.url()
      await library.getByRole("link", { name: "Ver fatos", exact: true }).click()
      const facts = h.surface("knowledge-library")
      await expect(facts.getByRole("heading", { level: 1, name: "Fatos", exact: true })).toBeVisible()
      await expect(facts.getByRole("button", {
        name: "Ler fato: A navegação preserva escopo, seleção e leitura como identidades independentes.",
        exact: true,
      })).toBeVisible()
      h.identities({ scope: SYNTHETIC.scope, target: SYNTHETIC.scope, fact: null, source: null })
      await page.goBack()
      await expect(page).toHaveURL(libraryUrl)
      await expect(library.getByRole("status")).toContainText("Nenhum corpus aprovado")
      await library.getByRole("link", { name: "Descobrir por onde começar", exact: true }).click()
      const home = h.surface("home-workspace")
      const navigation = page.locator('[data-atlas-v2="navigation"]')
      const overview = navigation.getByRole("link", { name: "Visão geral", exact: true, includeHidden: true })
      const navigationToggle = navigation.locator("[data-atlas-nav-toggle]")
      if (variant.width === 390) {
        await expect(navigationToggle).toBeVisible()
        await expect(navigationToggle).toContainText("Visão geral")
        await expect(navigationToggle).toHaveAttribute("aria-expanded", "false")
        await expect(overview).toBeHidden()
        expect(await navigation.evaluate((element) => element.getBoundingClientRect().height)).toBeLessThanOrEqual(64)
        const originalUrl = page.url()
        await navigationToggle.focus()
        await page.keyboard.press("Enter")
        await expect(navigationToggle).toHaveAttribute("aria-expanded", "true")
        await expect(overview).toBeVisible()
        await overview.focus()
        await page.keyboard.press("Escape")
        await expect(navigationToggle).toHaveAttribute("aria-expanded", "false")
        await expect(navigationToggle).toBeFocused()
        await expect(page).toHaveURL(originalUrl)
      } else {
        await expect(overview).toBeVisible()
        await expect(navigationToggle).toBeHidden()
        const breadcrumb = page.locator('span.truncate[title="Visão geral"]')
        await expect(breadcrumb).toBeVisible()
        await expect(breadcrumb.locator("..").locator('span.truncate[title="atlas"]')).toHaveText("atlas")
        await expect(breadcrumb.locator("..")).not.toContainText(SYNTHETIC.scope)
      }
      await expect(overview).toHaveAttribute("aria-current", "page")
      await expect(h.workspace.locator(".atw-prepare")).toContainText("Prévia para uma nova sessão")
      if (variant.width === 390) {
        const targetName = h.workspace.locator(".atw-context-labels > strong")
        await expect(targetName).toHaveText("atlas")
        await expect(targetName).toBeVisible()
        expect(await targetName.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
      }
      const search = home.getByRole("textbox", { name: "Buscar código", exact: true })
      await expect(search).toBeEditable()
      await expect(home.locator(".athome-search-hint")).toHaveText("Busca texto em nomes de código, caminhos e finalidades registradas.")
      await h.capture("first-use-entry", home)
      await search.fill("atlas-route")
      await home.getByRole("button", { name: "Buscar código", exact: true }).click()
      h.identities({ mapFilter: "atlas-route", scope: "." })
      await expect(h.surface("explorer").locator(`[data-node-id="${SYNTHETIC.anchor}"]`)).toBeVisible()

      // A new question must not restore a saved/executed investigation carried by the entry URL.
      await h.go("overview", { saved: "previous-saved-investigation", execution: "previous-execution" })
      await home.getByRole("button", { name: "Fazer uma pergunta", exact: true }).click()
      const question = h.surface("queries-workspace").locator(".atq-assistant textarea")
      await expect(question).toBeFocused()
      await question.fill("Como encontro a implementação de uma tela?")
      h.identities({ saved: null, execution: null, assistant: "1" })
      await h.capture("first-use-question", h.surface("queries-workspace"))
      await page.goBack()
      await home.getByRole("button", { name: "Encontrar a implementação de uma tela", exact: true }).click()
      const screens = h.surface("screen-workspace")
      await screens.getByRole("navigation", { name: "Por tela", exact: true }).getByRole("button", { name: /Atlas/ }).click()
      await expect(screens.locator(".ats-component code")).toHaveText(SYNTHETIC.component)
      await h.capture("first-use-screen", screens)
      if (variant.width === 390) {
        await navigationToggle.focus()
        await page.keyboard.press("Enter")
        await expect(overview).toBeVisible()
      }
      await overview.click()
      await expect(home).toBeVisible()
      if (variant.width === 390) {
        await expect(navigationToggle).toHaveAttribute("aria-expanded", "false")
        await expect(navigationToggle).toContainText("Visão geral")
        await expect(navigationToggle).toBeFocused()
      }

      await h.go("explore", { surface: "map" })
      const explorer = h.surface("explorer")
      const selected = explorer.locator(`[data-node-id="${SYNTHETIC.anchor}"] button.atv-node-select`)
      await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
      await selected.focus()
      await page.keyboard.press("Space")
      const inspector = h.surface("inspector")
      await expect(selected).toHaveAttribute("aria-pressed", "true")
      await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
      const target = inspector.locator(".atv-selection-target")
      await expect(target).toHaveAttribute("data-is-target", "false")
      await expect(target).toContainText("Inspecionar este objeto mantém o alvo atual do contexto.")
      h.identities({ object: SYNTHETIC.anchor, target: SYNTHETIC.scope })
      await target.getByRole("button", { name: "Usar como alvo do contexto", exact: true }).focus()
      await page.keyboard.press("Enter")
      await expect(target).toHaveAttribute("data-is-target", "true")
      await expect(inspector.getByRole("heading", { name: "Contexto de trabalho", exact: true })).toBeFocused()
      await expect(inspector.getByRole("heading", { name: "Contexto de trabalho", exact: true })).toBeInViewport({ ratio: 1 })
      h.identities({ object: SYNTHETIC.anchor, target: SYNTHETIC.anchor, scope: SYNTHETIC.scope })
      if (variant.width === 390) {
        const targetName = h.workspace.locator(".atw-context-labels > strong")
        await expect(targetName).toHaveText("atlas-route.ts")
        await expect(targetName).toBeVisible()
        expect(await targetName.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
      }
      const context = h.workspace.locator(".atw-context-compact")
      await context.locator("summary").click()
      const contextFields = context.locator("dl > div")
      await expect(contextFields.filter({ has: page.locator("dt", { hasText: /^Escopo$/ }) }).locator("dd code"))
        .toHaveText(SYNTHETIC.scope)
      await expect(contextFields.filter({ has: page.locator("dt", { hasText: /^Alvo do contexto$/ }) }).locator("dd code"))
        .toHaveText(SYNTHETIC.anchor)
      h.identities({ scope: SYNTHETIC.scope, target: SYNTHETIC.anchor, object: SYNTHETIC.anchor })
      await h.capture("first-use-scope-target-details", context)
      await context.locator("summary").press("Escape")
      await expect(context).toHaveJSProperty("open", false)
      await h.capture("first-use-target", inspector)

      await inspector.getByRole("button", { name: /^Fatos e candidatos/ }).click()
      await expect(inspector).toContainText("Os cards contam fatos não retirados.")
      const factRow = inspector.locator(`button[data-fact-key="${SYNTHETIC.fact}"]`)
      await expect(factRow).toContainText("Atualização da fonte")
      await expect(factRow).toContainText("Em dia")
      await expect(factRow).toContainText("Sem prova registrada")
      const canvas = explorer.locator(".atv-canvas-scroll")
      const readCanvas = () => canvas.evaluate((element) => ({
        height: element.getBoundingClientRect().height,
        k: Number((element as HTMLElement).dataset.cameraK),
      }))
      await expect(canvas).toHaveAttribute("data-ready", "true")
      const initialCanvas = await readCanvas()
      if (variant.width === 1440) {
        await explorer.getByRole("button", { name: "Aproximar (+)", exact: true }).click()
        await expect.poll(async () => (await readCanvas()).k).toBeGreaterThan(initialCanvas.k)
      }
      const beforeFact = await readCanvas()
      if (variant.width === 390) {
        await expect(explorer).toHaveAttribute("data-reading-layout", "exclusive")
        await expect(explorer.locator(".atv-map-area")).toBeHidden()
        await expect(explorer.locator(".atv-map-area")).toHaveAttribute("inert", "")
        expect(beforeFact.height).toBe(0)
      } else expect(beforeFact.height).toBeGreaterThan(0)
      factNavigation = { variant, initial: initialCanvas, beforeFact }
      await factRow.click()
      const detail = h.workspace.locator(`[data-fact-detail="${SYNTHETIC.fact}"]`)
      const confidence = detail.locator(".atv-fact-confidence")
      await expect(confidence).toContainText("T1")
      await expect(detail.locator("details[data-fact-identity]")).toContainText("ADVISORY")
      await expect(confidence).toContainText("Afirmação descritiva")
      await expect(confidence).toContainText("Em dia")
      await expect(confidence).toContainText("Sem prova registrada")
      await expect(detail.locator(".atv-fact-confidence-note")).toContainText("Fontes em dia não significam prova registrada.")
      const confidenceNote = detail.locator(".atv-fact-confidence-note")
      await expect(confidenceNote).toHaveText(
        "O nível de autoridade e o estado de autoria são independentes. Fontes em dia não significam prova registrada. O arquivo atual pode ser diferente da fonte registrada.",
      )
      await confidenceNote.scrollIntoViewIfNeeded()
      await expectReadableConfidenceNote(confidenceNote, testInfo, "pt-opened")
      await expect(detail.locator("details.atk-fact-help")).toHaveJSProperty("open", false)
      factNavigation.openedImmediately = await readCanvas()
      await expect.poll(async () => Math.abs((await readCanvas()).height - beforeFact.height), {
        message: "Opening a fact preserves the canvas height while the fact panel receives the reading viewport",
      }).toBeLessThanOrEqual(0.01)
      factNavigation.opened = await readCanvas()
      if (variant.width === 1440) {
        const fit = explorer.getByRole("button", { name: "Ajustar mapa à tela", exact: true })
        await expect(fit).toBeInViewport({ ratio: 1 })
        await expect.poll(() => explorer.evaluate((root) => {
          const camera = root.querySelector(".atv-map-camera")?.getBoundingClientRect()
          const footer = root.querySelector(".atv-map-footer")?.getBoundingClientRect()
          if (!camera?.width || !camera.height || !footer?.width || !footer.height) return false
          const area = root.querySelector(".atv-map-area")!.getBoundingClientRect()
          const contained = [camera, footer].every((rect) => rect.left >= area.left - 1 && rect.right <= area.right + 1 &&
            rect.top >= area.top - 1 && rect.bottom <= area.bottom + 1)
          const overlapX = Math.min(camera.right, footer.right) - Math.max(camera.left, footer.left)
          const overlapY = Math.min(camera.bottom, footer.bottom) - Math.max(camera.top, footer.top)
          return contained && (overlapX <= 1 || overlapY <= 1)
        }), { message: "The fact panel leaves camera controls and coverage footer separate at the actual remaining map width" }).toBe(true)
        await expect.poll(() => fit.evaluate((element) => {
          const bounds = element.getBoundingClientRect()
          const hit = document.elementFromPoint((bounds.left + bounds.right) / 2, (bounds.top + bounds.bottom) / 2)
          return !!hit && element.contains(hit)
        })).toBe(true)
      }
      await h.capture("first-use-confidence", detail)
      const factUrl = page.url()
      h.identities({ fact: SYNTHETIC.fact, factRead: SYNTHETIC.manifest, source: null })
      const sourceOpener = detail.getByRole("button", { name: `Abrir fonte: ${SYNTHETIC.anchor}`, exact: true })
      await sourceOpener.click()
      const sourceReader = h.surface("source-reader")
      await expect(sourceReader.getByRole("heading", { level: 2, name: "atlas-route.ts", exact: true })).toBeVisible()
      h.identities({
        fact: null, factRead: SYNTHETIC.manifest, source: SYNTHETIC.fact,
        sourcePath: SYNTHETIC.anchor, sourceRead: SYNTHETIC.manifest, sourceRevision: SYNTHETIC.head,
      })
      await sourceReader.getByRole("button", { name: "Ler arquivo atual", exact: true }).click()
      await expect(sourceReader.getByRole("heading", { level: 3, name: "Arquivo atual do projeto", exact: true })).toBeFocused()
      await expect(sourceReader.locator("pre.atw-code")).toContainText("CURRENT SYNTHETIC WORKING-TREE CONTENT")
      await expect(sourceReader.locator("pre.atw-code")).toContainText(SYNTHETIC.anchor)
      await expect(sourceReader.locator("[data-current-file-note]")).toHaveText(
        "O conteúdo atual não comprova a revisão registrada. A referência completa está nos detalhes abaixo.",
      )
      await h.workspace.locator(".atw-panel-head").getByRole("button", { name: "Voltar para a afirmação", exact: true }).click()
      await expect(sourceReader).toHaveCount(0)
      await expect(detail).toBeVisible()
      await expect(page).toHaveURL(factUrl)
      h.identities({ fact: SYNTHETIC.fact, factRead: SYNTHETIC.manifest, source: null, sourcePath: null, sourceRead: null })
      await expect(sourceOpener).toBeFocused()
      await expect(confidence).toContainText("T1")
      await expect(confidence).toContainText("Afirmação descritiva")
      await expect(confidence).toContainText("Em dia")
      await expect(confidence).toContainText("Sem prova registrada")
      await confidenceNote.scrollIntoViewIfNeeded()
      await expect(confidenceNote).toHaveText(
        "O nível de autoridade e o estado de autoria são independentes. Fontes em dia não significam prova registrada. O arquivo atual pode ser diferente da fonte registrada.",
      )
      await expectReadableConfidenceNote(confidenceNote, testInfo, "pt-returned")
      await h.closePanel()
      await expect(detail).toHaveCount(0)
      await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
      factNavigation.returnedImmediately = await readCanvas()
      await expect.poll(async () => Math.abs((await readCanvas()).height - beforeFact.height)).toBeLessThanOrEqual(0.01)
      if (variant.width === 1440) {
        await expect.poll(async () => Math.abs((await readCanvas()).k - beforeFact.k), {
          message: "Returning from a fact to the same inspected object preserves the user's explicit zoom",
        }).toBeLessThanOrEqual(0.000001)
      }
      factNavigation.returned = await readCanvas()
      h.identities({ scope: SYNTHETIC.scope, object: SYNTHETIC.anchor, target: SYNTHETIC.anchor, fact: null })
      await h.go("fact", { factRead: SYNTHETIC.manifest }, "synthetic-candidate")
      const candidate = h.workspace.locator('[data-fact-detail="synthetic-candidate"]')
      await expect(candidate.getByText("Candidato", { exact: true })).toBeVisible()
      await expect(candidate.locator(".atv-fact-confidence")).toContainText("T2")
      await expect(candidate.locator(".atv-fact-confidence")).toContainText("Sem prova registrada")
      await h.capture("first-use-candidate", candidate)
      expect(fixture.requests.filter((request) => request.method === "POST")).toEqual([])
      h.healthy([
        "first-use-entry", "first-use-question", "first-use-screen", "first-use-scope-target-details",
        "first-use-target", "first-use-confidence", "first-use-candidate",
      ])
      completed = true
    } finally {
      try {
        if (factNavigation) await testInfo.attach(`atlas-first-use-fact-canvas-${variant.width}.json`, {
          contentType: "application/json",
          body: JSON.stringify(factNavigation, null, 2),
        })
        await h.finish(completed)
      } finally {
        await page.close()
        await fixture.dispose()
      }
    }
  })
}

for (const variant of [
  { width: 1440, height: 900, theme: "light" as const },
  { width: 390, height: 900, theme: "dark" as const },
]) {
  test(`Atlas first use explains library scope and source freshness in English at ${variant.width} @production-channel`, async ({ page }, testInfo) => {
    if (!process.env.CI) throw new Error("Run Atlas regressions through GitHub Actions test-ci, not locally")
    expect(testInfo.config.metadata.bundle).toBe("production")
    await page.setViewportSize({ width: variant.width, height: variant.height })
    const fixture = await setupSyntheticAtlas(page, variant.theme, { locale: "en" })
    const h = createCaptureHarness(page, testInfo, fixture, { ...variant, locale: "en" })
    let completed = false
    try {
      await h.go("explore", { surface: "map" })
      await h.workspace.getByRole("button", { name: "Knowledge", exact: true }).click()
      const library = page.locator('[data-atlas-reading="library"]')
      await expect(library.getByRole("status")).toHaveText("No approved Genesis corpus is configured for this workspace.")
      await expect(library.getByText(
        "This library shows documents from approved Genesis corpora. Open Facts to inspect statements and their sources.",
        { exact: true },
      )).toBeVisible()
      await expect(library.getByRole("link", { name: "Find where to start", exact: true })).toBeVisible()
      await h.capture("english-first-use-library", library, { preserveViewport: true })
      const libraryUrl = page.url()
      await library.getByRole("link", { name: "View facts", exact: true }).click()
      const facts = h.surface("knowledge-library")
      await expect(facts.getByRole("heading", { level: 1, name: "Facts", exact: true })).toBeVisible()
      const readFact = facts.getByRole("button", {
        name: "Read fact: A navegação preserva escopo, seleção e leitura como identidades independentes.",
        exact: true,
      })
      await expect(readFact).toBeVisible()
      h.identities({ scope: SYNTHETIC.scope, target: SYNTHETIC.scope, fact: null, source: null })
      await page.goBack()
      await expect(page).toHaveURL(libraryUrl)
      await expect(library.getByRole("status")).toHaveText("No approved Genesis corpus is configured for this workspace.")
      await library.getByRole("link", { name: "View facts", exact: true }).click()
      await expect(facts.getByRole("heading", { level: 1, name: "Facts", exact: true })).toBeVisible()
      await readFact.click()
      const detail = h.workspace.locator(`[data-fact-detail="${SYNTHETIC.fact}"]`)
      await expect(detail.getByRole("heading", { level: 2 })).toHaveText(
        "A navegação preserva escopo, seleção e leitura como identidades independentes.",
      )
      h.identities({ fact: SYNTHETIC.fact, factRead: SYNTHETIC.manifest, source: null })
      const confidence = detail.locator(".atv-fact-confidence")
      await expect(confidence).toContainText("Rule · T1")
      await expect(confidence).toContainText("Descriptive statement")
      await expect(confidence).toContainText("Up to date")
      await expect(confidence).toContainText("No proof recorded")
      const confidenceNote = detail.locator(".atv-fact-confidence-note")
      await expect(confidenceNote).toHaveText(
        "Authority tier and authoring state are separate. Up-to-date sources do not imply recorded proof. The current file may differ from the recorded source.",
      )
      await confidenceNote.scrollIntoViewIfNeeded()
      await expectReadableConfidenceNote(confidenceNote, testInfo, "en-opened")
      await expect(detail.locator("details.atk-fact-help")).toHaveJSProperty("open", false)
      await h.capture("english-first-use-confidence", detail)
      const factUrl = page.url()
      const sourceOpener = detail.getByRole("button", { name: `Open source: ${SYNTHETIC.anchor}`, exact: true })
      await sourceOpener.click()
      const sourceReader = h.surface("source-reader")
      await expect(sourceReader.getByRole("heading", { level: 2, name: "atlas-route.ts", exact: true })).toBeVisible()
      h.identities({
        fact: null, factRead: SYNTHETIC.manifest, source: SYNTHETIC.fact,
        sourcePath: SYNTHETIC.anchor, sourceRead: SYNTHETIC.manifest, sourceRevision: SYNTHETIC.head,
      })
      await sourceReader.getByRole("button", { name: "Read current file", exact: true }).click()
      await expect(sourceReader.getByRole("heading", { level: 3, name: "Current project file", exact: true })).toBeFocused()
      await expect(sourceReader.locator("pre.atw-code")).toContainText("CURRENT SYNTHETIC WORKING-TREE CONTENT")
      await expect(sourceReader.locator("pre.atw-code")).toContainText(SYNTHETIC.anchor)
      await expect(sourceReader.locator("[data-current-file-note]")).toHaveText(
        "Current contents do not attest the recorded revision. The full reference is in the details below.",
      )
      await h.capture("english-first-use-current-file", sourceReader)
      await h.workspace.locator(".atw-panel-head").getByRole("button", { name: "Back to the fact", exact: true }).click()
      await expect(sourceReader).toHaveCount(0)
      await expect(detail).toBeVisible()
      await expect(page).toHaveURL(factUrl)
      h.identities({ fact: SYNTHETIC.fact, factRead: SYNTHETIC.manifest, source: null, sourcePath: null, sourceRead: null })
      await expect(sourceOpener).toBeFocused()
      await expect(confidence).toContainText("Rule · T1")
      await expect(confidence).toContainText("Descriptive statement")
      await expect(confidence).toContainText("Up to date")
      await expect(confidence).toContainText("No proof recorded")
      await confidenceNote.scrollIntoViewIfNeeded()
      await expect(confidenceNote).toHaveText(
        "Authority tier and authoring state are separate. Up-to-date sources do not imply recorded proof. The current file may differ from the recorded source.",
      )
      await expectReadableConfidenceNote(confidenceNote, testInfo, "en-returned")
      await h.capture("english-first-use-returned-fact", detail)
      expect(fixture.requests.filter((request) => request.method === "POST")).toEqual([])
      h.healthy([
        "english-first-use-library", "english-first-use-confidence",
        "english-first-use-current-file", "english-first-use-returned-fact",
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
}
