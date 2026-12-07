import { fitView, toWorld, zoomAt } from "../../../relay/geometry"
import type { Rect, View } from "../../../relay/geometry"
import type { ExplorerLane } from "./exploration"
import { compactExplorerLayout } from "./exploration-compact-layout"

export const EXPLORER_NODE_WIDTH = 240
const COLUMN_GAP = 112
const ROW_GAP = 48
const MARGIN = 64
const DETOUR_CLEARANCE = 24
const DETOUR_GAP = 12
const ARC_PORT_OFFSET = 24

// Fit is an explicit overview. Relay's readable 10% floor is too large for a
// long code dependency chain; ordinary entry still starts at a readable scale.
export function fitExplorerView(content: Rect, size: { w: number; h: number }, inset: { left: number; top: number; right: number; bottom: number }): View {
  const fitted = fitView(content, size, inset)
  const w = Math.max(1, size.w - inset.left - inset.right)
  const h = Math.max(1, size.h - inset.top - inset.bottom)
  const k = Math.max(0.001, Math.min(fitted.k, w / content.w, h / content.h))
  if (k === fitted.k) return fitted
  return { k, x: inset.left + (w - content.w * k) / 2 - content.x * k, y: inset.top + (h - content.h * k) / 2 - content.y * k }
}

// Reading keeps text at its authored size. Oversized regions start at their
// useful leading edge; only the explicit overview is allowed to shrink them.
export function readingExplorerView(content: Rect, size: { w: number; h: number }, inset: { left: number; top: number; right: number; bottom: number }): View {
  const w = Math.max(1, size.w - inset.left - inset.right)
  const h = Math.max(1, size.h - inset.top - inset.bottom)
  return {
    k: 1,
    x: inset.left + Math.max(0, (w - content.w) / 2) - content.x,
    y: inset.top + Math.max(0, (h - content.h) / 2) - content.y,
  }
}

export function zoomExplorerAt(view: View, factor: number, x: number, y: number): View {
  if (view.k * factor >= 0.1) return zoomAt(view, factor, x, y)
  const k = Math.max(0.001, view.k * factor)
  const point = toWorld(view, x, y)
  return { k, x: x - point.x * k, y: y - point.y * k }
}

export type ExplorerLayoutNode = { id: string; lane: ExplorerLane }
export type ExplorerLayoutEdge = { id: string; from: string; to: string; relation: string }
export type ExplorerPosition = ExplorerLayoutNode & {
  x: number
  y: number
  width: number
  height: number
  rank: number
  component: string
}
export type ExplorerPoint = { x: number; y: number }
type Point = ExplorerPoint
export type ExplorerLayoutPath = { id: string; from: string; to: string; path: string; returning: boolean; start: Point; end: Point; points: Point[] }
export type ExplorerLayoutBand = {
  id: string
  hubId: string
  side: "left" | "right" | "top" | "bottom"
  direction: "incoming" | "outgoing"
  x: number
  y: number
  width: number
}
export type ExplorerLayoutRegion = {
  id: string; x: number; y: number; width: number; height: number
  disconnected: boolean
  entryId?: string
  bands?: ExplorerLayoutBand[]
}
export type ExplorerLayout = {
  positions: ExplorerPosition[]
  paths: ExplorerLayoutPath[]
  regions: ExplorerLayoutRegion[]
  width: number
  height: number
}

function compareExplorerIdentity(a: string, b: string) {
  const locale = a.localeCompare(b)
  return locale || (a < b ? -1 : a > b ? 1 : 0)
}

// Dependency direction determines columns. Neither viewport width nor inspection
// participates, so opening a drawer cannot rearrange the graph being read.
export function layoutExplorerNodes(
  input: readonly ExplorerLayoutNode[],
  relations: readonly ExplorerLayoutEdge[],
  heights: ReadonlyMap<string, number> = new Map(),
): ExplorerLayout {
  const ranked = layoutRankedExplorerNodes(input, relations, heights)
  return compactExplorerLayout(ranked, layoutRankedExplorerNodes)
}

