import type { JsonValue } from "./types"

export type AtlasSnapshotInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type AtlasSnapshotOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly state: "empty" }
    | {
        readonly state: "ok"
        readonly readManifest?: {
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
            readonly workingTreeConsumed: false
          }
          readonly index?: {
            readonly state: "available" | "missing" | "partial" | "unreadable"
            readonly digest: string
            readonly sourceRevision: string | null
            readonly artifacts: ReadonlyArray<{
              readonly path: string
              readonly state: "available" | "missing" | "unreadable" | "invalid"
              readonly digest: string | null
              readonly bytes: number | null
            }>
            readonly extractors: ReadonlyArray<{
              readonly artifact: string
              readonly name: string | null
              readonly version: string | null
              readonly arguments: ReadonlyArray<string>
              readonly root: string
            }>
          }
          readonly knowledge?: {
            readonly projection: {
              readonly path: string
              readonly state: "available" | "missing" | "unreadable" | "invalid"
              readonly digest: string | null
              readonly bytes: number | null
              readonly generation: number | null
              readonly sourceRevision: string | null
            }
            readonly staging: {
              readonly path: string
              readonly state: "available" | "missing" | "unreadable" | "invalid"
              readonly digest: string | null
              readonly bytes: number | null
              readonly generation: number | null
              readonly sourceRevision: string | null
            }
            readonly casDigest: string
            readonly casArtifacts: ReadonlyArray<{
              readonly path: string
              readonly state: "available" | "missing" | "unreadable" | "invalid"
              readonly digest: string | null
              readonly bytes: number | null
            }>
            readonly readMode: "inspection"
          }
          readonly ownership?: {
            readonly catalogVersion: string | null
            readonly catalogProjectId: string | null
            readonly snapshot: string | null
            readonly sourceRevision: string | null
            readonly artifacts: ReadonlyArray<{
              readonly path: string
              readonly state: "available" | "missing" | "unreadable" | "invalid"
              readonly digest: string | null
              readonly bytes: number | null
            }>
            readonly verification: "not-performed"
          }
          readonly memory?: {
            readonly digest: string
            readonly eventIds: ReadonlyArray<string>
            readonly orientationEventIds: ReadonlyArray<string>
            readonly rejected: number
            readonly unreadable: boolean
          }
          readonly host?: {
            readonly accessContextId: string
            readonly enumeration: "complete" | "partial" | "unavailable"
            readonly operationArtifacts: ReadonlyArray<{
              readonly path: string
              readonly state: "available" | "missing" | "unreadable" | "invalid"
              readonly digest: string | null
              readonly bytes: number | null
            }>
            readonly preparationArtifacts: ReadonlyArray<{
              readonly path: string
              readonly state: "available" | "missing" | "unreadable" | "invalid"
              readonly digest: string | null
              readonly bytes: number | null
            }>
            readonly rejected: number
          }
          readonly policy?: {
            readonly digest: string
            readonly artifact: {
              readonly path: string
              readonly state: "available" | "missing" | "unreadable" | "invalid"
              readonly digest: string | null
              readonly bytes: number | null
            }
            readonly accessContextId: string | null
          }
          readonly observationDigest: string
          readonly consistency: {
            readonly state: "coherent" | "mixed"
            readonly sources: ReadonlyArray<string>
            readonly limitations: ReadonlyArray<string>
          }
        }
        readonly readOperation?: {
          readonly operation: {
            readonly kind: string
            readonly scope: string
            readonly granularity: string
            readonly relations: ReadonlyArray<string>
            readonly direction: string
            readonly maxDepth: number | null
            readonly quantifier: string | null
            readonly predicates: JsonValue
            readonly policy: JsonValue
          }
          readonly operationDigest: string
          readonly manifestId: string
          readonly cacheKey: string
        }
        readonly catalog?: {
          readonly schemaVersion: 1
          readonly manifestId: string
          readonly rootId: "."
          readonly nodes: ReadonlyArray<{
            readonly id: string
            readonly kind: "repo" | "directory" | "file"
            readonly path: string
            readonly parentId: string | null
            readonly label: string
            readonly tracked: boolean
            readonly indexed: boolean
            readonly dependencyId: string | null
            readonly territoryIndex: number | null
          }>
          readonly edges: ReadonlyArray<{
            readonly from: string
            readonly to: string
            readonly relation: "contains" | "depends-on"
            readonly source: "git-index" | "code-index"
          }>
          readonly coverage: {
            readonly classification: "complete" | "partial" | "unknown"
            readonly universe: {
              readonly scope: string
              readonly revisions: ReadonlyArray<string>
              readonly granularity: "file"
              readonly relations: ReadonlyArray<"contains" | "depends-on">
              readonly enumerated: boolean
              readonly accessContextId: string | null
            }
            readonly extraction: {
              readonly trackedFiles: number
              readonly indexedFiles: number
              readonly unindexedFiles: number
              readonly unsupportedFiles: number | null
              readonly failedArtifacts: number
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
            readonly reasons: ReadonlyArray<string>
          }
        }
        readonly project: string
        readonly head: string
        readonly builtAt: string
        readonly gen: number
        readonly stagingGen: number
        readonly identity: string | null
        readonly casObjects: number
        readonly policy: { readonly [x: string]: ReadonlyArray<string> }
        readonly t0Keywords: ReadonlyArray<string>
        readonly scip: boolean
        readonly tracked: {
          readonly projection: boolean
          readonly cas: number
          readonly staging: boolean
          readonly policy: boolean
          readonly memory: boolean
        }
        readonly sealed: number
        readonly casAudit: {
          readonly objects: number
          readonly referenced: number
          readonly missing: number
          readonly orphan: number
        }
        readonly generations: ReadonlyArray<string>
        readonly abstained: number
        readonly langs: { readonly [x: string]: number }
        readonly facts: ReadonlyArray<{
          readonly key: string
          readonly hash: string
          readonly claim: string
          readonly file: string
          readonly family: string
          readonly tier: string
          readonly scope: string
          readonly derivedAt: string
          readonly subtree: string
          readonly obvious: string | null
          readonly promoted: boolean
          readonly why: string | null
          readonly kind: string | null
          readonly authoring: string | null
          readonly storedFreshness: string | null
          readonly obviousBy: string | null
          readonly anchor: { readonly kind: string; readonly qualifiedPath: string } | null
          readonly slot: string | null
          readonly seal: string | null
          readonly supersededBy: string | null
          readonly sameAs: ReadonlyArray<string> | null
          readonly provenance: {
            readonly [x: string]: { readonly source: string; readonly trusted: boolean; readonly sha?: string | null }
          } | null
          readonly drift?: {
            readonly hunks: ReadonlyArray<{ readonly at: string; readonly lines: ReadonlyArray<string> }>
            readonly stat: string
            readonly commits: ReadonlyArray<readonly [string, string]>
          } | null
        }>
        readonly candidates: ReadonlyArray<{
          readonly key: string
          readonly hash: string
          readonly claim: string
          readonly file: string
          readonly family: string
          readonly tier: string
          readonly scope: string
          readonly derivedAt: string
          readonly subtree: string
          readonly obvious: string | null
          readonly promoted: boolean
          readonly why: string | null
          readonly kind: string | null
          readonly authoring: string | null
          readonly storedFreshness: string | null
          readonly obviousBy: string | null
          readonly anchor: { readonly kind: string; readonly qualifiedPath: string } | null
          readonly slot: string | null
          readonly seal: string | null
          readonly supersededBy: string | null
          readonly sameAs: ReadonlyArray<string> | null
          readonly provenance: {
            readonly [x: string]: { readonly source: string; readonly trusted: boolean; readonly sha?: string | null }
          } | null
          readonly drift?: {
            readonly hunks: ReadonlyArray<{ readonly at: string; readonly lines: ReadonlyArray<string> }>
            readonly stat: string
            readonly commits: ReadonlyArray<readonly [string, string]>
          } | null
        }>
        readonly dependents: { readonly [x: string]: ReadonlyArray<string> }
        readonly dependentCount: { readonly [x: string]: number }
        readonly children: { readonly [x: string]: ReadonlyArray<string> }
        readonly own: {
          readonly status: "READY" | "HOLD"
          readonly reason: string | null
          readonly snapshot: string | null
          readonly sourceRevision: string | null
          readonly sourcePaths: ReadonlyArray<string>
          readonly units: ReadonlyArray<JsonValue>
          readonly coverage: {
            readonly snapshot: string
            readonly sourceRevision: string
            readonly units: ReadonlyArray<string>
          } | null
          readonly skills: ReadonlyArray<{ readonly path: string; readonly size: number; readonly head: string }>
        } | null
        readonly memory: {
          readonly [x: string]: ReadonlyArray<{
            readonly eventId: string
            readonly seq: number
            readonly member: string
            readonly kind: string
            readonly text: string
            readonly scope: string | null
            readonly at: string | null
            readonly refs: ReadonlyArray<string>
            readonly entry: JsonValue
          }>
        }
        readonly orientation: ReadonlyArray<{
          readonly eventId: string
          readonly seq: number
          readonly channel: string
          readonly label: string
          readonly supersedes: ReadonlyArray<string>
        }>
        readonly territories: ReadonlyArray<{
          readonly name: string
          readonly owner: string
          readonly tier: string
          readonly globs: ReadonlyArray<string>
        }>
      }
}

export type AtlasReasoningInput = {
  readonly id: { readonly id: string }["id"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}
