import { Schema } from "effect"
import {
  AtlasImpactReport,
  type AtlasImpactDelivery,
  type AtlasImpactInput,
  type AtlasImpactInclusion,
  type AtlasImpactLayerRead,
  type AtlasImpactOrientation,
} from "@orchestra/schema/atlas-impact"
import { SYNTHETIC, syntheticCoverage, syntheticManifest } from "./atlas-v2-synthetic.data"

export type SyntheticImpactHistory = "legacy" | "recorded" | "empty" | "partial" | "unmatched"
export const SYNTHETIC_IMPACT_HISTORY = {
  own: "synthetic-orientation-own-head",
  memory: "synthetic-orientation-memory-head",
  hold: "synthetic-orientation-own-base-hold",
  nativeOwn: "synthetic-own-unit",
  ownArtifact: ".orchestra/skills/own/c3ludGhldGljLW93bi11bml0/SKILL.md",
  ownVersion: "b".repeat(64),
  nativeRevision: "0".repeat(40),
  delivery: "synthetic-delivery-evidence",
  operation: "synthetic-impact-delivery-operation",
  preparedDigest: "d".repeat(64),
  hostManifest: "synthetic-historical-host-read",
  originalManifest: "synthetic-original-delivery-manifest",
  session: "synthetic-impact-context-session",
} as const

export const syntheticImpactDelivery: AtlasImpactDelivery = {
  id: SYNTHETIC_IMPACT_HISTORY.delivery,
  sourceManifestId: SYNTHETIC_IMPACT_HISTORY.hostManifest,
  originalManifestId: SYNTHETIC_IMPACT_HISTORY.originalManifest,
  operationId: SYNTHETIC_IMPACT_HISTORY.operation,
  preparedDigest: SYNTHETIC_IMPACT_HISTORY.preparedDigest,
  member: "backend",
  receipt: {
    operationId: SYNTHETIC_IMPACT_HISTORY.operation,
    preparedDigest: SYNTHETIC_IMPACT_HISTORY.preparedDigest,
    kind: "context",
    state: "delivered",
    sessionId: SYNTHETIC_IMPACT_HISTORY.session,
    messageId: "synthetic-impact-context-message",
    started: true,
    paths: [],
    reason: null,
    recordedAt: SYNTHETIC.now,
  },
  sourceRefs: [{ kind: "pack", id: SYNTHETIC_IMPACT_HISTORY.nativeOwn, version: SYNTHETIC_IMPACT_HISTORY.ownVersion }],
  limitations: ["Recibo sintético de interface; nenhuma sessão, entrega ou execução ocorreu."],
}

// The two sides and their witnesses below are authored UI scenarios, not observations from Git or SCIP.
export function syntheticImpact(input: AtlasImpactInput, scenario: SyntheticImpactHistory = "legacy") {
  const history = scenario === "legacy" ? undefined : syntheticImpactHistory(scenario)
  const historySources =
    scenario === "empty"
      ? {
          ownership: { ...syntheticManifest.ownership, artifacts: [] },
          memory: { ...syntheticManifest.memory, eventIds: [], orientationEventIds: [] },
        }
      : {}
  const base = {
    ...syntheticManifest,
    ...historySources,
    manifestId: SYNTHETIC.baseManifest,
    code: { ...syntheticManifest.code!, mode: "git-tree" as const, revision: SYNTHETIC.base },
  }
  const head = {
    ...syntheticManifest,
    ...historySources,
    code: { ...syntheticManifest.code!, mode: "git-tree" as const },
  }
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
    resultId: scenario === "legacy" ? "synthetic-impact-result" : `synthetic-impact-${scenario}`,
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
    ...(history
      ? {
          hostManifest: history.hostManifest,
          layerReads: history.layerReads,
          orientations: history.orientations,
          deliveries: history.deliveries,
        }
      : {}),
    inclusions: [...inclusions, ...(history?.inclusions ?? [])],
    diffs,
    diffPresentation: {
      totalFiles: 2,
      returnedFiles: 2,
      omittedFiles: 0,
      maxFiles: 100,
      maxBytes: 204800,
      returnedBytes: new TextEncoder().encode(diffs.map((diff) => diff.patch).join("")).byteLength,
    },
    evidenceRefs: [base.manifestId, head.manifestId, ...(history ? [history.hostManifest.manifestId] : [])],
    unavailableLayers: scenario === "legacy" ? ["orientation", "context"] : scenario === "partial" ? ["context"] : [],
    limitations: [
      "Cenário sintético de interface; nenhum diff, índice ou caminho foi observado nativamente.",
      "Cobertura parcial e fontes de cada lado mantidas separadas.",
    ],
  })
}

