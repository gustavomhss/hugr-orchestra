import { Schema } from "effect"
import { AtlasImpactReport, type AtlasImpactInput, type AtlasImpactInclusion } from "@orchestra/schema/atlas-impact"
import { SYNTHETIC, syntheticCoverage, syntheticManifest } from "./atlas-v2-synthetic.data"

// The two sides and their witnesses below are authored UI scenarios, not observations from Git or SCIP.
export function syntheticImpact(input: AtlasImpactInput) {
  const base = {
    ...syntheticManifest,
    manifestId: SYNTHETIC.baseManifest,
    code: { ...syntheticManifest.code!, mode: "git-tree" as const, revision: SYNTHETIC.base },
  }
  const head = { ...syntheticManifest, code: { ...syntheticManifest.code!, mode: "git-tree" as const } }
  const include = (
    id: string,
    subjectRef: string,
    revisionSide: "base" | "head",
    cause: AtlasImpactInclusion["cause"],
    witness: AtlasImpactInclusion["witness"],
    subjectKind: "code" | "fact" = "code",
  ): AtlasImpactInclusion => ({
    id,
    subjectRef,
    subjectKind,
    originRef: SYNTHETIC.anchor,
    originKind: "code",
    layer: subjectKind === "fact" ? "knowledge" : "code",
    cause,
    manifestId: revisionSide === "base" ? base.manifestId : head.manifestId,
    revisionSide,
    coverageRef: `synthetic-coverage-${revisionSide}`,
    witness,
  })
  const inclusions: AtlasImpactInclusion[] = [
    include("synthetic-delta", SYNTHETIC.anchor, "head", "direct-change", {
      kind: "delta",
      change: "modified",
      path: SYNTHETIC.anchor,
      before: "synthetic-blob-base",
      after: "synthetic-blob-head",
      source: "git-tree",
      relationChanges: [],
    }),
    include("synthetic-consumer-base", SYNTHETIC.consumer, "base", "reverse-dependency", {
      kind: "path",
      nodes: [SYNTHETIC.consumer, SYNTHETIC.anchor],
      edges: [{ from: SYNTHETIC.consumer, to: SYNTHETIC.anchor, relation: "depends-on", source: "code-index" }],
    }),
    include("synthetic-consumer-head", SYNTHETIC.component, "head", "reverse-dependency", {
      kind: "path",
      nodes: [SYNTHETIC.component, SYNTHETIC.anchor],
      edges: [{ from: SYNTHETIC.component, to: SYNTHETIC.anchor, relation: "depends-on", source: "code-index" }],
    }),
    include("synthetic-removed", SYNTHETIC.removed, "base", "removal", {
      kind: "delta",
      change: "removed",
      path: SYNTHETIC.removed,
      before: "synthetic-removed-blob",
      after: null,
      source: "git-tree",
      relationChanges: [],
    }),
    include(
      "synthetic-fact-change",
      SYNTHETIC.fact,
      "head",
      "knowledge-change",
      {
        kind: "fact",
        factId: SYNTHETIC.fact,
        version: "a".repeat(64),
        anchor: SYNTHETIC.anchor,
        change: "anchor-change",
        source: "projection",
      },
      "fact",
    ),
    include("synthetic-parent", SYNTHETIC.scope, "head", "composition-ancestor", {
      kind: "composition",
      child: SYNTHETIC.anchor,
      ancestors: [SYNTHETIC.scope],
      rule: "native-spatial-ancestor",
    }),
  ]
  const diffs = [
    {
      path: SYNTHETIC.anchor,
      patch: `diff --git a/${SYNTHETIC.anchor} b/${SYNTHETIC.anchor}\n--- a/${SYNTHETIC.anchor}\n+++ b/${SYNTHETIC.anchor}\n@@ -1 +1,2 @@\n-const scope = selection\n+const scope = route.scope\n+const selected = route.object\n`,
      binary: false,
      truncated: false,
    },
    {
      path: SYNTHETIC.removed,
      patch: `diff --git a/${SYNTHETIC.removed} b/${SYNTHETIC.removed}\ndeleted file mode 100644\n--- a/${SYNTHETIC.removed}\n+++ /dev/null\n@@ -1 +0,0 @@\n-export const legacy = true\n`,
      binary: false,
      truncated: false,
    },
  ]
  return Schema.decodeUnknownSync(AtlasImpactReport)({
    state: "ok",
    executionId: input.executionId,
    resultId: "synthetic-impact-result",
    revisions: { base: SYNTHETIC.base, head: SYNTHETIC.head },
    operation: {
      kind: "impact",
      scope: input.scope,
      granularity: "file",
      relations: ["depends-on", "contains"],
      direction: "dependents",
      maxDepth: null,
      quantifier: null,
      predicates: { synthetic: true },
      policy: { synthetic: true },
    },
    manifests: { base, head },
    coverage: {
      base: { ...syntheticCoverage, universe: { ...syntheticCoverage.universe, revisions: [SYNTHETIC.base] } },
      head: syntheticCoverage,
      comparison: {
        ...syntheticCoverage,
        universe: { ...syntheticCoverage.universe, revisions: [SYNTHETIC.base, SYNTHETIC.head] },
        traversal: { direction: "dependents", maxDepth: null, reached: 2, completed: true, reason: null },
      },
    },
    primitiveCoverage: "UNDER_APPROX",
    delta: {
      changedUnits: [SYNTHETIC.anchor],
      removedUnits: [SYNTHETIC.removed],
      knowledgeChangedUnits: [SYNTHETIC.fact],
      nativeChangedBuckets: [SYNTHETIC.anchor],
    },
    nodes: [SYNTHETIC.anchor, SYNTHETIC.consumer, SYNTHETIC.component, SYNTHETIC.removed, SYNTHETIC.scope].map(
      (id) => ({
        id,
        path: id,
        label: id.split("/").at(-1),
        kind: id === SYNTHETIC.scope ? "directory" : "file",
        base: true,
        head: id !== SYNTHETIC.removed,
      }),
    ),
    facts: [
      {
        id: SYNTHETIC.fact,
        version: "a".repeat(64),
        anchor: SYNTHETIC.anchor,
        claim: "A navegação preserva escopo, seleção e leitura como identidades independentes.",
        revisionSide: "head",
        manifestId: SYNTHETIC.manifest,
      },
    ],
    inclusions,
    diffs,
    diffPresentation: {
      totalFiles: 2,
      returnedFiles: 2,
      omittedFiles: 0,
      maxFiles: 100,
      maxBytes: 204800,
      returnedBytes: new TextEncoder().encode(diffs.map((diff) => diff.patch).join("")).byteLength,
    },
    evidenceRefs: [base.manifestId, head.manifestId],
    unavailableLayers: ["orientation", "context"],
    limitations: [
      "Cenário sintético de interface; nenhum diff, índice ou caminho foi observado nativamente.",
      "Cobertura parcial e fontes de cada lado mantidas separadas.",
    ],
  })
}
