import { types } from "node:util"
import type {
  Boundary, Event, HoldReason, KnownForegroundTest, Outcome, PlanBinding, ReadFailureReason,
  VerificationPlanV1, WorkspaceFingerprint,
} from "./verification-continuation"

// Internal, getter-free boundary codec shared by the pure reducer and the
// trusted host adapters. This does not resolve authorization or evidence.
export const protocol = "candidate-verification/v1" as const
export const knownTests = [
  "python3 -m unittest", "python -m unittest", "python3 -m pytest", "python -m pytest", "pytest",
  "bun test", "bun run test", "node --test", "npm test", "npm run test", "pnpm test", "yarn test",
  "vitest run", "jest", "go test", "cargo test", "dotnet test",
] as const
export const readFailureReasons = [
  "authority-unavailable", "stale-boundary", "unsupported-evidence", "process-failed", "process-timeout",
  "process-interrupted", "output-incomplete", "output-withheld", "retention-unavailable", "lease-ambiguous",
] as const
export const count = (value: number) => Number.isSafeInteger(value) && value >= 0

// The host adapter still attests the facts. This narrow ingress only admits
// bounded plain data with own data properties; never invoke a caller getter,
// walk a cycle, serialize arbitrary objects, or construct an invented binding.
export function snapshotData(value: unknown, depth = 0, active = new Set<object>(), budget = { left: 16_384 }): unknown {
  if (--budget.left < 0 || depth > 16) throw new Error("Oversized verification input")
  if (value === null || value === undefined || typeof value === "boolean") return value
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Invalid verification number")
    return value
  }
  if (typeof value === "string") {
    if (value.length > 32_768) throw new Error("Oversized verification string")
    return value
  }
  if (typeof value !== "object" || types.isProxy(value) || active.has(value)) throw new Error("Invalid verification data")
  const array = Array.isArray(value)
  const prototype = Object.getPrototypeOf(value)
  if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null)
    throw new Error("Non-plain verification object")
  active.add(value)
  const descriptors = Object.getOwnPropertyDescriptors(value)
  const keys = Reflect.ownKeys(descriptors)
  if (keys.some((key) => typeof key !== "string")) throw new Error("Invalid verification key")
  if (array) {
    const length: unknown = descriptors.length?.value
    if (typeof length !== "number" || !count(length) || length > 4096 || keys.length !== length + 1)
      throw new Error("Invalid verification array")
    const result = Array.from({ length }, (_, index) => {
      const item = descriptors[String(index)]
      if (!item || !("value" in item) || !item.enumerable) throw new Error("Invalid verification item")
      return snapshotData(item.value, depth + 1, active, budget)
    })
    active.delete(value)
    return result
  }
  if (keys.length > 128) throw new Error("Oversized verification record")
  const result = Object.fromEntries(keys.map((key) => {
    const descriptor = descriptors[key as string]!
    if (!("value" in descriptor) || !descriptor.enumerable) throw new Error("Invalid verification property")
    return [key, snapshotData(descriptor.value, depth + 1, active, budget)]
  }))
  active.delete(value)
  return result
}

