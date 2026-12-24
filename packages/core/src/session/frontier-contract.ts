export * as FrontierContract from "./frontier-contract"

import type { LLMRequest, ToolResultValue } from "@orchestra/llm"
import type { Effect } from "effect"
import type { Database } from "../database/database"
import type { PermissionV2 } from "../permission"

/** Opt-in only; the first profile observes native Maestro/backend and renders
 * recorded closed Maestro control state, never an execution grant. */
export type Mode = "off" | "shadow" | "facts"

/** One already-promoted direct input and its actual runner/Location boundary.
 * All string identities are internal; never serialize them into model facts or telemetry. */
export interface Cut {
  readonly sessionID: string
  readonly inputID: string
  readonly inputSeq: number
  readonly agentID: string
  readonly projectID: string
  readonly directory: string
  readonly workspaceID?: string
  readonly epochSeq: number
  readonly attemptID: string
}
export type Fact =
  | { readonly gate: "admission-recorded"; readonly state: "ORIENT" | "CLARIFY" | "READY_TO_DRAFT" }
  | { readonly gate: "plan-recorded"; readonly state: "PROPOSED" }
  | { readonly gate: "validation-recorded"; readonly state: "VALID" | "INVALID" | "HOLD" }
/** Closed state of a canonical record for the active input, not a current
 * worktree, review, authorization, original, approval or execution proof. */
export interface FactRecord {
  readonly fact: Fact
  readonly eventID: string
  readonly eventSeq: number
  readonly tool: "maestro_record_admission" | "maestro_record_plan_revision" | "maestro_record_validation"
}
export interface FactQuery { readonly cut: Cut; readonly through: number }
export type FactProvider = (input: FactQuery) => Effect.Effect<ReadonlyArray<FactRecord>>

/** Host-issued by canonical native read settlement, not persisted/model supplied.
 * Exact result digest is the original canonical normalized ToolResultValue,
 * before later history projection. A file revision is the acquired revision;
 * mutable-source freshness is NOT re-proved from the stored receipt. */
export interface ReadProof {
  readonly sessionID: string
  readonly agentID: string
  readonly assistantMessageID: string
  readonly callID: string
  readonly registration: object
  readonly resource: string
  readonly canonical: string
  readonly revision: string
  readonly resultSHA256: string
  readonly resultBytes: number
  readonly kind: "original" | "projection" | "reference" | "unknown"
}
export type ReadCapture = (proof: ReadProof) => void
/** Counts only. originalVisible = the exact original bytes at the acquired
 * revision are physically present on this normalized wire under current
 * read-only policy assessment; does NOT attest a fresh source or model attention. */
export interface ResidencyCounts {
  readonly issued: number
  readonly originalVisible: number
  readonly projectionVisible: number
  readonly referenceVisible: number
  readonly notVisible: number
  readonly unknown: number
  readonly accessUnavailable: number
  /** Subset of non-exact eligible original receipts with a mask known to the existing
   * Continuity engine. Membership is not proof of successful recall or why
   * the final wire lacks the original. */
  readonly knownMasked: number
}
export interface ResidencyTracker {
  /** A new capture closure is bound to the actual invocation cut. 32 max
   * receipts per active input, no persistence/resurrection across drain. */
  readonly capture: (cut: Cut) => ReadCapture
  readonly observe: (input: {
    readonly cut: Cut
    readonly wire: LLMRequest
    readonly db: Database.Interface["db"]
    readonly permissions: PermissionV2.Interface
    /** Initial profile requires explicit configured allow, not saved-only grants. */
    readonly configuredRules: PermissionV2.Ruleset
    readonly currentReadRegistration?: () => object | undefined
    readonly maskedResult?: (callID: string) => true | undefined
  }) => Effect.Effect<ResidencyCounts>
  readonly clear: () => void
}
export interface NativeCall {
  readonly assistantMessageID: string
  readonly callID: string
  readonly tool: string
}
/** Pure unique exact native assistant+tool-role result correlation. This
 * only observes the normalized view; journal/issuer/access remain separate. */
export type WireResult = (wire: LLMRequest, call: NativeCall) => ToolResultValue | undefined
