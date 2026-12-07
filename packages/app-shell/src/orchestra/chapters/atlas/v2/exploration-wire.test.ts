import { describe, expect, test } from "bun:test"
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
