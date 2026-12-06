import path from "node:path"
import { createHash } from "node:crypto"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { chromium, expect, test, type Locator, type Page, type TestInfo, type Worker } from "@playwright/test"
import { createCaptureHarness } from "./atlas-v2-capture.helpers"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import { setupSyntheticAtlas } from "./atlas-v2-synthetic.fixture"

// Playwright Test also instruments manually created persistent contexts.
// Let its recorder own tracing so native-window cases retain a trace on success.
test.use({ trace: "on" })

for (const variant of [
  { factor: 2, theme: "light" as const },
  { factor: 4, theme: "dark" as const },
]) {
  test(`Atlas preserves reading and return at real ${variant.factor * 100}% browser zoom @production-channel`, async ({ baseURL }, testInfo) => {
    if (!process.env.CI) throw new Error("Run Atlas assistive qualification in GitHub Actions Linux")
    expect(process.platform).toBe("linux")
    expect(testInfo.config.metadata.bundle).toBe("production")
    const extension = path.join(import.meta.dirname, "fixtures/atlas-assistive/zoom-extension")
    const profile = await mkdtemp(path.join(tmpdir(), "atlas-browser-zoom-"))
    const context = await chromium.launchPersistentContext(profile, {
      channel: "chromium",
      headless: false,
      viewport: null,
      // Keep Playwright Test's Desktop Chrome defaults from injecting emulation
      // into this real-window context (an explicit key overrides that fixture).
      deviceScaleFactor: undefined,
      baseURL,
      locale: "pt-BR",
      args: [
        // Both zoom cases in this Xvfb/Openbox runner lost 8 px to the native frame.
        // The innerWidth assertion below still requires exactly 1280 content pixels.
        "--window-size=1288,1200",
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
      ],
    }).catch(async (error: unknown) => {
      await rm(profile, { recursive: true, force: true })
      throw error
    })
    context.setDefaultTimeout(30_000)
    try {
      const worker = context.serviceWorkers().find((entry) => entry.url().startsWith("chrome-extension://")) ??
        await context.waitForEvent("serviceworker", (entry) => entry.url().startsWith("chrome-extension://"))
      const page = await context.newPage()
      const fixture = await setupSyntheticAtlas(page, variant.theme)
      const captureVariant = { width: 0, height: 0, theme: variant.theme }
      const h = createCaptureHarness(page, testInfo, fixture, captureVariant)
      let baseline: Awaited<ReturnType<typeof metrics>> | undefined
      const observations: Record<string, unknown>[] = []
      const evidenceErrors: { phase: string; error: string }[] = []
      let completed = false
      const capture = async (phase: string) => {
        if (!baseline) throw new Error("The loaded native-window baseline must be recorded before zoom capture")
        const frame = await nativeFrame(page, testInfo, `browser-zoom-${variant.factor}-${phase}`)
        const browser = await metrics(page)
        const zoom = await nativeZoom(worker, page.url())
        observations.push({ phase, url: page.url(), browser, chromeTabs: zoom, frame })
        expect(frame.pixelWidth, "The native capture covers the complete physical viewport").toBe(baseline.innerWidth * baseline.dpr)
        expect(frame.pixelHeight).toBe(baseline.innerHeight * baseline.dpr)
        expect(zoom.factor, `Native zoom retained at ${phase}`).toBeCloseTo(variant.factor, 10)
        expect(browser.innerWidth).toBe(baseline.innerWidth / variant.factor)
        expect(browser.dpr / baseline.dpr).toBeCloseTo(variant.factor, 5)
        expect(browser.visualScale).toBe(1)
      }
      try {
        await h.go("overview")
        await page.bringToFront()
        const original = await metrics(page)
        expect(original.innerWidth).toBe(1280)
        expect(original.innerHeight).toBeGreaterThanOrEqual(1024)
        expect(original.dpr).toBe(1)
        // about:blank can report zero before its native window is ready. The
        // loaded Atlas page and its real content viewport own this baseline.
        baseline = original
        captureVariant.width = original.innerWidth
        captureVariant.height = original.innerHeight
        const zoom = await nativeZoom(worker, page.url(), variant.factor)
        expect(zoom.factor).toBeCloseTo(variant.factor, 10)
        expect(zoom.settings).toMatchObject({ mode: "automatic", scope: "per-tab" })
        await expect.poll(async () => (await metrics(page)).innerWidth).toBe(original.innerWidth / variant.factor)
        const magnified = await metrics(page)
        expect(magnified.dpr / original.dpr).toBeCloseTo(variant.factor, 5)
        expect(magnified.visualScale).toBe(1)
        expect(magnified.htmlZoom).toBe("1")
        expect(magnified.bodyZoom).toBe("1")
        observations.push({ phase: "native-zoom", original, magnified, chromeTabs: zoom })
        await capture("overview")
        await reflow(page, h.workspace)

        const home = h.surface("home-workspace")
        const search = home.getByRole("textbox", { name: "Buscar código", exact: true })
        await search.fill("atlas-route")
        await home.getByRole("button", { name: "Buscar código", exact: true }).click()
        const explorer = h.surface("explorer")
        const selected = explorer.locator(`[data-node-id="${SYNTHETIC.anchor}"] button.atv-node-select`)
        await expect(selected).toBeEnabled()
        await selected.press("Enter")
        const inspector = h.surface("inspector")
        await expect(inspector).toHaveAttribute("data-selected-id", SYNTHETIC.anchor)
        await expect(explorer).toHaveAttribute("data-reading-layout", "exclusive")
        await expect(explorer.locator(".atv-map-area")).toHaveAttribute("inert", "")
        await reflow(page, inspector)
        await capture("object")

        await inspector.getByRole("button", { name: /^Fatos e candidatos/ }).click()
        await inspector.locator(`button[data-fact-key="${SYNTHETIC.fact}"]`).click()
        const detail = h.workspace.locator(`[data-fact-detail="${SYNTHETIC.fact}"]`)
        const note = detail.locator(".atv-fact-confidence-note")
        await expect(note).toContainText("O arquivo atual pode ser diferente da fonte registrada.")
        await note.scrollIntoViewIfNeeded()
        await reflow(page, note)
        observations.push({ phase: "fact-prose-layout", ...await proseLayout(note) })
        await capture("fact")
        const factUrl = page.url()
        h.identities({ fact: SYNTHETIC.fact, factRead: SYNTHETIC.manifest, source: null })
        const opener = detail.getByRole("button", { name: `Abrir fonte: ${SYNTHETIC.anchor}`, exact: true })
        await opener.click()
        const source = h.surface("source-reader")
        await expect(source.getByRole("heading", { level: 2, name: "atlas-route.ts", exact: true })).toBeVisible()
        h.identities({ source: SYNTHETIC.fact, sourcePath: SYNTHETIC.anchor, sourceRead: SYNTHETIC.manifest })
        await source.getByRole("button", { name: "Ler arquivo atual", exact: true }).click()
        const current = source.getByRole("heading", { level: 3, name: "Arquivo atual do projeto", exact: true })
        await expect(current).toBeFocused()
        await expect(source.locator("pre.atw-code")).toContainText("CURRENT SYNTHETIC WORKING-TREE CONTENT")
        await source.locator("[data-current-file-note]").scrollIntoViewIfNeeded()
        await reflow(page, source.locator("[data-current-file-note]"))
        observations.push({ phase: "current-prose-layout", ...await proseLayout(source.locator("[data-current-file-note]")) })
        await capture("current-source")

        const back = h.workspace.locator(".atw-panel-head").getByRole("button", { name: "Voltar para a afirmação", exact: true })
        await back.click()
        await expect(source).toHaveCount(0)
        await expect(page).toHaveURL(factUrl)
        await expect(opener).toBeFocused()
        await reachable(opener, observations)
        await capture("returned")
        h.identities({ fact: SYNTHETIC.fact, factRead: SYNTHETIC.manifest, source: null, sourcePath: null })
        expect(fixture.requests.filter((request) => request.method === "POST")).toEqual([])
        h.healthy([])
        const restored = await nativeZoom(worker, page.url(), 1)
        expect(restored.factor).toBe(1)
        await expect.poll(async () => (await metrics(page)).innerWidth).toBe(original.innerWidth)
        observations.push({ phase: "restored", browser: await metrics(page), chromeTabs: restored })
        completed = true
      } finally {
        try {
          if (!page.isClosed()) {
            try { observations.push({ phase: "final-native-frame", browser: await metrics(page),
              frame: await nativeFrame(page, testInfo, `browser-zoom-${variant.factor}-final-state`) }) }
            catch (error) { evidenceErrors.push({ phase: "final native frame", error: String(error) }) }
          } else evidenceErrors.push({ phase: "final native frame", error: "Page closed; retaining completed native zoom observations and original captures" })
          await testInfo.attach("native-browser-zoom.json", { contentType: "application/json", body: JSON.stringify({
            schemaVersion: 1, source: process.env.ATLAS_ASSISTIVE_SOURCE ?? process.env.GITHUB_SHA,
            method: "Bundled Chromium native chrome.tabs.setZoom, automatic per-tab; viewport:null, no CSS zoom or viewport/device scale emulation",
            factor: variant.factor, completed, observations, evidenceErrors,
            limits: "Portuguese production UI over declared synthetic backend; not the installed Desktop or a general WCAG certification",
          }, null, 2) })
          if (completed) expect(evidenceErrors).toEqual([])
          await h.finish(completed)
        } finally {
          try { await page.close() } finally { await fixture.dispose() }
        }
      }
    } finally {
      try { await context.close() } finally { await rm(profile, { recursive: true, force: true }) }
    }
  })
}

