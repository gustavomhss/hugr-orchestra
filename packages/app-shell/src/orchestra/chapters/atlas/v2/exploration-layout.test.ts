import { describe, expect, test } from "bun:test"
import { fitExplorerView, layoutExplorerNodes, readingExplorerView, zoomExplorerAt } from "./exploration-layout"
import type { ExplorerLayoutEdge, ExplorerLayoutNode, ExplorerPosition } from "./exploration-layout"

const nodes = (ids: string[]): ExplorerLayoutNode[] => ids.map((id) => ({ id, lane: "inside" }))
const dependency = (from: string, to: string): ExplorerLayoutEdge => ({ id: `${from}->${to}`, from, to, relation: "depends-on" })

function overlaps(a: ExplorerPosition, b: ExplorerPosition) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

describe("Atlas dependency canvas layout", () => {
  test("dependency direction determines the columns independently of input order", () => {
    const layout = layoutExplorerNodes(nodes(["view", "server", "model"]), [dependency("server", "model"), dependency("model", "view")])
    const byId = new Map(layout.positions.map((node) => [node.id, node]))
    expect(byId.get("server")!.x + byId.get("server")!.width).toBeLessThan(byId.get("model")!.x)
    expect(byId.get("model")!.x + byId.get("model")!.width).toBeLessThan(byId.get("view")!.x)
    expect(layout.paths.map((edge) => edge.id).sort()).toEqual(["model->view", "server->model"])
    expect(layoutExplorerNodes(nodes(["model", "server", "view"]), [dependency("model", "view"), dependency("server", "model")])).toEqual(layout)
  })

  test("a cycle terminates and keeps real backward connections in reserved return space", () => {
    const links = [dependency("a", "b"), dependency("b", "c"), dependency("c", "a"), dependency("c", "tail")]
    const layout = layoutExplorerNodes(nodes(["tail", "c", "b", "a"]), links)
    expect(layout.positions).toHaveLength(4)
    expect(layout.paths).toHaveLength(4)
    expect(new Set(layout.positions.map((node) => `${node.x},${node.y}`)).size).toBe(4)
    const returning = layout.paths.find((edge) => edge.id === "c->a")!
    expect(returning.returning).toBe(true)
    expectRouteGeometry(layout)
    expectParabolicArc(returning.path)
    expect(layoutExplorerNodes(nodes(["a", "tail", "c", "b"]), links.toReversed())).toEqual(layout)
  })

  test("measured tall cards do not overlap across branches and all rectangles remain in world bounds", () => {
    const layout = layoutExplorerNodes(nodes(["source", "a", "b", "sink"]), [dependency("source", "a"), dependency("source", "b"), dependency("a", "sink"), dependency("b", "sink")], new Map([["a", 284], ["b", 88], ["source", 146], ["sink", 180]]))
    for (const node of layout.positions) {
      expect(node.x).toBeGreaterThanOrEqual(0)
      expect(node.y).toBeGreaterThanOrEqual(0)
      expect(node.x + node.width).toBeLessThanOrEqual(layout.width)
      expect(node.y + node.height).toBeLessThanOrEqual(layout.height)
      for (const other of layout.positions) if (node.id !== other.id) expect(overlaps(node, other)).toBe(false)
    }
    const a = layout.positions.find((node) => node.id === "a")!
    const b = layout.positions.find((node) => node.id === "b")!
    expect(a.height).toBe(284)
    expect(b.y - a.y - a.height).toBeGreaterThanOrEqual(48)
  })

  test("disconnected objects have a separate region without invented containment wires", () => {
    const layout = layoutExplorerNodes(nodes(["a", "b", "loose", "directory"]), [dependency("a", "b"), { id: "contains", from: "directory", to: "loose", relation: "contains" }, dependency("missing", "a")])
    expect(layout.paths.map((edge) => edge.id)).toEqual(["a->b"])
    expect(layout.positions.filter((node) => node.component === "disconnected").map((node) => node.id)).toEqual(["directory", "loose"])
    const connectedBottom = Math.max(...layout.positions.filter((node) => node.component !== "disconnected").map((node) => node.y + node.height))
    expect(Math.min(...layout.positions.filter((node) => node.component === "disconnected").map((node) => node.y))).toBeGreaterThan(connectedBottom)
  })

  test("reciprocal long dependencies use distinct lanes even when obstacle clearance dominates", () => {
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
    const decomposed = "e\u0301.ts"
    expect(composed.localeCompare(decomposed)).toBe(0)
    const forward = layoutExplorerNodes(nodes([composed, decomposed, "z.ts"]), [])
    const reverse = layoutExplorerNodes(nodes(["z.ts", decomposed, composed]), [])
    expect(reverse).toEqual(forward)
    expect(forward.positions.map((node) => node.id)).toEqual([decomposed, composed, "z.ts"])
  })

  test("long forward connections arc above measured tall cards and keep their direction", () => {
    const layout = layoutExplorerNodes(nodes(["a", "b", "c"]), [dependency("a", "b"), dependency("b", "c"), dependency("a", "c")], new Map([["b", 332]]))
    const chain = layoutExplorerNodes(nodes(["a", "b", "c"]), [dependency("a", "b"), dependency("b", "c")], new Map([["b", 332]]))
    expect(layout.positions.map((node) => [node.id, node.x, node.rank, node.width, node.height])).toEqual(chain.positions.map((node) => [node.id, node.x, node.rank, node.width, node.height]))
    const path = layout.paths.find((edge) => edge.id === "a->c")!
    expect(path.returning).toBe(false)
    expect(layout.positions.find((node) => node.id === "b")!.height).toBe(332)
    expectRouteGeometry(layout)
    expectParabolicArc(path.path)
    const samples = sampleSegments(pathSegments(path.path))
    expect(Math.min(...samples.map((point) => point.y))).toBeCloseTo(layout.regions[0].y, 1)
    // A control point is not a rendered point: the world follows the real arch
    // instead of creating empty headroom for its off-canvas control polygon.
    expect(pathSegments(path.path).flat().some((point) => point.y < layout.regions[0].y)).toBe(true)
  })

  test("an empty graph and an isolated self-dependency both have finite geometry", () => {
    expect(layoutExplorerNodes([], []).positions).toEqual([])
    const layout = layoutExplorerNodes(nodes(["self"]), [dependency("self", "self")])
    expect(layout.positions).toHaveLength(1)
    expect(layout.paths[0].returning).toBe(true)
    expect(layout.paths[0].path).not.toMatch(/NaN|Infinity/)
    expectRouteGeometry(layout)
    expectLoopGeometry(layout.paths[0].path, layout.positions[0])
  })

  test("separate cyclic regions contain their complete return curves and leave unrelated objects clear", () => {
    const layout = layoutExplorerNodes(nodes(["a", "b", "c", "x", "y", "loose"]), [
      dependency("a", "b"), dependency("b", "c"), dependency("c", "a"), dependency("x", "y"), dependency("y", "x"),
    ], new Map([["b", 348], ["x", 216]]))
    expect(layout.regions).toHaveLength(3)
    expectRouteGeometry(layout)
    for (const path of layout.paths.filter((edge) => edge.returning)) expectParabolicArc(path.path)
  })

  test("upper side ports leave stacked endpoint columns outside the entire arc", () => {
    const branches = ["branch-0", "branch-1", "branch-2"]
    const tails = ["tail-0", "tail-1", "tail-2"]
    const links = [
      ...branches.map((id) => dependency("root", id)), ...branches.map((id) => dependency(id, "join")),
      ...tails.map((id) => dependency("join", id)), dependency("branch-1", "tail-1"), dependency("branch-1", "branch-1"),
    ]
    const heights = new Map([["branch-0", 260], ["branch-1", 144], ["branch-2", 260], ["tail-0", 180], ["tail-1", 160], ["tail-2", 288], ["join", 352]])
    const layout = layoutExplorerNodes(nodes(["root", "join", ...branches, ...tails]), links, heights)
    const from = layout.positions.find((node) => node.id === "branch-1")!
    const to = layout.positions.find((node) => node.id === "tail-1")!
    for (const endpoint of [from, to]) {
      expect(layout.positions.some((node) => node.x === endpoint.x && node.y < endpoint.y)).toBe(true)
      expect(layout.positions.some((node) => node.x === endpoint.x && node.y > endpoint.y)).toBe(true)
    }
    expectRouteGeometry(layout)
    expectParabolicArc(layout.paths.find((edge) => edge.id === "branch-1->tail-1")!.path)
    expectLoopGeometry(layout.paths.find((edge) => edge.id === "branch-1->branch-1")!.path, from)
  })

  test("dense branches retain deterministic obstacle-free long and return curves", () => {
    const branches = Array.from({ length: 68 }, (_, index) => `branch-${String(index).padStart(2, "0")}`)
    const ids = ["root", ...branches, "sink", "tail"]
    const detours = [dependency("root", "tail"), dependency("tail", "sink"), ...[0, 17, 34, 51, 67].map((index) => dependency(branches[index], "tail"))]
    const links = [...branches.map((id) => dependency("root", id)), ...branches.map((id) => dependency(id, "sink")), dependency("sink", "tail"), ...detours]
    const heights = new Map(branches.map((id, index) => [id, 72 + (index % 5) * 32]))
    const layout = layoutExplorerNodes(nodes(ids), links, heights)
    expect(layout.paths).toHaveLength(links.length)
    expectRouteGeometry(layout, detours.map((edge) => edge.id))
    for (const edge of detours) expectParabolicArc(layout.paths.find((path) => path.id === edge.id)!.path)
    expect(layoutExplorerNodes(nodes(ids.toReversed()), links.toReversed(), new Map([...heights].toReversed()))).toEqual(layout)
  })

  test("a dense star uses several sides around its hub and improves readable overview", () => {
    const leaves = Array.from({ length: 12 }, (_, index) => `source-${index}`)
    const ids = ["hub", ...leaves]
    const links = leaves.map((leaf) => dependency(leaf, "hub"))
    const layout = layoutExplorerNodes(nodes(ids), links)
    expect(layout.regions[0].entryId).toBe("hub")
    // Previous ranked world: 720 x 2000 for twelve 112px cards.
    const before = Math.min(1280 / 720, 720 / 2000)
    expect(Math.min(1280 / layout.width, 720 / layout.height)).toBeGreaterThan(before * 1.25)
    const hub = layout.positions.find((node) => node.id === "hub")!
    const peripheral = layout.positions.filter((node) => node.id !== hub.id)
    expect(peripheral.filter((node) => node.x + node.width < hub.x)).not.toHaveLength(0)
    expect(peripheral.filter((node) => node.x > hub.x + hub.width && node.y < hub.y + hub.height && node.y + node.height > hub.y)).toHaveLength(0)
    expect(peripheral.filter((node) => node.y + node.height < hub.y)).not.toHaveLength(0)
    expect(peripheral.filter((node) => node.y > hub.y + hub.height)).not.toHaveLength(0)
    expect(layout.regions[0].bands?.map((band) => [band.side, band.direction])).toEqual([
      ["left", "incoming"], ["top", "incoming"], ["bottom", "incoming"],
    ])
    expect(new Set(peripheral.map((node) => node.x)).size).toBeGreaterThan(2)
    expectCompactGeometry(layout, ids, links)
    expect(layoutExplorerNodes(nodes(ids.toReversed()), links.toReversed())).toEqual(layout)
  })

  test("mixed hub directions use semantic bands without exchanging consumers and dependencies", () => {
    const consumers = Array.from({ length: 8 }, (_, index) => `consumer-${index}`)
    const dependencies = Array.from({ length: 8 }, (_, index) => `dependency-${index}`)
    const ids = ["hub", ...consumers, ...dependencies]
    const links = [...consumers.map((id) => dependency(id, "hub")), ...dependencies.map((id) => dependency("hub", id))]
    const layout = layoutExplorerNodes(nodes(ids), links)
    const hub = layout.positions.find((node) => node.id === "hub")!
    for (const node of layout.positions.filter((node) => node.id !== hub.id)) {
      // Diagonal cards belong to the band that owns their actual hub port.
      const edge = layout.paths.find((path) => path.from === node.id || path.to === node.id)!
      const port = edge.from === hub.id ? edge.start : edge.end
      const portSide = Math.abs(port.x - hub.x) < 1e-7 ? "left"
        : Math.abs(port.x - hub.x - hub.width) < 1e-7 ? "right"
        : Math.abs(port.y - hub.y) < 1e-7 ? "top" : "bottom"
      expect(consumers.includes(node.id) ? ["left", "top"] : ["right", "bottom"]).toContain(portSide)
      if (portSide === "left") expect(node.x + node.width).toBeLessThan(hub.x)
      if (portSide === "right") expect(node.x).toBeGreaterThan(hub.x + hub.width)
      if (portSide === "top") expect(node.y + node.height).toBeLessThan(hub.y)
      if (portSide === "bottom") expect(node.y).toBeGreaterThan(hub.y + hub.height)
      expect(layout.regions[0].bands?.find((band) => band.side === portSide)?.direction)
        .toBe(consumers.includes(node.id) ? "incoming" : "outgoing")
    }
    expect(layout.regions[0].entryId).toBe("hub")
    expect(layout.regions[0].bands?.every((band) => band.hubId === "hub")).toBe(true)
    expect(Math.min(1280 / layout.width, 720 / layout.height)).toBeGreaterThanOrEqual(720 / 1360 * 1.1)
    expectCompactGeometry(layout, ids, links)
    expect(layoutExplorerNodes(nodes(ids.toReversed()), links.toReversed())).toEqual(layout)
  })

  test("a dense sink with a reciprocal core keeps every original relationship and spreads peripheral cards", () => {
    const sources = Array.from({ length: 12 }, (_, index) => `source-${index}`)
    const ids = [...sources, "sink-a", "sink-b"]
    const links = [...sources.map((id) => dependency(id, "sink-a")),
      dependency(sources[0], "sink-b"), dependency(sources[0], sources[1]),
      dependency(sources[1], sources[2]), dependency(sources[2], sources[0]), dependency(sources[0], sources[2])]
    const layout = layoutExplorerNodes(nodes(ids), links)
    expect(layout.regions[0].entryId).toBe("sink-a")
    expect(new Set(layout.positions.filter((node) => sources.slice(3).includes(node.id)).map((node) => node.x)).size).toBeGreaterThan(1)
    expectCompactGeometry(layout, ids, links)
    expect(layoutExplorerNodes(nodes(ids.toReversed()), links.toReversed())).toEqual(layout)
    const forward = layout.paths.find((edge) => edge.from === sources[0] && edge.to === sources[2])!
    const reverse = layout.paths.find((edge) => edge.from === sources[2] && edge.to === sources[0])!
    const a = pointAt(pathSegments(forward.path)[0], 0.5)
    const b = pointAt(pathSegments(reverse.path)[0], 0.5)
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(8)
  })

  test("independent dependency components are packed into rows instead of a tall list", () => {
    const ids = Array.from({ length: 12 }, (_, index) => `node-${String(index).padStart(2, "0")}`)
    const links = Array.from({ length: 6 }, (_, index) => dependency(ids[index * 2], ids[index * 2 + 1]))
    const layout = layoutExplorerNodes(nodes(ids), links)
    expect(layout.regions).toHaveLength(6)
    expect(new Set(layout.regions.map((region) => region.x)).size).toBeGreaterThan(1)
    expect(layout.height).toBeLessThan(1000)
    expectCompactGeometry(layout, ids, links)
    expect(layoutExplorerNodes(nodes(ids.toReversed()), links.toReversed())).toEqual(layout)
  })

  test("ordinary reading of a 108-node chain keeps authored typography and begins at the leading edge", () => {
    const ids = Array.from({ length: 108 }, (_, index) => `node-${String(index).padStart(3, "0")}`)
    const layout = layoutExplorerNodes(nodes(ids), ids.slice(1).map((id, index) => dependency(ids[index], id)))
    const region = layout.regions[0]
    const inset = { left: 24, right: 24, top: 100, bottom: 64 }
    const view = readingExplorerView({ x: region.x, y: region.y, w: region.width, h: region.height }, { w: 390, h: 600 }, inset)
    expect(view.k).toBe(1)
    expect(region.x + view.x).toBe(inset.left)
    expect(layout.positions[0].width * view.k).toBe(240)
    expect(region.y + view.y).toBeGreaterThanOrEqual(inset.top)
  })

  test("readable selection is centered only in the available frame without depending on graph size", () => {
    const content = { x: 1872, y: 480, w: 288, h: 240 }
    const inset = { left: 24, right: 24, top: 100, bottom: 64 }
    const view = readingExplorerView(content, { w: 600, h: 600 }, inset)
    expect(view.k).toBe(1)
    expect(view.x + content.x).toBe(156)
    expect(view.y + content.y).toBe(198)
    const narrow = readingExplorerView(content, { w: 260, h: 240 }, inset)
    expect(narrow.k).toBe(1)
    expect(narrow.x + content.x).toBe(inset.left)
    expect(narrow.y + content.y).toBe(inset.top)
  })

  test("explicit Fit includes a 108-node chain in a narrow viewport below 10%", () => {
    const ids = Array.from({ length: 108 }, (_, index) => `node-${String(index).padStart(3, "0")}`)
    const layout = layoutExplorerNodes(nodes(ids), ids.slice(1).map((id, index) => dependency(ids[index], id)))
    const inset = { left: 24, right: 24, top: 100, bottom: 64 }
    const view = fitExplorerView({ x: 0, y: 0, w: layout.width, h: layout.height }, { w: 390, h: 600 }, inset)
    expect(view.k).toBeLessThan(0.1)
    expect(view.x).toBeGreaterThanOrEqual(inset.left - 0.001)
    expect(view.y).toBeGreaterThanOrEqual(inset.top - 0.001)
    expect(view.x + layout.width * view.k).toBeLessThanOrEqual(390 - inset.right + 0.001)
    expect(view.y + layout.height * view.k).toBeLessThanOrEqual(600 - inset.bottom + 0.001)
  })

  test("zooming from a dense overview is continuous and keeps the cursor's world point", () => {
    const view = { k: 0.025, x: -12, y: 40 }
    const next = zoomExplorerAt(view, 1.2, 210, 180)
    expect(next.k).toBeCloseTo(0.03)
    expect((210 - next.x) / next.k).toBeCloseTo((210 - view.x) / view.k)
    expect((180 - next.y) / next.k).toBeCloseTo((180 - view.y) / view.k)
    expect(zoomExplorerAt(view, 0.001, 210, 180).k).toBe(0.001)
    expect(zoomExplorerAt(view, 1000, 210, 180).k).toBe(2)
  })
})