function layoutRankedExplorerNodes(
  input: readonly ExplorerLayoutNode[],
  relations: readonly ExplorerLayoutEdge[],
  heights: ReadonlyMap<string, number>,
): ExplorerLayout {
  const nodes = [...new Map(input.map((node) => [node.id, node])).values()].sort((a, b) => compareExplorerIdentity(a.id, b.id))
  const ids = new Set(nodes.map((node) => node.id))
  const edges = [...new Map(relations
    .filter((edge) => edge.relation === "depends-on" && ids.has(edge.from) && ids.has(edge.to))
    .map((edge) => [edge.id, edge])).values()].sort((a, b) => compareExplorerIdentity(a.id, b.id))
  const adjacent = new Map(nodes.map((node) => [node.id, new Set<string>()]))
  edges.forEach((edge) => {
    adjacent.get(edge.from)!.add(edge.to)
    adjacent.get(edge.to)!.add(edge.from)
  })
  const visited = new Set<string>()
  const groups: string[][] = []
  nodes.forEach((node) => {
    if (visited.has(node.id) || !adjacent.get(node.id)?.size) return
    const group: string[] = []
    const pending = [node.id]
    while (pending.length) {
      const id = pending.shift()!
      if (visited.has(id)) continue
      visited.add(id)
      group.push(id)
      pending.push(...[...adjacent.get(id)!].sort(compareExplorerIdentity))
    }
    groups.push(group.sort(compareExplorerIdentity))
  })
  const nodeById = new Map(nodes.map((node) => [node.id, node]))
  const positions: ExplorerPosition[] = []
  const paths: ExplorerLayoutPath[] = []
  const regions: ExplorerLayoutRegion[] = []
  const height = (id: string) => Math.max(72, heights.get(id) ?? 112)
  let nextY = MARGIN

  groups.forEach((group) => {
    const members = new Set(group)
    const links = edges.filter((edge) => members.has(edge.from))
    const components = stronglyConnected(group, links)
    const owner = new Map(components.flatMap((component, index) => component.map((id) => [id, index] as const)))
    const incoming = components.map(() => new Set<number>())
    const outgoing = components.map(() => new Set<number>())
    links.forEach((edge) => {
      const from = owner.get(edge.from)!
      const to = owner.get(edge.to)!
      if (from === to) return
      outgoing[from].add(to)
      incoming[to].add(from)
    })
    const starts = components.map((_, index) => index).filter((index) => !incoming[index].size)
    const rank = components.map(() => 0)
    const remaining = incoming.map((set) => set.size)
    while (starts.length) {
      const from = starts.shift()!
      Array.from(outgoing[from]).sort((a, b) => compareExplorerIdentity(components[a][0], components[b][0])).forEach((to) => {
        rank[to] = Math.max(rank[to], rank[from] + components[from].length)
        remaining[to]--
        if (!remaining[to]) starts.push(to)
      })
    }
    // Members of a cycle occupy consecutive columns. Routing expands the region
    // vertically after measuring its actual curves; card ranks and x stay fixed.
    const nodeRanks = new Map(components.flatMap((component, index) => component.map((id, offset) => [id, rank[index] + offset] as const)))
    const routed = links.filter((edge) => nodeRanks.get(edge.to)! !== nodeRanks.get(edge.from)! + 1)
    const arcOrder = new Map(routed.map((edge, index) => [edge.id, index]))
    const outgoingPorts = new Map(group.map((id) => [id, links.filter((edge) => edge.from === id).map((edge) => edge.id).sort(compareExplorerIdentity)]))
    const incomingPorts = new Map(group.map((id) => [id, links.filter((edge) => edge.to === id).map((edge) => edge.id).sort(compareExplorerIdentity)]))
    const top = nextY
    const columns = [...new Set(nodeRanks.values())].sort((a, b) => a - b).map((column) => ({
      rank: column,
      ids: group.filter((id) => nodeRanks.get(id) === column),
    }))
    const tall = Math.max(...columns.map((column) => column.ids.reduce((sum, id) => sum + height(id), 0) + (column.ids.length - 1) * ROW_GAP))
    const placed = new Map<string, ExplorerPosition>()
    columns.forEach((column) => {
      const averageParent = (id: string) => {
        const parents = links.filter((edge) => edge.to === id).flatMap((edge) => placed.get(edge.from) ?? [])
        return parents.length ? parents.reduce((sum, node) => sum + node.y + node.height / 2, 0) / parents.length : top + tall / 2
      }
      const order = [...column.ids].sort((a, b) => averageParent(a) - averageParent(b) || compareExplorerIdentity(a, b))
      const columnHeight = order.reduce((sum, id) => sum + height(id), 0) + (order.length - 1) * ROW_GAP
      let y = top + (tall - columnHeight) / 2
      order.forEach((id) => {
        const position = {
          ...nodeById.get(id)!, x: MARGIN + column.rank * (EXPLORER_NODE_WIDTH + COLUMN_GAP), y,
          width: EXPLORER_NODE_WIDTH, height: height(id), rank: column.rank, component: group[0],
        }
        positions.push(position)
        placed.set(id, position)
        y += position.height + ROW_GAP
      })
    })
    const cards = [...placed.values()]
    const curves = links.map((edge) => {
      const from = placed.get(edge.from)!
      const to = placed.get(edge.to)!
      const adjacentRanks = to.rank === from.rank + 1
      const startOffset = edgePortOffset(from.height, outgoingPorts.get(edge.from) ?? [], edge.id, adjacentRanks)
      const endOffset = edgePortOffset(to.height, incomingPorts.get(edge.to) ?? [], edge.id, adjacentRanks)
      const points = routeExplorerEdge(from, to, cards, arcOrder.get(edge.id) ?? 0, startOffset, endOffset)
      return { edge, points, bounds: curveBounds(points) }
    })
    const lift = nextY - Math.min(top, ...curves.map((curve) => curve.bounds.top))
    cards.forEach((node) => { node.y += lift })
    curves.forEach((curve) => {
      const moved = curve.points.map((point) => ({ x: point.x, y: point.y + lift }))
      paths.push({
        id: curve.edge.id, from: curve.edge.from, to: curve.edge.to, start: moved[0], end: moved.at(-1)!, points: moved,
        path: `M${moved[0].x} ${moved[0].y} ${moved.length === 3 ? "Q" : "C"}${moved.slice(1).map((point) => `${point.x} ${point.y}`).join(" ")}`,
        returning: placed.get(curve.edge.to)!.rank <= placed.get(curve.edge.from)!.rank,
      })
    })
    const left = Math.min(...cards.map((node) => node.x), ...curves.map((curve) => curve.bounds.left))
    const right = Math.max(...cards.map((node) => node.x + node.width), ...curves.map((curve) => curve.bounds.right))
    const bottom = Math.max(...cards.map((node) => node.y + node.height), ...curves.map((curve) => curve.bounds.bottom + lift))
    regions.push({ id: group[0], x: left, y: nextY, width: right - left, height: bottom - nextY, disconnected: false })
    nextY = bottom + 96
  })

  const loose = nodes.filter((node) => !visited.has(node.id))
  if (loose.length) {
    const columns = Math.min(4, Math.ceil(Math.sqrt(loose.length)))
    const start = nextY
    for (let index = 0; index < loose.length; index += columns) {
      const row = loose.slice(index, index + columns)
      row.forEach((node, column) => positions.push({
        ...node, x: MARGIN + column * (EXPLORER_NODE_WIDTH + COLUMN_GAP), y: nextY,
        width: EXPLORER_NODE_WIDTH, height: height(node.id), rank: column, component: "disconnected",
      }))
      nextY += Math.max(...row.map((node) => height(node.id))) + ROW_GAP
    }
    regions.push({ id: "disconnected", x: MARGIN, y: start, width: columns * EXPLORER_NODE_WIDTH + (columns - 1) * COLUMN_GAP, height: nextY - start - ROW_GAP, disconnected: true })
  }

  return {
    positions,
    paths: paths.sort((a, b) => compareExplorerIdentity(a.id, b.id)),
    regions,
    width: Math.max(400, ...regions.map((region) => region.x + region.width + MARGIN)),
    height: Math.max(260, ...regions.map((region) => region.y + region.height + MARGIN)),
  }
}

