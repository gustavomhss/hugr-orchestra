import { expect, test } from "@playwright/test"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { openSurface } from "@orchestra/atlas-boundary/surface"
import { Schema } from "effect"
import { AtlasSnapshot } from "@orchestra/schema/atlas-screen"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"
import { SYNTHETIC, syntheticNodes, syntheticSnapshot } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"
import { blankGestureArea, cameraState, captureAssistive, observeObjectFocusReturn, observeMotion, observeTouchInput, readableText, tapMagnifiedControl } from "./atlas-v2-assistive-input.helpers"

test.use({ locale: "pt-BR" })
test.beforeEach(async ({}, info) => {
  if (!process.env.CI) throw new Error("Run Atlas assistive qualification through GitHub Actions Linux, not locally")
  expect(process.platform).toBe("linux")
  expect(info.config.metadata.bundle).toBe("production")
})

test("Atlas board finds a feature and its nested files in the native Orchestra checkout @production-channel", async ({page},info)=>{
  const snapshot=Schema.decodeUnknownSync(AtlasSnapshot)(openSurface(resolve('../..'),{structuralWhenAbsent:true}).snapshot())
  const catalog=snapshot.catalog
  if(!catalog) throw new Error('Missing native checkout catalog')
  const files=catalog.nodes.filter(n=>n.kind==='file')
  expect(files.length).toBeGreaterThan(10000)
  const feature=files.filter(n=>n.id.startsWith(SYNTHETIC.scope+'/'))
  expect(feature.some(n=>n.id===SYNTHETIC.scope+'/v2/board.tsx')).toBe(true)
  const fixture=await setupSyntheticAtlas(page,'dark')
  fixture.setSnapshot(snapshot)
  await page.setViewportSize({width:1440,height:960})
  await page.goto('/orchestra/atlas/overview?experience=2')
  const board=page.locator('[data-atlas-v2="project-board"]')
  await expect(board.getByText(`${files.length} arquivos`,{exact:false})).toBeVisible()
  await captureAssistive(page,info,'checkout-project')
  const search=page.locator('[data-atlas-v2="home-workspace"]').getByRole('textbox',{name:'Buscar código',exact:true})
  await search.fill('atlas')
  const hit=board.getByRole('button').filter({hasText:'packages/app-shell/src/orchestra/chapters/atlas'}).filter({has:page.getByText('atlas',{exact:true})})
  await expect(hit).toBeEnabled()
  await captureAssistive(page,info,'checkout-search')
  await hit.click()
  await expect(board.getByRole('button',{name:`${feature.length} arquivos`,exact:true})).toBeVisible()
  const folderFiles = feature.filter(n => n.parentId === SYNTHETIC.scope + '/v2')
  const folders = board.getByRole('button').and(board.locator('[data-side="area"]'))
  await expect(folders).toHaveCount(new Set(feature.map(n => n.parentId)).size)
  const folder = folders.filter({has:page.getByText('v2',{exact:true})})
  await expect(folder).toContainText(`${folderFiles.length} arquivos`)
  await captureAssistive(page,info,'checkout-feature')
  await folder.click()
  await expect(board.getByRole('button',{name:`${folderFiles.length} arquivos`,exact:true})).toBeVisible()
  await captureAssistive(page,info,'checkout-folder')
  await board.getByRole('button',{name:'atlas',exact:true}).click()
  await expect(folder).toBeVisible()
  await board.getByRole('searchbox').fill('v2/board.tsx')
  await board.getByRole('button',{name:/v2\/board\.tsx$/}).click()
  await expect(page).toHaveURL(url=>url.searchParams.get('boardFile')===SYNTHETIC.scope+'/v2/board.tsx')
  const selected = board.getByRole('button', { name: 'v2/board.tsx', exact: true, pressed: true })
  await expect(selected).toHaveAttribute('title', SYNTHETIC.scope+'/v2/board.tsx')
  await expect(selected).toBeInViewport()
  await expect(board.getByRole('button',{name:'v2',exact:true})).toBeVisible()
  await captureAssistive(page,info,'checkout-file')
  expect(fixture.unexpected).toEqual([])
})

