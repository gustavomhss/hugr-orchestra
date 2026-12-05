import { createEffect, onCleanup, onMount } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import { nextExplorerNode } from "./exploration"
import { elementVerticalScale } from "./workspace-panel-focus"
import type { ExplorerDetailLevel, ExplorerLane, ExplorerRelation, ExplorerViewport } from "./exploration"

type EdgePath = { id: string; path: string; selected: boolean }
type Point = { x: number; y: number }

// Viewport state belongs to this workspace instance, not the repository model or a global cache.
export function createExplorerMap(input: {
  scope: () => string
  revision: () => string | undefined
  selection: () => string | undefined
  selectedRelation: () => string | undefined
  presentation: () => "map" | "list"
  detailLevel: () => ExplorerDetailLevel
  relations: () => readonly ExplorerRelation[]
  pages: () => Record<ExplorerLane, number>
  onRestorePages: (pages: Record<ExplorerLane, number>) => void
  onRestoreDetail: (level: ExplorerDetailLevel) => void
  onClearSelection: () => void
  viewportCache?: Map<string, ExplorerViewport>
}) {
  const [view, setView] = createStore({
    paths: [] as EdgePath[],
    viewportHeight: 0,
    contained: false,
    inspectorInset: undefined as number | undefined,
    inspectorHeight: undefined as number | undefined,
  })
  const elements = new Map<string, HTMLElement>()
  const lanes = new Map<ExplorerLane, HTMLDivElement>()
  const cache = input.viewportCache ?? new Map<string, ExplorerViewport>()
  let root: HTMLDivElement | undefined
  let mapArea: HTMLElement | undefined
  let canvas: HTMLDivElement | undefined
  let scopeCaption: HTMLDivElement | undefined
  let inspectorHeading: HTMLHeadingElement | undefined
  let frame = 0
  let focusFrame = 0
  let stackedFocusFrame = 0
  let pendingInspectorFocus = false
  let inspectorFocusOrigin: Element | null = null
  let previousSelection: string | undefined
  let previousSelectedRelation: string | undefined
  let previousPresentation: "map" | "list" | undefined
  let pendingReveal: readonly string[] | undefined
  let revealGeometry: string | undefined
  let pendingRestore: ExplorerViewport | undefined
  let previousRelations: readonly ExplorerRelation[] | undefined
  let key = ""
  let observer: ResizeObserver | undefined

  function remember() {
    if (!key) return
    const scroller = canvas?.parentElement
    if (!canvas?.isConnected || !scroller) return cache.get(key)
    const viewport = scroller.getBoundingClientRect()
    const scaleX = viewport.width / scroller.offsetWidth || 1
    const scaleY = elementVerticalScale(scroller)
    const anchors = [...elements].filter(([id, element]) => {
      if (id.startsWith("scope:") || !element.isConnected || !canvas?.contains(element)) return false
      if (element.closest<HTMLElement>(".atv-lane")?.dataset.pinnedContext === "true") return false
      const box = element.getBoundingClientRect()
      return box.bottom > viewport.top && box.top < viewport.bottom && box.right > viewport.left && box.left < viewport.right
    })
    // Pinned context does not track the scrolling content. Restore the inspected
    // card when it is visible, including after the inspector changes map width.
    const anchor = anchors.find(([, element]) => element.dataset.nodeId === input.selection()) ?? anchors[0]
    const box = anchor?.[1].getBoundingClientRect()
    const saved: ExplorerViewport = {
      detailLevel: input.detailLevel(),
      pages: { ...input.pages() },
      scroll: { consumers: 0, inside: 0, dependencies: 0 },
      canvasScroll: scroller.scrollTop,
      canvasScrollLeft: scroller.scrollLeft,
      canvasAnchor: anchor && box ? {
        key: anchor[0],
        left: (box.left - viewport.left) / scaleX,
        top: (box.top - viewport.top) / scaleY,
      } : undefined,
    }
    cache.set(key, saved)
    if (cache.size > 80) cache.delete(cache.keys().next().value!)
    return saved
  }

  function nodeElement(id: string) {
    return [...elements].find(
      ([key, element]) => key.endsWith(`:${id}`) && element.isConnected && canvas?.contains(element),
    )?.[1]
  }

  function selectedTargets() {
    const relation = input.selectedRelation()
    const edge = input.relations().find((item) => item.id === relation)
    if (edge) return [edge.from, edge.to]
    const selected = input.selection()
    return selected ? [selected] : undefined
  }

  function mainViewport() {
    const element = root?.closest<HTMLElement>(".atw-main, .atlas-main")
    if (!element) return
    const bounds = element.getBoundingClientRect()
    const bar = root?.closest(".atw-workspace")?.querySelector<HTMLElement>(":scope > .atw-investigation-bar")
    return {
      element,
      top: Math.max(0, bounds.top, bar?.getBoundingClientRect().bottom ?? bounds.top),
      bottom: Math.min(window.innerHeight, bounds.bottom),
    }
  }

  function reveal(ids: readonly string[]) {
    const scroller = canvas?.parentElement
    const targets = ids.flatMap((id) => {
      const element = nodeElement(id)
      return element ? [element] : []
    })
    if (!scroller || !targets.length) return
    const viewport = scroller.getBoundingClientRect()
    const scaleX = viewport.width / scroller.offsetWidth || 1
    const scaleY = elementVerticalScale(scroller)
    const boxes = targets.map((element) => element.getBoundingClientRect())
    const union = {
      left: Math.min(...boxes.map((box) => box.left)),
      right: Math.max(...boxes.map((box) => box.right)),
      top: Math.min(...boxes.map((box) => box.top)),
      bottom: Math.max(...boxes.map((box) => box.bottom)),
    }
    const width = scroller.clientWidth * scaleX
    const height = scroller.clientHeight * scaleY
    // A relation keeps both endpoints in view when they fit. Larger relations
    // reveal their origin without dragging an already visible card to the top.
    const fits = union.right - union.left <= width && union.bottom - union.top <= height
    const box = fits ? union : boxes[0]
    const left = viewport.left + scroller.clientLeft * scaleX
    const top = viewport.top + scroller.clientTop * scaleY
    const marginX = Math.max(0, Math.min(12 * scaleX, (width - (box.right - box.left)) / 2))
    const marginY = Math.max(0, Math.min(12 * scaleY, (height - (box.bottom - box.top)) / 2))
    scroller.scrollLeft += revealOffset(box.left, box.right, left, left + width, marginX) / scaleX
    const previousScroll = scroller.scrollTop
    scroller.scrollTop += revealOffset(box.top, box.bottom, top, top + height, marginY) / scaleY
    if (scroller.scrollTop !== previousScroll || (input.selectedRelation() && targets.length > 1))
      alignRevealToCardGap(fits ? targets : [targets[0]])
    if (view.contained || pendingInspectorFocus) return
    const area = mainViewport()
    if (!area) {
      targets[0].scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })
      return
    }
    const updated = targets.map((element) => element.getBoundingClientRect())
    const first = Math.min(...updated.map((item) => item.top))
    const last = Math.max(...updated.map((item) => item.bottom))
    const target = last - first <= area.bottom - area.top ? { top: first, bottom: last } : updated[0]
    const margin = Math.max(0, Math.min(12 * scaleY, (area.bottom - area.top - (target.bottom - target.top)) / 2))
    area.element.scrollTop +=
      revealOffset(target.top, target.bottom, area.top, area.bottom, margin) / elementVerticalScale(area.element)
  }

  function alignRevealToCardGap(targets: HTMLElement[]) {
    const scroller = canvas?.parentElement
    if (!scroller) return
    const viewport = scroller.getBoundingClientRect()
    const scaleX = viewport.width / scroller.offsetWidth || 1
    const scaleY = elementVerticalScale(scroller)
    const top = viewport.top + scroller.clientTop * scaleY
    const bottom = top + scroller.clientHeight * scaleY
    const left = viewport.left + scroller.clientLeft * scaleX
    const right = left + scroller.clientWidth * scaleX
    const boxes = targets.map((element) => element.getBoundingClientRect())
    const minimum = Math.max(-scroller.scrollTop * scaleY, Math.max(...boxes.map((box) => box.bottom)) - bottom)
    const maximum = Math.min(
      (scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop) * scaleY,
      Math.min(...boxes.map((box) => box.top)) - top,
    )
    if (minimum > maximum) return
    const cards = [...elements].flatMap(([id, element]) => {
      if (id.startsWith("scope:") || !element.isConnected || !canvas?.contains(element)) return []
      const lane = element.closest<HTMLElement>(".atv-lane")
      if (lane && getComputedStyle(lane).position === "sticky") return []
      const title = element.querySelector(".atv-node-title strong")
      const box = element.getBoundingClientRect()
      if (!title || box.right <= left + 1 || box.left >= right - 1) return []
      return [{ box, title: title.getBoundingClientRect() }]
    })
    // Refine automatic movement or an explicit relation reveal. Prefer a nearby
    // card gap over an anonymous tail above the selected objects; keep the full
    // target union visible and never snap ordinary reading scrolls.
    const offsets = cards
      .filter((card) => card.box.bottom > top + 1 && card.title.top < top - 1)
      .flatMap((card) => [
        Math.min(maximum, card.box.bottom - top + 12 * scaleY),
        Math.max(minimum, card.box.top - top - 12 * scaleY),
      ])
      .filter((offset) => offset >= minimum && offset <= maximum && cards.every((card) =>
        card.box.bottom - offset <= top + 1 || card.box.top - offset >= bottom - 1 ||
        (card.title.top - offset >= top - 1 && card.title.bottom - offset <= bottom + 1 &&
          card.title.left >= left - 1 && card.title.right <= right + 1),
      ))
      .sort((a, b) => Math.abs(a) - Math.abs(b))
    if (offsets[0] !== undefined) scroller.scrollTop += offsets[0] / scaleY
  }

  function revealInspector(heading: HTMLHeadingElement) {
    const area = mainViewport()
    if (!area) {
      heading.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })
      return
    }
    const bounds = heading.getBoundingClientRect()
    const header = heading.closest(".atv-inspector")?.querySelector(".atv-inspector-top")?.getBoundingClientRect()
    const top = Math.min(bounds.top, header?.top ?? bounds.top)
    const bottom = Math.max(bounds.bottom, header?.bottom ?? bounds.bottom)
    if (top >= area.top - 1 && bottom <= area.bottom + 1) return
    const scale = elementVerticalScale(area.element)
    const margin = Math.max(0, Math.min(12 * scale, area.bottom - area.top - (bottom - top)))
    area.element.scrollTop += (top - area.top - margin) / scale
  }

  function finishMeasure() {
    if (pendingReveal) {
      const targets = pendingReveal.flatMap((id) => {
        const element = nodeElement(id)
        return element ? [element] : []
      })
      const scroller = canvas?.parentElement
      const viewport = scroller?.getBoundingClientRect()
      const geometry =
        targets.length && viewport
          ? JSON.stringify([
              pendingReveal,
              view.contained,
              viewport.x,
              viewport.y,
              viewport.width,
              viewport.height,
              targets.map((element) => [element.offsetWidth, element.offsetHeight]),
            ])
          : undefined
      if (!geometry || geometry === revealGeometry) {
        pendingReveal = undefined
        revealGeometry = undefined
      } else {
        // Inspector and responsive layout can settle after selection. Recheck
        // that geometry once without turning ordinary scrolling into auto-fit.
        revealGeometry = geometry
        schedule()
      }
    }
    remember()
    if (pendingInspectorFocus && !pendingReveal && !focusFrame) {
      focusFrame = requestAnimationFrame(() => {
        focusFrame = 0
        if (!pendingInspectorFocus || pendingReveal || !inspectorHeading?.isConnected) return
        pendingInspectorFocus = false
        // A deferred reveal must not take focus back from a control the reader
        // reached while the responsive layout was settling.
        if (document.activeElement !== inspectorFocusOrigin && document.activeElement !== document.body) return
        inspectorHeading.focus({ preventScroll: true })
        revealInspector(inspectorHeading)
      })
    }
  }

  function measure() {
    if (root) {
      const parent = root.closest<HTMLElement>(".atw-main, .atlas-main")
      const bounds = root.getBoundingClientRect()
      const parentBounds = parent?.getBoundingClientRect()
      const mapBounds = mapArea?.getBoundingClientRect()
      const bar = root.closest(".atw-workspace")?.querySelector<HTMLElement>(":scope > .atw-investigation-bar")
      const style = getComputedStyle(root)
      const scaleY = elementVerticalScale(root)
      const paddingStart = Number.parseFloat(style.paddingBlockStart) || 0
      const paddingEnd = Number.parseFloat(style.paddingBlockEnd) || 0
      const bottom = Math.min(window.innerHeight, parentBounds?.bottom ?? window.innerHeight)
      const height = Math.floor((bottom - bounds.top) / scaleY - (parent?.scrollTop ?? 0))
      const parentTop = parentBounds?.top ?? 0
      const stickyTop =
        Math.max(0, parentTop, bar?.getBoundingClientRect().bottom ?? parentTop) +
        paddingStart * scaleY
      const inspectorInset = (stickyTop - parentTop) / elementVerticalScale(parent ?? root)
      // The grid can still be below the sticky edge. Keep the actions in view
      // before pinning as well as after the outer reading surface has scrolled.
      const inspectorHeight = Math.max(
        0,
        Math.floor((bottom - Math.max(stickyTop, mapBounds?.top ?? bounds.top)) / scaleY - paddingEnd),
      )
      if (view.inspectorInset !== inspectorInset) setView("inspectorInset", inspectorInset)
      if (view.inspectorHeight !== inspectorHeight) setView("inspectorHeight", inspectorHeight)
      const scroller = canvas?.parentElement
      const footer = mapArea?.querySelector<HTMLElement>(".atv-map-footer")
      let minimumHeight = 420
      if (scroller?.isConnected && footer) {
        const cards = [...elements]
          .filter(([id, element]) => !id.startsWith("scope:") && element.isConnected && canvas?.contains(element))
          .map(([, element]) => element.offsetHeight)
        const chrome =
          (scroller.getBoundingClientRect().top - bounds.top) / scaleY + footer.offsetHeight + paddingEnd
        // The shared viewport needs room for a complete card; the remaining
        // rows belong to that viewport's content rather than separate scrolls.
        minimumHeight = Math.max(minimumHeight, chrome + Math.max(0, ...cards) + 24)
      }
      const contained = root.clientWidth >= 680 && height >= minimumHeight
      if (view.viewportHeight !== height) setView("viewportHeight", height)
      if (view.contained !== contained) {
        const restoring = !!pendingRestore
        pendingRestore ??= remember()
        if (!restoring) pendingReveal ??= selectedTargets()
        setView("contained", contained)
        schedule()
        return
      }
    }
    for (const [id, element] of elements) {
      if (element.isConnected) continue
      observer?.unobserve(element)
      elements.delete(id)
    }
    for (const id of elements.keys()) if (id.startsWith("scope:")) elements.delete(id)
    if (scopeCaption?.isConnected && canvas?.contains(scopeCaption)) elements.set(`scope:${input.scope()}`, scopeCaption)
    if (canvas?.isConnected && canvas.parentElement) {
      const style = getComputedStyle(canvas)
      const padding = (Number.parseFloat(style.paddingBlockStart) || 0) + (Number.parseFloat(style.paddingBlockEnd) || 0)
      for (const name of ["consumers", "dependencies"] as const) {
        const lane = lanes.get(name)?.closest<HTMLElement>(".atv-lane")
        if (!lane || lane.parentElement !== canvas) continue
        // Pin only context that fits in the shared viewport; larger frontiers
        // must remain reachable through its ordinary scroll.
        lane.dataset.pinnedContext = lane.offsetHeight + padding <= canvas.parentElement.clientHeight ? "true" : "false"
      }
    }
    if (pendingRestore && canvas?.isConnected && canvas.parentElement) {
      const scroller = canvas.parentElement
      scroller.scrollTop = pendingRestore.canvasScroll ?? 0
      scroller.scrollLeft = pendingRestore.canvasScrollLeft ?? 0
      const anchor = pendingRestore.canvasAnchor
      const element = anchor ? elements.get(anchor.key) : undefined
      if (anchor && element?.isConnected && canvas.contains(element)) {
        const viewport = scroller.getBoundingClientRect()
        const box = element.getBoundingClientRect()
        scroller.scrollLeft += (box.left - viewport.left) / (viewport.width / scroller.offsetWidth || 1) - anchor.left
        scroller.scrollTop += (box.top - viewport.top) / elementVerticalScale(scroller) - anchor.top
      }
      pendingRestore = undefined
    }
    if (pendingReveal) {
      reveal(pendingReveal)
    }
    if (!canvas?.isConnected) {
      finishMeasure()
      return
    }
    if (input.presentation() !== "map") {
      finishMeasure()
      return
    }
    const bounds = canvas.getBoundingClientRect()
    const scaleX = bounds.width / canvas.offsetWidth || 1
    const scaleY = elementVerticalScale(canvas)
    const positions = new Map<string, DOMRect[]>()
    for (const [key, element] of elements) {
      if (!element.isConnected || !canvas.contains(element)) continue
      const id = key.slice(key.indexOf(":") + 1)
      const rect = element.getBoundingClientRect()
      if (!rect.width || !rect.height) continue
      const found = positions.get(id) ?? []
      // Nodes and connectors share canvas-local CSS pixels, including under
      // CSS zoom. Scrolling clips the whole world, never an endpoint fragment.
      found.push(new DOMRect(
        (rect.left - bounds.left) / scaleX,
        (rect.top - bounds.top) / scaleY,
        rect.width / scaleX,
        rect.height / scaleY,
      ))
      positions.set(id, found)
    }
    const paths: EdgePath[] = []
    const cards = [...positions.values()].flat()
    const selected = (edge: ExplorerRelation) =>
      edge.id === input.selectedRelation() || edge.from === input.selection() || edge.to === input.selection()
    const edges = input.relations().filter((edge) => edge.relation === "depends-on")
      .sort((a, b) => Number(selected(b)) - Number(selected(a)) || a.id.localeCompare(b.id))
    for (const edge of edges) {
      const from = positions.get(edge.from)
      const to = positions.get(edge.to)
      if (!from?.length || !to?.length) continue
      const pairs = from.flatMap((a) => to.map((b) => ({ a, b, distance: Math.abs(a.x - b.x) + Math.abs(a.y - b.y) })))
      pairs.sort((a, b) => a.distance - b.distance)
      const pair = pairs[0]
      if (!pair) continue
      const a = pair.a
      const b = pair.b
      const vertical =
        Math.min(a.right, b.right) > Math.max(a.left, b.left) && (a.bottom + 8 < b.top || b.bottom + 8 < a.top)
      const sameColumn = Math.abs(a.x - b.x) < 24
      const forward = b.x > a.x
      const downward = b.top > a.top
      const x1 = vertical ? a.left + a.width / 2 : sameColumn || forward ? a.right + 2 : a.left - 2
      const x2 = vertical ? b.left + b.width / 2 : sameColumn || !forward ? b.right + 2 : b.left - 2
      const y1 = vertical ? (downward ? a.bottom + 2 : a.top - 2) : a.top + a.height / 2
      const y2 = vertical ? (downward ? b.top - 3 : b.bottom + 3) : b.top + b.height / 2
      const bend = sameColumn ? Math.max(x1, x2) + 28 : (x1 + x2) / 2
      const middle = (y1 + y2) / 2
      paths.push({
        id: edge.id,
        path: connectorPath(
          [
            { x: x1, y: y1 },
            vertical ? { x: x1, y: middle } : { x: bend, y: y1 },
            vertical ? { x: x2, y: middle } : { x: bend, y: y2 },
            { x: x2, y: y2 },
          ],
          a, b, cards, vertical, vertical ? canvas.offsetWidth : canvas.offsetHeight,
        ),
        selected: selected(edge),
      })
      if (paths.length === 64) break
    }
    // Geometry can settle after a connector receives focus. Keep its keyed
    // identity so updating the path does not replace the keyboard target.
    setView("paths", reconcile(paths, { key: "id" }))
    finishMeasure()
  }

  function schedule() {
    if (root && !root.isConnected) return
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(measure)
  }

  function onResize() {
    const targets = selectedTargets()
    if (targets) {
      pendingReveal = targets
      revealGeometry = undefined
    }
    schedule()
  }

  createEffect(() => {
    const presentation = input.presentation()
    const changedPresentation = previousPresentation !== undefined && previousPresentation !== presentation
    previousPresentation = presentation
    const next = JSON.stringify([input.scope(), presentation, input.revision()])
    if (next === key) return
    key = next
    const retained = cache.get(key)
    const initial = retained ?? {
      detailLevel: input.detailLevel(),
      pages: { consumers: 0, inside: 0, dependencies: 0 },
      scroll: { consumers: 0, inside: 0, dependencies: 0 },
    }
    input.onRestorePages(initial.pages)
    if (retained) input.onRestoreDetail(retained.detailLevel)
    pendingRestore = initial
    const selected = input.selection()
    const relation = input.selectedRelation()
    const edge = input.relations().find((item) => item.id === relation)
    previousSelection = selected
    previousSelectedRelation = relation
    pendingReveal = retained ? undefined : [input.scope()]
    if (!retained || changedPresentation) {
      if (edge) pendingReveal = [edge.from, edge.to]
      else if (selected) pendingReveal = [selected]
    }
    schedule()
  })
  createEffect(() => {
    const relations = input.relations()
    if (relations !== previousRelations && !pendingRestore) pendingRestore = cache.get(key)
    previousRelations = relations
    input.pages().consumers
    input.pages().inside
    input.pages().dependencies
    input.detailLevel()
    const relation = input.selectedRelation()
    const selected = input.selection()
    if (selected !== previousSelection) {
      previousSelection = selected
      pendingReveal = selected ? [selected] : undefined
    }
    if (relation !== previousSelectedRelation) {
      previousSelectedRelation = relation
      const edge = relations.find((item) => item.id === relation)
      if (edge) pendingReveal = [edge.from, edge.to]
    }
    schedule()
  })
  onMount(() => {
    observer = new ResizeObserver(schedule)
    if (root) observer.observe(root)
    const parent = root?.closest<HTMLElement>(".atw-main, .atlas-main")
    const bar = root?.closest(".atw-workspace")?.querySelector<HTMLElement>(":scope > .atw-investigation-bar")
    if (parent) observer.observe(parent)
    if (bar) observer.observe(bar)
    if (mapArea) observer.observe(mapArea)
    if (canvas) observer.observe(canvas)
    if (canvas?.parentElement) observer.observe(canvas.parentElement)
    if (scopeCaption) observer.observe(scopeCaption)
    for (const element of elements.values()) observer.observe(element)
    schedule()
    window.addEventListener("resize", onResize)
    parent?.addEventListener("scroll", schedule, { passive: true })
    void document.fonts.ready.then(schedule)
    onCleanup(() => {
      observer?.disconnect()
      observer = undefined
      parent?.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", onResize)
    })
  })
  onCleanup(() => {
    remember()
    cancelAnimationFrame(frame)
    cancelAnimationFrame(focusFrame)
    cancelAnimationFrame(stackedFocusFrame)
  })

  function focusStackedInspector() {
    cancelAnimationFrame(stackedFocusFrame)
    const origin = document.activeElement
    stackedFocusFrame = requestAnimationFrame(() => {
      stackedFocusFrame = 0
      if (document.activeElement !== origin && document.activeElement !== document.body) return
      const inspector = inspectorHeading?.closest<HTMLElement>(".atv-inspector")
      if (!inspector?.isConnected || !mapArea?.isConnected) return
      if (inspector.getBoundingClientRect().top < mapArea.getBoundingClientRect().bottom - 1) return
      focusInspector()
    })
  }

  function focusInspector() {
    cancelAnimationFrame(stackedFocusFrame)
    stackedFocusFrame = 0
    cancelAnimationFrame(focusFrame)
    focusFrame = 0
    inspectorFocusOrigin = document.activeElement
    pendingInspectorFocus = true
    schedule()
  }

  function revealNodes(ids: readonly string[]) {
    cancelAnimationFrame(stackedFocusFrame)
    stackedFocusFrame = 0
    cancelAnimationFrame(focusFrame)
    focusFrame = 0
    pendingInspectorFocus = false
    pendingReveal = ids
    revealGeometry = undefined
    schedule()
  }

  function closeInspector() {
    const id = input.selection()
    cancelAnimationFrame(stackedFocusFrame)
    stackedFocusFrame = 0
    pendingInspectorFocus = false
    input.onClearSelection()
    cancelAnimationFrame(focusFrame)
    focusFrame = requestAnimationFrame(() => {
      focusFrame = 0
      const element = [...elements].find(([key, item]) => key.endsWith(`:${id}`) && item.isConnected)?.[1] ??
        (id ? root?.querySelector<HTMLElement>(`article[data-node-id="${CSS.escape(id)}"]`) : undefined)
      const button =
        element?.querySelector<HTMLButtonElement>(".atv-node-select") ??
        (id === input.scope() ? scopeCaption?.querySelector<HTMLButtonElement>("button") : undefined)
      const inCanvas = !!button && !!canvas?.isConnected && canvas.contains(button)
      button?.focus({ preventScroll: inCanvas })
      if (id && inCanvas) revealNodes([id])
    })
  }

  function onKeyDown(event: KeyboardEvent) {
    if (!(event.target instanceof HTMLElement) || !event.target.classList.contains("atv-node-select")) return
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return
    const current = event.target.closest<HTMLElement>("[data-node-id]")
    if (!current) return
    const candidates = [...elements].filter(
      ([key, item]) => !key.startsWith("scope:") && item.isConnected && canvas?.contains(item),
    )
    const points = candidates.map(([id, element]) => {
      const rect = element.getBoundingClientRect()
      return { id, x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    })
    const currentId = candidates.find(([, item]) => item === current)?.[0]
    if (!currentId) return
    const lane = currentId.slice(0, currentId.indexOf(":"))
    const sameLane = candidates.filter(([id]) => id.startsWith(`${lane}:`))
    const id =
      event.key === "Home"
        ? sameLane[0]?.[0]
        : event.key === "End"
          ? sameLane.at(-1)?.[0]
          : nextExplorerNode(points, currentId, event.key as "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown")
    const button = id ? elements.get(id)?.querySelector<HTMLButtonElement>(".atv-node-select") : undefined
    if (!button) return
    event.preventDefault()
    button.focus({ preventScroll: true })
    const selected = elements.get(id!)?.dataset.nodeId
    pendingReveal = selected ? [selected] : undefined
    schedule()
  }

  return {
    view,
    registerRoot: (element: HTMLDivElement) => {
      root = element
    },
    registerMap: (element: HTMLElement) => {
      mapArea = element
    },
    registerCanvas: (element: HTMLDivElement) => {
      if (canvas) observer?.unobserve(canvas)
      if (canvas?.parentElement) observer?.unobserve(canvas.parentElement)
      canvas = element
      observer?.observe(element)
      if (element.parentElement) observer?.observe(element.parentElement)
      schedule()
    },
    registerScope: (element: HTMLDivElement) => {
      if (scopeCaption) observer?.unobserve(scopeCaption)
      scopeCaption = element
      observer?.observe(element)
      schedule()
    },
    registerLane: (name: ExplorerLane, element: HTMLDivElement) => {
      lanes.set(name, element)
      schedule()
    },
    registerNode: (name: ExplorerLane, id: string, element: HTMLElement) => {
      const previous = elements.get(`${name}:${id}`)
      if (previous) observer?.unobserve(previous)
      elements.set(`${name}:${id}`, element)
      observer?.observe(element)
      schedule()
    },
    registerHeading: (element: HTMLHeadingElement) => {
      inspectorHeading = element
      if (pendingInspectorFocus) schedule()
    },
    onScroll: () => {
      if (!pendingRestore) remember()
      schedule()
    },
    preserveViewport: () => {
      pendingRestore = remember()
      schedule()
    },
    restoreViewport: () => {
      pendingRestore = cache.get(key)
      schedule()
    },
    resetViewport: () => {
      input.onRestorePages({ consumers: 0, inside: 0, dependencies: 0 })
      pendingRestore = undefined
      pendingReveal = [input.scope()]
      if (canvas?.parentElement) {
        canvas.parentElement.scrollTop = 0
        canvas.parentElement.scrollLeft = 0
      }
      remember()
      schedule()
    },
    startLane: (name: ExplorerLane) => {
      const node = lanes.get(name)?.querySelector<HTMLElement>("[data-node-id]")?.dataset.nodeId
      pendingReveal = node ? [node] : undefined
      remember()
      schedule()
    },
    remember,
    schedule,
    focusInspector,
    focusStackedInspector,
    revealNodes,
    closeInspector,
    onKeyDown,
  }
}

