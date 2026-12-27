export * as VerificationContinuation from "./verification-continuation"

import type { Effect } from "effect"
import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import {
  bindingOf, boundaryOf, count, eventShape, fields, fingerprintOf, knownTests, oid, opaqueRef, planOf, protocol,
  readFailureReasons, safeArg, safeBinding, safeBoundary, safeFingerprint, sha, snapshotData, sortedPaths, strings,
} from "./verification-continuation-ingress"

export { copyVerificationData, MAX_VERIFICATION_PATHS, protocol } from "./verification-continuation-ingress"

// Internal host protocol. Nothing in this module authorizes or executes a tool,
// reconstructs a receipt from output text, or represents a provider turn.
export type ReadStep = "status" | "diff"
export type Step = "test" | ReadStep
export type KnownForegroundTest = (typeof knownTests)[number]

export type PlanBinding = {
  readonly planID: string
  readonly ownerSession: string
  readonly inputID: string
  readonly seatID: string
  readonly workspaceID: string
  readonly canonicalWorktree: string
  readonly canonicalRepo: string
  readonly policyRevision: string
  readonly authorizationRef: string
  readonly childReceiptRef: string
  readonly cardBinding: string
  readonly leaseID: string
}

/** Host-observed identity of the exact candidate. Paths are normalized, sorted and distinct.
 * pathsSha256 binds the independently verified regular-file bytes/modes, not a path-list summary.
 * An adapter must establish these facts under the exclusive lease; the reducer cannot observe Git.
 */
export type WorkspaceFingerprint = {
  readonly head: string
  readonly indexTree: string
  readonly candidateTree: string
  readonly changedPaths: readonly string[]
  readonly pathsSha256: string
}

export type VerificationPlanV1 = {
  readonly protocol: typeof protocol
  readonly binding: PlanBinding
  readonly baseHEAD: string
  readonly admittedPaths: readonly string[]
  readonly test: { readonly command: KnownForegroundTest; readonly args: readonly string[]; readonly oracleRef: string }
  readonly read: {
    readonly status: true
    readonly diff: true
    readonly fullEvidenceRequired: true
    readonly retryPolicyRef?: string
  }
  /** Includes D1 and every host attempt (even a refusal, failure or ambiguous attempt). */
  readonly limits: { readonly maxVisibleActions: number; readonly deadline: number }
}

/** A new host observation, not a permission decision supplied by the model.
 * idle means no concurrent tool effect, not that the Session's drain is idle.
 * remainingVisibleActions is the current normative allowance at observation time;
 * before dispatch we conservatively reserve the next call.
 */
export type Boundary = {
  readonly binding: PlanBinding
  readonly step: Step
  readonly now: number
  readonly remainingVisibleActions: number
  readonly authorized: boolean
  readonly materialized: boolean
  readonly exclusive: boolean
  readonly foreground: boolean
  readonly native: boolean
  readonly unscoped: boolean
  readonly workflowFree: boolean
  readonly unsteered: boolean
  readonly workspaceVerified: boolean
  readonly idle: boolean
  readonly authorityRef: string
  readonly fingerprint: WorkspaceFingerprint
}

type EvidenceAvailability = {
  readonly ref: string
  /** All bytes retained, read back and accessible to the authorized observer. */
  readonly complete: boolean
  readonly verified: boolean
  readonly available: boolean
}
export type ReadEvidenceRef = EvidenceAvailability & {
  readonly channel?: "separate"
  readonly stdoutSha256: string
  readonly stderrSha256: string
  readonly stdoutBytes: number
  readonly stderrBytes: number
}
/** Existing D1 bash results may have a single combined capture. Do not invent
 * two channel hashes when the durable producer only recorded the combination.
 */
export type CombinedEvidenceRef = EvidenceAvailability & {
  readonly channel: "combined"
  readonly combinedSha256: string
  readonly combinedBytes: number
}
export type EvidenceRef = ReadEvidenceRef | CombinedEvidenceRef
export type Outcome = "succeeded" | "refused" | "failed" | "interrupted" | "ambiguous"
type Attempt = {
  readonly protocol: typeof protocol
  readonly binding: PlanBinding
  readonly attemptID: string
  readonly callID: string
  readonly authorityRef: string
  readonly inputDigest: string
  readonly before: WorkspaceFingerprint
}
type Settlement<E extends EvidenceRef = EvidenceRef> = Attempt & {
  readonly receiptRef: string
  readonly after?: WorkspaceFingerprint
  readonly outcome: Outcome
  readonly exit?: number
  readonly timeout: boolean
  readonly truncated: boolean
  readonly evidence?: E
}

export type TestReceipt = Settlement & {
  readonly step: "test"
  readonly provenance: "provider-request"
  readonly executor: "orchestra"
  readonly providerExecuted: false
  readonly singleTool: true
  readonly tool: "bash"
  /** Adapter verified the registered, authorized, real single foreground execution
   * and trusted test oracle, including meaningful nonzero execution/coverage.
   * A provider exit code, summary, or command prefix alone is never this proof.
   */
  readonly settlementVerified: true
  readonly messageID: string
  readonly command: KnownForegroundTest
  readonly args: readonly string[]
  readonly oracle: TestOracle
}
export type TestOracle = {
  readonly ref: string
  readonly proofRef: string
  readonly verified: true
  readonly nonzero: true
  readonly executedTests?: number
}