test("Atlas board pages consumers without losing an outgoing selection @production-channel", async ({ page }, info) => {
  // Use only the prototype's frozen import data. Area assignments are synthetic, not native ownership evidence.
  const html = readFileSync("../../docs/specs/atlas-board/index.html", "utf8")
  const raw = html.match(/<script id="data" type="application\/json">(.*?)<\/script>/s)?.[1]
  if (!raw) throw new Error("Missing Atlas board reference data")
  const files = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Record(Schema.String,
    Schema.Tuple([Schema.Number, Schema.Number, Schema.Array(Schema.String)]))))(raw)
  const names = ["Navegação", "Mapa de código", "Fatos e revisão", "Memória", "Biblioteca", "Impacto e consultas", "Responsabilidades"]
  const path = (file: string) => `${SYNTHETIC.scope}/${file}`
  const directories = new Set(syntheticNodes.filter(n => n.kind !== "file" && SYNTHETIC.scope.startsWith(n.id)).map(n => n.id))
  directories.add(".")
  for (const file of Object.keys(files)) {
    const segments = file.split("/")
    for (let i = 1; i < segments.length; i++) directories.add(path(segments.slice(0, i).join("/")))
  }
  const nodes = [...directories, ...Object.keys(files).map(path)].map(id => {
    const item = files[id.slice(SYNTHETIC.scope.length + 1)]
    return { id, path: id, label: id.split("/").at(-1), kind: item ? "file" : id === "." ? "repo" : "directory",
      parentId: id === "." ? null : id.split("/").slice(0, -1).join("/") || ".", tracked: true, indexed: !!item,
      dependencyId: item ? id : null, territoryIndex: item?.[0] ?? null }
  })
  const edges = Object.entries(files).flatMap(([file, item]) => item[2].map(to => ({
    from: path(file), to: path(to), relation: "depends-on", source: "code-index",
  })))
  const variant = { width: 1440, height: 960, theme: "dark" as const }
  await page.setViewportSize({ width: variant.width, height: variant.height })
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  fixture.setSnapshot(Schema.decodeUnknownSync(AtlasSnapshot)({ ...syntheticSnapshot,
    territories: names.map(name => ({ name, owner: "atlas-ui-reviewer", globs: [SYNTHETIC.scope + "/**"], tier: "T1" })),
    catalog: { ...syntheticSnapshot.catalog, nodes, edges },
  }))
  const h = createCaptureHarness(page, info, fixture, variant)
  await h.go("overview")
  const board = h.surface("project-board")
  await expect(board.getByText(/115 arquivos/)).toBeVisible()
  await captureAssistive(page, info, "synthetic-board-areas")
  await board.getByRole("button", { name: /^Fatos e revisão/ }).click()
  const target = board.getByRole("button", { name: /^Navegação.*84$/ })
  await expect(target).toBeEnabled()
  await captureAssistive(page, info, "synthetic-board-folders")
  await target.click()
  const direction = board.getByText("Fatos e revisão depende de Navegação.", { exact: true })
  await expect(direction).toBeVisible()
  await captureAssistive(page, info, "synthetic-board-dense")
  await board.getByRole("button", {name:"Próxima página"}).click()
  await expect(board.getByText("5–6 / 6")).toBeVisible()
  await expect(target).toHaveAttribute("aria-pressed", "true")
  await expect(direction).toBeVisible()
  await captureAssistive(page, info, "synthetic-board-page")
  const filter = board.getByRole("searchbox", { name: "Filtrar conexões" })
  await filter.fill("navegacao")
  await expect(target).toHaveAttribute("aria-pressed", "true")
  await expect(board.getByRole("button", { name: /^Navegação.*Conexões/ })).toHaveCount(2)
  await filter.fill("biblioteca")
  await expect(direction).toBeHidden()
  await expect(filter).toHaveValue("biblioteca")
  await expect(board.getByRole("button", { name: /^Biblioteca.*Conexões · 1$/ })).toBeVisible()
  await expect(board.getByRole("button", { name: /^Biblioteca.*Conexões · 3$/ })).toBeVisible()
  await captureAssistive(page, info, "synthetic-board-filter")
  await filter.clear()
  await expect(board.getByText("1–4 / 6")).toBeVisible()
  h.healthy([])
})

test("Atlas project totals reach candidates outside the current scope without retargeting @production-channel", async ({ page }, info) => {
  const variant = { width: 1440, height: 960, theme: "dark" as const }
  await page.setViewportSize({ width: variant.width, height: variant.height })
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  const h = createCaptureHarness(page, info, fixture, variant)
  await h.go("overview", { scope: "packages/server", target: SYNTHETIC.anchor })
  await h.surface("home-workspace").getByRole("button", { name: "2 fatos candidatos", exact: true }).click()
  await expect(page).toHaveURL(url => url.searchParams.get("scope") === "." && url.searchParams.get("target") === SYNTHETIC.anchor)
  const library = h.surface("knowledge-library")
  for (const candidate of syntheticSnapshot.candidates) await expect(library.getByText(candidate.claim, {exact: true})).toBeVisible()
  h.healthy([])
})

