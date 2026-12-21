import type { JsonValue } from "./types"

export type AtlasReasoningOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly state: "empty" }
    | { readonly state: "ok"; readonly id: string; readonly text: string }
    | { readonly state: "missing"; readonly id: string }
}

export type AtlasOwnInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly scope: string
  }["location"]
  readonly scope: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly scope: string
  }["scope"]
}

export type AtlasOwnOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly state: "empty" }
    | {
        readonly state: "ok"
        readonly scope: string
        readonly tool: string
        readonly pack: JsonValue
        readonly readRefusal: string | null
      }
}

export type AtlasHealthInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type AtlasHealthOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly state: "empty" }
    | {
        readonly state: "ok"
        readonly actor: string
        readonly provenance: "trusted" | "tracked-staging" | "tracked-provable"
        readonly readRefusal: string | null
        readonly readAdvisory: string | null
        readonly cas: {
          readonly objects: number
          readonly corrupt: ReadonlyArray<string>
          readonly unreadable: ReadonlyArray<string>
          readonly missing: ReadonlyArray<string>
          readonly orphan: number
          readonly referenced: number
          readonly sound: boolean
        }
        readonly proofs: {
          readonly sealedProven: number
          readonly reProven: number
          readonly broken: number
          readonly unverifiable: number
          readonly dangling: number
        }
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
        }
        readonly hotSet: number
      }
}

export type AtlasPromoteInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly token?: {
    readonly token?: string | undefined
    readonly nodeKeys?: ReadonlyArray<string> | undefined
  }["token"]
  readonly nodeKeys?: {
    readonly token?: string | undefined
    readonly nodeKeys?: ReadonlyArray<string> | undefined
  }["nodeKeys"]
}

export type AtlasPromoteOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly state: "empty" }
    | {
        readonly state: "ok"
        readonly read: boolean
        readonly refusal?: "contended" | "unreadable" | "untrusted" | null
        readonly candidates: number
        readonly promoted: number
        readonly refused: number
        readonly rows: ReadonlyArray<{
          readonly nodeKey: string
          readonly settled: boolean
          readonly id?: string | null
          readonly rejected?: string | null
        }>
        readonly held?: ReadonlyArray<string> | null
        readonly unknown?: ReadonlyArray<string> | null
      }
}

export type AtlasDraftInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly anchor: {
    readonly anchor: string
    readonly slot: string
    readonly claim: string
    readonly supersede?: boolean | undefined
    readonly token?: string | undefined
  }["anchor"]
  readonly slot: {
    readonly anchor: string
    readonly slot: string
    readonly claim: string
    readonly supersede?: boolean | undefined
    readonly token?: string | undefined
  }["slot"]
  readonly claim: {
    readonly anchor: string
    readonly slot: string
    readonly claim: string
    readonly supersede?: boolean | undefined
    readonly token?: string | undefined
  }["claim"]
  readonly supersede?: {
    readonly anchor: string
    readonly slot: string
    readonly claim: string
    readonly supersede?: boolean | undefined
    readonly token?: string | undefined
  }["supersede"]
  readonly token?: {
    readonly anchor: string
    readonly slot: string
    readonly claim: string
    readonly supersede?: boolean | undefined
    readonly token?: string | undefined
  }["token"]
}

export type AtlasDraftOutput = {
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
        readonly data?: {
          readonly draft: {
            readonly fact: JsonValue
            readonly rev: string
            readonly operation: "CREATE" | "UPDATE"
            readonly route: "auto-accept" | "full-ratify"
            readonly requires?: string | null
          }
          readonly check: {
            readonly wouldEmit: boolean
            readonly gates: ReadonlyArray<{
              readonly gate: "shape" | "truth" | "authz" | "ratify"
              readonly pass: boolean
              readonly reason?: string | null
              readonly remedy?: string | null
            }>
          } | null
        } | null
      }
}

export type AtlasEmitInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly fact: { readonly fact: unknown; readonly at: string; readonly token?: string | undefined }["fact"]
  readonly at: { readonly fact: unknown; readonly at: string; readonly token?: string | undefined }["at"]
  readonly token?: { readonly fact: unknown; readonly at: string; readonly token?: string | undefined }["token"]
}

export type AtlasEmitOutput = {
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
        readonly data?: {
          readonly emitted: boolean
          readonly id?: string | null
          readonly nodeKey?: string | null
          readonly rejected?: string | null
        } | null
      }
}

export type AtlasLinkInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly a: {
    readonly a: string
    readonly b: string
    readonly retract?: boolean | undefined
    readonly token?: string | undefined
  }["a"]
  readonly b: {
    readonly a: string
    readonly b: string
    readonly retract?: boolean | undefined
    readonly token?: string | undefined
  }["b"]
  readonly retract?: {
    readonly a: string
    readonly b: string
    readonly retract?: boolean | undefined
    readonly token?: string | undefined
  }["retract"]
  readonly token?: {
    readonly a: string
    readonly b: string
    readonly retract?: boolean | undefined
    readonly token?: string | undefined
  }["token"]
}

export type AtlasLinkOutput = {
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
        readonly data?: {
          readonly linked: boolean
          readonly rejected?: string | null
          readonly a?: string | null
          readonly b?: string | null
          readonly retracted?: boolean | null
        } | null
      }
}
