import { describe, expect, test } from "bun:test"
import { VerificationContinuation } from "../src/session/runner/verification-continuation"

const binding: VerificationContinuation.PlanBinding = {
  planID: "plan", ownerSession: "owner", inputID: "input", seatID: "maestro", workspaceID: "workspace",
  canonicalWorktree: "/workspace/candidate", canonicalRepo: "/workspace/repository",
  policyRevision: "policy-1", authorizationRef: "owner-approval", childReceiptRef: "child-receipt", cardBinding: "card", leaseID: "lease",
}
const fingerprint: VerificationContinuation.WorkspaceFingerprint = {
  head: "a".repeat(40), indexTree: "b".repeat(40), candidateTree: "c".repeat(40),
  changedPaths: ["src/a.ts", "src/b.ts"], pathsSha256: "d".repeat(64),
}
const plan: VerificationContinuation.VerificationPlanV1 = {
  protocol: "candidate-verification/v1", binding, baseHEAD: fingerprint.head, admittedPaths: ["src/a.ts", "src/b.ts"],
  test: { command: "bun test", args: ["test/example.ts"], oracleRef: "trusted-test-oracle" },
  read: { status: true, diff: true, fullEvidenceRequired: true },
  limits: { maxVisibleActions: 3, deadline: 100 },
}
const boundary = (step: VerificationContinuation.Step, remaining: number, now: number,
  changes: Partial<VerificationContinuation.Boundary> = {}): VerificationContinuation.Boundary => ({
  binding, step, now, remainingVisibleActions: remaining, authorized: true, materialized: true, exclusive: true,
  foreground: true, native: true, unscoped: true, workflowFree: true, unsteered: true, workspaceVerified: true, idle: true,
  authorityRef: "authorize-" + step, fingerprint, ...changes,
})
const testEvidence: VerificationContinuation.CombinedEvidenceRef = {
  channel: "combined", ref: "test-full", combinedSha256: "1".repeat(64), combinedBytes: 73,
  complete: true, verified: true, available: true,
}
const testReceipt = (p = plan, changes: Partial<VerificationContinuation.TestReceipt> = {}): VerificationContinuation.TestReceipt => ({
  protocol: p.protocol, binding: p.binding, step: "test", provenance: "provider-request", executor: "orchestra",
  providerExecuted: false, singleTool: true, tool: "bash", settlementVerified: true, messageID: "real-assistant-message",
  attemptID: "provider-attempt", callID: "real-provider-call", receiptRef: "existing-published-test",
  authorityRef: "authorize-test", inputDigest: VerificationContinuation.testInputDigest(p),
  command: p.test.command, args: p.test.args, oracle: { ref: p.test.oracleRef, proofRef: "observed-test-oracle",
    verified: true, nonzero: true, executedTests: 1 }, before: fingerprint, after: fingerprint,
  outcome: "succeeded", exit: 0, timeout: false, truncated: false, evidence: testEvidence, ...changes,
})
const evidence = (step: VerificationContinuation.ReadStep): VerificationContinuation.ReadEvidenceRef => ({
  ref: step + "-full", stdoutSha256: (step === "status" ? "2" : "3").repeat(64), stderrSha256: "4".repeat(64),
  stdoutBytes: 81, stderrBytes: 0, complete: true, verified: true, available: true,
})
const readReceipt = (intent: VerificationContinuation.ReadIntent, changes: Partial<VerificationContinuation.ReadReceipt> = {}): VerificationContinuation.ReadReceipt => ({
  protocol: intent.protocol, binding: intent.binding, provenance: "host-continuation", step: intent.step,
  attemptID: intent.attemptID, callID: intent.callID, authorityRef: intent.authorityRef, inputDigest: intent.inputDigest,
  receiptRef: intent.attemptID + "-receipt", before: intent.before, after: intent.before, outcome: "succeeded",
  exit: 0, timeout: false, truncated: false, evidence: evidence(intent.step), observedChangedPaths: fingerprint.changedPaths,
  ...(intent.step === "diff" && (changes.outcome ?? "succeeded") === "succeeded"
    ? { candidateTree: fingerprint.candidateTree, fullDiffSha256: evidence("diff").stdoutSha256 } : {}),
  ...changes,
})

function ready(p = plan, budget = p.limits.maxVisibleActions) {
  const admitted = VerificationContinuation.admit(p, boundary("test", budget, 10))
  expect(admitted.phase).toBe("await-test")
  const settled = VerificationContinuation.reduce(admitted, { type: "test-settled", receipt: testReceipt(p),
    boundary: boundary("test", budget - 1, 11) })
  expect(settled.state.phase).toBe("ready-status")
  expect(settled.effect).toBeUndefined()
  return settled.state
}

function dispatch(state: VerificationContinuation.State, step: VerificationContinuation.ReadStep, now: number,
  label = step) {
  const b = boundary(step, state.remainingVisibleActions, now)
  const result = VerificationContinuation.reduce(state, { type: "plan-read", step, attemptID: label + "-attempt",
    callID: label + "-call", boundary: b })
  expect(result.accepted).toBe(true)
  expect(result.state.phase).toBe(step === "status" ? "status-pending" : "diff-pending")
  if (!result.effect) throw new Error("Expected one newly admitted host intent")
  return { state: result.state, intent: result.effect, boundary: b }
}
function finish(state: VerificationContinuation.State, intent: VerificationContinuation.ReadIntent, now: number,
  receipt = readReceipt(intent), b = boundary(intent.step, state.remainingVisibleActions, now)) {
  return VerificationContinuation.reduce(state, { type: "read-settled", receipt, boundary: b })
}
function assertHeld(result: VerificationContinuation.Transition, reason?: VerificationContinuation.HoldReason) {
  expect(result.state.phase).toBe("held")
  expect(result.effect).toBeUndefined()
  if (reason) expect(result.reason).toBe(reason)
}
const statusPending = () => dispatch(ready(), "status", 12)
function diffPending() {
  const status = statusPending()
  const next = finish(status.state, status.intent, 13)
  expect(next.state.phase).toBe("ready-diff")
  return dispatch(next.state, "diff", 14)
}

