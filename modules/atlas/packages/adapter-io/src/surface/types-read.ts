// Browser-safe read contracts. IDs belonging to Atlas stay native; the manifest identifies one observation.

export interface AtlasSurfaceOptions {
  /** Supplied by the host. A directory basename is never a project identity. */
  readonly projectId?: string
  /** The host's read profile, not a claim about an authenticated actor. */
  readonly accessContextId?: string
  /** An absent store can still return a read-only catalog from the project's local Git index. */
  readonly structuralWhenAbsent?: boolean
}

export interface AtlasReadArtifact {
  readonly path: string
  readonly state: "available" | "missing" | "unreadable" | "invalid"
  /** Atlas identity over the exact bytes, not the native artifact's own identity. */
  readonly digest: string | null
  readonly bytes: number | null
}

export interface AtlasReadManifest {
  readonly schemaVersion: 1
  readonly canonicalization: "atlas-read-tuples-v1"
  readonly manifestId: string
  readonly projectId: string | null
  readonly code?: {
    readonly revision: string | null
    readonly tree: string | null
    readonly trackedDigest: string | null
    readonly mode: "git-index" | "git-tree"
    readonly enumeration: "complete" | "unavailable"
    /** The owner's mutable working tree was not consumed; git-tree uses an isolated pinned checkout. */
    readonly workingTreeConsumed: false
  }
  readonly index?: {
    readonly state: "available" | "missing" | "partial" | "unreadable"
    readonly digest: string
    /** Existing SCIP artifacts do not attest a source revision. Never infer HEAD. */
    readonly sourceRevision: string | null
    readonly artifacts: readonly AtlasReadArtifact[]
    readonly extractors: readonly {
      readonly artifact: string
      readonly name: string | null
      readonly version: string | null
      readonly arguments: readonly string[]
      readonly root: string
    }[]
  }
  readonly knowledge?: {
    readonly projection: AtlasReadArtifact & {
      readonly generation: number | null
      readonly sourceRevision: string | null
    }
    readonly staging: AtlasReadArtifact & { readonly generation: number | null; readonly sourceRevision: string | null }
    readonly casDigest: string
    readonly casArtifacts: readonly AtlasReadArtifact[]
    /** The snapshot reads mirrors for inspection, not the authoritative admission door. */
    readonly readMode: "inspection"
  }
  readonly ownership?: {
    readonly catalogVersion: string | null
    readonly catalogProjectId: string | null
    readonly snapshot: string | null
    readonly sourceRevision: string | null
    readonly artifacts: readonly AtlasReadArtifact[]
    readonly verification: "not-performed"
  }
  readonly memory?: {
    readonly digest: string
    readonly eventIds: readonly string[]
    readonly orientationEventIds: readonly string[]
    readonly rejected: number
    readonly unreadable: boolean
  }
  readonly host?: {
    readonly accessContextId: string
    readonly enumeration: "complete" | "partial" | "unavailable"
    readonly operationArtifacts: readonly AtlasReadArtifact[]
    readonly preparationArtifacts: readonly AtlasReadArtifact[]
    readonly rejected: number
  }
  readonly policy?: {
    readonly digest: string
    readonly artifact: AtlasReadArtifact
    readonly accessContextId: string | null
  }
  /** Identifies exactly the values returned even when independent source reads cannot be atomic. */
  readonly observationDigest: string
  readonly consistency: {
    readonly state: "coherent" | "mixed"
    readonly sources: readonly string[]
    readonly limitations: readonly string[]
  }
}

/** Completeness is relative to this declared universe, never to all possible source code. */
export interface AtlasCoverage {
  readonly classification: "complete" | "partial" | "unknown"
  readonly universe: {
    readonly scope: string
    readonly revisions: readonly string[]
    readonly granularity: "file"
    readonly relations: readonly ("contains" | "depends-on")[]
    readonly enumerated: boolean
    readonly accessContextId: string | null
  }
  readonly extraction: {
    readonly trackedFiles: number
    readonly indexedFiles: number
    readonly unindexedFiles: number
    readonly unsupportedFiles: number | null
    readonly failedArtifacts: number
    /** Resolution-record counts from the native deduplicated edge ledger, not source-token occurrences. */
    readonly unresolvedReferences: number
    readonly dynamicReferences: number
    readonly unmappedReferences: number
    readonly sourceRevisionKnown: boolean
  }
  readonly traversal: {
    readonly direction: "none" | "dependencies" | "dependents"
    readonly maxDepth: number | null
    readonly reached: number
    readonly completed: boolean
    readonly reason: string | null
  }
  readonly presentation: {
    readonly returned: number
    readonly aggregated: number
    readonly omitted: number
    readonly paginated: boolean
  }
  readonly reasons: readonly string[]
}

export interface AtlasCatalogNode {
  /** Native qualifiedPath, scoped by manifest.projectId. Never a fact or Own-unit identity. */
  readonly id: string
  readonly kind: "repo" | "directory" | "file"
  readonly path: string
  readonly parentId: string | null
  readonly label: string
  readonly tracked: boolean
  readonly indexed: boolean
  /** The index's native nodeHashOfPath; separate from the path identity. */
  readonly dependencyId: string | null
  /** Direct native territory assignment; null is uncovered/unavailable, never a default owner. */
  readonly territoryIndex: number | null
}

export interface AtlasCatalogEdge {
  readonly from: string
  readonly to: string
  readonly relation: "contains" | "depends-on"
  readonly source: "git-index" | "code-index"
}

export interface AtlasCatalog {
  readonly schemaVersion: 1
  readonly manifestId: string
  readonly rootId: "."
  readonly nodes: readonly AtlasCatalogNode[]
  /** Only resolved code edges; unresolved/dynamic references are counted in coverage. */
  readonly edges: readonly AtlasCatalogEdge[]
  readonly coverage: AtlasCoverage
}

export type AtlasOperationValue =
  | null
  | boolean
  | number
  | string
  | readonly AtlasOperationValue[]
  | { readonly [key: string]: AtlasOperationValue }

/** Analytical inputs only. Labels, viewport, timestamps and visual filters belong outside this object. */
export interface AtlasReadOperation {
  readonly kind: string
  readonly scope: string
  readonly granularity: string
  readonly relations: readonly string[]
  readonly direction: string
  readonly maxDepth: number | null
  readonly quantifier: string | null
  readonly predicates: AtlasOperationValue
  readonly policy: AtlasOperationValue
}

export interface AtlasReadOperationIdentity {
  readonly operation: AtlasReadOperation
  readonly operationDigest: string
  readonly manifestId: string
  readonly cacheKey: string
}
