import { createHash } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { expect, type Locator, type Page, type Request, type TestInfo } from "@playwright/test"
import { atlasHref, type AtlasViewId } from "../../src/orchestra/chapters/atlas/atlas-route"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import type { SyntheticAtlas } from "./atlas-v2-synthetic.fixture"

export type VisualVariant = {
  width: number
  height: number
  theme: "light" | "dark"
  locale?: "en" | "pt-BR"
}
export type CaptureHarness = ReturnType<typeof createCaptureHarness>
type GeometryViolation = {
  surface: string
  file: string
  area: string
  actual: number
  operator: "<=" | ">="
  expected: number
}

export function createCaptureHarness(page: Page, testInfo: TestInfo, fixture: SyntheticAtlas, variant: VisualVariant) {
  const errors: { type: string; message: string }[] = []
  const expectedConsoleErrors = new Map<string, number>()
  const captures: Record<string, unknown>[] = []
  const firstReadings: Record<string, unknown>[] = []
  const geometryViolations: GeometryViolation[] = []
  const panelReadiness: Record<string, unknown>[] = []
  const journeys: string[] = []
  const bootstrapPaths = [
    "/api/reference",
    "/api/permission/request",
    "/api/question/request",
    "/api/provider",
    "/api/model",
    "/api/model/default",
  ]
  const bootstrapFinished = new Set<string>()
  const bootstrapPending = new Map<Request, number>()
  let bootstrapGeneration = 0
  let loadingMainDocument = false
  const bootstrapPath = (request: Request) => {
    const url = new URL(request.url())
    return bootstrapPaths.includes(url.pathname) && url.searchParams.get("location[directory]") === SYNTHETIC.directory
      ? url.pathname
      : undefined
  }
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) loadingMainDocument = true
    if (bootstrapPath(request)) bootstrapPending.set(request, bootstrapGeneration)
  })
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame() || !loadingMainDocument) return
    loadingMainDocument = false
    bootstrapGeneration++
    bootstrapFinished.clear()
    bootstrapPending.clear()
  })
  page.on("requestfinished", (request) => {
    const path = bootstrapPath(request)
    if (path && bootstrapPending.get(request) === bootstrapGeneration) bootstrapFinished.add(path)
    bootstrapPending.delete(request)
  })
  page.on("requestfailed", (request) => bootstrapPending.delete(request))
  page.on("pageerror", (error) => errors.push({ type: "pageerror", message: error.message }))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push({ type: "console", message: message.text() })
  })
  const workspace = page.locator('.atw-workspace[data-atlas-experience="2"]')
  const surface = (name: string) => workspace.locator(`[data-atlas-v2="${name}"]`)
  const closeLabel = variant.locale === "en" ? "Close" : "Fechar"

  async function ready(locale = variant.locale ?? "pt-BR") {
    await expect(workspace).toHaveAttribute("data-manifest-id", SYNTHETIC.manifest)
    await expect(page.locator("html")).toHaveAttribute("data-color-scheme", variant.theme)
    await expect(page.locator("html")).toHaveAttribute("lang", locale)
    // A chapter can render before the shell's deferred bootstrap finishes. Each
    // deep-link capture waits for those actual reads before another document load;
    // aborting the preceding document would manufacture a Transport console error.
    await expect.poll(() => bootstrapPaths.filter((path) => !bootstrapFinished.has(path))).toEqual([])
    await expect.poll(() => bootstrapPending.size).toBe(0)
  }
  async function go(view: AtlasViewId, query: Record<string, string> = {}, param = "") {
    await page.goto(
      atlasHref(view, param, { experience: "2", scope: SYNTHETIC.scope, target: SYNTHETIC.scope, ...query }),
    )
    await ready()
  }
  async function panelChrome(phase: string) {
    const panel = workspace.locator(".atw-inspector")
    await expect(panel.locator(".atw-panel-head")).toBeVisible()
    await expect(panel.getByRole("button", { name: closeLabel, exact: true })).toBeVisible()
    let measurement: Record<string, unknown> | undefined
    await expect
      .poll(
        async () => {
          const value = await panel.evaluate((element, closeLabel) => {
            const main = element.closest<HTMLElement>(".atw-main")!
            const bar = element
              .closest(".atw-workspace")!
              .querySelector<HTMLElement>(":scope > .atw-investigation-bar")
            const header = element.querySelector<HTMLElement>(".atw-panel-head")!
            const close = header.querySelector<HTMLButtonElement>(`button[aria-label="${closeLabel}"]`)!
            const bounds = main.getBoundingClientRect()
            const top = Math.max(bounds.top, bar?.getBoundingClientRect().bottom ?? bounds.top, 0)
            const bottom = Math.min(bounds.bottom, innerHeight)
            const inside = (node: HTMLElement) => {
              const box = node.getBoundingClientRect()
              const hit = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2)
              return {
                top: box.top,
                bottom: box.bottom,
                left: box.left,
                right: box.right,
                usable:
                  box.top >= top - 1 &&
                  box.bottom <= bottom + 1 &&
                  box.left >= bounds.left - 1 &&
                  box.right <= bounds.right + 1 &&
                  !!hit &&
                  node.contains(hit),
              }
            }
            return {
              area: { top, bottom },
              mainScrollTop: main.scrollTop,
              header: inside(header),
              close: inside(close),
            }
          }, closeLabel)
          measurement = value
          return { header: value.header.usable, close: value.close.usable }
        },
        { message: `Inspector header and close remain usable: ${phase}` },
      )
      .toEqual({ header: true, close: true })
    panelReadiness.push({ phase, url: page.url(), measurement })
  }
  async function returnedFocus() {
    await expect
      .poll(() =>
        workspace.evaluate((root) => {
          const active = document.activeElement
          const main = root.closest<HTMLElement>(".atw-main")!
          if (!(active instanceof HTMLElement) || (active !== main && !root.contains(active))) return false
          if (active === main) return true
          const bar = root.querySelector<HTMLElement>(":scope > .atw-investigation-bar")
          const area = main.getBoundingClientRect()
          const bounds = active.getBoundingClientRect()
          const clip = {
            left: Math.max(0, area.left), right: Math.min(innerWidth, area.right),
            top: bar?.contains(active) ? Math.max(0, area.top) : Math.max(0, area.top, bar?.getBoundingClientRect().bottom ?? area.top),
            bottom: Math.min(area.bottom, innerHeight),
          }
          for (let parent = active.parentElement; parent; parent = parent.parentElement) {
            const style = getComputedStyle(parent)
            const rect = parent.getBoundingClientRect()
            if (/auto|scroll|hidden|clip/.test(style.overflowX)) {
              clip.left = Math.max(clip.left, rect.left)
              clip.right = Math.min(clip.right, rect.right)
            }
            if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
              clip.top = Math.max(clip.top, rect.top)
              clip.bottom = Math.min(clip.bottom, rect.bottom)
            }
          }
          const tabs = active.closest(".atv-inspector-body")?.querySelector<HTMLElement>(".atv-inspector-tabs")
          if (tabs && !tabs.contains(active) && tabs.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING)
            clip.top = Math.max(clip.top, tabs.getBoundingClientRect().bottom)
          const visibleTop = Math.max(clip.top, bounds.top)
          const visibleBottom = Math.min(clip.bottom, bounds.bottom)
          const oversizedFact = active.hasAttribute("data-fact-key") && bounds.height > clip.bottom - clip.top
          const vertical = oversizedFact
            ? visibleBottom - visibleTop >= Math.min(44, clip.bottom - clip.top)
            : bounds.top >= clip.top - 1 && bounds.bottom <= clip.bottom + 1
          const hit = document.elementFromPoint((bounds.left + bounds.right) / 2, (visibleTop + visibleBottom) / 2)
          return bounds.width > 0 && bounds.height > 0 && clip.bottom > clip.top &&
            bounds.left >= clip.left - 1 && bounds.right <= clip.right + 1 && vertical && !!hit && active.contains(hit)
        }),
      )
      .toBe(true)
  }
  async function capture(name: string, target: Locator, options: { preserveViewport?: boolean; reviewViewport?: boolean } = {}) {
    await expect(target).toBeVisible()
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    // Other document surfaces retain their reading frame. Map geometry belongs
    // to its camera and is never repaired by the capture helper.
    const framing = await target.evaluate((element, options) => {
      // Panel position belongs to the product. Never repair it while capturing.
      if (element.closest(".atw-inspector")) return "product-panel-position"
      if (options.reviewViewport) return "detail-framed-for-review"
      if (options.preserveViewport) return "landing-viewport-preserved"
      if (element.closest('[data-atlas-v2="explorer"][data-presentation="map"]')) return "map-camera-preserved"
      const heading = element.querySelector("h1, h2, h3") ?? element
      heading.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })
      return "document-heading-framed"
    }, options)
    if (framing === "product-panel-position") await panelChrome(`capture:${name}`)
    const layout = await page.evaluate(() => {
      const root = document.querySelector('.atw-workspace[data-atlas-experience="2"]')
      if (!(root instanceof HTMLElement)) throw new Error("Atlas workspace is not mounted")
      const bound = root.getBoundingClientRect()
      const families = [...document.fonts].filter((font) => font.status === "loaded").map((font) => font.family)
      const primary = root
        .closest('[data-component="orchestra-atlas"]')
        ?.querySelector<HTMLElement>('[data-atlas-v2="navigation"]')
      if (!primary) throw new Error("Atlas navigation is not mounted")
      const primaryNavigation = {
        options: [...primary.querySelectorAll<HTMLElement>(".atw-nav-primary a")].map(
          (link) => link.dataset.atlasDestination,
        ),
        active: [...primary.querySelectorAll<HTMLElement>('a[aria-current="page"]')].map(
          (link) => link.dataset.atlasDestination,
        ),
      }
      const navigation = root.querySelector<HTMLElement>(".atw-content > .atw-perspectives")
      const navigationBounds = navigation?.getBoundingClientRect()
      const perspectiveNavigation =
        navigation && navigationBounds && navigation.getClientRects().length
          ? {
              left: navigationBounds.left + navigation.clientLeft,
              right: navigationBounds.left + navigation.clientLeft + navigation.clientWidth,
              scrollLeft: navigation.scrollLeft,
              options: [...navigation.querySelectorAll<HTMLElement>("button")].map(
                (button) => button.dataset.atlasPerspective,
              ),
              active: [...navigation.querySelectorAll<HTMLElement>('button[aria-current="page"]')].map((button) => {
                const bounds = button.getBoundingClientRect()
                return { id: button.dataset.atlasPerspective, left: bounds.left, right: bounds.right }
              }),
            }
          : null
      const containers = [
        ...root.querySelectorAll<HTMLElement>(".atw-content, .atw-inspector, .atw-panel-body, .atlas-v2:not([hidden])"),
      ]
        .filter((node) => node.getClientRects().length && getComputedStyle(node).visibility !== "hidden")
        .map((node) => ({
          name: node.getAttribute("data-atlas-v2") ?? node.className,
          width: node.clientWidth,
          scrollWidth: node.scrollWidth,
          overflowX: getComputedStyle(node).overflowX,
          containerName: getComputedStyle(node).containerName,
          readingSurface: node.matches(".atw-panel-body"),
        }))
      const typography = [...root.querySelectorAll<HTMLElement>("h1, h2, .atw-project strong")]
        .filter((node) => node.getClientRects().length)
        .slice(0, 12)
        .map((node) => {
          const style = getComputedStyle(node)
          return {
            text: node.textContent,
            family: style.fontFamily,
            size: style.fontSize,
            weight: style.fontWeight,
            lineHeight: style.lineHeight,
          }
        })
      return {
        viewport: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        workspace: { left: bound.left, right: bound.right },
        fonts: { status: document.fonts.status, loaded: [...new Set(families)] },
        typography,
        containers,
        primaryNavigation,
        perspectiveNavigation,
      }
    })
    const file = `atlas-v2-synthetic-${name}-${variant.width}-${variant.theme}.png`
    const captureViolations: GeometryViolation[] = []
    const checkGeometry = (area: string, actual: number, operator: GeometryViolation["operator"], expected: number) => {
      const within = Number.isFinite(actual) && (operator === "<=" ? actual <= expected : actual >= expected)
      if (!within) captureViolations.push({ surface: name, file, area, actual, operator, expected })
    }
    // Collect only geometry so every affected surface retains a PNG and the run
    // can inspect subsequent screens. healthy() still requires zero violations.
    // Identity, interaction, source, font and console checks remain hard assertions.
    // Local code, table and map scroll areas are permitted; containing surfaces may not escape.
    checkGeometry("document horizontal overflow", layout.documentWidth, "<=", variant.width + 1)
    checkGeometry("workspace left edge", layout.workspace.left, ">=", -1)
    checkGeometry("workspace right edge", layout.workspace.right, "<=", variant.width + 1)
    for (const container of layout.containers)
      if (container.readingSurface || !/auto|scroll/.test(container.overflowX))
        checkGeometry(`unintended overflow in ${container.name}`, container.scrollWidth, "<=", container.width + 1)
    expect(layout.primaryNavigation.options, "Overview, Explore, Facts, Memory and Ownership are independent primary destinations").toEqual([
      "overview",
      "explore",
      "facts",
      "memory",
      "ownership",
    ])
    expect(layout.primaryNavigation.active, "One Atlas destination is current").toHaveLength(1)
    if (layout.perspectiveNavigation) {
      const navigation = layout.perspectiveNavigation
      expect(navigation.options, "All secondary investigations remain available").toEqual([
        "map",
        "knowledge",
        "screens",
        "flows",
        "changes",
        "proposals",
      ])
      const url = new URL(page.url())
      const requested = url.searchParams.get("surface")
      const routeView = url.pathname.split("/").filter(Boolean).at(-1)
      const perspective =
        routeView === "how" || routeView === "architecture"
          ? "flows"
          : ["map", "knowledge", "screens", "flows", "changes", "proposals"].includes(requested ?? "")
            ? requested
            : url.searchParams.get("corpus") === "genesis"
              ? "knowledge"
              : "map"
      expect(navigation.active.map((active) => active.id), "The selected secondary investigation matches the route").toEqual(
        [perspective],
      )
      for (const active of navigation.active) {
        checkGeometry(`active ${active.id} tab left edge`, active.left, ">=", navigation.left - 1)
        checkGeometry(`active ${active.id} tab right edge`, active.right, "<=", navigation.right + 1)
      }
    }
    geometryViolations.push(...captureViolations)
    expect(layout.fonts.status).toBe("loaded")
    expect(layout.fonts.loaded.length, "Bundled fonts should load in the production capture").toBeGreaterThan(0)
    for (const heading of layout.typography) expect(heading.family).not.toMatch(/^"?Times New Roman"?(?:,|$)/)
    const path = testInfo.outputPath(file)
    const bytes = await page.screenshot({ path, fullPage: false, animations: "disabled" })
    await testInfo.attach(file, { path, contentType: "image/png" })
    const url = new URL(page.url())
    captures.push({
      file,
      surface: name,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      url: url.pathname + url.search,
      viewport: variant,
      provenance: "synthetic-ui-fixture",
      framing,
      catalogManifestId: await workspace.getAttribute("data-manifest-id"),
      identities: Object.fromEntries(url.searchParams),
      layout,
      geometryViolations: captureViolations,
    })
  }
  async function firstReading(name: string, evidence: Locator) {
    // Record the actual landing position. Do not scroll, focus or frame the surface here.
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    const file = `atlas-v2-synthetic-${name}-initial-${variant.width}-${variant.theme}.png`
    const path = testInfo.outputPath(file)
    const box = await evidence.boundingBox()
    const scrollTop = await page.locator(".atlas-main.atw-main").evaluate((element) => element.scrollTop)
    const bytes = await page.screenshot({ path, fullPage: false, animations: "disabled" })
    await testInfo.attach(file, { path, contentType: "image/png" })
    firstReadings.push({
      file,
      surface: name,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      viewport: variant,
      evidence: box,
      scrollTop,
      adjustedByCapture: false,
    })
  }
  async function closePanel() {
    const panel = workspace.locator(".atw-inspector")
    await panelChrome("before-close-click")
    await panel.getByRole("button", { name: closeLabel, exact: true }).click()
    await expect(panel).toHaveCount(0)
    await returnedFocus()
  }
  function identities(expected: Record<string, string | null>) {
    const query = new URL(page.url()).searchParams
    for (const [key, value] of Object.entries(expected)) expect(query.get(key), `URL identity: ${key}`).toBe(value)
  }
  async function finish(completed: boolean) {
    const file = testInfo.outputPath("atlas-v2-synthetic-capture-manifest.json")
    await writeFile(
      file,
      JSON.stringify(
        {
          schemaVersion: 1,
          contract: "AT2-R1",
          bundle: testInfo.config.metadata.bundle,
          purpose: "Production UI review over declared synthetic scenarios. Not native evidence or visual acceptance.",
          automation: completed ? "COMPLETED" : "INCOMPLETE",
          independentVisualReview: "PENDING",
          humanFormativeEvidence: "NOT_REQUESTED_FIVE_AGENT_REVIEW",
          agentTaskTiming: "NOT_MEASURED_BY_THIS_UI_TEST",
          variant,
          provenance: fixture.provenance,
          eventTransport: fixture.eventStream.snapshot(),
          captures,
          firstReadings,
          geometryViolations,
          panelReadiness,
          journeys,
          requests: fixture.requests,
          fileReads: fixture.files,
          unexpectedEndpoints: fixture.unexpected,
          browserErrors: errors,
          expectedConsoleErrors: Object.fromEntries(expectedConsoleErrors),
        },
        null,
        2,
      ) + "\n",
    )
    await testInfo.attach("Atlas synthetic UI capture provenance", { path: file, contentType: "application/json" })
    if (!completed && !page.isClosed()) {
      // The fixture closes its page before stopping the persistent event stream.
      // Retain the failed UI state before that teardown prevents runner screenshots.
      const path = testInfo.outputPath("atlas-v2-synthetic-incomplete.png")
      await page.screenshot({ path, fullPage: false, animations: "disabled" })
      await testInfo.attach("Atlas incomplete synthetic journey", { path, contentType: "image/png" })
    }
  }
  function healthy(
    required: readonly string[] = [
      "home",
      "map-selection",
      "ownership",
      "facts",
      "review-changed",
      "memory",
      "activity",
      "operations-health",
      "discovery-empty",
      "query-result",
      "screens",
      "flow-step-one",
      "impact",
      "proposal",
      "context-preview",
    ],
  ) {
    const covered = new Set(captures.map((capture) => capture.surface))
    for (const surface of required)
      expect(covered.has(surface), `Missing required production UI capture: ${surface}`).toBe(true)
    expect(fixture.unexpected, "Every Atlas endpoint in this UI scenario must be explicitly configured").toEqual([])
    for (const [message, count] of expectedConsoleErrors)
      expect(
        errors.filter((error) => error.type === "console" && error.message === message),
        `Expected console error: ${message}`,
      ).toHaveLength(count)
    expect(
      errors.filter((error) => error.type !== "console" || !expectedConsoleErrors.has(error.message)),
      "Unexpected browser JavaScript and console errors",
    ).toEqual([])
    expect(geometryViolations, "Unintended geometry violations; each entry identifies its retained PNG").toEqual([])
  }
  function expectConsoleError(message: string, count = 1) {
    expect(Number.isInteger(count) && count > 0, "Expected console errors require an exact positive count").toBe(true)
    expectedConsoleErrors.set(message, (expectedConsoleErrors.get(message) ?? 0) + count)
  }
  return {
    page,
    fixture,
    workspace,
    surface,
    ready,
    go,
    capture,
    firstReading,
    closePanel,
    panelChrome,
    returnedFocus,
    identities,
    finish,
    healthy,
    expectConsoleError,
    journeys,
    captures,
    variant,
  }
}
