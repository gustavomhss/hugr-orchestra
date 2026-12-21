import { describe, expect, test } from "bun:test"
import {
  explorerPage,
  explorerRelationId,
  nextExplorerNode,
  projectExplorerRelations,
  searchExplorerNodes,
} from "./exploration"
import type { ExplorerNativeRelation } from "./exploration"
import type { AtlasExplorerNode } from "./types"

const node = (id: string, kind: AtlasExplorerNode["kind"] = "directory"): AtlasExplorerNode => ({
  id,
  path: id,
  title: id.split("/").at(-1)!,
  kind,
})
const edge = (
  from: string,
  to: string,
  relation: ExplorerNativeRelation["relation"] = "depends-on",
): ExplorerNativeRelation => ({
  from,
  to,
  relation,
  source: relation === "contains" ? "git-index" : "code-index",
})

describe("Atlas exploration native relation projection", () => {
  test("an aggregated edge retains every original link, its source and direction", () => {
    const native = Object.freeze([
      edge("packages/ui/a.ts", "packages/core/one.ts"),
      edge("packages/ui/b.ts", "packages/core/two.ts"),
      edge("packages/core/one.ts", "packages/data/db.ts"),
    ])
    const result = projectExplorerRelations(
      "packages/core",
      [
        node("packages/ui"),
        node("packages/core/one.ts", "file"),
        node("packages/core/two.ts", "file"),
        node("packages/data"),
      ],
      [],
      native,
    )
    expect(result.relations).toHaveLength(3)
    expect(result.relations.flatMap((relation) => relation.links)).toEqual(expect.arrayContaining([...native]))
    const repo = projectExplorerRelations(
      ".",
      [node("packages/ui"), node("packages/core"), node("packages/data")],
      [],
      native,
    )
    const aggregate = repo.relations.find((relation) => relation.from === "packages/ui")!
    expect(aggregate.to).toBe("packages/core")
    expect(aggregate.links).toEqual(native.slice(0, 2))
    expect(aggregate.nativeAvailable).toBe(true)
    expect(repo.relations.some((relation) => relation.from === "packages/core" && relation.to === "packages/ui")).toBe(
      false,
    )
  })

  test("internal dependencies remain visible between child scopes and grouped inside one child", () => {
    const result = projectExplorerRelations(
      "modules/atlas",
      [node("modules/atlas/kernel"), node("modules/atlas/io")],
      [],
      [
        edge("modules/atlas/io/read.ts", "modules/atlas/kernel/id.ts"),
        edge("modules/atlas/kernel/a.ts", "modules/atlas/kernel/b.ts"),
        edge("outside/a.ts", "outside/b.ts"),
      ],
    )
    expect(result.relations).toMatchObject([
      { from: "modules/atlas/io", to: "modules/atlas/kernel", relation: "depends-on" },
    ])
    expect(result.collapsed).toBe(1)
  })

  test("cycles preserve both directions while duplicate native records are deduplicated", () => {
    const first = edge("a/one.ts", "b/two.ts")
    const result = projectExplorerRelations(
      ".",
      [node("a"), node("b")],
      [],
      [first, { ...first }, edge("b/two.ts", "a/one.ts")],
    )
    expect(result.relations).toHaveLength(2)
    expect(result.relations.flatMap((relation) => relation.links)).toHaveLength(2)
    expect(new Set(result.relations.map((relation) => relation.id)).size).toBe(2)
  })

  test("shared endpoints keep the most specific visible ancestor and count each missing link", () => {
    const native = Object.freeze([
      edge("consumers/start.ts", "modules/core/api/a.ts"),
      edge("consumers/start.ts", "modules/core/api/b.ts"),
      edge("modules/core/api/a.ts", "consumers/start.ts"),
      edge("modules/core/api/a.ts", "modules/core/api/b.ts"),
      edge("missing/shared.ts", "modules/core/api/a.ts"),
      edge("missing/shared.ts", "modules/core/api/b.ts"),
      edge("modules/core/api-extra/a.ts", "modules/core/api/a.ts"),
    ])
    const result = projectExplorerRelations(
      ".",
      [node("modules/core"), node("consumers"), node("modules/core/api")],
      [],
      native,
    )
    expect(result.relations).toHaveLength(3)
    const incoming = result.relations.find((relation) => relation.from === "consumers")!
    expect(incoming.to).toBe("modules/core/api")
    expect(incoming.links).toEqual(native.slice(0, 2))
    expect(incoming.links[0]).toBe(native[0])
    expect(incoming.links[1]).toBe(native[1])
    expect(result.relations.find((relation) => relation.from === "modules/core/api")?.links).toEqual([native[2]])
    expect(result.relations.find((relation) => relation.from === "modules/core")?.links).toEqual([native[6]])
    expect(result.collapsed).toBe(1)
    expect(result.omitted).toBe(2)
  })

  test("endpoint projection follows each invocation's visible ancestors and active scope", () => {
    const native = Object.freeze([
      edge("source/a.ts", "target/deep/b.ts"),
      edge("source/a.ts", "target/deep/c.ts"),
    ])
    const first = projectExplorerRelations(".", [node("source"), node("target")], [], native)
    const absent = projectExplorerRelations(".", [node("source")], [], native)
    const deeper = projectExplorerRelations(".", [node("source"), node("target/deep")], [], native)
    const selectedScope = projectExplorerRelations("target/deep/b.ts", [node("source")], [], native)
    const restored = projectExplorerRelations(".", [node("source"), node("target")], [], native)

    expect(first.relations).toMatchObject([{ from: "source", to: "target", links: native }])
    expect(absent).toEqual({ relations: [], collapsed: 0, omitted: 2 })
    expect(deeper.relations).toMatchObject([{ from: "source", to: "target/deep", links: native }])
    expect(selectedScope.relations).toMatchObject([{ from: "source", to: "target/deep/b.ts", links: [native[0]] }])
    expect(selectedScope.omitted).toBe(0)
    expect(restored).toEqual(first)
  })

  test("containment is separate from code dependencies and only direct membership is projected", () => {
    const result = projectExplorerRelations(
      "modules",
      [node("modules/atlas"), node("modules/relay")],
      [],
      [
        edge("modules", "modules/atlas", "contains"),
        edge("modules/atlas", "modules/atlas/file.ts", "contains"),
        edge("modules/relay/run.ts", "modules/atlas/api.ts"),
      ],
    )
    expect(result.relations.map((relation) => relation.relation).sort()).toEqual(["contains", "depends-on"])
    expect(result.relations.find((relation) => relation.relation === "contains")?.links[0].source).toBe("git-index")
    expect(result.collapsed).toBe(0)
  })

  test("a similarly prefixed path outside the active scope is not treated as its child", () => {
    const result = projectExplorerRelations(
      "modules/atlas",
      [node("modules/atlas/api.ts", "file"), node("modules/atlas-extra")],
      [],
      [
        edge("modules/atlas-extra/a.ts", "modules/atlas-extra/b.ts"),
        edge("modules/atlas-extra/a.ts", "modules/atlas/api.ts"),
      ],
    )
    expect(result.relations).toHaveLength(1)
    expect(result.relations[0].links).toEqual([edge("modules/atlas-extra/a.ts", "modules/atlas/api.ts")])
  })

  test("missing native composition remains unverified and an explicitly empty native read stays empty", () => {
    const fallback = [edge("a", "b")]
    const missing = projectExplorerRelations(".", [node("a"), node("b")], fallback)
    expect(missing.relations).toMatchObject([{ nativeAvailable: false, links: [] }])
    expect(projectExplorerRelations(".", [node("a"), node("b")], fallback, []).relations).toEqual([])
  })

  test("projection identity cannot collide when names contain separators or labels change", () => {
    expect(explorerRelationId(edge("a:b", "c"))).not.toBe(explorerRelationId(edge("a", "b:c")))
    expect(explorerRelationId(edge("a", "b"))).not.toBe(explorerRelationId(edge("a", "b", "contains")))
    const native = [edge("a/file.ts", "b/file.ts")]
    const first = projectExplorerRelations(".", [node("a"), node("b")], [], native)
    const second = projectExplorerRelations(
      ".",
      [{ ...node("a"), title: "Renamed display label" }, node("b")],
      [],
      native,
    )
    expect(first.relations[0].id).toBe(second.relations[0].id)
    expect(second.relations[0].links).toEqual(native)
  })
})

