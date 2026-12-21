import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { writeFileSync } from "node:fs"
import type { CDPSession, Locator, Page, TestInfo } from "@playwright/test"
import { expect } from "../benchmark"
import type { observeAtlasEventTiming } from "./atlas-event-timing"

export type AtlasOperation = "localSelection" | "cachedScope" | "indexedFirstUsefulMap"
export interface AtlasExpectedView {
  manifestId: string
  scope: string
  card: string
  selection: string | null
}
interface InputStamp {
  timeOrigin: number
  eventTimeStamp: number
  handlerObservedAt: number
  isTrusted: boolean
}
declare global {
  interface Window {
    __atlasPerformanceInput?: InputStamp
  }
}

export interface AtlasSample {
  operation: AtlasOperation
  index: number
  expected: AtlasExpectedView
  state: "measuring" | "observed" | "failed"
  input?: InputStamp
  timeOrigin?: number
  domReadyObservationMs?: number
  usefulBitmapReceiptMs?: number
  bitmap?: { path: string; sha256: string; bytes: number; review: "PENDING" }
  before?: Awaited<ReturnType<typeof inspectView>>
  after?: Awaited<ReturnType<typeof inspectView>>
  error?: string
  eventTiming?: Awaited<ReturnType<Awaited<ReturnType<typeof observeAtlasEventTiming>>["finish"]>>
  resources?: unknown[]
}

export const targets: Record<AtlasOperation, number> = {
  localSelection: 100,
  cachedScope: 500,
  indexedFirstUsefulMap: 2000,
}
export const samplesPerOperation = 34

export function nodeCard(page: Page, id: string) {
  return page
    .locator('[data-atlas-v2="explorer"] :is(.atv-map-positioned-node[data-lane="inside"], .atv-lane-inside)')
    .locator(`article[data-node-id=${JSON.stringify(id)}]`)
}

async function assertView(page: Page, expected: AtlasExpectedView) {
  const workspace = page.locator('.atw-workspace[data-atlas-experience="2"]')
  const explorer = workspace.locator('[data-atlas-v2="explorer"]')
  await expect(workspace).toHaveAttribute("data-manifest-id", expected.manifestId)
  await expect(workspace.locator(".atw-map-breadcrumb > summary")).toHaveAttribute("title", expected.scope)
  await expect(workspace.locator(".atw-map-breadcrumb h1")).toBeVisible()
  const viewport = explorer.locator('.atv-canvas-scroll[data-presentation="map"]')
  await expect(viewport).toBeVisible()
  await expect(viewport).toHaveAttribute("data-ready", "true")
  await expect.poll(() => viewport.evaluate((element) => {
    const k = Number(element.dataset.cameraK)
    const x = Number(element.dataset.cameraX)
    const y = Number(element.dataset.cameraY)
    const world = element.querySelector<HTMLElement>(".atv-canvas")
    if (!world || ![k, x, y].every(Number.isFinite) || k <= 0 || !element.clientWidth || !element.clientHeight) return false
    const matrix = new DOMMatrixReadOnly(getComputedStyle(world).transform)
    return world.offsetWidth > 0 && world.offsetHeight > 0 &&
      Math.abs(matrix.a - k) < 0.001 && Math.abs(matrix.d - k) < 0.001 &&
      Math.abs(matrix.e - x) < 0.01 && Math.abs(matrix.f - y) < 0.01
  })).toBe(true)
  await expect(nodeCard(page, expected.card)).toBeInViewport({ ratio: 0.5 })
  const inspector = explorer.locator('[data-atlas-v2="inspector"]')
  if (expected.selection) {
    await expect(inspector).toHaveAttribute("data-selected-id", expected.selection)
    await expect(inspector).toBeInViewport({ ratio: 0.5 })
    await expect(nodeCard(page, expected.selection).locator(".atv-node-select")).toHaveAttribute("aria-pressed", "true")
  } else await expect(inspector).toHaveCount(0)
}

export async function readyView(page: Page, expected: AtlasExpectedView) {
  await assertView(page, expected)
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
}

/** Attach before the action. Event timeStamp retains queueing before our handler executes. */
export async function armClick(action: Locator) {
  await action.scrollIntoViewIfNeeded()
  await action.evaluate((element) => {
    delete window.__atlasPerformanceInput
    element.addEventListener(
      "click",
      (event) => {
        window.__atlasPerformanceInput = {
          timeOrigin: performance.timeOrigin,
          eventTimeStamp: event.timeStamp,
          handlerObservedAt: performance.now(),
          isTrusted: event.isTrusted,
        }
      },
      { once: true, capture: true },
    )
  })
}

