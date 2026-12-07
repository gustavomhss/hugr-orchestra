import type {
  ExplorerLayout, ExplorerLayoutBand, ExplorerLayoutEdge, ExplorerLayoutNode, ExplorerLayoutPath, ExplorerLayoutRegion, ExplorerPoint, ExplorerPosition,
} from "./exploration-layout"

type Side = ExplorerLayoutBand["side"]
type Fans = Record<Side, Leaf[]>
type Leaf = { node: ExplorerPosition; edge: ExplorerLayoutPath }
type RegionLayout = { region: ExplorerLayoutRegion; positions: ExplorerPosition[]; paths: ExplorerLayoutPath[] }
type RankedLayout = (nodes: readonly ExplorerLayoutNode[], edges: readonly ExplorerLayoutEdge[], heights: ReadonlyMap<string, number>) => ExplorerLayout

const SIDES: readonly Side[] = ["left", "right", "top", "bottom"]
const MARGIN = 64
const GROUP_GAP = 96
const FAN_GAP = 112
const CARD_GAP = 48
const MIN_LEAVES = 6
const LABEL_SPACE = 32

// Optimize the authored world, not the current viewport. Inspector/zoom changes
// must never rearrange objects. Require a material improvement over the ranked
// layout before adopting a compact candidate.
function fitScale(width: number, height: number) {
  return Math.min(1280 / (width + 2 * MARGIN), 720 / (height + 2 * MARGIN))
}

function cost(width: number, height: number) {
  return 1 / fitScale(width, height) + width * height / (1280 * 720) * 0.01
}

function compareIdentity(a: string, b: string) {
  return a.localeCompare(b) || (a < b ? -1 : a > b ? 1 : 0)
}

function withPoints(edge: ExplorerLayoutPath, points: ExplorerPoint[]): ExplorerLayoutPath {
  return {
    ...edge, points, start: points[0], end: points.at(-1)!,
    path: `M${points[0].x} ${points[0].y} ${points.length === 3 ? "Q" : "C"}${points.slice(1).map((point) => `${point.x} ${point.y}`).join(" ")}`,
  }
}

export function compactExplorerLayout(ranked: ExplorerLayout, rank: RankedLayout): ExplorerLayout {
  const regions = ranked.regions.map((region) => {
    const positions = ranked.positions.filter((node) => node.component === region.id)
    const ids = new Set(positions.map((node) => node.id))
    const paths = ranked.paths.filter((edge) => ids.has(edge.from) && ids.has(edge.to))
    const original = { region, positions, paths }
    return region.disconnected ? original : balanceHub(original, rank)
  })
  const changed = regions.some((item, index) => item.region !== ranked.regions[index])
  const connected = regions.filter((item) => !item.region.disconnected)
  if (!changed && connected.length < 3) return ranked
  const loose = regions.filter((item) => item.region.disconnected)
  const widest = Math.max(0, ...connected.map((item) => item.region.width))
  // Preserve group order; each independently routed component is a solid
  // rectangle. Packing whole components cannot introduce card/edge crossings.
  const stack = packRegions(connected, loose, widest)
  let best = stack
  if (connected.length >= 3) {
    const area = connected.reduce((sum, item) => sum + (item.region.width + GROUP_GAP) * (item.region.height + GROUP_GAP), 0)
    const target = Math.sqrt(area * 1280 / 720)
    for (const factor of [0.85, 1, 1.25, 1.5]) {
      const candidate = packRegions(connected, loose, Math.max(widest, target * factor))
      if (cost(candidate.width - 2 * MARGIN, candidate.height - 2 * MARGIN) < cost(best.width - 2 * MARGIN, best.height - 2 * MARGIN)) best = candidate
    }
  }
  const packed = cost(best.width - 2 * MARGIN, best.height - 2 * MARGIN) <= cost(stack.width - 2 * MARGIN, stack.height - 2 * MARGIN) * 0.9
  return packed ? best : changed ? stack : ranked
}