function edgePortOffset(height: number, ids: readonly string[], id: string, adjacent: boolean) {
  if (ids.length <= 1) return adjacent ? height / 2 : Math.min(ARC_PORT_OFFSET, height / 2)
  const margin = Math.min(18, height / 4)
  const available = Math.max(0, height - margin * 2)
  const span = Math.min(adjacent ? 72 : 48, available)
  const start = adjacent ? (height - span) / 2 : margin
  const index = Math.max(0, ids.indexOf(id))
  return start + span * index / (ids.length - 1)
}

function routeExplorerEdge(
  from: ExplorerPosition,
  to: ExplorerPosition,
  cards: ExplorerPosition[],
  order: number,
  startOffset: number,
  endOffset: number,
): Point[] {
  if (from.id === to.id) {
    const start = { x: from.x + from.width, y: from.y + ARC_PORT_OFFSET }
    const end = { x: start.x, y: from.y + from.height - ARC_PORT_OFFSET }
    const reach = COLUMN_GAP - DETOUR_CLEARANCE * 2
    const bend = Math.min(24, from.height / 6)
    return [start, { x: start.x + reach, y: start.y - bend }, { x: end.x + reach, y: end.y + bend }, end]
  }
  const forward = to.x > from.x
  const start = { x: from.x + (forward ? from.width : 0), y: from.y + startOffset }
  const end = { x: to.x + (forward ? 0 : to.width), y: to.y + endOffset }
  if (to.rank === from.rank + 1) {
    const middle = (start.x + end.x) / 2
    return [start, { x: middle, y: start.y }, { x: middle, y: end.y }, end]
  }
  const span = end.x - start.x
  const left = Math.min(start.x, end.x)
  const right = Math.max(start.x, end.x)
  // x(t) is linear and y(t) = lerp(start.y, end.y, t) - 4*rise*t*(1-t).
  // Obstacle clearance establishes the base arch. Direction and a bounded lane
  // offset are added afterwards, so reciprocal paths cannot collapse when an
  // obstacle dominates both calculations.
  const baseRise = Math.max(
    64, Math.abs(span) * 0.24, Math.abs(end.y - start.y) / 4 + 16,
    ...cards.filter((node) => node.id !== from.id && node.id !== to.id && node.x < right && node.x + node.width > left)
      .flatMap((node) => [node.x - DETOUR_CLEARANCE, node.x + node.width + DETOUR_CLEARANCE].map((x) => {
        const t = (x - start.x) / span
        return (start.y + (end.y - start.y) * t - node.y + DETOUR_CLEARANCE) / (4 * t * (1 - t))
      })),
  )
  const directionLane = compareExplorerIdentity(from.id, to.id) > 0 ? DETOUR_GAP * 2 : 0
  const lane = directionLane + Math.min(order, 8) * 2
  const rise = baseRise + lane
  return [start, { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 - rise * 2 }, end]
}