export type ReadIntent = Attempt & {
  readonly step: ReadStep
  readonly provenance: "host-continuation"
  readonly paths: readonly string[]
}
export type ReadFailureReason = (typeof readFailureReasons)[number]
export type ReadReceipt = Settlement<ReadEvidenceRef> & {
  /** Redacted typed failure only; partial evidence is never candidate evidence. */
  readonly failureReason?: ReadFailureReason
  readonly step: ReadStep
  readonly provenance: "host-continuation"
  readonly observedChangedPaths?: readonly string[]
  /** Required for a successful diff, from trusted candidate observation and full diff bytes. */
  readonly candidateTree?: string
  readonly fullDiffSha256?: string
}
export type ReadPort = {
  /** Perform just the fixed step named by an already durable intent. The port
   * reauthorizes and holds the lease independently; it never consumes model argv.
   */
  readonly execute: (intent: ReadIntent) => Effect.Effect<ReadReceipt>
}

export type RetryAuthorization = {
  readonly policyRef: string
  readonly authorizationRef: string
  readonly previousAttemptID: string
  readonly verified: true
}
export type CandidateIdentity = {
  readonly protocol: typeof protocol
  readonly binding: PlanBinding
  readonly baseHEAD: string
  readonly observedIndexTree: string
  readonly candidateTree: string
  readonly permittedChangedPaths: readonly string[]
  readonly pathsSha256: string
  readonly statusSha256: string
  readonly diffSha256: string
  readonly testEvidence: EvidenceRef
  readonly testOracle: TestOracle
  readonly statusStderrSha256: string
  readonly diffStderrSha256: string
  readonly testReceiptRef: string
  readonly statusReceiptRef: string
  readonly diffReceiptRef: string
  readonly testEvidenceRef: string
  readonly statusEvidenceRef: string
  readonly diffEvidenceRef: string
  readonly candidateDigest: string
}

/** Fresh host verification that the exact retained bytes are still accessible
 * under current authority, not the old settlement's available flag.
 */
export type DecisionEvidenceProof = {
  readonly candidateDigest: string
  readonly proofRef: string
  readonly verified: true
  readonly testEvidence: EvidenceRef
  readonly statusEvidence: ReadEvidenceRef
  readonly diffEvidence: ReadEvidenceRef
}
export type EvidenceRevalidation = DecisionEvidenceProof

export type HoldReason =
  | "invalid-plan" | "boundary-mismatch" | "authority-changed" | "lease-lost" | "outside-contract"
  | "steered" | "concurrent-effect" | "deadline" | "clock-regressed" | "budget-exhausted" | "budget-changed"
  | "fingerprint-diverged" | "receipt-mismatch" | "missing-exit" | "nonzero-exit"
  | "timeout" | "truncated" | "incomplete-evidence" | "refused" | "failed" | "interrupted" | "ambiguous"
  | "ambiguous-crash" | "out-of-order" | "conflicting-receipt" | "conflicting-intent" | "retry-not-authorized"
  | "manual-hold" | "cancelled"

export type LedgerEntry =
  | { readonly type: "test-receipt"; readonly receipt: TestReceipt; readonly boundary: Boundary }
  | { readonly type: "read-intent"; readonly intent: ReadIntent; readonly retry?: RetryAuthorization }
  | { readonly type: "read-receipt"; readonly receipt: ReadReceipt; readonly boundary: Boundary }
  | { readonly type: "rejected-receipt"; readonly receiptDigest: string; readonly witnessDigest: string; readonly reason: HoldReason }
  | { readonly type: "hold"; readonly reason: HoldReason; readonly attemptID?: string }
  | { readonly type: "evidence-recheck"; readonly proof: DecisionEvidenceProof; readonly boundary: Boundary }

type Base = {
  readonly plan: VerificationPlanV1
  readonly fingerprint: WorkspaceFingerprint
  readonly lastNow: number
  readonly testAuthorityRef: string
  /** Original trusted pre-D1 allowance; never derive it from a post-test snapshot. */
  readonly admissionRemaining: number
  readonly remainingVisibleActions: number
  readonly visibleActions: number
  readonly ledger: readonly LedgerEntry[]
  readonly test?: TestReceipt
  readonly status?: ReadReceipt
  readonly diff?: ReadReceipt
}

export type State = Base & (
  | { readonly phase: "await-test" | "ready-status" | "ready-diff" }
  | { readonly phase: "status-pending" | "diff-pending"; readonly pending: ReadIntent }
  | { readonly phase: "await-decision"; readonly candidate: CandidateIdentity; readonly evidenceReady: boolean; readonly evidenceCheckRef?: string }
  | { readonly phase: "held"; readonly reason: HoldReason; readonly previous?: ReadIntent }
)

export type Event =
  | { readonly type: "test-settled"; readonly receipt: TestReceipt; readonly boundary: Boundary }
  | { readonly type: "plan-read"; readonly step: ReadStep; readonly attemptID: string; readonly callID: string; readonly boundary: Boundary }
  | { readonly type: "read-settled"; readonly receipt: ReadReceipt; readonly boundary: Boundary }
  | { readonly type: "reconcile-read"; readonly receipt: ReadReceipt; readonly boundary: Boundary;
      readonly reconciliation: { readonly receiptRef: string; readonly attemptID: string; readonly verified: true } }
  | { readonly type: "recover" }
  | { readonly type: "hold"; readonly reason: HoldReason }
  | { readonly type: "retry-read"; readonly step: ReadStep; readonly attemptID: string; readonly callID: string; readonly boundary: Boundary; readonly retry: RetryAuthorization }
  | { readonly type: "revalidate"; readonly boundary: Boundary }
  | { readonly type: "revalidate-evidence"; readonly boundary: Boundary; readonly evidence: DecisionEvidenceProof }