function packRegions(connected: RegionLayout[], loose: RegionLayout[], targetWidth: number): ExplorerLayout {
  const result: ExplorerLayout = { positions: [], paths: [], regions: [], width: 400, height: 260 }
  let x = MARGIN
  let y = MARGIN
  let rowHeight = 0
  function place(item: RegionLayout) {
    const dx = x - item.region.x
    const dy = y - item.region.y
    result.regions.push({
      ...item.region, x, y,
      ...(item.region.bands ? { bands: item.region.bands.map((band) => ({ ...band, x: band.x + dx, y: band.y + dy })) } : {}),
    })
    result.positions.push(...item.positions.map((node) => ({ ...node, x: node.x + dx, y: node.y + dy })))
    result.paths.push(...item.paths.map((edge) => withPoints(edge, edge.points.map((point) => ({ x: point.x + dx, y: point.y + dy })))))
    result.width = Math.max(result.width, x + item.region.width + MARGIN)
    result.height = Math.max(result.height, y + item.region.height + MARGIN)
    rowHeight = Math.max(rowHeight, item.region.height)
    x += item.region.width + GROUP_GAP
  }
  function nextRow() {
    if (!rowHeight) return
    y += rowHeight + GROUP_GAP
    x = MARGIN
    rowHeight = 0
  }
  connected.forEach((item) => {
    if (x > MARGIN && x - MARGIN + item.region.width > targetWidth) nextRow()
    place(item)
  })
  nextRow()
  loose.forEach((item) => { place(item); nextRow() })
  result.paths.sort((a, b) => compareIdentity(a.id, b.id))
  return result
}

