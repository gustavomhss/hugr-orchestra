import { expect, test } from "bun:test"
import { projectBoard } from "./board-data"

test("drilling into a territory reveals internal dependencies and keeps cross-area file witnesses", () => {
  const board = projectBoard(
    {
      nodes: [
        { id: "src/ui", kind: "directory", parentId: null },
        { id: "src/core", kind: "directory", parentId: null },
        { id: "view", kind: "file", parentId: "src/ui", territoryIndex: 0 },
        { id: "store", kind: "file", parentId: "src/core", territoryIndex: 0 },
        { id: "other", kind: "file", parentId: "src/core", territoryIndex: 1 },
      ],
      edges: [
        { from: "view", to: "store", relation: "depends-on" },
        { from: "store", to: "other", relation: "depends-on" },
      ],
    },
    [
      { name: "App", owner: "team" },
      { name: "External", owner: "other" },
    ],
  )
  expect(board.ordered.map((g) => g.name)).toEqual(["App", "External"])
  expect(board.parts.get("territory:App")?.map((p) => p.name)).toEqual(["core", "ui"])
  expect(board.parts.has("territory:External")).toBe(false)
  const core = board.detail.get("store")!
  const links = board.around(core, false)
  expect(links.incoming.get(board.detail.get("view")!)).toEqual([{ from: "view", to: "store", relation: "depends-on" }])
  expect(links.outgoing.get("territory:External")).toEqual([{ from: "store", to: "other", relation: "depends-on" }])
  expect(board.groups.get(core)?.files).toEqual(["store"])
  expect(board.around("territory:App", false).incoming.size).toBe(0)
})

test("territory and package boundaries retain directed witnesses without treating containment as use", () => {
  const board = projectBoard(
    {
      nodes: [
        { id: "packages", kind: "directory", parentId: null },
        { id: "packages/a", kind: "directory", parentId: "packages" },
        { id: "src", kind: "directory", parentId: "packages/a" },
        { id: "x", kind: "file", parentId: "src" },
        { id: "y", kind: "file", parentId: "src" },
        { id: "z", kind: "file", parentId: "src", territoryIndex: 0 },
      ],
      edges: [
        { from: "x", to: "y", relation: "depends-on" },
        { from: "x", to: "z", relation: "depends-on" },
        { from: "y", to: "z", relation: "depends-on" },
        { from: "z", to: "x", relation: "contains" },
      ],
    },
    [{ name: "Auth", owner: "team" }],
  )
  const group = board.around("territory:Auth", false)
  expect(group.incoming.get("unit:packages/a")?.map((e) => e.from)).toEqual(["x", "y"])
  expect(group.outgoing.size).toBe(0)
  expect([...board.around("unit:packages/a", false).outgoing.keys()]).toEqual(["territory:Auth"])
  expect([...board.around("x", true).outgoing.keys()]).toEqual(["y", "z"])
})
