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
    const from = layout.positions.find((node) => node.id === "c")!
    const to = layout.positions.find((node) => node.id === "a")!
    expect(returning.returning).toBe(true)
    expect(returning.path.startsWith(`M${from.x + from.width} ${from.y + from.height / 2}`)).toBe(true)
    expect(returning.path.endsWith(`L${to.x} ${to.y + to.height / 2}`)).toBe(true)
    const coordinates = [...returning.path.matchAll(/(?:M|L|Q)(-?[\d.]+) (-?[\d.]+)/g)].map((match) => ({ x: Number(match[1]), y: Number(match[2]) }))
    expect(Math.min(...coordinates.map((point) => point.y))).toBeLessThan(Math.min(...layout.positions.map((node) => node.y)))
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

  test("long forward connections route above intermediate cards and keep their direction", () => {
    const layout = layoutExplorerNodes(nodes(["a", "b", "c"]), [dependency("a", "b"), dependency("b", "c"), dependency("a", "c")])
    const path = layout.paths.find((edge) => edge.id === "a->c")!
    expect(path.returning).toBe(false)
    expect(path.path).toContain("Q")
    const from = layout.positions.find((node) => node.id === "a")!
    const to = layout.positions.find((node) => node.id === "c")!
    expect(path.path.startsWith(`M${from.x + from.width} ${from.y + from.height / 2}`)).toBe(true)
    expect(path.path.endsWith(`L${to.x} ${to.y + to.height / 2}`)).toBe(true)
  })

  test("an empty graph and an isolated self-dependency both have finite geometry", () => {
    expect(layoutExplorerNodes([], []).positions).toEqual([])
    const layout = layoutExplorerNodes(nodes(["self"]), [dependency("self", "self")])
    expect(layout.positions).toHaveLength(1)
    expect(layout.paths[0].returning).toBe(true)
    expect(layout.paths[0].path).not.toMatch(/NaN|Infinity/)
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
