// Host-only contracts for the first, deliberately narrow P1b profile.
// Nothing in this module grants authority, installs a runtime, or exposes a tool.
import type { Effect } from "effect"
import type { AppProcess, AppProcessError } from "../../process"
import type { BashOutput } from "../../tool/bash-output"
import type { VerificationContinuation as P0 } from "./verification-continuation"
import type { VerificationHost as P1 } from "./verification-host"
import type { VerificationReadPort as ReadPort } from "./verification-read-port"

export const profile = "linux-sealed-json/v1" as const
export const imageProtocol = "verification-image/v1" as const
export const d1Command = "python3 -m unittest" as const
export const d1Args = ["orchestra_candidate_json"] as const
export const oracleRef = "linux-sealed-json-oracle:v1" as const
export const maxPageBytes = 4096

export type ImageFile = { readonly path: string; readonly mode: "100644"; readonly bytesBase64: string }
/** Owner-supplied complete snapshots, not host paths, archives or caller Git config.
 * The custodian computes and verifies the identity of all bytes, base commit/body,
 * index and actual worktree. The initial profile excludes links, special files,
 * binaries in the worktree, helpers/attributes, untracked and unsupported forms. */
export type ImageInput = {
  readonly protocol: typeof imageProtocol
  readonly baseCommitBodyBase64: string
  readonly base: readonly ImageFile[]
  readonly index: readonly ImageFile[]
  readonly worktree: readonly ImageFile[]
}
/** Runtime-owned opaque identity: structural shape is not custody. */
export type SealedImage = {
  readonly protocol: typeof imageProtocol
  readonly imageDigest: string
  readonly fingerprint: P0.WorkspaceFingerprint
  readonly changes: readonly ReadPort.BlobProof[]
}
export type Enrollment = {
  readonly profile: typeof profile
  readonly binding: P0.PlanBinding
  readonly imageDigest: string
  readonly fingerprint: P0.WorkspaceFingerprint
  readonly epoch: number
  readonly accessRevision: number
  readonly expiresAt: number
}
/** Data to revalidate against a protected owner record, never a bearer capability.
 * The actual scope is taken from the owner-bound runner, not model arguments. */
export type OwnerScope = {
  readonly ownerSession: string
  readonly inputID: string
  readonly planID: string
  readonly parentAttemptID: string
  readonly leaseID: string
  readonly imageDigest: string
  readonly epoch: number
  readonly policyRevision: string
  readonly accessRevision: number
  readonly expiresAt: number
}
export type D1Request = {
  readonly parentAttemptID: string
  readonly messageID: string
  readonly callID: string
  readonly command: typeof d1Command
  readonly args: typeof d1Args
  readonly registration: object
}
export type D1Attestation = {
  readonly profile: typeof profile
  readonly scope: OwnerScope
  readonly messageID: string
  readonly callID: string
  readonly processRef: string
  readonly executable: "/usr/bin/python3"
  readonly argv: readonly ["-m", "unittest", "orchestra_candidate_json"]
  readonly runtimeDigest: string
  readonly nonInteractive: true
  readonly joined: true
  readonly isolated: true
  readonly exit: 0
  readonly capturedSha256: string
  readonly capturedBytes: number
  readonly oracleRef: typeof oracleRef
  readonly oracleProofRef: string
  readonly executedTests: number
  readonly testIDs: readonly string[]
  readonly before: P0.WorkspaceFingerprint
  readonly after: P0.WorkspaceFingerprint
}
/** Settled failure may have actual output but never an attestation of success.
 * A refused/unknown operation has no fabricated exit or bytes. */
export type D1Execution =
  | { readonly type: "settled"; readonly output: BashOutput.Output; readonly attestation?: D1Attestation }
  | { readonly type: "refused" | "unknown" }
export interface CustodyIO {
  readonly capture: () => Effect.Effect<ReadPort.Capture | undefined>
  readonly run: (command: ReadPort.Command) => Effect.Effect<AppProcess.RunResult, AppProcessError>
}
export interface CustodyRuntime {
  readonly available: Effect.Effect<boolean>
  readonly seal: (input: ImageInput) => Effect.Effect<SealedImage | undefined>
  /** Actual runtime-owned handle and metadata, not a structural DTO proof. */
  readonly verifyImage: (enrollment: Enrollment, image: SealedImage) => Effect.Effect<boolean>
  /** Verify a real successful attestation issued by this live custodian, never just receipt shape. */
  readonly verifyIssuedD1: (attestation: D1Attestation) => Effect.Effect<boolean>
  readonly withReadLease: (scope: OwnerScope, enrollment: Enrollment, image: SealedImage, intent: P0.ReadIntent,
    current: Effect.Effect<boolean>, use: (io: CustodyIO) => Effect.Effect<P1.ReadExecution>) =>
    Effect.Effect<P1.ReadExecution | undefined>
  readonly executeD1: (scope: OwnerScope, enrollment: Enrollment, image: SealedImage, request: D1Request,
    current: Effect.Effect<boolean>) => Effect.Effect<D1Execution>
}
export type ReservationRequest = P1.PreAdmissionRequest & { readonly parentAttemptID: string }
export type PromotionRequest = Omit<ReservationRequest, "registration">

