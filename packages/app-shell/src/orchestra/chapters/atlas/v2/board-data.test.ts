import { expect, test } from "bun:test"
import { projectBoard } from "./board-data"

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
