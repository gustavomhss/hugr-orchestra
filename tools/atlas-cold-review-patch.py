from __future__ import annotations

from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]


def read(path: str) -> str:
    return (ROOT / path).read_text()


def write(path: str, content: str) -> None:
    target = ROOT / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content)


def replace(path: str, old: str, new: str, *, count: int = 1) -> None:
    content = read(path)
    found = content.count(old)
    if found != count:
        raise RuntimeError(f"{path}: expected {count} occurrence(s), found {found}: {old[:100]!r}")
    write(path, content.replace(old, new))


def regex_replace(path: str, pattern: str, replacement: str, *, count: int = 1) -> None:
    content = read(path)
    updated, found = re.subn(pattern, replacement, content, count=count, flags=re.S)
    if found != count:
        raise RuntimeError(f"{path}: expected {count} regex match(es), found {found}: {pattern[:100]!r}")
    write(path, updated)


write(
    "packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-wire.ts",
    '''const tones = ["blue", "warm", "green"] as const
const patterns = [
  { pattern: "solid", dash: "none" },
  { pattern: "dashed", dash: "8 5" },
  { pattern: "dotted", dash: "0 6" },
  { pattern: "dash-dot", dash: "10 5 0 5" },
] as const

export const EXPLORER_WIRE_STYLE_COUNT = tones.length * patterns.length
export type ExplorerWireStyle = {
  id: number
  tone: typeof tones[number]
  pattern: typeof patterns[number]["pattern"]
  dash: string
  collision: boolean
}

function compareIdentity(a: string, b: string) {
  const locale = a.localeCompare(b)
  return locale || (a < b ? -1 : a > b ? 1 : 0)
}

function sourceHash(source: string) {
  return source.split("").reduce((value, character) => Math.imul(value ^ character.charCodeAt(0), 16777619), 2166136261) >>> 0
}

function styleAt(id: number, collision = false): ExplorerWireStyle {
  return { id, tone: tones[id % tones.length], ...patterns[Math.floor(id / tones.length)], collision }
}

// A fallback cue belongs to the source identity and never depends on destination,
// selection, page or input order. Projection-aware callers should allocate the
// complete visible set so collisions do not occur before the finite palette ends.
export function explorerWireStyle(source: string) {
  return styleAt(sourceHash(source) % EXPLORER_WIRE_STYLE_COUNT)
}

export function allocateExplorerWireStyles(sources: readonly string[]) {
  const ordered = [...new Set(sources)].sort(compareIdentity)
  const used = new Set<number>()
  const styles = new Map<string, ExplorerWireStyle>()
  ordered.forEach((source, index) => {
    const preferred = sourceHash(source) % EXPLORER_WIRE_STYLE_COUNT
    let id = preferred
    if (used.size < EXPLORER_WIRE_STYLE_COUNT) {
      while (used.has(id)) id = (id + 1) % EXPLORER_WIRE_STYLE_COUNT
      used.add(id)
    }
    styles.set(source, styleAt(id, index >= EXPLORER_WIRE_STYLE_COUNT))
  })
  return styles
}
''',
)

write(
    "packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-wire-budget.ts",
    '''export const EXPLORER_WIRE_RENDER_LIMIT = 64

function compareIdentity(a: string, b: string) {
  const locale = a.localeCompare(b)
  return locale || (a < b ? -1 : a > b ? 1 : 0)
}

export function selectExplorerWirePaths<T>(
  paths: readonly T[],
  selected: (path: T) => boolean,
  identity: (path: T) => string,
  limit = EXPLORER_WIRE_RENDER_LIMIT,
) {
  const eligible = paths.length
  const rendered = [...paths]
    .sort((a, b) => Number(selected(b)) - Number(selected(a)) || compareIdentity(identity(a), identity(b)))
    .slice(0, Math.max(0, limit))
  return { rendered, eligible, omitted: Math.max(0, eligible - rendered.length) }
}
''',
)