/** Only a newly created intent is returned in effect. Persist the entire
 * transition before executing it. In particular replay=true is NOT dispatch.
 * Persist held transitions even if accepted=false; their evidence is audit data.
 */
export type Transition = {
  readonly state: State
  readonly accepted: boolean
  readonly replay: boolean
  readonly reason?: HoldReason
  readonly effect?: ReadIntent
}

const copy = <T>(value: T): T => structuredClone(value)

// JSON journal roundtrips omit optional undefined fields. Equality still
// includes every actual field of the durable evidence, independent of key order.
function serial(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    typeof item === "object" && item !== null && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
      : item)
}
const digest = (value: unknown) => createHash("sha256").update(serial(value)).digest("hex")
function withoutUndefined(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutUndefined)
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)
      .map(([key, item]) => [key, withoutUndefined(item)]))
  return value
}
const exact = (left: unknown, right: unknown) => isDeepStrictEqual(withoutUndefined(left), withoutUndefined(right))

class AdmissionInputError extends Error {
  constructor(readonly reason: "invalid-plan" | "boundary-mismatch") {
    super("Invalid verification admission input: " + reason)
  }
}

export function testInputDigest(plan: VerificationPlanV1) {
  let normalized: VerificationPlanV1 | undefined
  try { normalized = planOf(snapshotData(plan)) } catch { /* Refuse structurally invalid input. */ }
  if (!normalized || !validPlan(normalized)) throw new AdmissionInputError("invalid-plan")
  return digest([protocol, "test", normalized.binding, normalized.baseHEAD, normalized.admittedPaths,
    normalized.test.command, normalized.test.args, normalized.test.oracleRef])
}
export function tryReadInputDigest(value: unknown): string | undefined {
  try {
    const input = fields(snapshotData(value), ["binding", "step", "paths", "before"],
      ["protocol", "attemptID", "callID", "authorityRef", "inputDigest", "provenance"])
    if (!input || (input.step !== "status" && input.step !== "diff") || !strings(input.paths) ||
      (input.protocol !== undefined && input.protocol !== protocol) ||
      (input.provenance !== undefined && input.provenance !== "host-continuation")) return
    const binding = bindingOf(input.binding)
    const before = fingerprintOf(input.before)
    const paths = input.paths
    if (!binding || !safeBinding(binding) || !before || !safeFingerprint(before) ||
      !sortedPaths(paths) || !paths.length || !before.changedPaths.length ||
      !before.changedPaths.every((item) => paths.includes(item)) ||
      (input.attemptID !== undefined && !opaqueRef(input.attemptID)) || (input.callID !== undefined && !opaqueRef(input.callID)) ||
      (input.authorityRef !== undefined && !opaqueRef(input.authorityRef)) || (input.inputDigest !== undefined && !sha(input.inputDigest))) return
    return digest([protocol, input.step, binding, before.head, paths, before])
  } catch { return undefined }
}
export function readInputDigest(input: Pick<ReadIntent, "binding" | "step" | "paths" | "before">) {
  const hash = tryReadInputDigest(input)
  if (!hash) throw new AdmissionInputError("invalid-plan")
  return hash
}

function validPlan(plan: VerificationPlanV1) {
  return plan.protocol === protocol && safeBinding(plan.binding) &&
    oid(plan.baseHEAD) && sortedPaths(plan.admittedPaths) && plan.admittedPaths.length > 0 &&
    knownTests.includes(plan.test.command) && opaqueRef(plan.test.oracleRef) && plan.test.args.every(safeArg) &&
    plan.read.status === true && plan.read.diff === true && plan.read.fullEvidenceRequired === true &&
    (plan.read.retryPolicyRef === undefined || opaqueRef(plan.read.retryPolicyRef)) &&
    count(plan.limits.maxVisibleActions) && plan.limits.maxVisibleActions >= 3 && count(plan.limits.deadline)
}

function validFingerprint(plan: VerificationPlanV1, f: WorkspaceFingerprint) {
  return safeFingerprint(f) && f.head === plan.baseHEAD && f.changedPaths.length > 0 &&
    f.changedPaths.every((item) => plan.admittedPaths.includes(item))
}

function boundaryFailure(state: Base, boundary: Boundary, step: Step, authorityRef?: string): HoldReason | undefined {
  if (boundary.step !== step || !exact(boundary.binding, state.plan.binding)) return "boundary-mismatch"
  if (boundary.authorized !== true || boundary.materialized !== true || !opaqueRef(boundary.authorityRef) ||
    (authorityRef !== undefined && boundary.authorityRef !== authorityRef)) return "authority-changed"
  if (boundary.exclusive !== true) return "lease-lost"
  if (boundary.native !== true || boundary.foreground !== true || boundary.unscoped !== true ||
    boundary.workflowFree !== true || boundary.workspaceVerified !== true) return "outside-contract"
  if (boundary.unsteered !== true) return "steered"
  if (boundary.idle !== true) return "concurrent-effect"
  if (!count(boundary.now) || boundary.now >= state.plan.limits.deadline) return "deadline"
  if (boundary.now < state.lastNow) return "clock-regressed"
  if (!count(boundary.remainingVisibleActions)) return "budget-exhausted"
  if (boundary.remainingVisibleActions > state.remainingVisibleActions) return "budget-changed"
  if (!validFingerprint(state.plan, boundary.fingerprint) || !exact(boundary.fingerprint, state.fingerprint))
    return "fingerprint-diverged"
}

