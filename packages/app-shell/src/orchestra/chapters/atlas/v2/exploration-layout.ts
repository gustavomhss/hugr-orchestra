import { fitView, toWorld, zoomAt } from "../../../relay/geometry"
import type { Rect, View } from "../../../relay/geometry"
import type { ExplorerLane } from "./exploration"

export const EXPLORER_NODE_WIDTH = 240
const COLUMN_GAP = 112
const ROW_GAP = 48
const MARGIN = 64
const DETOUR_RISE = 96
const DETOUR_CLEARANCE = 24
const DETOUR_GAP = 12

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

// Dependency direction determines columns. Neither viewport width nor inspection
// participates, so opening a drawer cannot rearrange the graph being read.
export function layoutExplorerNodes(
  input: readonly ExplorerLayoutNode[],
  relations: readonly ExplorerLayoutEdge[],
  heights: ReadonlyMap<string, number> = new Map(),
) {
  const nodes = [...new Map(input.map((node) => [node.id, node])).values()].sort((a, b) => a.id.localeCompare(b.id))
  const ids = new Set(nodes.map((node) => node.id))
  const edges = [...new Map(relations
    .filter((edge) => edge.relation === "depends-on" && ids.has(edge.from) && ids.has(edge.to))
    .map((edge) => [edge.id, edge])).values()].sort((a, b) => a.id.localeCompare(b.id))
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
      pending.push(...[...adjacent.get(id)!].sort())
    }
    groups.push(group.sort())
  })
  const nodeById = new Map(nodes.map((node) => [node.id, node]))
  const positions: ExplorerPosition[] = []
  const corridors = new Map<string, number>()
  const regions: { id: string; x: number; y: number; width: number; height: number; disconnected: boolean }[] = []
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
      Array.from(outgoing[from]).sort((a, b) => components[a][0].localeCompare(components[b][0])).forEach((to) => {
        rank[to] = Math.max(rank[to], rank[from] + components[from].length)
        remaining[to]--
        if (!remaining[to]) starts.push(to)
      })
    }
    // Members of a cycle occupy consecutive columns. Skips and returns reserve
    // enough headroom for a real arch, including clearance above the tallest card.
    const nodeRanks = new Map(components.flatMap((component, index) => component.map((id, offset) => [id, rank[index] + offset] as const)))
    const routed = links.filter((edge) => nodeRanks.get(edge.to)! !== nodeRanks.get(edge.from)! + 1)
    const top = nextY + (routed.length ? DETOUR_RISE + DETOUR_CLEARANCE + (routed.length - 1) * DETOUR_GAP : 0)
    routed.forEach((edge, index) => corridors.set(edge.id, nextY + index * DETOUR_GAP))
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
      const order = [...column.ids].sort((a, b) => averageParent(a) - averageParent(b) || a.localeCompare(b))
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
    const width = (Math.max(...nodeRanks.values()) + 1) * EXPLORER_NODE_WIDTH + Math.max(...nodeRanks.values()) * COLUMN_GAP
    regions.push({ id: group[0], x: MARGIN, y: nextY, width, height: top + tall - nextY, disconnected: false })
    nextY = top + tall + 96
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

  const byId = new Map(positions.map((node) => [node.id, node]))
  const regionById = new Map(regions.map((region) => [region.id, region]))
  const paths = edges.map((edge, index) => {
    const from = byId.get(edge.from)!
    const to = byId.get(edge.to)!
    const sx = from.x + from.width
    const sy = from.y + from.height / 2
    const tx = to.x
    const ty = to.y + to.height / 2
    const corridor = corridors.get(edge.id)
    if (corridor === undefined) {
      const bend = (tx - sx) / 2
      return { id: edge.id, from: edge.from, to: edge.to, path: `M${sx} ${sy} C${sx + bend} ${sy} ${tx - bend} ${ty} ${tx} ${ty}`, returning: false }
    }
    const lead = 32 + (index % 4) * 8
    const exit = sx + lead
    const entry = tx - lead
    const shoulder = corridor + Math.min(DETOUR_RISE, Math.max(72, Math.abs(tx - sx) / 8))
    const middle = (exit + entry) / 2
    const span = (entry - exit) / 5
    const handle = Math.min(32, (sy - shoulder) / 2, (ty - shoulder) / 2)
    // Each side stays inside its column gutter. Both middle curves have their
    // full control hull above every card; matched handles keep all joins C1.
    // A signed span gives backward edges and self-loops the same smooth apex.
    const region = regionById.get(from.component)!
    const left = Math.min(region.x, entry)
    const right = Math.max(region.x + region.width, exit)
    region.x = left
    region.width = right - left
    return {
      id: edge.id, from: edge.from, to: edge.to,
      path: [
        `M${sx} ${sy}`,
        `C${exit} ${sy} ${exit} ${shoulder + handle} ${exit} ${shoulder}`,
        `C${exit} ${shoulder - handle} ${middle - span} ${corridor} ${middle} ${corridor}`,
        `C${middle + span} ${corridor} ${entry} ${shoulder - handle} ${entry} ${shoulder}`,
        `C${entry} ${shoulder + handle} ${entry} ${ty} ${tx} ${ty}`,
      ].join(" "),
      returning: to.rank <= from.rank,
    }
  })
  return {
    positions,
    paths,
    regions,
    width: Math.max(400, ...positions.map((node) => node.x + node.width + MARGIN)),
    height: Math.max(260, ...positions.map((node) => node.y + node.height + MARGIN)),
  }
}

function stronglyConnected(ids: readonly string[], edges: readonly ExplorerLayoutEdge[]) {
  const adjacent = new Map(ids.map((id) => [id, edges.filter((edge) => edge.from === id).map((edge) => edge.to).sort()]))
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
    components.push(component.sort())
  }
  ids.forEach((id) => { if (!indexes.has(id)) visit(id) })
  return components.sort((a, b) => a[0].localeCompare(b[0]))
}