test("Atlas board returns from Explore to the selected incoming connection @production-channel", async ({ page }, info) => {
  const variant = { width: 1440, height: 960, theme: "dark" as const }
  await page.setViewportSize({ width: variant.width, height: variant.height })
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  const h = createCaptureHarness(page, info, fixture, variant)
  await h.go("overview")
  const board = h.surface("project-board")
  const search = h.surface("home-workspace").getByRole("textbox", { name: "Buscar código", exact: true })
  await expect(search).toBeEditable()
  await captureAssistive(page, info, "synthetic-board-project")
  await search.fill("atlas-route.ts")
  await expect(board.getByRole("button").filter({ hasText: SYNTHETIC.anchor })).toBeEnabled()
  await captureAssistive(page, info, "synthetic-board-search")
  await board.getByRole("button").filter({ hasText: SYNTHETIC.anchor }).click()
  await expect(search).toBeHidden()
  await expect(board.getByRole("searchbox", { name: "Encontrar dentro deste escopo" })).toBeEditable()
  const consumer = board.getByRole("button", { name: /^atlas\.tsx\b.*Conexões/ })
  await expect(consumer).toHaveAttribute("aria-pressed", "false")
  await consumer.click()
  await expect(consumer).toHaveAttribute("aria-pressed", "true")
  const connection = board.getByText("atlas.tsx depende de atlas-route.ts.", { exact: true })
  await expect(connection).toBeVisible()
  await captureAssistive(page, info, "synthetic-board-connection")
  const source = board.getByRole("button", { name: /^Origem atlas\.tsx/ })
  await expect(source.getByTitle(SYNTHETIC.component)).toHaveText("atlas.tsx")
  await source.click()
  await expect(h.surface("inspector")).toHaveAttribute("data-selected-id", SYNTHETIC.component)
  await captureAssistive(page, info, "synthetic-board-explore")
  await page.goBack()
  await expect(connection).toBeVisible()
  await expect(consumer).toHaveAttribute("aria-pressed", "true")
  h.healthy([])
})

