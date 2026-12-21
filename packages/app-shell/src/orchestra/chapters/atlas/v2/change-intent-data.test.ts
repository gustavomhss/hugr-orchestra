import { describe, expect, test } from "bun:test"
import type { AtlasImpactInclusion } from "@orchestra/schema/atlas-impact"
import { associateChangeIntent, intentObjects, readChangeIntent } from "./change-intent-data"

const declaration = {
  schemaVersion: 1,
  kind: "campaign-intent",
  campaignId: "atlas-2",
  title: "Atlas 2.0",
  authority: "declared-campaign-intent",
  contractRevision: "AT2-R1",
  contractCommit: "a".repeat(40),
  purpose: "Find evidence without changing its identity.",
  references: [{ id: "plan", label: "Approved plan", path: "docs/PLAN.md", revision: "a".repeat(40) }],
  workPackages: [
    {
      id: "AT2-EXP-CATALOG",
      title: "Explore",
      intent: "Preserve catalogue identity",
      scopePrefixes: ["src/app"],
      references: [{ id: "execution", label: "Execution registry", path: "docs/execution.json", revision: null }],
    },
  ],
}
function code(id: string, ref: string, side: "base" | "head" = "head"): AtlasImpactInclusion {
  return {
    id,
    subjectRef: ref,
    subjectKind: "code",
    originRef: "src/origin.ts",
    originKind: "code",
    layer: "code",
    cause: "reverse-dependency",
    revisionSide: side,
    manifestId: `manifest-${side}`,
    coverageRef: `manifest-${side}`,
    witness: {
      kind: "path",
      nodes: [ref, "src/origin.ts"],
      edges: [{ from: ref, to: "src/origin.ts", relation: "depends-on", source: "code-index" }],
    },
  }
}
function fact(id: string, ref: string, anchor: string): AtlasImpactInclusion {
  return {
    id,
    subjectRef: ref,
    subjectKind: "fact",
    originRef: ref,
    originKind: "fact",
    layer: "knowledge",
    cause: "knowledge-change",
    revisionSide: "base",
    manifestId: "manifest-base",
    coverageRef: "manifest-base",
    witness: { kind: "fact", factId: ref, version: "b".repeat(64), anchor, change: "removed", source: "projection" },
  }
}