export async function captureUsefulBitmap(page: Page, cdp: CDPSession, testInfo: TestInfo, sample: AtlasSample) {
  await assertView(page, sample.expected)
  const before = await inspectView(page, true)
  sample.before = before
  validateView(before, sample.expected)
  const input =
    sample.operation === "indexedFirstUsefulMap" ? undefined : await page.evaluate(() => window.__atlasPerformanceInput)
  if (sample.operation !== "indexedFirstUsefulMap") {
    assert.ok(input, "The instrumented click was not observed")
    assert.equal(input.isTrusted, true)
    assert.equal(input.timeOrigin, before.timeOrigin, "Input navigation changed the browser clock")
    assert.ok(input.eventTimeStamp >= 0 && input.eventTimeStamp <= input.handlerObservedAt)
    sample.input = input
  }
  const start = input?.eventTimeStamp ?? 0
  sample.timeOrigin = before.timeOrigin
  sample.domReadyObservationMs = before.now - start
  const bitmap = await cdp.send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: false,
  })
  const bytes = Buffer.from(bitmap.data, "base64")
  const path = testInfo.outputPath(`${sample.operation}-${String(sample.index).padStart(3, "0")}.png`)
  sample.bitmap = {
    path,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.byteLength,
    review: "PENDING",
  }
  try {
    assert.ok(bytes.byteLength > 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    const after = await inspectView(page)
    sample.after = after
    sample.usefulBitmapReceiptMs = after.now - start
    validateView(after, sample.expected)
    assert.equal(after.timeOrigin, before.timeOrigin, "The bitmap receipt must belong to the same document")
    assert.ok(sample.usefulBitmapReceiptMs >= sample.domReadyObservationMs)
    sample.state = "observed"
  } finally {
    writeFileSync(path, bytes)
  }
}

async function inspectView(page: Page, waitForFonts = false) {
  return page.evaluate((waitForFonts) => {
    const inspect = () => {
      const workspace = document.querySelector('.atw-workspace[data-atlas-experience="2"]')
      const explorer = workspace?.querySelector('[data-atlas-v2="explorer"]')
      const inspector = explorer?.querySelector('[data-atlas-v2="inspector"]')
      const cards = [...(explorer?.querySelectorAll(':is(.atv-map-positioned-node[data-lane="inside"], .atv-lane-inside) article[data-node-id]') ?? [])].map((card) => {
        const rect = card.getBoundingClientRect()
        return {
          id: card.getAttribute("data-node-id"),
          text: card.textContent,
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          pressed: card.querySelector(".atv-node-select")?.getAttribute("aria-pressed") === "true",
        }
      })
      const navigation = performance.getEntriesByType("navigation")[0]
      return {
        timeOrigin: performance.timeOrigin,
        now: performance.now(),
        url: location.href,
        manifestId: workspace?.getAttribute("data-manifest-id") ?? null,
        scope: workspace?.querySelector(".atw-map-breadcrumb > summary")?.getAttribute("title") ?? explorer?.querySelector("h1")?.getAttribute("title") ?? null,
        selection: inspector?.getAttribute("data-selected-id") ?? null,
        inspectorText: inspector?.textContent ?? null,
        presentation: explorer?.querySelector("[data-presentation]")?.getAttribute("data-presentation") ?? null,
        devicePixelRatio,
        viewport: { width: innerWidth, height: innerHeight },
        browserLocale: {
          language: navigator.language,
          languages: [...navigator.languages],
          intl: Intl.DateTimeFormat().resolvedOptions().locale,
        },
        fonts: document.fonts.status,
        cards,
        navigation: navigation instanceof PerformanceNavigationTiming ? navigation.toJSON() : null,
      }
    }
    return waitForFonts ? document.fonts.ready.then(inspect) : inspect()
  }, waitForFonts)
}

function validateView(view: Awaited<ReturnType<typeof inspectView>>, expected: AtlasExpectedView) {
  assert.equal(view.manifestId, expected.manifestId)
  assert.equal(view.scope, expected.scope)
  assert.equal(view.selection, expected.selection)
  assert.equal(view.presentation, "map")
  assert.equal(view.devicePixelRatio, 1)
  assert.deepEqual(view.viewport, { width: 1440, height: 900 })
  assert.equal(view.fonts, "loaded")
  assert.ok(view.cards.some((card) => card.id === expected.card && card.width > 0 && card.height > 0))
  if (expected.selection) assert.ok(view.cards.some((card) => card.id === expected.selection && card.pressed))
}

export function summarizeAtlasSamples(samples: readonly AtlasSample[]) {
  return Object.fromEntries(
    Object.entries(targets).map(([name, budgetP95ms]) => {
      const operation = name as AtlasOperation
      const rows = samples.filter((sample) => sample.operation === operation)
      const observed = rows.filter((sample) => sample.state === "observed")
      const values = observed
        .flatMap((sample) => (sample.usefulBitmapReceiptMs === undefined ? [] : [sample.usefulBitmapReceiptMs]))
        .sort((a, b) => a - b)
      const p95 = values.length ? values[Math.ceil(values.length * 0.95) - 1] : null
      const complete = rows.length === samplesPerOperation && values.length === samplesPerOperation
      return [
        operation,
        {
          planned: samplesPerOperation,
          attempted: rows.length,
          observed: observed.length,
          failed: rows.filter((sample) => sample.state !== "observed").length,
          notAttempted: samplesPerOperation - rows.length,
          budgetP95ms,
          usefulBitmapReceiptP95ms: p95,
          percentile: "nearest-rank",
          numericalEvidence: !complete
            ? "INCOMPLETE"
            : p95 !== null && p95 !== undefined && p95 <= budgetP95ms
              ? "UPPER_BOUND_WITHIN_TARGET"
              : "UPPER_BOUND_OVER_TARGET_NOT_CERTIFIED",
          bitmapReview: "PENDING",
          qualification: "NOT_CERTIFIED",
        },
      ]
    }),
  )
}