function base(state: State): Base {
  return {
    plan: state.plan, fingerprint: state.fingerprint, lastNow: state.lastNow, testAuthorityRef: state.testAuthorityRef,
    admissionRemaining: state.admissionRemaining,
    remainingVisibleActions: state.remainingVisibleActions, visibleActions: state.visibleActions, ledger: state.ledger,
    ...(state.test ? { test: state.test } : {}), ...(state.status ? { status: state.status } : {}),
    ...(state.diff ? { diff: state.diff } : {}),
  }
}
function observed(state: State, boundary: Boundary): Base {
  return { ...base(state), lastNow: boundary.now, remainingVisibleActions: boundary.remainingVisibleActions }
}
function pending(state: State) {
  return state.phase === "status-pending" || state.phase === "diff-pending" ? state.pending :
    state.phase === "held" ? state.previous : undefined
}
function held(state: State, reason: HoldReason, accepted = false, next: Base = base(state), previous = pending(state)): Transition {
  return {
    state: { ...next, phase: "held", reason, ...(previous ? { previous } : {}),
      ledger: [...next.ledger, { type: "hold", reason, ...(previous ? { attemptID: previous.attemptID } : {}) }] },
    accepted, replay: false, reason,
  }
}
const accepted = (state: State, effect?: ReadIntent): Transition => ({ state, accepted: true, replay: false, ...(effect ? { effect: copy(effect) } : {}) })
const replay = (state: State): Transition => ({ state, accepted: true, replay: true })

function admitValidated(plan: VerificationPlanV1, boundary: Boundary): State {
  const state: State = {
    phase: "await-test", plan: copy(plan), fingerprint: copy(boundary.fingerprint), lastNow: boundary.now,
    testAuthorityRef: boundary.authorityRef,
    admissionRemaining: count(boundary.remainingVisibleActions) ? boundary.remainingVisibleActions : 0,
    remainingVisibleActions: count(boundary.remainingVisibleActions) ? boundary.remainingVisibleActions : 0,
    visibleActions: 0, ledger: [],
  }
  const failure = !validPlan(plan) ? "invalid-plan" : boundaryFailure(state, boundary, "test")
  return failure ? held(state, failure).state : state
}

export type AdmissionResult =
  | { readonly type: "admitted"; readonly state: State }
  | { readonly type: "refused"; readonly reason: HoldReason; readonly state?: State }

/** Untyped boundary for trusted-port ingress. The original admission must be
 * observed and retained PRE-D1. A malformed/cyclic proposal has no State at all.
 */
export function admitUnknown(plan: unknown, boundary: unknown): AdmissionResult {
  let decodedPlan: VerificationPlanV1 | undefined
  try { decodedPlan = planOf(snapshotData(plan)) } catch { /* No untrusted state. */ }
  if (!decodedPlan || !validPlan(decodedPlan)) return { type: "refused", reason: "invalid-plan" }
  let decodedBoundary: Boundary | undefined
  try { decodedBoundary = boundaryOf(snapshotData(boundary)) } catch { /* No untrusted state. */ }
  if (!decodedBoundary || !safeBoundary(decodedBoundary) || !exact(decodedBoundary.binding, decodedPlan.binding))
    return { type: "refused", reason: "boundary-mismatch" }
  if (!validFingerprint(decodedPlan, decodedBoundary.fingerprint)) return { type: "refused", reason: "fingerprint-diverged" }
  const state = admitValidated(decodedPlan, decodedBoundary)
  return state.phase === "held" ? { type: "refused", reason: state.reason, state } : { type: "admitted", state }
}

/** Convenience for typed trusted in-process callers. At external/runtime
 * admission use admitUnknown, which never manufactures malformed state.
 */
export function admit(plan: VerificationPlanV1, boundary: Boundary): State {
  const result = admitUnknown(plan, boundary)
  if (result.type === "admitted") return result.state
  if (result.state) return result.state
  // Retain the original typed in-process contract for well-shaped invalid
  // plans: a HOLD is inspectable, with no capability to dispatch. Unknown
  // runtime admission above never materializes such untrusted data as State.
  if (result.reason === "invalid-plan") {
    try {
      const p = planOf(snapshotData(plan))
      const b = boundaryOf(snapshotData(boundary))
      if (p && b && safeBoundary(b) && exact(p.binding, b.binding) && !validPlan(p)) return admitValidated(p, b)
    } catch { /* A structurally malformed typed caller is still refused below. */ }
  }
  throw new AdmissionInputError(result.reason === "boundary-mismatch" ? "boundary-mismatch" : "invalid-plan")
}

function evidenceFailure(receipt: Settlement): HoldReason | undefined {
  if (receipt.outcome === "refused") return "refused"
  if (receipt.outcome === "interrupted") return "interrupted"
  if (receipt.outcome === "ambiguous") return "ambiguous"
  if (receipt.timeout !== false) return "timeout"
  if (receipt.truncated !== false) return "truncated"
  if (receipt.outcome !== "succeeded") return "failed"
  if (receipt.exit === undefined || !Number.isInteger(receipt.exit)) return "missing-exit"
  if (receipt.exit !== 0) return "nonzero-exit"
  const e = receipt.evidence
  if (!e || !opaqueRef(e.ref) || e.complete !== true || e.verified !== true || e.available !== true)
    return "incomplete-evidence"
  if (e.channel === "combined") {
    if (!sha(e.combinedSha256) || !count(e.combinedBytes)) return "incomplete-evidence"
  } else if ((e.channel !== undefined && e.channel !== "separate") || !sha(e.stdoutSha256) || !sha(e.stderrSha256) ||
    !count(e.stdoutBytes) || !count(e.stderrBytes)) return "incomplete-evidence"
}

