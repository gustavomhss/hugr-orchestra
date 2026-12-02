import type { AtlasExpectedView, AtlasOperation } from "./atlas-measurement"

export interface AtlasClockProbe {
  label: string
  timeOrigin: number
  before: number
  wall: number
  after: number
}

export interface AtlasFrameView {
  manifestId: string | null
  scope: string | null
  selection: string | null
  card: string | null
  cardText: string | null
  inspectorText: string | null
  pressed: boolean
  mapVisible: boolean
  cardRatio: number
  inspectorRatio: number
  fonts: string
  viewport: { width: number; height: number; devicePixelRatio: number }
  reducedMotion: boolean
  valid: boolean
}

export interface AtlasFrameObserverConfig {
  id: string
  operation: AtlasOperation
  expected: AtlasExpectedView
  url: string
}

export interface AtlasFrameBrowserEvidence {
  config: AtlasFrameObserverConfig
  documentId: string
  timeOrigin: number
  initialUrl: string
  url: string
  crossOriginIsolated: boolean
  initial: AtlasFrameView
  input?: { timeOrigin: number; eventTimeStamp: number; handlerObservedAt: number; isTrusted: boolean }
  firstReady?: { at: number; view: AtlasFrameView }
  transitions: { at: number; valid: boolean; view: AtlasFrameView }[]
  clocks: AtlasClockProbe[]
  errors: string[]
  stopped: boolean
}

declare global {
  interface Window {
    __atlasFrameProbe?: {
      data: AtlasFrameBrowserEvidence
      arm: (element: Element) => void
      clock: (label: string) => void
      stop: () => AtlasFrameBrowserEvidence
    }
  }
}

