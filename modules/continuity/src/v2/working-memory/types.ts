import { SessionWorkingMemory } from "@orchestra/schema/session-working-memory"

/** Parsed artifact contracts are canonical in Schema; authority-bearing witnesses remain host-only. */
export const VERSION = SessionWorkingMemory.VERSION
export const SECTIONS = SessionWorkingMemory.SECTIONS
export const IDENTITY_ARGS = SessionWorkingMemory.IDENTITY_ARGS
export type Section = SessionWorkingMemory.Section
export type OwnerKind = SessionWorkingMemory.OwnerKind
export type SourceKind = SessionWorkingMemory.SourceKind
export type SourceStatus = SessionWorkingMemory.SourceStatus
export type IdentityArg = SessionWorkingMemory.IdentityArg
export type AliasHighWater = SessionWorkingMemory.AliasHighWater
export type Coverage = SessionWorkingMemory.Coverage
export type Boundary = SessionWorkingMemory.Boundary
export type SourceRef = SessionWorkingMemory.SourceRef
export type InventoryEntry = SessionWorkingMemory.InventoryEntry
export type Field = SessionWorkingMemory.Field
export type Fields = SessionWorkingMemory.Fields
export type ExactField = SessionWorkingMemory.ExactField
export type ExactLocation = SessionWorkingMemory.ExactLocation
export type Item = SessionWorkingMemory.Item
export type Retirement = SessionWorkingMemory.Retirement
export type Now = SessionWorkingMemory.Now
export type WorkingMemoryArtifact = SessionWorkingMemory.Artifact

export type MessageRole = "human" | "delegator" | "assistant" | "system" | "synthetic" | "other"
/** A host witness is the pre-validation common field shape of the portable
 * locator union. The domain checks its cross-field invariants before creating
 * the exact SourceRef; noncitable witnesses still enter the coverage digest. */
export type SourceWitness = Omit<SourceRef, never> & {
  readonly text?: string
  readonly output?: string
  readonly error?: string
  readonly identity?: Readonly<Partial<Record<IdentityArg, string>>>
  /** Closed physical message role for non-citable attachment/other parts, when different from kind. */
  readonly messageRole?: MessageRole
  /** Native closed tool identity and structured human question answer, never inferred from output text. */
  readonly toolName?: string
  readonly answerOf?: string
  readonly answerText?: string
  /** Immutable, host-authorized receipts; ongoing delegation status remains in live inventory. */
  readonly mutationPaths?: readonly string[]
  readonly delegation?: { readonly taskID: string; readonly member: string }
  /** Known complete raw payloads (including actual native argument objects), never
   * exact-field evidence. Metadata-only physical rows retain custodyDigest, not raw text. */
  readonly payloads?: readonly string[]
}
export type Caps = {
  readonly producerBytes: number
  readonly artifactBytes: number
  readonly renderBytes: number
  readonly sourceBytes: number
  readonly sources: number
  readonly items: number
  readonly ops: number
}
/** The adapter, not this reducer, proves the safe prefix is complete/owned, direct caller identity,
 * tool receipt meaning, and current authorization to read it. Sequence numbers may be sparse. */
export type HostWitness = {
  readonly sessionID: string
  readonly inputID: string
  readonly ownerKind: OwnerKind
  readonly boundary: Boundary
  readonly sources: readonly SourceWitness[]
  /** Actual direct input if it is newer than the compacted prefix. Never citable. */
  readonly currentInput?: SourceWitness
  readonly protectedIDs: readonly string[]
  readonly inventory: readonly InventoryEntry[]
  readonly caps: Caps
}
/** Exact last persisted receipt, independently supplied by the host. Not an authorization token. */
export type PriorAnchor = Pick<WorkingMemoryArtifact, "sessionID" | "inputID" | "ownerKind" | "owner" | "boundary" | "coverage" | "seal">
export type IncrementalHostWitness = Omit<HostWitness, "sources"> & {
  /** Complete accepted new cut, ordered by the host; sparse sequence is not completeness proof. */
  readonly newSources: readonly SourceWitness[]
  /** Exact canonical required prior witnesses, including the previous owner and proof-only companions. */
  readonly retainedSources: readonly SourceWitness[]
  readonly priorAnchor?: PriorAnchor
}
export type ApplyInput = { readonly host: HostWitness; readonly prior?: WorkingMemoryArtifact; readonly response: string }
export type IncrementalApplyInput = { readonly host: IncrementalHostWitness; readonly prior?: WorkingMemoryArtifact; readonly response: string }
/** Restart/open validation of one persisted artifact against its independently read exact receipt
 * and bounded historical witnesses. Does not grant live read/publication authority. */
export type RetainedValidationInput = {
  readonly artifact: WorkingMemoryArtifact
  readonly priorAnchor: PriorAnchor
  readonly retainedSources: readonly SourceWitness[]
  readonly caps: Caps
}
export type Reason = "invalid-json" | "invalid-shape" | "invalid-host" | "invalid-source" | "invalid-coverage" |
  "invalid-prior" | "invalid-seal" | "invalid-evidence" | "protected-item" | "invalid-dependency" | "invalid-now" |
  "invalid-inventory" | "raw-payload" | "limit-exceeded"
export type Result = { readonly ok: true; readonly artifact: WorkingMemoryArtifact } | { readonly ok: false; readonly reason: Reason }