async function nativeZoom(worker: Worker, url: string, factor?: number) {
  return worker.evaluate(async ({ url, factor }) => {
    const api = (globalThis as unknown as { chrome: { tabs: {
      query(query: { url: string }): Promise<{ id?: number }[]>
      setZoomSettings(id: number, settings: { mode: string; scope: string }): Promise<void>
      setZoom(id: number, factor: number): Promise<void>
      getZoom(id: number): Promise<number>
      getZoomSettings(id: number): Promise<{ mode: string; scope: string; defaultZoomFactor: number }>
    } } }).chrome.tabs
    const tabs = await api.query({ url: new URL(url).origin + "/*" })
    if (tabs.length !== 1 || tabs[0].id === undefined) throw new Error("Expected one isolated Atlas browser tab")
    const id = tabs[0].id
    if (factor !== undefined) {
      await api.setZoomSettings(id, { mode: "automatic", scope: "per-tab" })
      await api.setZoom(id, factor)
    }
    return { tabId: id, factor: await api.getZoom(id), settings: await api.getZoomSettings(id) }
  }, { url, factor })
}

async function metrics(page: Page) {
  return page.evaluate(() => ({
    innerWidth, innerHeight, outerWidth, outerHeight, dpr: devicePixelRatio,
    visualScale: visualViewport?.scale,
    visualWidth: visualViewport?.width,
    htmlZoom: getComputedStyle(document.documentElement).zoom,
    bodyZoom: getComputedStyle(document.body).zoom,
    documentWidth: document.documentElement.scrollWidth,
  }))
}

