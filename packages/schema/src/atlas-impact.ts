import { Schema } from "effect"
import { AtlasCoverage, AtlasReadArtifact, AtlasReadManifest, AtlasReadOperation } from "./atlas-read"
import { AtlasHostReceipt } from "./atlas-host"
import { NonNegativeInt, optional } from "./schema"

const Strings = Schema.Array(Schema.String)
const Side = Schema.Literals(["base", "head"])
const Change = Schema.Literals(["added", "modified", "removed", "relation", "anchor-change"])

export const AtlasImpactLayerRead = Schema.Struct({
  id: Schema.String,
  sourceManifestIds: Strings,
  state: Schema.Literals(["available", "absent", "partial", "unreadable", "unavailable"]),
  enumerated: Schema.Boolean,
  scanned: Schema.NullOr(NonNegativeInt),
  matched: NonNegativeInt,
  limitations: Strings,
}).annotate({ identifier: "Atlas.ImpactLayerRead" })
export interface AtlasImpactLayerRead extends Schema.Schema.Type<typeof AtlasImpactLayerRead> {}

export const AtlasImpactOrientation = Schema.Struct({
  id: Schema.String,
  kind: Schema.Literals(["own-pack", "memory-record"]),
  revisionSide: Side,
  manifestId: Schema.String,
  nativeId: Schema.String,
  version: Schema.String,
  sourceRevision: Schema.NullOr(Schema.String),
  artifacts: Schema.Array(AtlasReadArtifact),
  status: Schema.Literals(["parsed", "verified", "hold"]),
  limitations: Strings,
}).annotate({ identifier: "Atlas.ImpactOrientation" })
export interface AtlasImpactOrientation extends Schema.Schema.Type<typeof AtlasImpactOrientation> {}

export const AtlasImpactDelivery = Schema.Struct({
  id: Schema.String,
  sourceManifestId: Schema.String,
  originalManifestId: Schema.String,
  operationId: Schema.String,
  preparedDigest: Schema.String,
  member: Schema.NullOr(Schema.String),
  receipt: AtlasHostReceipt,
  sourceRefs: Schema.Array(
    Schema.Struct({
      kind: Schema.Literals(["code", "fact", "pack", "memory"]),
      id: Schema.String,
      version: Schema.NullOr(Schema.String),
    }),
  ),
  limitations: Strings,
}).annotate({ identifier: "Atlas.ImpactDelivery" })
export interface AtlasImpactDelivery extends Schema.Schema.Type<typeof AtlasImpactDelivery> {}

export const AtlasImpactInput = Schema.Struct({
  executionId: Schema.String,
  base: Schema.String,
  head: Schema.String,
  /** Selects change origins; traversal still includes consumers outside this scope. */
  scope: Schema.String,
}).annotate({ identifier: "Atlas.ImpactInput" })
export interface AtlasImpactInput extends Schema.Schema.Type<typeof AtlasImpactInput> {}

export const AtlasImpactWitness = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("delta"),
    change: Change,
    path: Schema.String,
    before: Schema.NullOr(Schema.String),
    after: Schema.NullOr(Schema.String),
    source: Schema.Literals(["git-tree", "native-dependency-delta"]),
    relationChanges: Schema.Array(
      Schema.Struct({
        from: Schema.String,
        to: Schema.NullOr(Schema.String),
        kind: Schema.Literals(["resolved", "unresolved", "dynamic"]),
        revisionSide: Side,
        change: Schema.Literals(["added", "removed"]),
      }),
    ),
  }),
  Schema.Struct({
    kind: Schema.Literal("path"),
    /** Consumer → dependency, ending at the fixed change origin. */
    nodes: Strings,
    edges: Schema.Array(
      Schema.Struct({
        from: Schema.String,
        to: Schema.String,
        relation: Schema.Literal("depends-on"),
        source: Schema.Literal("code-index"),
      }),
    ),
  }),
  Schema.Struct({
    kind: Schema.Literal("fact"),
    factId: Schema.String,
    version: Schema.String,
    anchor: Schema.String,
    change: Change,
    source: Schema.Literal("projection"),
  }),
  Schema.Struct({
    kind: Schema.Literal("composition"),
    child: Schema.String,
    ancestors: Strings,
    rule: Schema.Literal("native-spatial-ancestor"),
  }),
  Schema.Struct({
    kind: Schema.Literal("orientation"),
    orientationRef: Schema.String,
    viaInclusionId: Schema.String,
    relation: Schema.Literals(["source-anchor", "fact-reference", "pack-composition", "memory-grounding"]),
    sourceRef: Schema.String,
    sourceVersion: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({
    kind: Schema.Literal("delivery"),
    deliveryRef: Schema.String,
    sourceManifestId: Schema.String,
    viaInclusionId: Schema.String,
    relation: Schema.Literals(["contains-source", "references-fact", "references-pack", "contains-memory-ref"]),
    sourceRef: Schema.String,
    sourceVersion: Schema.NullOr(Schema.String),
  }),
]).annotate({ identifier: "Atlas.ImpactWitness" })
export type AtlasImpactWitness = Schema.Schema.Type<typeof AtlasImpactWitness>

