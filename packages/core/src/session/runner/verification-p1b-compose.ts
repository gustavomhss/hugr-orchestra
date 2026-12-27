// Default-uninstalled private composition. Only a trusted Location host may construct it;
// the runtime and store are capability objects, never parsed from tool input.
import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { Effect } from "effect"
import { BashOutput } from "../../tool/bash-output"
import * as VerificationD1 from "../../tool/verification-d1"
import { VerificationContinuation as P0 } from "./verification-continuation"
import { VerificationHost as P1 } from "./verification-host"
import { VerificationReadPort as ReadPort } from "./verification-read-port"
import * as C from "./verification-p1b-contract"

const digest = (text: string) => createHash("sha256").update(text, "utf8").digest("hex")
type Dependencies = {
  readonly custody: C.CustodyRuntime
  readonly privateStore: C.PrivateStore
  readonly reader: C.EvidenceReader
  /** Trusted custodian's own sealed handles; no source paths accepted here. */
  readonly image: (imageDigest: string) => Effect.Effect<C.SealedImage | undefined>
  /** Recheck real active policy/inspection, including diagnostic scope, on every capture. */
  readonly inspect: (scope: C.OwnerScope, capture: ReadPort.RetainInput) => Effect.Effect<boolean>
  readonly now?: () => number
}
type Reservation = C.Reservation & {
  readonly registration: object
  readonly image: C.SealedImage
  remaining: number
  attempted: boolean
  lastRead?: { readonly intent: P0.ReadIntent; readonly observation: P1.ReadExecution["observation"]; readonly runnerCurrent: Effect.Effect<boolean> }
}
export function make(deps: Dependencies): P1.Port {
  // In-memory execution bindings are not persisted grants. Store reserve remains authoritative,
  // and a crash cannot restore execution capability from this map.
  const byAttempt = new Map<string, Reservation>()
  const denied = new Set<string>()
  const byPlan = new Map<string, Reservation>()
  const now = deps.now ?? Date.now
  // Preflight may reserve a real preparing attempt to classify absent vs restricted. Access
  // and immutable custody checks cannot themselves authorize a process before actual dispatch.
  const leaseCurrent = (r: Reservation) => Effect.gen(function* () {
    return r.scope.expiresAt > now() && r.admission.plan.limits.deadline > now() &&
      (yield* deps.custody.available) && (yield* deps.custody.verifyImage(r.enrollment, r.image))
  })
  const current = (r: Reservation) => Effect.gen(function* () {
    return (yield* leaseCurrent(r)) && (yield* deps.privateStore.executionCurrent(r.scope))
  })
  const matchPlan = (r: Reservation, plan: P0.VerificationPlanV1) =>
    isDeepStrictEqual(r.admission.plan, plan)
  const boundary = (r: Reservation, step: P0.Step, remaining = r.remaining): P0.Boundary =>
    ({ ...r.admission.boundary, step, now: now(), remainingVisibleActions: remaining })
  const lookup = (plan: P0.VerificationPlanV1) => {
    const r = byPlan.get(plan.binding.planID)
    return r && matchPlan(r, plan) ? r : undefined
  }
  const evidenceMatches = (a: C.D1Attestation, combined: string) =>
    combined.length > 0 && !combined.includes("\uFFFD") && Buffer.byteLength(combined, "utf8") === a.capturedBytes &&
    digest(combined) === a.capturedSha256
  const validD1 = (r: Reservation, a: C.D1Attestation, call: { messageID: string; callID: string }) =>
    a.profile === C.profile && isDeepStrictEqual(a.scope, r.scope) && a.messageID === call.messageID && a.callID === call.callID &&
    a.nonInteractive === true && a.joined === true && a.isolated === true && a.exit === 0 &&
    a.executable === "/usr/bin/python3" && isDeepStrictEqual(a.argv, ["-m", "unittest", "orchestra_candidate_json"]) &&
    a.oracleRef === C.oracleRef && Number.isSafeInteger(a.executedTests) && a.executedTests > 0 &&
    a.testIDs.length === a.executedTests && new Set(a.testIDs).size === a.executedTests &&
    /^[0-9a-f]{64}$/.test(a.runtimeDigest) && isDeepStrictEqual(a.before, r.image.fingerprint) &&
    isDeepStrictEqual(a.after, r.image.fingerprint)
  const read = (step: P0.ReadStep, intent: P0.ReadIntent, stillCurrent: Effect.Effect<boolean>) => {
    const r = byPlan.get(intent.binding.planID)
    if (!r) return ReadPort.disabled[step](intent, stillCurrent)
    r.lastRead = undefined
    let actual: P1.ReadExecution | undefined
    const qualified = Effect.gen(function* () {
      return (yield* current(r)) && (yield* deps.privateStore.settlementCurrent(r.scope, intent)) && (yield* stillCurrent)
    })
    return ReadPort.make({
      withLease: (value, use) => deps.custody.withReadLease(r.scope, r.enrollment, r.image, value, qualified,
        (io) => use({
          binding: r.enrollment.binding, authorityRef: r.admission.boundary.authorityRef,
          capture: io.capture, run: io.run,
          inspectOutput: (capture) => deps.inspect(r.scope, capture),
          retainVerified: (capture) => deps.reader.retainRead(r.scope, capture),
          // Diagnostics aren't automatically authorized by a successful prior image lease.
        })).pipe(Effect.tap((result) => Effect.sync(() => { actual = result }))),
    })[step](intent, qualified).pipe(Effect.tap((result) => Effect.sync(() => {
      // Identity equality is necessary: ReadPort may independently refuse or mark a lease ambiguous.
      // Only the exact custody-returned validated result is eligible for historical settlement.
      if (actual === result && isDeepStrictEqual(result.observation.after, r.image.fingerprint) &&
        ["succeeded", "failed", "refused"].includes(result.observation.outcome)) r.lastRead = {
          intent: structuredClone(intent), observation: structuredClone(result.observation), runnerCurrent: stillCurrent,
        }
    })))
  }
  return {
    reserved: (attemptID) => byAttempt.has(attemptID) || denied.has(attemptID),
    authorizePromotion: (request) => deps.privateStore.authorizePromotion(request),
    closeAttempt: (attemptID) => {
      const r = byAttempt.get(attemptID)
      if (r && byPlan.get(r.scope.planID) === r) byPlan.delete(r.scope.planID)
      byAttempt.delete(attemptID); denied.delete(attemptID)
    },
    preAdmitted: (request) => Effect.gen(function* () {
      if (byAttempt.has(request.parentAttemptID) || denied.has(request.parentAttemptID)) return
      denied.add(request.parentAttemptID) // ambiguous reservation must stop, not fallback
      const result = yield* deps.privateStore.reserve(request)
      if (result.kind === "absent") { denied.delete(request.parentAttemptID); return }
      if (result.kind !== "reserved" || !VerificationD1.canonical(request.registration)) return
      const reserved = result.value
      // A successful reserve consumes the right even if image revalidation refuses below.
      // Never let a missing backend or mismatched image fall through to the owner repository.
      const { enrollment, admission, scope } = reserved
      const image = yield* deps.image(enrollment.imageDigest)
      if (!image || image.imageDigest !== enrollment.imageDigest || !isDeepStrictEqual(image.fingerprint, enrollment.fingerprint) ||
        !(yield* deps.custody.verifyImage(enrollment, image))) {
        denied.add(request.parentAttemptID)
        return
      }
      const r: Reservation = { ...reserved, image, registration: request.registration,
        remaining: admission.boundary.remainingVisibleActions, attempted: false }
      byAttempt.set(request.parentAttemptID, r)
      byPlan.set(scope.planID, r)
      if (admission.plan.test.command !== C.d1Command || !isDeepStrictEqual(admission.plan.test.args, C.d1Args) ||
        admission.plan.test.oracleRef !== C.oracleRef || enrollment.profile !== C.profile || !(yield* leaseCurrent(r)) ||
        !(yield* deps.privateStore.current(r.scope))) return
      return admission
    }),
    verifyReservation: (prepared, attemptID) => Effect.gen(function* () {
      const r = byAttempt.get(attemptID)
      return !!r && !r.attempted && r.registration === prepared.request.registration && matchPlan(r, prepared.state.plan) && (yield* current(r))
    }),
    executeD1: (prepared, call, stillCurrent) => Effect.gen(function* () {
      const r = byAttempt.get(call.parentAttemptID)
      if (!r || r.attempted || r.registration !== prepared.request.registration || !matchPlan(r, prepared.state.plan) ||
        call.cwd !== r.enrollment.binding.canonicalWorktree) return
      r.attempted = true
      const qualified = Effect.gen(function* () { return (yield* current(r)) && (yield* stillCurrent) })
      if (!(yield* qualified)) return
      const ran = yield* deps.custody.executeD1(r.scope, r.enrollment, r.image, {
        parentAttemptID: call.parentAttemptID, messageID: call.messageID, callID: call.callID,
        command: C.d1Command, args: C.d1Args, registration: r.registration,
      }, qualified)
      if (ran.type !== "settled") return
      const a = ran.attestation
      const combined = BashOutput.combinedCapture(BashOutput.structured(ran.output), BashOutput.content(ran.output))
      if (a && combined !== undefined && validD1(r, a, call) && evidenceMatches(a, combined) &&
        (yield* deps.custody.verifyIssuedD1(a)) && (yield* qualified)) {
        const evidence = yield* deps.reader.retainTest(r.scope, a, combined)
        if (evidence && (yield* qualified)) yield* deps.privateStore.recordD1(r.scope, { attestation: a, evidence })
      }
      // Ordinary Bash lowering and publisher remain the only model-visible D1 result.
      return ran.output
    }),
    testReceipt: (test, prepared) => Effect.gen(function* () {
      const r = byAttempt.get(test.attemptID)
      if (!r || !r.attempted || r.registration !== test.registration || !matchPlan(r, prepared.state.plan) ||
        !(yield* current(r))) return
      const record = yield* deps.privateStore.lookupD1(r.scope, test.messageID, test.callID)
      if (!record) return
      const a = record.attestation
      const combined = BashOutput.combinedCapture(test.state.structured, test.state.content)
      if (combined === undefined || !validD1(r, a, test) || !evidenceMatches(a, combined) || !(yield* deps.custody.verifyIssuedD1(a))) return
      const plan = r.admission.plan
      const receipt: P0.TestReceipt = {
        protocol: P0.protocol, binding: plan.binding, step: "test", provenance: "provider-request",
        executor: "orchestra", providerExecuted: false, singleTool: true, tool: "bash", settlementVerified: true,
        messageID: test.messageID, attemptID: test.attemptID, callID: test.callID, receiptRef: test.receiptRef,
        authorityRef: r.admission.boundary.authorityRef, inputDigest: P0.testInputDigest(plan), before: a.before, after: a.after,
        outcome: "succeeded", exit: 0, timeout: false, truncated: false, command: C.d1Command, args: C.d1Args,
        evidence: record.evidence, oracle: { verified: true, nonzero: true, ref: a.oracleRef, proofRef: a.oracleProofRef, executedTests: a.executedTests },
      }
      if (!(yield* deps.reader.verifyRetained(r.scope, receipt))) return
      r.remaining = r.admission.boundary.remainingVisibleActions - 1
      return { receipt, afterTest: boundary(r, "test") }
    }),
    boundary: (plan, step) => Effect.gen(function* () {
      const r = lookup(plan)
      return r && (yield* current(r)) ? boundary(r, step) : undefined
    }),
    afterReadBoundary: (intent, observation) => Effect.gen(function* () {
      const r = byPlan.get(intent.binding.planID), last = r?.lastRead
      if (!r || !last || !isDeepStrictEqual(last.intent, intent) || !isDeepStrictEqual(last.observation, observation)) return
      r.lastRead = undefined
      // A validated known failure can poison future custody. That is not a revocation of the already
      // witnessed completed process; separately require still-live owner/P0 scope and actual runner boundary.
      if (["succeeded", "failed", "refused"].includes(observation.outcome) &&
        (yield* deps.privateStore.settlementCurrent(r.scope, intent)) && (yield* last.runnerCurrent)) return boundary(r, intent.step)
    }),
    persistState: (transition, hash, witnesses) => Effect.gen(function* () {
      const r = byAttempt.get(transition.parentAttemptID)
      if (!r || !witnesses || !matchPlan(r, transition.state.plan)) return
      const ack = yield* deps.privateStore.append(r.scope, transition, witnesses, hash)
      if (ack) r.remaining = transition.state.remainingVisibleActions
      return ack
    }),
    confirmPublication: (parentAttemptID, receiptAck) => Effect.gen(function* () {
      const r = byAttempt.get(parentAttemptID)
      return !!r && (yield* deps.privateStore.confirmPublication(r.scope, receiptAck))
    }),
    status: (intent, stillCurrent) => read("status", intent, stillCurrent),
    diff: (intent, stillCurrent) => read("diff", intent, stillCurrent),
    revalidateEvidence: (plan, candidate, receipts) => Effect.gen(function* () {
      const r = lookup(plan)
      if (!r || !receipts.test.evidence || !receipts.status.evidence || !receipts.diff.evidence) return
      for (const receipt of [receipts.test, receipts.status, receipts.diff])
        if (!(yield* current(r)) || !(yield* deps.reader.verifyRetained(r.scope, receipt))) return
      if (!(yield* current(r))) return
      return { candidateDigest: candidate.candidateDigest, proofRef: "p1b-readback:" + crypto.randomUUID(), verified: true as const,
        testEvidence: receipts.test.evidence, statusEvidence: receipts.status.evidence, diffEvidence: receipts.diff.evidence }
    }),
  }
}