for (const variant of [
  { width: 1440, height: 900, theme: "light" as const },
  { width: 390, height: 900, theme: "dark" as const },
]) {
  test(`Atlas text spacing preserves search, reading and source return at ${variant.width} @production-channel`, async ({ page }, info) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: variant.width, height: variant.height })
    const fixture = await setupSyntheticAtlas(page, variant.theme)
    const h = createCaptureHarness(page, info, fixture, variant)
    const measurements: Record<string, unknown>[] = []
    const captures: Awaited<ReturnType<typeof captureAssistive>>[] = []
    let completed = false
    try {
      await h.go("explore", { mapMode: "list" })
      // Simultaneous user text-spacing override, without changing font sizes,
      // container sizes, wrapping rules or product content to make it fit.
      await page.addStyleTag({ content: `
        * { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; }
        p { margin-block-end: 2em !important; }
      ` })
      const explorer = h.surface("explorer")
      await expect(explorer).toHaveAttribute("data-presentation", "list")
      const search = explorer.getByRole("searchbox", { name: "Buscar em atlas", exact: true })
      await expect(search).toBeEditable()
      await search.fill("atlas-route")
      const results = h.surface("explorer-search")
      const selected = results.locator(`article[data-node-id="${SYNTHETIC.anchor}"] button.atv-node-select`)
      await expect(selected).toBeEnabled()
      // A result may be taller than its scrollport after user spacing. Each real
      // text group must be reachable and complete; the whole card need not fit at once.
      for (const part of [
        { name: "identity", selector: ".atv-node-title", text: "atlas-route.ts" },
        { name: "purpose", selector: ".atv-node-purpose", text: "Finalidade não registrada" },
        { name: "owner", selector: ".atv-node-owner", text: "atlas-ui-reviewer" },
        { name: "metadata", selector: ".atv-node-meta", text: "Arquivo4 fatosIndexado" },
      ]) {
        const text = selected.locator(part.selector)
        await expect(text).toHaveText(part.text)
        await readableText(text, "search result " + part.name, measurements)
        captures.push(await captureAssistive(page, info, "spacing-result-" + part.name))
      }
      await selected.click()
      const inspector = h.surface("inspector")
      await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
      await readableText(inspector.getByRole("heading", { name: "atlas-route.ts", exact: true }), "object identity", measurements)
      h.identities({ scope: SYNTHETIC.scope, target: SYNTHETIC.scope, object: SYNTHETIC.anchor,
        mapFilter: "atlas-route", mapMode: "list" })
      const facts = inspector.getByRole("button", { name: /^Fatos e candidatos/ })
      await readableText(facts, "facts tab", measurements)
      await facts.click()
      await inspector.locator(`button[data-fact-key="${SYNTHETIC.fact}"]`).click()
      const detail = h.workspace.locator(`[data-fact-detail="${SYNTHETIC.fact}"]`)
      const confidence = detail.locator(".atv-fact-confidence-note")
      await expect(confidence).toContainText("O arquivo atual pode ser diferente da fonte registrada.")
      const typography = (await readableText(confidence, "confidence paragraph", measurements)).typography
      expect(typography.lineHeight / typography.fontSize).toBeCloseTo(1.5, 2)
      expect(typography.letterSpacing / typography.fontSize).toBeCloseTo(0.12, 2)
      expect(typography.wordSpacing / typography.fontSize).toBeCloseTo(0.16, 2)
      expect(typography.marginBlockEnd / typography.fontSize).toBeCloseTo(2, 2)
      captures.push(await captureAssistive(page, info, "spacing-confidence"))
      const factUrl = page.url()
      h.identities({ fact: SYNTHETIC.fact, factRead: SYNTHETIC.manifest, source: null })
      const sourceOpener = detail.getByRole("button", { name: `Abrir fonte: ${SYNTHETIC.anchor}`, exact: true })
      const control = (await readableText(sourceOpener, "source action", measurements)).typography
      expect(control.lineHeight / control.fontSize).toBeCloseTo(1.5, 2)
      expect(control.letterSpacing / control.fontSize).toBeCloseTo(0.12, 2)
      expect(control.wordSpacing / control.fontSize).toBeCloseTo(0.16, 2)
      await sourceOpener.click()
      const source = h.surface("source-reader")
      await expect(source.getByRole("heading", { level: 2, name: "atlas-route.ts", exact: true })).toBeVisible()
      h.identities({ fact: null, factRead: SYNTHETIC.manifest, source: SYNTHETIC.fact,
        sourcePath: SYNTHETIC.anchor, sourceRead: SYNTHETIC.manifest, sourceRevision: SYNTHETIC.head })
      const current = source.getByRole("button", { name: "Ler arquivo atual", exact: true })
      await readableText(current, "read current action", measurements)
      await current.click()
      await expect(source.getByRole("heading", { level: 3, name: "Arquivo atual do projeto", exact: true })).toBeFocused()
      await expect(source.locator("pre.atw-code")).toContainText("CURRENT SYNTHETIC WORKING-TREE CONTENT")
      await readableText(source.locator("[data-current-file-note]"), "current file distinction", measurements)
      captures.push(await captureAssistive(page, info, "spacing-current-source"))
      const back = h.workspace.locator(".atw-panel-head").getByRole("button", { name: "Voltar para a afirmação", exact: true })
      await readableText(back, "return action", measurements)
      await back.click()
      await expect(source).toHaveCount(0)
      await expect(page).toHaveURL(factUrl)
      await expect(sourceOpener).toBeFocused()
      h.identities({ fact: SYNTHETIC.fact, factRead: SYNTHETIC.manifest, source: null, sourcePath: null, sourceRead: null })
      await readableText(confidence, "same confidence paragraph after return", measurements)
      captures.push(await captureAssistive(page, info, "spacing-returned-fact"))
      await h.closePanel()
      await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
      await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
      await expect(inspector).toHaveCount(0)
      await expect(selected).toBeFocused()
      await expect(search).toHaveValue("atlas-route")
      await expect(explorer).toHaveAttribute("data-presentation", "list")
      expect(fixture.requests.filter((request) => request.method === "POST")).toEqual([])
      h.healthy([])
      completed = true
    } finally {
      if (!page.isClosed()) captures.push(await captureAssistive(page, info, "spacing-final-state"))
      await info.attach("atlas-text-spacing.json", { contentType: "application/json", body: JSON.stringify({
        completed, variant, method: "Four simultaneous WCAG 1.4.12 text-spacing overrides; real production UI with synthetic API data",
        resultReading: "Identity, purpose, owner and metadata are each reached through normal scroll and measured completely; simultaneous whole-card visibility is not required",
        measurements, captures, nativeBrowserZoom: false, humanParticipant: false,
      }, null, 2) })
      try { await h.finish(completed) } finally { await page.close(); await fixture.dispose() }
    }
  })
}