describe("Atlas finding objects without knowing a path", () => {
  const source = {
    id: "fact-native-7",
    label: "unit-purpose",
    manifestId: "read-native-1",
    revision: "revision-native-2",
    kind: "knowledge" as const,
  }
  const catalog = [
    node("modules/atlas"),
    {
      ...node("modules/atlas/retrieval/engine.ts", "file"),
      purpose: { text: "Consulta de regras com evidências verificáveis", source },
    },
    {
      ...node("modules/atlas/parser/engine.ts", "file"),
      purpose: { text: "Parser de símbolos", source: { ...source, id: "fact-native-8" } },
    },
    { ...node("modules/atlas/unsupported.rs", "file"), indexed: false, factCount: 0 },
    { ...node("modules/atlas-extra/engine.ts", "file"), purpose: { text: "Consulta de regras", source } },
  ]

  test("purpose search recurses below the visible children and keeps the exact source reference", () => {
    const result = searchExplorerNodes(catalog, "modules/atlas", "regras evidencias")
    expect(result.map((match) => match.node.id)).toEqual(["modules/atlas/retrieval/engine.ts"])
    expect(result[0].matched).toBe("purpose")
    expect(result[0].node.purpose?.source).toBe(source)
  })

  test("same-named objects retain their paths and identities instead of collapsing into a label", () => {
    const result = searchExplorerNodes(catalog, "modules/atlas", "engine")
    expect(result.map((match) => match.node.id).sort()).toEqual([
      "modules/atlas/parser/engine.ts",
      "modules/atlas/retrieval/engine.ts",
    ])
    expect(result.every((match) => match.node.title === "engine.ts")).toBe(true)
  })

  test("an unindexed object without facts remains discoverable and does not gain a purpose", () => {
    const result = searchExplorerNodes(catalog, ".", "unsupported")
    expect(result).toHaveLength(1)
    expect(result[0].node).toMatchObject({ id: "modules/atlas/unsupported.rs", indexed: false, factCount: 0 })
    expect(result[0].node.purpose).toBeUndefined()
  })

  test("normalization accepts accents and case but does not invent a semantic match or search outside scope", () => {
    expect(searchExplorerNodes(catalog, "modules/atlas", "SÍMBOLOS").map((result) => result.node.id)).toEqual([
      "modules/atlas/parser/engine.ts",
    ])
    expect(searchExplorerNodes(catalog, "modules/atlas", "consultas financeiras")).toEqual([])
    expect(searchExplorerNodes(catalog, "modules/atlas", "   ")).toEqual([])
    expect(searchExplorerNodes([...catalog, catalog[1]], "modules/atlas", "regras")).toHaveLength(1)
  })
})