describe("candidate verification continuation", () => {
  test("test, status and diff are distinct ordered receipts; the candidate binds complete evidence without executing writes", () => {
    const initial = ready()
    expect(initial.visibleActions).toBe(1)
    expect(initial.ledger.map((e) => e.type)).toEqual(["test-receipt"])
    const status = dispatch(initial, "status", 12)
    expect(status.intent.provenance).toBe("host-continuation")
    expect(status.intent.paths).toEqual(plan.admittedPaths)
    expect(VerificationContinuation.readInputDigest(status.intent)).toBe(status.intent.inputDigest)
    expect(status.state.visibleActions).toBe(2)
    const receipt = readReceipt(status.intent)
    const after = finish(status.state, status.intent, 13, receipt)
    expect(after.state.phase).toBe("ready-diff")
    expect(after.effect).toBeUndefined()
    const repeated = VerificationContinuation.reduce(after.state, { type: "read-settled",
      receipt: JSON.parse(JSON.stringify(receipt)), boundary: boundary("status", 1, 13) })
    expect(repeated.replay).toBe(true)
    expect(repeated.state).toBe(after.state)
    expect(repeated.effect).toBeUndefined()
    const diff = dispatch(after.state, "diff", 14)
    expect(diff.intent.inputDigest).not.toBe(status.intent.inputDigest)
    const final = finish(diff.state, diff.intent, 15)
    expect(final.effect).toBeUndefined()
    expect(final.state.phase).toBe("await-decision")
    expect(final.state.visibleActions).toBe(3)
    expect(final.state.remainingVisibleActions).toBe(0)
    if (final.state.phase !== "await-decision") throw new Error("Missing decision candidate")
    expect(final.state.candidate).toMatchObject({
      binding, baseHEAD: fingerprint.head, observedIndexTree: fingerprint.indexTree, candidateTree: fingerprint.candidateTree,
      pathsSha256: fingerprint.pathsSha256, permittedChangedPaths: fingerprint.changedPaths,
      statusSha256: evidence("status").stdoutSha256, diffSha256: evidence("diff").stdoutSha256, testEvidence,
      testReceiptRef: testReceipt().receiptRef, statusReceiptRef: receipt.receiptRef, diffReceiptRef: readReceipt(diff.intent).receiptRef,
    })
    expect(final.state.candidate.candidateDigest).toMatch(/^[0-9a-f]{64}$/)
    expect(final.state.candidate.testOracle).toEqual(testReceipt().oracle)
    expect(final.state.evidenceReady).toBe(false)
    expect(final.state.ledger.map((entry) => entry.type)).toEqual(["test-receipt", "read-intent", "read-receipt", "read-intent", "read-receipt"])
    const rechecked = VerificationContinuation.reduce(final.state, { type: "revalidate", boundary: boundary("diff", 0, 16) })
    expect(rechecked.state.phase).toBe("await-decision")
    expect(rechecked.effect).toBeUndefined()
    const proof: VerificationContinuation.EvidenceRevalidation = { candidateDigest: final.state.candidate.candidateDigest,
      proofRef: "fresh-authorized-readback", verified: true, testEvidence, statusEvidence: evidence("status"), diffEvidence: evidence("diff") }
    const verified = VerificationContinuation.reduce(final.state, { type: "revalidate-evidence",
      boundary: boundary("diff", 0, 16), evidence: proof })
    if (verified.state.phase !== "await-decision") throw new Error("Fresh evidence should be available")
    expect(verified.state.evidenceReady).toBe(true)
    expect(verified.state.evidenceCheckRef).toBe(proof.proofRef)
    expect(verified.effect).toBeUndefined()
    expect(verified.state.ledger.at(-1)).toEqual({ type: "evidence-recheck", proof, boundary: boundary("diff", 0, 16) })
    const repeatedProof = VerificationContinuation.reduce(verified.state, { type: "revalidate-evidence",
      boundary: boundary("diff", 0, 16), evidence: proof })
    expect(repeatedProof.replay).toBe(true)
    const reopened = VerificationContinuation.reduce(verified.state, { type: "recover" })
    if (reopened.state.phase !== "await-decision") throw new Error("Candidate identity should survive recovery")
    expect(reopened.state.evidenceReady).toBe(false)
    assertHeld(VerificationContinuation.reduce(reopened.state, { type: "revalidate-evidence",
      boundary: boundary("diff", 0, 17), evidence: proof }), "incomplete-evidence")
    const refreshed = VerificationContinuation.reduce(verified.state, { type: "revalidate", boundary: boundary("diff", 0, 17) })
    if (refreshed.state.phase !== "await-decision") throw new Error("Identity should be intact")
    expect(refreshed.state.evidenceReady).toBe(false)
    assertHeld(VerificationContinuation.reduce(final.state, { type: "revalidate-evidence",
      boundary: boundary("diff", 0, 16), evidence: { ...proof, diffEvidence: { ...proof.diffEvidence, available: false } } }), "incomplete-evidence")
    assertHeld(VerificationContinuation.reduce(final.state, { type: "revalidate-evidence",
      boundary: boundary("diff", 0, 16), evidence: { ...proof, candidateDigest: "e".repeat(64) } }), "incomplete-evidence")
    assertHeld(VerificationContinuation.reduce(final.state, { type: "revalidate",
      boundary: boundary("diff", 0, 16, { fingerprint: { ...fingerprint, pathsSha256: "e".repeat(64) } }) }), "fingerprint-diverged")
    expect(initial.visibleActions).toBe(1)
    expect(status.state.ledger).toHaveLength(2)
  })

  test("refuses out-of-order, unauthorized test provenance, duplicate IDs, and conflicting receipt replay", () => {
    const initial = VerificationContinuation.admit(plan, boundary("test", 3, 10))
    assertHeld(VerificationContinuation.reduce(initial, { type: "plan-read", step: "status", attemptID: "early",
      callID: "early", boundary: boundary("status", 3, 10) }), "out-of-order")
    assertHeld(VerificationContinuation.reduce(initial, { type: "test-settled",
      receipt: { ...testReceipt(), provenance: "host-continuation" } as unknown as VerificationContinuation.TestReceipt,
      boundary: boundary("test", 2, 11) }), "receipt-mismatch")
    const status = statusPending()
    const repeated = VerificationContinuation.reduce(status.state, { type: "plan-read", step: "status",
      attemptID: status.intent.attemptID, callID: status.intent.callID, boundary: status.boundary })
    expect(repeated.replay).toBe(true)
    expect(repeated.effect).toBeUndefined()
    const steered = VerificationContinuation.reduce(status.state, { type: "plan-read", step: "status",
      attemptID: status.intent.attemptID, callID: status.intent.callID, boundary: { ...status.boundary, unsteered: false } })
    assertHeld(steered, "steered")
    const actualLate = finish(steered.state, status.intent, 13)
    assertHeld(actualLate, "steered")
    expect(actualLate.state.ledger.at(-1)?.type).toBe("read-receipt")
    assertHeld(VerificationContinuation.reduce(status.state, { type: "plan-read", step: "diff", attemptID: "early-diff",
      callID: "early-diff", boundary: boundary("diff", 1, 13) }), "out-of-order")
    const receipt = readReceipt(status.intent)
    const next = finish(status.state, status.intent, 13, receipt)
    const conflicting = finish(next.state, status.intent, 14, { ...receipt, evidence: { ...receipt.evidence!, stdoutSha256: "f".repeat(64) } })
    assertHeld(conflicting, "conflicting-receipt")
    expect(conflicting.state.status).toEqual(receipt)
    expect(conflicting.state.ledger.at(-2)?.type).toBe("rejected-receipt")
    assertHeld(VerificationContinuation.reduce(next.state, { type: "plan-read", step: "diff",
      attemptID: status.intent.attemptID, callID: "different", boundary: boundary("diff", 1, 14) }), "conflicting-intent")
  })

  test("admission rejects invalid plans and unverified workspaces without a dispatch", () => {
    const invalid: VerificationContinuation.VerificationPlanV1[] = [
      { ...plan, admittedPaths: ["../escape"] },
      { ...plan, admittedPaths: [".git/config"] },
      { ...plan, admittedPaths: ["src/a.ts", "src/a.ts"] },
      { ...plan, test: { ...plan.test, command: "bun test", args: ["; rm"] } },
      { ...plan, test: { ...plan.test, command: "pytest", args: ["--collect-only"] } },
      { ...plan, limits: { ...plan.limits, maxVisibleActions: 2 } },
      { ...plan, test: { ...plan.test, oracleRef: "" } },
    ]
    for (const bad of invalid) {
      const state = VerificationContinuation.admit(bad, boundary("test", 3, 10))
      expect(state.phase).toBe("held")
      if (state.phase === "held") expect(state.reason).toBe("invalid-plan")
    }
    for (const changes of [{ workspaceVerified: false }, { exclusive: false }, { native: false }, { foreground: false },
      { unscoped: false }, { workflowFree: false }, { authorized: false }, { materialized: false }, { idle: false }])
      expect(VerificationContinuation.admit(plan, boundary("test", 3, 10, changes)).phase).toBe("held")
  })

  test("bounds the plan's path witnesses before D1 and accepts the maximum full receipt envelope", () => {
    const paths = Array.from({ length: VerificationContinuation.MAX_VERIFICATION_PATHS }, (_, i) =>
      "src/file-" + String(i).padStart(4, "0") + ".ts")
    const before = { ...fingerprint, changedPaths: paths }
    const oversized = [...paths, "src/too-many.ts"]
    for (const badPaths of [oversized, ["src/" + "x".repeat(4093)]]) {
      const refused = VerificationContinuation.admitUnknown({ ...plan, admittedPaths: badPaths },
        boundary("test", 3, 10, { fingerprint: { ...before, changedPaths: badPaths } }))
      expect(refused.type).toBe("refused")
      if (refused.type === "refused") expect(refused.reason).toBe("invalid-plan")
      expect(VerificationContinuation.tryReadInputDigest({ binding, step: "status", paths: badPaths, before })).toBeUndefined()
    }
    expect(VerificationContinuation.tryReadInputDigest({
      binding, step: "status", paths, before: { ...before, changedPaths: oversized },
    })).toBeUndefined()
    const admittedPlan = { ...plan, admittedPaths: paths }
    const admitted = VerificationContinuation.admitUnknown(admittedPlan, boundary("test", 3, 10, { fingerprint: before }))
    if (admitted.type !== "admitted") throw new Error("The maximum is a supported plan")
    let state = VerificationContinuation.reduce(admitted.state, { type: "test-settled",
      receipt: testReceipt(admittedPlan, { before, after: before }), boundary: boundary("test", 2, 11, { fingerprint: before }) }).state
    expect(state.phase).toBe("ready-status")
    for (const [step, time] of [["status", 12], ["diff", 14]] as const) {
      const intent = VerificationContinuation.reduce(state, { type: "plan-read", step, attemptID: step + "-large",
        callID: step + "-large", boundary: boundary(step, state.remainingVisibleActions, time, { fingerprint: before }) })
      if (!intent.effect) throw new Error("Maximum-path intent should be admitted")
      expect(VerificationContinuation.tryReadInputDigest(intent.effect)).toBe(intent.effect.inputDigest)
      const settled = VerificationContinuation.reduce(intent.state, { type: "read-settled",
        receipt: readReceipt(intent.effect, { observedChangedPaths: paths }),
        boundary: boundary(step, intent.state.remainingVisibleActions, time + 1, { fingerprint: before }) })
      expect(settled.accepted).toBe(true)
      expect(settled.effect).toBeUndefined()
      state = settled.state
    }
    if (state.phase !== "await-decision") throw new Error("The maximum complete evidence must not overflow ingress")
    expect(state.candidate.permittedChangedPaths).toEqual(paths)
    expect(state.visibleActions).toBe(3)
  })

  test("D1 admission must be the original pre-test allowance, not a post hoc snapshot", () => {
    for (const [pre, post, reason] of [[2, 2, "budget-changed"], [2, 1, "budget-exhausted"], [4, 2, "budget-changed"],
      [3, 0, "budget-changed"], [1, 0, "budget-exhausted"]] as const) {
      const admitted = VerificationContinuation.admit(plan, boundary("test", pre, 10))
      expect(admitted.phase).toBe("await-test")
      expect(admitted.admissionRemaining).toBe(pre)
      const result = VerificationContinuation.reduce(admitted, { type: "test-settled", receipt: testReceipt(),
        boundary: boundary("test", post, 11) })
      assertHeld(result, reason)
      expect(result.state.visibleActions).toBe(1)
      expect(result.state.ledger.at(-2)?.type).toBe("test-receipt")
      assertHeld(VerificationContinuation.reduce(result.state, { type: "plan-read", step: "status", attemptID: "x",
        callID: "y", boundary: boundary("status", post, 12) }))
    }
  })

  test("unknown malformed, cyclic, accessor and forged ingress is refused without manufacturing a state", () => {
    const b = boundary("test", 3, 10)
    const admitted = VerificationContinuation.admitUnknown(plan, b)
    expect(admitted.type).toBe("admitted")
    const malformed: unknown[] = [undefined, {}, { ...plan, binding: null }, { ...plan, test: { ...plan.test, oracleRef: undefined } }]
    const cyclic = { ...plan, binding: { ...binding } as Record<string, unknown> }
    cyclic.binding.ownerSession = cyclic
    malformed.push(cyclic)
    let invoked = 0
    const accessor = { ...plan, get binding() { invoked++; return binding } }
    malformed.push(accessor)
    const trap = new Proxy(plan, { ownKeys() { throw new Error("untrusted proxy") } })
    malformed.push(trap)
    for (const bad of malformed) {
      const result = VerificationContinuation.admitUnknown(bad, b)
      expect(result).toEqual({ type: "refused", reason: "invalid-plan" })
    }
    expect(invoked).toBe(0)
    // The stable adapter seam uses the same getter-free snapshot as admission,
    // without aliasing the caller's nested mutable values.
    expect(VerificationContinuation.copyVerificationData(accessor)).toBeUndefined()
    expect(VerificationContinuation.copyVerificationData(cyclic)).toBeUndefined()
    expect(VerificationContinuation.copyVerificationData(trap)).toBeUndefined()
    expect(invoked).toBe(0)
    const mutable = { paths: ["a"], nested: { count: 1 } }
    const copied = VerificationContinuation.copyVerificationData(mutable)
    mutable.paths.push("b")
    mutable.nested.count = 2
    expect(copied).toEqual({ paths: ["a"], nested: { count: 1 } })
    const badBoundary = { ...b, fingerprint: { ...fingerprint } as Record<string, unknown> }
    badBoundary.fingerprint.changedPaths = [badBoundary]
    expect(VerificationContinuation.admitUnknown(plan, badBoundary)).toEqual({ type: "refused", reason: "boundary-mismatch" })
    expect(VerificationContinuation.tryReadInputDigest({ binding, step: "status", paths: [cyclic], before: fingerprint })).toBeUndefined()
    const state = ready()
    assertHeld(VerificationContinuation.reduce(state, { type: "plan-read", step: "status", attemptID: "bad",
      callID: "bad", boundary: { ...b, binding: null } as unknown as VerificationContinuation.Boundary }), "boundary-mismatch")
    const event = { type: "plan-read", step: "status", attemptID: "bad", callID: "bad", boundary: badBoundary }
    assertHeld(VerificationContinuation.reduce(state, event as unknown as VerificationContinuation.Event), "receipt-mismatch")
  })

  test("D1 must be a published foreground single-tool provider settlement with actual complete evidence", () => {
    const failures: [Partial<VerificationContinuation.TestReceipt>, VerificationContinuation.HoldReason][] = [
      [{ outcome: "refused" }, "refused"], [{ outcome: "failed" }, "failed"],
      [{ outcome: "interrupted" }, "interrupted"], [{ outcome: "ambiguous" }, "ambiguous"],
      [{ timeout: true }, "timeout"], [{ truncated: true }, "truncated"],
      [{ exit: undefined }, "missing-exit"], [{ exit: 1 }, "nonzero-exit"],
      [{ evidence: { ...testEvidence, available: false } }, "incomplete-evidence"],
      [{ evidence: undefined }, "incomplete-evidence"],
      [{ after: { ...fingerprint, candidateTree: "e".repeat(40) } }, "fingerprint-diverged"],
      [{ after: undefined }, "fingerprint-diverged"],
      [{ command: "pytest" }, "receipt-mismatch"], [{ args: ["other"] }, "receipt-mismatch"],
      [{ oracle: { ...testReceipt().oracle, executedTests: 0 } }, "receipt-mismatch"],
      [{ oracle: { ...testReceipt().oracle, ref: "unapproved-oracle" } }, "receipt-mismatch"],
      [{ oracle: { ...testReceipt().oracle, proofRef: "" } }, "receipt-mismatch"],
      [{ oracle: undefined } as unknown as Partial<VerificationContinuation.TestReceipt>, "receipt-mismatch"],
      [{ oracle: { ...testReceipt().oracle, nonzero: false } } as unknown as Partial<VerificationContinuation.TestReceipt>, "receipt-mismatch"],
      [{ settlementVerified: false } as unknown as Partial<VerificationContinuation.TestReceipt>, "receipt-mismatch"],
      [{ singleTool: false } as unknown as Partial<VerificationContinuation.TestReceipt>, "receipt-mismatch"],
      [{ providerExecuted: true } as unknown as Partial<VerificationContinuation.TestReceipt>, "receipt-mismatch"],
    ]
    for (const [changes, reason] of failures) {
      const state = VerificationContinuation.admit(plan, boundary("test", 3, 10))
      const result = VerificationContinuation.reduce(state, { type: "test-settled", receipt: testReceipt(plan, changes),
        boundary: boundary("test", 2, 11) })
      assertHeld(result, reason)
      assertHeld(VerificationContinuation.reduce(result.state, { type: "plan-read", step: "status", attemptID: "x",
        callID: "y", boundary: boundary("status", 2, 12) }))
    }
  })

  test("a failure, error or incomplete observation in either read step is retained and never advances", () => {
    for (const step of ["status", "diff"] as const) {
      const entry = step === "status" ? statusPending() : diffPending()
      const e = evidence(step)
      const cases: [Partial<VerificationContinuation.ReadReceipt>, VerificationContinuation.HoldReason, boolean?][] = [
        [{ outcome: "refused" }, "refused"], [{ outcome: "failed" }, "failed"],
        [{ outcome: "interrupted" }, "interrupted"], [{ outcome: "ambiguous" }, "ambiguous"],
        [{ timeout: true }, "timeout"], [{ truncated: true }, "truncated"],
        [{ exit: undefined }, "missing-exit"], [{ exit: 9 }, "nonzero-exit"],
        [{ evidence: undefined }, "incomplete-evidence", step !== "diff"], [{ evidence: { ...e, complete: false } }, "incomplete-evidence"],
        [{ evidence: { ...e, verified: false } }, "incomplete-evidence"], [{ evidence: { ...e, available: false } }, "incomplete-evidence"],
        [{ evidence: { ...e, stdoutBytes: 0 } }, "incomplete-evidence"],
        [{ failureReason: "output-incomplete", outcome: "failed", evidence: { ...e, complete: false } }, "failed"],
        [{ failureReason: "output-withheld", outcome: "succeeded" }, "incomplete-evidence", false],
        [{ truncated: true, failureReason: "output-incomplete", evidence: { ...e, complete: false }, outcome: "failed" }, "truncated"],
        [{ after: undefined }, "fingerprint-diverged"],
        [{ observedChangedPaths: ["src/a.ts"] }, "fingerprint-diverged", false],
        [{ observedChangedPaths: undefined }, "incomplete-evidence", false],
        [{ timeout: true, after: { ...fingerprint, indexTree: "e".repeat(40) } }, "fingerprint-diverged"],
      ]
      if (step === "diff") cases.push([{ fullDiffSha256: "f".repeat(64) }, "receipt-mismatch", false],
        [{ fullDiffSha256: undefined }, "incomplete-evidence", false], [{ candidateTree: "e".repeat(40) }, "fingerprint-diverged", false])
      for (const [changes, reason, retain = true] of cases) {
        const receipt = readReceipt(entry.intent, changes)
        const result = finish(entry.state, entry.intent, 16, receipt)
        assertHeld(result, reason)
        if (retain) expect(result.state.ledger.at(-2)).toEqual({ type: "read-receipt", receipt,
          boundary: boundary(step, entry.state.remainingVisibleActions, 16) })
        else expect(result.state.ledger.at(-2)).toMatchObject({ type: "rejected-receipt", reason })
        expect(result.state.visibleActions).toBe(entry.state.visibleActions)
        expect(VerificationContinuation.reduce(result.state, { type: "recover" }).state).toBe(result.state)
      }
    }
  })

  test("semantic receipt and witness ingress rejects known-field smuggling without retaining untrusted DTOs", () => {
    const marker = "UNVALIDATED_SEMANTIC_MARKER"
    const status = statusPending()
    const diff = diffPending()
    const assertRedacted = (result: VerificationContinuation.Transition, prior: VerificationContinuation.State) => {
      assertHeld(result)
      expect(result.accepted).toBe(false)
      expect(JSON.stringify(result.state)).not.toContain(marker)
      expect(result.state.visibleActions).toBe(prior.visibleActions)
      expect(result.state.ledger.filter((entry) => entry.type === "read-receipt")).toEqual(
        prior.ledger.filter((entry) => entry.type === "read-receipt"))
      const rejected = result.state.ledger.at(-2)
      expect(rejected?.type).toBe("rejected-receipt")
      if (rejected?.type !== "rejected-receipt") throw new Error("Expected redacted audit")
      expect(Object.keys(rejected).sort()).toEqual(["reason", "receiptDigest", "type", "witnessDigest"].sort())
      expect(rejected.receiptDigest).toMatch(/^[a-f0-9]{64}$/)
      expect(rejected.witnessDigest).toMatch(/^[a-f0-9]{64}$/)
    }
    const cases: Array<[typeof status, Partial<VerificationContinuation.ReadReceipt>, Partial<VerificationContinuation.Boundary>?]> = [
      [status, { fullDiffSha256: marker + "\\nraw" }],
      [status, { candidateTree: "e".repeat(40) }],
      [status, { fullDiffSha256: "e".repeat(64) }],
      [diff, { fullDiffSha256: marker }],
      [diff, { candidateTree: marker }],
      [diff, { outcome: "failed", fullDiffSha256: "e".repeat(64) }],
      [diff, { outcome: "refused", candidateTree: "e".repeat(40) }],
      [status, { after: { ...fingerprint, head: marker } }],
      [status, { after: { ...fingerprint, changedPaths: ["../" + marker] } }],
      [status, { after: { ...fingerprint, changedPaths: ["src/" + marker + ".ts"] } }],
      [status, { observedChangedPaths: ["src/" + marker + ".ts"] }],
      [status, { evidence: { ...evidence("status"), ref: marker + " raw" } }],
      [status, { evidence: { ...evidence("status"), stdoutSha256: marker } }],
      [status, { evidence: { ...evidence("status"), stderrSha256: marker } }],
      [status, { receiptRef: marker + " raw" }],
      [status, { binding: { ...binding, ownerSession: marker } }],
      [status, {}, { binding: { ...binding, canonicalWorktree: "/foreign/" + marker } }],
      [status, {}, { authorityRef: marker }],
      [status, {}, { fingerprint: { ...fingerprint, candidateTree: marker } }],
      [status, {}, { fingerprint: { ...fingerprint, changedPaths: ["../" + marker] } }],
      [status, {}, { fingerprint: { ...fingerprint, changedPaths: ["src/" + marker + ".ts"] } }],
    ]
    for (const [entry, changes, witness] of cases) {
      const receipt = readReceipt(entry.intent, changes)
      const event: VerificationContinuation.Event = { type: "read-settled", receipt,
        boundary: boundary(entry.intent.step, entry.state.remainingVisibleActions, 16, witness) }
      const result = VerificationContinuation.reduce(entry.state, event)
      assertRedacted(result, entry.state)
      const duplicate = VerificationContinuation.reduce(result.state, event)
      expect(duplicate.replay).toBe(true)
      expect(duplicate.effect).toBeUndefined()
      expect(duplicate.state).toBe(result.state)
    }
    const validDrift = { ...fingerprint, pathsSha256: "e".repeat(64) }
    const receipt = readReceipt(status.intent, { after: validDrift, outcome: "failed", failureReason: "stale-boundary" })
    const witness = boundary("status", status.state.remainingVisibleActions, 16, { fingerprint: validDrift })
    const result = VerificationContinuation.reduce(status.state, { type: "read-settled", receipt, boundary: witness })
    assertHeld(result, "fingerprint-diverged")
    expect(result.accepted).toBe(true)
    expect(result.state.ledger.at(-2)).toEqual({ type: "read-receipt", receipt, boundary: witness })
    const readyState = ready()
    const forged = VerificationContinuation.reduce(readyState, { type: "plan-read", step: "status",
      attemptID: marker + " raw", callID: "valid-call", boundary: boundary("status", 2, 12) })
    assertHeld(forged)
    expect(JSON.stringify(forged.state)).not.toContain(marker)
    const admitted = VerificationContinuation.admit(plan, boundary("test", 3, 10))
    const poisonedTest = VerificationContinuation.reduce(admitted, { type: "test-settled",
      receipt: testReceipt(plan, { oracle: { ...testReceipt().oracle, proofRef: marker + " raw" } }), boundary: boundary("test", 2, 11) })
    assertRedacted(poisonedTest, admitted)
    const complete = finish(diff.state, diff.intent, 16).state
    if (complete.phase !== "await-decision") throw new Error("Missing candidate")
    const proof: VerificationContinuation.DecisionEvidenceProof = { candidateDigest: complete.candidate.candidateDigest,
      proofRef: "valid-proof", verified: true, testEvidence, statusEvidence: evidence("status"), diffEvidence: evidence("diff") }
    for (const malformed of [{ ...proof, proofRef: marker + " raw" },
      { ...proof, diffEvidence: { ...proof.diffEvidence, ref: marker + " raw" } },
      { ...proof, statusEvidence: { ...proof.statusEvidence, stdoutSha256: marker } },
      { ...proof, statusEvidence: { ...proof.statusEvidence, ref: marker } }]) {
      const checked = VerificationContinuation.reduce(complete, { type: "revalidate-evidence",
        boundary: boundary("diff", 0, 17), evidence: malformed })
      assertHeld(checked, "incomplete-evidence")
      expect(JSON.stringify(checked.state)).not.toContain(marker)
    }
  })

  test("every authority, identity, lease, budget and scope observation is rechecked before each read and on settlement", () => {
    const mutations: Partial<VerificationContinuation.Boundary>[] = [
      ...(["ownerSession", "inputID", "seatID", "workspaceID", "canonicalWorktree", "canonicalRepo", "policyRevision",
        "authorizationRef", "childReceiptRef", "cardBinding", "leaseID", "planID"] as const)
        .map((key) => ({ binding: { ...binding, [key]: binding[key] + "-changed" } })),
      { authorized: false }, { materialized: false }, { exclusive: false }, { foreground: false },
      { native: false }, { unscoped: false }, { workflowFree: false }, { workspaceVerified: false }, { unsteered: false }, { idle: false },
      { now: 100 }, { now: 1 }, { remainingVisibleActions: 999 },
      { fingerprint: { ...fingerprint, head: "e".repeat(40) } },
      { fingerprint: { ...fingerprint, indexTree: "e".repeat(40) } },
      { fingerprint: { ...fingerprint, candidateTree: "e".repeat(40) } },
      { fingerprint: { ...fingerprint, pathsSha256: "e".repeat(64) } },
      { fingerprint: { ...fingerprint, changedPaths: ["src/a.ts"] } },
    ]
    const readyStatus = ready()
    const status = dispatch(readyStatus, "status", 12)
    const readyDiff = finish(status.state, status.intent, 13).state
    const diff = dispatch(readyDiff, "diff", 14)
    for (const [before, after, step] of [[readyStatus, status, "status"], [readyDiff, diff, "diff"]] as const) {
      for (const mutation of mutations) {
        assertHeld(VerificationContinuation.reduce(before, { type: "plan-read", step, attemptID: "new",
          callID: "new", boundary: boundary(step, before.remainingVisibleActions, 15, mutation) }))
        assertHeld(finish(after.state, after.intent, 16, readReceipt(after.intent),
          boundary(step, after.state.remainingVisibleActions, 16, mutation)))
      }
      assertHeld(VerificationContinuation.reduce(before, { type: "plan-read", step, attemptID: "empty",
        callID: "empty", boundary: boundary(step, 0, 15) }), "budget-exhausted")
      assertHeld(finish(after.state, after.intent, 16, readReceipt(after.intent),
        boundary(step, after.state.remainingVisibleActions, 16, { authorityRef: "different-authority" })), "authority-changed")
    }
  })

  test("reopen before dispatch or after a durable receipt is inert; in-flight crashes hold until exact reconciliation", () => {
    const start = ready()
    expect(VerificationContinuation.reduce(start, { type: "recover" }).state).toBe(start)
    for (const step of ["status", "diff"] as const) {
      const entry = step === "status" ? statusPending() : diffPending()
      const recovered = VerificationContinuation.reduce(entry.state, { type: "recover" })
      assertHeld(recovered, "ambiguous-crash")
      expect(recovered.state.ledger.filter((entry) => entry.type === "read-receipt").length).toBe(step === "status" ? 0 : 1)
      expect(VerificationContinuation.reduce(recovered.state, { type: "recover" }).state).toBe(recovered.state)
      const actual = readReceipt(entry.intent)
      const late = finish(recovered.state, entry.intent, 17, actual)
      assertHeld(late, "out-of-order")
      const reconciled = VerificationContinuation.reduce(late.state, {
        type: "reconcile-read", receipt: actual, boundary: boundary(step, entry.state.remainingVisibleActions, 18),
        reconciliation: { verified: true, receiptRef: actual.receiptRef, attemptID: actual.attemptID },
      })
      expect(reconciled.state.phase).toBe(step === "status" ? "ready-diff" : "await-decision")
      expect(reconciled.effect).toBeUndefined()
      expect(VerificationContinuation.reduce(reconciled.state, { type: "recover" }).state).toBe(reconciled.state)
      const replay = VerificationContinuation.reduce(reconciled.state, {
        type: "reconcile-read", receipt: actual, boundary: boundary(step, entry.state.remainingVisibleActions, 18),
        reconciliation: { verified: true, receiptRef: actual.receiptRef, attemptID: actual.attemptID },
      })
      expect(replay.replay).toBe(true)
      expect(replay.state).toBe(reconciled.state)
      const fresh = finish(reconciled.state, entry.intent, 19, actual)
      expect(fresh.accepted).toBe(true)
      expect(fresh.replay).toBe(false)
      expect(fresh.state.phase).toBe(reconciled.state.phase)
      expect(fresh.state.ledger).toBe(reconciled.state.ledger)
      expect(fresh.effect).toBeUndefined()
    }
  })

  test("receipt replay binds the original witness; any new observation rechecks current authority and invalidates stale readiness", () => {
    const status = statusPending()
    const statusReceipt = readReceipt(status.intent)
    const afterStatus = finish(status.state, status.intent, 13, statusReceipt)
    assertHeld(VerificationContinuation.reduce(afterStatus.state, { type: "test-settled", receipt: testReceipt(),
      boundary: boundary("test", 0, 14) }), "budget-changed")
    assertHeld(finish(status.state, status.intent, 13, statusReceipt, boundary("status", 0, 13)), "budget-changed")
    const diff = dispatch(afterStatus.state, "diff", 14)
    const final = finish(diff.state, diff.intent, 15)
    if (final.state.phase !== "await-decision") throw new Error("Missing candidate")
    const proof: VerificationContinuation.DecisionEvidenceProof = { candidateDigest: final.state.candidate.candidateDigest,
      proofRef: "proof", verified: true, testEvidence, statusEvidence: evidence("status"), diffEvidence: evidence("diff") }
    const proofEvent: VerificationContinuation.Event = { type: "revalidate-evidence", boundary: boundary("diff", 0, 16), evidence: proof }
    const verified = VerificationContinuation.reduce(final.state, proofEvent)
    if (verified.state.phase !== "await-decision") throw new Error("Missing verified candidate")
    expect(verified.state.evidenceReady).toBe(true)
    const past = VerificationContinuation.reduce(verified.state, { type: "test-settled",
      receipt: testReceipt(), boundary: boundary("test", 2, 11) })
    expect(past.replay).toBe(true)
    expect(past.state).toBe(verified.state)
    const oldStatus = finish(verified.state, status.intent, 13, statusReceipt, boundary("status", 1, 13))
    expect(oldStatus.replay).toBe(true)
    expect(oldStatus.state).toBe(verified.state)
    const change = finish(verified.state, status.intent, 17, statusReceipt, boundary("status", 0, 17))
    expect(change.replay).toBe(false)
    expect(change.effect).toBeUndefined()
    if (change.state.phase !== "await-decision") throw new Error("Only readiness should be invalidated")
    expect(change.state.evidenceReady).toBe(false)
    expect(change.state.ledger).toBe(verified.state.ledger)
    expect(change.state.visibleActions).toBe(verified.state.visibleActions)
    const revoked = finish(verified.state, status.intent, 17, statusReceipt, boundary("status", 0, 17, { authorized: false }))
    assertHeld(revoked, "authority-changed")
    const cannotResurrect = finish(revoked.state, status.intent, 13, statusReceipt, boundary("status", 1, 13))
    expect(cannotResurrect.replay).toBe(true)
    expect(cannotResurrect.state).toBe(revoked.state)
    assertHeld(finish(verified.state, diff.intent, 17, readReceipt(diff.intent),
      boundary("diff", 0, 17, { binding: { ...binding, leaseID: "revoked-lease" } })), "boundary-mismatch")
    assertHeld(VerificationContinuation.reduce(verified.state, { ...proofEvent, boundary: boundary("diff", 0, 17, { authorized: false }) }),
      "authority-changed")
    assertHeld(VerificationContinuation.reduce(verified.state, { ...proofEvent, boundary: boundary("diff", 0, 17) }),
      "incomplete-evidence")
    const recovered = VerificationContinuation.reduce(verified.state, { type: "recover" })
    if (recovered.state.phase !== "await-decision") throw new Error("Recovery must retain the identity")
    const staleProof = VerificationContinuation.reduce(recovered.state, proofEvent)
    expect(staleProof.replay).toBe(true)
    expect(staleProof.state).toBe(recovered.state)
    expect(recovered.state.evidenceReady).toBe(false)
    const heldProof = VerificationContinuation.reduce(revoked.state, proofEvent)
    expect(heldProof.replay).toBe(true)
    expect(heldProof.state).toBe(revoked.state)
  })

  test("read retry requires the explicit retry policy, same lease and authority, a fresh attempt, enough budget and quiescence", () => {
    const p = { ...plan, read: { ...plan.read, retryPolicyRef: "owner-retry-policy" }, limits: { ...plan.limits, maxVisibleActions: 4 } }
    const entry = dispatch(ready(p), "status", 12)
    const crashed = VerificationContinuation.reduce(entry.state, { type: "recover" }).state
    const event = { type: "retry-read" as const, step: "status" as const,
      attemptID: "retry-attempt", callID: "retry-call", boundary: boundary("status", 2, 13),
      retry: { policyRef: "owner-retry-policy", authorizationRef: binding.authorizationRef,
        previousAttemptID: entry.intent.attemptID, verified: true as const } }
    for (const bad of [
      { ...event, attemptID: entry.intent.attemptID },
      { ...event, callID: entry.intent.callID },
      { ...event, retry: { ...event.retry, verified: false } as unknown as VerificationContinuation.RetryAuthorization },
      { ...event, retry: { ...event.retry, policyRef: "other" } },
      { ...event, boundary: { ...event.boundary, authorityRef: "other" } },
      { ...event, boundary: { ...event.boundary, binding: { ...binding, leaseID: "other" } } },
      { ...event, boundary: { ...event.boundary, idle: false } },
      { ...event, boundary: { ...event.boundary, remainingVisibleActions: 1 } },
    ]) assertHeld(VerificationContinuation.reduce(crashed, bad))
    const retry = VerificationContinuation.reduce(crashed, event)
    expect(retry.state.phase).toBe("status-pending")
    expect(retry.state.visibleActions).toBe(3)
    expect(retry.effect?.attemptID).toBe("retry-attempt")
    expect(retry.state.ledger.filter((e) => e.type === "read-intent")).toHaveLength(2)
    const repeated = VerificationContinuation.reduce(retry.state, event)
    expect(repeated.replay).toBe(true)
    expect(repeated.effect).toBeUndefined()
    const fakeFailure = VerificationContinuation.reduce(entry.state, { type: "hold", reason: "timeout" })
    assertHeld(fakeFailure, "manual-hold")
    assertHeld(VerificationContinuation.reduce(fakeFailure.state, event), "retry-not-authorized")
    if (!retry.effect) throw new Error("Missing retry intent")
    assertHeld(finish(retry.state, entry.intent, 14), "receipt-mismatch")
    const next = finish(retry.state, retry.effect, 14)
    expect(next.state.phase).toBe("ready-diff")
    const diff = dispatch(next.state, "diff", 15)
    expect(finish(diff.state, diff.intent, 16).state.phase).toBe("await-decision")
    expect(diff.state.visibleActions).toBe(4)
    const defaultCrash = VerificationContinuation.reduce(statusPending().state, { type: "recover" }).state
    assertHeld(VerificationContinuation.reduce(defaultCrash, { ...event, retry: {
      ...event.retry, previousAttemptID: "status-attempt",
    } }), "retry-not-authorized")
  })
})