test("Atlas reduced motion preserves real selection, zoom and focus return @production-channel", async ({ page }, info) => {
  const variant = { width: 1440, height: 900, theme: "light" as const }
  await page.setViewportSize({ width: variant.width, height: variant.height })
  await page.emulateMedia({ reducedMotion: "reduce" })
  const fixture = await setupSyntheticAtlas(page, variant.theme)
  const h = createCaptureHarness(page, info, fixture, variant)
  const captures: Awaited<ReturnType<typeof captureAssistive>>[] = []
  const states: Record<string, unknown>[] = []
  let completed = false
  try {
    await h.go("explore")
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true)
    const motion = await observeMotion(h.workspace)
    try {
      const explorer = h.surface("explorer")
      const canvas = explorer.locator(".atv-canvas-scroll")
      await expect(canvas).toHaveAttribute("data-ready", "true")
      const selected = explorer.locator(`.atv-map-positioned-node article[data-node-id="${SYNTHETIC.anchor}"] button.atv-node-select`)
      await selected.focus()
      await expect(selected).toBeFocused()
      states.push({ phase: "before selection", ...await cameraState(canvas) })
      await motion.evaluate((value) => value.sample("before selection"))
      await selected.hover()
      await page.keyboard.press("Space")
      const inspector = h.surface("inspector")
      await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
      await motion.evaluate((value) => value.sample("selection opened"))
      await page.keyboard.press("i")
      await expect(inspector.getByRole("heading", { name: "atlas-route.ts", exact: true })).toBeFocused()
      captures.push(await captureAssistive(page, info, "reduced-motion-reading"))
      await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).click()
      await expect(inspector).toHaveCount(0)
      await expect(selected).toBeFocused()
      await motion.evaluate((value) => value.sample("reader closed"))
      const before = await cameraState(canvas)
      await explorer.getByRole("button", { name: "Aproximar (+)", exact: true }).click()
      await expect.poll(async () => (await cameraState(canvas)).camera.k).toBeGreaterThan(before.camera.k)
      states.push({ phase: "explicit camera zoom", ...await cameraState(canvas) })
      await motion.evaluate((value) => value.sample("explicit camera zoom"))
      await selected.focus()
      await page.keyboard.press("Enter")
      await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
      await page.keyboard.press("i")
      await expect(inspector.getByRole("heading", { name: "atlas-route.ts", exact: true })).toBeFocused()
      await page.keyboard.press("Escape")
      await expect(inspector).toHaveCount(0)
      await expect(selected).toBeFocused()
      await motion.evaluate((value) => value.sample("keyboard return"))
      captures.push(await captureAssistive(page, info, "reduced-motion-return"))
      const report = await motion.evaluate((value) => ({ events: value.events, samples: value.samples, violations: value.violations }))
      expect(report.violations, "No nonessential geometric CSS motion accompanies these interactions under reduce").toEqual([])
      // Closing clears the route's open object while the reader's origin keeps focus.
      h.identities({ scope: SYNTHETIC.scope, target: SYNTHETIC.scope, object: null })
      expect(fixture.requests.filter((request) => request.method === "POST")).toEqual([])
      h.healthy([])
      completed = true
    } finally {
      if (!page.isClosed()) captures.push(await captureAssistive(page, info, "reduced-motion-final-state"))
      const report = await motion.evaluate((value) => {
        value.stop()
        return { events: value.events, samples: value.samples, violations: value.violations }
      })
      await info.attach("atlas-reduced-motion.json", { contentType: "application/json", body: JSON.stringify({
        completed, variant, media: "prefers-reduced-motion: reduce", report, states, captures,
        scope: "Observed geometric CSS transitions and animation keyframes during selection, hover, reader open/close and explicit camera zoom. Not a full application motion certification.",
        humanParticipant: false,
      }, null, 2) })
      await motion.dispose()
    }
  } finally {
    try { await h.finish(completed) } finally { await page.close(); await fixture.dispose() }
  }
})

