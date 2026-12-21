import { createEffect, onCleanup, untrack } from "solid-js"

// Client rectangles include CSS magnification; scroll offsets and CSS lengths do not.
export function elementVerticalScale(element: HTMLElement) {
  const height = element.getBoundingClientRect().height
  return height > 0 && element.offsetHeight > 0 ? height / element.offsetHeight : 1
}

export function captureWorkspaceScroll(workspace: HTMLElement | undefined, place: string) {
  return {
    place,
    // Magnified layouts can scroll the document while the main surface stays at zero.
    positions: [workspace?.closest<HTMLElement>(".atw-main"), document.scrollingElement]
      .filter((element): element is Element => !!element)
      .map((element) => ({ element, top: element.scrollTop, left: element.scrollLeft })),
  }
}

export function createWorkspacePanelFocusState() {
  return {
    workspace: undefined as HTMLElement | undefined,
    opener: undefined as HTMLElement | undefined,
    openerSelector: undefined as string | undefined,
    heading: undefined as HTMLElement | undefined,
    origin: undefined as ReturnType<typeof captureWorkspaceScroll> | undefined,
    identity: undefined as string | undefined,
    continuation: undefined as { from: string; to: string } | undefined,
    resume: undefined as {
      identity: string
      top: number
      details: number[]
      opener?: HTMLElement
      selector?: string
      scroll?: ReturnType<typeof captureWorkspaceScroll>
    } | undefined,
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
  const ownership = element?.closest<HTMLElement>('[data-reader-section="ownership"] > button')
  const inspector = ownership?.closest<HTMLElement>("[data-atlas-v2=inspector][data-selected-id]")
  if (inspector)
    return `[data-atlas-v2=inspector][data-selected-id="${CSS.escape(inspector.dataset.selectedId ?? "")}"] [data-reader-section="ownership"] > button`
  const resume = element?.closest<HTMLButtonElement>(".atk-resume .atk-actions > button")
  const record = resume?.closest<HTMLElement>(".atk-memory-record[aria-label]")
  if (resume && record) {
    const action = Array.from(resume.parentElement?.children ?? [])
      .filter((element) => element instanceof HTMLButtonElement).indexOf(resume) + 1
    const checkpoint = record.dataset.checkpointEvent
    return `.atk-memory-record[aria-label="${CSS.escape(record.getAttribute("aria-label") ?? "")}"]${
      checkpoint ? `[data-checkpoint-event="${CSS.escape(checkpoint)}"]` : ":not([data-checkpoint-event])"
    } .atk-resume .atk-actions > button:nth-of-type(${action})`
  }
  if (element?.id) return `#${CSS.escape(element.id)}`
}

// The inspector owns only its focus and main-viewport mechanics; URL and reading state stay in the shell.
export function createWorkspacePanelFocus(
  focus: ReturnType<typeof createWorkspacePanelFocusState>,
  options: {
    active: () => boolean
    identity: () => string | undefined
    panel: () => boolean
    location: () => string
    place: () => string
    selectedId: () => string | undefined
  },
) {
  let restoreFrame = 0
  let restoreObserver: MutationObserver | undefined
  let restoration: { location: string; sequence: number } | undefined
  let closeFrame = 0
  let closing: { location: string; identity: string | undefined; sequence: number } | undefined
  function cancelPanelClose() {
    cancelAnimationFrame(closeFrame)
    closeFrame = 0
    closing = undefined
  }
  function cancelRestoration() {
    cancelAnimationFrame(restoreFrame)
    restoreFrame = 0
    restoreObserver?.disconnect()
    restoreObserver = undefined
    restoration = undefined
  }
  onCleanup(() => {
    cancelRestoration()
    cancelPanelClose()
  })
  createEffect(() => {
    const location = options.location()
    if (restoration && restoration.location !== location) cancelRestoration()
    if (closing && closing.location !== location) cancelPanelClose()
  })
  function rememberPanelOrigin() {
    if (options.panel()) return
    focus.opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    focus.openerSelector = workspaceFocusSelector(document.activeElement)
    focus.origin = captureWorkspaceScroll(focus.workspace, options.place())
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
    return { main, top, bottom, left: Math.max(0, bounds.left), right: Math.min(window.innerWidth, bounds.right) }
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
    if (!bounds.width || !bounds.height) return false
    let top = Math.max(area?.top ?? 0, body?.top ?? 0)
    let bottom = Math.min(area?.bottom ?? window.innerHeight, body?.bottom ?? window.innerHeight)
    const tabs = bodyElement?.querySelector<HTMLElement>(".atv-inspector-tabs")
    if (tabs && !tabs.contains(element)) {
      const tabBounds = tabs.getBoundingClientRect()
      if (tabs.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) top = Math.max(top, tabBounds.bottom)
      else bottom = Math.min(bottom, tabBounds.top)
    }
    const left = Math.max(area?.left ?? 0, body?.left ?? 0)
    const right = Math.min(area?.right ?? window.innerWidth, body?.right ?? window.innerWidth)
    if (bounds.left < left - 1 || bounds.right > right + 1) return false
    const visibleTop = Math.max(top, bounds.top)
    const visibleBottom = Math.min(bottom, bounds.bottom)
    // A control that fits must be wholly visible. Only an oversized fact can
    // retain focus on a visible portion without moving the reading position.
    if (bounds.height <= bottom - top + 1) {
      if (bounds.top < top - 1 || bounds.bottom > bottom + 1) return false
    } else if (!element.matches("[data-fact-key]") || visibleBottom - visibleTop < 44 * elementVerticalScale(element) - 1) return false
    const hit = document.elementFromPoint((bounds.left + bounds.right) / 2, (visibleTop + visibleBottom) / 2)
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
      const active = document.activeElement
      const body = panel.querySelector<HTMLElement>(".atw-panel-body")
      if (active instanceof HTMLElement && body?.contains(active)) {
        if (!visibleInReader(active)) revealInMain(active)
      } else revealInMain(header, getComputedStyle(panel).position === "static")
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
  function focusBeforePanelClose(commit: () => void) {
    cancelPanelClose()
    if (!focus.restore || !options.active() || !options.panel()) return commit()
    const origin = focus.origin
    if (origin && origin.place !== options.place()) return commit()
    // Restore the retained opener before removing the focused close control.
    // Assistive technology can otherwise recover focus silently during removal.
    origin?.positions.forEach((position) => {
      if (position.element.isConnected)
        position.element.scrollTo({ top: position.top, left: position.left, behavior: "instant" })
    })
    const opener = focus.opener?.isConnected ? focus.opener : focus.openerSelector
      ? focus.workspace?.querySelector<HTMLElement>(focus.openerSelector) : undefined
    if (!opener || opener.closest(".atw-inspector") || !visibleInReader(opener)) return commit()
    opener.focus({ preventScroll: true })
    if (document.activeElement !== opener) return commit()
    const request = { location: untrack(options.location), identity: options.identity(), sequence: focus.sequence }
    closing = request
    // Arm the final restoration only when this close still owns the context.
    focus.restore = false
    const valid = () => closing === request && request.location === options.location()
      && request.identity === options.identity() && request.sequence === focus.sequence
      && options.active() && options.panel() && !focus.restore && focus.origin === origin
      && opener.isConnected && !opener.closest("[inert]") && document.activeElement === opener
    // Keep the panel mounted through one rendering opportunity with its opener
    // focused. A single callback can still batch focus and removal before paint.
    closeFrame = requestAnimationFrame(() => {
      if (closing !== request) return
      if (!valid()) return cancelPanelClose()
      closeFrame = requestAnimationFrame(() => {
        if (closing !== request) return
        if (!valid()) return cancelPanelClose()
        cancelPanelClose()
        focus.restore = true
        commit()
      })
    })
  }
  function restoreReadingFocus() {
    if (!focus.restore || !options.active() || options.panel()) return
    focus.restore = false
    const origin = focus.origin
    const originOpener = focus.opener
    const originSelector = focus.openerSelector
    focus.origin = undefined
    focus.opener = undefined
    focus.openerSelector = undefined
    cancelRestoration()
    const request = { location: untrack(options.location), sequence: focus.sequence }
    restoration = request
    // Resolve the opener after the reader restores its tab/scroll and its
    // containing Explorer has completed the first layout measurement.
    const restore = () => {
      restoreFrame = 0
      if (restoration !== request) return
      if (request.sequence !== focus.sequence || request.location !== options.location() || !options.active() || options.panel())
        return cancelRestoration()
      const samePlace = !origin || origin.place === options.place()
      const explorer = samePlace ? focus.workspace?.querySelector<HTMLElement>('[data-atlas-v2="explorer"]') : undefined
      const readingBody = explorer?.querySelector<HTMLElement>(".atv-inspector-body[data-reading-restored]")
      const waitingForLayout = () => (explorer && parseFloat(explorer.style.getPropertyValue("--atv-viewport-height")) === 0)
        || readingBody?.dataset.readingRestored === "false"
      // Returning from another surface mounts a new Explorer. Its first camera
      // measurement can be rescheduled by fonts/resize after this frame. A zero
      // viewport is not a usable reading layout and must not consume the opener.
      if (waitingForLayout()) {
        restoreObserver = new MutationObserver(() => {
          if (restoration !== request || waitingForLayout()) return
          restoreObserver?.disconnect()
          restoreObserver = undefined
          restoreFrame = requestAnimationFrame(restore)
        })
        if (explorer) restoreObserver.observe(explorer, { attributes: true, attributeFilter: ["style"] })
        if (readingBody) restoreObserver.observe(readingBody, { attributes: true, attributeFilter: ["data-reading-restored"] })
        return
      }
      if (samePlace) origin?.positions.forEach((position) => {
        if (position.element.isConnected)
          position.element.scrollTo({ top: position.top, left: position.left, behavior: "instant" })
      })
      const selected = focus.workspace?.querySelector<HTMLElement>(
        `[data-node-id="${CSS.escape(options.selectedId() ?? "")}"] .atv-node-select`,
      )
      const inspector = focus.workspace?.querySelector<HTMLElement>(
        `[data-atlas-v2="inspector"][data-selected-id="${CSS.escape(options.selectedId() ?? "")}"] .atv-inspector-heading h2`,
      )
      const readerControl = inspector?.closest<HTMLElement>('[data-atlas-v2="inspector"]')
        ?.querySelector<HTMLElement>(".atv-inspector-top button")
      const opener =
        samePlace && originOpener?.isConnected && visibleInReader(originOpener)
          ? originOpener : undefined
      const restored = samePlace && originSelector
        ? focus.workspace?.querySelector<HTMLElement>(originSelector) : undefined
      // Opening a fact unmounts its object inspector. Return to that restored
      // context before the canvas card, which a mobile drawer can fully cover.
      const element = opener ?? (visibleInReader(restored) ? restored : undefined)
        ?? (visibleInReader(inspector) ? inspector : undefined)
        ?? (visibleInReader(readerControl) ? readerControl : undefined)
        ?? (visibleInReader(selected) ? selected : undefined)
        ?? focus.workspace?.closest<HTMLElement>(".atw-main")
      cancelRestoration()
      element?.focus({ preventScroll: true })
    }
    restoreFrame = requestAnimationFrame(restore)
  }
  createEffect(() => {
    cancelRestoration()
    cancelPanelClose()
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
          const scroll = resume?.scroll
          // Short reading layouts scroll the main surface instead of the panel body.
          if (scroll && scroll.place === options.place()) {
            for (const position of scroll.positions) {
              if (position.element.isConnected)
                position.element.scrollTo({ top: position.top, left: position.left, behavior: "instant" })
            }
          } else revealInMain(header, getComputedStyle(header.parentElement!).position === "static")
          fitPanel(header)
          const opener = resume?.opener?.isConnected ? resume.opener : resume?.selector
            ? body?.querySelector<HTMLElement>(resume.selector) : undefined
          const destination = opener?.getClientRects().length ? opener : focus.heading
          if (resume && !visibleInReader(destination)) revealInMain(destination)
          destination.focus({ preventScroll: true })
        }
      })
    if (!focus.restore) {
      focus.origin = undefined
      focus.opener = undefined
      focus.openerSelector = undefined
      return
    }
    restoreReadingFocus()
  })
  return { rememberPanelOrigin, focusBeforePanelClose, restoreReadingFocus, bindPanel }
}

