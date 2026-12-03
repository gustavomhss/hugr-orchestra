import type {
  AtlasCoverage,
  AtlasReadArtifact,
  AtlasReadManifest,
  AtlasReadOperation,
  AtlasSurfaceOptions,
} from "./types-read.js"

export interface AtlasImpactLayerRead {
  readonly id: string
  readonly sourceManifestIds: readonly string[]
  readonly state: "available" | "absent" | "partial" | "unreadable" | "unavailable"
  readonly enumerated: boolean
  readonly scanned: number | null
  readonly matched: number
  readonly limitations: readonly string[]
}

export interface AtlasImpactOrientation {
  readonly id: string
  readonly kind: "own-pack" | "memory-record"
  readonly revisionSide: AtlasImpactSide
  readonly manifestId: string
  readonly nativeId: string
  /** Exact historical skill-byte digest, or the native Memory event's contentHash. */
  readonly version: string
  readonly sourceRevision: string | null
  readonly artifacts: readonly AtlasReadArtifact[]
  readonly status: "parsed" | "verified" | "hold"
  readonly limitations: readonly string[]
}

export interface AtlasImpactDelivery {
  readonly id: string
  readonly sourceManifestId: string
  readonly originalManifestId: string
  readonly operationId: string
  readonly preparedDigest: string
  readonly member: string | null
  readonly receipt: {
    readonly operationId: string
    readonly preparedDigest: string
    readonly kind: "context" | "ownership" | "resume"
    readonly state: "delivered" | "materialized" | "blocked" | "unknown"
    readonly sessionId: string | null
    readonly messageId: string | null
    readonly started: boolean
    readonly paths: readonly string[]
    readonly reason: string | null
    readonly recordedAt: string
  }
  readonly sourceRefs: readonly {
    readonly kind: "code" | "fact" | "pack" | "memory"
    readonly id: string
    readonly version: string | null
  }[]
  readonly limitations: readonly string[]
}

export interface AtlasImpactInput {
  readonly executionId: string
  readonly base: string
  readonly head: string
  /** Change origins are scoped here; consumer discovery still visits the repository. */
  readonly scope: string
}

export type AtlasImpactSide = "base" | "head"
export type AtlasImpactChange = "added" | "modified" | "removed" | "relation" | "anchor-change"
export type AtlasImpactWitness =
  | {
      readonly kind: "delta"
      readonly change: AtlasImpactChange
      readonly path: string
      readonly before: string | null
      readonly after: string | null
      readonly source: "git-tree" | "native-dependency-delta"
      readonly relationChanges: readonly {
        readonly from: string
        readonly to: string | null
        readonly kind: "resolved" | "unresolved" | "dynamic"
        readonly revisionSide: AtlasImpactSide
        readonly change: "added" | "removed"
      }[]
    }
  | {
      readonly kind: "path"
      readonly nodes: readonly string[]
      readonly edges: readonly {
        readonly from: string
        readonly to: string
        readonly relation: "depends-on"
        readonly source: "code-index"
      }[]
    }
  | {
      readonly kind: "fact"
      readonly factId: string
      readonly version: string
      readonly anchor: string
      readonly change: AtlasImpactChange
      readonly source: "projection"
    }
  | {
      readonly kind: "composition"
      readonly child: string
      readonly ancestors: readonly string[]
      readonly rule: "native-spatial-ancestor"
    }
  | {
      readonly kind: "orientation"
      readonly orientationRef: string
      readonly viaInclusionId: string
      readonly relation: "source-anchor" | "fact-reference" | "pack-composition" | "memory-grounding"
      readonly sourceRef: string
      readonly sourceVersion: string | null
    }
  | {
      readonly kind: "delivery"
      readonly deliveryRef: string
      readonly sourceManifestId: string
      readonly viaInclusionId: string
      readonly relation: "contains-source" | "references-fact" | "references-pack" | "contains-memory-ref"
      readonly sourceRef: string
      readonly sourceVersion: string | null
    }