function balanceHub(original: RegionLayout, rank: RankedLayout): RegionLayout {
  const incident = new Map(original.positions.map((node) => [node.id, original.paths.filter((edge) => edge.from === node.id || edge.to === node.id)]))
  const byHub = new Map<string, Leaf[]>()
  for (const node of original.positions) {
    const edges = incident.get(node.id)!
    if (edges.length !== 1 || edges[0].from === edges[0].to) continue
    const edge = edges[0]
    const hub = edge.from === node.id ? edge.to : edge.from
    const leaves = byHub.get(hub) ?? []
    leaves.push({ node, edge })
    byHub.set(hub, leaves)
  }
  const dominant = [...byHub].sort((a, b) => b[1].length - a[1].length || compareIdentity(a[0], b[0]))[0]
  if (!dominant || dominant[1].length < MIN_LEAVES) return original
  const [hubId, leaves] = dominant
  const leafIds = new Set(leaves.map((leaf) => leaf.node.id))
  const coreNodes = original.positions.filter((node) => !leafIds.has(node.id))
  const core = rank(
    coreNodes.map((node) => ({ id: node.id, lane: node.lane })),
    original.paths.filter((edge) => !leafIds.has(edge.from) && !leafIds.has(edge.to))
      .map((edge) => ({ id: edge.id, from: edge.from, to: edge.to, relation: "depends-on" })),
    new Map(coreNodes.map((node) => [node.id, node.height])),
  )
  if (core.regions.length !== 1) return original
  const hub = core.positions.find((node) => node.id === hubId)!
  const coreBox = core.regions[0]
  const endpoints = core.paths.flatMap((edge) => [
    ...(edge.from === hubId ? [edge.start] : []),
    ...(edge.to === hubId ? [edge.end] : []),
  ])
  // Only free exterior half-planes of the core are eligible. Every fan's
  // cubic control hull stays in its own half-plane, outside all core cards.
  const sides = SIDES.filter((side) => {
    if (side === "left") return core.positions.every((node) => node.x >= hub.x) && !endpoints.some((point) => point.x === hub.x)
    if (side === "right") return core.positions.every((node) => node.x + node.width <= hub.x + hub.width) && !endpoints.some((point) => point.x === hub.x + hub.width)
    if (side === "top") return core.positions.every((node) => node.y >= hub.y) && !endpoints.some((point) => point.y === hub.y)
    return core.positions.every((node) => node.y + node.height <= hub.y + hub.height) && !endpoints.some((point) => point.y === hub.y + hub.height)
  })
  if (sides.length < 2) return original
  const ordered = [...leaves].sort((a, b) => compareIdentity(a.node.id, b.node.id))
  const incoming = ordered.filter((leaf) => leaf.edge.to === hubId)
  const outgoing = ordered.filter((leaf) => leaf.edge.from === hubId)
  // The horizontal axis always has semantic meaning. Vertical bands extend
  // the corresponding direction; a one-way fan may use both vertical bands.
  // Never mix directions in one band or place incoming leaves on the right.
  const incomingSides = sides.filter((side) => side === "left" || side === "top" || (!outgoing.length && side === "bottom"))
  const outgoingSides = sides.filter((side) => side === "right" || side === "bottom" || (!incoming.length && side === "top"))
  if ((incoming.length && !incomingSides.length) || (outgoing.length && !outgoingSides.length)) return original
  const minimumFit = fitScale(original.region.width, original.region.height) * 1.1
  let best: { groups: Fans; score: number } | undefined
  for (const left of semanticPartitions(incoming, incomingSides, "left")) {
    for (const right of semanticPartitions(outgoing, outgoingSides, "right")) {
      const groups: Fans = {
        left: left.left,
        right: right.right,
        top: [...left.top, ...right.top],
        bottom: [...left.bottom, ...right.bottom],
      }
      const bounds = fanBounds(coreBox, hub, groups)
      const width = bounds.right - bounds.left
      const height = bounds.bottom - bounds.top
      if (fitScale(width, height) < minimumFit) continue
      const score = cost(width, height)
      if (!best || score < best.score) best = { groups, score }
    }
  }
  if (!best) return original
  const groups = best.groups
  const bounds = fanBounds(coreBox, hub, groups)
  const positions = core.positions.map((node) => ({ ...node, component: original.region.id }))
  const paths = [...core.paths]
  const bands: ExplorerLayoutBand[] = []
  SIDES.forEach((side) => {
    const vertical = side === "left" || side === "right"
    const items = groups[side].sort((a, b) => compareIdentity(a.node.id, b.node.id))
    if (!items.length) return
    const length = fanLength(items, vertical)
    const bandNodes: ExplorerPosition[] = []
    let cursor = vertical ? hub.y + (hub.height - length) / 2 : hub.x + (hub.width - length) / 2
    items.forEach((leaf, index) => {
      const node = {
        ...leaf.node,
        x: vertical ? (side === "left" ? bounds.innerLeft - FAN_GAP - leaf.node.width : bounds.innerRight + FAN_GAP) : cursor,
        y: vertical ? cursor : side === "top" ? bounds.innerTop - FAN_GAP - leaf.node.height : bounds.innerBottom + FAN_GAP,
      }
      const size = vertical ? hub.height : hub.width
      const margin = Math.min(16, size / 4)
      const offset = margin + (size - 2 * margin) * (index + 1) / (items.length + 1)
      const hubPort = vertical
        ? { x: hub.x + (side === "right" ? hub.width : 0), y: hub.y + offset }
        : { x: hub.x + offset, y: hub.y + (side === "bottom" ? hub.height : 0) }
      const leafPort = vertical
        ? { x: node.x + (side === "left" ? node.width : 0), y: node.y + node.height / 2 }
        : { x: node.x + node.width / 2, y: node.y + (side === "top" ? node.height : 0) }
      const mid = vertical ? (hubPort.x + leafPort.x) / 2 : (hubPort.y + leafPort.y) / 2
      const points = vertical
        ? [hubPort, { x: mid, y: hubPort.y }, { x: mid, y: leafPort.y }, leafPort]
        : [hubPort, { x: hubPort.x, y: mid }, { x: leafPort.x, y: mid }, leafPort]
      positions.push(node)
      bandNodes.push(node)
      paths.push(withPoints(leaf.edge, leaf.edge.from === hubId ? points : points.toReversed()))
      cursor += (vertical ? node.height : node.width) + CARD_GAP
    })
    const left = Math.min(...bandNodes.map((node) => node.x))
    const right = Math.max(...bandNodes.map((node) => node.x + node.width))
    const top = Math.min(...bandNodes.map((node) => node.y))
    const bottom = Math.max(...bandNodes.map((node) => node.y + node.height))
    bands.push({
      id: JSON.stringify([original.region.id, side]), hubId, side,
      direction: items[0].edge.to === hubId ? "incoming" : "outgoing",
      x: (left + right - hub.width) / 2,
      y: side === "bottom" ? bottom + 8 : top - LABEL_SPACE,
      width: hub.width,
    })
  })
  return {
    region: { ...original.region, x: bounds.left, y: bounds.top, width: bounds.right - bounds.left, height: bounds.bottom - bounds.top, entryId: hubId, bands },
    positions, paths,
  }
}

