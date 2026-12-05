import { createEffect, onCleanup } from "solid-js"

// Client rectangles include CSS magnification; scroll offsets and CSS lengths do not.
export function elementVerticalScale(element: HTMLElement) {
  const height = element.getBoundingClientRect().height
  return height > 0 && element.offsetHeight > 0 ? height / element.offsetHeight : 1
}

export function createWorkspacePanelFocusState() {
  return {
    workspace: undefined as HTMLElement | undefined,
    opener: undefined as HTMLElement | undefined,
    openerSelector: undefined as string | undefined,
    heading: undefined as HTMLElement | undefined,
    origin: undefined as { main: HTMLElement; top: number; place: string } | undefined,
    identity: undefined as string | undefined,
    continuation: undefined as { from: string; to: string } | undefined,
    resume: undefined as { identity: string; top: number; details: number[]; opener?: HTMLElement; selector?: string } | undefined,
    sequence: 0,
    restore: false,
  }
}

export function workspaceFocusSelector(element: Element | null) {
  const source = element?.closest<HTMLElement>("[data-atlas-source-id]")
  if (source) {
    const inspector = source.closest<HTMLElement>("[data-atlas-v2=inspector][data-selected-id]")
    const section = source.closest<HTMLElement>("[data-reader-section]")
    return [
      inspector ? `[data-atlas-v2=inspector][data-selected-id="${CSS.escape(inspector.dataset.selectedId ?? "")}"]` : "",
      section ? `[data-reader-section="${CSS.escape(section.dataset.readerSection ?? "")}"]` : "",
      `[data-atlas-source-id="${CSS.escape(source.dataset.atlasSourceId ?? "")}"]`,
    ].filter(Boolean).join(" ")
  }
  const fact = element?.closest<HTMLElement>("[data-fact-key]")
  if (fact) {
    const inspector = fact.closest<HTMLElement>("[data-atlas-v2=inspector][data-selected-id]")
    return [
      inspector ? `[data-atlas-v2=inspector][data-selected-id="${CSS.escape(inspector.dataset.selectedId ?? "")}"]` : "",
      `[data-fact-key="${CSS.escape(fact.dataset.factKey ?? "")}"]`,
    ].filter(Boolean).join(" ")
  }
  const node = element?.closest<HTMLElement>("[data-node-id]")
  if (node) return `[data-node-id="${CSS.escape(node.dataset.nodeId ?? "")}"] .atv-node-select`
  if (element?.id) return `#${CSS.escape(element.id)}`
}