export interface AtlasImpactInclusion {
  readonly id: string
  readonly subjectRef: string
  readonly subjectKind: "code" | "fact" | "own-pack" | "memory-record" | "session"
  readonly originRef: string
  readonly originKind: "code" | "fact"
  readonly layer: "code" | "knowledge" | "orientation" | "context"
  readonly cause:
    | "direct-change"
    | "removal"
    | "reverse-dependency"
    | "knowledge-change"
    | "composition-ancestor"
    | "orientation-composition"
    | "context-delivery"
  readonly manifestId: string
  readonly revisionSide: AtlasImpactSide
  readonly coverageRef: string
  readonly witness: AtlasImpactWitness
}

export interface AtlasImpactReport {
  readonly state: "ok"
  readonly executionId: string
  readonly resultId: string
  readonly operation: AtlasReadOperation
  readonly revisions: { readonly base: string; readonly head: string }
  readonly manifests: { readonly base: AtlasReadManifest; readonly head: AtlasReadManifest }
  readonly coverage: { readonly base: AtlasCoverage; readonly head: AtlasCoverage; readonly comparison: AtlasCoverage }
  readonly primitiveCoverage: "COMPLETE" | "UNDER_APPROX"
  readonly delta: {
    readonly changedUnits: readonly string[]
    readonly removedUnits: readonly string[]
    readonly knowledgeChangedUnits: readonly string[]
    readonly nativeChangedBuckets: readonly string[]
  }
  readonly nodes: readonly {
    readonly id: string
    readonly kind: "repo" | "directory" | "file"
    readonly path: string
    readonly label: string
    readonly base: boolean
    readonly head: boolean
  }[]
  readonly facts: readonly {
    readonly id: string
    readonly version: string
    readonly anchor: string
    readonly claim: string
    readonly revisionSide: AtlasImpactSide
    readonly manifestId: string
  }[]
  /** Optional only for saved reports that predate the historical readers. New reports fill all four fields. */
  readonly hostManifest?: AtlasReadManifest | null
  readonly layerReads?: { readonly orientation: AtlasImpactLayerRead; readonly context: AtlasImpactLayerRead }
  readonly orientations?: readonly AtlasImpactOrientation[]
  readonly deliveries?: readonly AtlasImpactDelivery[]
  readonly inclusions: readonly AtlasImpactInclusion[]
  readonly diffs: AtlasImpactDiffRead["diffs"]
  readonly diffPresentation: AtlasImpactDiffRead["diffPresentation"]
  readonly evidenceRefs: readonly string[]
  readonly unavailableLayers: readonly ("orientation" | "context")[]
  readonly limitations: readonly string[]
}

export interface AtlasImpactRefusal {
  readonly state: "invalid" | "unavailable"
  readonly reason: string
  readonly revisionSide: AtlasImpactSide | null
}

export type AtlasImpactResult = AtlasImpactReport | AtlasImpactRefusal

export interface AtlasImpactDiffRead {
  readonly diffs: readonly {
    readonly path: string
    readonly patch: string
    readonly binary: boolean
    readonly truncated: boolean
  }[]
  readonly diffPresentation: {
    readonly totalFiles: number
    readonly returnedFiles: number
    readonly omittedFiles: number
    readonly maxFiles: number
    readonly maxBytes: number
    readonly returnedBytes: number
  }
  readonly limitations: readonly string[]
}

/** Host-only execution port. It never accepts arbitrary commands from the HTTP request. */
export interface AtlasImpactIndexerPlan {
  readonly tool: string
  readonly version: string
  readonly arguments: readonly string[]
  readonly output: string
  readonly files: number
}

export interface AtlasImpactIndexRequest {
  readonly directory: string
  readonly revision: string
  readonly plans: readonly AtlasImpactIndexerPlan[]
  readonly packageRoots: readonly string[]
}

export interface AtlasImpactIndexRun {
  readonly tool: string
  readonly version: string
  readonly arguments: readonly string[]
  readonly output: string
  readonly exitCode: number | null
  readonly reason: string | null
  readonly limitations: readonly string[]
}

export interface AtlasImpactOptions extends AtlasSurfaceOptions {
  /** Executes native pinned plans in a newly created revision checkout; never the owner's working tree. */
  readonly indexRevision?: (request: AtlasImpactIndexRequest) => Promise<readonly AtlasImpactIndexRun[]>
}