type Point = { x: number; y: number }

// Interpret the emitted SVG independently of the router. These helpers also
// understand lines/quadratics so geometry assertions do not pin command spelling.
function pathSegments(path: string) {
  const commands = [...path.matchAll(/([MLQC])([^MLQC]*)/g)]
  const coordinates = (command: RegExpMatchArray) => {
    const values = [...command[2].matchAll(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)].map((match) => Number(match[0]))
    return Array.from({ length: values.length / 2 }, (_, index) => ({ x: values[index * 2], y: values[index * 2 + 1] }))
  }
  if (commands[0]?.[1] !== "M") throw new Error("Expected an SVG move before its segments")
  let previous = coordinates(commands[0])[0]
  return commands.slice(1).map((command) => {
    const points = [previous, ...coordinates(command)]
    const expected = command[1] === "C" ? 4 : command[1] === "Q" ? 3 : 2
    if (points.length !== expected) throw new Error(`Invalid SVG ${command[1]} segment`)
    previous = points.at(-1)!
    return points
  })
}

function pointAt(points: Point[], t: number): Point {
  if (points.length === 1) return points[0]
  return pointAt(points.slice(1).map((point, index) => ({
    x: points[index].x * (1 - t) + point.x * t,
    y: points[index].y * (1 - t) + point.y * t,
  })), t)
}

