// Canvas geometry in world units (CSS pixels at 100%). Document coordinates retain the original 56px
// layout; the reversible projection makes room for 104px tiles and their labels without editing a graph on open.

export const DOCUMENT_NODE = 56
export const NODE = 104
export const LABEL_WIDTH = 160
export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 2
export const GRID = 8
const SCALE_X = 1.75
const SCALE_Y = 2
// The width of the add drawer, which covers that much of the canvas.
export const DRAWER = 340

export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }
export type View = { k: number; x: number; y: number }

export const snap = (value: number) => Math.round(value / GRID) * GRID

export const toCanvas = (point: Point): Point => ({ x: point.x * SCALE_X, y: point.y * SCALE_Y })
export const toDocument = (point: Point): Point => ({ x: point.x / SCALE_X, y: point.y / SCALE_Y })

// The document's 8px grid remains the authority while dragging, even though the axes are projected differently.
export function snapCanvas(point: Point): Point {
  const document = toDocument(point)
  return toCanvas({ x: snap(document.x), y: snap(document.y) })
}

// A dragged catalog item lands with its visible tile centred under the pointer, then snaps in document space.
export function dropPosition(point: Point): Point {
  const document = toDocument({ x: point.x - NODE / 2, y: point.y - NODE / 2 })
  return { x: snap(document.x), y: snap(document.y) }
}

export function portY(node: Point, port: number, outputs: number) {
  if (outputs === 2) return node.y + (port ? (NODE * 2) / 3 : NODE / 3)
  return node.y + NODE / 2
}

// Conditional outputs keep their label clear of the add button, including an unconnected No branch.
export const stubLine = (outputs: number) => (outputs === 2 ? 44 : 20)

// A phase box: a 44px header, breathing room above the tiles, and a two-line name plus subtitle below.
export function groupRect(members: Point[], headroom = 88): Rect | undefined {
  if (!members.length) return
  const xs = members.map((node) => node.x)
  const ys = members.map((node) => node.y)
  const x = Math.min(...xs) - 44
  const y = Math.min(...ys) - headroom
  return {
    x,
    y,
    w: Math.max(...xs) - Math.min(...xs) + NODE + 88,
    h: Math.max(...ys) - Math.min(...ys) + NODE + headroom + 84,
  }
}

// Forward wires are a horizontal S-curve. A wire that has to go back (the next phase row) leaves to the right,
// runs along the gap between the two boxes, and enters its target from the left, with rounded corners.
export function edgePath(input: {
  from: Point
  to: Point
  port: number
  outputs: number
  fromGroup?: Rect
  toGroup?: Rect
  vertical?: boolean
  fromBottom?: boolean
}) {
  // An attached Context keeps its real edge and enters its receiving step from above.
  if (input.vertical) {
    const sx = input.from.x + NODE / 2
    const sy = input.from.y + NODE
    const tx = input.to.x + NODE / 2
    const ty = input.to.y
    const c = Math.max(36, (ty - sy) / 2)
    return {
      d: `M${sx} ${sy} C${sx} ${sy + c} ${tx} ${ty - c} ${tx} ${ty}`,
      mx: (sx + tx) / 2,
      my: (sy + ty) / 2,
      angle: (Math.atan2(ty - sy - c, tx - sx) * 180) / Math.PI,
      back: false,
    }
  }
  // A Context outside the receiving phase keeps its bottom socket, but enters from the left. The corridor
  // stays outside the header instead of drawing the real connection through the phase name and controls.
  if (input.fromBottom) {
    const sx = input.from.x + NODE / 2
    const sy = input.from.y + NODE
    const tx = input.to.x
    const ty = input.to.y + NODE / 2
    const left = Math.min(tx - 22, input.toGroup ? input.toGroup.x - 12 : tx - 22)
    const turn =
      input.toGroup && sy < input.toGroup.y
        ? Math.max(sy, Math.min(sy + 28, input.toGroup.y - 16))
        : sy + 28
    const points: [number, number][] = [
      [sx, sy],
      [sx, turn],
      [left, turn],
      [left, ty],
      [tx, ty],
    ]
    return { d: rounded(points, 16), mx: left, my: (turn + ty) / 2, angle: 90, back: false }
  }
  const sx = input.from.x + NODE
  const sy = portY(input.from, input.port, input.outputs)
  const tx = input.to.x
  const ty = input.to.y + NODE / 2
  if (tx - sx >= 36) {
    const c = Math.max(36, (tx - sx) / 2)
    return {
      d: `M${sx} ${sy} C${sx + c} ${sy} ${tx - c} ${ty} ${tx} ${ty}`,
      mx: (sx + tx) / 2,
      my: (sy + ty) / 2,
      angle: (Math.atan2(ty - sy, tx - sx - c) * 180) / Math.PI,
      back: false,
    }
  }
  const down = ty >= sy
  const midY = down
    ? ((input.fromGroup ? input.fromGroup.y + input.fromGroup.h : sy + 60) +
        (input.toGroup ? input.toGroup.y : ty - 60)) /
      2
    : Math.min(sy, ty) - 70
  const right = Math.max(sx + 22, input.fromGroup ? input.fromGroup.x + input.fromGroup.w + 12 : sx + 22)
  const left = Math.min(tx - 22, input.toGroup ? input.toGroup.x - 12 : tx - 22)
  const points: [number, number][] = [
    [sx, sy],
    [right, sy],
    [right, midY],
    [left, midY],
    [left, ty],
    [tx, ty],
  ]
  return { d: rounded(points, 16), mx: (right + left) / 2, my: midY, angle: 180, back: true }
}

