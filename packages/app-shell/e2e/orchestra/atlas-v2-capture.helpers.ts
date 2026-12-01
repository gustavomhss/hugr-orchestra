import { createHash } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test"
import { atlasHref, type AtlasViewId } from "../../src/orchestra/chapters/atlas/atlas-route"
import { SYNTHETIC } from "./atlas-v2-synthetic.data"
import type { SyntheticAtlas } from "./atlas-v2-synthetic.fixture"

export type VisualVariant = { width: number; height: number; theme: "light" | "dark" }
export type CaptureHarness = ReturnType<typeof createCaptureHarness>

export function createCaptureHarness(page: Page, testInfo: TestInfo, fixture: SyntheticAtlas, variant: VisualVariant) {
  const errors: { type: string; message: string }[] = []
  const captures: Record<string, unknown>[] = []
  const journeys: string[] = []
  page.on("pageerror", (error) => errors.push({ type: "pageerror", message: error.message }))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push({ type: "console", message: message.text() })
  })
  const workspace = page.locator('.atw-workspace[data-atlas-experience="2"]')
  const surface = (name: string) => workspace.locator(`[data-atlas-v2="${name}"]`)

  async function ready() {
    await expect(workspace).toHaveAttribute("data-manifest-id", SYNTHETIC.manifest)
    await expect(page.locator("html")).toHaveAttribute("data-color-scheme", variant.theme)
    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR")
  }
  async function go(view: AtlasViewId, query: Record<string, string> = {}, param = "") {
    await page.goto(
      atlasHref(view, param, { experience: "2", scope: SYNTHETIC.scope, target: SYNTHETIC.scope, ...query }),
    )
    await ready()
  }
  async function capture(name: string, target: Locator) {
    await expect(target).toBeVisible()
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    // Keep the inspected content inside the captured viewport, including details below a narrow layout's fold.
    await target.evaluate((element) => {
      const heading = element.querySelector("h1, h2, h3") ?? element
      heading.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })
    })
    const layout = await page.evaluate(() => {
      const root = document.querySelector('.atw-workspace[data-atlas-experience="2"]')
      if (!(root instanceof HTMLElement)) throw new Error("Atlas workspace is not mounted")
      const bound = root.getBoundingClientRect()
      const families = [...document.fonts].filter((font) => font.status === "loaded").map((font) => font.family)
      const containers = [
        ...root.querySelectorAll<HTMLElement>(".atw-content, .atw-inspector, .atlas-v2:not([hidden])"),
      ]
        .filter((node) => node.getClientRects().length && getComputedStyle(node).visibility !== "hidden")
        .map((node) => ({
          name: node.getAttribute("data-atlas-v2") ?? node.className,
          width: node.clientWidth,
          scrollWidth: node.scrollWidth,
          overflowX: getComputedStyle(node).overflowX,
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
      }
    })
    // Local code, table and map scroll areas are permitted. The page and containing surfaces may not escape.
    expect(layout.documentWidth, `${name}: document horizontal overflow`).toBeLessThanOrEqual(variant.width + 1)
    expect(layout.workspace.left, `${name}: workspace left edge`).toBeGreaterThanOrEqual(-1)
    expect(layout.workspace.right, `${name}: workspace right edge`).toBeLessThanOrEqual(variant.width + 1)
    for (const container of layout.containers)
      if (!/auto|scroll/.test(container.overflowX))
        expect(container.scrollWidth, `${name}: unintended overflow in ${container.name}`).toBeLessThanOrEqual(
          container.width + 1,
        )
    expect(layout.fonts.status).toBe("loaded")
    expect(layout.fonts.loaded.length, "Bundled fonts should load in the production capture").toBeGreaterThan(0)
    for (const heading of layout.typography) expect(heading.family).not.toMatch(/^"?Times New Roman"?(?:,|$)/)
    const file = `atlas-v2-synthetic-${name}-${variant.width}-${variant.theme}.png`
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
      catalogManifestId: SYNTHETIC.manifest,
      identities: Object.fromEntries(url.searchParams),
      layout,
    })
  }
  async function closePanel() {
    const panel = workspace.locator(".atw-inspector")
    await panel.getByRole("button", { name: "Fechar", exact: true }).click()
    await expect(panel).toHaveCount(0)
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
          humanFormativeEvidence: "EXTERNAL_PENDING",
          variant,
          provenance: fixture.provenance,
          captures,
          journeys,
          requests: fixture.requests,
          fileReads: fixture.files,
          unexpectedEndpoints: fixture.unexpected,
          browserErrors: errors,
        },
        null,
        2,
      ) + "\n",
    )
    await testInfo.attach("Atlas synthetic UI capture provenance", { path: file, contentType: "application/json" })
  }
  function healthy() {
    const covered = new Set(captures.map((capture) => capture.surface))
    for (const surface of [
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
    ])
      expect(covered.has(surface), `Missing required production UI capture: ${surface}`).toBe(true)
    expect(fixture.unexpected, "Every Atlas endpoint in this UI scenario must be explicitly configured").toEqual([])
    expect(errors, "Browser JavaScript and console errors").toEqual([])
  }
  return {
    page,
    fixture,
    workspace,
    surface,
    ready,
    go,
    capture,
    closePanel,
    identities,
    finish,
    healthy,
    journeys,
    captures,
    variant,
  }
}
