// A build may share hash values between its spatial and territory views, but never a stale build's
// material or either view's mutable containers. Identity pins are copied unchanged from identity-goldens.
import { describe, expect, it } from "vitest"
import { canonicalForm } from "@atlas/kernel"
import { build } from "../src/build.js"
import type { FileTree, IndexNode } from "../src/types.js"

const NO_SCIP = { documents: [] }

function nodes(root: IndexNode): IndexNode[] {
  return [root, ...root.children.flatMap(nodes)]
}

describe("INDEX-3 — spatial and territory share this build's hash material", () => {
  it("preserves each view's levels, escaped keys, refinement depth and child order with independent containers", () => {
    const file = "src/nested/acct:%.ts"
    const item = `${file}::48:class_declaration:Acct`
    const method = `${item}::49:method_definition:run`
    const block = `${method}::50:statement_block:body`
    const tree: FileTree = {
      path: ".", children: [
        { path: "src", children: [
          { path: "src/nested", children: [
            { path: file, content: "header\nclass Acct {}", children: [
              { path: item, content: "class Acct {}", children: [
                { path: method, content: "run() {}", children: [
                  { path: block, content: "{}", children: [] },
                ] },
              ] },
            ] },
          ] },
        ] },
        { path: "z-empty-directory", children: [] },
        { path: "a-empty-file", content: "", children: [] },
      ],
    }
    const axes = build(tree, NO_SCIP)
    const spatial = nodes(axes.spatial)
    const territory = nodes(axes.territory)
    const key = "src/nested/acct%3A%25.ts"
    expect(spatial.map((node) => node.key)).toEqual([
      ".", "src", "src/nested", key, `${key}::48:class_declaration:Acct`,
      `${key}::48:class_declaration:Acct::49:method_definition:run`,
      `${key}::48:class_declaration:Acct::49:method_definition:run::50:statement_block:body`,
      "z-empty-directory", "a-empty-file",
    ])
    expect(spatial.map((node) => node.level)).toEqual([
      "repo", "crate", "module", "file", "item", "block", "block", "crate", "crate",
    ])
    expect(territory.map((node) => node.level)).toEqual([
      "project", "territory", "region", "region", "region", "region", "region", "territory", "territory",
    ])
    expect(territory).toHaveLength(spatial.length)
    for (const [i, node] of spatial.entries()) {
      const other = territory[i]!
      expect(node.axis).toBe("spatial")
      expect(other.axis).toBe("territory")
      expect(other.key).toBe(node.key)
      expect(other.subtreeHash).toBe(node.subtreeHash)
      expect(other.children.map((child) => child.key)).toEqual(node.children.map((child) => child.key))
      expect(other).not.toBe(node)
      expect(other.children).not.toBe(node.children)
      expect(other.objects).not.toBe(node.objects)
      expect(other.objects).toEqual([])
    }
    expect(spatial[7]!.subtreeHash).not.toBe(spatial[8]!.subtreeHash)
  })

  it("keeps the existing absolute identity pins on both complete views", () => {
    const axes = build({ path: ".", children: [{ path: "src", children: [
      { path: "src/a.ts", children: [], content: "export const a = 1;\n" },
      { path: "src/b.ts", children: [], content: 'import { a } from "./a.js";\nexport const b = a;\n' },
    ] }] }, NO_SCIP)
    for (const root of [axes.spatial, axes.territory]) {
      const byKey = new Map(nodes(root).map((node) => [node.key, node.subtreeHash]))
      expect(byKey.get(".")).toBe("b19fc1798a6a1671eddbdfb8838def4f935d10c173e137b87ce16c7c842cfde2")
      expect(byKey.get("src")).toBe("7daed8703a4391173d76d248b58bbb27aa71853c553742293f983fae7eca6eca")
      expect(byKey.get("src/a.ts")).toBe("a7a475f5dee73a8422cc899ee020596652f30a897733aaa54eed64a6affc711e")
    }
  })

  it("re-reads edited material on the same input object and preserves previous results and presentation order", () => {
    const file = { path: "src/a.ts", content: "first", children: [] }
    const sibling = { path: "src/b.ts", content: "untouched", children: [] }
    const tree = { path: ".", children: [{ path: "src", children: [file, sibling] }] }
    const before = build(tree, NO_SCIP)
    const original = canonicalForm(before)
    file.content = "second"
    const edited = build(tree, NO_SCIP)
    for (const axis of ["spatial", "territory"] as const) {
      const oldNodes = nodes(before[axis])
      const newNodes = nodes(edited[axis])
      for (const i of [0, 1, 2]) expect(newNodes[i]!.subtreeHash).not.toBe(oldNodes[i]!.subtreeHash)
      expect(newNodes[3]!.subtreeHash).toBe(oldNodes[3]!.subtreeHash)
    }
    expect(canonicalForm(before)).toEqual(original)
    file.content = "first"
    expect(canonicalForm(build(tree, NO_SCIP))).toEqual(original)
    file.path = "src/renamed.ts"
    const renamed = build(tree, NO_SCIP)
    tree.children[0]!.children.reverse()
    const reordered = build(tree, NO_SCIP)
    for (const axis of ["spatial", "territory"] as const) {
      expect(renamed[axis].subtreeHash).not.toBe(before[axis].subtreeHash)
      expect(reordered[axis].subtreeHash).toBe(renamed[axis].subtreeHash)
      expect(reordered[axis].children[0]!.children.map((node) => node.key)).toEqual(["src/b.ts", "src/renamed.ts"])
    }
  })
})