function sampleSegments(segments: Point[][]) {
  return segments.flatMap((points) => {
    // A Bézier derivative is bounded by degree times its longest control edge.
    // The step therefore stays at most four world units even on a tall return.
    const speed = (points.length - 1) * Math.max(...points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y)))
    const steps = Math.max(1, Math.ceil(speed / 4))
    return Array.from({ length: steps + 1 }, (_, index) => pointAt(points, index / steps))
  })
}

function expectRouteGeometry(layout: ReturnType<typeof layoutExplorerNodes>, ids?: string[]) {
  const violations = new Set<string>()
  for (const edge of layout.paths.filter((path) => !ids || ids.includes(path.id))) {
    const from = layout.positions.find((node) => node.id === edge.from)!
    const to = layout.positions.find((node) => node.id === edge.to)!
    const region = layout.regions.find((item) => item.id === from.component)!
    const segments = pathSegments(edge.path)
    const first = segments[0]
    const last = segments.at(-1)!
    expect(first[0]).toEqual(edge.start)
    expect(last.at(-1)).toEqual(edge.end)
    const adjacent = to.rank === from.rank + 1
    if (from.id === to.id) {
      expectPoint(edge.start, { x: from.x + from.width, y: from.y + 24 })
      expectPoint(edge.end, { x: from.x + from.width, y: from.y + from.height - 24 })
    } else if (adjacent) {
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
    }
    for (const point of segments.flat()) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) violations.add(`${edge.id}: non-finite control`)
    }
    for (const point of sampleSegments(segments)) {
      if (point.x < -1e-7 || point.x > layout.width + 1e-7 || point.y < -1e-7 || point.y > layout.height + 1e-7) violations.add(`${edge.id}: curve outside world`)
      if (point.x < region.x - 1e-7 || point.x > region.x + region.width + 1e-7 || point.y < region.y - 1e-7 || point.y > region.y + region.height + 1e-7) violations.add(`${edge.id}: curve outside connected region`)
      for (const node of layout.positions) {
        // Endpoint cards participate too: only the exact boundary contact is
        // allowed, so a port that curls through its own card cannot pass.
        if (point.x > node.x + 1e-7 && point.x < node.x + node.width - 1e-7 && point.y > node.y + 1e-7 && point.y < node.y + node.height - 1e-7)
          violations.add(`${edge.id}: crosses ${node.id}`)
        const left = Math.min(edge.start.x, edge.end.x)
        const right = Math.max(edge.start.x, edge.end.x)
        if (!adjacent && node.id !== edge.from && node.id !== edge.to && node.x < right && node.x + node.width > left &&
          Math.hypot(Math.max(node.x - point.x, 0, point.x - node.x - node.width), Math.max(node.y - point.y, 0, point.y - node.y - node.height)) < 24 - 1e-7)
          violations.add(`${edge.id}: curve lacks clearance from ${node.id}`)
      }
    }
  }
  expect([...violations]).toEqual([])
}