function syntheticImpactHistory(scenario: Exclude<SyntheticImpactHistory, "legacy">) {
  const orientations: AtlasImpactOrientation[] =
    scenario !== "recorded" && scenario !== "unmatched"
      ? []
      : (
          [
            {
              id: SYNTHETIC_IMPACT_HISTORY.own,
              kind: "own-pack",
              revisionSide: "head",
              manifestId: SYNTHETIC.manifest,
              nativeId: SYNTHETIC_IMPACT_HISTORY.nativeOwn,
              version: SYNTHETIC_IMPACT_HISTORY.ownVersion,
              sourceRevision: SYNTHETIC_IMPACT_HISTORY.nativeRevision,
              artifacts: [
                {
                  path: SYNTHETIC_IMPACT_HISTORY.ownArtifact,
                  state: "available",
                  digest: SYNTHETIC_IMPACT_HISTORY.ownVersion,
                  bytes: 512,
                },
              ],
              status: "verified",
              limitations: ["Verificação sintética registrada para a revisão de destino; não é uma verificação atual."],
            },
            {
              id: SYNTHETIC_IMPACT_HISTORY.memory,
              kind: "memory-record",
              revisionSide: "head",
              manifestId: SYNTHETIC.manifest,
              nativeId: "synthetic-memory-event",
              version: "c".repeat(64),
              sourceRevision: null,
              artifacts: [
                {
                  path: ".atlas/members/backend/memory/observations.jsonl",
                  state: "available",
                  digest: "c".repeat(64),
                  bytes: 384,
                },
              ],
              status: "parsed",
              limitations: ["Registro sintético interpretado, sem verificação de atualização."],
            },
            {
              id: SYNTHETIC_IMPACT_HISTORY.hold,
              kind: "own-pack",
              revisionSide: "base",
              manifestId: SYNTHETIC.baseManifest,
              nativeId: "synthetic-stale-own-unit",
              version: "e".repeat(64),
              sourceRevision: SYNTHETIC_IMPACT_HISTORY.nativeRevision,
              artifacts: [{ path: "OWN-SNAPSHOT.json", state: "available", digest: "e".repeat(64), bytes: 256 }],
              status: "hold",
              limitations: ["historical-own-source-drift:synthetic-source"],
            },
          ] satisfies AtlasImpactOrientation[]
        ).filter((entry) => scenario === "recorded" || entry.status !== "hold")
  const deliveries = scenario === "recorded" || scenario === "unmatched" ? [syntheticImpactDelivery] : []
  const layer = (name: "orientation" | "context"): AtlasImpactLayerRead => ({
    id: `synthetic-${scenario}-${name}-reading`,
    sourceManifestIds:
      name === "orientation" ? [SYNTHETIC.baseManifest, SYNTHETIC.manifest] : [SYNTHETIC_IMPACT_HISTORY.hostManifest],
    state:
      scenario === "empty"
        ? "absent"
        : scenario === "partial"
          ? name === "orientation"
            ? "partial"
            : "unreadable"
          : scenario === "recorded" && name === "orientation"
            ? "partial"
            : "available",
    enumerated: scenario !== "partial",
    scanned:
      scenario === "empty"
        ? name === "orientation"
          ? 0
          : 3
        : scenario === "partial"
          ? null
          : name === "orientation"
            ? orientations.length
            : 1,
    matched: scenario === "recorded" ? (name === "orientation" ? orientations.length : deliveries.length) : 0,
    limitations:
      scenario === "partial"
        ? ["synthetic-historical-source-unreadable"]
        : scenario === "recorded" && name === "orientation"
          ? ["synthetic-held-orientation-record"]
          : [],
  })
  const inclusions: AtlasImpactInclusion[] =
    scenario !== "recorded"
      ? []
      : orientations.map((record) => ({
          id: `inclusion:${record.id}`,
          subjectRef: record.id,
          subjectKind: record.kind,
          originRef: SYNTHETIC.anchor,
          originKind: "code",
          layer: "orientation",
          cause: "orientation-composition",
          manifestId: record.manifestId,
          revisionSide: record.revisionSide,
          coverageRef: layer("orientation").id,
          witness: {
            kind: "orientation",
            orientationRef: record.id,
            viaInclusionId:
              record.kind === "memory-record"
                ? "synthetic-fact-change"
                : record.revisionSide === "base"
                  ? "synthetic-consumer-base"
                  : "synthetic-delta",
            relation: record.kind === "memory-record" ? "memory-grounding" : "source-anchor",
            sourceRef:
              record.kind === "memory-record"
                ? SYNTHETIC.fact
                : record.revisionSide === "base"
                  ? SYNTHETIC.consumer
                  : SYNTHETIC.anchor,
            sourceVersion: record.kind === "memory-record" ? "a".repeat(64) : "synthetic-source-blob",
          },
        }))
  if (scenario === "recorded")
    inclusions.push({
      id: "synthetic-delivery-inclusion",
      subjectRef: SYNTHETIC_IMPACT_HISTORY.session,
      subjectKind: "session",
      originRef: SYNTHETIC.anchor,
      originKind: "code",
      layer: "context",
      cause: "context-delivery",
      manifestId: SYNTHETIC_IMPACT_HISTORY.hostManifest,
      revisionSide: "head",
      coverageRef: layer("context").id,
      witness: {
        kind: "delivery",
        deliveryRef: SYNTHETIC_IMPACT_HISTORY.delivery,
        sourceManifestId: SYNTHETIC_IMPACT_HISTORY.hostManifest,
        viaInclusionId: `inclusion:${SYNTHETIC_IMPACT_HISTORY.own}`,
        relation: "references-pack",
        sourceRef: SYNTHETIC_IMPACT_HISTORY.nativeOwn,
        sourceVersion: SYNTHETIC_IMPACT_HISTORY.ownVersion,
      },
    })
  return {
    orientations,
    deliveries,
    inclusions,
    layerReads: { orientation: layer("orientation"), context: layer("context") },
    hostManifest: {
      schemaVersion: 1 as const,
      canonicalization: "atlas-read-tuples-v1" as const,
      manifestId: SYNTHETIC_IMPACT_HISTORY.hostManifest,
      projectId: SYNTHETIC.projectId,
      observationDigest: `synthetic-${scenario}-host-history-observation`,
      consistency: {
        state: "mixed" as const,
        sources: ["host-history"],
        limitations: ["Cenário sintético de histórico do host; nenhuma observação nativa ocorreu."],
      },
      host: {
        accessContextId: "synthetic-historical-host-access",
        enumeration: scenario === "partial" ? ("partial" as const) : ("complete" as const),
        operationArtifacts:
          scenario === "empty"
            ? ["blocked", "unknown", "materialized"].map((state) => ({
                path: `.orchestra/atlas-host/operations/synthetic-${state}.json`,
                state: "available" as const,
                digest: `synthetic-${state}-operation-digest`,
                bytes: 128,
              }))
            : deliveries.map((delivery) => ({
                path: `.orchestra/atlas-host/operations/${delivery.operationId}.json`,
                state: "available" as const,
                digest: "f".repeat(64),
                bytes: 256,
              })),
        preparationArtifacts: deliveries.map((delivery) => ({
          path: `.orchestra/atlas-host/preparations/${delivery.preparedDigest}.json`,
          state: "available" as const,
          digest: delivery.preparedDigest,
          bytes: 512,
        })),
        rejected: 0,
      },
    },
  }
}