write(
    "packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-wire.test.ts",
    '''import { describe, expect, test } from "bun:test"
import { allocateExplorerWireStyles, EXPLORER_WIRE_STYLE_COUNT } from "./exploration-wire"
import { selectExplorerWirePaths } from "./exploration-wire-budget"

describe("Atlas wire allocation", () => {
  test("uses every visual slot before reusing one and is independent of input order", () => {
    const sources = Array.from({ length: EXPLORER_WIRE_STYLE_COUNT }, (_, index) => `${String.fromCharCode(97 + index)}.ts`)
    const forward = allocateExplorerWireStyles(sources)
    const reverse = allocateExplorerWireStyles(sources.toReversed())
    expect(new Set([...forward.values()].map((style) => style.id)).size).toBe(EXPLORER_WIRE_STYLE_COUNT)
    expect([...forward].map(([source, style]) => [source, style.id, style.collision]))
      .toEqual([...reverse].map(([source, style]) => [source, style.id, style.collision]))
    expect([...forward.values()].every((style) => !style.collision)).toBe(true)
  })

  test("marks finite reuse only after the palette is exhausted", () => {
    const styles = allocateExplorerWireStyles(Array.from({ length: EXPLORER_WIRE_STYLE_COUNT + 1 }, (_, index) => `source-${index}`))
    expect([...styles.values()].filter((style) => style.collision)).toHaveLength(1)
  })

  test("retains selected wires inside the render budget and reports omissions", () => {
    const paths = Array.from({ length: 72 }, (_, index) => ({ id: `edge-${String(index).padStart(2, "0")}` }))
    const result = selectExplorerWirePaths(paths, (path) => path.id === "edge-71", (path) => path.id)
    expect(result.eligible).toBe(72)
    expect(result.rendered).toHaveLength(64)
    expect(result.omitted).toBe(8)
    expect(result.rendered.some((path) => path.id === "edge-71")).toBe(true)
  })
})
''',
)

write(
    "packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-wire-swatch.tsx",
    '''import { createMemo } from "solid-js"
import { explorerWireStyle, type ExplorerWireStyle } from "./exploration-wire"

export function ExplorerWireSwatch(props: { origin: string; signature?: ExplorerWireStyle }) {
  const signature = createMemo(() => props.signature ?? explorerWireStyle(props.origin))
  return (
    <svg
      class="atv-origin-swatch"
      viewBox="0 0 24 8"
      aria-hidden="true"
      data-wire-origin={props.origin}
      data-wire-tone={signature().tone}
      data-wire-pattern={signature().pattern}
      data-wire-collision={signature().collision ? "true" : undefined}
      style={{ "--atmap-origin-stroke": `var(--atmap-wire-${signature().tone})` }}
    >
      <path d="M1 4H23" stroke-dasharray={signature().dash} />
    </svg>
  )
}
''',
)

node_path = "packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-node-card.tsx"
replace(
    node_path,
    'import { explorerWireStyle } from "./exploration-wire"',
    'import { explorerWireStyle, type ExplorerWireStyle } from "./exploration-wire"',
)
replace(
    node_path,
    '  origin?: boolean\n  ports?: readonly ExplorerNodePort[]',
    '  origin?: boolean\n  wireStyle?: ExplorerWireStyle\n  ports?: readonly ExplorerNodePort[]',
)
replace(
    node_path,
    '  const signature = createMemo(() => explorerWireStyle(props.node.id))',
    '  const signature = createMemo(() => props.wireStyle ?? explorerWireStyle(props.node.id))',
)
replace(
    node_path,
    '      data-node-interaction="inspect"\n      style={{ "--atmap-origin-stroke": `var(--atmap-wire-${signature().tone})` }}',
    '      data-node-interaction="inspect"\n      data-wire-collision={signature().collision ? "true" : undefined}\n      style={{ "--atmap-origin-stroke": `var(--atmap-wire-${signature().tone})` }}',
)
replace(
    node_path,
    '            <ExplorerWireSwatch origin={props.node.id} />',
    '            <ExplorerWireSwatch origin={props.node.id} signature={signature()} />',
)

relations_path = "packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-relations.tsx"
replace(
    relations_path,
    'import { ExplorerWireSwatch } from "./explorer-wire-swatch"\nimport type { ExplorerNativeRelation, ExplorerRelation } from "./exploration"',
    'import { ExplorerWireSwatch } from "./explorer-wire-swatch"\nimport type { ExplorerWireStyle } from "./exploration-wire"\nimport type { ExplorerNativeRelation, ExplorerRelation } from "./exploration"',
)
replace(
    relations_path,
    '  candidateIds?: readonly string[]\n  nativeEdges?: readonly ExplorerNativeRelation[]\n  nodes: ReadonlyMap<string, AtlasExplorerNode>',
    '  candidateIds?: readonly string[]\n  nativeEdges?: readonly ExplorerNativeRelation[]\n  wireStyles?: ReadonlyMap<string, ExplorerWireStyle>\n  nodes: ReadonlyMap<string, AtlasExplorerNode>',
)
replace(
    relations_path,
    '        <Show when={origin}><ExplorerWireSwatch origin={id} /></Show>',
    '        <Show when={origin}><ExplorerWireSwatch origin={id} signature={props.wireStyles?.get(id)} /></Show>',
)
replace(
    relations_path,
    '<Show when={edge.relation === "depends-on"}><ExplorerWireSwatch origin={edge.from} /></Show>',
    '<Show when={edge.relation === "depends-on"}><ExplorerWireSwatch origin={edge.from} signature={props.wireStyles?.get(edge.from)} /></Show>',
)