// A broad quadratic can have an off-canvas control point while every rendered
// point is in bounds. Reserve the exact curve extrema, not the control polygon.
function curveBounds(points: Point[]) {
  const extrema = (["x", "y"] as const).flatMap((axis) => {
    if (points.length === 3) {
      const divisor = points[0][axis] - 2 * points[1][axis] + points[2][axis]
      return divisor ? [(points[0][axis] - points[1][axis]) / divisor] : []
    }
    const a = -points[0][axis] + 3 * points[1][axis] - 3 * points[2][axis] + points[3][axis]
    const b = 2 * (points[0][axis] - 2 * points[1][axis] + points[2][axis])
    const c = points[1][axis] - points[0][axis]
    if (Math.abs(a) < 1e-9) return b ? [-c / b] : []
    const discriminant = b * b - 4 * a * c
    if (discriminant < 0) return []
    const root = Math.sqrt(discriminant)
    return [(-b - root) / (2 * a), (-b + root) / (2 * a)]
  })
  const samples = [0, 1, ...extrema.filter((t) => t > 0 && t < 1)].map((t) => {
    const u = 1 - t
    const weights = points.length === 3 ? [u * u, 2 * u * t, t * t] : [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
    return { x: points.reduce((sum, point, index) => sum + point.x * weights[index], 0), y: points.reduce((sum, point, index) => sum + point.y * weights[index], 0) }
  })
  return {
    left: Math.min(...samples.map((point) => point.x)), right: Math.max(...samples.map((point) => point.x)),
    top: Math.min(...samples.map((point) => point.y)), bottom: Math.max(...samples.map((point) => point.y)),
  }
}

function stronglyConnected(ids: readonly string[], edges: readonly ExplorerLayoutEdge[]) {
  const adjacent = new Map(ids.map((id) => [id, edges.filter((edge) => edge.from === id).map((edge) => edge.to).sort(compareExplorerIdentity)]))
  const indexes = new Map<string, number>()
  const low = new Map<string, number>()
  const stack: string[] = []
  const active = new Set<string>()
  const components: string[][] = []
  let index = 0
  function visit(id: string) {
    indexes.set(id, index)
    low.set(id, index++)
    stack.push(id)
    active.add(id)
    adjacent.get(id)!.forEach((next) => {
      if (!indexes.has(next)) {
        visit(next)
        low.set(id, Math.min(low.get(id)!, low.get(next)!))
        return
      }
      if (active.has(next)) low.set(id, Math.min(low.get(id)!, indexes.get(next)!))
    })
    if (low.get(id) !== indexes.get(id)) return
    const component: string[] = []
    while (stack.length) {
      const next = stack.pop()!
      active.delete(next)
      component.push(next)
      if (next === id) break
    }
    components.push(component.sort(compareExplorerIdentity))
  }
  ids.forEach((id) => { if (!indexes.has(id)) visit(id) })
  return components.sort((a, b) => compareExplorerIdentity(a[0], b[0]))
}
