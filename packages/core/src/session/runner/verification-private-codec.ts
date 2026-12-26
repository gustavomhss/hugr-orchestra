import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { VerificationContinuation as P0 } from "./verification-continuation"
import { eventShape, fields, opaqueRef, sha } from "./verification-continuation-ingress"
import type { VerificationHost as P1 } from "./verification-host"
import { profile, d1Command, d1Args, oracleRef, type Enrollment, type OwnerScope, type VerifiedD1Record } from "./verification-p1b-contract"

export const version = "verification-private/v1"
export const maxPayload = 2 * 1024 * 1024
export const maxRows = 12
export const hash = (text: string) => createHash("sha256").update(text, "utf8").digest("hex")
export const digest = (value: unknown) => hash(JSON.stringify(value))
export const integer = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0

/** Own-data bounded ingress. JSON normalization matches the runner's exact wire digest:
 * optional undefined properties omitted by JSON are not authority-bearing. */
export function snapshot<T>(value: unknown): T | undefined {
  const copy = P0.copyVerificationData(value)
  if (copy === undefined) return
  const encoded = JSON.stringify(copy)
  if (Buffer.byteLength(encoded, "utf8") > maxPayload) return
  return JSON.parse(encoded) as T
}
export function parse(payload: unknown): unknown {
  if (typeof payload !== "string" || payload.length > maxPayload || Buffer.byteLength(payload, "utf8") > maxPayload) return
  try {
    const decoded = snapshot(JSON.parse(payload))
    if (decoded !== undefined && JSON.stringify(decoded) === payload) return decoded
  } catch { /* malformed or non-canonical */ }
}
export function same(a: unknown, b: unknown) {
  const left = snapshot(a)
  const right = snapshot(b)
  return left !== undefined && right !== undefined && isDeepStrictEqual(left, right)
}

export type Admission = {
  readonly kind: "admit"
  readonly enrollment: Enrollment
  readonly plan: P0.VerificationPlanV1
  readonly boundary: P0.Boundary
}
export type Reservation = { readonly kind: "reserve"; readonly scope: OwnerScope }
export type Append = {
  readonly kind: "append"
  readonly transition: P1.PrivateTransition
  readonly witnesses: readonly P0.Event[]
  readonly digest: string
}
export type Payload = Admission | Reservation | { readonly kind: "d1"; readonly record: VerifiedD1Record } |
  Append | { readonly kind: "publication"; readonly receiptAck: P1.DurableAck } | { readonly kind: "revoke" | "cancel" }

export function admission(value: unknown): Admission | undefined {
  const data = fields(value, ["kind", "enrollment", "plan", "boundary"])
  if (!data || data.kind !== "admit") return
  const e = fields(data.enrollment, ["profile", "binding", "imageDigest", "fingerprint", "epoch", "accessRevision", "expiresAt"])
  if (!e || e.profile !== profile || !sha(e.imageDigest) || !integer(e.epoch) || e.epoch === 0 ||
    !integer(e.accessRevision) || !integer(e.expiresAt)) return
  const checked = P0.admitUnknown(data.plan, data.boundary)
  if (checked.type !== "admitted") return
  const plan = checked.state.plan
  const result = data as unknown as Admission
  if (!same(e.binding, plan.binding) || !same(e.fingerprint, checked.state.fingerprint) ||
    !same(plan.admittedPaths, checked.state.fingerprint.changedPaths) ||
    plan.test.command !== d1Command || !same(plan.test.args, d1Args) || plan.test.oracleRef !== oracleRef ||
    plan.read.retryPolicyRef !== undefined || plan.limits.maxVisibleActions !== 3 || result.boundary.remainingVisibleActions !== 3 ||
    checked.state.lastNow >= e.expiresAt || plan.limits.deadline > e.expiresAt) return
  return result
}

export function scopeFor(e: Enrollment, parentAttemptID: string): OwnerScope {
  return {
    ownerSession: e.binding.ownerSession, inputID: e.binding.inputID, planID: e.binding.planID,
    parentAttemptID, leaseID: e.binding.leaseID, imageDigest: e.imageDigest, epoch: e.epoch,
    policyRevision: e.binding.policyRevision, accessRevision: e.accessRevision, expiresAt: e.expiresAt,
  }
}

export function reservation(value: unknown, a: Admission): Reservation | undefined {
  const data = fields(value, ["kind", "scope"])
  const scope = fields(data?.scope, ["ownerSession", "inputID", "planID", "parentAttemptID", "leaseID", "imageDigest",
    "epoch", "policyRevision", "accessRevision", "expiresAt"])
  if (!data || data.kind !== "reserve" || !scope || !opaqueRef(scope.parentAttemptID) ||
    !same(scopeFor(a.enrollment, scope.parentAttemptID), scope)) return
  return data as Reservation
}

