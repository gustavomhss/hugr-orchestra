import { describe, expect, test } from "bun:test"
import { createAtlasModel } from "../atlas-model"
import { atlasFixture } from "../atlas-model.fixture"
import type { AtlasSnapshot } from "../atlas-types"
import { createWorkspaceModel } from "./model"

type AtlasCatalog = NonNullable<AtlasSnapshot["catalog"]>
type AtlasCoverage = AtlasCatalog["coverage"]
type AtlasReadManifest = NonNullable<AtlasSnapshot["readManifest"]>

// Small analytical fixtures for unit tests only. These are not the real-corpus B08 capture inputs.
function fixture(classification: AtlasCoverage["classification"] = "partial") {
  const readManifest: AtlasReadManifest = {
    schemaVersion: 1, canonicalization: "atlas-read-tuples-v1", manifestId: "unit-read", projectId: "unit-project",
    code: { revision: "same-code", tree: "tree", trackedDigest: "tracked", mode: "git-index", enumeration: "complete", workingTreeConsumed: false },
    knowledge: {
      projection: { path: ".atlas/projection.json", state: "available", digest: "empty-projection", bytes: 1, generation: 0, sourceRevision: "same-code" },
      staging: { path: ".atlas/staging.json", state: "missing", digest: null, bytes: null, generation: null, sourceRevision: null },
      casDigest: "empty-cas", casArtifacts: [], readMode: "inspection",
    },
    observationDigest: "observation", consistency: { state: "mixed", sources: ["code", "index"], limitations: ["index-unattested"] },
  }
  const nodes: AtlasCatalog["nodes"] = [
    { id: ".", kind: "repo", path: ".", parentId: null, label: "repo", tracked: true, indexed: false, dependencyId: null, territoryIndex: null },
    ...["kernel", "core", "web", "unknown"].map((id) => ({
      id, kind: "directory" as const, path: id, parentId: ".", label: id, tracked: true, indexed: false, dependencyId: null, territoryIndex: null,
    })),
    ...["kernel/value.ts", "core/api.ts", "web/main.ts", "unknown/entry.rs"].map((id) => ({
      id, kind: "file" as const, path: id, parentId: id.split("/")[0], label: id.split("/")[1], tracked: true, indexed: !id.endsWith(".rs"), dependencyId: id.endsWith(".rs") ? null : `native:${id}`, territoryIndex: null,
    })),
  ]
  const catalog: AtlasCatalog = {
    schemaVersion: 1, manifestId: readManifest.manifestId, rootId: ".", nodes,
    edges: [
      ...nodes.flatMap((node) => node.parentId === null ? [] : [{ from: node.parentId, to: node.id, relation: "contains" as const, source: "git-index" as const }]),
      { from: "core/api.ts", to: "kernel/value.ts", relation: "depends-on", source: "code-index" },
      { from: "web/main.ts", to: "core/api.ts", relation: "depends-on", source: "code-index" },
    ],
    coverage: {
      classification,
      universe: { scope: ".", revisions: ["same-code"], granularity: "file", relations: ["contains", "depends-on"], enumerated: true, accessContextId: "unit-read" },
      extraction: { trackedFiles: 4, indexedFiles: 3, unindexedFiles: 1, unsupportedFiles: 1, failedArtifacts: 0, unresolvedReferences: 0, dynamicReferences: 0, unmappedReferences: 0, sourceRevisionKnown: false },
      traversal: { direction: "none", maxDepth: null, reached: nodes.length, completed: true, reason: null },
      presentation: { returned: nodes.length, aggregated: 0, omitted: 0, paginated: false },
      reasons: ["unsupported-file-outside-known-closure"],
    },
  }
  return { ...atlasFixture(), facts: [], candidates: [], dependents: {}, dependentCount: {}, children: {}, readManifest, catalog }
}

const translate = (key: string) => key