exploration_path = "packages/app-shell/src/orchestra/chapters/atlas/v2/exploration.ts"
replace(
    exploration_path,
    'export const EXPLORER_DETAIL_LEVELS: readonly ExplorerDetailLevel[] = ["overview", "standard", "detail"]\n',
    '''export const EXPLORER_DETAIL_LEVELS: readonly ExplorerDetailLevel[] = ["overview", "standard", "detail"]

export function compareExplorerIdentity(a: string, b: string) {
  const locale = a.localeCompare(b)
  return locale || (a < b ? -1 : a > b ? 1 : 0)
}
''',
)
replace(
    exploration_path,
    'const candidates = [...visible].sort((a, b) => b.id.length - a.id.length || a.id.localeCompare(b.id))',
    'const candidates = [...visible].sort((a, b) => b.id.length - a.id.length || compareExplorerIdentity(a.id, b.id))',
)
replace(
    exploration_path,
    'relations: [...grouped.values()].sort((a, b) => a.id.localeCompare(b.id)),',
    'relations: [...grouped.values()].sort((a, b) => compareExplorerIdentity(a.id, b.id)),',
)
replace(
    exploration_path,
    '.sort((a, b) => b.score - a.score || a.node.title.localeCompare(b.node.title) || a.node.id.localeCompare(b.node.id))',
    '.sort((a, b) => b.score - a.score || compareExplorerIdentity(a.node.title, b.node.title) || compareExplorerIdentity(a.node.id, b.node.id))',
)
replace(
    exploration_path,
    '.sort((a, b) => a.score - b.score || a.id.localeCompare(b.id))[0]?.id',
    '.sort((a, b) => a.score - b.score || compareExplorerIdentity(a.id, b.id))[0]?.id',
)

map_path = "packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-map.ts"
replace(
    map_path,
    'import { nextExplorerNode } from "./exploration"',
    'import { compareExplorerIdentity, nextExplorerNode } from "./exploration"',
)
replace(
    map_path,
    'import { elementVerticalScale } from "./workspace-panel-focus"',
    'import { selectExplorerWirePaths } from "./exploration-wire-budget"\nimport { elementVerticalScale } from "./workspace-panel-focus"',
)
replace(
    map_path,
    '    paths: [] as EdgePath[],\n    worldWidth: 400,',
    '    paths: [] as EdgePath[],\n    eligiblePaths: 0,\n    omittedPaths: 0,\n    worldWidth: 400,',
)
replace(
    map_path,
    '''    const selected = (edge: { id: string; from: string; to: string }) => input.selectedRelation()
      ? edge.id === input.selectedRelation() : edge.from === input.selection() || edge.to === input.selection()
    const paths = layout.paths.toSorted((a, b) => Number(selected(b)) - Number(selected(a)) || a.id.localeCompare(b.id)).slice(0, 64)
      .map((edge) => ({ id: edge.id, from: edge.from, to: edge.to, path: edge.path, start: edge.start, end: edge.end, selected: selected(edge) }))
      // Retain selected relations within the rendering cap, then paint them over crossings.
      .sort((a, b) => Number(a.selected) - Number(b.selected) || a.id.localeCompare(b.id))
    setView("paths", reconcile(paths, { key: "id" }))''',
    '''    const selected = (edge: { id: string; from: string; to: string }) => input.selectedRelation()
      ? edge.id === input.selectedRelation() : edge.from === input.selection() || edge.to === input.selection()
    const limited = selectExplorerWirePaths(layout.paths, selected, (edge) => edge.id)
    const paths = limited.rendered
      .map((edge) => ({ id: edge.id, from: edge.from, to: edge.to, path: edge.path, start: edge.start, end: edge.end, selected: selected(edge) }))
      // Retain selected relations within the rendering cap, then paint them over crossings.
      .sort((a, b) => Number(a.selected) - Number(b.selected) || a.id.localeCompare(b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    setView("eligiblePaths", limited.eligible)
    setView("omittedPaths", limited.omitted)
    setView("paths", reconcile(paths, { key: "id" }))''',
)
replace(
    map_path,
    'const positions = view.positions.toSorted((a, b) => a.rank - b.rank || a.y - b.y || a.id.localeCompare(b.id))',
    'const positions = view.positions.toSorted((a, b) => a.rank - b.rank || a.y - b.y || compareExplorerIdentity(a.id, b.id))',
)