async function reflow(page: Page, area: Locator) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), {
    message: "The reading page does not require horizontal document scrolling at native browser zoom",
  }).toBeLessThanOrEqual(1)
  await expect.poll(() => area.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return Math.max(0, -rect.left, rect.right - innerWidth, element.scrollWidth - element.clientWidth)
  }), { message: "The selected prose or reading surface reflows without horizontal clipping" }).toBeLessThanOrEqual(1)
}

async function reachable(element: Locator, observations: Record<string, unknown>[]) {
  let last: Record<string, unknown> | undefined
  try {
    await expect.poll(async () => {
      const state = await element.evaluate((node) => {
        const box = node.getBoundingClientRect()
        const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2)
        const visible = box.width > 0 && box.height > 0 && box.left >= -1 && box.right <= innerWidth + 1 &&
          box.top >= -1 && box.bottom <= innerHeight + 1 && !!hit && node.contains(hit)
        const ancestors: Record<string, unknown>[] = []
        for (let parent = node.parentElement; parent; parent = parent.parentElement) {
          const css = getComputedStyle(parent)
          ancestors.push({ tag: parent.tagName, class: parent.className, rect: parent.getBoundingClientRect().toJSON(),
            scrollTop: parent.scrollTop, scrollLeft: parent.scrollLeft, overflowX: css.overflowX, overflowY: css.overflowY })
        }
        return { visible, box: box.toJSON(), active: document.activeElement === node,
          hit: hit ? { tag: hit.tagName, class: hit.getAttribute("class"), text: hit.textContent?.slice(0, 250) } : null,
          viewport: { width: innerWidth, height: innerHeight }, ancestors }
      })
      last = state
      return state.visible
    }, { message: "The restored focus is visible and unobscured at browser zoom" }).toBe(true)
  } finally {
    observations.push({ phase: "returned-focus-geometry", ...last })
  }
}