test.describe("Atlas touch input", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 900 }, deviceScaleFactor: 1, actionTimeout: 30_000 })
  test("Atlas touch tap, pan and native pinch keep reading identities @production-channel", async ({ page, context }, info) => {
    test.setTimeout(120_000)
    const variant = { width: 390, height: 900, theme: "dark" as const }
    const fixture = await setupSyntheticAtlas(page, variant.theme)
    const h = createCaptureHarness(page, info, fixture, variant)
    const captures: Awaited<ReturnType<typeof captureAssistive>>[] = []
    const states: Record<string, unknown>[] = []
    const nativeTaps: Record<string, unknown>[] = []
    const cleanupFailures: { phase: string; error: string }[] = []
    const nativeInputTrace = { categories: "input", scope: "before one-finger pan through the first List activation",
      started: false, completed: false, eventCount: 0, dataLossOccurred: null as boolean | null, error: null as string | null }
    let completed = false
    try {
      await h.go("explore", { mapFilter: "atlas-route" })
      const environment = await page.evaluate(() => ({ maxTouchPoints: navigator.maxTouchPoints,
        coarse: matchMedia("(pointer: coarse)").matches, pageScale: visualViewport?.scale, viewport: { width: innerWidth, height: innerHeight } }))
      expect(environment.maxTouchPoints).toBeGreaterThan(0)
      expect(environment.coarse).toBe(true)
      const observation = await observeTouchInput(page)
      // Copy evidence to the test process throughout the journey. A closed page
      // must not erase the last completed gesture or prevent the JSON receipt.
      let events = await observation.evaluate((value) => value.read())
      let eventCheckpoint = "observer installed"
      const checkpointEvents = async (phase: string) => {
        events = await observation.evaluate((value) => value.read())
        eventCheckpoint = phase
      }
      try {
        const explorer = h.surface("explorer")
        const results = h.surface("explorer-search")
        const selected = results.locator(`article[data-node-id="${SYNTHETIC.anchor}"] button.atv-node-select`)
        await expect(selected).toBeEnabled()
        await selected.tap({ timeout: 30_000 })
        const inspector = h.surface("inspector")
        await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
        await expect(explorer).toHaveAttribute("data-reading-layout", "exclusive")
        h.identities({ object: SYNTHETIC.anchor, scope: SYNTHETIC.scope, target: SYNTHETIC.scope, mapFilter: "atlas-route" })
        await checkpointEvents("initial reader opened")
        captures.push(await captureAssistive(page, info, "touch-reader"))
        await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).tap({ timeout: 30_000 })
        await expect(inspector).toHaveCount(0)
        await expect(selected).toBeFocused()
        await expect(explorer.getByRole("searchbox", { name: "Buscar em atlas", exact: true })).toHaveValue("atlas-route")
        await explorer.getByRole("button", { name: "Limpar filtro", exact: true }).tap({ timeout: 30_000 })
        await expect(results).toHaveCount(0)
        await checkpointEvents("initial reader returned and filter cleared")
        const canvas = explorer.locator(".atv-canvas-scroll")
        await expect(canvas).toHaveAttribute("data-ready", "true")
        const session = await context.newCDPSession(page)
        const traceEvents: Record<string, unknown>[] = []
        const collectTrace = (event: { value: Record<string, unknown>[] }) => traceEvents.push(...event.value)
        let traceStopped = false
        session.on("Tracing.dataCollected", collectTrace)
        const stopInputTrace = async () => {
          if (traceStopped || !nativeInputTrace.started) return
          traceStopped = true
          try {
            await test.step("Finish the native pan-to-List input trace", async () => {
              const complete = new Promise<void>((resolve) => session.once("Tracing.tracingComplete", (event) => {
                nativeInputTrace.dataLossOccurred = event.dataLossOccurred ?? false
                resolve()
              }))
              await session.send("Tracing.end")
              await complete
              nativeInputTrace.completed = true
            }, { timeout: 30_000 })
          } catch (error) {
            nativeInputTrace.error = String(error)
            cleanupFailures.push({ phase: "native input trace", error: String(error) })
          } finally {
            session.off("Tracing.dataCollected", collectTrace)
            nativeInputTrace.eventCount = traceEvents.length
            await info.attach("atlas-touch-native-input-trace.json", { contentType: "application/json",
              body: JSON.stringify({ traceEvents }) })
          }
        }
        try {
          await test.step("Start the native pan-to-List input trace", async () => {
            await session.send("Tracing.start", { categories: "input", transferMode: "ReportEvents" })
            nativeInputTrace.started = true
          }, { timeout: 30_000 })
          const beforePan = await cameraState(canvas)
          states.push({ phase: "before pan", ...beforePan })
          const pan = await blankGestureArea(canvas)
          const identity = page.url()
          const panCommand = { x: pan.x, y: pan.y, xDistance: 60, yDistance: 0,
            gestureSourceType: "touch" as const, preventFling: true, repeatCount: 0 }
          states.push({ phase: "deliberate pan command", method: "Input.synthesizeScrollGesture", parameters: panCommand })
          // The native gesture stops its contact before release. Chromium adds
          // touch slop, so the observed camera delta is recorded independently.
          await session.send("Input.synthesizeScrollGesture", panCommand)
          await expect.poll(async () => Math.abs((await cameraState(canvas)).camera.x - beforePan.camera.x)).toBeGreaterThan(10)
          const afterPan = await cameraState(canvas)
          states.push({ phase: "after pan", ...afterPan })
          expect(afterPan.camera.k).toBeCloseTo(beforePan.camera.k, 6)
          expect(afterPan.pageScale).toBeCloseTo(beforePan.pageScale, 6)
          await expect(page).toHaveURL(identity)
          await expect(inspector).toHaveCount(0)
          await checkpointEvents("one-finger pan completed")
          captures.push(await captureAssistive(page, info, "touch-pan"))
          // A drag's absent compatibility click must not consume the next
          // activation after switching the same explorer to List.
          try {
            await explorer.getByRole("button", { name: "Lista", exact: true }).tap({ timeout: 30_000 })
            await expect(explorer).toHaveAttribute("data-presentation", "list")
          } finally { await stopInputTrace() }
          h.identities({ object: null, scope: SYNTHETIC.scope, target: SYNTHETIC.scope, mapFilter: null, mapMode: "list" })
          const listObject = canvas.locator(`article[data-node-id="${SYNTHETIC.anchor}"] button.atv-node-select`)
          await checkpointEvents("list after pan before object tap")
          await listObject.tap({ timeout: 30_000 })
          await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
          await expect(explorer).toHaveAttribute("data-reading-layout", "exclusive")
          h.identities({ object: SYNTHETIC.anchor, scope: SYNTHETIC.scope, target: SYNTHETIC.scope, mapFilter: null, mapMode: "list" })
          const listReading = await cameraState(canvas)
          states.push({ phase: "list reader after pan", url: page.url(), ...listReading })
          expect(listReading.pageScale).toBeCloseTo(afterPan.pageScale, 6)
          await checkpointEvents("list reader after pan opened")
          captures.push(await captureAssistive(page, info, "touch-pan-list-reader"))
          const listFocusReturn = await observeObjectFocusReturn(canvas, SYNTHETIC.anchor, "List")
          try {
            await inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }).tap({ timeout: 30_000 })
            await expect(inspector).toHaveCount(0)
            await expect(listObject).toBeFocused()
          } finally {
            try { states.push({ phase: "list reader focus return", samples: await listFocusReturn.evaluate((value) => value.stop()) }) }
            finally { await listFocusReturn.dispose() }
          }
          h.identities({ object: null, scope: SYNTHETIC.scope, target: SYNTHETIC.scope, mapFilter: null, mapMode: "list" })
          await checkpointEvents("list reader after pan returned to the same object")
          await explorer.getByRole("button", { name: "Mapa", exact: true }).tap({ timeout: 30_000 })
          await expect(explorer).toHaveAttribute("data-presentation", "map")
          await expect(canvas).toHaveAttribute("data-ready", "true")
          await expect.poll(async () => (await cameraState(canvas)).camera,
            { message: "Returning from the List preserves the deliberate map pan" }).toEqual(afterPan.camera)
          const mapReturn = await cameraState(canvas)
          states.push({ phase: "map restored after pan and list reading", url: page.url(), ...mapReturn })
          expect(mapReturn.pageScale).toBeCloseTo(afterPan.pageScale, 6)
          h.identities({ object: null, scope: SYNTHETIC.scope, target: SYNTHETIC.scope, mapFilter: null, mapMode: "map" })
          const mapIdentity = page.url()
          await checkpointEvents("map restored after list reading")
          captures.push(await captureAssistive(page, info, "touch-pan-map-return"))
          const pinch = await blankGestureArea(canvas)
          const beforePinch = await cameraState(canvas)
          states.push({ phase: "before pinch", ...beforePinch, gesture: pinch })
          await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [
            { id: 1, x: pinch.x - 24, y: pinch.y }, { id: 2, x: pinch.x + 24, y: pinch.y },
          ] })
          for (const spread of [32, 42, 54, 68, 80]) await session.send("Input.dispatchTouchEvent", {
            type: "touchMove", touchPoints: [{ id: 1, x: pinch.x - spread, y: pinch.y }, { id: 2, x: pinch.x + spread, y: pinch.y }],
          })
          await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
          await expect.poll(async () => (await cameraState(canvas)).pageScale,
            { message: "A two-finger touch pinch magnifies the browser page; camera zoom is a separate operation" })
            .toBeGreaterThan(beforePinch.pageScale * 1.1)
          const afterPinch = await cameraState(canvas)
          states.push({ phase: "after pinch", ...afterPinch })
          await checkpointEvents("native pinch completed")
          expect(afterPinch.camera.x).toBeCloseTo(beforePinch.camera.x, 6)
          expect(afterPinch.camera.y).toBeCloseTo(beforePinch.camera.y, 6)
          expect(afterPinch.camera.k).toBeCloseTo(beforePinch.camera.k, 6)
          await expect(page).toHaveURL(mapIdentity)
          await expect(inspector).toHaveCount(0)
          const mapNode = explorer.locator(`.atv-map-positioned-node article[data-node-id="${SYNTHETIC.anchor}"] button.atv-node-select`)
          await expect(mapNode).toBeEnabled()
          states.push({ phase: "before magnified map tap", ...await cameraState(canvas) })
          // Normal locator actionability may scroll, but never resets page scale or
          // rewrites the camera. A magnified card that cannot receive the tap fails.
          await mapNode.tap({ timeout: 30_000 })
          await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
          await expect(explorer).toHaveAttribute("data-reading-layout", "exclusive")
          await expect(inspector.getByRole("heading", { name: "atlas-route.ts", exact: true })).toBeVisible()
          h.identities({ object: SYNTHETIC.anchor, scope: SYNTHETIC.scope, target: SYNTHETIC.scope, mapFilter: null, mapMode: "map" })
          const magnifiedReading = await cameraState(canvas)
          states.push({ phase: "magnified reader opened", ...magnifiedReading })
          await checkpointEvents("magnified reader opened before close tap")
          expect(magnifiedReading.pageScale).toBeGreaterThan(beforePinch.pageScale * 1.1)
          captures.push(await captureAssistive(page, info, "touch-pinched-reader"))
          const mapFocusReturn = await observeObjectFocusReturn(canvas, SYNTHETIC.anchor, "magnified Map")
          try {
            await tapMagnifiedControl(page, inspector.getByRole("button", { name: "Fechar detalhes do objeto", exact: true }),
              "close magnified reader", nativeTaps)
            await checkpointEvents("magnified close tap dispatched")
            await expect(inspector).toHaveCount(0)
            await expect(mapNode).toBeFocused()
          } finally {
            try { states.push({ phase: "magnified map reader focus return", samples: await mapFocusReturn.evaluate((value) => value.stop()) }) }
            finally { await mapFocusReturn.dispose() }
          }
          await expect(page).toHaveURL(mapIdentity)
          h.identities({ object: null, scope: SYNTHETIC.scope, target: SYNTHETIC.scope, mapFilter: null, mapMode: "map" })
          const magnifiedReturn = await cameraState(canvas)
          states.push({ phase: "magnified map return", ...magnifiedReturn })
          await checkpointEvents("magnified map return completed")
          expect(magnifiedReturn.pageScale).toBeGreaterThan(beforePinch.pageScale * 1.1)
          captures.push(await captureAssistive(page, info, "touch-pinched-return"))
          expect(events.some((event) => event.type === "pointerdown" && event.pointerType === "touch" && event.trusted)).toBe(true)
          expect(events.some((event) => event.type === "touchmove" && event.touches?.length === 2 && event.trusted)).toBe(true)
          expect(events.filter((event) => event.pointerType === "touch").every((event) => event.trusted)).toBe(true)
          expect(fixture.requests.filter((request) => request.method === "POST")).toEqual([])
          h.healthy([])
          completed = true
        } finally {
          await stopInputTrace()
          if (!page.isClosed()) {
            try { states.push({ phase: "final observed camera and native scale", ...await cameraState(canvas) }) }
            catch (error) { cleanupFailures.push({ phase: "final camera", error: String(error) }) }
          }
          try { await session.detach() } catch (error) { cleanupFailures.push({ phase: "CDP detach", error: String(error) }) }
        }
      } finally {
        if (!page.isClosed()) {
          try {
            events = await observation.evaluate((value) => { value.stop(); return value.read() })
            eventCheckpoint = "final observed events"
          } catch (error) { cleanupFailures.push({ phase: "final events", error: String(error) }) }
          try { captures.push(await captureAssistive(page, info, "touch-final-state")) }
          catch (error) { cleanupFailures.push({ phase: "final screenshot", error: String(error) }) }
          try { await observation.dispose() } catch (error) { cleanupFailures.push({ phase: "observer dispose", error: String(error) }) }
        } else cleanupFailures.push({ phase: "final evidence", error: "Page closed; retaining the last Node event checkpoint, camera states and original captures" })
        await info.attach("atlas-touch-input.json", { contentType: "application/json", body: JSON.stringify({
          completed, variant, environment, method: "Playwright touchscreen taps, CDP Input.synthesizeScrollGesture for a stopped one-finger pan, and Input.dispatchTouchEvent for a two-contact pinch",
          limitation: "Linux Chromium touch emulation, not a physical mobile device or human participant. pageScale records native pinch; camera.k records Atlas camera only. This case qualifies a deliberate stopped pan; the rapid-flick then immediate-tap failure remains separately documented.",
          states, events, eventCheckpoint, nativeTaps, nativeInputTrace, cleanupFailures, captures,
        }, null, 2) })
        if (completed) expect(cleanupFailures).toEqual([])
      }
    } finally {
      try { await h.finish(completed) } finally { await page.close(); await fixture.dispose() }
    }
  })
})