layout_path = "packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-layout.ts"
replace(
    layout_path,
    'type Point = { x: number; y: number }\n',
    '''type Point = { x: number; y: number }

function compareExplorerIdentity(a: string, b: string) {
  const locale = a.localeCompare(b)
  return locale || (a < b ? -1 : a > b ? 1 : 0)
}
''',
)
replace(
    layout_path,
    'const nodes = [...new Map(input.map((node) => [node.id, node])).values()].sort((a, b) => a.id.localeCompare(b.id))',
    'const nodes = [...new Map(input.map((node) => [node.id, node])).values()].sort((a, b) => compareExplorerIdentity(a.id, b.id))',
)
replace(
    layout_path,
    '    .map((edge) => [edge.id, edge])).values()].sort((a, b) => a.id.localeCompare(b.id))',
    '    .map((edge) => [edge.id, edge])).values()].sort((a, b) => compareExplorerIdentity(a.id, b.id))',
)
replace(layout_path, 'pending.push(...[...adjacent.get(id)!].sort())', 'pending.push(...[...adjacent.get(id)!].sort(compareExplorerIdentity))')
replace(layout_path, 'groups.push(group.sort())', 'groups.push(group.sort(compareExplorerIdentity))')
replace(
    layout_path,
    'Array.from(outgoing[from]).sort((a, b) => components[a][0].localeCompare(components[b][0])).forEach((to) => {',
    'Array.from(outgoing[from]).sort((a, b) => compareExplorerIdentity(components[a][0], components[b][0])).forEach((to) => {',
)
replace(
    layout_path,
    '    const routed = links.filter((edge) => nodeRanks.get(edge.to)! !== nodeRanks.get(edge.from)! + 1)\n    const arcOrder = new Map(routed.map((edge, index) => [edge.id, index]))',
    '''    const routed = links.filter((edge) => nodeRanks.get(edge.to)! !== nodeRanks.get(edge.from)! + 1)
    const arcOrder = new Map(routed.map((edge, index) => [edge.id, index]))
    const outgoingPorts = new Map(group.map((id) => [id, links.filter((edge) => edge.from === id).map((edge) => edge.id).sort(compareExplorerIdentity)]))
    const incomingPorts = new Map(group.map((id) => [id, links.filter((edge) => edge.to === id).map((edge) => edge.id).sort(compareExplorerIdentity)]))''',
)
replace(
    layout_path,
    'const order = [...column.ids].sort((a, b) => averageParent(a) - averageParent(b) || a.localeCompare(b))',
    'const order = [...column.ids].sort((a, b) => averageParent(a) - averageParent(b) || compareExplorerIdentity(a, b))',
)
replace(
    layout_path,
    '''    const curves = links.map((edge) => {
      const points = routeExplorerEdge(placed.get(edge.from)!, placed.get(edge.to)!, cards, arcOrder.get(edge.id) ?? 0)
      return { edge, points, bounds: curveBounds(points) }
    })''',
    '''    const curves = links.map((edge) => {
      const from = placed.get(edge.from)!
      const to = placed.get(edge.to)!
      const adjacentRanks = to.rank === from.rank + 1
      const startOffset = edgePortOffset(from.height, outgoingPorts.get(edge.from) ?? [], edge.id, adjacentRanks)
      const endOffset = edgePortOffset(to.height, incomingPorts.get(edge.to) ?? [], edge.id, adjacentRanks)
      const points = routeExplorerEdge(from, to, cards, arcOrder.get(edge.id) ?? 0, startOffset, endOffset)
      return { edge, points, bounds: curveBounds(points) }
    })''',
)
replace(
    layout_path,
    '    paths: paths.sort((a, b) => a.id.localeCompare(b.id)),',
    '    paths: paths.sort((a, b) => compareExplorerIdentity(a.id, b.id)),',
)
regex_replace(
    layout_path,
    r'''function routeExplorerEdge\(from: ExplorerPosition, to: ExplorerPosition, cards: ExplorerPosition\[\], order: number\): Point\[\] \{.*?\n\}\n\n// A broad quadratic''',
    '''function edgePortOffset(height: number, ids: readonly string[], id: string, adjacent: boolean) {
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

// A broad quadratic''',
)
replace(
    layout_path,
    'const adjacent = new Map(ids.map((id) => [id, edges.filter((edge) => edge.from === id).map((edge) => edge.to).sort()]))',
    'const adjacent = new Map(ids.map((id) => [id, edges.filter((edge) => edge.from === id).map((edge) => edge.to).sort(compareExplorerIdentity)]))',
)
replace(layout_path, 'components.push(component.sort())', 'components.push(component.sort(compareExplorerIdentity))')
replace(
    layout_path,
    'return components.sort((a, b) => a[0].localeCompare(b[0]))',
    'return components.sort((a, b) => compareExplorerIdentity(a[0], b[0]))',
)