/** Serialized into the measured document. Keep all runtime dependencies inside this function. */
export function installAtlasFrameObserver(config: AtlasFrameObserverConfig) {
  if (location.href !== config.url) return
  if (window.__atlasFrameProbe && !window.__atlasFrameProbe.data.stopped)
    throw new Error("An Atlas frame observer is already active")
  const expected = config.expected
  const controls = { action: undefined as Element | undefined, stopped: false, lastValid: undefined as boolean | undefined }
  const observed = new Set<Element>()
  const errors: string[] = []
  const clocks: AtlasClockProbe[] = []
  const transitions: AtlasFrameBrowserEvidence["transitions"] = []

  // This is a semantic/geometry gate. The retained compositor PNG is the visual evidence.
  const geometry = (element: Element | undefined | null) => {
    if (!element?.isConnected) return 0
    const rect = element.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return 0
    const clip = { left: Math.max(0, rect.left), top: Math.max(0, rect.top), right: Math.min(innerWidth, rect.right), bottom: Math.min(innerHeight, rect.bottom) }
    for (let ancestor: Element | null = element; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor)
      if (style.display === "none" || style.visibility !== "visible" || Number(style.opacity) === 0) return 0
      if (ancestor === element) continue
      const bounds = ancestor.getBoundingClientRect()
      if (/(hidden|clip|auto|scroll)/.test(style.overflowX)) {
        clip.left = Math.max(clip.left, bounds.left)
        clip.right = Math.min(clip.right, bounds.right)
      }
      if (/(hidden|clip|auto|scroll)/.test(style.overflowY)) {
        clip.top = Math.max(clip.top, bounds.top)
        clip.bottom = Math.min(clip.bottom, bounds.bottom)
      }
    }
    return Math.max(0, clip.right - clip.left) * Math.max(0, clip.bottom - clip.top) / (rect.width * rect.height)
  }
  const one = (root: ParentNode | undefined | null, selector: string) => {
    const nodes = root?.querySelectorAll(selector)
    return nodes?.length === 1 ? nodes[0] : undefined
  }
  const inspect = (): AtlasFrameView => {
    const workspace = one(document, '.atw-workspace[data-atlas-experience="2"]')
    const explorer = one(workspace, '[data-atlas-v2="explorer"]')
    const map = one(explorer, '[data-presentation="map"]')
    const card = one(explorer, `.atv-lane-inside article[data-node-id=${JSON.stringify(expected.card)}]`)
    const selected = expected.selection
      ? one(explorer, `.atv-lane-inside article[data-node-id=${JSON.stringify(expected.selection)}]`)
      : undefined
    const inspectors = explorer?.querySelectorAll('[data-atlas-v2="inspector"]')
    const inspector = inspectors?.length === 1 ? inspectors[0] : undefined
    for (const element of [workspace, explorer, map, card, inspector]) {
      if (!element || observed.has(element)) continue
      observed.add(element)
      resize.observe(element)
      intersection.observe(element)
    }
    const view = {
      manifestId: workspace?.getAttribute("data-manifest-id") ?? null,
      scope: one(explorer, "h1")?.getAttribute("title") ?? null,
      selection: inspector?.getAttribute("data-selected-id") ?? null,
      card: card?.getAttribute("data-node-id") ?? null,
      cardText: card?.textContent ?? null,
      inspectorText: inspector?.textContent ?? null,
      pressed: selected?.querySelector(".atv-node-select")?.getAttribute("aria-pressed") === "true",
      mapVisible: geometry(map) > 0,
      cardRatio: geometry(card),
      inspectorRatio: geometry(inspector),
      fonts: document.fonts.status,
      viewport: { width: innerWidth, height: innerHeight, devicePixelRatio },
      reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
      valid: false,
    }
    view.valid = view.manifestId === expected.manifestId && view.scope === expected.scope &&
      view.selection === expected.selection && view.card === expected.card && view.mapVisible &&
      view.cardRatio >= 0.5 && view.fonts === "loaded" && innerWidth === 1440 && innerHeight === 900 &&
      devicePixelRatio === 1 && !view.reducedMotion && (expected.selection
        ? inspectors?.length === 1 && view.inspectorRatio >= 0.5 && view.pressed
        : inspectors?.length === 0)
    return view
  }
  const clock = (label: string) => {
    const timeOrigin = performance.timeOrigin
    const before = performance.now()
    const wall = Date.now()
    const after = performance.now()
    clocks.push({ label, timeOrigin, before, wall, after })
  }
  const check = () => {
    if (controls.stopped) return
    const view = inspect()
    if (config.operation !== "indexedFirstUsefulMap" && !data.input) return
    if (view.valid === controls.lastValid) return
    controls.lastValid = view.valid
    const at = performance.now()
    transitions.push({ at, valid: view.valid, view })
    clock(view.valid ? "semantic-ready" : "semantic-invalid")
    if (view.valid && !data.firstReady) data.firstReady = { at, view }
  }
  const resize = new ResizeObserver(check)
  const intersection = new IntersectionObserver(check, { threshold: [0, 0.5, 1] })
  const mutation = new MutationObserver(check)
  const data: AtlasFrameBrowserEvidence = {
    config,
    documentId: `${config.id}:${performance.timeOrigin}`,
    timeOrigin: performance.timeOrigin,
    initialUrl: location.href,
    url: location.href,
    crossOriginIsolated,
    initial: inspect(),
    transitions,
    clocks,
    errors,
    stopped: false,
  }
  const clicked = (event: Event) => {
    if (!controls.action || !event.composedPath().includes(controls.action)) return
    if (data.input) {
      errors.push("More than one matching input was observed")
      return
    }
    data.input = {
      timeOrigin: performance.timeOrigin,
      eventTimeStamp: event.timeStamp,
      handlerObservedAt: performance.now(),
      isTrusted: event.isTrusted,
    }
    clock("input")
    check()
  }
  const cleanup = () => {
    clock("stop")
    controls.stopped = true
    data.stopped = true
    data.url = location.href
    mutation.disconnect()
    resize.disconnect()
    intersection.disconnect()
    document.removeEventListener("click", clicked, true)
    document.removeEventListener("scroll", check, true)
    document.removeEventListener("transitionend", check, true)
    document.removeEventListener("animationend", check, true)
    window.removeEventListener("resize", check)
    document.fonts.removeEventListener("loadingdone", check)
    document.fonts.removeEventListener("loadingerror", check)
    return data
  }
  window.__atlasFrameProbe = {
    data,
    arm: (element) => {
      if (controls.action) throw new Error("The Atlas frame input is already armed")
      controls.action = element
      clock("armed")
    },
    clock,
    stop: cleanup,
  }
  mutation.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
  document.addEventListener("click", clicked, true)
  document.addEventListener("scroll", check, true)
  document.addEventListener("transitionend", check, true)
  document.addEventListener("animationend", check, true)
  window.addEventListener("resize", check)
  document.fonts.addEventListener("loadingdone", check)
  document.fonts.addEventListener("loadingerror", check)
  void document.fonts.ready.then(check, (error: unknown) => errors.push(String(error)))
  clock("installed")
  check()
}
