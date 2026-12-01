import { Schema } from "effect"
import { AtlasCatalogNode, AtlasCoverage, AtlasReadManifest, AtlasReadOperationIdentity } from "./atlas-read"
import { AtlasFact } from "./atlas-screen"
import { NonNegativeInt, optional } from "./schema"

const Text = Schema.String.check(Schema.isMaxLength(16384))
const ID = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(4096))

export const AtlasQueryVerification = Schema.Struct({
  kind: Schema.Literals(["dependency", "count", "definition", "negation"]),
  target: ID,
  world: optional(Text),
  min: optional(NonNegativeInt),
  exact: optional(Schema.Boolean),
})

export const AtlasQueryOperation = Schema.Struct({
  mode: Schema.Literals(["facts", "dependents", "briefing", "verify"]),
  scope: ID,
  text: Text,
  maxDepth: Schema.NullOr(NonNegativeInt),
  verification: Schema.NullOr(AtlasQueryVerification),
}).annotate({ identifier: "Atlas.QueryOperation" })
export interface AtlasQueryOperation extends Schema.Schema.Type<typeof AtlasQueryOperation> {}

export const AtlasQueryPlanInput = Schema.Struct({
  question: Text,
  scope: ID,
  expectedManifestId: ID,
  providerID: ID,
  modelID: ID,
})
export interface AtlasQueryPlanInput extends Schema.Schema.Type<typeof AtlasQueryPlanInput> {}

export const AtlasQueryInput = Schema.Struct({
  operation: AtlasQueryOperation,
  expectedManifestId: ID,
  executionId: ID,
})
export interface AtlasQueryInput extends Schema.Schema.Type<typeof AtlasQueryInput> {}

const Refusal = Schema.Struct({
  state: Schema.Literals(["empty", "unavailable", "changed", "invalid"]),
  reason: Text,
  currentManifestId: optional(ID),
})

export const AtlasQueryPlanResult = Schema.Union([
  Refusal,
  Schema.Struct({
    state: Schema.Literal("planned"),
    operation: AtlasQueryOperation,
    manifestId: ID,
    interpretation: Text,
    sourceRefs: Schema.Array(ID),
  }),
]).annotate({ identifier: "Atlas.QueryPlanResult" })
export type AtlasQueryPlanResult = Schema.Schema.Type<typeof AtlasQueryPlanResult>

export const AtlasQueryResult = Schema.Union([
  Refusal,
  Schema.Struct({
    state: Schema.Literal("ok"),
    executionId: ID,
    operation: AtlasQueryOperation,
    identity: AtlasReadOperationIdentity,
    scope: AtlasCatalogNode,
    manifest: AtlasReadManifest,
    coverage: AtlasCoverage,
    facts: Schema.Array(AtlasFact),
    candidateKeys: Schema.Array(ID),
    objects: Schema.Array(AtlasCatalogNode),
    inclusions: Schema.Array(
      Schema.Struct({
        objectId: ID,
        originId: ID,
        manifestId: ID,
        path: Schema.Array(ID),
        depth: NonNegativeInt,
      }),
    ),
    verdict: Schema.NullOr(
      Schema.Struct({
        state: Schema.Literals(["proven", "refuted", "abstain"]),
        reason: Text,
        oracle: Text,
        target: Text,
      }),
    ),
    sourceRefs: Schema.Array(ID),
    elapsedMs: Schema.Finite,
  }),
]).annotate({ identifier: "Atlas.QueryResult" })
export type AtlasQueryResult = Schema.Schema.Type<typeof AtlasQueryResult>