export function rounded(points: [number, number][], radius: number) {
  const first = points[0]
  const last = points[points.length - 1]
  const corners = points.slice(1, -1).map((point, index) => {
    const [px, py] = points[index]
    const [x, y] = point
    const [nx, ny] = points[index + 2]
    const r = Math.min(radius, Math.hypot(x - px, y - py) / 2, Math.hypot(nx - x, ny - y) / 2)
    const ax = x - Math.sign(x - px) * r
    const ay = y - Math.sign(y - py) * r
    const bx = x + Math.sign(nx - x) * r
    const by = y + Math.sign(ny - y) * r
    return ` L${ax} ${ay} Q${x} ${y} ${bx} ${by}`
  })
  return `M${first[0]} ${first[1]}${corners.join("")} L${last[0]} ${last[1]}`
}

// Includes the outer phase padding, return-wire corridors, external labels and the final add-step stub.
export function bounds(nodes: Point[], groups: Rect[] = []): Rect {
  if (!nodes.length) return { x: 0, y: 0, w: 400, h: 300 }
  const xs = [
    ...nodes.flatMap((node) => [node.x - 64, node.x + NODE + 88]),
    ...groups.flatMap((group) => [group.x - 8, group.x + group.w + 8]),
  ]
  const ys = [
    ...nodes.flatMap((node) => [node.y - 96, node.y + NODE + 88]),
    ...groups.flatMap((group) => [group.y - 8, group.y + group.h + 8]),
  ]
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    w: Math.max(...xs) - Math.min(...xs),
    h: Math.max(...ys) - Math.min(...ys),
  }
}

export const clampZoom = (k: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k))

// The room the overlays leave around the content. The add drawer sits at the end of the reading direction, so its
// reserve is on the left in a right-to-left UI.
export function viewInset(drawer: boolean, rtl: boolean) {
  const reserve = drawer ? DRAWER : 0
  return { left: 30 + (rtl ? reserve : 0), top: 64, right: 30 + (rtl ? 0 : reserve), bottom: 126 }
}

// One mouse-wheel notch reports a deltaY of about 100 and a trackpad pinch single digits; either zooms by at most 10%
// per event, so a wheel has usable steps between 10% and 200%.
export const wheelFactor = (deltaY: number) => Math.min(1.1, Math.max(0.9, Math.exp(-deltaY * 0.01)))

// Fits the content inside the area the overlays leave free, never above 100%.
export function fitView(
  content: Rect,
  viewport: { w: number; h: number },
  inset: { left: number; top: number; right: number; bottom: number },
): View {
  const w = Math.max(1, viewport.w - inset.left - inset.right)
  const h = Math.max(1, viewport.h - inset.top - inset.bottom)
  const k = Math.min(1, clampZoom(Math.min(w / content.w, h / content.h)))
  return {
    k,
    x: inset.left + (w - content.w * k) / 2 - content.x * k,
    y: inset.top + (h - content.h * k) / 2 - content.y * k,
  }
}