function expectPoint(actual: Point, expected: Point) {
  expect(actual.x).toBeCloseTo(expected.x, 8)
  expect(actual.y).toBeCloseTo(expected.y, 8)
}

function expectParabolicArc(path: string) {
  const segments = pathSegments(path)
  const start = segments[0][0]
  const end = segments.at(-1)!.at(-1)!
  const span = end.x - start.x
  const direction = Math.sign(span)
  expect(direction).not.toBe(0)
  for (const points of segments) {
    const derivative = points.slice(1).map((point, index) => ({
      x: (point.x - points[index].x) * (points.length - 1), y: (point.y - points[index].y) * (points.length - 1),
    }))
    for (const t of [0, 0.125, 0.25, 0.5, 0.75, 0.875, 1]) {
      // A tiny rounded corner followed by a vertical flank fails here even if
      // it was serialized as a sequence of smooth cubic commands.
      expect(pointAt(derivative, t).x * direction).toBeGreaterThan(1e-7)
    }
  }
  const atX = (fraction: number) => {
    const x = start.x + span * fraction
    const points = segments.find((points) => (x - points[0].x) * direction >= 0 && (points.at(-1)!.x - x) * direction >= 0)!
    let lower = 0
    let upper = 1
    for (let index = 0; index < 48; index++) {
      const t = (lower + upper) / 2
      if ((pointAt(points, t).x - x) * direction < 0) lower = t
      else upper = t
    }
    return pointAt(points, (lower + upper) / 2)
  }
  const rise = (start.y + end.y) / 2 - atX(0.5).y
  expect(rise).toBeGreaterThanOrEqual(64 - 1e-7)
  // Compare the complete profile with a parabola in x, not command counts or
  // snapshots. A curved roof with near-vertical legs does not satisfy this.
  for (const fraction of [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) {
    expect(atX(fraction).y).toBeCloseTo(start.y + (end.y - start.y) * fraction - 4 * rise * fraction * (1 - fraction), 5)
  }
}

function expectLoopGeometry(path: string, node: ExplorerPosition) {
  const samples = sampleSegments(pathSegments(path))
  expect(Math.min(...samples.map((point) => point.x))).toBeCloseTo(node.x + node.width, 8)
  expect(Math.max(...samples.map((point) => point.x))).toBeGreaterThan(node.x + node.width + 32)
  expect(Math.max(...samples.map((point) => point.x))).toBeLessThanOrEqual(node.x + node.width + 112 - 24)
  expect(Math.min(...samples.map((point) => point.y))).toBeGreaterThanOrEqual(node.y)
  expect(Math.max(...samples.map((point) => point.y))).toBeLessThanOrEqual(node.y + node.height)
}

function expectCompactGeometry(layout: ReturnType<typeof layoutExplorerNodes>, ids: string[], links: ExplorerLayoutEdge[]) {
  expect(layout.positions.map((node) => node.id).sort()).toEqual([...ids].sort())
  expect(layout.paths.map((edge) => edge.id).sort()).toEqual(links.map((edge) => edge.id).sort())
  const violations = new Set<string>()
  const boundary = (point: Point, node: ExplorerPosition) =>
    point.x >= node.x - 1e-7 && point.x <= node.x + node.width + 1e-7 &&
    point.y >= node.y - 1e-7 && point.y <= node.y + node.height + 1e-7 &&
    [point.x - node.x, point.x - node.x - node.width, point.y - node.y, point.y - node.y - node.height].some((value) => Math.abs(value) < 1e-7)
  for (const node of layout.positions) {
    if (node.x < 0 || node.y < 0 || node.x + node.width > layout.width || node.y + node.height > layout.height)
      violations.add(`${node.id}: card outside world`)
    for (const other of layout.positions) if (node.id !== other.id && overlaps(node, other)) violations.add(`${node.id}: overlaps ${other.id}`)
  }
  for (const edge of layout.paths) {
    const source = layout.positions.find((node) => node.id === edge.from)!
    const target = layout.positions.find((node) => node.id === edge.to)!
    const region = layout.regions.find((item) => item.id === source.component)!
    const segments = pathSegments(edge.path)
    expect(segments[0][0]).toEqual(edge.start)
    expect(segments.at(-1)!.at(-1)).toEqual(edge.end)
    expect(boundary(edge.start, source)).toBe(true)
    expect(boundary(edge.end, target)).toBe(true)
    for (const point of sampleSegments(segments)) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y) ||
        point.x < region.x - 1e-7 || point.x > region.x + region.width + 1e-7 ||
        point.y < region.y - 1e-7 || point.y > region.y + region.height + 1e-7) violations.add(`${edge.id}: outside region`)
      for (const node of layout.positions) {
        if (point.x > node.x + 1e-7 && point.x < node.x + node.width - 1e-7 &&
          point.y > node.y + 1e-7 && point.y < node.y + node.height - 1e-7) violations.add(`${edge.id}: crosses ${node.id}`)
      }
    }
  }
  expect([...violations]).toEqual([])
}