layout_test = "packages/app-shell/src/orchestra/chapters/atlas/v2/exploration-layout.test.ts"
replace(
    layout_test,
    '  test("long forward connections arc above measured tall cards and keep their direction", () => {',
    '''  test("reciprocal long dependencies use distinct lanes even when obstacle clearance dominates", () => {
    const links = [
      dependency("a", "b"), dependency("b", "c"), dependency("c", "a"),
      dependency("a", "c"),
    ]
    const layout = layoutExplorerNodes(nodes(["a", "b", "c"]), links, new Map([["a", 112], ["b", 332], ["c", 112]]))
    const forward = layout.paths.find((edge) => edge.id === "a->c")!
    const reverse = layout.paths.find((edge) => edge.id === "c->a")!
    const forwardMiddle = pointAt(pathSegments(forward.path)[0], 0.5)
    const reverseMiddle = pointAt(pathSegments(reverse.path)[0], 0.5)
    expect(Math.hypot(forwardMiddle.x - reverseMiddle.x, forwardMiddle.y - reverseMiddle.y)).toBeGreaterThanOrEqual(8)
    expectRouteGeometry(layout)
    expectParabolicArc(forward.path)
    expectParabolicArc(reverse.path)
  })

  test("fan-in and fan-out use distinct measured ports", () => {
    const sources = Array.from({ length: 9 }, (_, index) => `source-${index}`)
    const targets = Array.from({ length: 8 }, (_, index) => `target-${index}`)
    const links = sources.flatMap((from) => targets.map((to) => dependency(from, to)))
    const layout = layoutExplorerNodes(nodes([...sources, ...targets]), links)
    const sinkPorts = layout.paths.filter((edge) => edge.to === targets[0]).map((edge) => edge.end.y)
    const sourcePorts = layout.paths.filter((edge) => edge.from === sources[0]).map((edge) => edge.start.y)
    expect(new Set(sinkPorts).size).toBe(sources.length)
    expect(new Set(sourcePorts).size).toBe(targets.length)
    expectRouteGeometry(layout)
  })

  test("distinct Unicode identities retain a strict layout order under permutation", () => {
    const composed = "é.ts"
    const decomposed = "e\\u0301.ts"
    expect(composed.localeCompare(decomposed)).toBe(0)
    const forward = layoutExplorerNodes(nodes([composed, decomposed, "z.ts"]), [])
    const reverse = layoutExplorerNodes(nodes(["z.ts", decomposed, composed]), [])
    expect(reverse).toEqual(forward)
    expect(forward.positions.map((node) => node.id)).toEqual([decomposed, composed, "z.ts"])
  })

  test("long forward connections arc above measured tall cards and keep their direction", () => {''',
)
replace(
    layout_test,
    '''    } else if (adjacent) {
      expectPoint(edge.start, { x: from.x + from.width, y: from.y + from.height / 2 })
      expectPoint(edge.end, { x: to.x, y: to.y + to.height / 2 })
      expect(first[1].x).toBeGreaterThan(first[0].x)
      expect(first[1].y).toBe(first[0].y)
      expect(last.at(-1)!.x).toBeGreaterThan(last.at(-2)!.x)
      expect(last.at(-1)!.y).toBe(last.at(-2)!.y)
    } else {
      const forward = to.x > from.x
      expectPoint(edge.start, { x: from.x + (forward ? from.width : 0), y: from.y + 24 })
      expectPoint(edge.end, { x: to.x + (forward ? 0 : to.width), y: to.y + 24 })
      expect(first[1].y).toBeLessThan(first[0].y)
      expect(last.at(-1)!.y).toBeGreaterThan(last.at(-2)!.y)
    }''',
    '''    } else if (adjacent) {
      expect(edge.start.x).toBeCloseTo(from.x + from.width, 8)
      expect(edge.end.x).toBeCloseTo(to.x, 8)
      expect(edge.start.y).toBeGreaterThanOrEqual(from.y)
      expect(edge.start.y).toBeLessThanOrEqual(from.y + from.height)
      expect(edge.end.y).toBeGreaterThanOrEqual(to.y)
      expect(edge.end.y).toBeLessThanOrEqual(to.y + to.height)
      expect(first[1].x).toBeGreaterThan(first[0].x)
      expect(first[1].y).toBe(first[0].y)
      expect(last.at(-1)!.x).toBeGreaterThan(last.at(-2)!.x)
      expect(last.at(-1)!.y).toBe(last.at(-2)!.y)
    } else {
      const forward = to.x > from.x
      expect(edge.start.x).toBeCloseTo(from.x + (forward ? from.width : 0), 8)
      expect(edge.end.x).toBeCloseTo(to.x + (forward ? 0 : to.width), 8)
      expect(edge.start.y).toBeGreaterThanOrEqual(from.y)
      expect(edge.start.y).toBeLessThanOrEqual(from.y + from.height)
      expect(edge.end.y).toBeGreaterThanOrEqual(to.y)
      expect(edge.end.y).toBeLessThanOrEqual(to.y + to.height)
      expect(first[1].y).toBeLessThan(first[0].y)
      expect(last.at(-1)!.y).toBeGreaterThan(last.at(-2)!.y)
    }''',
)

