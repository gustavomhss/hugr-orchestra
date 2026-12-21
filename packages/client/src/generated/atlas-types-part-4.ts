import type { JsonValue } from "./types"

export type AtlasMemoryDecideOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly state: "empty" }
    | {
        readonly state: "ok"
        readonly ok: boolean
        readonly rejected?: string | null
        readonly guidance: { readonly next: string; readonly invariant: string }
        readonly data?: { readonly id: string } | null
      }
}

export type AtlasTerritoryInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly name: {
    readonly name: string
    readonly owner: string
    readonly tier: "T0" | "T1" | "T2"
    readonly globs: ReadonlyArray<string>
    readonly token?: string | undefined
  }["name"]
  readonly owner: {
    readonly name: string
    readonly owner: string
    readonly tier: "T0" | "T1" | "T2"
    readonly globs: ReadonlyArray<string>
    readonly token?: string | undefined
  }["owner"]
  readonly tier: {
    readonly name: string
    readonly owner: string
    readonly tier: "T0" | "T1" | "T2"
    readonly globs: ReadonlyArray<string>
    readonly token?: string | undefined
  }["tier"]
  readonly globs: {
    readonly name: string
    readonly owner: string
    readonly tier: "T0" | "T1" | "T2"
    readonly globs: ReadonlyArray<string>
    readonly token?: string | undefined
  }["globs"]
  readonly token?: {
    readonly name: string
    readonly owner: string
    readonly tier: "T0" | "T1" | "T2"
    readonly globs: ReadonlyArray<string>
    readonly token?: string | undefined
  }["token"]
}

export type AtlasTerritoryOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly state: "empty" }
    | {
        readonly state: "ok"
        readonly ok: boolean
        readonly rejected?: string | null
        readonly guidance: { readonly next: string; readonly invariant: string }
        readonly data?: { readonly id: string } | null
      }
}

export type AtlasDelegateInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly questionIds: {
    readonly questionIds: ReadonlyArray<string>
    readonly providerID: string
    readonly modelID: string
  }["questionIds"]
  readonly providerID: {
    readonly questionIds: ReadonlyArray<string>
    readonly providerID: string
    readonly modelID: string
  }["providerID"]
  readonly modelID: {
    readonly questionIds: ReadonlyArray<string>
    readonly providerID: string
    readonly modelID: string
  }["modelID"]
}

export type AtlasDelegateOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly state: "empty" }
    | {
        readonly state: "ok"
        readonly drafted: ReadonlyArray<{
          readonly questionId: string
          readonly ok: boolean
          readonly rejected: string | null
        }>
      }
}

export type AtlasInstallInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type AtlasInstallOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly state: "ok"
    readonly installed: boolean
    readonly refusal: "already-installed" | "no-git" | "no-actor" | null
    readonly actor: string
    readonly scopes: ReadonlyArray<string>
    readonly gitignore: "installed" | "already-present" | "partial-repaired" | "failed" | null
    readonly index: {
      readonly scipRel: string
      readonly scip:
        | { readonly kind: "absent" }
        | { readonly kind: "unreadable"; readonly reason: string }
        | { readonly kind: "present"; readonly documents: number }
      readonly configured: ReadonlyArray<{
        readonly plan: {
          readonly lang: string
          readonly tool: string
          readonly args: ReadonlyArray<string>
          readonly version?: string | null
        }
        readonly files: number
      }>
      readonly holes: ReadonlyArray<{
        readonly plan: {
          readonly lang: string
          readonly tool: string
          readonly args: ReadonlyArray<string>
          readonly version?: string | null
        }
        readonly files: number
      }>
    } | null
  }
}

export type AtlasIndexInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type AtlasIndexOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly state: "empty" }
    | {
        readonly state: "ok"
        readonly ran: boolean
        readonly tool: string | null
        readonly exitCode: number | null
        readonly documents: number | null
        readonly message: string | null
      }
}

export type AtlasMineInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly providerID: { readonly providerID: string; readonly modelID: string; readonly ceiling: number }["providerID"]
  readonly modelID: { readonly providerID: string; readonly modelID: string; readonly ceiling: number }["modelID"]
  readonly ceiling: { readonly providerID: string; readonly modelID: string; readonly ceiling: number }["ceiling"]
}

export type AtlasMineOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly state: "empty" }
    | {
        readonly state: "ok"
        readonly sites: number
        readonly facts: number
        readonly complete: boolean
        readonly why: string | null
        readonly refusal: "contended" | "unreadable" | "untrusted" | null
      }
}

export type AtlasGenesisKnowledgeInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type AtlasGenesisKnowledgeOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly kind: "not-configured" }
    | {
        readonly kind: "knowledge"
        readonly generation: string
        readonly documents: ReadonlyArray<{
          readonly scope:
            | "orchestra.s1"
            | "orchestra.interfaces"
            | "orchestra.s3.agents"
            | "atlas-continuity-rag-genesis"
            | "s5-isolated-20261129"
          readonly key: string
          readonly title: string
          readonly layer: number
          readonly manifest: string
          readonly artifact: string
          readonly result: string
          readonly body: string
          readonly authority: string
          readonly receipt: string
          readonly reviews: ReadonlyArray<{
            readonly hash: string
            readonly reviewer: string
            readonly provenance: string
          }>
          readonly inputs: ReadonlyArray<{ readonly key: string; readonly version: string }>
          readonly evidence: ReadonlyArray<string>
          readonly gaps: ReadonlyArray<string>
          readonly text: string
        }>
      }
}

export type AtlasWorkspaceListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type AtlasWorkspaceListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | {
        readonly state: "ok"
        readonly revision: number
        readonly entries: ReadonlyArray<{
          readonly artifactId: string
          readonly kind: "investigation" | "flow" | "screen-map" | "proposal"
          readonly title: string
          readonly updatedAt: string
        }>
      }
    | { readonly state: "unsupported"; readonly schemaVersion: number }
}

export type AtlasWorkspaceReadInput = {
  readonly id: { readonly id: string }["id"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type AtlasWorkspaceReadOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | {
        readonly state: "ok"
        readonly artifact: {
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
          readonly schemaVersion: 1
          readonly projectId: string
          readonly accessContextId: string
          readonly artifactId: string
        }
      }
    | { readonly state: "missing"; readonly artifactId: string }
    | { readonly state: "unsupported"; readonly schemaVersion: number }
}
