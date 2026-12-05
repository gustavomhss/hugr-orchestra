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
    insideScroll: { overflow: false, above: 0, below: 0 },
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
  let pendingReveal: string | undefined
  let revealGeometry: string | undefined
  let pendingRestore: ExplorerViewport | undefined
  let previousRelations: readonly ExplorerRelation[] | undefined
  let key = ""
  let fitKey = ""
  let reservedChrome = 0

  function remember() {
    if (!key) return
    if (![...lanes.values()].some((scroller) => scroller.isConnected)) return cache.get(key)
    const scroll = { consumers: 0, inside: 0, dependencies: 0 }
    const anchors: ExplorerViewport["anchors"] = {}
    for (const [name, scroller] of lanes) {
      if (!scroller.isConnected) continue
      scroll[name] = scroller.scrollTop
      const top = scroller.getBoundingClientRect().top
      const element = [...elements].find(
        ([id, item]) => id.startsWith(`${name}:`) && item.isConnected && item.getBoundingClientRect().bottom > top,
      )?.[1]
      const id = element?.dataset.nodeId
      if (id && element) anchors[name] = { id, offset: element.getBoundingClientRect().top - top }
    }
    const saved = {
      detailLevel: input.detailLevel(), pages: { ...input.pages() }, scroll, anchors,
      canvasScroll: canvas?.parentElement?.scrollTop ?? 0,
    }
    cache.set(key, saved)
    if (cache.size > 80) cache.delete(cache.keys().next().value!)
    return saved
  }

  const readingViewport = (element: HTMLElement | undefined) => element?.closest<HTMLElement>(
    input.presentation() === "list" ? ".atv-canvas-scroll" : ".atv-lane-nodes",
  )

  function reveal(id: string) {
    const element = [...elements].find(([key, item]) => key.endsWith(`:${id}`) && item.isConnected)?.[1]
    const scroller = readingViewport(element)
    if (!element || !scroller) return
    const box = element.getBoundingClientRect()
    const viewport = scroller.getBoundingClientRect()
    // Map selection frames a useful row from its names, including the final row.
    // List reading only moves a row that is outside its reading viewport.
    if ((view.contained && input.presentation() === "map") || box.top < viewport.top || box.bottom > viewport.bottom)
      scroller.scrollTop += (box.top - viewport.top) / elementVerticalScale(scroller) - 2
    if (!view.contained) element.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })
  }

  function allowLastRowStart() {
    const scroller = lanes.get("inside")
    if (!scroller?.isConnected) return
    if (!view.contained || input.presentation() !== "map") {
      scroller.style.removeProperty("--atv-lane-end-space")
      return
    }
    const cards = [...elements]
      .filter(([id, element]) => id.startsWith("inside:") && element.isConnected && scroller.contains(element))
      .map(([, element]) => element.getBoundingClientRect())
    const lastTop = Math.max(...cards.map((card) => card.top))
    const lastHeight = Math.max(0, ...cards.filter((card) => Math.abs(card.top - lastTop) < 1).map((card) => card.height)) /
      elementVerticalScale(scroller)
    const inset = Number.parseFloat(getComputedStyle(scroller).paddingBlockStart) || 0
    // Without this trailing space the browser clamps scrollTop at the last row's
    // bottom, leaving anonymous lower fragments of the preceding row at the top.
    const space = `${cards.length ? Math.max(0, scroller.clientHeight - lastHeight - inset) : 0}px`
    if (scroller.style.getPropertyValue("--atv-lane-end-space") !== space)
      scroller.style.setProperty("--atv-lane-end-space", space)
  }

  function finishMeasure() {
    if (pendingReveal) {
      const element = [...elements].find(([id, item]) => id.endsWith(`:${pendingReveal}`) && item.isConnected)?.[1]
      const scroller = readingViewport(element)
      const viewport = scroller?.getBoundingClientRect()
      const geometry =
        element && viewport
          ? JSON.stringify([
              pendingReveal,
              view.contained,
              viewport.x,
              viewport.y,
              viewport.width,
              viewport.height,
              element.offsetHeight,
            ])
          : undefined
      if (!geometry || geometry === revealGeometry) {
        pendingReveal = undefined
        revealGeometry = undefined
      } else {
        // Restoring a lane can reveal its scroll controls or a clipped-relation
        // notice. Reframe once the resulting geometry has settled, then stop.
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
      const bottom = Math.min(window.innerHeight, parentBounds?.bottom ?? window.innerHeight)
      const height = Math.floor(bottom - bounds.top - (parent?.scrollTop ?? 0))
      const parentTop = parentBounds?.top ?? 0
      const stickyTop =
        Math.max(0, parentTop, bar?.getBoundingClientRect().bottom ?? parentTop) +
        Number.parseFloat(style.paddingBlockStart)
      const inspectorInset = stickyTop - parentTop
      // The grid can still be below the sticky edge. Keep the actions in view
      // before pinning as well as after the outer reading surface has scrolled.
      const inspectorHeight = Math.max(
        0,
        Math.floor(bottom - Math.max(stickyTop, mapBounds?.top ?? bounds.top) - Number.parseFloat(style.paddingBlockEnd)),
      )
      if (view.inspectorInset !== inspectorInset) setView("inspectorInset", inspectorInset)
      if (view.inspectorHeight !== inspectorHeight) setView("inspectorHeight", inspectorHeight)
      const inside = lanes.get("inside")
      const footer = mapArea?.querySelector<HTMLElement>(".atv-map-footer")
      let minimumHeight = 420
      if (inside?.isConnected && footer && mapArea) {
        const viewport = inside.getBoundingClientRect()
        const cards = [...elements]
          .filter(([id, element]) => id.startsWith("inside:") && element.isConnected)
          .map(([, element]) => element.getBoundingClientRect().height)
        const controls = inside.parentElement?.querySelector<HTMLElement>(".atv-lane-scroll")
        const controlSpace = controls
          ? controls.getBoundingClientRect().height + Number.parseFloat(getComputedStyle(controls).marginBlockStart)
          : 0
        const reserve = Number.parseFloat(style.getPropertyValue("--atv-lane-scroll-reserve")) || 0
        const chrome =
          viewport.top -
          bounds.top +
          footer.getBoundingClientRect().bottom -
          viewport.bottom +
          Number.parseFloat(style.paddingBlockEnd) +
          Math.max(reserve, controlSpace) -
          controlSpace
        const nextFitKey = JSON.stringify([
          key,
          bounds.width,
          mapBounds?.width,
          height,
          input.detailLevel(),
        ])
        if (nextFitKey !== fitKey) {
          fitKey = nextFitKey
          reservedChrome = 0
        }
        // Footer notices can appear only after clipping. Retain the measured budget
        // for this geometry so adding that notice cannot alternate the two layouts.
        reservedChrome = Math.max(reservedChrome, chrome)
        minimumHeight = Math.max(minimumHeight, reservedChrome + Math.max(0, ...cards) + 4)
      }
      const contained = bounds.width >= 680 && height >= minimumHeight
      if (view.viewportHeight !== height) setView("viewportHeight", height)
      if (view.contained !== contained) {
        pendingRestore ??= remember()
        pendingReveal ??= input.selection()
        setView("contained", contained)
        schedule()
        return
      }
    }
    for (const [id, element] of elements) if (!element.isConnected) elements.delete(id)
    allowLastRowStart()
    if (pendingRestore) {
      for (const [name, scroller] of lanes) {
        const anchor = pendingRestore.anchors?.[name]
        const element = anchor ? elements.get(`${name}:${anchor.id}`) : undefined
        if (element?.isConnected && anchor)
          scroller.scrollTop +=
            element.getBoundingClientRect().top - scroller.getBoundingClientRect().top - anchor.offset
        else scroller.scrollTop = pendingRestore.scroll[name]
      }
      if (canvas?.parentElement) canvas.parentElement.scrollTop = pendingRestore.canvasScroll ?? 0
      pendingRestore = undefined
    }
    if (pendingReveal) {
      reveal(pendingReveal)
    }
    const scroller = lanes.get("inside")
    if (scroller) {
      const viewport = scroller.getBoundingClientRect()
      const cards = [...elements]
        .filter(([id, element]) => id.startsWith("inside:") && element.isConnected && scroller.contains(element))
        .map(([, element]) => element.getBoundingClientRect())
      const overflow = scroller.scrollHeight > scroller.clientHeight + 1
      const resized = overflow !== view.insideScroll.overflow
      setView("insideScroll", {
        overflow,
        above: cards.filter((card) => card.top < viewport.top - 1).length,
        below: cards.filter((card) => card.bottom > viewport.bottom + 1).length,
      })
      if (resized) schedule()
    }
    if (!canvas?.isConnected) return
    if (input.presentation() !== "map") {
      finishMeasure()
      return
    }
    for (const id of elements.keys()) if (id.startsWith("scope:")) elements.delete(id)
    if (scopeCaption) elements.set(`scope:${input.scope()}`, scopeCaption)
    const bounds = canvas.getBoundingClientRect()
    const positions = new Map<string, DOMRect[]>()
    for (const [key, element] of elements) {
      if (!element.isConnected || !canvas.contains(element)) continue
      const id = key.slice(key.indexOf(":") + 1)
      const rect = element.getBoundingClientRect()
      const viewport = element.closest(".atv-lane-nodes")?.getBoundingClientRect() ?? bounds
      const top = Math.max(rect.top, viewport.top)
      const bottom = Math.min(rect.bottom, viewport.bottom)
      const left = Math.max(rect.left, viewport.left)
      const right = Math.min(rect.right, viewport.right)
      if (bottom <= top || right <= left) continue
      const found = positions.get(id) ?? []
      found.push(new DOMRect(left, top, right - left, bottom - top))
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
      const vertical = a.bottom + 8 < b.top || b.bottom + 8 < a.top
      const sameColumn = Math.abs(a.x - b.x) < 24
      const forward = b.x > a.x
      const downward = b.top > a.top
      const x1 = (vertical ? a.left + a.width / 2 : sameColumn || forward ? a.right + 2 : a.left - 2) - bounds.left
      const x2 = (vertical ? b.left + b.width / 2 : sameColumn || !forward ? b.right + 2 : b.left - 2) - bounds.left
      const y1 = (vertical ? (downward ? a.bottom + 2 : a.top - 2) : a.top + a.height / 2) - bounds.top
      const y2 = (vertical ? (downward ? b.top - 3 : b.bottom + 3) : b.top + b.height / 2) - bounds.top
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
    if (changedPresentation) pendingReveal = input.selection()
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
      pendingReveal = selected
    }
    if (relation !== previousSelectedRelation) {
      previousSelectedRelation = relation
      const edge = relations.find((item) => item.id === relation)
      if (edge) pendingReveal = edge.from
    }
    schedule()
  })
  onMount(() => {
    const observer = new ResizeObserver(schedule)
    if (root) observer.observe(root)
    const parent = root?.closest<HTMLElement>(".atw-main, .atlas-main")
    const bar = root?.closest(".atw-workspace")?.querySelector<HTMLElement>(":scope > .atw-investigation-bar")
    if (parent) observer.observe(parent)
    if (bar) observer.observe(bar)
    if (mapArea) observer.observe(mapArea)
    if (canvas) observer.observe(canvas)
    for (const scroller of lanes.values()) observer.observe(scroller)
    schedule()
    window.addEventListener("resize", schedule)
    parent?.addEventListener("scroll", schedule, { passive: true })
    void document.fonts.ready.then(schedule)
    onCleanup(() => {
      observer.disconnect()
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
    pendingReveal = elements.get(id!)?.dataset.nodeId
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
      canvas = element
      schedule()
    },
    registerScope: (element: HTMLDivElement) => {
      scopeCaption = element
    },
    registerLane: (name: ExplorerLane, element: HTMLDivElement) => {
      lanes.set(name, element)
      schedule()
    },
    registerNode: (name: ExplorerLane, id: string, element: HTMLElement) => {
      elements.set(`${name}:${id}`, element)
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
      for (const scroller of lanes.values()) scroller.scrollTop = 0
      if (canvas?.parentElement) canvas.parentElement.scrollTop = 0
      remember()
      schedule()
    },
    scrollInside: (direction: -1 | 1) => {
      const scroller = lanes.get("inside")
      if (scroller) {
        const top = scroller.getBoundingClientRect().top
        const starts = [...elements]
          .filter(([id, item]) => id.startsWith("inside:") && item.isConnected && scroller.contains(item))
          .map(([, item]) => item.getBoundingClientRect().top - top + scroller.scrollTop - 2)
        const candidates = starts.filter((start) => direction > 0 ? start > scroller.scrollTop + 1 : start < scroller.scrollTop - 1)
        const start = direction > 0 ? Math.min(...candidates) : Math.max(...candidates)
        if (Number.isFinite(start)) scroller.scrollTop = start
      }
      schedule()
    },
    startLane: (name: ExplorerLane) => {
      const lane = lanes.get(name)
      if (lane) lane.scrollTop = 0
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