function matchesReceipt(receipt: Settlement, intent: Attempt) {
  return receipt.protocol === protocol && opaqueRef(receipt.receiptRef) &&
    exact(receipt.binding, intent.binding) && receipt.attemptID === intent.attemptID && receipt.callID === intent.callID &&
    receipt.authorityRef === intent.authorityRef && receipt.inputDigest === intent.inputDigest && exact(receipt.before, intent.before)
}

function existingReceipt(state: State, receipt: TestReceipt | ReadReceipt) {
  return state.ledger.find((entry) => (entry.type === "test-receipt" || entry.type === "read-receipt") &&
    (entry.receipt.attemptID === receipt.attemptID || entry.receipt.callID === receipt.callID || entry.receipt.receiptRef === receipt.receiptRef))
}

// Rejected DTOs never enter the ledger as receipts, even when only a known
// field, scope binding or witness is malformed. Digests permit exact rejection
// replay without retaining raw input in the private state.
const rejection = (receipt: unknown, boundary: unknown, reason: HoldReason) =>
  ({ type: "rejected-receipt" as const, receiptDigest: digest([receipt]), witnessDigest: digest([boundary]), reason })
function rejectedBefore(state: State, receipt: unknown, boundary: unknown) {
  const receiptDigest = digest([receipt])
  const witnessDigest = digest([boundary])
  return state.ledger.find((entry) => entry.type === "rejected-receipt" &&
    entry.receiptDigest === receiptDigest && entry.witnessDigest === witnessDigest)
}
function receiptConflict(state: State, receipt: unknown, boundary: unknown, reason: HoldReason): Transition {
  const prior = rejectedBefore(state, receipt, boundary)
  if (prior?.type === "rejected-receipt")
    return { state, accepted: false, replay: true, reason: prior.reason }
  return held(state, reason, false, { ...base(state), ledger: [...state.ledger, rejection(receipt, boundary, reason)] })
}
function scopedReceiptFailure(state: State, receipt: TestReceipt | ReadReceipt, boundary: Boundary): HoldReason | undefined {
  if (!exact(receipt.binding, state.plan.binding)) return "receipt-mismatch"
  if (!exact(boundary.binding, state.plan.binding) || boundary.step !== receipt.step) return "boundary-mismatch"
  if (receipt.authorityRef !== boundary.authorityRef) return "authority-changed"
  const paths = state.fingerprint.changedPaths
  if (!exact(receipt.before.changedPaths, paths) || !exact(boundary.fingerprint.changedPaths, paths) ||
    (receipt.after !== undefined && !exact(receipt.after.changedPaths, paths)) ||
    (receipt.step !== "test" && receipt.observedChangedPaths !== undefined && !exact(receipt.observedChangedPaths, paths)))
    return "fingerprint-diverged"
}

function finishTest(state: State, receipt: TestReceipt, boundary: Boundary): Transition {
  if (state.phase !== "await-test") return receiptConflict(state, receipt, boundary, "out-of-order")
  const plan = state.plan
  if (receipt.step !== "test" || receipt.provenance !== "provider-request" || receipt.executor !== "orchestra" ||
    receipt.providerExecuted !== false || receipt.singleTool !== true || receipt.tool !== "bash" || receipt.settlementVerified !== true ||
    !opaqueRef(receipt.messageID) || !opaqueRef(receipt.attemptID) || !opaqueRef(receipt.callID) ||
    receipt.command !== plan.test.command || !exact(receipt.args, plan.test.args) ||
    !receipt.oracle || receipt.oracle.ref !== plan.test.oracleRef || !opaqueRef(receipt.oracle.proofRef) ||
    receipt.oracle.verified !== true || receipt.oracle.nonzero !== true ||
    (receipt.oracle.executedTests !== undefined && (!count(receipt.oracle.executedTests) || receipt.oracle.executedTests === 0)) ||
    !matchesReceipt(receipt, { protocol, binding: plan.binding, attemptID: receipt.attemptID, callID: receipt.callID,
      authorityRef: state.testAuthorityRef, inputDigest: testInputDigest(plan), before: state.fingerprint }))
    return receiptConflict(state, receipt, boundary, "receipt-mismatch")
  // A real settled D1 remains in the ledger even if its result, or a later
  // observed boundary, blocks continuation. No additional test is dispatched.
  const stored = copy(receipt)
  const invalidBoundary = boundaryFailure(state, boundary, "test", state.testAuthorityRef) ??
    (boundary.remainingVisibleActions !== state.admissionRemaining - 1 ? "budget-changed" : undefined)
  const next = { ...(invalidBoundary ? base(state) : observed(state, boundary)),
    ledger: [...state.ledger, { type: "test-receipt" as const, receipt: stored, boundary: copy(boundary) }], visibleActions: state.visibleActions + 1 }
  const failure = invalidBoundary ??
    (receipt.after !== undefined && !exact(receipt.before, receipt.after) ? "fingerprint-diverged" : undefined) ??
    evidenceFailure(receipt) ?? (receipt.after ? undefined : "fingerprint-diverged") ??
    (boundary.remainingVisibleActions < 2 ? "budget-exhausted" : undefined)
  if (failure) return held(state, failure, true, next)
  return accepted({ ...next, test: stored, phase: "ready-status" })
}