function revealOffset(start: number, end: number, viewportStart: number, viewportEnd: number, margin: number) {
  if (viewportEnd <= viewportStart) return 0
  if (start >= viewportStart - 1 && end <= viewportEnd + 1) return 0
  // A larger card already spanning the viewport must not bounce between edges.
  if (start < viewportStart && end > viewportEnd) return 0
  if (start < viewportStart) return start - viewportStart - margin
  if (end > viewportEnd)
    return end - start > viewportEnd - viewportStart ? start - viewportStart - margin : end - viewportEnd + margin
  return 0
}

function crossesCard(from: Point, to: Point, box: DOMRect, padding = 4) {
  const left = box.left - padding
  const right = box.right + padding
  const top = box.top - padding
  const bottom = box.bottom + padding
  if (Math.max(from.x, to.x) < left || Math.min(from.x, to.x) > right ||
      Math.max(from.y, to.y) < top || Math.min(from.y, to.y) > bottom) return false
  const dx = to.x - from.x
  const dy = to.y - from.y
  const sides = [
    dx * (top - from.y) - dy * (left - from.x),
    dx * (top - from.y) - dy * (right - from.x),
    dx * (bottom - from.y) - dy * (left - from.x),
    dx * (bottom - from.y) - dy * (right - from.x),
  ]
  return Math.min(...sides) <= 0 && Math.max(...sides) >= 0
}

