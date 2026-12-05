import { createEffect, onCleanup, onMount } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import { nextExplorerNode } from "./exploration"
import { elementVerticalScale } from "./workspace-panel-focus"
import type { ExplorerDetailLevel, ExplorerLane, ExplorerRelation, ExplorerViewport } from "./exploration"

type EdgePath = { id: string; path: string; selected: boolean }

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
    const anchor = [...elements].find(([id, element]) => {
      if (id.startsWith("scope:") || !element.isConnected || !canvas?.contains(element)) return false
      const box = element.getBoundingClientRect()
      return box.bottom > viewport.top && box.top < viewport.bottom && box.right > viewport.left && box.left < viewport.right
    })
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
    const box = union.right - union.left <= width && union.bottom - union.top <= height ? union : boxes[0]
    const left = viewport.left + scroller.clientLeft * scaleX
    const top = viewport.top + scroller.clientTop * scaleY
    const marginX = Math.max(0, Math.min(12 * scaleX, (width - (box.right - box.left)) / 2))
    const marginY = Math.max(0, Math.min(12 * scaleY, (height - (box.bottom - box.top)) / 2))
    scroller.scrollLeft += revealOffset(box.left, box.right, left, left + width, marginX) / scaleX
    scroller.scrollTop += revealOffset(box.top, box.bottom, top, top + height, marginY) / scaleY
    if (view.contained) return
    const parent = root?.closest<HTMLElement>(".atw-main, .atlas-main")
    if (!parent) {
      targets[0].scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })
      return
    }
    const parentBounds = parent.getBoundingClientRect()
    const bar = root?.closest(".atw-workspace")?.querySelector<HTMLElement>(":scope > .atw-investigation-bar")
    const start = Math.max(0, parentBounds.top, bar?.getBoundingClientRect().bottom ?? parentBounds.top)
    const end = Math.min(window.innerHeight, parentBounds.bottom)
    const updated = targets.map((element) => element.getBoundingClientRect())
    const first = Math.min(...updated.map((item) => item.top))
    const last = Math.max(...updated.map((item) => item.bottom))
    const target = last - first <= end - start ? { top: first, bottom: last } : updated[0]
    const margin = Math.max(0, Math.min(12 * scaleY, (end - start - (target.bottom - target.top)) / 2))
    parent.scrollTop += revealOffset(target.top, target.bottom, start, end, margin) / elementVerticalScale(parent)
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
        pendingRestore ??= remember()
        const selected = input.selection()
        pendingReveal ??= selected ? [selected] : undefined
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
    if (!canvas?.isConnected) return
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
    for (const edge of input.relations()) {
      if (edge.relation !== "depends-on") continue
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
        path: vertical
          ? `M ${x1} ${y1} C ${x1} ${middle}, ${x2} ${middle}, ${x2} ${y2}`
          : `M ${x1} ${y1} C ${bend} ${y1}, ${bend} ${y2}, ${x2} ${y2}`,
        selected:
          edge.id === input.selectedRelation() || edge.from === input.selection() || edge.to === input.selection(),
      })
    }
    // Geometry can settle after a connector receives focus. Keep its keyed
    // identity so updating the path does not replace the keyboard target.
    setView(
      "paths",
      reconcile(
        paths.sort((a, b) => Number(b.selected) - Number(a.selected) || a.id.localeCompare(b.id)).slice(0, 64),
        { key: "id" },
      ),
    )
    finishMeasure()
  }

  function schedule() {
    if (root && !root.isConnected) return
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(measure)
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
    window.addEventListener("resize", schedule)
    parent?.addEventListener("scroll", schedule, { passive: true })
    void document.fonts.ready.then(schedule)
    onCleanup(() => {
      observer?.disconnect()
      observer = undefined
      parent?.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
    })
  })
  onCleanup(() => {
    remember()
    cancelAnimationFrame(frame)
    cancelAnimationFrame(focusFrame)
  })

  function focusInspector() {
    cancelAnimationFrame(focusFrame)
    focusFrame = requestAnimationFrame(
      () => inspectorHeading?.isConnected && inspectorHeading.focus({ preventScroll: true }),
    )
  }

  function closeInspector() {
    const id = input.selection()
    input.onClearSelection()
    cancelAnimationFrame(focusFrame)
    focusFrame = requestAnimationFrame(() => {
      const element = [...elements].find(([key, item]) => key.endsWith(`:${id}`) && item.isConnected)?.[1]
      const button =
        element?.querySelector<HTMLButtonElement>(".atv-node-select") ??
        (id === input.scope() ? scopeCaption?.querySelector<HTMLButtonElement>("button") : undefined)
      button?.focus({ preventScroll: true })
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
