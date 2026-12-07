import { expect, type Locator } from "./playwright"
import type { Page } from "./playwright"
import type { Evidence } from "./evidence"

// Observation only: never use hidden-container scrolling to pretend that an
// offscreen transformed card can be clicked. Record the real frame and hit.
async function readMap(explorer: Locator) {
  return explorer.evaluate((root) => {
    const view = root.querySelector<HTMLElement>(".atv-canvas-scroll")!
    const frame = view.getBoundingClientRect()
    const rect = (box: DOMRect) => ({ left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height })
    const chrome = [...root.querySelectorAll<HTMLElement>(".atv-map-toolbar, .atv-map-pagination, .atv-map-camera, .atv-map-footer")]
      .map((element) => ({ className: element.className, ...rect(element.getBoundingClientRect()) }))
      .filter((box) => box.width > 0 && box.height > 0)
    const cards = [...root.querySelectorAll<HTMLElement>(".atv-map-positioned-node article[data-node-id]")].map((card) => {
      const button = card.querySelector<HTMLElement>(".atv-node-select")!
      const title = card.querySelector<HTMLElement>(".atv-node-title strong")!
      const box = card.getBoundingClientRect()
      const text = title.getBoundingClientRect()
      const action = button.getBoundingClientRect()
      const point = { x: (action.left + action.right) / 2, y: (action.top + action.bottom) / 2 }
      const receiver = document.elementFromPoint(point.x, point.y)
      const hit = (x: number, y: number) => button.contains(document.elementFromPoint(x, y))
      const full = box.left >= Math.max(0, frame.left) && box.right <= Math.min(innerWidth, frame.right)
        && box.top >= Math.max(0, frame.top) && box.bottom <= Math.min(innerHeight, frame.bottom)
      return { id: card.dataset.nodeId, box: rect(box), title: title.textContent,
        center: point, receiver: receiver?.closest<HTMLElement>("[data-node-id]")?.dataset.nodeId ?? receiver?.className ?? null,
        exposed: full && hit(point.x, point.y) && hit(text.left + 2, (text.top + text.bottom) / 2)
          && hit(text.right - 2, (text.top + text.bottom) / 2) }
    })
    return { viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio }, frame: rect(frame),
      camera: { x: Number(view.dataset.cameraX), y: Number(view.dataset.cameraY), k: Number(view.dataset.cameraK) },
      scroll: { x: view.scrollLeft, y: view.scrollTop }, chrome, cards }
  })
}

export async function readInitialMap(page: Page, explorer: Locator, evidence: Evidence, label: string) {
  await expect(explorer.locator(".atv-canvas-scroll")).toHaveAttribute("data-ready", "true")
  await evidence.capture(page, `map-entry-${label}`, 1)
  evidence.json(`1-map-entry-${label}.json`, await readMap(explorer))
  await expect.poll(async () => {
    const map = await readMap(explorer)
    return map.camera.k === 1 && map.cards.some((card) => card.exposed)
  }, { message: "The initial authored-size map must expose at least one real clickable card" }).toBe(true)
}

export async function activateMapObject(page: Page, explorer: Locator, id: string, evidence: Evidence, label: string) {
  const initial = await readMap(explorer)
  const fitted = !initial.cards.some((card) => card.id === id && card.exposed)
  if (fitted) {
    // User-visible navigation to a distant object. No forced click, DOM
    // mutation, camera injection, retry or alternate keyboard activation.
    await explorer.getByRole("button", { name: "Fit graph", exact: true }).click()
  }
  await expect.poll(async () => (await readMap(explorer)).cards.some((card) => card.id === id && card.exposed),
    { message: `The requested map object ${id} must be actually exposed before pointer activation` }).toBe(true)
  await evidence.capture(page, `map-activation-${label}`, 1)
  const before = await readMap(explorer)
  evidence.json(`1-map-activation-${label}.json`, { id, fitted, initial, before })
  const target = before.cards.find((card) => card.id === id && card.exposed)
  if (!target) throw new Error(`The actual target ${id} became occluded before activation`)
  // Collect original trusted event identities even when the assertion fails.
  // A real pointer at the observed exposed center cannot trigger Playwright's
  // hidden-container scroll into view. No programmatic product activation.
  await page.evaluate(() => {
    type InputSample = { type: string; trusted: boolean; id: string | null; time: number; x: number | null; y: number | null;
      camera: { x: string | undefined; y: string | undefined; k: string | undefined }; nativeScroll: { x: number; y: number } }
    const state = window as typeof window & { atlasNativeMapInput?: { events: InputSample[]; stop: () => void } }
    state.atlasNativeMapInput?.stop()
    const controller = new AbortController()
    const events: InputSample[] = []
    const record = (event: Event) => {
      if (events.length >= 64) return
      const viewport = document.querySelector<HTMLElement>(".atv-canvas-scroll")
      const element = event.target instanceof Element ? event.target : undefined
      events.push({ type: event.type, trusted: event.isTrusted, id: element?.closest<HTMLElement>("[data-node-id]")?.dataset.nodeId ?? null,
        time: event.timeStamp, x: event instanceof MouseEvent ? event.clientX : null, y: event instanceof MouseEvent ? event.clientY : null,
        camera: { x: viewport?.dataset.cameraX, y: viewport?.dataset.cameraY, k: viewport?.dataset.cameraK },
        nativeScroll: { x: viewport?.scrollLeft ?? 0, y: viewport?.scrollTop ?? 0 } })
    }
    for (const type of ["pointerdown", "focusin", "pointerup", "click", "scroll"])
      document.addEventListener(type, record, { capture: true, signal: controller.signal })
    state.atlasNativeMapInput = { events, stop: () => controller.abort() }
  })
  try {
    await page.mouse.click(target.center.x, target.center.y)
    await expect(page.locator('[data-atlas-v2="inspector"]')).toHaveAttribute("data-selected-id", id)
  } finally {
    const events = await page.evaluate(() => {
      const state = window as typeof window & { atlasNativeMapInput?: { events: { type: string; trusted: boolean; id: string | null }[]; stop: () => void } }
      const input = state.atlasNativeMapInput
      input?.stop()
      delete state.atlasNativeMapInput
      return input?.events ?? []
    })
    evidence.json(`1-map-input-${label}.json`, { id, pointer: target.center, events })
  }
}