export function d1Record(value: unknown, a: Admission, scope: OwnerScope): VerifiedD1Record | undefined {
  const data = fields(value, ["attestation", "evidence"])
  const att = fields(data?.attestation, ["profile", "scope", "messageID", "callID", "processRef", "executable", "argv",
    "runtimeDigest", "nonInteractive", "joined", "isolated", "exit", "capturedSha256", "capturedBytes", "oracleRef",
    "oracleProofRef", "executedTests", "testIDs", "before", "after"])
  const ev = fields(data?.evidence, ["ref", "complete", "verified", "available", "channel", "combinedSha256", "combinedBytes"])
  if (!data || !att || !ev || att.profile !== profile || !same(att.scope, scope) ||
    !opaqueRef(att.messageID) || !opaqueRef(att.callID) || !opaqueRef(att.processRef) || !sha(att.runtimeDigest) ||
    att.executable !== "/usr/bin/python3" || !same(att.argv, ["-m", "unittest", ...d1Args]) ||
    att.nonInteractive !== true || att.joined !== true || att.isolated !== true || att.exit !== 0 ||
    !sha(att.capturedSha256) || !integer(att.capturedBytes) || att.capturedBytes > 4 * 1024 * 1024 ||
    att.oracleRef !== oracleRef || !opaqueRef(att.oracleProofRef) || !integer(att.executedTests) ||
    att.executedTests < 1 || att.executedTests > 512 || !Array.isArray(att.testIDs) ||
    att.testIDs.length !== att.executedTests || !att.testIDs.every(opaqueRef) || new Set(att.testIDs).size !== att.testIDs.length ||
    !same(att.before, a.enrollment.fingerprint) || !same(att.after, a.enrollment.fingerprint) ||
    ev.channel !== "combined" || !opaqueRef(ev.ref) || ev.complete !== true || ev.verified !== true || ev.available !== true ||
    ev.combinedSha256 !== att.capturedSha256 || ev.combinedBytes !== att.capturedBytes) return
  return data as unknown as VerifiedD1Record
}

function matchesD1(receipt: P0.TestReceipt, record: VerifiedD1Record, a: Admission, scope: OwnerScope) {
  const att = record.attestation
  return receipt.attemptID === scope.parentAttemptID && receipt.messageID === att.messageID && receipt.callID === att.callID &&
    receipt.receiptRef === "provider-request:" + scope.parentAttemptID + ":" + hash(att.callID) &&
    same(receipt.binding, a.plan.binding) && receipt.command === d1Command && same(receipt.args, d1Args) &&
    receipt.exit === att.exit && receipt.outcome === "succeeded" && receipt.timeout === false && receipt.truncated === false &&
    receipt.oracle.ref === oracleRef && receipt.oracle.proofRef === att.oracleProofRef &&
    receipt.oracle.executedTests === att.executedTests && same(receipt.evidence, record.evidence) &&
    same(receipt.before, att.before) && same(receipt.after, att.after)
}

export function advance(value: unknown, prior: P0.State, a: Admission, r: Reservation, original: P1.DurableAck,
  d1: VerifiedD1Record | undefined): { readonly payload: Append; readonly state: P0.State } | undefined {
  const data = fields(value, ["kind", "transition", "witnesses", "digest"])
  if (!data || data.kind !== "append" || !Array.isArray(data.witnesses) || data.witnesses.length < 1 ||
    data.witnesses.length > 3 || !sha(data.digest)) return
  const t = fields(data.transition, ["state", "stage", "parentAttemptID", "preAdmissionRef", "preAdmissionDigest"],
    ["intent", "receipt"])
  if (!t || t.parentAttemptID !== r.scope.parentAttemptID || t.preAdmissionRef !== original.ref ||
    t.preAdmissionDigest !== original.digest || digest(t) !== data.digest || prior.phase === "held") return
  if (t.stage !== "intent" && t.stage !== "receipt" && t.stage !== "hold") return
  const events = data.witnesses as P0.Event[]
  let state: P0.State = prior
  let intent: P0.ReadIntent | undefined
  let receipt: P0.ReadReceipt | undefined
  for (let i = 0; i < events.length; i++) {
    const event = events[i]!
    if (!event || typeof event !== "object" || !["test-settled", "plan-read", "read-settled", "revalidate-evidence",
      "hold", "recover"].includes(event.type) || eventShape(event)) return
    if (event.type === "test-settled" && (i !== 0 || !d1 || state.phase !== "await-test" ||
      !matchesD1(event.receipt, d1, a, r.scope))) return
    if (event.type === "plan-read" && (t.stage !== "intent" || i !== events.length - 1)) return
    if (event.type === "read-settled") {
      if (i !== 0 || t.stage !== "receipt" || !(state.phase === "status-pending" || state.phase === "diff-pending") ||
        event.receipt.receiptRef !== "verification:v1:" + r.scope.parentAttemptID + ":" + state.pending.callID) return
      intent = state.pending
      receipt = event.receipt
    }
    if (event.type === "revalidate-evidence" && (!receipt || receipt.step !== "diff" || i !== events.length - 1)) return
    if ((event.type === "hold" || event.type === "recover") && i !== events.length - 1) return
    const next = P0.reduce(state, event)
    // An accepted diff receipt is a real, settled observation even when the
    // subsequent schema-valid evidence recheck refuses qualification. Persist
    // that exact terminal HOLD, never a malformed/rejected receipt or effect.
    const terminalRecheck = event.type === "revalidate-evidence" && state.phase === "await-decision" &&
      next.state.phase === "held" && !next.effect
    if ((!next.accepted && !terminalRecheck) || next.replay || next.state.ledger.some((entry) => entry.type === "rejected-receipt")) return
    state = next.state
    if (event.type === "plan-read") intent = next.effect
  }
  if (!same(t.state, state)) return
  if (t.stage === "intent" && (!intent || receipt || !same(t.intent, intent) || Object.hasOwn(t, "receipt") ||
    !(state.phase === "status-pending" || state.phase === "diff-pending"))) return
  if (t.stage === "receipt" && (!intent || !receipt || !same(t.intent, intent) || !same(t.receipt, receipt))) return
  if (t.stage === "hold" && (intent || receipt || Object.hasOwn(t, "intent") || Object.hasOwn(t, "receipt") || state.phase !== "held")) return
  return { payload: data as unknown as Append, state }
}