function usedAttempt(state: State, attemptID: string, callID: string) {
  return state.ledger.some((entry) =>
    (entry.type === "read-intent" && (entry.intent.attemptID === attemptID || entry.intent.callID === callID)) ||
    ((entry.type === "test-receipt" || entry.type === "read-receipt") &&
      (entry.receipt.attemptID === attemptID || entry.receipt.callID === callID)))
}

const retryable = new Set<HoldReason>([
  "timeout", "truncated", "missing-exit", "nonzero-exit", "failed", "interrupted", "ambiguous", "ambiguous-crash", "incomplete-evidence",
])

function planRead(state: State, event: Extract<Event, { type: "plan-read" | "retry-read" }>): Transition {
  const b = event.boundary
  const retry = event.type === "retry-read" ? event.retry : undefined
  if (event.step !== "status" && event.step !== "diff") return held(state, "out-of-order")
  const inFlight = state.phase === "status-pending" || state.phase === "diff-pending" ? state.pending : undefined
  if (inFlight && inFlight.attemptID === event.attemptID && inFlight.callID === event.callID) {
    const prior = state.ledger.find((entry) => entry.type === "read-intent" && entry.intent.attemptID === event.attemptID)
    if (prior?.type === "read-intent" && exact(prior.retry, retry) && inFlight.step === event.step && b.step === event.step &&
      exact(b.binding, inFlight.binding) && b.authorityRef === inFlight.authorityRef && exact(b.fingerprint, inFlight.before)) {
      // The exact original precharge event is replayable; a fresh unfavorable
      // observation is not ignored just because the attempt ID is unchanged.
      const failure = boundaryFailure({ ...base(state), remainingVisibleActions: state.remainingVisibleActions + 1 },
        b, inFlight.step, inFlight.authorityRef)
      return failure ? held(state, failure) : replay(state)
    }
    return held(state, "conflicting-intent")
  }
  if (retry) {
    if (state.phase !== "held" || !retryable.has(state.reason) || !state.previous || state.previous.step !== event.step ||
      state.previous.authorityRef !== b.authorityRef || state.previous.attemptID !== retry.previousAttemptID ||
      !state.plan.read.retryPolicyRef || state.plan.read.retryPolicyRef !== retry.policyRef ||
      retry.authorizationRef !== state.plan.binding.authorizationRef || retry.verified !== true)
      return held(state, "retry-not-authorized")
  } else if (state.phase !== (event.step === "status" ? "ready-status" : "ready-diff")) {
    return held(state, "out-of-order")
  }
  if (!state.test || (event.step === "diff" && !state.status)) return held(state, "out-of-order")
  if (!opaqueRef(event.attemptID) || !opaqueRef(event.callID) || usedAttempt(state, event.attemptID, event.callID))
    return held(state, "conflicting-intent")
  const failure = boundaryFailure(state, b, event.step, retry && state.phase === "held" ? state.previous?.authorityRef : undefined)
  if (failure) return held(state, failure)
  const needed = event.step === "status" ? 2 : 1
  if (state.visibleActions + needed > state.plan.limits.maxVisibleActions || b.remainingVisibleActions < needed)
    return held(state, "budget-exhausted")
  const intent: ReadIntent = copy({
    protocol, binding: state.plan.binding, step: event.step, attemptID: event.attemptID, callID: event.callID,
    authorityRef: b.authorityRef, inputDigest: readInputDigest({ binding: state.plan.binding, step: event.step,
      paths: state.plan.admittedPaths, before: state.fingerprint }),
    before: state.fingerprint, paths: state.plan.admittedPaths, provenance: "host-continuation",
  })
  const next: State = {
    ...observed(state, b), phase: event.step === "status" ? "status-pending" : "diff-pending", pending: intent,
    visibleActions: state.visibleActions + 1, remainingVisibleActions: b.remainingVisibleActions - 1,
    ledger: [...state.ledger, { type: "read-intent", intent, ...(retry ? { retry: copy(retry) } : {}) }],
  }
  return accepted(next, intent)
}

function candidate(state: Base, test: TestReceipt, status: ReadReceipt, diff: ReadReceipt): CandidateIdentity | undefined {
  if (!test.evidence || !status.evidence || !diff.evidence || !diff.fullDiffSha256) return
  const identity = {
    protocol, binding: state.plan.binding, baseHEAD: state.plan.baseHEAD, observedIndexTree: state.fingerprint.indexTree,
    candidateTree: state.fingerprint.candidateTree, permittedChangedPaths: state.fingerprint.changedPaths,
    pathsSha256: state.fingerprint.pathsSha256, statusSha256: status.evidence.stdoutSha256, diffSha256: diff.fullDiffSha256,
    testEvidence: test.evidence, testOracle: test.oracle,
    statusStderrSha256: status.evidence.stderrSha256, diffStderrSha256: diff.evidence.stderrSha256,
    testReceiptRef: test.receiptRef, statusReceiptRef: status.receiptRef, diffReceiptRef: diff.receiptRef,
    testEvidenceRef: test.evidence.ref, statusEvidenceRef: status.evidence.ref, diffEvidenceRef: diff.evidence.ref,
  }
  return copy({ ...identity, candidateDigest: digest(identity) })
}

