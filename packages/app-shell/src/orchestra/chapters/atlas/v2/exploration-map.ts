import { createEffect, onCleanup, onMount, untrack } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import { modalActive } from "@/utils/modal-active"
import { nudge, wheelFactor } from "../../../relay/geometry"
import type { View } from "../../../relay/geometry"
import { compareExplorerIdentity, nextExplorerNode } from "./exploration"
import { EXPLORER_NODE_WIDTH, fitExplorerView, layoutExplorerNodes, readingExplorerView, zoomExplorerAt } from "./exploration-layout"
import type { ExplorerLayoutBand, ExplorerLayoutNode, ExplorerPosition } from "./exploration-layout"
import { selectExplorerWirePaths } from "./exploration-wire-budget"
import { elementVerticalScale } from "./workspace-panel-focus"
import { exposedObjectButton, minimumObjectPan, objectButtonClip, objectButtonObstacles } from "./exploration-object-focus"
import type { ExplorerDetailLevel, ExplorerLane, ExplorerRelation, ExplorerViewport } from "./exploration"

type EdgePath = {
  id: string
  from: string
  to: string
  path: string
  start: { x: number; y: number }
  end: { x: number; y: number }
  selected: boolean
}

// This camera belongs to the workspace. It changes neither the indexed graph nor
// node coordinates when the viewport, inspector, or selected object changes.
export function createExplorerMap(input: {
  scope: () => string
  revision: () => string | undefined
  selection: () => string | undefined
  selectedRelation: () => string | undefined
  inspecting: () => boolean
  nodes: () => readonly ExplorerLayoutNode[]
  presentation: () => "map" | "list"
  detailLevel: () => ExplorerDetailLevel
  relations: () => readonly ExplorerRelation[]
  pages: () => Record<ExplorerLane, number>
  onRestorePages: (pages: Record<ExplorerLane, number>) => void
  onRestoreDetail: (level: ExplorerDetailLevel) => void
  onRestoreSelection?: (id: string | undefined) => void
  onClearSelection: () => void
  viewportCache?: Map<string, ExplorerViewport>
}) {
  const [view, setView] = createStore({
    camera: { k: 1, x: 0, y: 0 },
    positions: [] as ExplorerPosition[],
    bands: [] as ExplorerLayoutBand[],
    paths: [] as EdgePath[],
    eligiblePaths: 0,
    omittedPaths: 0,
    worldWidth: 400,
    worldHeight: 260,
    ready: false,
    panning: false,
    viewportHeight: 0,
    contained: true,
    narrow: false,
    inspectorInset: undefined as number | undefined,
    inspectorHeight: undefined as number | undefined,
  })
  const elements = new Map<string, HTMLElement>()
  const lanes = new Map<ExplorerLane, HTMLDivElement>()
  const cache = input.viewportCache ?? new Map<string, ExplorerViewport>()
  let root: HTMLDivElement | undefined
  let mapArea: HTMLElement | undefined
  let viewport: HTMLDivElement | undefined
  let canvas: HTMLDivElement | undefined
  let scopeCaption: HTMLDivElement | undefined
  let inspectorHeading: HTMLHeadingElement | undefined
  let observer: ResizeObserver | undefined
  let frame = 0
  let focusFrame = 0
  let key = ""
  let locationKey = ""
  let layoutKey = ""
  let layout = layoutExplorerNodes([], [])
  let previousNodes = ""
  let previousSelection: string | undefined
  let previousRelation: string | undefined
  let previousInspecting = false
  let previousSize = { w: 0, h: 0 }
  let pendingRestore: ExplorerViewport | undefined
  let pendingReveal: readonly string[] | undefined
  let initial = true
  let manual = false
  let readingCamera: View | undefined
  let inspectorFocusOrigin: Element | null | undefined
  let pendingInspectorFocus = false
  let pendingExplorerFocus: (() => void) | undefined
  let returningFocus = false
  let drag: { pointer: number; x: number; y: number; camera: View; moved: boolean } | undefined
  let suppressClick = false
  // Focus produced by a native pointer press is part of its activation.
  // Reframing before pointerup can move the very target the user is clicking.
  let pressedObject: { pointer: number; element: Element } | undefined

  function remember() {
    if (!key || (!view.ready && !pendingRestore)) return cache.get(key)
    if (pendingRestore && !view.ready) return pendingRestore
    if (input.presentation() === "list" && (!viewport?.isConnected || !viewport.clientWidth || !viewport.clientHeight))
      return pendingRestore ?? cache.get(key)
    const saved: ExplorerViewport = {
      detailLevel: input.detailLevel(),
      pages: { ...input.pages() },
      scroll: { consumers: 0, inside: 0, dependencies: 0 },
      camera: { ...view.camera },
      readingCamera: readingCamera ? { ...readingCamera } : undefined,
      manualCamera: manual,
      selection: input.selection(),
      canvasScroll: input.presentation() === "list" ? viewport?.scrollTop : 0,
      canvasScrollLeft: input.presentation() === "list" ? viewport?.scrollLeft : 0,
    }
    cache.set(key, saved)
    if (cache.size > 80) cache.delete(cache.keys().next().value!)
    return saved
  }

  function restoreListScroll() {
    if (input.presentation() !== "list" || !pendingRestore || !viewport?.isConnected || !viewport.clientWidth || !viewport.clientHeight) return
    viewport.scrollTop = pendingRestore.canvasScroll ?? 0
    viewport.scrollLeft = pendingRestore.canvasScrollLeft ?? 0
    pendingRestore = undefined
  }

  function selectedTargets() {
    const edge = input.relations().find((item) => item.id === input.selectedRelation())
    if (edge) return [edge.from, edge.to]
    return input.selection() ? [input.selection()!] : []
  }

  function local(event: { clientX: number; clientY: number }) {
    const bounds = viewport!.getBoundingClientRect()
    return {
      x: (event.clientX - bounds.left) / (bounds.width / viewport!.clientWidth || 1),
      y: (event.clientY - bounds.top) / (bounds.height / viewport!.clientHeight || 1),
    }
  }

  function freeFrame() {
    const size = { w: viewport?.clientWidth ?? 0, h: viewport?.clientHeight ?? 0 }
    const inset = { left: 24, top: 64, right: 24, bottom: 56 }
    if (!viewport?.isConnected) return { size, inset, usable: false }
    const bounds = viewport.getBoundingClientRect()
    const sx = bounds.width / size.w || 1
    const sy = bounds.height / size.h || 1
    root?.querySelectorAll<HTMLElement>(".atv-explorer-bar, .atv-map-toolbar, .atv-map-pagination, .atv-map-controls, .atv-map-camera, .atv-map-footer, .atv-reader-entry").forEach((element) => {
      const box = element.getBoundingClientRect()
      if (!box.width || !box.height || box.bottom <= bounds.top || box.top >= bounds.bottom || box.right <= bounds.left || box.left >= bounds.right) return
      if (box.top < bounds.top + 140 * sy) inset.top = Math.max(inset.top, (box.bottom - bounds.top) / sy + 16)
      if (box.bottom > bounds.bottom - 100 * sy) inset.bottom = Math.max(inset.bottom, (bounds.bottom - box.top) / sy + 16)
    })
    const inspector = input.inspecting() ? root?.querySelector<HTMLElement>(".atv-inspector") : undefined
    if (inspector?.isConnected) {
      const box = inspector.getBoundingClientRect()
      const overlap = box.right > bounds.left && box.left < bounds.right && box.bottom > bounds.top && box.top < bounds.bottom
      if (overlap && box.width > bounds.width * 0.75 && box.height > bounds.height * 0.65)
        return { size, inset, usable: false }
      if (overlap && box.height > bounds.height * 0.55) {
        const compact = box.width / sx < 300
        if (box.left > bounds.left + bounds.width / 3) {
          if (compact) inset.left = 16
          inset.right = Math.max(inset.right, (bounds.right - box.left) / sx + (compact ? 12 : 20))
        }
        if (box.right < bounds.right - bounds.width / 3) {
          if (compact) inset.right = 16
          inset.left = Math.max(inset.left, (box.right - bounds.left) / sx + (compact ? 12 : 20))
        }
      }
      if (overlap && box.width > bounds.width * 0.65 && box.top > bounds.top + bounds.height / 3)
        inset.bottom = Math.max(inset.bottom, (bounds.bottom - box.top) / sy + 16)
    }
    return { size, inset, usable: size.w - inset.left - inset.right >= 180 && size.h - inset.top - inset.bottom >= 100 }
  }

  function setCamera(camera: View, user = false) {
    setView("camera", camera)
    if (camera.k >= 1) readingCamera = { ...camera }
    if (user) {
      manual = true
      pendingReveal = undefined
      initial = false
    }
    remember()
  }

  function contentBounds(ids?: readonly string[], padding = { x: 24, y: 32 }) {
    const nodes = ids ? view.positions.filter((node) => ids.includes(node.id)) : view.positions
    if (!nodes.length) return { x: 0, y: 0, w: view.worldWidth, h: view.worldHeight }
    const left = Math.min(...nodes.map((node) => node.x)) - padding.x
    const top = Math.min(...nodes.map((node) => node.y)) - padding.y
    return {
      x: left, y: top,
      w: Math.max(...nodes.map((node) => node.x + node.width)) + padding.x - left,
      h: Math.max(...nodes.map((node) => node.y + node.height)) + padding.y - top,
    }
  }

  function fit(ids?: readonly string[]) {
    const area = freeFrame()
    if (!area.usable) return
    const content = ids?.length ? contentBounds(ids) : { x: 0, y: 0, w: view.worldWidth, h: view.worldHeight }
    setCamera(fitExplorerView(content, area.size, area.inset))
    manual = false
    initial = false
    pendingReveal = undefined
    remember()
  }

  function reveal(ids: readonly string[]) {
    const area = freeFrame()
    // Preserve the requested endpoint order, not the placement order. When
    // both ends cannot fit at reading scale, reveal the relation's source.
    const targets = ids.flatMap((id) => view.positions.find((node) => node.id === id) ?? [])
    if (!area.usable) return
    if (!targets.length) return
    const union = contentBounds(ids)
    const room = { w: area.size.w - area.inset.left - area.inset.right, h: area.size.h - area.inset.top - area.inset.bottom }
    const node = targets[0]
    const box = union.w * view.camera.k <= room.w && union.h * view.camera.k <= room.h
      ? union : { x: node.x - 12, y: node.y - 12, w: node.width + 24, h: node.height + 24 }
    const x = box.x * view.camera.k + view.camera.x
    const y = box.y * view.camera.k + view.camera.y
    const dx = nudge(x, x + box.w * view.camera.k, area.inset.left, area.size.w - area.inset.right)
    const dy = nudge(y, y + box.h * view.camera.k, area.inset.top, area.size.h - area.inset.bottom)
    if (dx || dy) setCamera({ ...view.camera, x: view.camera.x + dx, y: view.camera.y + dy })
  }

  function initialize() {
    const area = freeFrame()
    if (!area.usable) return
    const content = contentBounds()
    const w = area.size.w - area.inset.left - area.inset.right
    const h = area.size.h - area.inset.top - area.inset.bottom
    // Reading starts at the authored size. Overview is an explicit action;
    // neither a larger graph nor opening the reader may shrink the typography.
    if (!view.positions.length || (content.w <= w && content.h <= h))
      return setCamera(readingExplorerView(content, area.size, area.inset))
    const targets = selectedTargets()
    const entry = view.positions.find((node) => targets.includes(node.id))
    if (entry) return setCamera(readingExplorerView(contentBounds([entry.id]), area.size, area.inset))
    // Start with a real dependency component when one is on this page. An
    // isolated first directory must not hide an otherwise readable graph.
    const region = layout.regions.find((region) => !region.disconnected && view.positions.some((node) => node.component === region.id && node.lane === "inside"))
      ?? layout.regions.find((region) => !region.disconnected) ?? layout.regions[0]
    if (region?.entryId) return setCamera(readingExplorerView(contentBounds([region.entryId]), area.size, area.inset))
    if (region && region.width <= w && region.height <= h)
      return setCamera(readingExplorerView({ x: region.x, y: region.y, w: region.width, h: region.height }, area.size, area.inset))
    // Arc extrema belong to the graph bounds, not to the first reading.
    // In a short window an oversized ranked region can begin hundreds of
    // pixels above its first card. Frame a real object at authored size.
    const first = view.positions.filter((node) => !region || node.component === region.id)
      .toSorted((a, b) => Number(b.lane === "inside") - Number(a.lane === "inside") ||
        a.rank - b.rank || a.y - b.y || compareExplorerIdentity(a.id, b.id))[0]
    if (first) return setCamera(readingExplorerView(contentBounds([first.id]), area.size, area.inset))
    setCamera(readingExplorerView(content, area.size, area.inset))
  }

  function restoreReading() {
    const area = freeFrame()
    if (!area.usable) return
    const targets = selectedTargets()
    if (readingCamera) setCamera({ ...readingCamera }, true)
    else setCamera(readingExplorerView(contentBounds(targets.length ? targets : undefined), area.size, area.inset), true)
    if (targets.length) reveal(targets)
  }

  function visibleElement(element: HTMLElement | SVGElement) {
    if (!element.isConnected || element.closest("[inert]")) return false
    const bounds = element.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return false
    if (!viewport?.contains(element)) return true
    const frame = viewport.getBoundingClientRect()
    if (input.presentation() !== "map") return bounds.left >= frame.left && bounds.right <= frame.right
      && bounds.top >= frame.top && bounds.bottom <= frame.bottom
    if (element instanceof HTMLElement && element.classList.contains("atv-node-select"))
      return exposedObjectButton(element, bounds, viewport, root)
    const area = freeFrame()
    const sx = frame.width / area.size.w || 1
    const sy = frame.height / area.size.h || 1
    return bounds.left >= frame.left + area.inset.left * sx
      && bounds.right <= frame.right - area.inset.right * sx
      && bounds.top >= frame.top + area.inset.top * sy
      && bounds.bottom <= frame.bottom - area.inset.bottom * sy
  }

  function readableObjectOpener(button: HTMLButtonElement) {
    if (!button.isConnected || button.disabled || button.closest('[inert], article[data-path-required="true"]')) return false
    const title = button.querySelector(".atv-node-title strong")
    if (!title?.textContent?.trim()) return false
    const range = document.createRange()
    range.selectNodeContents(title)
    const fragments = Array.from(range.getClientRects()).filter((rect) => rect.width > 0 && rect.height > 0)
    const visual = window.visualViewport
    const left = visual?.offsetLeft ?? 0
    const top = visual?.offsetTop ?? 0
    // A manually framed opener can have a clipped edge while its complete
    // identity remains readable. Keep that camera and require the actual text.
    return fragments.length > 0 && fragments.every((rect) =>
      rect.left >= left && rect.right <= left + (visual?.width ?? window.innerWidth)
      && rect.top >= top && rect.bottom <= top + (visual?.height ?? window.innerHeight)
      && exposedObjectButton(button, rect, viewport, root))
  }

  function focusInspector() {
    cancelAnimationFrame(focusFrame)
    focusFrame = 0
    pendingExplorerFocus = undefined
    inspectorFocusOrigin = document.activeElement
    pendingInspectorFocus = true
    schedule()
  }

  function finishFocus() {
    if (pendingExplorerFocus) {
      const ready = () => input.presentation() !== "map" || !viewport?.isConnected
        || view.ready && !pendingRestore && viewport.clientWidth > 0 && viewport.clientHeight > 0
      if (focusFrame || !ready()) return
      const restore = pendingExplorerFocus
      focusFrame = requestAnimationFrame(() => {
        focusFrame = 0
        if (pendingExplorerFocus !== restore) return
        if (!ready()) { schedule(); return }
        pendingExplorerFocus = undefined
        restore()
      })
      return
    }
    if (!pendingInspectorFocus || !inspectorHeading?.isConnected || focusFrame) return
    focusFrame = requestAnimationFrame(() => {
      focusFrame = 0
      if (!pendingInspectorFocus || !inspectorHeading?.isConnected) return
      pendingInspectorFocus = false
      if (document.activeElement !== inspectorFocusOrigin && document.activeElement !== document.body) return
      const inspector = inspectorHeading.closest<HTMLElement>(".atv-inspector")
      const body = inspector?.querySelector<HTMLElement>(".atv-inspector-body")
      const title = inspectorHeading.getBoundingClientRect()
      const area = body?.getBoundingClientRect()
      const titleVisible = !body?.contains(inspectorHeading) || !!area
        && title.top >= area.top && title.bottom <= area.bottom
        && title.left >= area.left && title.right <= area.right
      // A cached reading may be midway down the body. Preserve that location
      // and enter through visible reader chrome instead of focusing hidden text.
      const target = titleVisible ? inspectorHeading : inspector?.querySelector<HTMLButtonElement>(".atv-inspector-top button")
      target?.focus({ preventScroll: true })
    })
  }

  function measure() {
    frame = 0
    if (!root?.isConnected) return
    if (!root.clientWidth) return
    const narrow = root.clientWidth < 928
    const focusHiddenMap = narrow && !view.narrow && input.inspecting()
      && !!document.activeElement && !!mapArea?.contains(document.activeElement)
    if (narrow && !view.narrow && input.inspecting() && input.presentation() === "list") pendingRestore ??= remember()
    setView("narrow", narrow)
    if (focusHiddenMap) focusInspector()
    const bounds = root.getBoundingClientRect()
    const parent = root.closest<HTMLElement>(".atw-main, .atlas-main")
    const bottom = Math.min(window.innerHeight, parent?.getBoundingClientRect().bottom ?? window.innerHeight)
    // A stacked fact panel scrolls the outer reading area. Its scroll must not
    // grow the map by the same distance and push that panel out of reach again.
    const outerScroll = input.presentation() === "map" && parent ? parent.scrollTop * elementVerticalScale(parent) : 0
    const available = Math.max(120, Math.floor((bottom - bounds.top - outerScroll) / elementVerticalScale(root)))
    setView("viewportHeight", available)
    setView("contained", true)
    setView("inspectorInset", 0)
    setView("inspectorHeight", viewport?.clientHeight || available)
    for (const [id, element] of elements) {
      if (element.isConnected) continue
      observer?.unobserve(element)
      elements.delete(id)
    }
    if (input.presentation() !== "map" || !canvas?.isConnected || !viewport?.isConnected) {
      if (input.presentation() === "list" && viewport?.isConnected && viewport.clientWidth && viewport.clientHeight) {
        restoreListScroll()
        setView("ready", true)
        remember()
      }
      finishFocus()
      return
    }
    const size = { w: viewport.clientWidth, h: viewport.clientHeight }
    // Exclusive reading hides the connected map. Its zero-sized cards are not
    // new layout measurements: preserve world geometry and camera until return.
    // Reader focus still completes while the map is absent from the focus tree.
    if (!size.w || !size.h) {
      finishFocus()
      return
    }
    if ((size.w !== previousSize.w || size.h !== previousSize.h) && view.ready && !manual && !pendingRestore)
      pendingReveal ??= selectedTargets()
    previousSize = size
    viewport.scrollTop = 0
    viewport.scrollLeft = 0
    const heights = new Map(input.nodes().flatMap((node) => {
      const element = elements.get(node.id)
      return element?.isConnected && canvas?.contains(element) && element.offsetHeight ? [[node.id, element.offsetHeight] as const] : []
    }))
    const nextLayout = JSON.stringify([input.nodes(), input.relations().map((edge) => [edge.id, edge.from, edge.to, edge.relation]), [...heights]])
    if (nextLayout !== layoutKey) {
      layoutKey = nextLayout
      layout = layoutExplorerNodes(input.nodes(), input.relations(), heights)
      setView("positions", reconcile(layout.positions, { key: "id" }))
      setView("bands", reconcile(layout.regions.flatMap((region) => region.bands ?? []), { key: "id" }))
      setView("worldWidth", layout.width)
      setView("worldHeight", layout.height)
    }
    const selected = (edge: { id: string; from: string; to: string }) => input.selectedRelation()
      ? edge.id === input.selectedRelation() : edge.from === input.selection() || edge.to === input.selection()
    const limited = selectExplorerWirePaths(layout.paths, selected, (edge) => edge.id)
    const paths = limited.rendered
      .map((edge) => ({ id: edge.id, from: edge.from, to: edge.to, path: edge.path, start: edge.start, end: edge.end, selected: selected(edge) }))
      // Retain selected relations within the rendering cap, then paint them over crossings.
      .sort((a, b) => Number(a.selected) - Number(b.selected) || a.id.localeCompare(b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    setView("eligiblePaths", limited.eligible)
    setView("omittedPaths", limited.omitted)
    setView("paths", reconcile(paths, { key: "id" }))
    if (heights.size < new Set(input.nodes().map((node) => node.id)).size) return
    if (pendingRestore?.camera) {
      setView("camera", { ...pendingRestore.camera })
      readingCamera = pendingRestore.readingCamera ? { ...pendingRestore.readingCamera }
        : pendingRestore.camera.k >= 1 ? { ...pendingRestore.camera } : undefined
      manual = pendingRestore.manualCamera ?? false
      initial = false
    }
    pendingRestore = undefined
    if (initial && freeFrame().usable) {
      initialize()
      initial = false
    }
    if (pendingReveal) {
      reveal(pendingReveal)
      pendingReveal = undefined
    }
    setView("ready", true)
    remember()
    finishFocus()
  }

  function schedule() {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(measure)
  }

  function revealNodes(ids: readonly string[]) {
    pendingReveal = ids
    pendingInspectorFocus = false
    pendingExplorerFocus = undefined
    cancelAnimationFrame(focusFrame)
    focusFrame = 0
    schedule()
  }

  function cancel() {
    if (drag && viewport?.hasPointerCapture?.(drag.pointer)) viewport.releasePointerCapture(drag.pointer)
    drag = undefined
    setView("panning", false)
  }

  function onPointerDown(event: PointerEvent) {
    if (event.isPrimary) {
      suppressClick = false
      pressedObject = undefined
    }
    if (!viewport || input.presentation() !== "map" || ![0, 1].includes(event.button) || modalActive()) return
    if (event.pointerType === "touch" && !event.isPrimary) return cancel()
    const target = event.target instanceof Element ? event.target : undefined
    const activation = target?.closest(".atv-node-select, svg.atv-connectors [data-relation-id]")
    if (event.isPrimary && event.button === 0 && activation && canvas?.contains(activation)) {
      pressedObject = { pointer: event.pointerId, element: activation }
      return
    }
    if (!target || target.closest("button,a,input,textarea,select,summary,[role=button],.atv-node,.atv-inspector,.atv-explorer-bar,.atv-map-pagination,.atv-map-controls,.atv-map-footer")) return
    const point = local(event)
    drag = { pointer: event.pointerId, x: point.x, y: point.y, camera: { ...view.camera }, moved: false }
    viewport.focus({ preventScroll: true })
    if (event.button === 1) event.preventDefault()
  }

  function onPointerMove(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointer || !viewport) return
    const point = local(event)
    const dx = point.x - drag.x
    const dy = point.y - drag.y
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) <= 3) return
    if (!drag.moved) {
      drag.moved = true
      viewport.setPointerCapture?.(drag.pointer)
      setView("panning", true)
    }
    setCamera({ k: drag.camera.k, x: drag.camera.x + dx, y: drag.camera.y + dy }, true)
  }

  function finishPressedObject(event: PointerEvent) {
    if (pressedObject?.pointer === event.pointerId) pressedObject = undefined
  }

  function clearPressedObject() { pressedObject = undefined }

  function onPointerUp(event: PointerEvent) {
    finishPressedObject(event)
    if (!drag || event.pointerId !== drag.pointer) return
    suppressClick = drag.moved
    cancel()
  }

  function stopDragClick(event: MouseEvent) {
    if (!suppressClick) return
    suppressClick = false
    event.preventDefault()
    event.stopPropagation()
  }

  function wheel(event: WheelEvent) {
    if (!viewport || input.presentation() !== "map" || event.defaultPrevented || modalActive()) return
    if (event.target instanceof Element && event.target.closest("input,textarea,select,[role=dialog],dialog,.atv-inspector,.atv-map-guide-content")) return
    event.preventDefault()
    if (event.ctrlKey || event.metaKey) {
      const point = local(event)
      return setCamera(zoomExplorerAt(view.camera, wheelFactor(event.deltaY), point.x, point.y), true)
    }
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1
    setCamera({ ...view.camera, x: view.camera.x - event.deltaX * unit, y: view.camera.y - event.deltaY * unit }, true)
  }

  function focusIn(event: FocusEvent) {
    if (returningFocus || input.presentation() !== "map" || !viewport || !(event.target instanceof Element)) return
    viewport.scrollTop = 0
    viewport.scrollLeft = 0
    const node = event.target.closest<HTMLElement>("[data-node-id]")
    const relation = event.target.closest<SVGElement>("[data-relation-id]")
    const edge = relation && canvas?.contains(relation)
      ? input.relations().find((item) => item.id === relation.dataset.relationId) : undefined
    const targets = node && canvas?.contains(node) && node.dataset.nodeId ? [node.dataset.nodeId]
      : edge ? [edge.from, edge.to] : undefined
    if (!targets) return
    // Keyboard and programmatic focus still reveal their target. Pointer
    // focus leaves it fixed until the click handler selects the actual object.
    if (pressedObject?.element.contains(event.target)) return
    pendingReveal = targets
    schedule()
  }

  function onResize() {
    if (!manual) pendingReveal = selectedTargets()
    schedule()
  }

  function zoom(factor: number) {
    const area = freeFrame()
    const x = area.inset.left + (area.size.w - area.inset.left - area.inset.right) / 2
    const y = area.inset.top + (area.size.h - area.inset.top - area.inset.bottom) / 2
    setCamera(zoomExplorerAt(view.camera, factor, x, y), true)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (!(event.target instanceof HTMLElement) || event.ctrlKey || event.metaKey || event.altKey || modalActive()) return
    if (event.target.closest("input,textarea,select,[contenteditable]")) return
    if (input.presentation() === "map" && ["+", "=", "-", "1"].includes(event.key)) {
      event.preventDefault()
      if (event.key === "1") return fit()
      return zoom(event.key === "-" ? 1 / 1.2 : 1.2)
    }
    if (event.key === "Escape" && drag) { event.preventDefault(); cancel(); return }
    if (event.target === viewport && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
      event.preventDefault()
      const x = event.key === "ArrowLeft" ? 64 : event.key === "ArrowRight" ? -64 : 0
      const y = event.key === "ArrowUp" ? 64 : event.key === "ArrowDown" ? -64 : 0
      setCamera({ ...view.camera, x: view.camera.x + x, y: view.camera.y + y }, true)
      return
    }
    if (!event.target.classList.contains("atv-node-select") || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return
    if (input.presentation() === "list") {
      // List can be opened before the map has ever laid out. Read its current
      // rows, including CSS lane order, instead of stale world coordinates.
      const buttons = [...(canvas?.querySelectorAll<HTMLButtonElement>(".atv-node-select") ?? [])]
        .map((button) => ({ button, bounds: button.getBoundingClientRect() }))
        .filter((item) => item.bounds.width && item.bounds.height)
        .sort((a, b) => a.bounds.top - b.bounds.top || a.bounds.left - b.bounds.left)
      const current = buttons.findIndex((item) => item.button === event.target)
      const index = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
        : current + (["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1)
      const button = buttons[index]?.button
      if (current < 0 || !button) return
      event.preventDefault()
      button.focus({ preventScroll: true })
      button.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })
      return
    }
    const id = event.target.closest<HTMLElement>("[data-node-id]")?.dataset.nodeId
    if (!id) return
    const positions = view.positions.toSorted((a, b) => a.rank - b.rank || a.y - b.y || compareExplorerIdentity(a.id, b.id))
    const next = event.key === "Home" ? positions[0]?.id : event.key === "End" ? positions.at(-1)?.id
      : nextExplorerNode(positions, id, event.key as "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown")
    const button = next ? elements.get(next)?.querySelector<HTMLButtonElement>(".atv-node-select") : undefined
    if (!button) return
    event.preventDefault()
    button.focus({ preventScroll: true })
    revealNodes([next!])
  }

  createEffect(() => {
    const location = JSON.stringify([input.scope(), input.presentation()])
    const next = JSON.stringify([input.scope(), input.presentation(), input.revision()])
    if (next === key) return
    untrack(() => {
      // Refreshing a read in the same place may remove the selected object.
      // Retain the user's camera rather than reframe the remaining objects.
      const retained = location === locationKey ? remember() : undefined
      key = next
      locationKey = location
      pendingRestore = cache.get(key) ?? retained
      initial = !pendingRestore?.camera
      readingCamera = pendingRestore?.readingCamera ? { ...pendingRestore.readingCamera } : undefined
      cancel()
      clearPressedObject()
      manual = pendingRestore?.manualCamera ?? false
      pendingReveal = undefined
      pendingInspectorFocus = false
      pendingExplorerFocus = undefined
      setView("ready", false)
      input.onRestorePages(pendingRestore?.pages ?? { consumers: 0, inside: 0, dependencies: 0 })
      if (pendingRestore) {
        input.onRestoreDetail(pendingRestore.detailLevel)
        input.onRestoreSelection?.(pendingRestore.selection)
      }
      previousSelection = input.selection()
      previousRelation = input.selectedRelation()
      previousInspecting = input.inspecting()
      schedule()
    })
  })
  createEffect(() => {
    const nodes = input.nodes()
    input.relations()
    input.pages().consumers
    input.pages().inside
    input.pages().dependencies
    input.detailLevel()
    const selection = input.selection()
    const relation = input.selectedRelation()
    const inspecting = input.inspecting()
    untrack(() => {
      const identity = JSON.stringify(nodes.map((node) => node.id))
      if (identity !== previousNodes) {
        previousNodes = identity
        setView("ready", false)
      }
      const changed = selection !== previousSelection || relation !== previousRelation
      const closing = !inspecting && previousInspecting
      if (changed || (inspecting && !previousInspecting)) {
        previousSelection = selection
        previousRelation = relation
        if (!pendingRestore && !closing) pendingReveal = selectedTargets()
        if (inspecting && input.presentation() === "list" && (root?.clientWidth ?? 0) < 928)
          pendingRestore ??= cache.get(key)
        // Revealing another object is a minimum pan at the user's current scale.
        // It does not reset the deliberate camera choice used on later resize.
      }
      previousInspecting = inspecting
      schedule()
    })
  })
  onMount(() => {
    observer = new ResizeObserver(schedule)
    for (const element of [root, mapArea, viewport, canvas, ...elements.values()]) if (element) observer.observe(element)
    window.addEventListener("resize", onResize)
    window.addEventListener("pointerup", finishPressedObject, true)
    window.addEventListener("pointercancel", finishPressedObject, true)
    window.addEventListener("blur", clearPressedObject)
    void document.fonts.ready.then(schedule)
    schedule()
  })
  onCleanup(() => {
    remember()
    cancelAnimationFrame(frame)
    cancelAnimationFrame(focusFrame)
    observer?.disconnect()
    viewport?.removeEventListener("wheel", wheel)
    viewport?.removeEventListener("focusin", focusIn)
    viewport?.removeEventListener("click", stopDragClick, true)
    window.removeEventListener("resize", onResize)
    window.removeEventListener("pointerup", finishPressedObject, true)
    window.removeEventListener("pointercancel", finishPressedObject, true)
    window.removeEventListener("blur", clearPressedObject)
    clearPressedObject()
  })

  function closeInspector(restoreOpener = true) {
    const id = input.selection()
    const origin = inspectorFocusOrigin
    const closingFocus = document.activeElement
    const closingKey = key
    pendingInspectorFocus = false
    inspectorFocusOrigin = undefined
    cancelAnimationFrame(focusFrame)
    focusFrame = 0
    if (manual) pendingReveal = undefined
    input.onClearSelection()
    // A remounted exclusive reader can precede the map's first measurement.
    // Decide where to return only after geometry and cached camera are ready.
    pendingExplorerFocus = () => {
      if (key !== closingKey || input.inspecting()) return
      if (document.activeElement !== closingFocus && document.activeElement !== document.body) return
      restoreListScroll()
      const registered = id ? elements.get(id) : undefined
      const element = registered?.isConnected ? registered : id ? root?.querySelector<HTMLElement>(`article[data-node-id="${CSS.escape(id)}"]`) : undefined
      const button = element?.querySelector<HTMLButtonElement>(".atv-node-select")
      if (id && !manual && input.presentation() === "map") reveal([id])
      if (button && input.presentation() !== "map") button.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })
      // A deliberate camera is retained unless real map chrome occludes the
      // returning object and a fully exposed placement is possible. This
      // does not rearrange the graph or change the user's zoom.
      if (restoreOpener && manual && button && viewport && input.presentation() === "map" && !visibleElement(button)) {
        const clip = objectButtonClip(button, viewport)
        const visual = window.visualViewport
        if (visual) {
          clip.left = Math.max(clip.left, visual.offsetLeft)
          clip.top = Math.max(clip.top, visual.offsetTop)
          clip.right = Math.min(clip.right, visual.offsetLeft + visual.width)
          clip.bottom = Math.min(clip.bottom, visual.offsetTop + visual.height)
        }
        const pan = minimumObjectPan(button.getBoundingClientRect(), clip, objectButtonObstacles(button, root))
        if (pan) {
          const frame = viewport.getBoundingClientRect()
          setCamera({ ...view.camera,
            x: view.camera.x + pan.x / (frame.width / viewport.clientWidth || 1),
            y: view.camera.y + pan.y / (frame.height / viewport.clientHeight || 1),
          })
        }
      }
      const visible = button && visibleElement(button)
      const caption = scopeCaption?.isConnected ? scopeCaption.querySelector<HTMLButtonElement>("button") : undefined
      const opener = restoreOpener && (origin instanceof HTMLElement || origin instanceof SVGElement) && origin.isConnected
        && !origin.closest(".atv-inspector") && (visibleElement(origin)
          || (manual && input.presentation() === "map" && button && origin === button && readableObjectOpener(button))) ? origin : undefined
      const fallback = viewport?.isConnected && input.presentation() === "map" ? viewport : root?.querySelector<HTMLInputElement>(".atv-search input")
      const target = (visible ? button : undefined) ?? (id ? undefined : caption) ?? opener ?? fallback
      // The return itself is not a request to reveal the object again. In
      // particular, preserve a deliberate camera beside overlapping chrome.
      returningFocus = true
      try {
        target?.focus({ preventScroll: true })
      } finally {
        returningFocus = false
      }
    }
    schedule()
  }

  return {
    view,
    registerRoot: (element: HTMLDivElement) => { root = element },
    registerMap: (element: HTMLElement) => { mapArea = element },
    registerViewport: (element: HTMLDivElement) => {
      if (viewport) {
        cancel()
        clearPressedObject()
        observer?.unobserve(viewport)
        viewport.removeEventListener("wheel", wheel)
        viewport.removeEventListener("focusin", focusIn)
        viewport.removeEventListener("click", stopDragClick, true)
      }
      viewport = element
      element.addEventListener("wheel", wheel, { passive: false })
      element.addEventListener("focusin", focusIn)
      element.addEventListener("click", stopDragClick, true)
      observer?.observe(element)
      schedule()
    },
    registerCanvas: (element: HTMLDivElement) => {
      if (canvas) observer?.unobserve(canvas)
      canvas = element
      observer?.observe(element)
      schedule()
    },
    registerScope: (element: HTMLDivElement) => { scopeCaption = element },
    registerLane: (name: ExplorerLane, element: HTMLDivElement) => { lanes.set(name, element) },
    registerNode: (_name: ExplorerLane, id: string, element: HTMLElement) => {
      const previous = elements.get(id)
      if (previous) observer?.unobserve(previous)
      elements.set(id, element)
      observer?.observe(element)
      schedule()
    },
    registerHeading: (element: HTMLHeadingElement) => { inspectorHeading = element; schedule() },
    nodeStyle: (id: string) => {
      const node = view.positions.find((position) => position.id === id)
      return { position: "absolute" as const, left: `${node?.x ?? 0}px`, top: `${node?.y ?? 0}px`, width: `${EXPLORER_NODE_WIDTH}px` }
    },
    zoom,
    resetZoom: () => {
      const area = freeFrame()
      setCamera(zoomExplorerAt(view.camera, 1 / view.camera.k, area.size.w / 2, area.size.h / 2), true)
    },
    fitSelection: () => { revealNodes(selectedTargets()) },
    resetViewport: () => fit(),
    restoreReading,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: (event: PointerEvent) => { finishPressedObject(event); cancel() },
    onScroll: () => {
      if (input.presentation() !== "map") return remember()
      if (viewport) { viewport.scrollTop = 0; viewport.scrollLeft = 0 }
    },
    preserveViewport: () => { pendingRestore = remember(); schedule() },
    restoreViewport: () => { pendingRestore = cache.get(key); schedule() },
    startLane: (name: ExplorerLane) => {
      const id = input.nodes().find((node) => node.lane === name)?.id ?? lanes.get(name)?.querySelector<HTMLElement>("[data-node-id]")?.dataset.nodeId
      if (id) pendingReveal = [id]
      schedule()
    },
    closeInspector: () => closeInspector(),
    closeUnavailable: () => closeInspector(false),
    restoreExplorerFocus: (element?: HTMLElement | SVGElement) => {
      const target = element && visibleElement(element) ? element
        : viewport?.isConnected && input.presentation() === "map" ? viewport : root?.querySelector<HTMLInputElement>(".atv-search input")
      if (target?.isConnected && !target.closest("[inert]")) target.focus({ preventScroll: true })
    },
    focusStackedInspector: () => {
      pendingExplorerFocus = undefined
      if ((root?.clientWidth ?? 0) < 928) focusInspector()
      else schedule()
    },
    remember,
    schedule,
    focusInspector,
    revealNodes,
    onKeyDown,
  }
}

