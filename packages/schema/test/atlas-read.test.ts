import { describe, expect, test } from "bun:test"
import { Schema } from "effect"
import { AtlasReadManifest, AtlasReadOperation, AtlasCatalog } from "../src/atlas-read"
import { AtlasSnapshot } from "../src/atlas-screen"

const manifest: AtlasReadManifest = {
  schemaVersion: 1,
  canonicalization: "atlas-read-tuples-v1",
  manifestId: "manifest-native-identity",
  projectId: "project-atlas",
  code: {
    revision: "a".repeat(40),
    tree: "b".repeat(40),
    trackedDigest: "consumed-git-index-digest",
    mode: "git-index",
    enumeration: "complete",
    workingTreeConsumed: false,
  },
  observationDigest: "observation-digest",
  consistency: { state: "coherent", sources: ["code"], limitations: [] },
}

describe("Atlas read wire contracts", () => {
  test("legacy snapshots omit the new envelope instead of receiving a fabricated identity", () => {
    const legacy = {
      state: "ok" as const,
      project: "display",
      head: "",
      builtAt: "",
      gen: 0,
      stagingGen: 0,
      identity: null,
      casObjects: 0,
      policy: {},
      t0Keywords: [],
      scip: false,
      tracked: { projection: false, cas: 0, staging: false, policy: false, memory: false },
      sealed: 0,
      casAudit: { objects: 0, referenced: 0, missing: 0, orphan: 0 },
      generations: [],
      abstained: 0,
      langs: {},
      facts: [],
      candidates: [],
      dependents: {},
      dependentCount: {},
      children: {},
      own: null,
      memory: {},
      orientation: [],
      territories: [],
    }
    const decoded = Schema.decodeUnknownSync(AtlasSnapshot)(legacy)
    expect(Schema.encodeSync(AtlasSnapshot)(decoded)).toEqual(legacy)
    expect(
      Schema.encodeSync(AtlasSnapshot)({
        ...decoded,
        readManifest: undefined,
        readOperation: undefined,
        catalog: undefined,
      }),
    ).toEqual(legacy)
  })

  test("preserves native IDs and omits sources that were not consumed", () => {
    const decoded = Schema.decodeUnknownSync(AtlasReadManifest)(manifest)
    expect(Schema.encodeSync(AtlasReadManifest)(decoded)).toEqual(manifest)
    expect(
      Schema.encodeSync(AtlasReadManifest)({
        ...manifest,
        knowledge: undefined,
        ownership: undefined,
        memory: undefined,
        host: undefined,
      }),
    ).toEqual(manifest)
    expect("knowledge" in decoded).toBe(false)
    expect("host" in decoded).toBe(false)
  })

  test("retains partial host history and missing captured artifacts without fabricating empty history", () => {
    const input: AtlasReadManifest = {
      ...manifest,
      host: {
        accessContextId: "project:project-atlas:local-project-read",
        enumeration: "partial",
        operationArtifacts: [
          { path: "operations/operation.json", state: "available", digest: "operation-bytes", bytes: 120 },
        ],
        preparationArtifacts: [{ path: "prepared/missing.json", state: "missing", digest: null, bytes: null }],
        rejected: 1,
      },
    }
    expect(Schema.encodeSync(AtlasReadManifest)(Schema.decodeUnknownSync(AtlasReadManifest)(input))).toEqual(input)
    expect(() =>
      Schema.decodeUnknownSync(AtlasReadManifest)({ ...input, host: { ...input.host, rejected: -1 } }),
    ).toThrow()
    expect(() =>
      Schema.decodeUnknownSync(AtlasReadManifest)({ ...input, host: { ...input.host, enumeration: "empty" } }),
    ).toThrow()
  })

  test("preserves unknown source revision and unavailable counts without replacing them with zero", () => {
    const input: AtlasReadManifest = {
      ...manifest,
      index: {
        state: "missing",
        digest: "absence-digest",
        sourceRevision: null,
        artifacts: [{ path: ".atlas/index.scip", state: "missing", digest: null, bytes: null }],
        extractors: [],
      },
    }
    expect(Schema.encodeSync(AtlasReadManifest)(Schema.decodeUnknownSync(AtlasReadManifest)(input))).toEqual(input)
    expect(() => Schema.decodeUnknownSync(AtlasReadManifest)({ ...input, schemaVersion: 2 })).toThrow()
    expect(() =>
      Schema.decodeUnknownSync(AtlasReadManifest)({ ...input, code: { ...manifest.code, workingTreeConsumed: true } }),
    ).toThrow()
  })

  test("keeps structural composition and code dependency as distinct typed relations", () => {
    const input: AtlasCatalog = {
      schemaVersion: 1,
      manifestId: manifest.manifestId,
      rootId: ".",
      nodes: [
        {
          id: "src/util.ts",
          path: "src/util.ts",
          kind: "file",
          parentId: "src",
          label: "util.ts",
          tracked: true,
          indexed: false,
          dependencyId: null,
          territoryIndex: null,
        },
      ],
      edges: [{ from: "src", to: "src/util.ts", relation: "contains", source: "git-index" }],
      coverage: {
        classification: "partial",
        universe: {
          scope: ".",
          revisions: [manifest.code!.revision!],
          granularity: "file",
          relations: ["contains", "depends-on"],
          enumerated: true,
          accessContextId: "local-project-read",
        },
        extraction: {
          trackedFiles: 1,
          indexedFiles: 0,
          unindexedFiles: 1,
          unsupportedFiles: null,
          failedArtifacts: 0,
          unresolvedReferences: 0,
          dynamicReferences: 0,
          unmappedReferences: 0,
          sourceRevisionKnown: false,
        },
        traversal: { direction: "none", maxDepth: null, reached: 1, completed: true, reason: null },
        presentation: { returned: 1, aggregated: 0, omitted: 0, paginated: false },
        reasons: ["code-index-missing"],
      },
    }
    expect(Schema.encodeSync(AtlasCatalog)(Schema.decodeUnknownSync(AtlasCatalog)(input))).toEqual(input)
    expect(() =>
      Schema.decodeUnknownSync(AtlasCatalog)({ ...input, edges: [{ ...input.edges[0], relation: "owns" }] }),
    ).toThrow()
  })

  test("accepts analytical operations and rejects invalid traversal limits", () => {
    const input = {
      kind: "dependency-path",
      scope: "src",
      granularity: "file",
      relations: ["depends-on"],
      direction: "dependents",
      maxDepth: null,
      quantifier: "some-path",
      predicates: { target: "src/util.ts" },
      policy: { unresolved: "report" },
    }
    expect(Schema.encodeSync(AtlasReadOperation)(Schema.decodeUnknownSync(AtlasReadOperation)(input))).toEqual(input)
    expect(() => Schema.decodeUnknownSync(AtlasReadOperation)({ ...input, maxDepth: -1 })).toThrow()
    expect(() => Schema.decodeUnknownSync(AtlasReadOperation)({ ...input, maxDepth: 1.5 })).toThrow()
  })
})