function roundedPath(points: readonly Point[]) {
  let path = `M ${points[0].x} ${points[0].y}`
  for (let index = 1; index < points.length - 1; index++) {
    const before = points[index - 1]
    const point = points[index]
    const after = points[index + 1]
    const incoming = Math.hypot(point.x - before.x, point.y - before.y)
    const outgoing = Math.hypot(after.x - point.x, after.y - point.y)
    const radius = Math.min(6, incoming / 2, outgoing / 2)
    if (!radius) continue
    const start = { x: point.x + (before.x - point.x) * radius / incoming, y: point.y + (before.y - point.y) * radius / incoming }
    const end = { x: point.x + (after.x - point.x) * radius / outgoing, y: point.y + (after.y - point.y) * radius / outgoing }
    path += ` L ${start.x} ${start.y} Q ${point.x} ${point.y} ${end.x} ${end.y}`
  }
  const last = points[points.length - 1]
  return `${path} L ${last.x} ${last.y}`
}

function connectorPath(
  curve: readonly [Point, Point, Point, Point],
  source: DOMRect,
  target: DOMRect,
  cards: readonly DOMRect[],
  vertical: boolean,
  limit: number,
) {
  const [start, first, second, end] = curve
  const direct = `M ${start.x} ${start.y} C ${first.x} ${first.y}, ${second.x} ${second.y}, ${end.x} ${end.y}`
  // Sample the cubic rather than its bounding rectangle: a clean curve keeps
  // its original shape. At most 64 rendered paths reach this bounded routing.
  const samples = Array.from({ length: 17 }, (_, index) => {
    const t = index / 16
    const s = 1 - t
    return {
      x: s ** 3 * start.x + 3 * s ** 2 * t * first.x + 3 * s * t ** 2 * second.x + t ** 3 * end.x,
      y: s ** 3 * start.y + 3 * s ** 2 * t * first.y + 3 * s * t ** 2 * second.y + t ** 3 * end.y,
    }
  })
  const blockers = cards.filter((box) => box !== source && box !== target &&
    samples.some((point, index) => index > 0 && crossesCard(samples[index - 1], point, box)))
  if (!blockers.length) return direct
  const firstLead = vertical
    ? { x: start.x, y: start.y + (start.y > source.bottom ? 8 : -8) }
    : { x: start.x + (start.x > source.right ? 8 : -8), y: start.y }
  const lastLead = vertical
    ? { x: end.x, y: end.y + (end.y > target.bottom ? 8 : -8) }
    : { x: end.x + (end.x > target.right ? 8 : -8), y: end.y }
  const distance = (channel: number) => Math.abs(channel - (vertical ? start.x : start.y)) + Math.abs(channel - (vertical ? end.x : end.y))
  const channels = [...new Set(blockers.flatMap((box) => vertical ? [box.left - 8, box.right + 8] : [box.top - 8, box.bottom + 8]))]
    .filter((channel) => channel >= 8 && channel <= limit - 8)
    .sort((a, b) => distance(a) - distance(b) || a - b)
    .slice(0, 10)
  // The two canvas margins are bounded fallbacks if the nearby row gaps are full.
  for (const channel of [...channels, 8, limit - 8]) {
    const route = [start, firstLead,
      vertical ? { x: channel, y: firstLead.y } : { x: firstLead.x, y: channel },
      vertical ? { x: channel, y: lastLead.y } : { x: lastLead.x, y: channel },
      lastLead, end].filter((point, index, points) =>
        index === 0 || point.x !== points[index - 1].x || point.y !== points[index - 1].y)
    if (route.some((point, index) => index > 0 && cards.some((box) =>
      crossesCard(route[index - 1], point, box, box === source || box === target ? 1 : 4)))) continue
    return roundedPath(route)
  }
  return direct
}