describe("declared change intent", () => {
  test("validates declaration versions, references and native path boundaries", () => {
    expect(readChangeIntent(JSON.stringify(declaration))?.campaignId).toBe("atlas-2")
    expect(readChangeIntent(JSON.stringify({ ...declaration, schemaVersion: 2 }))).toBeUndefined()
    expect(
      readChangeIntent(
        JSON.stringify({
          ...declaration,
          workPackages: [{ ...declaration.workPackages[0], scopePrefixes: ["../src"] }],
        }),
      ),
    ).toBeUndefined()
    expect(
      readChangeIntent(
        JSON.stringify({ ...declaration, references: [{ ...declaration.references[0], revision: "HEAD" }] }),
      ),
    ).toBeUndefined()
    expect(
      readChangeIntent(
        JSON.stringify({ ...declaration, workPackages: [...declaration.workPackages, ...declaration.workPackages] }),
      ),
    ).toBeUndefined()
  })

  test("prefix correspondence excludes neighbours and preserves case-sensitive native IDs", () => {
    const included = [
      code("one", "src/app/a.ts"),
      code("two", "src/application/a.ts"),
      code("three", "src/App/a.ts"),
      code("four", "src/app"),
    ]
    expect(intentObjects(["src/app"], included).map((object) => object.id)).toEqual(["src/app", "src/app/a.ts"])
    expect(intentObjects(["src/app/a.ts"], included).map((object) => object.id)).toEqual(["src/app/a.ts"])
  })

  test("deduplicates display objects while retaining separate side explanations and fact identity", () => {
    const included = [
      code("base-proof", "src/app/a.ts", "base"),
      code("head-proof", "src/app/a.ts"),
      fact("fact-proof", "src/app/a.ts", "src/app/anchor.ts"),
    ]
    const preserved = JSON.stringify(included)
    const objects = intentObjects(["src/app"], included)
    expect(objects).toHaveLength(2)
    expect(objects.find((object) => object.kind === "code")?.inclusionIds).toEqual(["base-proof", "head-proof"])
    expect(objects.find((object) => object.kind === "fact")).toMatchObject({
      id: "src/app/a.ts",
      path: "src/app/anchor.ts",
      inclusionIds: ["fact-proof"],
    })
    expect(JSON.stringify(included)).toBe(preserved)
  })

  test("captures working-tree text under its own digest without assigning a compared revision", async () => {
    const content = JSON.stringify(declaration, null, 2)
    const association = await associateChangeIntent(content, {
      resultId: "comparison-id",
      inclusions: [code("proof", "src/app/a.ts")],
    })
    expect(association?.source).toMatchObject({ kind: "working-tree", content, digestAlgorithm: "sha256-utf8-text-v1" })
    expect(association?.source.textDigest).toMatch(/^[0-9a-f]{64}$/)
    expect(association?.source).not.toHaveProperty("revision")
    expect(association?.resultId).toBe("comparison-id")
    expect(association?.declaration.references[0]?.revision).toBe("a".repeat(40))
    const differentBytes = await associateChangeIntent(`${content}\n`, { resultId: "comparison-id", inclusions: [] })
    expect(differentBytes?.source.textDigest).not.toBe(association?.source.textDigest)
    expect(differentBytes?.workPackages[0]?.objects).toEqual([])
  })

  test("associates historical subjects through captured same-side evidence without treating their IDs as paths", () => {
    const orientation = (
      id: string,
      kind: "own-pack" | "memory-record",
      via: string,
      side: "base" | "head" = "head",
    ): AtlasImpactInclusion => ({
      ...code(id, `native-${id}`, side),
      subjectKind: kind,
      layer: "orientation",
      cause: "orientation-composition",
      witness: {
        kind: "orientation",
        orientationRef: `native-${id}`,
        viaInclusionId: via,
        relation: "source-anchor",
        sourceRef: "not-a-path",
        sourceVersion: null,
      },
    })
    const delivery: AtlasImpactInclusion = {
      ...code("delivered", "session-id"),
      subjectKind: "session",
      layer: "context",
      cause: "context-delivery",
      manifestId: "host-read",
      witness: {
        kind: "delivery",
        deliveryRef: "receipt-id",
        sourceManifestId: "host-read",
        viaInclusionId: "own",
        relation: "references-pack",
        sourceRef: "native-own",
        sourceVersion: "c".repeat(64),
      },
    }
    const included = [
      delivery,
      orientation("own", "own-pack", "code"),
      orientation("memory", "memory-record", "fact", "base"),
      orientation("missing", "own-pack", "unrecorded"),
      orientation("different-side", "own-pack", "fact"),
      orientation("cycle-a", "own-pack", "cycle-b"),
      orientation("cycle-b", "own-pack", "cycle-a"),
      code("code", "src/app/a.ts"),
      fact("fact", "fact-id", "src/app/anchor.ts"),
    ]
    const preserved = JSON.stringify(included)
    const objects = intentObjects(["src/app"], included)
    expect(objects).toHaveLength(5)
    expect(objects.find((object) => object.kind === "own-pack")).toEqual({
      id: "native-own",
      kind: "own-pack",
      path: "src/app/a.ts",
      inclusionIds: ["own"],
    })
    expect(objects.find((object) => object.kind === "memory-record")).toEqual({
      id: "native-memory",
      kind: "memory-record",
      path: "src/app/anchor.ts",
      inclusionIds: ["memory"],
    })
    expect(objects.find((object) => object.kind === "session")).toEqual({
      id: "session-id",
      kind: "session",
      path: "src/app/a.ts",
      inclusionIds: ["delivered"],
    })
    expect(intentObjects(["native-own"], included)).toEqual([])
    expect(JSON.stringify(included)).toBe(preserved)
  })
})
