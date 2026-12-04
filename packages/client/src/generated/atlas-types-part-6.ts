import type { JsonValue } from "./types"

export type AtlasWorkspaceQueryOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | {
        readonly state: "empty" | "unavailable" | "changed" | "invalid"
        readonly reason: string
        readonly currentManifestId?: string
      }
    | {
        readonly state: "ok"
        readonly executionId: string
        readonly operation: {
          readonly mode: "facts" | "dependents" | "briefing" | "verify"
          readonly scope: string
          readonly text: string
          readonly maxDepth: number | null
          readonly verification: {
            readonly kind: "dependency" | "count" | "definition" | "negation"
            readonly target: string
            readonly world?: string
            readonly min?: number
            readonly exact?: boolean
          } | null
        }
        readonly identity: {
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
        readonly scope: {
          readonly id: string
          readonly kind: "repo" | "directory" | "file"
          readonly path: string
          readonly parentId: string | null
          readonly label: string
          readonly tracked: boolean
          readonly indexed: boolean
          readonly dependencyId: string | null
          readonly territoryIndex: number | null
        }
        readonly manifest: {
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
        readonly candidateKeys: ReadonlyArray<string>
        readonly objects: ReadonlyArray<{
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
        readonly inclusions: ReadonlyArray<{
          readonly objectId: string
          readonly originId: string
          readonly manifestId: string
          readonly path: ReadonlyArray<string>
          readonly depth: number
        }>
        readonly verdict: {
          readonly state: "proven" | "refuted" | "abstain"
          readonly reason: string
          readonly oracle: string
          readonly target: string
        } | null
        readonly sourceRefs: ReadonlyArray<string>
        readonly elapsedMs: number
      }
}

export type AtlasWorkspacePrepareInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly request: {
    readonly request:
      | {
          readonly kind: "context"
          readonly scope: string
          readonly member: string
          readonly expectedManifestId: string
        }
      | { readonly kind: "ownership"; readonly scope: string; readonly expectedManifestId: string }
      | {
          readonly kind: "resume"
          readonly mode: "origin-bound" | "current-memory"
          readonly member: string
          readonly taskId: string
          readonly expectedManifestId: string
          readonly eventId?: string
          readonly attempt?: number
          readonly previousSessionId?: string
        }
  }["request"]
}

export type AtlasWorkspacePrepareOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | {
        readonly state: "prepared"
        readonly preview: {
          readonly preparedDigest: string
          readonly kind: "context" | "ownership" | "resume"
          readonly mode: "origin-bound" | "current-memory" | null
          readonly target: string
          readonly member: string | null
          readonly manifestId: string
          readonly memoryManifestId: string | null
          readonly governanceManifestId: string
          readonly origin: {
            readonly taskId: string | null
            readonly member: string | null
            readonly attempt: number | null
            readonly previousSessionId: string | null
            readonly eventId: string | null
            readonly contentHash: string | null
            readonly contextRefs: ReadonlyArray<string>
          }
          readonly prompt: string
          readonly files: ReadonlyArray<{
            readonly path: string
            readonly beforeDigest: string | null
            readonly afterDigest: string
            readonly content: string
          }>
          readonly limitations: ReadonlyArray<string>
        }
      }
    | { readonly state: "blocked"; readonly reason: string; readonly details: ReadonlyArray<string> }
}