explorer_path = "packages/app-shell/src/orchestra/chapters/atlas/v2/explorer.tsx"
replace(
    explorer_path,
    'import { explorerWireStyle } from "./exploration-wire"',
    'import { allocateExplorerWireStyles, explorerWireStyle } from "./exploration-wire"',
)
replace(
    explorer_path,
    '  const wireOrigins = createMemo(() => new Set(relations().filter((edge) => edge.relation === "depends-on").map((edge) => edge.from)))\n  const selectedEdge',
    '  const wireOrigins = createMemo(() => new Set(relations().filter((edge) => edge.relation === "depends-on").map((edge) => edge.from)))\n  const wireStyles = createMemo(() => allocateExplorerWireStyles([...wireOrigins()]))\n  const selectedEdge',
)
replace(
    explorer_path,
    '                            origin={wireOrigins().has(item.id)}\n                            ports={nodePorts().get(item.id)}',
    '                            origin={wireOrigins().has(item.id)}\n                            wireStyle={wireStyles().get(item.id)}\n                            ports={nodePorts().get(item.id)}',
)
replace(
    explorer_path,
    'const signature = createMemo(() => explorerWireStyle(edge.from))',
    'const signature = createMemo(() => wireStyles().get(edge.from) ?? explorerWireStyle(edge.from))',
)
replace(
    explorer_path,
    '                              data-wire-pattern={signature().pattern}\n                              data-selected',
    '                              data-wire-pattern={signature().pattern}\n                              data-wire-collision={signature().collision ? "true" : undefined}\n                              data-selected',
)
replace(
    explorer_path,
    '''                        <div><dt>{language.t("orchestra.atlas.v2.dependencies")}</dt><dd>{props.dependencies.length}</dd></div>
                      </dl>''',
    '''                        <div><dt>{language.t("orchestra.atlas.v2.dependencies")}</dt><dd>{props.dependencies.length}</dd></div>
                        <Show when={presentation() === "map"}>
                          <div>
                            <dt>{language.t("orchestra.atlas.exploration.canvas.connections")}</dt>
                            <dd>{map.view.paths.length}/{map.view.eligiblePaths}</dd>
                          </div>
                        </Show>
                      </dl>''',
)
replace(
    explorer_path,
    '''                      <Show when={projection().omitted > 0}>
                        <p>
                          {language.plural("orchestra.atlas.exploration.relations.omitted", projection().omitted, {
                            n: projection().omitted,
                          })}
                        </p>
                      </Show>''',
    '''                      <Show when={projection().omitted > 0}>
                        <p>
                          {language.plural("orchestra.atlas.exploration.relations.omitted", projection().omitted, {
                            n: projection().omitted,
                          })}
                        </p>
                      </Show>
                      <Show when={map.view.omittedPaths > 0}>
                        <p class="atv-map-wire-omission" role="status">
                          {language.plural("orchestra.atlas.exploration.canvas.connectionsOmitted", map.view.omittedPaths, {
                            n: map.view.omittedPaths,
                          })}
                        </p>
                      </Show>''',
)
replace(
    explorer_path,
    '''                    <span>
                      {language.t("orchestra.atlas.v2.dependencies")} <b>{props.dependencies.length}</b>
                    </span>
                  </span>''',
    '''                    <span>
                      {language.t("orchestra.atlas.v2.dependencies")} <b>{props.dependencies.length}</b>
                    </span>
                    <Show when={presentation() === "map"}>
                      <span
                        class="atv-map-wire-count"
                        data-rendered-wires={map.view.paths.length}
                        data-eligible-wires={map.view.eligiblePaths}
                        data-omitted-wires={map.view.omittedPaths}
                        title={language.t("orchestra.atlas.exploration.canvas.connectionsRendered", {
                          rendered: map.view.paths.length,
                          eligible: map.view.eligiblePaths,
                        })}
                      >
                        {language.t("orchestra.atlas.exploration.canvas.connections")} <b>{map.view.paths.length}/{map.view.eligiblePaths}</b>
                      </span>
                    </Show>
                  </span>''',
)
replace(
    explorer_path,
    '            nativeEdges={props.catalogEdges}\n            selectedId={selectedRelation()}',
    '            nativeEdges={props.catalogEdges}\n            wireStyles={wireStyles()}\n            selectedId={selectedRelation()}',
)