describe("Atlas bounded presentation and keyboard movement", () => {
  test("pagination retains access to every native identity and clamps after the result shrinks", () => {
    const values = Array.from({ length: 83 }, (_, index) => `native-${index}`)
    const pages = [0, 1, 2].flatMap((page) => explorerPage(values, page).items)
    expect(pages).toEqual(values)
    expect(new Set(pages).size).toBe(83)
    expect(explorerPage(values.slice(0, 4), 2)).toMatchObject({ page: 0, last: 0, start: 1, end: 4, total: 4 })
    expect(explorerPage([], Number.NaN)).toMatchObject({ page: 0, start: 0, end: 0, total: 0 })
    expect(explorerPage(values, -2).page).toBe(0)
  })

  test("arrow navigation follows screen position across lanes and does not wrap unexpectedly", () => {
    const points = [
      { id: "origin", x: 100, y: 100, width: 80, height: 60 },
      { id: "right", x: 220, y: 100, width: 80, height: 60 },
      { id: "below", x: 100, y: 200, width: 80, height: 60 },
      { id: "diagonal", x: 220, y: 200, width: 80, height: 60 },
    ]
    expect(nextExplorerNode(points, "origin", "ArrowRight")).toBe("right")
    expect(nextExplorerNode(points, "origin", "ArrowDown")).toBe("below")
    expect(nextExplorerNode(points, "origin", "ArrowLeft")).toBeUndefined()
    expect(nextExplorerNode(points, "diagonal", "ArrowUp")).toBe("right")
    expect(nextExplorerNode(points, "missing", "ArrowDown")).toBeUndefined()
  })
})

