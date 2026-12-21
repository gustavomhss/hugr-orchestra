export type AtlasVerifyInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly kind: {
    readonly kind: string
    readonly target: string
    readonly scope: string
    readonly world?: string | undefined
    readonly min?: number | undefined
    readonly exact?: boolean | undefined
  }["kind"]
  readonly target: {
    readonly kind: string
    readonly target: string
    readonly scope: string
    readonly world?: string | undefined
    readonly min?: number | undefined
    readonly exact?: boolean | undefined
  }["target"]
  readonly scope: {
    readonly kind: string
    readonly target: string
    readonly scope: string
    readonly world?: string | undefined
    readonly min?: number | undefined
    readonly exact?: boolean | undefined
  }["scope"]
  readonly world?: {
    readonly kind: string
    readonly target: string
    readonly scope: string
    readonly world?: string | undefined
    readonly min?: number | undefined
    readonly exact?: boolean | undefined
  }["world"]
  readonly min?: {
    readonly kind: string
    readonly target: string
    readonly scope: string
    readonly world?: string | undefined
    readonly min?: number | undefined
    readonly exact?: boolean | undefined
  }["min"]
  readonly exact?: {
    readonly kind: string
    readonly target: string
    readonly scope: string
    readonly world?: string | undefined
    readonly min?: number | undefined
    readonly exact?: boolean | undefined
  }["exact"]
}

export type AtlasVerifyOutput = {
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
          readonly kind: "dependency" | "count" | "definition" | "negation"
          readonly verdict: "proven" | "refuted" | "abstain"
          readonly reason?: string | null
          readonly oracle: string
          readonly target: string
          readonly scope: string
        } | null
      }
}

export type AtlasReviewInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type AtlasReviewOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly state: "empty" }
    | {
        readonly state: "ok"
        readonly unreadable: boolean
        readonly held: ReadonlyArray<string>
        readonly proposals: ReadonlyArray<{
          readonly id: string
          readonly nodeKey: string
          readonly toTier: "T1" | "T0"
          readonly reason: string
          readonly by: string
          readonly at: string
        }>
        readonly memoryProposals: ReadonlyArray<{
          readonly id: string
          readonly member: string
          readonly rule: string
          readonly scope: string
          readonly by: string
          readonly at: string
        }>
        readonly interview: {
          readonly batch: ReadonlyArray<{
            readonly id: string
            readonly kind: "owner" | "tier" | "contested" | "intent"
            readonly subject: string
            readonly ask: string
            readonly rank: number
            readonly site: string
            readonly options: ReadonlyArray<string> | null
            readonly nodeKey: string | null
            readonly draft: {
              readonly answer: string
              readonly model: string
              readonly why: string
              readonly by: string
              readonly at: string
            } | null
          }>
          readonly deferred: number
        }
      }
}

export type AtlasHoldInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly nodeKey: { readonly nodeKey: string }["nodeKey"]
}

export type AtlasHoldOutput = {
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

export type AtlasReleaseInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly nodeKey: { readonly nodeKey: string }["nodeKey"]
}

export type AtlasReleaseOutput = {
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

export type AtlasProposeInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly nodeKey: { readonly nodeKey: string; readonly toTier: "T1" | "T0"; readonly reason: string }["nodeKey"]
  readonly toTier: { readonly nodeKey: string; readonly toTier: "T1" | "T0"; readonly reason: string }["toTier"]
  readonly reason: { readonly nodeKey: string; readonly toTier: "T1" | "T0"; readonly reason: string }["reason"]
}

export type AtlasProposeOutput = {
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

export type AtlasDecideInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly proposalId: {
    readonly proposalId: string
    readonly verdict: "ratified" | "rejected"
    readonly reason: string
    readonly token?: string | null
    readonly expectedHash?: string
  }["proposalId"]
  readonly verdict: {
    readonly proposalId: string
    readonly verdict: "ratified" | "rejected"
    readonly reason: string
    readonly token?: string | null
    readonly expectedHash?: string
  }["verdict"]
  readonly reason: {
    readonly proposalId: string
    readonly verdict: "ratified" | "rejected"
    readonly reason: string
    readonly token?: string | null
    readonly expectedHash?: string
  }["reason"]
  readonly token?: {
    readonly proposalId: string
    readonly verdict: "ratified" | "rejected"
    readonly reason: string
    readonly token?: string | null
    readonly expectedHash?: string
  }["token"]
  readonly expectedHash?: {
    readonly proposalId: string
    readonly verdict: "ratified" | "rejected"
    readonly reason: string
    readonly token?: string | null
    readonly expectedHash?: string
  }["expectedHash"]
}

export type AtlasDecideOutput = {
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

export type AtlasAnswerInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly questionId: {
    readonly questionId: string
    readonly answer: string
    readonly drafted?: { readonly model: string; readonly why: string } | undefined
  }["questionId"]
  readonly answer: {
    readonly questionId: string
    readonly answer: string
    readonly drafted?: { readonly model: string; readonly why: string } | undefined
  }["answer"]
  readonly drafted?: {
    readonly questionId: string
    readonly answer: string
    readonly drafted?: { readonly model: string; readonly why: string } | undefined
  }["drafted"]
}

export type AtlasAnswerOutput = {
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

export type AtlasMemoryDecideInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly proposalId: {
    readonly proposalId: string
    readonly verdict: "indexed" | "discarded"
    readonly rule?: string | undefined
    readonly scope?: string | undefined
  }["proposalId"]
  readonly verdict: {
    readonly proposalId: string
    readonly verdict: "indexed" | "discarded"
    readonly rule?: string | undefined
    readonly scope?: string | undefined
  }["verdict"]
  readonly rule?: {
    readonly proposalId: string
    readonly verdict: "indexed" | "discarded"
    readonly rule?: string | undefined
    readonly scope?: string | undefined
  }["rule"]
  readonly scope?: {
    readonly proposalId: string
    readonly verdict: "indexed" | "discarded"
    readonly rule?: string | undefined
    readonly scope?: string | undefined
  }["scope"]
}
