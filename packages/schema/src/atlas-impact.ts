import { Schema } from "effect"
import { AtlasCoverage, AtlasReadManifest, AtlasReadOperation } from "./atlas-read"
import { NonNegativeInt } from "./schema"

const Strings = Schema.Array(Schema.String)
const Side = Schema.Literals(["base", "head"])
const Change = Schema.Literals(["added", "modified", "removed", "relation", "anchor-change"])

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
]).annotate({ identifier: "Atlas.ImpactWitness" })
export type AtlasImpactWitness = Schema.Schema.Type<typeof AtlasImpactWitness>

export const AtlasImpactInclusion = Schema.Struct({
  id: Schema.String,
  subjectRef: Schema.String,
  subjectKind: Schema.Literals(["code", "fact"]),
  originRef: Schema.String,
  originKind: Schema.Literals(["code", "fact"]),
  layer: Schema.Literals(["code", "knowledge"]),
  cause: Schema.Literals([
    "direct-change",
    "removal",
    "reverse-dependency",
    "knowledge-change",
    "composition-ancestor",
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