function finishRead(state: State, receipt: ReadReceipt, boundary: Boundary): Transition {
  const intent = state.phase === "status-pending" || state.phase === "diff-pending" ? state.pending : undefined
  if (!intent) return receiptConflict(state, receipt, boundary, "out-of-order")
  if (receipt.provenance !== "host-continuation" || receipt.step !== intent.step || !matchesReceipt(receipt, intent))
    return receiptConflict(state, receipt, boundary, "receipt-mismatch")
  const stored = copy(receipt)
  const invalidBoundary = boundaryFailure(state, boundary, intent.step, intent.authorityRef) ??
    (boundary.remainingVisibleActions !== state.remainingVisibleActions ? "budget-changed" : undefined)
  const next = { ...(invalidBoundary ? base(state) : observed(state, boundary)),
    ledger: [...state.ledger, { type: "read-receipt" as const, receipt: stored, boundary: copy(boundary) }] }
  const failure = invalidBoundary ??
    (receipt.failureReason !== undefined && (!readFailureReasons.includes(receipt.failureReason) || receipt.outcome === "succeeded")
      ? "incomplete-evidence" : undefined) ??
    (receipt.after !== undefined && !exact(receipt.before, receipt.after) ? "fingerprint-diverged" : undefined) ??
    (receipt.observedChangedPaths !== undefined && !exact(receipt.observedChangedPaths, state.fingerprint.changedPaths) ? "fingerprint-diverged" : undefined) ??
    (receipt.step === "diff" && receipt.candidateTree !== undefined && receipt.candidateTree !== state.fingerprint.candidateTree ? "fingerprint-diverged" : undefined) ??
    (receipt.step === "diff" && receipt.fullDiffSha256 !== undefined && receipt.evidence !== undefined &&
      receipt.fullDiffSha256 !== receipt.evidence.stdoutSha256 ? "receipt-mismatch" : undefined) ??
    evidenceFailure(receipt) ?? (receipt.after ? undefined : "fingerprint-diverged") ??
    (receipt.observedChangedPaths !== undefined && (receipt.evidence?.stdoutBytes ?? 0) > 0 &&
      (receipt.step !== "diff" || (receipt.candidateTree === state.fingerprint.candidateTree &&
      receipt.fullDiffSha256 === receipt.evidence?.stdoutSha256)) ? undefined : "incomplete-evidence")
  if (failure) return held(state, failure, true, next, intent)
  const clean = next
  if (receipt.step === "status") return accepted({ ...clean, status: stored, phase: "ready-diff" })
  if (!state.test || !state.status) return held(state, "out-of-order", false, clean, intent)
  const identity = candidate(clean, state.test, state.status, stored)
  return identity ? accepted({ ...clean, diff: stored, phase: "await-decision", candidate: identity, evidenceReady: false })
    : held(state, "incomplete-evidence", true, clean, intent)
}

function receiptReplay(state: State, recorded: Extract<LedgerEntry, { type: "test-receipt" | "read-receipt" }>, boundary: Boundary): Transition {
  // A historical witness is an idempotent ledger observation, even after the
  // plan has progressed. A different witness is new authority information;
  // recheck against the current state and never spend or resurrect a receipt.
  if (exact(recorded.boundary, boundary)) return replay(state)
  const failure = boundaryFailure(state, boundary, recorded.receipt.step, recorded.receipt.authorityRef) ??
    (boundary.remainingVisibleActions !== state.remainingVisibleActions ? "budget-changed" : undefined)
  if (failure) return held(state, failure)
  if (state.phase === "held") return { state: { ...state, ...observed(state, boundary) }, accepted: false, replay: false, reason: state.reason }
  if (state.phase === "await-decision")
    return accepted({ ...observed(state, boundary), phase: "await-decision", candidate: state.candidate, evidenceReady: false })
  return accepted({ ...state, ...observed(state, boundary) })
}