export const AtlasImpactInclusion = Schema.Struct({
  id: Schema.String,
  subjectRef: Schema.String,
  subjectKind: Schema.Literals(["code", "fact", "own-pack", "memory-record", "session"]),
  originRef: Schema.String,
  originKind: Schema.Literals(["code", "fact"]),
  layer: Schema.Literals(["code", "knowledge", "orientation", "context"]),
  cause: Schema.Literals([
    "direct-change",
    "removal",
    "reverse-dependency",
    "knowledge-change",
    "composition-ancestor",
    "orientation-composition",
    "context-delivery",
  ]),
  manifestId: Schema.String,
  revisionSide: Side,
  coverageRef: Schema.String,
  witness: AtlasImpactWitness,
}).annotate({ identifier: "Atlas.ImpactInclusion" })
export interface AtlasImpactInclusion extends Schema.Schema.Type<typeof AtlasImpactInclusion> {}

export const AtlasImpactReport = Schema.Struct({
  state: Schema.Literal("ok"),
  executionId: Schema.String,
  resultId: Schema.String,
  operation: AtlasReadOperation,
  revisions: Schema.Struct({ base: Schema.String, head: Schema.String }),
  manifests: Schema.Struct({ base: AtlasReadManifest, head: AtlasReadManifest }),
  coverage: Schema.Struct({ base: AtlasCoverage, head: AtlasCoverage, comparison: AtlasCoverage }),
  primitiveCoverage: Schema.Literals(["COMPLETE", "UNDER_APPROX"]),
  delta: Schema.Struct({
    changedUnits: Strings,
    removedUnits: Strings,
    knowledgeChangedUnits: Strings,
    nativeChangedBuckets: Strings,
  }),
  nodes: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      kind: Schema.Literals(["repo", "directory", "file"]),
      path: Schema.String,
      label: Schema.String,
      base: Schema.Boolean,
      head: Schema.Boolean,
    }),
  ),
  facts: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      version: Schema.String,
      anchor: Schema.String,
      claim: Schema.String,
      revisionSide: Side,
      manifestId: Schema.String,
    }),
  ),
  // Older saved comparisons predate these readers. Missing fields remain missing;
  // they must not decode into a verified empty history.
  hostManifest: optional(Schema.NullOr(AtlasReadManifest)),
  layerReads: optional(Schema.Struct({ orientation: AtlasImpactLayerRead, context: AtlasImpactLayerRead })),
  orientations: optional(Schema.Array(AtlasImpactOrientation)),
  deliveries: optional(Schema.Array(AtlasImpactDelivery)),
  inclusions: Schema.Array(AtlasImpactInclusion),
  diffs: Schema.Array(
    Schema.Struct({ path: Schema.String, patch: Schema.String, binary: Schema.Boolean, truncated: Schema.Boolean }),
  ),
  diffPresentation: Schema.Struct({
    totalFiles: NonNegativeInt,
    returnedFiles: NonNegativeInt,
    omittedFiles: NonNegativeInt,
    maxFiles: NonNegativeInt,
    maxBytes: NonNegativeInt,
    returnedBytes: NonNegativeInt,
  }),
  evidenceRefs: Strings,
  unavailableLayers: Schema.Array(Schema.Literals(["orientation", "context"])),
  limitations: Strings,
}).annotate({ identifier: "Atlas.ImpactReport" })
export interface AtlasImpactReport extends Schema.Schema.Type<typeof AtlasImpactReport> {}

export const AtlasImpactRefusal = Schema.Struct({
  state: Schema.Literals(["invalid", "unavailable"]),
  reason: Schema.String,
  revisionSide: Schema.NullOr(Side),
}).annotate({ identifier: "Atlas.ImpactRefusal" })
export interface AtlasImpactRefusal extends Schema.Schema.Type<typeof AtlasImpactRefusal> {}

export const AtlasImpactResult = Schema.Union([AtlasImpactReport, AtlasImpactRefusal]).annotate({
  identifier: "Atlas.ImpactResult",
})
export type AtlasImpactResult = Schema.Schema.Type<typeof AtlasImpactResult>