i18n_path = "packages/app-shell/src/i18n/orchestra-chapters/atlas-exploration-v2.ts"
replace(
    i18n_path,
    '  "orchestra.atlas.exploration.canvas.originStyle": "Color and line pattern follow the source object. Arrows point to its dependencies.",',
    '''  "orchestra.atlas.exploration.canvas.originStyle": "Color and line pattern follow the source object. Visible sources receive distinct combinations until the finite palette is exhausted; names and paths remain the identity contract.",
  "orchestra.atlas.exploration.canvas.connections": "Connections",
  "orchestra.atlas.exploration.canvas.connectionsRendered": "{{rendered}} of {{eligible}} eligible connections are drawn on this map page.",
  "orchestra.atlas.exploration.canvas.connectionsOmitted.one": "{{n}} eligible connection remains available in Relationships but is not drawn on this map page.",
  "orchestra.atlas.exploration.canvas.connectionsOmitted.other": "{{n}} eligible connections remain available in Relationships but are not drawn on this map page.",''',
)
replace(
    i18n_path,
    '  "orchestra.atlas.exploration.canvas.originStyle": "A cor e o padrão da linha seguem o objeto de origem. As setas apontam para suas dependências.",',
    '''  "orchestra.atlas.exploration.canvas.originStyle": "A cor e o padrão seguem o objeto de origem. As origens visíveis recebem combinações distintas até a paleta finita se esgotar; nomes e caminhos continuam sendo o contrato de identidade.",
  "orchestra.atlas.exploration.canvas.connections": "Conexões",
  "orchestra.atlas.exploration.canvas.connectionsRendered": "{{rendered}} de {{eligible}} conexões elegíveis estão desenhadas nesta página do mapa.",
  "orchestra.atlas.exploration.canvas.connectionsOmitted.one": "{{n}} conexão elegível continua disponível em Relações, mas não está desenhada nesta página do mapa.",
  "orchestra.atlas.exploration.canvas.connectionsOmitted.other": "{{n}} conexões elegíveis continuam disponíveis em Relações, mas não estão desenhadas nesta página do mapa.",''',
)

css_path = "packages/app-shell/src/orchestra/chapters/atlas/v2/explorer-map.css"
replace(
    css_path,
    '''.atv-explorer[data-presentation="map"] .atv-connectors .atv-relation-line.selected,
.atv-explorer[data-presentation="map"] .atv-connectors g:is(:hover, :focus-visible) .atv-relation-line {
  stroke: var(--atmap-origin-stroke, var(--atmap-wire));
  stroke-width: var(--atmap-wire-active-width);
}''',
    '''.atv-explorer[data-presentation="map"] .atv-connectors .atv-relation-line.selected,
.atv-explorer[data-presentation="map"] .atv-connectors g:is(:hover, :focus-visible) .atv-relation-line {
  stroke: var(--atmap-origin-stroke, var(--atmap-wire));
  stroke-width: var(--atmap-wire-active-width);
}
.atv-explorer[data-presentation="map"] .atv-connectors:has(g[data-selected="true"]) g:not([data-selected="true"]) .atv-relation-line {
  opacity: 0.18;
}
.atv-explorer[data-presentation="map"] .atv-connectors:has(g:hover) g:not(:hover):not([data-selected="true"]) .atv-relation-line {
  opacity: 0.3;
}
.atv-explorer[data-presentation="map"] .atv-connectors g[data-selected="true"] .atv-relation-line,
.atv-explorer[data-presentation="map"] .atv-connectors g:hover .atv-relation-line {
  opacity: 1;
}''',
)
replace(
    css_path,
    '''.atv-explorer .atv-map-counts b {
  font-weight: 600;
}''',
    '''.atv-explorer .atv-map-counts b {
  font-weight: 600;
}
.atv-explorer .atv-map-wire-count {
  padding-inline-start: var(--atmap-inline);
  border-inline-start: var(--atmap-line) solid var(--mx-line);
}
.atv-explorer .atv-map-wire-omission {
  padding: var(--atmap-inline);
  border: var(--atmap-line) solid var(--mx-line);
  border-radius: var(--orchestra-radius-sm);
  background: color-mix(in srgb, var(--mx-warm) 7%, var(--mx-modal));
}''',
)