function reduceValidated(state: State, event: Event): Transition {
  if (event.type === "test-settled" || event.type === "read-settled" || event.type === "reconcile-read") {
    const scope = scopedReceiptFailure(state, event.receipt, event.boundary)
    if (scope) return receiptConflict(state, event.receipt, event.boundary, scope)
    const found = existingReceipt(state, event.receipt)
    if (found?.type === "test-receipt" || found?.type === "read-receipt") {
      if (exact(found.receipt, event.receipt)) return receiptReplay(state, found, event.boundary)
      return receiptConflict(state, event.receipt, event.boundary, "conflicting-receipt")
    }
    const rejected = rejectedBefore(state, event.receipt, event.boundary)
    if (rejected?.type === "rejected-receipt" && event.type !== "reconcile-read")
      return { state, accepted: false, replay: true, reason: rejected.reason }
    if (event.type === "read-settled" && state.phase === "held" && state.reason === "ambiguous-crash" &&
      state.previous && event.receipt.step === state.previous.step && matchesReceipt(event.receipt, state.previous)) {
      // A late notification alone is not durable reconciliation, nor should
      // it erase the unresolved attempt's ability to be explicitly reconciled.
      return { state: { ...state, ledger: [...state.ledger, rejection(event.receipt, event.boundary, "out-of-order")] },
        accepted: false, replay: false, reason: "out-of-order" }
    }
    if (event.type === "read-settled" && state.phase === "held" && state.previous &&
      event.receipt.step === state.previous.step && event.receipt.provenance === "host-continuation" &&
      matchesReceipt(event.receipt, state.previous)) {
      // An effect that really settled during a HOLD still belongs to the audit
      // trail. Keep the actual receipt but do not make any further intent.
      return { state: { ...state, ledger: [...state.ledger, { type: "read-receipt", receipt: copy(event.receipt), boundary: copy(event.boundary) }] },
        accepted: true, replay: false, reason: state.reason }
    }
    if (event.type === "reconcile-read") {
      // A crash without settlement does not turn into a success. Only an
      // explicitly verified, durable receipt of that very pending attempt can
      // reconcile it, under the original current authority/lease/fingerprint.
      if (state.phase !== "held" || state.reason !== "ambiguous-crash" || !state.previous ||
        event.reconciliation.verified !== true || event.reconciliation.receiptRef !== event.receipt.receiptRef ||
        event.reconciliation.attemptID !== state.previous.attemptID)
        return receiptConflict(state, event.receipt, event.boundary, "out-of-order")
      return finishRead({ ...base(state), phase: state.previous.step === "status" ? "status-pending" : "diff-pending",
        pending: state.previous }, event.receipt, event.boundary)
    }
    return event.type === "test-settled" ? finishTest(state, event.receipt, event.boundary) : finishRead(state, event.receipt, event.boundary)
  }
  if (event.type === "recover") {
    if (state.phase === "status-pending" || state.phase === "diff-pending") return held(state, "ambiguous-crash", true)
    // No in-flight read in a durable ready/settled state. Reopening is not a
    // dispatch; the next actual intent must still revalidate its fresh boundary.
    if (state.phase === "await-decision" && state.evidenceReady)
      return accepted({ ...base(state), phase: "await-decision", candidate: state.candidate, evidenceReady: false })
    return replay(state)
  }
  if (event.type === "hold") {
    // A generic hold is not a receipt or a crash observation and cannot create
    // eligibility for a retry. Only the actual read settlement/recover path can.
    const reason = retryable.has(event.reason) ? "manual-hold" : event.reason
    return state.phase === "held" && state.reason === reason ? replay(state) : held(state, reason, true)
  }
  if (event.type === "plan-read" || event.type === "retry-read") return planRead(state, event)
  if (event.type === "revalidate-evidence") {
    const proof = event.evidence
    const prior = state.ledger.find((entry) => entry.type === "evidence-recheck" && entry.proof.proofRef === proof.proofRef)
    // Replaying the exact original proof/witness cannot renew a stale
    // evidenceReady bit, and cannot take a held candidate out of HOLD.
    if (prior?.type === "evidence-recheck" && exact(prior.proof, proof) && exact(prior.boundary, event.boundary)) return replay(state)
    if (state.phase !== "await-decision" || !state.test?.evidence || !state.status?.evidence || !state.diff?.evidence)
      return held(state, "out-of-order")
    const failure = boundaryFailure(state, event.boundary, "diff", state.diff.authorityRef) ??
      (event.boundary.remainingVisibleActions !== state.remainingVisibleActions ? "budget-changed" : undefined)
    if (failure) return held(state, failure)
    if (proof.verified !== true || !opaqueRef(proof.proofRef) || proof.candidateDigest !== state.candidate.candidateDigest ||
      !exact(proof.testEvidence, state.test.evidence) || !exact(proof.statusEvidence, state.status.evidence) ||
      !exact(proof.diffEvidence, state.diff.evidence)) return held(state, "incomplete-evidence")
    // A proof ID cannot be reused for a different witness. Transient access
    // may have changed since its original verification.
    if (prior?.type === "evidence-recheck") return held(state, "incomplete-evidence")
    return accepted({ ...observed(state, event.boundary), phase: "await-decision", candidate: state.candidate,
      evidenceReady: true, evidenceCheckRef: proof.proofRef, ledger: [...state.ledger, { type: "evidence-recheck", proof: copy(proof), boundary: copy(event.boundary) }] })
  }
  if (state.phase === "held") return { state, accepted: false, replay: false, reason: state.reason }
  if (state.phase === "status-pending" || state.phase === "diff-pending") return held(state, "out-of-order")
  const step: Step = state.phase === "await-test" ? "test" : state.phase === "ready-status" ? "status" : "diff"
  const failure = boundaryFailure(state, event.boundary, step, state.phase === "await-decision" ? state.diff?.authorityRef : step === "test" ? state.testAuthorityRef : undefined)
  if (failure) return held(state, failure)
  // A fresh identity check alone cannot renew a stale evidence-access proof.
  if (state.phase === "await-decision")
    return accepted({ ...observed(state, event.boundary), phase: "await-decision", candidate: state.candidate, evidenceReady: false })
  return accepted({ ...state, ...observed(state, event.boundary) })
}

/** Typed events may cross a durable journal/adapter boundary. Copy only safe
 * own data, refuse malformed/current boundary observations, and never let a
 * malformed proof escape as an authorization or a dispatch.
 */
export function reduce(state: State, event: Event): Transition {
  try {
    const input = snapshotData(event) as Event
    if (!input || typeof input !== "object" || !["test-settled", "plan-read", "read-settled", "reconcile-read",
      "recover", "hold", "retry-read", "revalidate", "revalidate-evidence"].includes(input.type))
      return held(state, "out-of-order")
    const invalid = eventShape(input)
    if (invalid) {
      if (input.type === "test-settled" || input.type === "read-settled" || input.type === "reconcile-read")
        return receiptConflict(state, input.receipt, input.boundary, invalid)
      return held(state, invalid)
    }
    return reduceValidated(state, input)
  } catch {
    return held(state, "receipt-mismatch")
  }
}
