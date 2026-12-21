import type { AtlasWorkspaceImpactEncoded } from "../wire"

export type AtlasWorkspaceExecuteInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly operationId: {
    readonly operationId: string
    readonly preparedDigest: string
    readonly destination: "session" | "worktree"
    readonly start: boolean
    readonly model?: { readonly providerID: string; readonly id: string }
  }["operationId"]
  readonly preparedDigest: {
    readonly operationId: string
    readonly preparedDigest: string
    readonly destination: "session" | "worktree"
    readonly start: boolean
    readonly model?: { readonly providerID: string; readonly id: string }
  }["preparedDigest"]
  readonly destination: {
    readonly operationId: string
    readonly preparedDigest: string
    readonly destination: "session" | "worktree"
    readonly start: boolean
    readonly model?: { readonly providerID: string; readonly id: string }
  }["destination"]
  readonly start: {
    readonly operationId: string
    readonly preparedDigest: string
    readonly destination: "session" | "worktree"
    readonly start: boolean
    readonly model?: { readonly providerID: string; readonly id: string }
  }["start"]
  readonly model?: {
    readonly operationId: string
    readonly preparedDigest: string
    readonly destination: "session" | "worktree"
    readonly start: boolean
    readonly model?: { readonly providerID: string; readonly id: string }
  }["model"]
}

export type AtlasWorkspaceExecuteOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | {
        readonly state: "ok"
        readonly receipt: {
          readonly operationId: string
          readonly preparedDigest: string
          readonly kind: "context" | "ownership" | "resume"
          readonly state: "delivered" | "materialized" | "blocked" | "unknown"
          readonly sessionId: string | null
          readonly messageId: string | null
          readonly started: boolean
          readonly paths: ReadonlyArray<string>
          readonly reason: string | null
          readonly recordedAt: string
        }
        readonly reconciled: boolean
      }
    | { readonly state: "conflict"; readonly reason: string }
    | { readonly state: "blocked"; readonly reason: string; readonly details: ReadonlyArray<string> }
}

export type AtlasWorkspaceOperationInput = {
  readonly id: { readonly id: string }["id"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type AtlasWorkspaceOperationOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | {
        readonly state: "ok"
        readonly request: {
          readonly operationId: string
          readonly preparedDigest: string
          readonly destination: "session" | "worktree"
          readonly start: boolean
          readonly model?: { readonly providerID: string; readonly id: string }
        }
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
        readonly receipt: {
          readonly operationId: string
          readonly preparedDigest: string
          readonly kind: "context" | "ownership" | "resume"
          readonly state: "delivered" | "materialized" | "blocked" | "unknown"
          readonly sessionId: string | null
          readonly messageId: string | null
          readonly started: boolean
          readonly paths: ReadonlyArray<string>
          readonly reason: string | null
          readonly recordedAt: string
        }
      }
    | { readonly state: "missing"; readonly operationId: string }
    | { readonly state: "blocked"; readonly reason: string; readonly details: ReadonlyArray<string> }
}

export type AtlasWorkspaceActivityInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type AtlasWorkspaceActivityOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly state: "ok"
    readonly receipts: ReadonlyArray<{
      readonly operationId: string
      readonly preparedDigest: string
      readonly kind: "context" | "ownership" | "resume"
      readonly state: "delivered" | "materialized" | "blocked" | "unknown"
      readonly sessionId: string | null
      readonly messageId: string | null
      readonly started: boolean
      readonly paths: ReadonlyArray<string>
      readonly reason: string | null
      readonly recordedAt: string
    }>
  }
}

export type AtlasWorkspaceImpactInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly executionId: {
    readonly executionId: string
    readonly base: string
    readonly head: string
    readonly scope: string
  }["executionId"]
  readonly base: {
    readonly executionId: string
    readonly base: string
    readonly head: string
    readonly scope: string
  }["base"]
  readonly head: {
    readonly executionId: string
    readonly base: string
    readonly head: string
    readonly scope: string
  }["head"]
  readonly scope: {
    readonly executionId: string
    readonly base: string
    readonly head: string
    readonly scope: string
  }["scope"]
}

export type AtlasWorkspaceImpactOutput = AtlasWorkspaceImpactEncoded
