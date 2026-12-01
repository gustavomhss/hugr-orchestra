import type { JsonValue } from "./types"

export type AtlasWorkspaceSaveInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly kind: {
    readonly kind: "investigation" | "flow" | "screen-map" | "proposal"
    readonly payload: JsonValue
    readonly sourceRefs: ReadonlyArray<{
      readonly id: string
      readonly label?: string
      readonly kind?: string
      readonly path?: string
      readonly revision?: string
      readonly manifestId?: string
    }>
    readonly manifestRefs: ReadonlyArray<string>
    readonly normalizedOperation?: JsonValue
    readonly provenance: { readonly producer: string; readonly author?: string; readonly executionId: string }
    readonly title: string
    readonly expectedRevision: number
  }["kind"]
  readonly payload: {
    readonly kind: "investigation" | "flow" | "screen-map" | "proposal"
    readonly payload: JsonValue
    readonly sourceRefs: ReadonlyArray<{
      readonly id: string
      readonly label?: string
      readonly kind?: string
      readonly path?: string
      readonly revision?: string
      readonly manifestId?: string
    }>
    readonly manifestRefs: ReadonlyArray<string>
    readonly normalizedOperation?: JsonValue
    readonly provenance: { readonly producer: string; readonly author?: string; readonly executionId: string }
    readonly title: string
    readonly expectedRevision: number
  }["payload"]
  readonly sourceRefs: {
    readonly kind: "investigation" | "flow" | "screen-map" | "proposal"
    readonly payload: JsonValue
    readonly sourceRefs: ReadonlyArray<{
      readonly id: string
      readonly label?: string
      readonly kind?: string
      readonly path?: string
      readonly revision?: string
      readonly manifestId?: string
    }>
    readonly manifestRefs: ReadonlyArray<string>
    readonly normalizedOperation?: JsonValue
    readonly provenance: { readonly producer: string; readonly author?: string; readonly executionId: string }
    readonly title: string
    readonly expectedRevision: number
  }["sourceRefs"]
  readonly manifestRefs: {
    readonly kind: "investigation" | "flow" | "screen-map" | "proposal"
    readonly payload: JsonValue
    readonly sourceRefs: ReadonlyArray<{
      readonly id: string
      readonly label?: string
      readonly kind?: string
      readonly path?: string
      readonly revision?: string
      readonly manifestId?: string
    }>
    readonly manifestRefs: ReadonlyArray<string>
    readonly normalizedOperation?: JsonValue
    readonly provenance: { readonly producer: string; readonly author?: string; readonly executionId: string }
    readonly title: string
    readonly expectedRevision: number
  }["manifestRefs"]
  readonly normalizedOperation?: {
    readonly kind: "investigation" | "flow" | "screen-map" | "proposal"
    readonly payload: JsonValue
    readonly sourceRefs: ReadonlyArray<{
      readonly id: string
      readonly label?: string
      readonly kind?: string
      readonly path?: string
      readonly revision?: string
      readonly manifestId?: string
    }>
    readonly manifestRefs: ReadonlyArray<string>
    readonly normalizedOperation?: JsonValue
    readonly provenance: { readonly producer: string; readonly author?: string; readonly executionId: string }
    readonly title: string
    readonly expectedRevision: number
  }["normalizedOperation"]
  readonly provenance: {
    readonly kind: "investigation" | "flow" | "screen-map" | "proposal"
    readonly payload: JsonValue
    readonly sourceRefs: ReadonlyArray<{
      readonly id: string
      readonly label?: string
      readonly kind?: string
      readonly path?: string
      readonly revision?: string
      readonly manifestId?: string
    }>
    readonly manifestRefs: ReadonlyArray<string>
    readonly normalizedOperation?: JsonValue
    readonly provenance: { readonly producer: string; readonly author?: string; readonly executionId: string }
    readonly title: string
    readonly expectedRevision: number
  }["provenance"]
  readonly title: {
    readonly kind: "investigation" | "flow" | "screen-map" | "proposal"
    readonly payload: JsonValue
    readonly sourceRefs: ReadonlyArray<{
      readonly id: string
      readonly label?: string
      readonly kind?: string
      readonly path?: string
      readonly revision?: string
      readonly manifestId?: string
    }>
    readonly manifestRefs: ReadonlyArray<string>
    readonly normalizedOperation?: JsonValue
    readonly provenance: { readonly producer: string; readonly author?: string; readonly executionId: string }
    readonly title: string
    readonly expectedRevision: number
  }["title"]
  readonly expectedRevision: {
    readonly kind: "investigation" | "flow" | "screen-map" | "proposal"
    readonly payload: JsonValue
    readonly sourceRefs: ReadonlyArray<{
      readonly id: string
      readonly label?: string
      readonly kind?: string
      readonly path?: string
      readonly revision?: string
      readonly manifestId?: string
    }>
    readonly manifestRefs: ReadonlyArray<string>
    readonly normalizedOperation?: JsonValue
    readonly provenance: { readonly producer: string; readonly author?: string; readonly executionId: string }
    readonly title: string
    readonly expectedRevision: number
  }["expectedRevision"]
}

export type AtlasWorkspaceSaveOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly state: "ok"; readonly artifactId: string; readonly revision: number; readonly reconciled: boolean }
    | { readonly state: "conflict"; readonly currentRevision: number; readonly reason: string }
    | { readonly state: "missing"; readonly artifactId: string }
    | { readonly state: "unsupported"; readonly schemaVersion: number }
}

export type AtlasWorkspaceLabelInput = {
  readonly id: { readonly id: string }["id"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly title: { readonly title: string; readonly expectedRevision: number }["title"]
  readonly expectedRevision: { readonly title: string; readonly expectedRevision: number }["expectedRevision"]
}

export type AtlasWorkspaceLabelOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly state: "ok"; readonly artifactId: string; readonly revision: number; readonly reconciled: boolean }
    | { readonly state: "conflict"; readonly currentRevision: number; readonly reason: string }
    | { readonly state: "missing"; readonly artifactId: string }
    | { readonly state: "unsupported"; readonly schemaVersion: number }
}

export type AtlasWorkspaceQueryPlanInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly question: {
    readonly question: string
    readonly scope: string
    readonly expectedManifestId: string
    readonly providerID: string
    readonly modelID: string
  }["question"]
  readonly scope: {
    readonly question: string
    readonly scope: string
    readonly expectedManifestId: string
    readonly providerID: string
    readonly modelID: string
  }["scope"]
  readonly expectedManifestId: {
    readonly question: string
    readonly scope: string
    readonly expectedManifestId: string
    readonly providerID: string
    readonly modelID: string
  }["expectedManifestId"]
  readonly providerID: {
    readonly question: string
    readonly scope: string
    readonly expectedManifestId: string
    readonly providerID: string
    readonly modelID: string
  }["providerID"]
  readonly modelID: {
    readonly question: string
    readonly scope: string
    readonly expectedManifestId: string
    readonly providerID: string
    readonly modelID: string
  }["modelID"]
}

export type AtlasWorkspaceQueryPlanOutput = {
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
        readonly state: "planned"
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
        readonly manifestId: string
        readonly interpretation: string
        readonly sourceRefs: ReadonlyArray<string>
      }
}

export type AtlasWorkspaceQueryInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly operation: {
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
    readonly expectedManifestId: string
    readonly executionId: string
  }["operation"]
  readonly expectedManifestId: {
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
    readonly expectedManifestId: string
    readonly executionId: string
  }["expectedManifestId"]
  readonly executionId: {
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
    readonly expectedManifestId: string
    readonly executionId: string
  }["executionId"]
}
