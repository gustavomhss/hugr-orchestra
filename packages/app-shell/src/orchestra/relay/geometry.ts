// Documents keep their original 56px logical nodes. Presentation expands that coordinate space so existing
// documents gain readable cards without moving or saving anything merely because they were opened.

export const NODE = 56
export const CARD_WIDTH = 224
export const CARD_HEIGHT = 112
export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 2
export const GRID = 8
// The width of the add drawer, which covers that much of the canvas.
export const DRAWER = 340

export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }
export type View = { k: number; x: number; y: number }

export const snap = (value: number) => Math.round(value / GRID) * GRID

export const canvasPoint = (point: Point): Point => ({ x: point.x * 2.25, y: point.y * 1.5 })
export const documentPoint = (point: Point): Point => ({ x: point.x / 2.25, y: point.y / 1.5 })

// A drag snaps in document coordinates, then projects back. Repeated moves never accumulate rounding drift.
export function snapCanvas(point: Point): Point {
  const logical = documentPoint(point)
  return canvasPoint({ x: snap(logical.x), y: snap(logical.y) })
}

export function portY(node: Point, port: number, outputs: number) {
  if (outputs === 2) return node.y + (port ? 80 : 32)
  return node.y + CARD_HEIGHT / 2
}

// Cards contain their own labels; phases need one header above and quiet breathing room around the cards.
export function groupRect(members: Point[]): Rect | undefined {
  if (!members.length) return
  const xs = members.map((node) => node.x)
  const ys = members.map((node) => node.y)
  const x = Math.min(...xs) - 28
  const y = Math.min(...ys) - 64
  return {
    x,
    y,
    w: Math.max(...xs) - Math.min(...xs) + CARD_WIDTH + 56,
    h: Math.max(...ys) - Math.min(...ys) + CARD_HEIGHT + 92,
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
}) {
  const sx = input.from.x + CARD_WIDTH
  const sy = portY(input.from, input.port, input.outputs)
  const tx = input.to.x
  const ty = input.to.y + CARD_HEIGHT / 2
  if (tx - sx >= 36) {
    const c = Math.max(36, (tx - sx) / 2)
    return {
      d: `M${sx} ${sy} C${sx + c} ${sy} ${tx - c} ${ty} ${tx} ${ty}`,
      mx: (sx + tx) / 2,
      my: (sy + ty) / 2,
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
  return { d: rounded(points, 16), mx: (right + left) / 2, my: midY, back: true }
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

// Room for phase headers, ports and the controls beyond each card.
export function bounds(nodes: Point[]): Rect {
  if (!nodes.length) return { x: 0, y: 0, w: 400, h: 300 }
  const xs = nodes.flatMap((node) => [node.x - 40, node.x + CARD_WIDTH + 64])
  const ys = nodes.flatMap((node) => [node.y - 72, node.y + CARD_HEIGHT + 36])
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
// per event. The low floor is for an explicit overview; initialView opens at a reading scale.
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

// Large workflows open at a reading scale with their entry in view. Explicit Fit still gives the full overview.
export function initialView(
  content: Rect,
  viewport: { w: number; h: number },
  inset: { left: number; top: number; right: number; bottom: number },
  entry: Point | undefined,
): View {
  const fitted = fitView(content, viewport, inset)
  if (!entry || fitted.k >= 0.75) return fitted
  const w = Math.max(1, viewport.w - inset.left - inset.right)
  const h = Math.max(1, viewport.h - inset.top - inset.bottom)
  const k = Math.min(0.85, clampZoom(Math.min(w / CARD_WIDTH, h / CARD_HEIGHT)))
  // Keep the preferred breathing room only when it fits; short canvases must show the whole entry above the controls.
  return {
    k,
    x: inset.left + Math.min(12, Math.max(0, (w - CARD_WIDTH * k) / 2)) - entry.x * k,
    y: inset.top + Math.min(64, Math.max(0, (h - CARD_HEIGHT * k) / 2)) - entry.y * k,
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
    x: (viewport.x ?? 0) + viewport.w / 2 - (point.x + CARD_WIDTH / 2) * view.k,
    y: viewport.h / 2 - (point.y + CARD_HEIGHT / 2) * view.k,
  }
}

// The editing panel is fixed to the window's reading end, 600px wide with a 14px outer margin. Centre the card in
// the uncovered canvas only when it fits with 24px on either side; a narrow window keeps its normal modal view.
export function detailsView(view: View, point: Point, canvas: Rect, windowWidth: number, rtl: boolean): View {
  const edge = rtl ? 600 + 14 : windowWidth - 600 - 14
  const left = rtl ? Math.max(canvas.x, edge) : canvas.x
  const right = rtl ? canvas.x + canvas.w : Math.min(canvas.x + canvas.w, edge)
  const width = right - left
  if (width < CARD_WIDTH * view.k + 48) return view
  return centerOn(view, point, { x: left - canvas.x, w: width, h: canvas.h })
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
  return node.x + CARD_WIDTH > box.x && node.x < box.x + box.w && node.y + CARD_HEIGHT > box.y && node.y < box.y + box.h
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
      return node.id !== from && along > NODE / 2 ? [{ id: node.id, score: along + across * 2 }] : []
    })
    .sort((a, b) => a.score - b.score)[0]?.id
}