describe("Atlas workspace catalogue projections", () => {
  test("code without facts remains selectable with its native path and no invented owner", () => {
    const snapshot = fixture()
    const model = createWorkspaceModel(createAtlasModel(snapshot), translate)
    expect(model).toBeDefined()
    expect([...model!.nodes.keys()].sort()).toEqual(snapshot.catalog.nodes.map((node) => node.id).sort())
    expect(model!.spatial("unknown")?.inside.map((node) => [node.id, node.factCount])).toEqual([["unknown/entry.rs", 0]])
    expect(model!.detail("unknown/entry.rs")).toMatchObject({
      node: { id: "unknown/entry.rs", kind: "file", indexed: false }, facts: [], owners: [], canDrill: false,
    })
    expect(model!.detail("unknown/entry.rs")?.node.purpose).toBeUndefined()
  })

  test("only a current admitted definition describes a code object", () => {
    const snapshot = fixture()
    const seed = atlasFixture().facts[0]
    const file = "core/api.ts"
    const stale = { ...seed, key: "stale", file, scope: file, slot: "definition", storedFreshness: "STALE" } as const
    const candidate = { ...seed, key: "candidate", file, scope: file, slot: "definition", promoted: false } as const
    const withoutDefinition = createWorkspaceModel(
      createAtlasModel({ ...snapshot, facts: [stale], candidates: [candidate] }),
      translate,
    )
    expect(withoutDefinition?.nodes.get(file)?.purpose).toBeUndefined()
    expect(withoutDefinition?.nodes.get(file)?.factCount).toBe(1)
    const current = { ...seed, key: "current", file, scope: file, slot: "definition", claim: "Admitted purpose" } as const
    const published = createWorkspaceModel(
      createAtlasModel({ ...snapshot, facts: [stale, current], candidates: [candidate] }),
      translate,
    )
    expect(published?.nodes.get(file)?.purpose?.text).toBe("Admitted purpose")
    expect(published?.nodes.get(file)?.factCount).toBe(2)
  })

  test("purpose follows the functional definition independently of recorded authority", () => {
    const snapshot = fixture()
    const seed = atlasFixture().facts[0]
    const file = "core/api.ts"
    const warning = {
      ...seed, key: "authority-warning", file, scope: file, slot: "gotcha", tier: "",
      claim: "The source has no recorded authority.",
    } as const
    const withoutPurpose = createWorkspaceModel(createAtlasModel({ ...snapshot, facts: [warning] }), translate)
    expect(withoutPurpose?.nodes.get(file)?.purpose).toBeUndefined()
    expect(withoutPurpose?.detail(file)?.facts?.map((fact) => fact.claim)).toEqual([warning.claim])

    // A genuine definition can still describe a file whose authority has not been recorded.
    // Excluding such definitions would conflate function with permission or confidence.
    const definition = {
      ...warning, key: "functional-definition", slot: "definition", claim: "Resolves API requests for this scope.",
    } as const
    const withPurpose = createWorkspaceModel(
      createAtlasModel({ ...snapshot, facts: [warning, definition] }), translate,
    )
    expect(withPurpose?.nodes.get(file)?.purpose).toMatchObject({
      text: definition.claim, source: { id: definition.key, path: file },
    })
    expect(withPurpose?.detail(file)?.facts?.find((fact) => fact.key === definition.key)?.tier).toBe("")
  })

  test("known consumer paths use only returned dependency edges and retain partial coverage outside the closure", () => {
    const snapshot = fixture()
    const model = createWorkspaceModel(createAtlasModel(snapshot), translate)!
    const result = model.consumers("kernel")
    expect(result.inclusions.map((entry) => ({ id: entry.node.id, path: entry.path, manifest: entry.manifestId }))).toEqual([
      { id: "core/api.ts", path: ["core/api.ts", "kernel/value.ts"], manifest: "unit-read" },
      { id: "web/main.ts", path: ["web/main.ts", "core/api.ts", "kernel/value.ts"], manifest: "unit-read" },
    ])
    for (const inclusion of result.inclusions) for (let index = 0; index < inclusion.path.length - 1; index++) {
      expect(snapshot.catalog.edges.some((edge) => edge.relation === "depends-on" && edge.from === inclusion.path[index] && edge.to === inclusion.path[index + 1])).toBe(true)
    }
    expect(result.read.coverage.classification).toBe("partial")
    expect(model.consumers("unknown").read.coverage.classification).toBe("partial")
    expect(model.consumers("unknown").inclusions).toEqual([])
  })

  test("unknown coverage never becomes complete because the known closure is empty", () => {
    const model = createWorkspaceModel(createAtlasModel(fixture("unknown")), translate)!
    expect(model.consumers("unknown").read.coverage.classification).toBe("unknown")
  })

  test("catalogue and read manifest from different observations cannot form a workspace", () => {
    const snapshot = fixture()
    snapshot.catalog = { ...snapshot.catalog, manifestId: "another-read" }
    expect(createWorkspaceModel(createAtlasModel(snapshot), translate)).toBeUndefined()
  })
})