export type Reservation = { readonly scope: OwnerScope; readonly enrollment: Enrollment; readonly admission: P1.PreAdmission }
/** Only an independently witnessed absence permits the ordinary manual path. A consumed, revoked, corrupt or unavailable admission holds. */
export type ReservationResult = { readonly kind: "reserved"; readonly value: Reservation } | { readonly kind: "absent" | "held" }
export type VerifiedD1Record = { readonly attestation: D1Attestation; readonly evidence: P0.CombinedEvidenceRef }
export type CommittedEvidence = {
  readonly scope: OwnerScope
  readonly receipt: P0.TestReceipt | P0.ReadReceipt
  readonly receiptDigest: string
}
/** The store's implementation must have a protected owner/authenticator and independent
 * monotonic witness; a row or self-hash alone is not an authority. No default instance. */
export interface PrivateStore {
  readonly admit: (enrollment: Enrollment, plan: P0.VerificationPlanV1, boundary: P0.Boundary,
    ownerProof: unknown) => Effect.Effect<P1.PreAdmission | undefined>
  readonly reserve: (request: ReservationRequest) => Effect.Effect<ReservationResult>
  /** Terminal protected disposition of an independently absent prior input; permits only promotion, never execution. */
  readonly authorizePromotion: (request: PromotionRequest) => Effect.Effect<boolean>
  /** Fresh owner/access check only; a completed candidate may remain readable. Never authorize an effect with this predicate. */
  readonly current: (scope: OwnerScope) => Effect.Effect<boolean>
  /** Live, process-local reservation and current action eligibility; false after completion/reopen/revocation. */
  readonly executionCurrent: (scope: OwnerScope) => Effect.Effect<boolean>
  /** Fresh owner and exact already-claimed pending read; can authenticate an actual joined receipt after its execution deadline. Never a new effect or decision grant. */
  readonly settlementCurrent: (scope: OwnerScope, intent: P0.ReadIntent) => Effect.Effect<boolean>
  readonly recordD1: (scope: OwnerScope, record: VerifiedD1Record) => Effect.Effect<boolean>
  readonly lookupD1: (scope: OwnerScope, messageID: string, callID: string) => Effect.Effect<VerifiedD1Record | undefined>
  /** Actual validated input events, never reconstructed from stored outputs. Rejected raw DTOs are never events. */
  readonly append: (scope: OwnerScope, transition: P1.PrivateTransition, witnesses: readonly P0.Event[],
    digest: string) => Effect.Effect<P1.DurableAck | undefined>
  /** Called only by the live runner after the real public read settlement returns. No process authority. */
  readonly confirmPublication: (scope: OwnerScope, receiptAck: P1.DurableAck) => Effect.Effect<boolean>
  readonly lookupCommittedEvidence: (scope: OwnerScope, step: P0.Step) => Effect.Effect<CommittedEvidence | undefined>
  /** Owner withdrawal before reserve is a durable terminal admission cancellation, not eventual absence. */
  readonly cancelAdmission: (enrollment: Enrollment, ownerProof: unknown) => Effect.Effect<boolean>
  readonly revoke: (scope: OwnerScope, ownerProof: unknown) => Effect.Effect<boolean>
}
export type StreamName = "combined" | "stdout" | "stderr"
export type EvidenceRequest = { readonly step: P0.Step; readonly stream: StreamName; readonly offset: number; readonly limit: number }
export type EvidencePage = {
  readonly step: P0.Step
  readonly stream: StreamName
  readonly receiptRef: string
  readonly evidenceRef: string
  readonly offset: number
  readonly bytes: number
  readonly totalBytes: number
  readonly sha256: string
  readonly base64: string
  readonly nextOffset?: number
  readonly complete: boolean
}
/** Stage originals privately; verify before candidate commit. External page access
 * resolves only authenticated committed receipt of the current owner scope. No
 * model-provided filesystem path, scope, ref-as-grant, or raw binder payload. */
export interface EvidenceReader {
  readonly retainTest: (scope: OwnerScope, attestation: D1Attestation, combined: string) =>
    Effect.Effect<P0.CombinedEvidenceRef | undefined>
  readonly retainRead: (scope: OwnerScope, input: ReadPort.RetainInput) => Effect.Effect<ReadPort.Retained | undefined>
  readonly verifyRetained: (scope: OwnerScope, receipt: P0.TestReceipt | P0.ReadReceipt) => Effect.Effect<boolean>
  readonly read: (scope: OwnerScope, request: EvidenceRequest) => Effect.Effect<EvidencePage | undefined>
}