async function nativeFrame(page: Page, info: TestInfo, name: string) {
  const session = await page.context().newCDPSession(page)
  try {
    const layout = await session.send("Page.getLayoutMetrics")
    // No clip rectangle or emulated metrics: native browser zoom changes the
    // CSS-to-DIP ratio, which the generic screenshot path otherwise crops.
    const response = await session.send("Page.captureScreenshot", {
      format: "png", fromSurface: true, captureBeyondViewport: false,
    })
    const bytes = Buffer.from(response.data, "base64")
    const file = info.outputPath(name + ".png")
    await writeFile(file, bytes)
    await info.attach(name, { path: file, contentType: "image/png" })
    return { file: name + ".png", pixelWidth: bytes.readUInt32BE(16), pixelHeight: bytes.readUInt32BE(20),
      sha256: createHash("sha256").update(bytes).digest("hex"), layout,
      method: "Original CDP Page.captureScreenshot visible surface; no clipping, resizing, animation suppression or image editing" }
  } finally {
    await session.detach()
  }
}

async function proseLayout(locator: Locator) {
  const result = await locator.evaluate((element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    const fragments: { left: number; right: number; top: number; bottom: number }[] = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      for (const box of range.getClientRects()) if (box.width && box.height)
        fragments.push({ left: box.left, right: box.right, top: box.top, bottom: box.bottom })
    }
    const clips: { overflowX: string; overflowY: string; canScrollVertically: boolean; horizontal: number; hiddenVertical: number }[] = []
    let canScrollVertically = false
    for (let node: Element | null = element; node; node = node.parentElement) {
      const css = getComputedStyle(node)
      const box = node.getBoundingClientRect()
      canScrollVertically ||= /auto|scroll/.test(css.overflowY) && node.scrollHeight > node.clientHeight + 1
      clips.push({ overflowX: css.overflowX, overflowY: css.overflowY, canScrollVertically,
        horizontal: /auto|scroll|hidden|clip/.test(css.overflowX) ? Math.max(0, ...fragments.flatMap((rect) => [box.left - rect.left, rect.right - box.right])) : 0,
        hiddenVertical: /hidden|clip/.test(css.overflowY) && !canScrollVertically ? Math.max(0, ...fragments.flatMap((rect) => [box.top - rect.top, rect.bottom - box.bottom])) : 0,
      })
    }
    return { text: element.textContent, fragments, clips,
      horizontal: Math.max(0, ...fragments.flatMap((rect) => [-rect.left, rect.right - innerWidth]), ...clips.map((clip) => clip.horizontal)),
      hiddenVertical: Math.max(0, ...clips.map((clip) => clip.hiddenVertical)),
      method: "Text ranges against horizontal clips; vertical scrollports may reveal successive lines, fixed hidden text may not be lost",
    }
  })
  expect(result.fragments.length).toBeGreaterThan(0)
  expect(result.horizontal).toBeLessThanOrEqual(1)
  expect(result.hiddenVertical).toBeLessThanOrEqual(1)
  return result
}