guide_path = "docs/guides/atlas-exploration.md"
replace(
    guide_path,
    'A source object keeps the same color and line pattern across its outgoing dependencies. Its card and the Relationships panel show a small sample of that style. The arrow points to the dependency; selecting a line keeps its source style and strengthens its outline. These visual cues use a finite set of styles, so use the object names and paths to identify an exact relationship. The Map guide explains the direction and source styling.',
    'A source object keeps the same color and line pattern across its outgoing dependencies. The current projection allocates every available combination before reusing one, and the allocation stays stable while that projected source set is unchanged. Its card and the Relationships panel show a small sample of that style. The arrow points to the dependency; selecting a line keeps its source style, strengthens its outline and quiets unrelated wires. These visual cues remain finite, so use object names and paths to identify an exact relationship. The Map guide explains direction, source styling and the rendered/eligible connection count.',
)
replace(
    guide_path,
    '**Fit graph** changes only the camera. It keeps the current pages, detail level and selection. Ordinary fact updates do not request a camera reset.',
    '**Fit graph** changes only the camera. It keeps the current pages, detail level and selection. Ordinary fact updates do not request a camera reset. The footer reports drawn connections against all eligible connections on the current object pages. When the drawing budget is exceeded, every omitted relationship remains available by exact identity in **Relationships**, and selecting one gives it priority in the rendered set.',
)

e2e_path = "packages/app-shell/e2e/orchestra/atlas-v2-map-signatures.spec.ts"
replace(e2e_path, '// Eight origins exercise the palette without copying the product\'s ID hash.', '// Twelve origins exhaust the finite palette without copying the product\'s ID hash.')
replace(e2e_path, 'const origins = Array.from({ length: 8 },', 'const origins = Array.from({ length: 12 },')
replace(e2e_path, ' Eight declared synthetic source files depend on sink-a; source-0 also depends on sink-b.', ' Twelve declared synthetic source files depend on sink-a; source-0 also depends on sink-b, and source-0/source-1/source-2 form a reciprocal cycle.')
replace(
    e2e_path,
    '''const edges = [...origins.map((from) => ({ from, to: targets[0] })), { from: origins[0], to: targets[1] }]
  .map((edge) => ({ ...edge, relation: "depends-on" as const, source: "code-index" as const }))''',
    '''const edges = [
  ...origins.map((from) => ({ from, to: targets[0] })),
  { from: origins[0], to: targets[1] },
  { from: origins[0], to: origins[1] },
  { from: origins[1], to: origins[2] },
  { from: origins[2], to: origins[0] },
  { from: origins[0], to: origins[2] },
].map((edge) => ({ ...edge, relation: "depends-on" as const, source: "code-index" as const }))''',
)
replace(
    e2e_path,
    '''      expect(new Set(initial.map((edge) => edge.stroke)).size, "Three tone labels must produce three distinct visible paints").toBe(3)
      expect(new Set(initial.map((edge) => edge.dash)).size, "Origins have more than one visible stroke pattern").toBeGreaterThan(1)''',
    '''      expect(new Set(initial.map((edge) => edge.stroke)).size, "Three tone labels must produce three distinct visible paints").toBe(3)
      const originStyles = new Map(initial.map((edge) => [edge.origin, `${edge.tone}:${edge.pattern}`]))
      expect(originStyles.size).toBe(origins.length)
      expect(new Set(originStyles.values()).size, "Every finite visual slot is used before reuse").toBe(origins.length)
      expect(initial.every((edge) => !edge.collision)).toBe(true)
      const forward = initial.find((edge) => edge.id === JSON.stringify(["depends-on", origins[0], origins[2]]))!
      const reverse = initial.find((edge) => edge.id === JSON.stringify(["depends-on", origins[2], origins[0]]))!
      expect(Math.hypot(forward.middle.x - reverse.middle.x, forward.middle.y - reverse.middle.y)).toBeGreaterThanOrEqual(8)''',
)
replace(
    e2e_path,
    '''        id: group.dataset.relationId!, origin: group.dataset.wireOrigin, tone: group.dataset.wireTone, pattern: group.dataset.wirePattern,
        stroke: style.stroke, dash: style.strokeDasharray, hovered: group.matches(":hover"),''',
    '''        id: group.dataset.relationId!, origin: group.dataset.wireOrigin, tone: group.dataset.wireTone, pattern: group.dataset.wirePattern,
        collision: group.dataset.wireCollision === "true",
        middle: (() => {
          const point = line.getPointAtLength(line.getTotalLength() / 2)
          const screen = new DOMPoint(point.x, point.y).matrixTransform(line.getScreenCTM()!)
          return { x: screen.x, y: screen.y }
        })(),
        stroke: style.stroke, dash: style.strokeDasharray, hovered: group.matches(":hover"),''',
)

print("Atlas cold-review fixes applied.")
