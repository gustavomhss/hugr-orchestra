import type { Locator } from "@playwright/test"
import type { AtlasExpectedView } from "./atlas-measurement"

/** Supplemental observation only. A screenshot receipt never closes this browser-native clock. */
export async function observeAtlasEventTiming(action: Locator, expected: AtlasExpectedView) {
  const probe = await action.evaluateHandle((element, expected) => {
    type Entry = PerformanceEntry & {
      processingStart: number
      processingEnd: number
      interactionId: number
      target: Node | null
    }
    const origin = performance.timeOrigin
    const supported = PerformanceObserver.supportedEntryTypes.includes("event")
    const geometry = (node: Element | undefined, minimumRatio = 0.5) => {
      if (!node?.isConnected) return { visible: false, ratio: 0, bounds: null }
      const bounds = node.getBoundingClientRect()
      const clip = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
      let displayed = bounds.width > 0 && bounds.height > 0
      for (let ancestor: Element | null = node; ancestor; ancestor = ancestor.parentElement) {
        const style = getComputedStyle(ancestor)
        if (style.display === "none" || style.visibility !== "visible" || Number(style.opacity) === 0
          || style.contentVisibility === "hidden" || ancestor.hasAttribute("hidden")) displayed = false
        if (ancestor === node) continue
        const box = ancestor.getBoundingClientRect()
        if (/^(hidden|clip|auto|scroll)$/.test(style.overflowX)) {
          clip.left = Math.max(clip.left, box.left + ancestor.clientLeft)
          clip.right = Math.min(clip.right, box.left + ancestor.clientLeft + ancestor.clientWidth)
        }
        if (/^(hidden|clip|auto|scroll)$/.test(style.overflowY)) {
          clip.top = Math.max(clip.top, box.top + ancestor.clientTop)
          clip.bottom = Math.min(clip.bottom, box.top + ancestor.clientTop + ancestor.clientHeight)
        }
      }
      const area = Math.max(0, Math.min(bounds.right, clip.right) - Math.max(bounds.left, clip.left))
        * Math.max(0, Math.min(bounds.bottom, clip.bottom) - Math.max(bounds.top, clip.top))
      const ratio = bounds.width > 0 && bounds.height > 0 ? area / (bounds.width * bounds.height) : 0
      return {
        visible: displayed && area > 0 && ratio >= minimumRatio, ratio,
        bounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
      }
    }
    const read = () => {
      const workspaces = document.querySelectorAll('.atw-workspace[data-atlas-experience="2"]')
      const workspace = workspaces.length === 1 ? workspaces[0] : undefined
      const explorers = workspace?.querySelectorAll('[data-atlas-v2="explorer"]')
      const explorer = explorers?.length === 1 ? explorers[0] : undefined
      const cards = explorer?.querySelectorAll('.atv-lane-inside article[data-node-id]')
      const matches = [...(cards ?? [])].filter((item) => item.getAttribute("data-node-id") === expected.card)
      const card = matches.length === 1 ? matches[0] : undefined
      const selected = [...(cards ?? [])].filter((item) => item.getAttribute("data-node-id") === expected.selection)
      const selectedCard = selected.length === 1 ? selected[0] : undefined
      const inspectors = explorer?.querySelectorAll('[data-atlas-v2="inspector"]')
      const inspector = inspectors?.length === 1 ? inspectors[0] : undefined
      const map = explorer?.querySelector("[data-presentation]") ?? undefined
      const inspectorHeading = inspector?.querySelector(".atv-inspector-heading > h2") ?? undefined
      const inspectorPath = inspector?.querySelector(".atv-inspector-heading > code") ?? undefined
      const state = {
        manifestId: workspace?.getAttribute("data-manifest-id") ?? null,
        scope: explorer?.querySelector("h1")?.getAttribute("title") ?? null,
        selection: inspector?.getAttribute("data-selected-id") ?? null,
        card: card?.getAttribute("data-node-id") ?? null,
        presentation: map?.getAttribute("data-presentation") ?? null,
        pressed: selectedCard?.querySelector(".atv-node-select")?.getAttribute("aria-pressed") === "true",
        inspectorCount: inspectors?.length ?? 0,
        selectedTitle: selectedCard?.querySelector(".atv-node-title > strong")?.textContent?.trim() ?? "",
        inspectorTitle: inspectorHeading?.textContent?.trim() ?? "",
        inspectorPath: inspectorPath?.textContent?.trim() ?? "",
        inspectorPathTitle: inspectorPath?.getAttribute("title") ?? null,
        geometry: {
          map: geometry(map, 0), card: geometry(card), inspector: geometry(inspector),
          inspectorHeading: geometry(inspectorHeading), inspectorPath: geometry(inspectorPath),
        },
        fonts: document.fonts.status,
        visibility: document.visibilityState,
      }
      return {
        ...state,
        ready: state.manifestId === expected.manifestId && state.scope === expected.scope
          && state.card === expected.card && state.presentation === "map"
          && state.selection === expected.selection && state.fonts === "loaded" && state.visibility === "visible"
          && state.geometry.map.visible && state.geometry.card.visible
          && (expected.selection === null ? state.inspectorCount === 0
            : state.inspectorCount === 1 && state.pressed && state.geometry.inspector.visible
              && state.geometry.inspectorHeading.visible && state.geometry.inspectorPath.visible
              && state.selectedTitle.length > 0 && state.inspectorTitle === state.selectedTitle
              && state.inspectorPath === expected.selection && state.inspectorPathTitle === expected.selection),
        observedAt: performance.now(),
      }
    }
    const before = read()
    let captured: { timeStamp: number; isTrusted: boolean; actionContainsTarget: boolean } | undefined
    let eventTarget: EventTarget | null = null
    let event: Event | undefined
    let dispatch: ReturnType<typeof read> | undefined
    let clicks = 0
    let invalidated = false
    let hidden = document.visibilityState !== "visible"
    const entries: {
      startTime: number; duration: number; processingStart: number; processingEnd: number; interactionId: number
      targetMatches: boolean; targetUnavailable: boolean; capturedTargetDisconnected: boolean
    }[] = []
    const collect = (values: PerformanceEntry[]) => {
      for (const value of values) {
        if (value.name !== "click") continue
        const entry = value as Entry
        entries.push({
          startTime: entry.startTime, duration: entry.duration,
          processingStart: entry.processingStart, processingEnd: entry.processingEnd, interactionId: entry.interactionId,
          targetMatches: entry.target === eventTarget,
          targetUnavailable: entry.target === null,
          capturedTargetDisconnected: eventTarget instanceof Node && !eventTarget.isConnected,
        })
      }
    }
    const observer = supported ? new PerformanceObserver((list) => collect(list.getEntries())) : undefined
    observer?.observe({ type: "event", durationThreshold: 16 } as PerformanceObserverInit)
    const capture = (input: Event) => {
      clicks++
      event = input
      eventTarget = input.target
      captured = {
        timeStamp: input.timeStamp, isTrusted: input.isTrusted,
        actionContainsTarget: input.target instanceof Node && element.contains(input.target),
      }
    }
    // Solid's delegated handlers run on document. This window listener observes their result during the same
    // dispatch. A stopped event or deferred/asynchronous render intentionally cannot obtain a bound verdict.
    const bubble = (input: Event) => { if (input === event) dispatch = read() }
    const changed = new MutationObserver(() => {
      if (dispatch?.ready && !read().ready) invalidated = true
    })
    const visibility = () => { if (document.visibilityState !== "visible") hidden = true }
    element.addEventListener("click", capture, true)
    window.addEventListener("click", bubble)
    document.addEventListener("visibilitychange", visibility)
    changed.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
    const dispose = () => {
      observer?.disconnect()
      changed.disconnect()
      element.removeEventListener("click", capture, true)
      window.removeEventListener("click", bubble)
      document.removeEventListener("visibilitychange", visibility)
    }
    return {
      dispose,
      finish() {
        if (observer) collect(observer.takeRecords())
        const final = read()
        const matched = entries.filter((entry) => entry.startTime === captured?.timeStamp)
        const entry = matched.length === 1 ? matched[0] : undefined
        const issues = [
          ...(!supported ? ["EVENT_TIMING_UNSUPPORTED"] : []),
          ...(clicks !== 1 || !captured?.isTrusted || !captured.actionContainsTarget ? ["TRUSTED_ACTION_NOT_UNIQUE"] : []),
          ...(origin !== performance.timeOrigin || hidden ? ["DOCUMENT_CHANGED_OR_HIDDEN"] : []),
          ...(before.ready ? ["SEMANTIC_STATE_ALREADY_READY_BEFORE_ACTION"] : []),
          ...(matched.length === 0 ? ["EVENT_NOT_REPORTED_CENSORSHIP_OR_DELIVERY_UNKNOWN"] : []),
          ...(matched.length > 1 ? ["AMBIGUOUS_EVENT_ENTRY"] : []),
          ...(!dispatch?.ready ? ["SEMANTICS_NOT_READY_DURING_DISPATCH"] : []),
          ...(invalidated || !final.ready ? ["SEMANTIC_IDENTITY_CHANGED_AFTER_DISPATCH"] : []),
          ...(entry && !(entry.targetMatches || entry.targetUnavailable && entry.capturedTargetDisconnected)
            ? ["EVENT_TARGET_MISMATCH"] : []),
          ...(entry && (!Number.isFinite(entry.duration) || entry.duration < 16 || entry.duration % 8 !== 0
            || !Number.isFinite(entry.processingStart) || !Number.isFinite(entry.processingEnd)
            || entry.processingStart < entry.startTime || entry.processingEnd < entry.processingStart
            || entry.processingEnd > entry.startTime + entry.duration + 4
            || !Number.isInteger(entry.interactionId) || entry.interactionId <= 0)
            ? ["EVENT_FIELDS_INCOMPATIBLE"] : []),
          ...(entry && dispatch && !(dispatch.observedAt >= entry.processingStart && dispatch.observedAt <= entry.processingEnd)
            ? ["SEMANTIC_OBSERVATION_OUTSIDE_DISPATCH"] : []),
        ]
        dispose()
        return {
          state: issues.length ? "INCONCLUSIVE" as const : "EVENT_AND_SYNCHRONOUS_SEMANTICS_BOUND" as const,
          performanceQualification: "NOT_CERTIFIED" as const,
          budgetVerdict: "NOT_EVALUATED" as const,
          timeOrigin: origin, expected, before, captured, dispatch, final, clicks, invalidated, entries, issues,
          durationThresholdMs: 16, roundingQuantumMs: 8,
          durationIntervalMs: entry ? { lower: Math.max(0, entry.duration - 4), upper: entry.duration + 4 } : null,
          interpretation: "Browser event-to-next-render-update interval; semantic state observed during its dispatch. No physical display, final asynchronous frame, native corpus or budget certification.",
        }
      },
    }
  }, expected)
  return {
    finish: () => probe.evaluate((state) => state.finish()),
    dispose: async () => {
      const failures: unknown[] = []
      try { await probe.evaluate((state) => state.dispose()) }
      catch (error) { failures.push(error) }
      try { await probe.dispose() }
      catch (error) { failures.push(error) }
      if (failures.length) throw new AggregateError(failures, "Atlas Event Timing probe cleanup failed")
    },
  }
}
