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
    expectSmoothDetour(returning.path, Math.min(...layout.positions.map((node) => node.y)))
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

  test("long forward connections arc above measured tall cards and keep their direction", () => {
    const layout = layoutExplorerNodes(nodes(["a", "b", "c"]), [dependency("a", "b"), dependency("b", "c"), dependency("a", "c")], new Map([["b", 332]]))
    const path = layout.paths.find((edge) => edge.id === "a->c")!
    expect(path.returning).toBe(false)
    expect(layout.positions.find((node) => node.id === "b")!.height).toBe(332)
    expectRouteGeometry(layout)
    expectSmoothDetour(path.path, Math.min(...layout.positions.map((node) => node.y)))
  })

  test("an empty graph and an isolated self-dependency both have finite geometry", () => {
    expect(layoutExplorerNodes([], []).positions).toEqual([])
    const layout = layoutExplorerNodes(nodes(["self"]), [dependency("self", "self")])
    expect(layout.positions).toHaveLength(1)
    expect(layout.paths[0].returning).toBe(true)
    expect(layout.paths[0].path).not.toMatch(/NaN|Infinity/)
    expectRouteGeometry(layout)
    expectSmoothDetour(layout.paths[0].path, layout.positions[0].y)
  })

  test("separate cyclic regions contain their complete return curves and leave unrelated objects clear", () => {
    const layout = layoutExplorerNodes(nodes(["a", "b", "c", "x", "y", "loose"]), [
      dependency("a", "b"), dependency("b", "c"), dependency("c", "a"), dependency("x", "y"), dependency("y", "x"),
    ], new Map([["b", 348], ["x", 216]]))
    expect(layout.regions).toHaveLength(3)
    expectRouteGeometry(layout)
    for (const path of layout.paths.filter((edge) => edge.returning)) {
      const component = layout.positions.find((node) => node.id === path.from)!.component
      expectSmoothDetour(path.path, Math.min(...layout.positions.filter((node) => node.component === component).map((node) => node.y)))
    }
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
    for (const edge of detours) expectSmoothDetour(layout.paths.find((path) => path.id === edge.id)!.path, Math.min(...layout.positions.map((node) => node.y)))
    expect(layoutExplorerNodes(nodes(ids.toReversed()), links.toReversed(), new Map([...heights].toReversed()))).toEqual(layout)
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
    expect(first[0]).toEqual({ x: from.x + from.width, y: from.y + from.height / 2 })
    expect(last.at(-1)).toEqual({ x: to.x, y: to.y + to.height / 2 })
    expect(first[1].x).toBeGreaterThan(first[0].x)
    expect(first[1].y).toBe(first[0].y)
    expect(last.at(-1)!.x).toBeGreaterThan(last.at(-2)!.x)
    expect(last.at(-1)!.y).toBe(last.at(-2)!.y)
    for (const point of segments.flat()) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) violations.add(`${edge.id}: non-finite control`)
      if (point.x < 0 || point.x > layout.width || point.y < 0 || point.y > layout.height) violations.add(`${edge.id}: control outside world`)
      if (point.x < region.x || point.x > region.x + region.width || point.y < region.y || point.y > region.y + region.height) violations.add(`${edge.id}: control outside connected region`)
      for (const node of layout.positions.filter((node) => node.id !== edge.from && node.id !== edge.to)) {
        if (Math.hypot(Math.max(node.x - point.x, 0, point.x - node.x - node.width), Math.max(node.y - point.y, 0, point.y - node.y - node.height)) < 24)
          violations.add(`${edge.id}: control lacks clearance from ${node.id}`)
      }
    }
    for (const point of sampleSegments(segments)) {
      for (const node of layout.positions) {
        if (node.id === edge.from || node.id === edge.to) continue
        if (point.x > node.x && point.x < node.x + node.width && point.y > node.y && point.y < node.y + node.height)
          violations.add(`${edge.id}: crosses ${node.id}`)
      }
    }
  }
  expect([...violations]).toEqual([])
}

function expectSmoothDetour(path: string, cardTop: number) {
  const segments = pathSegments(path)
  for (let index = 0; index < segments.length - 1; index++) {
    const before = segments[index]
    const after = segments[index + 1]
    const incoming = { x: (before.at(-1)!.x - before.at(-2)!.x) * (before.length - 1), y: (before.at(-1)!.y - before.at(-2)!.y) * (before.length - 1) }
    const outgoing = { x: (after[1].x - after[0].x) * (after.length - 1), y: (after[1].y - after[0].y) * (after.length - 1) }
    expect(Math.hypot(incoming.x, incoming.y)).toBeGreaterThan(0)
    expect(incoming.x).toBeCloseTo(outgoing.x, 8)
    expect(incoming.y).toBeCloseTo(outgoing.y, 8)
  }
  const samples = sampleSegments(segments)
  expect(Math.min(...samples.map((point) => point.y))).toBeLessThanOrEqual(cardTop - 24)
  const left = Math.min(...samples.map((point) => point.x))
  const right = Math.max(...samples.map((point) => point.x))
  const nearest = (x: number) => samples.reduce((best, point) => Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best)
  const middle = nearest((left + right) / 2)
  // Tangency alone would accept a straight bus expressed with cubic commands.
  // Its two flanks must visibly descend from the apex in world coordinates.
  expect(Math.min(nearest(left + (right - left) / 4).y, nearest(left + (right - left) * 3 / 4).y) - middle.y).toBeGreaterThan(8)
}