// Flows that fit legibly open as an overview. Extensive graphs and narrow screens start at their entry with
// readable tiles; Fit remains an explicit overview. Height constrains the entry when there is enough room at 10%;
// the minimum zoom still applies when the overlays leave less space than one tile.
export function initialView(
  content: Rect,
  entry: Point | undefined,
  viewport: { w: number; h: number },
  inset: { left: number; top: number; right: number; bottom: number },
): View {
  const fitted = fitView(content, viewport, inset)
  if (!entry || fitted.k >= 0.85) return fitted
  const w = Math.max(1, viewport.w - inset.left - inset.right)
  const h = Math.max(1, viewport.h - inset.top - inset.bottom)
  const k = clampZoom(Math.min(0.85, w / (NODE + 128), h / (NODE + 88)))
  return {
    k,
    x: inset.left + Math.max(0, Math.min(64 * k, (w - NODE * k) / 2)) - entry.x * k,
    y: inset.top + Math.max(0, (h - (NODE + 88) * k) / 2) - entry.y * k,
  }
}

// Zooms around a screen point so the world point under it stays put.
export function zoomAt(view: View, factor: number, px: number, py: number): View {
  const k = clampZoom(view.k * factor)
  const wx = (px - view.x) / view.k
  const wy = (py - view.y) / view.k
  return { k, x: px - wx * k, y: py - wy * k }
}

// `viewport.x` is where the free area starts when something covers the left of the canvas.
export function centerOn(view: View, point: Point, viewport: { w: number; h: number; x?: number }): View {
  return {
    k: view.k,
    x: (viewport.x ?? 0) + viewport.w / 2 - (point.x + NODE / 2) * view.k,
    y: viewport.h / 2 - (point.y + NODE / 2) * view.k,
  }
}

export const toWorld = (view: View, sx: number, sy: number): Point => ({
  x: (sx - view.x) / view.k,
  y: (sy - view.y) / view.k,
})

export function minimapBox(content: Rect, pad = 40): Rect {
  return { x: content.x - pad, y: content.y - pad, w: content.w + pad * 2, h: content.h + pad * 2 }
}

// The world point under a click on the minimap, for an SVG laid out with xMidYMid meet.
export function minimapPoint(box: Rect, size: { w: number; h: number }, click: Point): Point {
  const scale = Math.min(size.w / box.w, size.h / box.h)
  const ox = (size.w - box.w * scale) / 2
  const oy = (size.h - box.h * scale) / 2
  return { x: box.x + (click.x - ox) / scale, y: box.y + (click.y - oy) / scale }
}

export function intersects(node: Point, box: Rect) {
  return node.x + NODE > box.x && node.x < box.x + box.w && node.y + NODE > box.y && node.y < box.y + box.h
}

export const contains = (rect: Rect, point: Point) =>
  point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h

// How far to move a span so it sits inside [from, to]; one wider than the room lines up its start.
export function nudge(start: number, end: number, from: number, to: number) {
  if (end - start > to - from || start < from) return from - start
  return end > to ? to - end : 0
}

// Where a popup goes: its left edge at `place.x`, below `place.bottom`, or above `place.top` when it does not fit
// below, and never outside the area.
export function popupAt(
  place: { x: number; top: number; bottom: number },
  size: { w: number; h: number },
  area: { w: number; h: number },
  gap = 6,
  margin = 8,
): Point {
  const below = place.bottom + gap
  const above = place.top - gap - size.h
  return {
    x: Math.max(margin, Math.min(place.x, area.w - size.w - margin)),
    y: below + size.h <= area.h - margin ? below : above >= margin ? above : Math.max(margin, area.h - margin - size.h),
  }
}

export type Direction = "left" | "right" | "up" | "down"

// The step an arrow key reaches from `from`: along its wires when there is one that way (the lower output of a
// two-output node on Down), else the closest node lying that way, leaning toward the one most in line with it.
export function neighbour<T extends Point & { id: string }>(
  nodes: T[],
  edges: { from: string; to: string; port: number }[],
  from: string,
  direction: Direction,
): string | undefined {
  const forward = direction === "right" || direction === "down"
  const wires = edges
    .filter((edge) => (forward ? edge.from === from : edge.to === from))
    .toSorted((a, b) => a.port - b.port)
  const wire = (direction === "down" && wires.find((edge) => edge.port === 1)) || wires[0]
  if (wire) return forward ? wire.to : wire.from
  const origin = nodes.find((node) => node.id === from)
  if (!origin) return
  const horizontal = direction === "left" || direction === "right"
  const sign = forward ? 1 : -1
  return nodes
    .flatMap((node) => {
      const along = (horizontal ? node.x - origin.x : node.y - origin.y) * sign
      const across = Math.abs(horizontal ? node.y - origin.y : node.x - origin.x)
      return node.id !== from && along > DOCUMENT_NODE / 2 ? [{ id: node.id, score: along + across * 2 }] : []
    })
    .sort((a, b) => a.score - b.score)[0]?.id
}