// Enumerate direction-preserving count allocations, with stable identity and
// measured-height orderings. At most three sides are available to a direction;
// this stays bounded by the current page size instead of exploring N! layouts.
function semanticPartitions(leaves: Leaf[], sides: readonly Side[], primary: Side): Fans[] {
  const empty = (): Fans => ({ left: [], right: [], top: [], bottom: [] })
  if (!leaves.length) return [empty()]
  const partitions: number[][] = []
  function counts(remaining: number, index: number, prefix: number[]) {
    if (index === sides.length) {
      if (!remaining) partitions.push(prefix)
      return
    }
    const min = sides[index] === primary ? 1 : 0
    const max = remaining
    if (index === sides.length - 1) {
      if (remaining >= min) counts(0, index + 1, [...prefix, remaining])
      return
    }
    for (let n = min; n <= max; n++) counts(remaining - n, index + 1, [...prefix, n])
  }
  counts(leaves.length, 0, [])
  const byHeight = [...leaves].sort((a, b) => b.node.height - a.node.height || compareIdentity(a.node.id, b.node.id))
  return partitions.flatMap((sizes) => [leaves, byHeight].map((order) => {
    const result = empty()
    let offset = 0
    sides.forEach((side, index) => {
      result[side] = order.slice(offset, offset + sizes[index])
      offset += sizes[index]
    })
    return result
  }))
}

function fanLength(items: Leaf[], vertical: boolean) {
  return items.reduce((sum, leaf) => sum + (vertical ? leaf.node.height : leaf.node.width), 0) + Math.max(0, items.length - 1) * CARD_GAP
}

function fanBounds(core: ExplorerLayoutRegion, hub: ExplorerPosition, groups: Fans) {
  const horizontal = Math.max(fanLength(groups.top, false), fanLength(groups.bottom, false))
  const vertical = Math.max(fanLength(groups.left, true), fanLength(groups.right, true))
  const innerLeft = Math.min(core.x, hub.x + (hub.width - horizontal) / 2)
  const innerRight = Math.max(core.x + core.width, hub.x + (hub.width + horizontal) / 2)
  const innerTop = Math.min(core.y, hub.y + (hub.height - vertical) / 2)
  const innerBottom = Math.max(core.y + core.height, hub.y + (hub.height + vertical) / 2)
  // Horizontal fans occupy only the inner vertical band; vertical fans occupy
  // only the inner horizontal band. Their cards cannot intersect one another.
  const extension = (side: Side) => groups[side].length
    ? FAN_GAP + Math.max(...groups[side].map((leaf) => side === "left" || side === "right" ? leaf.node.width : leaf.node.height))
    : 0
  return {
    innerLeft, innerRight, innerTop, innerBottom,
    left: innerLeft - extension("left"), right: innerRight + extension("right"),
    top: innerTop - extension("top") - (groups.top.length || groups.left.length || groups.right.length ? LABEL_SPACE : 0),
    bottom: innerBottom + extension("bottom") + (groups.bottom.length ? LABEL_SPACE : 0),
  }
}
