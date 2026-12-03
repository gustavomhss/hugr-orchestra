import { Schema } from "effect"
import { NonNegativeInt, optional } from "./schema"

const Strings = Schema.Array(Schema.String)
const NullableString = Schema.NullOr(Schema.String)
const NullableCount = Schema.NullOr(NonNegativeInt)

export const AtlasReadArtifact = Schema.Struct({
  path: Schema.String,
  state: Schema.Literals(["available", "missing", "unreadable", "invalid"]),
  digest: NullableString,
  bytes: NullableCount,
}).annotate({ identifier: "Atlas.ReadArtifact" })
export interface AtlasReadArtifact extends Schema.Schema.Type<typeof AtlasReadArtifact> {}

const KnowledgeArtifact = Schema.Struct({
  ...AtlasReadArtifact.fields,
  generation: NullableCount,
  sourceRevision: NullableString,
})

export const AtlasReadManifest = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  canonicalization: Schema.Literal("atlas-read-tuples-v1"),
  manifestId: Schema.String,
  projectId: NullableString,
  code: optional(
    Schema.Struct({
      revision: NullableString,
      tree: NullableString,
      trackedDigest: NullableString,
      mode: Schema.Literals(["git-index", "git-tree"]),
      enumeration: Schema.Literals(["complete", "unavailable"]),
      workingTreeConsumed: Schema.Literal(false),
    }),
  ),
  index: optional(
    Schema.Struct({
      state: Schema.Literals(["available", "missing", "partial", "unreadable"]),
      digest: Schema.String,
      sourceRevision: NullableString,
      artifacts: Schema.Array(AtlasReadArtifact),
      extractors: Schema.Array(
        Schema.Struct({
          artifact: Schema.String,
          name: NullableString,
          version: NullableString,
          arguments: Strings,
          root: Schema.String,
        }),
      ),
    }),
  ),
  knowledge: optional(
    Schema.Struct({
      projection: KnowledgeArtifact,
      staging: KnowledgeArtifact,
      casDigest: Schema.String,
      casArtifacts: Schema.Array(AtlasReadArtifact),
      readMode: Schema.Literal("inspection"),
    }),
  ),
  ownership: optional(
    Schema.Struct({
      catalogVersion: NullableString,
      catalogProjectId: NullableString,
      snapshot: NullableString,
      sourceRevision: NullableString,
      artifacts: Schema.Array(AtlasReadArtifact),
      verification: Schema.Literal("not-performed"),
    }),
  ),
  memory: optional(
    Schema.Struct({
      digest: Schema.String,
      eventIds: Strings,
      orientationEventIds: Strings,
      rejected: NonNegativeInt,
      unreadable: Schema.Boolean,
    }),
  ),
  host: optional(
    Schema.Struct({
      accessContextId: Schema.String,
      enumeration: Schema.Literals(["complete", "partial", "unavailable"]),
      operationArtifacts: Schema.Array(AtlasReadArtifact),
      preparationArtifacts: Schema.Array(AtlasReadArtifact),
      rejected: NonNegativeInt,
    }),
  ),
  policy: optional(
    Schema.Struct({
      digest: Schema.String,
      artifact: AtlasReadArtifact,
      accessContextId: NullableString,
    }),
  ),
  observationDigest: Schema.String,
  consistency: Schema.Struct({
    state: Schema.Literals(["coherent", "mixed"]),
    sources: Strings,
    limitations: Strings,
  }),
}).annotate({ identifier: "Atlas.ReadManifest" })
export interface AtlasReadManifest extends Schema.Schema.Type<typeof AtlasReadManifest> {}

export const AtlasCoverage = Schema.Struct({
  classification: Schema.Literals(["complete", "partial", "unknown"]),
  universe: Schema.Struct({
    scope: Schema.String,
    revisions: Strings,
    granularity: Schema.Literal("file"),
    relations: Schema.Array(Schema.Literals(["contains", "depends-on"])),
    enumerated: Schema.Boolean,
    accessContextId: NullableString,
  }),
  extraction: Schema.Struct({
    trackedFiles: NonNegativeInt,
    indexedFiles: NonNegativeInt,
    unindexedFiles: NonNegativeInt,
    unsupportedFiles: NullableCount,
    failedArtifacts: NonNegativeInt,
    unresolvedReferences: NonNegativeInt,
    dynamicReferences: NonNegativeInt,
    unmappedReferences: NonNegativeInt,
    sourceRevisionKnown: Schema.Boolean,
  }),
  traversal: Schema.Struct({
    direction: Schema.Literals(["none", "dependencies", "dependents"]),
    maxDepth: NullableCount,
    reached: NonNegativeInt,
    completed: Schema.Boolean,
    reason: NullableString,
  }),
  presentation: Schema.Struct({
    returned: NonNegativeInt,
    aggregated: NonNegativeInt,
    omitted: NonNegativeInt,
    paginated: Schema.Boolean,
  }),
  reasons: Strings,
}).annotate({ identifier: "Atlas.Coverage" })
export interface AtlasCoverage extends Schema.Schema.Type<typeof AtlasCoverage> {}

export const AtlasCatalogNode = Schema.Struct({
  id: Schema.String,
  kind: Schema.Literals(["repo", "directory", "file"]),
  path: Schema.String,
  parentId: NullableString,
  label: Schema.String,
  tracked: Schema.Boolean,
  indexed: Schema.Boolean,
  dependencyId: NullableString,
  territoryIndex: NullableCount,
}).annotate({ identifier: "Atlas.CatalogNode" })
export interface AtlasCatalogNode extends Schema.Schema.Type<typeof AtlasCatalogNode> {}

export const AtlasCatalogEdge = Schema.Struct({
  from: Schema.String,
  to: Schema.String,
  relation: Schema.Literals(["contains", "depends-on"]),
  source: Schema.Literals(["git-index", "code-index"]),
}).annotate({ identifier: "Atlas.CatalogEdge" })
export interface AtlasCatalogEdge extends Schema.Schema.Type<typeof AtlasCatalogEdge> {}

export const AtlasCatalog = Schema.Struct({
  schemaVersion: Schema.Literal(1),
  manifestId: Schema.String,
  rootId: Schema.Literal("."),
  nodes: Schema.Array(AtlasCatalogNode),
  edges: Schema.Array(AtlasCatalogEdge),
  coverage: AtlasCoverage,
}).annotate({ identifier: "Atlas.Catalog" })
export interface AtlasCatalog extends Schema.Schema.Type<typeof AtlasCatalog> {}

export const AtlasReadOperation = Schema.Struct({
  kind: Schema.String,
  scope: Schema.String,
  granularity: Schema.String,
  relations: Strings,
  direction: Schema.String,
  maxDepth: NullableCount,
  quantifier: NullableString,
  predicates: Schema.Json,
  policy: Schema.Json,
}).annotate({ identifier: "Atlas.ReadOperation" })
export interface AtlasReadOperation extends Schema.Schema.Type<typeof AtlasReadOperation> {}

export const AtlasReadOperationIdentity = Schema.Struct({
  operation: AtlasReadOperation,
  operationDigest: Schema.String,
  manifestId: Schema.String,
  cacheKey: Schema.String,
}).annotate({ identifier: "Atlas.ReadOperationIdentity" })
export interface AtlasReadOperationIdentity extends Schema.Schema.Type<typeof AtlasReadOperationIdentity> {}