// The inspector owns only its focus and main-viewport mechanics; URL and reading state stay in the shell.
export function createWorkspacePanelFocus(
  focus: ReturnType<typeof createWorkspacePanelFocusState>,
  options: {
    active: () => boolean
    identity: () => string | undefined
    panel: () => boolean
    place: () => string
    selectedId: () => string | undefined
  },
) {
  let restoreFrame = 0
  onCleanup(() => cancelAnimationFrame(restoreFrame))
  function rememberPanelOrigin() {
    if (options.panel()) return
    focus.opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    focus.openerSelector = workspaceFocusSelector(document.activeElement)
    const main = focus.workspace?.closest<HTMLElement>(".atw-main")
    focus.origin = main ? { main, top: main.scrollTop, place: options.place() } : undefined
  }
  function mainViewport(element: HTMLElement) {
    const main = element.closest<HTMLElement>(".atw-main")
    if (!main || !element.getClientRects().length) return
    const bounds = main.getBoundingClientRect()
    const bar = focus.workspace?.querySelector<HTMLElement>(":scope > .atw-investigation-bar")
    const top = Math.max(
      bounds.top,
      bar?.contains(element) ? bounds.top : (bar?.getBoundingClientRect().bottom ?? 0),
      0,
    )
    const bottom = Math.min(bounds.bottom, window.innerHeight)
    return { main, top, bottom }
  }
  function revealInMain(element: HTMLElement, alignStart = false) {
    const area = mainViewport(element)
    if (!area) return
    const target = element.getBoundingClientRect()
    if (alignStart || target.top < area.top || target.bottom > area.bottom)
      area.main.scrollBy({ top: (target.top - area.top) / elementVerticalScale(area.main), behavior: "instant" })
  }
  function visibleInReader(element: HTMLElement | null | undefined) {
    if (!element?.getClientRects().length || element.closest("[inert]")) return false
    const area = mainViewport(element)
    const bodyElement = element.closest<HTMLElement>(".atv-inspector-body")
    const body = bodyElement?.getBoundingClientRect()
    const bounds = element.getBoundingClientRect()
    let top = Math.max(bounds.top, area?.top ?? 0, body?.top ?? 0)
    let bottom = Math.min(bounds.bottom, area?.bottom ?? window.innerHeight, body?.bottom ?? window.innerHeight)
    const tabs = bodyElement?.querySelector<HTMLElement>(".atv-inspector-tabs")
    if (tabs && !tabs.contains(element)) {
      const tabBounds = tabs.getBoundingClientRect()
      if (tabs.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) top = Math.max(top, tabBounds.bottom)
      else bottom = Math.min(bottom, tabBounds.top)
    }
    const left = Math.max(0, bounds.left, body?.left ?? 0)
    const right = Math.min(window.innerWidth, bounds.right, body?.right ?? window.innerWidth)
    const scale = elementVerticalScale(element)
    // A long fact can exceed the reading viewport. Its visible portion, not its
    // offscreen center or full height, determines whether the original control
    // is still usable without moving the user's reading position.
    if (right - left < Math.min(bounds.width, 24 * scale) - 1 || bottom - top < Math.min(bounds.height, 24 * scale) - 1) return false
    const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
    return !!hit && element.contains(hit)
  }
  function fitPanel(header: HTMLElement) {
    const area = mainViewport(header)
    const panel = header.closest<HTMLElement>(".atw-inspector")
    if (!area || !panel) return
    const style = getComputedStyle(panel)
    const border = (parseFloat(style.borderBlockStartWidth) || 0) + (parseFloat(style.borderBlockEndWidth) || 0)
    const bounds = header.getBoundingClientRect()
    const height = Math.max(
      0,
      (area.bottom - Math.max(area.top, bounds.top) - bounds.height) / elementVerticalScale(panel) - border,
    )
    panel.style.setProperty("--atw-panel-body-limit", `${height}px`)
  }
  function bindPanel(panel: HTMLElement) {
    let connected = true
    const update = () => {
      const header = panel.querySelector<HTMLElement>(".atw-panel-head")
      if (!connected || !panel.isConnected || !header) return
      revealInMain(header, getComputedStyle(panel).position === "static")
      fitPanel(header)
    }
    const observer = new ResizeObserver(update)
    queueMicrotask(() => {
      if (!connected || !panel.isConnected) return
      for (const element of [
        panel.closest<HTMLElement>(".atw-main"),
        focus.workspace?.querySelector<HTMLElement>(":scope > .atw-investigation-bar"),
        panel.querySelector<HTMLElement>(".atw-panel-head"),
      ])
        if (element) observer.observe(element)
      update()
    })
    onCleanup(() => {
      connected = false
      observer.disconnect()
    })
  }
  createEffect(() => {
    cancelAnimationFrame(restoreFrame)
    restoreFrame = 0
    const identity = options.identity()
    const continued =
      !!identity && focus.continuation?.from === focus.identity && focus.continuation?.to === identity
    focus.continuation = undefined
    const changed = identity !== focus.identity
    focus.identity = identity
    const sequence = ++focus.sequence
    if (!options.active()) return
    if (continued) return
    if (identity)
      return queueMicrotask(() => {
        if (sequence !== focus.sequence || !focus.heading?.isConnected) return
        const resume = focus.resume?.identity === identity ? focus.resume : undefined
        focus.resume = undefined
        const header = focus.heading.closest<HTMLElement>(".atw-panel-head")
        if (header) {
          const body = header.parentElement?.querySelector<HTMLElement>(".atw-panel-body")
          if (resume) body?.querySelectorAll<HTMLDetailsElement>("details").forEach((details, index) => {
            details.open = resume.details.includes(index)
          })
          if (body && (changed || resume)) body.scrollTop = resume?.top ?? 0
          revealInMain(header, getComputedStyle(header.parentElement!).position === "static")
          fitPanel(header)
          const opener = resume?.opener?.isConnected ? resume.opener : resume?.selector
            ? body?.querySelector<HTMLElement>(resume.selector) : undefined
          const destination = opener?.getClientRects().length ? opener : focus.heading
          destination.focus({ preventScroll: true })
        }
      })
    if (!focus.restore) {
      focus.origin = undefined
      focus.opener = undefined
      focus.openerSelector = undefined
      return
    }
    focus.restore = false
    const origin = focus.origin
    focus.origin = undefined
    // The object reader restores its tab and scroll in a microtask when it
    // mounts. Resolve the opener after that restoration and the next layout.
    restoreFrame = requestAnimationFrame(() => {
      restoreFrame = 0
      if (sequence !== focus.sequence || options.panel()) return
      const samePlace = !origin || origin.place === options.place()
      if (samePlace && origin?.main.isConnected) origin.main.scrollTo({ top: origin.top, behavior: "instant" })
      const selected = focus.workspace?.querySelector<HTMLElement>(
        `[data-node-id="${CSS.escape(options.selectedId() ?? "")}"] .atv-node-select`,
      )
      const inspector = focus.workspace?.querySelector<HTMLElement>(
        `[data-atlas-v2="inspector"][data-selected-id="${CSS.escape(options.selectedId() ?? "")}"] .atv-inspector-heading h2`,
      )
      const readerControl = inspector?.closest<HTMLElement>('[data-atlas-v2="inspector"]')
        ?.querySelector<HTMLElement>(".atv-inspector-top button")
      const opener =
        samePlace && focus.opener?.isConnected && visibleInReader(focus.opener)
          ? focus.opener : undefined
      const restored = samePlace && focus.openerSelector
        ? focus.workspace?.querySelector<HTMLElement>(focus.openerSelector) : undefined
      // Opening a fact unmounts its object inspector. Return to that restored
      // context before the canvas card, which a mobile drawer can fully cover.
      const element = opener ?? (visibleInReader(restored) ? restored : undefined)
        ?? (visibleInReader(inspector) ? inspector : undefined)
        ?? (visibleInReader(readerControl) ? readerControl : undefined)
        ?? (visibleInReader(selected) ? selected : undefined)
        ?? focus.workspace?.closest<HTMLElement>(".atw-main")
      focus.opener = undefined
      focus.openerSelector = undefined
      element?.focus({ preventScroll: true })
    })
  })
  return { rememberPanelOrigin, bindPanel }
}