export function fields(value: unknown, required: readonly string[], optional: readonly string[] = []) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return
  const data = value as Record<string, unknown>
  const allowed = new Set([...required, ...optional])
  if (required.some((key) => !Object.hasOwn(data, key)) || Object.keys(data).some((key) => !allowed.has(key))) return
  return data
}
export const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string")
// IDs/refs are opaque host/journal tokens, never output strings or arbitrary
// paths. Workspace paths are the separate, bounded absolute identity fields.
export const opaqueRef = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9:._-]{0,511}$/.test(value)
export const sha = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{64}$/.test(value)
export const oid = (value: unknown): value is string => typeof value === "string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value)
const absolute = (value: string) => value.length <= 4096 && value.trim().length > 0 &&
  !/[\x00-\x1f\x7f]/.test(value) && (/^\//.test(value) || /^[A-Za-z]:[\\/]/.test(value)) &&
  value.split(/[\\/]/).every((part) => part !== "." && part !== "..")
// Same narrow path grammar as the read-only Git port. Larger or ambiguous
// changes must use manual verification, not silently broaden the protocol.
export const MAX_VERIFICATION_PATHS = 512
const MAX_VERIFICATION_PATH_LENGTH = 4096
const repoPath = (value: string) => value.length <= MAX_VERIFICATION_PATH_LENGTH &&
  /^[A-Za-z0-9._ /-]+$/.test(value) && !value.startsWith("/") &&
  value.split("/").every((part) => part !== "" && part !== "." && part !== ".." && part.toLowerCase() !== ".git" &&
    !part.endsWith(".") && !part.endsWith(" "))
export const sortedPaths = (paths: readonly string[]) => Array.isArray(paths) && paths.length <= MAX_VERIFICATION_PATHS &&
  paths.every((item, i) => typeof item === "string" && repoPath(item) && (i === 0 || paths[i - 1]! < item))
export const safeArg = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 4096 && /^[A-Za-z0-9_./:=+,@-]+$/.test(value) &&
  !/^(?:-h|-V|--help|--version|--list|--collect-only|--no-run|--dry-run)(?:=|$)/.test(value)

const bindingKeys: readonly (keyof PlanBinding)[] = [
  "planID", "ownerSession", "inputID", "seatID", "workspaceID", "canonicalWorktree", "canonicalRepo",
  "policyRevision", "authorizationRef", "childReceiptRef", "cardBinding", "leaseID",
]
export function bindingOf(value: unknown): PlanBinding | undefined {
  const b = fields(value, bindingKeys)
  if (b && bindingKeys.every((key) => typeof b[key] === "string")) return b as PlanBinding
}
export function safeBinding(value: PlanBinding) {
  return bindingKeys.every((key) => key === "canonicalWorktree" || key === "canonicalRepo" ? absolute(value[key]) : opaqueRef(value[key]))
}
export function fingerprintOf(value: unknown): WorkspaceFingerprint | undefined {
  const f = fields(value, ["head", "indexTree", "candidateTree", "changedPaths", "pathsSha256"])
  if (f && typeof f.head === "string" && typeof f.indexTree === "string" && typeof f.candidateTree === "string" &&
    typeof f.pathsSha256 === "string" && strings(f.changedPaths)) return f as WorkspaceFingerprint
}
export function safeFingerprint(value: WorkspaceFingerprint) {
  return oid(value.head) && oid(value.indexTree) && oid(value.candidateTree) &&
    value.head.length === value.indexTree.length && value.head.length === value.candidateTree.length &&
    sha(value.pathsSha256) && sortedPaths(value.changedPaths)
}
export function planOf(value: unknown): VerificationPlanV1 | undefined {
  const p = fields(value, ["protocol", "binding", "baseHEAD", "admittedPaths", "test", "read", "limits"])
  if (!p || p.protocol !== protocol || typeof p.baseHEAD !== "string" || !strings(p.admittedPaths)) return
  const binding = bindingOf(p.binding)
  const test = fields(p.test, ["command", "args", "oracleRef"])
  const read = fields(p.read, ["status", "diff", "fullEvidenceRequired"], ["retryPolicyRef"])
  const limits = fields(p.limits, ["maxVisibleActions", "deadline"])
  if (!binding || !test || typeof test.command !== "string" || !knownTests.includes(test.command as KnownForegroundTest) ||
    !strings(test.args) || typeof test.oracleRef !== "string" || !read ||
    read.status !== true || read.diff !== true || read.fullEvidenceRequired !== true ||
    (read.retryPolicyRef !== undefined && typeof read.retryPolicyRef !== "string") ||
    !limits || typeof limits.maxVisibleActions !== "number" || typeof limits.deadline !== "number") return
  return { protocol, binding, baseHEAD: p.baseHEAD, admittedPaths: p.admittedPaths,
    test: { command: test.command as KnownForegroundTest, args: test.args, oracleRef: test.oracleRef },
    read: { status: true, diff: true, fullEvidenceRequired: true,
      ...(read.retryPolicyRef !== undefined ? { retryPolicyRef: read.retryPolicyRef } : {}) },
    limits: { maxVisibleActions: limits.maxVisibleActions, deadline: limits.deadline } }
}
const gates: readonly (keyof Boundary)[] = [
  "authorized", "materialized", "exclusive", "foreground", "native", "unscoped", "workflowFree", "unsteered", "workspaceVerified", "idle",
]
export function boundaryOf(value: unknown): Boundary | undefined {
  const b = fields(value, ["binding", "step", "now", "remainingVisibleActions", "authorityRef", "fingerprint", ...gates])
  if (!b || !bindingOf(b.binding) || !fingerprintOf(b.fingerprint) ||
    (b.step !== "test" && b.step !== "status" && b.step !== "diff") ||
    typeof b.now !== "number" || typeof b.remainingVisibleActions !== "number" || typeof b.authorityRef !== "string" ||
    !gates.every((key) => typeof b[key] === "boolean")) return
  return b as Boundary
}

export function safeBoundary(value: Boundary) {
  return safeBinding(value.binding) && opaqueRef(value.authorityRef) && count(value.now) &&
    count(value.remainingVisibleActions) && safeFingerprint(value.fingerprint)
}
/** Safe snapshot for runtime port DTOs; malformed or absent data is refused. */
export function copyVerificationData(value: unknown): unknown | undefined {
  try { return snapshotData(value) } catch { return undefined }
}

const holdReasons = new Set<HoldReason>([
  "invalid-plan", "boundary-mismatch", "authority-changed", "lease-lost", "outside-contract", "steered", "concurrent-effect",
  "deadline", "clock-regressed", "budget-exhausted", "budget-changed", "fingerprint-diverged", "receipt-mismatch",
  "missing-exit", "nonzero-exit", "timeout", "truncated", "incomplete-evidence", "refused", "failed", "interrupted", "ambiguous",
  "ambiguous-crash", "out-of-order", "conflicting-receipt", "conflicting-intent", "retry-not-authorized", "manual-hold", "cancelled",
])
const outcomes = new Set<Outcome>(["succeeded", "refused", "failed", "interrupted", "ambiguous"])
const receiptKeys = ["protocol", "binding", "step", "provenance", "attemptID", "callID", "authorityRef", "inputDigest",
  "receiptRef", "before", "outcome", "timeout", "truncated"]
const optionalReceiptKeys = ["after", "exit", "evidence"]

function evidenceShape(value: unknown, combinedAllowed: boolean) {
  const common = ["ref", "complete", "verified", "available"]
  const combined = combinedAllowed && !!fields(value, [...common, "channel", "combinedSha256", "combinedBytes"])
  const e = combined ? fields(value, [...common, "channel", "combinedSha256", "combinedBytes"]) :
    fields(value, [...common, "stdoutSha256", "stderrSha256", "stdoutBytes", "stderrBytes"], ["channel"])
  if (!e || !opaqueRef(e.ref) || typeof e.complete !== "boolean" || typeof e.verified !== "boolean" || typeof e.available !== "boolean")
    return false
  return combined ? e.channel === "combined" && sha(e.combinedSha256) && typeof e.combinedBytes === "number" && count(e.combinedBytes) :
    (e.channel === undefined || e.channel === "separate") && sha(e.stdoutSha256) && sha(e.stderrSha256) &&
      typeof e.stdoutBytes === "number" && count(e.stdoutBytes) && typeof e.stderrBytes === "number" && count(e.stderrBytes)
}

function receiptFailure(value: unknown, test: boolean): HoldReason | undefined {
  const r = test ? fields(value, [...receiptKeys, "executor", "providerExecuted", "singleTool", "tool", "settlementVerified",
    "messageID", "command", "args", "oracle"], optionalReceiptKeys) :
    fields(value, receiptKeys, [...optionalReceiptKeys, "failureReason", "observedChangedPaths", "candidateTree", "fullDiffSha256"])
  if (!r) return "receipt-mismatch"
  const binding = bindingOf(r.binding)
  const before = fingerprintOf(r.before)
  const after = r.after === undefined ? undefined : fingerprintOf(r.after)
  if (!binding || !safeBinding(binding) || !before || !safeFingerprint(before) ||
    (r.after !== undefined && (!after || !safeFingerprint(after))) ||
    (r.evidence !== undefined && !evidenceShape(r.evidence, test)) || (r.exit !== undefined && !Number.isSafeInteger(r.exit)) ||
    r.protocol !== protocol || !opaqueRef(r.attemptID) || !opaqueRef(r.callID) || !opaqueRef(r.authorityRef) ||
    !sha(r.inputDigest) || !opaqueRef(r.receiptRef) || !outcomes.has(r.outcome as Outcome) ||
    typeof r.timeout !== "boolean" || typeof r.truncated !== "boolean") return "receipt-mismatch"
  if (test) {
    const oracle = fields(r.oracle, ["ref", "proofRef", "verified", "nonzero"], ["executedTests"])
    if (!oracle || !opaqueRef(oracle.ref) || !opaqueRef(oracle.proofRef) ||
      typeof oracle.verified !== "boolean" || typeof oracle.nonzero !== "boolean" ||
      (oracle.executedTests !== undefined && (typeof oracle.executedTests !== "number" || !count(oracle.executedTests))) ||
      r.step !== "test" || r.provenance !== "provider-request" || r.executor !== "orchestra" || r.tool !== "bash" ||
      typeof r.providerExecuted !== "boolean" || typeof r.singleTool !== "boolean" || typeof r.settlementVerified !== "boolean" ||
      !opaqueRef(r.messageID) || !knownTests.includes(r.command as KnownForegroundTest) ||
      !strings(r.args) || !r.args.every(safeArg)) return "receipt-mismatch"
    return
  }
  if ((r.step !== "status" && r.step !== "diff") || r.provenance !== "host-continuation" ||
    (r.failureReason !== undefined && !readFailureReasons.includes(r.failureReason as ReadFailureReason)) ||
    (r.observedChangedPaths !== undefined && (!strings(r.observedChangedPaths) || !sortedPaths(r.observedChangedPaths))))
    return "receipt-mismatch"
  // A genuine failed process may carry bounded diagnostic evidence and a
  // scoped fingerprint, but never a candidate/diff-success attestation.
  if (r.step === "status" || r.outcome !== "succeeded") {
    if (r.candidateTree !== undefined || r.fullDiffSha256 !== undefined) return "receipt-mismatch"
  }
  if (r.outcome !== "succeeded") return
  if (r.failureReason !== undefined || r.observedChangedPaths === undefined) return "incomplete-evidence"
  if (r.step === "diff") {
    if (r.candidateTree === undefined || r.fullDiffSha256 === undefined || r.evidence === undefined) return "incomplete-evidence"
    if (!oid(r.candidateTree) || !sha(r.fullDiffSha256)) return "receipt-mismatch"
    if (r.candidateTree !== before.candidateTree) return "fingerprint-diverged"
    if ((r.evidence as Record<string, unknown>).stdoutSha256 !== r.fullDiffSha256) return "receipt-mismatch"
  }
}

export function eventShape(input: Event): HoldReason | undefined {
  if (input.type === "recover") return fields(input, ["type"]) ? undefined : "out-of-order"
  if (input.type === "hold") return fields(input, ["type", "reason"]) && holdReasons.has(input.reason) ? undefined : "out-of-order"
  const boundary = boundaryOf(input.boundary)
  if (!boundary || !safeBoundary(boundary)) return "boundary-mismatch"
  if (input.type === "plan-read" || input.type === "retry-read") {
    const keys = ["type", "step", "attemptID", "callID", "boundary"]
    if (input.type === "retry-read") {
      if (!fields(input, [...keys, "retry"])) return "retry-not-authorized"
      const r = fields(input.retry, ["policyRef", "authorizationRef", "previousAttemptID", "verified"])
      if (!r || !opaqueRef(r.policyRef) || !opaqueRef(r.authorizationRef) ||
        !opaqueRef(r.previousAttemptID) || typeof r.verified !== "boolean") return "retry-not-authorized"
    } else if (!fields(input, keys)) return "out-of-order"
    return (input.step === "status" || input.step === "diff") &&
      opaqueRef(input.attemptID) && opaqueRef(input.callID) ? undefined : "conflicting-intent"
  }
  if (input.type === "test-settled" || input.type === "read-settled" || input.type === "reconcile-read") {
    if (!fields(input, ["type", "receipt", "boundary", ...(input.type === "reconcile-read" ? ["reconciliation"] : [])]))
      return "receipt-mismatch"
    const failure = receiptFailure(input.receipt, input.type === "test-settled")
    if (failure) return failure
    if (input.type === "reconcile-read") {
      const r = fields(input.reconciliation, ["receiptRef", "attemptID", "verified"])
      if (!r || !opaqueRef(r.receiptRef) || !opaqueRef(r.attemptID) || typeof r.verified !== "boolean")
        return "receipt-mismatch"
    }
    return
  }
  if (input.type === "revalidate") return fields(input, ["type", "boundary"]) ? undefined : "out-of-order"
  if (input.type === "revalidate-evidence") {
    const e = fields(input.evidence, ["candidateDigest", "proofRef", "verified", "testEvidence", "statusEvidence", "diffEvidence"])
    return fields(input, ["type", "boundary", "evidence"]) && e &&
      sha(e.candidateDigest) && opaqueRef(e.proofRef) && typeof e.verified === "boolean" &&
      evidenceShape(e.testEvidence, true) && evidenceShape(e.statusEvidence, false) && evidenceShape(e.diffEvidence, false)
        ? undefined : "incomplete-evidence"
  }
  return "out-of-order"
}
