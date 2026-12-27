import { describe, expect, test, spyOn } from "bun:test"
import { createSecretKey, randomBytes } from "node:crypto"
import path from "node:path"
import { sql } from "drizzle-orm"
import { Effect } from "effect"
import { Database } from "../src/database/database"
import { SessionMessage } from "../src/session/message"
import { SessionSchema } from "../src/session/schema"
import { VerificationContinuation as P0 } from "../src/session/runner/verification-continuation"
import type { VerificationHost as P1 } from "../src/session/runner/verification-host"
import { VerificationPrivateStore as Store } from "../src/session/runner/verification-private-store"
import { digest, hash } from "../src/session/runner/verification-private-codec"
import { profile, d1Command, d1Args, oracleRef, type Enrollment, type OwnerScope, type PrivateStore, type VerifiedD1Record } from "../src/session/runner/verification-p1b-contract"
import { tmpdir } from "./fixture/tmpdir"

const ownerSession = SessionSchema.ID.make("ses_private")
const inputID = SessionMessage.ID.make("msg_private")
const parentAttemptID = "attempt_private"
const messageID = "msg_native"
const callID = "call_native"
const fp: P0.WorkspaceFingerprint = {
  head: "a".repeat(40), indexTree: "b".repeat(40), candidateTree: "c".repeat(40),
  changedPaths: ["candidate.json"], pathsSha256: "d".repeat(64),
}

function fixture() {
  const now = Date.now()
  const deadline = now + 600_000
  const plan: P0.VerificationPlanV1 = {
    protocol: P0.protocol,
    binding: {
      planID: "plan_private", ownerSession, inputID, seatID: "maestro", workspaceID: "sealed",
      canonicalWorktree: "/candidate", canonicalRepo: "/candidate/.git", policyRevision: "p1",
      authorizationRef: "auth", childReceiptRef: "child", cardBinding: "card", leaseID: "lease",
    },
    baseHEAD: fp.head, admittedPaths: fp.changedPaths,
    test: { command: d1Command, args: d1Args, oracleRef },
    read: { status: true, diff: true, fullEvidenceRequired: true },
    limits: { maxVisibleActions: 3, deadline },
  }
  const enrollment: Enrollment = { profile, binding: plan.binding, imageDigest: "e".repeat(64), fingerprint: fp,
    epoch: 1, accessRevision: 1, expiresAt: deadline + 300_000 }
  const boundary = (step: P0.Step, remainingVisibleActions: number, offset = 0): P0.Boundary => ({
    binding: plan.binding, step, now: now + offset, remainingVisibleActions, authorized: true,
    materialized: true, exclusive: true, foreground: true, native: true, unscoped: true,
    workflowFree: true, unsteered: true, workspaceVerified: true, idle: true,
    authorityRef: "authority-" + step, fingerprint: fp,
  })
  // Test-only independently retained anchor; it survives closing and reopening
  // the actual SQLite database. It is deliberately NOT a production trust implementation.
  type Head = { readonly ordinal: number; readonly digest: string }
  const tips = new Map<string, Head>()
  const proof = {}
  const registration = {}
  let allowed = true
  let registrationAllowed = true
  let afterReserveWitness: (() => Effect.Effect<void>) | undefined
  let afterReserveOrdinal = 1
  let oracleAllowed = true
  let burn = false
  const trust: Store.ProtectedTrust = {
    key: createSecretKey(randomBytes(32)),
    witness: {
      read: (key) => Effect.sync(() => tips.get(key) ?? "missing"),
      advance: (key, prior, next) => Effect.sync(() => {
        if (JSON.stringify(tips.get(key) ?? "missing") !== JSON.stringify(prior) ||
          next.ordinal !== (prior === "missing" ? 0 : prior.ordinal + 1)) return false
        tips.set(key, next)
        // Simulate process interruption immediately AFTER external monotonic commit.
        if (burn) throw new Error("fixture interrupted")
        return true
      }).pipe(Effect.flatMap((advanced) => advanced && next.ordinal === afterReserveOrdinal && afterReserveWitness
        ? afterReserveWitness().pipe(Effect.as(true)) : Effect.succeed(advanced))),
    },
    authority: {
      authorizeAdmission: (_, candidate) => Effect.succeed(candidate === proof && allowed),
      authorizeCancel: (_, candidate) => Effect.succeed(candidate === proof),
      authorizeReservation: (request) => Effect.succeed(request.registration === registration && allowed && registrationAllowed),
      authorizeAbsence: (request) => Effect.succeed(request.registration === registration && allowed),
      authorizePromotion: (request) => Effect.succeed(allowed && request.sessionID === ownerSession && request.inputID === inputID &&
        request.seatID === plan.binding.seatID && request.worktree === plan.binding.canonicalWorktree &&
        request.workspaceID === plan.binding.workspaceID),
      current: () => Effect.succeed(allowed),
      verifyD1: () => Effect.succeed(oracleAllowed),
      authorizeRevoke: (_, candidate) => Effect.succeed(candidate === proof),
    },
  }
  const request = { sessionID: ownerSession, inputID, parentAttemptID, seatID: plan.binding.seatID,
    workspaceID: plan.binding.workspaceID, worktree: plan.binding.canonicalWorktree, registration }
  return { plan, enrollment, boundary, proof, request, trust, setAllowed: (value: boolean) => { allowed = value },
    setRegistrationAllowed: (value: boolean) => { registrationAllowed = value },
    afterReserveWitness: (hook: () => Effect.Effect<void>, ordinal = 1) => { afterReserveWitness = hook; afterReserveOrdinal = ordinal },
    setOracleAllowed: (value: boolean) => { oracleAllowed = value }, burnNext: () => { burn = true } }
}
type Fixture = ReturnType<typeof fixture>
type Db = Database.Interface["db"]

function withDb<A, E>(filename: string, effect: (database: Database.Interface) => Effect.Effect<A, E>) {
  return Effect.runPromise(Effect.gen(function* () {
    const db = yield* Database.Service
    return yield* effect(db)
  }).pipe(Effect.provide(Database.layerFromPath(filename))))
}

const seed = Effect.fnUntraced(function* (db: Db) {
  yield* db.run(sql`insert into project(id, worktree, sandboxes, time_created, time_updated)
    values ('project_private','/candidate','[]',1,1)`)
  yield* db.run(sql`insert into session(id,project_id,slug,directory,title,version,time_created,time_updated)
    values (${ownerSession},'project_private','private','/candidate','test','1',1,1)`)
  yield* db.run(sql`insert into session_input(id,session_id,prompt,delivery,admitted_seq,promoted_seq,time_created)
    values (${inputID},${ownerSession},'{"text":"test"}','queue',1,2,1)`)
  yield* db.run(sql`insert into session_execution_attempt(id,session_id,phase,step,terminal,started_at,dispatched_at)
    values (${parentAttemptID},${ownerSession},'dispatching',0,0,1,1)`)
})

const reserve = Effect.fnUntraced(function* (db: Db, store: PrivateStore, f: Fixture) {
  yield* seed(db)
  const admitted = yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)
  expect(admitted?.record.digest).toBe(digest({ plan: f.plan, boundary: f.boundary("test", 3) }))
  const r = yield* store.reserve(f.request)
  expect(r.kind).toBe("reserved")
  if (r.kind !== "reserved") throw new Error("Fixture reservation refused")
  return r.value
})

const settleTest = Effect.fnUntraced(function* (db: Db, store: PrivateStore, f: Fixture, scope: OwnerScope) {
  const evidence: P0.CombinedEvidenceRef = { channel: "combined", ref: "combined", combinedSha256: hash("passed"),
    combinedBytes: 6, complete: true, verified: true, available: true }
  const record: VerifiedD1Record = {
    evidence, attestation: {
      profile, scope, messageID, callID, processRef: "actual-process", executable: "/usr/bin/python3",
      argv: ["-m", "unittest", ...d1Args], runtimeDigest: "f".repeat(64), nonInteractive: true, isolated: true,
      joined: true, exit: 0, capturedSha256: evidence.combinedSha256, capturedBytes: evidence.combinedBytes,
      oracleRef, oracleProofRef: "oracle-proof", executedTests: 1, testIDs: ["orchestra_candidate_json.Test.test_candidate"],
      before: fp, after: fp,
    },
  }
  yield* db.run(sql`insert into session_execution_tool(attempt_id,call_id,name,executor,outcome)
    values (${parentAttemptID},${callID},'bash','orchestra','unknown')`)
  expect(yield* store.recordD1(scope, { ...record, attestation: { ...record.attestation, executedTests: 0 } })).toBe(false)
  f.setOracleAllowed(false)
  expect(yield* store.recordD1(scope, record)).toBe(false)
  f.setOracleAllowed(true)
  expect(yield* store.recordD1(scope, record)).toBe(true)
  expect(yield* store.recordD1(scope, record)).toBe(false)
  expect(yield* store.lookupD1(scope, messageID, callID)).toBeUndefined()
  yield* db.run(sql`update session_execution_tool set assistant_message_id=${messageID}, outcome='succeeded', source='runtime'
    where attempt_id=${parentAttemptID} and call_id=${callID}`)
  expect(yield* store.lookupD1(scope, messageID, callID)).toEqual(record)
  const receipt: P0.TestReceipt = {
    protocol: P0.protocol, binding: f.plan.binding, attemptID: parentAttemptID, callID, messageID,
    authorityRef: "authority-test", inputDigest: P0.testInputDigest(f.plan), before: fp, after: fp,
    step: "test", provenance: "provider-request", executor: "orchestra", providerExecuted: false, singleTool: true,
    tool: "bash", settlementVerified: true, command: d1Command, args: d1Args,
    receiptRef: "provider-request:" + parentAttemptID + ":" + hash(callID),
    oracle: { ref: oracleRef, proofRef: "oracle-proof", verified: true, nonzero: true, executedTests: 1 },
    outcome: "succeeded", exit: 0, timeout: false, truncated: false, evidence,
  }
  return { type: "test-settled", receipt, boundary: f.boundary("test", 2, 1) } satisfies P0.Event
})
const persist = (store: PrivateStore, scope: OwnerScope, t: P1.PrivateTransition, witnesses: P0.Event[]) =>
  store.append(scope, t, witnesses, digest(t))
function claimEvidence(f: Fixture, pre: P1.DurableAck, claimed: P1.DurableAck, intent: P0.ReadIntent,
  state: P0.State, receipt?: P0.ReadReceipt, settled?: P1.DurableAck) {
  return JSON.stringify({
    protocol: P0.protocol, provenance: "host-continuation", planKey: hash(f.plan.binding.planID), inputKey: hash(inputID),
    phase: state.phase, stateDigest: digest(state), preAdmissionRef: pre.ref, preAdmissionDigest: pre.digest,
    intentStateRef: claimed.ref, intentStateDigest: claimed.digest,
    intent: { step: intent.step, attemptID: intent.attemptID, callID: intent.callID, inputDigest: intent.inputDigest,
      beforeDigest: digest(intent.before), bindingDigest: digest(intent.binding) },
    ...(receipt && settled ? { receiptRef: receipt.receiptRef, receiptDigest: digest(receipt),
      receiptStateRef: settled.ref, receiptStateDigest: settled.digest } : {}),
  })
}
const complete = Effect.fnUntraced(function* (db: Db, store: PrivateStore, f: Fixture, stop?: "before-claim" | "after-claim" | "after-private-receipt", negativeRecheck = false) {
  const r = yield* reserve(db, store, f)
  const { scope, admission } = r
  const pre = admission.record
  const binding = { parentAttemptID, preAdmissionRef: pre.ref, preAdmissionDigest: pre.digest }
  const tested = yield* settleTest(db, store, f, scope)
  let state = P0.reduce(P0.admit(admission.plan, admission.boundary), tested).state
  expect(state.phase).toBe("ready-status")
  for (const step of ["status", "diff"] as const) {
    const event = { type: "plan-read", step, attemptID: "attempt_" + step, callID: "call_" + step,
      boundary: f.boundary(step, step === "status" ? 2 : 1, step === "status" ? 2 : 4) } satisfies P0.Event
    const planned = P0.reduce(state, event)
    const intent = planned.effect!
    const t = { ...binding, stage: "intent", state: planned.state, intent } satisfies P1.PrivateTransition
    const witnesses: P0.Event[] = step === "status" ? [tested, event] : [event]
    if (step === "status") {
      // Wrong witnesses or a forged private state, even with caller's matching
      // fresh digest, cannot become an authenticated transition.
      expect(yield* persist(store, scope, t, [event])).toBeUndefined()
      expect(yield* persist(store, scope, { ...t, state: { ...planned.state, remainingVisibleActions: 100 } }, witnesses)).toBeUndefined()
    }
    const claim = yield* persist(store, scope, t, witnesses)
    expect(claim).toBeDefined()
    expect(yield* persist(store, scope, t, witnesses)).toBeUndefined()
    if (step === "status" && stop === "before-claim") return { scope, pending: t, witnesses }
    yield* db.run(sql`insert into session_execution_tool(attempt_id,call_id,name,executor,evidence,outcome)
      values (${parentAttemptID},${intent.callID},${"verification_" + step},'host',
        ${claimEvidence(f, pre, claim!, intent, planned.state)},'unknown')`)
    if (step === "status" && stop === "after-claim") return { scope, pending: t, witnesses }
    const evidence: P0.ReadEvidenceRef = { channel: "separate", ref: "evidence_" + step, complete: true, verified: true,
      available: true, stdoutSha256: hash(step), stdoutBytes: step.length, stderrSha256: hash(""), stderrBytes: 0 }
    const receipt: P0.ReadReceipt = { ...intent, receiptRef: "verification:v1:" + parentAttemptID + ":" + intent.callID,
      outcome: "succeeded", exit: 0, timeout: false, truncated: false, after: fp,
      observedChangedPaths: fp.changedPaths, evidence, ...(step === "diff" ? { candidateTree: fp.candidateTree, fullDiffSha256: evidence.stdoutSha256 } : {}) }
    // Receipt DTO does not include intent-specific paths.
    const { paths: _paths, ...clean } = receipt as P0.ReadReceipt & { paths: readonly string[] }
    const received = { type: "read-settled", receipt: clean, boundary: f.boundary(step, step === "status" ? 1 : 0,
      step === "status" ? 3 : 5) } satisfies P0.Event
    state = P0.reduce(planned.state, received).state
    const settleWitnesses: P0.Event[] = [received]
    if (state.phase === "await-decision") {
      const event = { type: "revalidate-evidence", boundary: f.boundary("diff", 0, 6), evidence: {
        candidateDigest: state.candidate.candidateDigest, proofRef: "proof-reader", verified: true,
        testEvidence: state.test!.evidence!, statusEvidence: state.status!.evidence!, diffEvidence: clean.evidence!,
      } } satisfies P0.Event
      // A schema-valid negative result is intentionally exercised at the
      // runtime boundary, not fabricated as a positive qualification proof.
      const witness = negativeRecheck
        ? { ...event, evidence: { ...event.evidence, verified: false } } as unknown as P0.Event : event
      state = P0.reduce(state, witness).state
      settleWitnesses.push(witness)
    }
    const tReceipt = { ...binding, stage: "receipt", state, intent, receipt: clean } satisfies P1.PrivateTransition
    const settled = yield* persist(store, scope, tReceipt, settleWitnesses)
    expect(settled).toBeDefined()
    // Private receipt before public settlement doesn't grant candidate access.
    expect(yield* store.lookupCommittedEvidence(scope, step)).toBeUndefined()
    if (step === "diff" && stop === "after-private-receipt") return { scope, pending: tReceipt, witnesses: settleWitnesses,
      pendingAck: settled!, forgedJournal: claimEvidence(f, pre, claim!, intent, state, clean, settled!) }
    yield* db.run(sql`update session_execution_tool set source='runtime', outcome='succeeded', evidence=
      ${claimEvidence(f, pre, claim!, intent, state, clean, settled!)}
      where attempt_id=${parentAttemptID} and call_id=${intent.callID}`)
    expect(yield* store.executionCurrent(scope)).toBe(false)
    expect(yield* store.lookupCommittedEvidence(scope, step)).toBeUndefined()
    expect(yield* store.confirmPublication(scope, settled!)).toBe(true)
    expect(yield* store.confirmPublication(scope, settled!)).toBe(false)
  }
  expect(state.phase).toBe(negativeRecheck ? "held" : "await-decision")
  if (state.phase === "await-decision") expect(state.evidenceReady).toBe(true)
  yield* db.run(sql`update session_execution_attempt set phase='settled' where id=${parentAttemptID}`)
  return { scope, pending: undefined, witnesses: [] }
})

describe("verification private SQLite binder (test-only protected authority)", () => {
  test("exact accepted chain, authenticated reopen and evidence only, no execution replay", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "binder.db")
    const f = fixture()
    const scope = await withDb(file, (database) => Effect.gen(function* () {
      const store = Store.make(database, f.trust)
      const r = yield* complete(database.db, store, f)
      expect(yield* store.current(r.scope)).toBe(true)
      expect(yield* store.executionCurrent(r.scope)).toBe(false)
      return r.scope
    }))
    await withDb(file, (database) => Effect.gen(function* () {
      const store = Store.make(database, f.trust)
      expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
      expect(yield* store.executionCurrent(scope)).toBe(false)
      expect(yield* store.current(scope)).toBe(true)
      for (const step of ["test", "status", "diff"] as const) {
        const found = yield* store.lookupCommittedEvidence(scope, step)
        expect(found?.receipt.step).toBe(step)
        expect(found?.receiptDigest).toBe(digest(found!.receipt))
      }
      expect(yield* store.lookupCommittedEvidence({ ...scope, inputID: "msg_foreign" }, "test")).toBeUndefined()
      expect(yield* store.lookupCommittedEvidence({ ...scope, accessRevision: 2 }, "test")).toBeUndefined()
      expect(yield* store.lookupCommittedEvidence({ ...scope, epoch: 2 }, "diff")).toBeUndefined()
      expect(yield* store.lookupCommittedEvidence({ ...scope, parentAttemptID: "attempt_foreign" }, "status")).toBeUndefined()
      f.setAllowed(false)
      expect(yield* store.lookupCommittedEvidence(scope, "test")).toBeUndefined()
      f.setAllowed(true)
      expect(yield* store.revoke(scope, {})).toBe(false)
      expect(yield* store.revoke(scope, f.proof)).toBe(true)
      expect(yield* store.current(scope)).toBe(false)
      expect(yield* store.lookupCommittedEvidence(scope, "test")).toBeUndefined()
    }))
    await withDb(file, (database) => Effect.gen(function* () {
      expect(yield* Store.make(database, f.trust).lookupCommittedEvidence(scope, "diff")).toBeUndefined()
    }))
  })
  test("private corruption, truncation, key replacement and SQL rollback do not restore authority", async () => {
    await using tmp = await tmpdir()
    for (const mode of ["payload", "rollback", "genesis", "key"] as const) {
      const file = path.join(tmp.path, mode + ".db")
      const f = fixture()
      const scope = await withDb(file, (database) => Effect.gen(function* () {
        const store = Store.make(database, f.trust)
        const r = yield* reserve(database.db, store, f)
        if (mode === "payload") yield* database.db.run(sql`update verification_private_transition set payload='{"kind":"revoke"}' where ordinal=1`)
        if (mode === "rollback") yield* database.db.run(sql`delete from verification_private_transition where ordinal=1`)
        if (mode === "genesis") yield* database.db.run(sql`delete from verification_private_transition`)
        return r.scope
      }))
      await withDb(file, (database) => Effect.gen(function* () {
        const store = Store.make(database, mode === "key" ? { ...f.trust, key: createSecretKey(randomBytes(32)) } : f.trust)
        expect(yield* store.current(scope)).toBe(false)
        expect(yield* store.executionCurrent(scope)).toBe(false)
        expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
        expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)).toBeUndefined()
      }))
    }
  })
  test("burned external anchor, wrong registration, duplicate plan and unapproved enrollment fail closed", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "burn.db")
    const f = fixture()
    await withDb(file, (database) => Effect.gen(function* () {
      yield* seed(database.db)
      const store = Store.make(database, f.trust)
      expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), {})).toBeUndefined()
      const admitted = yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)
      expect(admitted).toBeDefined()
      expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)).toBeUndefined()
      expect(yield* store.reserve({ ...f.request, registration: {} })).toEqual({ kind: "held" })
      f.burnNext()
      expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
    }))
    await withDb(file, (database) => Effect.gen(function* () {
      const store = Store.make(database, f.trust)
      expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
      expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)).toBeUndefined()
    }))
  })
  test("preparing reservation is owner-current but no execution until actual dispatching", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "prepare-reserve.db")
    const f = fixture()
    await withDb(file, (database) => Effect.gen(function* () {
      yield* seed(database.db)
      yield* database.db.run(sql`update session_execution_attempt set phase='preparing' where id=${parentAttemptID}`)
      const store = Store.make(database, f.trust)
      expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)).toBeDefined()
      const reserved = yield* store.reserve(f.request)
      expect(reserved.kind).toBe("reserved")
      if (reserved.kind !== "reserved") throw new Error("Fixture reservation refused")
      const scope = reserved.value.scope
      expect(yield* store.current(scope)).toBe(true)
      expect(yield* store.executionCurrent(scope)).toBe(false)
      yield* database.db.run(sql`update session_execution_attempt set phase='dispatching' where id=${parentAttemptID}`)
      expect(yield* store.executionCurrent(scope)).toBe(true)
      expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
    }))
  })
  test("ordinary definite absence can classify a preparing parent only once", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "prepare-absence.db")
    const f = fixture()
    await withDb(file, (database) => Effect.gen(function* () {
      yield* seed(database.db)
      yield* database.db.run(sql`update session_execution_attempt set phase='preparing' where id=${parentAttemptID}`)
      const store = Store.make(database, f.trust)
      expect(yield* store.reserve(f.request)).toEqual({ kind: "absent" })
      expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
    }))
  })
  for (const admitted of [true, false]) {
    test("phase changed from preparing to dispatching inside protected " + (admitted ? "reserve" : "absence") + " commit holds", async () => {
      await using tmp = await tmpdir()
      const file = path.join(tmp.path, "prepare-phase-race.db")
      const f = fixture()
      await withDb(file, (database) => Effect.gen(function* () {
        yield* seed(database.db)
        yield* database.db.run(sql`update session_execution_attempt set phase='preparing' where id=${parentAttemptID}`)
        const store = Store.make(database, f.trust)
        if (admitted)
          expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)).toBeDefined()
        // Both phases are individually legal, but changing across a durable
        // reservation or manual-disposition commit must not grant either.
        f.afterReserveWitness(() => database.db.run(sql`update session_execution_attempt set phase='dispatching'
          where id=${parentAttemptID}`).pipe(Effect.orDie, Effect.asVoid), admitted ? 1 : 0)
        expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
        expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
      }))
    })
  }
  for (const mode of ["phase", "claim", "input", "admission"] as const) {
    test("absence rechecks " + mode + " changed by last asynchronous authority callback", async () => {
      await using tmp = await tmpdir()
      const file = path.join(tmp.path, "prepare-absence-authority-race.db")
      const f = fixture()
      await withDb(file, (database) => Effect.gen(function* () {
        yield* seed(database.db)
        yield* database.db.run(sql`update session_execution_attempt set phase='preparing' where id=${parentAttemptID}`)
        let calls = 0
        const store: PrivateStore = Store.make(database, { ...f.trust, authority: { ...f.trust.authority,
          authorizeAbsence: (request) => Effect.gen(function* () {
            const authorized = yield* f.trust.authority.authorizeAbsence(request)
            if (++calls === 2) {
              if (mode === "phase") yield* database.db.run(sql`update session_execution_attempt set phase='dispatching'
                where id=${parentAttemptID}`).pipe(Effect.orDie)
              if (mode === "claim") yield* database.db.run(sql`insert into session_execution_tool
                (attempt_id,call_id,name,executor,outcome) values (${parentAttemptID},'late','bash','orchestra','unknown')`).pipe(Effect.orDie)
              if (mode === "input") yield* database.db.run(sql`insert into session_input
                (id,session_id,prompt,delivery,admitted_seq,promoted_seq,time_created)
                values ('msg_new_current',${ownerSession},'{"text":"new"}','queue',3,4,3)`).pipe(Effect.orDie)
              if (mode === "admission")
                expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)).toBeDefined()
            }
            return authorized
          }),
        } })
        expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
        expect(calls).toBe(2)
        // The already-consumed parent marker never turns uncertainty into
        // a second manual fallback or custodial execution capability.
        expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
      }))
    })
  }
  test("definite absence alone permits manual path; parent CAS prevents late custodial upgrade", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "absent.db")
    const f = fixture()
    await withDb(file, (database) => Effect.gen(function* () {
      const store = Store.make(database, f.trust)
      yield* seed(database.db)
      expect(yield* store.reserve({ ...f.request, inputID: SessionMessage.ID.make("msg_missing") })).toEqual({ kind: "held" })
      const unavailable = Store.make(database, { ...f.trust, witness: { ...f.trust.witness, read: () => Effect.succeed(undefined) } })
      expect(yield* unavailable.reserve(f.request)).toEqual({ kind: "held" })
      expect(yield* store.reserve({ ...f.request, registration: {} })).toEqual({ kind: "held" })
      f.setAllowed(false)
      expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
      f.setAllowed(true)
      expect(yield* store.reserve(f.request)).toEqual({ kind: "absent" })
      expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
      expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)).toBeDefined()
      expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
    }))
    await withDb(file, (database) => Effect.gen(function* () {
      expect(yield* Store.make(database, f.trust).reserve(f.request)).toEqual({ kind: "held" })
    }))
  })
  test("one parent attempt is consumed across distinct promoted input/plan identities even after SQL rollback", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "parent-claim.db")
    const f = fixture()
    const secondInput = SessionMessage.ID.make("msg_private_second")
    const secondBinding = { ...f.plan.binding, inputID: secondInput, planID: "plan_second" }
    const secondPlan = { ...f.plan, binding: secondBinding }
    const secondEnrollment = { ...f.enrollment, binding: secondBinding, epoch: 2 }
    const secondBoundary = { ...f.boundary("test", 3), binding: secondBinding }
    const secondRequest = { ...f.request, inputID: secondInput }
    await withDb(file, (database) => Effect.gen(function* () {
      const store = Store.make(database, f.trust)
      const first = yield* reserve(database.db, store, f)
      expect(yield* store.executionCurrent(first.scope)).toBe(true)
      yield* database.db.run(sql`insert into session_input(id,session_id,prompt,delivery,admitted_seq,promoted_seq,time_created)
        values (${secondInput},${ownerSession},'{"text":"other"}','queue',3,4,3)`)
      expect(yield* store.executionCurrent(first.scope)).toBe(false)
      expect(yield* store.admit(secondEnrollment, secondPlan, secondBoundary, f.proof)).toBeDefined()
      expect(yield* store.reserve(secondRequest)).toEqual({ kind: "held" })
      // A DB-only unique index would not suffice after removal of the original row.
      yield* database.db.run(sql`delete from verification_private_transition where ordinal=1 and plan_id=${f.plan.binding.planID}`)
    }))
    await withDb(file, (database) => Effect.gen(function* () {
      const store = Store.make(database, f.trust)
      expect(yield* store.reserve(secondRequest)).toEqual({ kind: "held" })
      const reservations = yield* database.db.all(sql`select plan_id from verification_private_transition where reservation_parent_attempt_id=${parentAttemptID}`)
      expect(reservations).toEqual([])
    }))
  })
  test("protected promotion retires only the exact prior no-plan input, even if the public transaction aborts", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "promote.db")
    const f = fixture()
    const { registration: _registration, ...request } = f.request
    await withDb(file, (database) => Effect.gen(function* () {
      yield* seed(database.db)
      const store = Store.make(database, f.trust)
      // Real parent must be preparing, not a live dispatched attempt.
      expect(yield* store.authorizePromotion(request)).toBe(false)
      yield* database.db.run(sql`update session_execution_attempt set phase='preparing' where id=${parentAttemptID}`)
      f.setAllowed(false)
      expect(yield* store.authorizePromotion(request)).toBe(false)
      f.setAllowed(true)
      expect(yield* store.authorizePromotion({ ...request, inputID: SessionMessage.ID.make("msg_foreign") })).toBe(false)
      expect(yield* store.authorizePromotion({ ...request, seatID: "foreign" })).toBe(false)
      yield* database.db.run(sql`insert into session_input(id,session_id,prompt,delivery,admitted_seq,promoted_seq,time_created)
        values ('msg_waiting',${ownerSession},'{"text":"new"}','steer',3,null,3)`)
      // Pending steer is the reason for promotion, not an excuse to grant D1.
      expect(yield* store.authorizePromotion(request)).toBe(true)
      expect(yield* store.authorizePromotion(request)).toBe(true)
      // No actual promotion is performed by this service.
      const input = yield* database.db.get<{ promoted_seq: number | null }>(sql`select promoted_seq from session_input where id='msg_waiting'`)
      expect(input?.promoted_seq).toBeNull()
      expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)).toBeUndefined()
    }))
    await withDb(file, (database) => Effect.gen(function* () {
      const store = Store.make(database, f.trust)
      // Aborted promotion leaves prior current; only fresh actual preparing
      // parent + owner authorization can retry the same terminal marker.
      yield* database.db.run(sql`update session_execution_attempt set phase='settled' where id=${parentAttemptID}`)
      yield* database.db.run(sql`insert into session_execution_attempt(id,session_id,phase,step,terminal,started_at)
        values ('attempt_retry',${ownerSession},'preparing',0,0,2)`)
      const retry = { ...request, parentAttemptID: "attempt_retry" }
      expect(yield* store.authorizePromotion(request)).toBe(false)
      expect(yield* store.authorizePromotion(retry)).toBe(true)
      yield* database.db.run(sql`delete from session_input where id='msg_waiting'`)
      yield* database.db.run(sql`update session_execution_attempt set phase='dispatching' where id='attempt_retry'`)
      expect(yield* store.reserve({ ...retry, registration: f.request.registration })).toEqual({ kind: "held" })
      expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)).toBeUndefined()
    }))
  })
  test("competing enrollment and promotion use the same protected CAS, never both win", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "promote-race.db")
    const f = fixture()
    const { registration: _registration, ...request } = f.request
    await withDb(file, (database) => Effect.gen(function* () {
      yield* seed(database.db)
      yield* database.db.run(sql`update session_execution_attempt set phase='preparing' where id=${parentAttemptID}`)
      const store = Store.make(database, f.trust)
      const result = yield* Effect.all([
        store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof),
        store.authorizePromotion(request),
      ], { concurrency: "unbounded" })
      const [admitted, promoted] = result
      expect(Boolean(admitted)).not.toBe(promoted)
      if (admitted) expect(yield* store.authorizePromotion(request)).toBe(false)
      if (promoted) expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)).toBeUndefined()
    }))
  })
  for (const mode of ["admitted", "cancelled", "reserved", "corrupt", "unknown-witness"] as const) {
    test("promotion never treats " + mode + " plan as absent", async () => {
      await using tmp = await tmpdir()
      const file = path.join(tmp.path, "promote-held.db")
      const f = fixture()
      const { registration: _registration, ...request } = f.request
      await withDb(file, (database) => Effect.gen(function* () {
        yield* seed(database.db)
        const store = Store.make(database, f.trust)
        if (mode !== "unknown-witness")
          expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)).toBeDefined()
        if (mode === "cancelled") expect(yield* store.cancelAdmission(f.enrollment, f.proof)).toBe(true)
        if (mode === "reserved") expect((yield* store.reserve(f.request)).kind).toBe("reserved")
        if (mode === "corrupt") yield* database.db.run(sql`delete from verification_private_transition`)
        // Even if ordinary parent projection was altered, an existing
        // authenticated/corrupt/consumed admission cannot become absence.
        yield* database.db.run(sql`update session_execution_attempt set phase='preparing' where id=${parentAttemptID}`)
        const checked = mode === "unknown-witness"
          ? Store.make(database, { ...f.trust, witness: { ...f.trust.witness, read: () => Effect.succeed(undefined) } })
          : store
        expect(yield* checked.authorizePromotion(request)).toBe(false)
      }))
    })
  }
  test("settlement predicate proves exact claimed read beyond execution deadline, but not another effect", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "settle-deadline.db")
    const f = fixture()
    await withDb(file, (database) => Effect.gen(function* () {
      const store = Store.make(database, f.trust)
      const r = yield* complete(database.db, store, f, "after-claim")
      if (r.pending?.stage !== "intent") throw new Error("Fixture expected claimed intent")
      const t = r.pending
      const intent = t.intent
      expect(yield* store.executionCurrent(r.scope)).toBe(true)
      expect(yield* store.settlementCurrent(r.scope, intent)).toBe(true)
      const mock = spyOn(Date, "now").mockImplementation(() => f.plan.limits.deadline + 1)
      try {
        expect(yield* store.executionCurrent(r.scope)).toBe(false)
        expect(yield* store.current(r.scope)).toBe(false)
        expect(yield* store.settlementCurrent(r.scope, intent)).toBe(true)
        expect(yield* store.settlementCurrent(r.scope, { ...intent, callID: "foreign" })).toBe(false)
        expect(yield* store.settlementCurrent({ ...r.scope, accessRevision: 2 }, intent)).toBe(false)
        expect(yield* store.lookupCommittedEvidence(r.scope, "status")).toBeUndefined()
        // Already-observed status receipt settles as terminal HOLD after the
        // deadline. It is not permission for diff, another read, or D2.
        const evidence: P0.ReadEvidenceRef = { channel: "separate", ref: "status_actual", complete: true, verified: true,
          available: true, stdoutSha256: hash("status"), stdoutBytes: 6, stderrSha256: hash(""), stderrBytes: 0 }
        const { paths: _paths, ...actual } = intent
        const receipt: P0.ReadReceipt = { ...actual, receiptRef: "verification:v1:" + parentAttemptID + ":" + intent.callID,
          outcome: "succeeded", exit: 0, timeout: false, truncated: false, after: fp, observedChangedPaths: fp.changedPaths, evidence }
        const event = { type: "read-settled", receipt, boundary: { ...f.boundary("status", 1, 5),
          now: f.plan.limits.deadline + 1 } } as const satisfies P0.Event
        const next = P0.reduce(t.state, event)
        expect(next.accepted).toBe(true)
        expect(next.state.phase).toBe("held")
        const transition = { ...t, stage: "receipt", state: next.state, receipt } satisfies P1.PrivateTransition
        expect(yield* persist(store, r.scope, transition, [event])).toBeDefined()
        expect(yield* store.settlementCurrent(r.scope, intent)).toBe(false)
        expect(yield* store.executionCurrent(r.scope)).toBe(false)
        expect(yield* store.lookupCommittedEvidence(r.scope, "status")).toBeUndefined()
      } finally { mock.mockRestore() }
    }))
  })
  test("settlement denies foreign/changed public claim, revoked owner and process reopen", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "settle-owner.db")
    const f = fixture()
    const result = await withDb(file, (database) => Effect.gen(function* () {
      const store = Store.make(database, f.trust)
      const r = yield* complete(database.db, store, f, "after-claim")
      if (r.pending?.stage !== "intent") throw new Error("Fixture expected claimed intent")
      const intent = r.pending.intent
      expect(yield* store.settlementCurrent(r.scope, intent)).toBe(true)
      f.setAllowed(false)
      expect(yield* store.settlementCurrent(r.scope, intent)).toBe(false)
      f.setAllowed(true)
      yield* database.db.run(sql`update session_execution_tool set outcome='succeeded',source='operator'
        where attempt_id=${parentAttemptID} and call_id=${intent.callID}`)
      expect(yield* store.settlementCurrent(r.scope, intent)).toBe(false)
      yield* database.db.run(sql`update session_execution_tool set outcome='unknown',source=null
        where attempt_id=${parentAttemptID} and call_id=${intent.callID}`)
      expect(yield* store.settlementCurrent(r.scope, intent)).toBe(true)
      expect(yield* store.revoke(r.scope, f.proof)).toBe(true)
      expect(yield* store.settlementCurrent(r.scope, intent)).toBe(false)
      return { scope: r.scope, intent }
    }))
    await withDb(file, (database) => Effect.gen(function* () {
      expect(yield* Store.make(database, f.trust).settlementCurrent(result.scope, result.intent)).toBe(false)
    }))
  })
  test("owner can cancel only the exact unreserved admission; reopen never grants or falls back", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "cancel.db")
    const f = fixture()
    await withDb(file, (database) => Effect.gen(function* () {
      yield* seed(database.db)
      const store = Store.make(database, f.trust)
      expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)).toBeDefined()
      expect(yield* store.cancelAdmission(f.enrollment, {})).toBe(false)
      expect(yield* store.cancelAdmission({ ...f.enrollment, epoch: 2 }, f.proof)).toBe(false)
      expect(yield* store.cancelAdmission(f.enrollment, f.proof)).toBe(true)
      expect(yield* store.cancelAdmission(f.enrollment, f.proof)).toBe(false)
      expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
    }))
    await withDb(file, (database) => Effect.gen(function* () {
      const store = Store.make(database, f.trust)
      expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
      expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)).toBeUndefined()
    }))
  })
  for (const mode of ["parent-phase", "oversized-claim", "registration", "deadline"] as const) {
    test("reservation consumes but does not grant when final " + mode + " changes during durable write", async () => {
      await using tmp = await tmpdir()
      const file = path.join(tmp.path, "reserve-race.db")
      const f = fixture()
      await withDb(file, (database) => Effect.gen(function* () {
        yield* seed(database.db)
        const store = Store.make(database, f.trust)
        // The large note is irrelevant and must not be materialized to check a claim.
        yield* database.db.run(sql`update session_execution_attempt set note=${"x".repeat(100_000)} where id=${parentAttemptID}`)
        expect(yield* store.admit(f.enrollment, f.plan, f.boundary("test", 3), f.proof)).toBeDefined()
        if (mode === "parent-phase") f.afterReserveWitness(() => database.db.run(sql`update session_execution_attempt set phase='settled'
          where id=${parentAttemptID}`).pipe(Effect.orDie, Effect.asVoid))
        if (mode === "oversized-claim") f.afterReserveWitness(() => database.db.run(sql`insert into session_execution_tool
          (attempt_id,call_id,name,executor,evidence,outcome)
          values (${parentAttemptID},'oversized','bash','orchestra',${"⚠".repeat(40_000)},'unknown')`).pipe(Effect.orDie, Effect.asVoid))
        if (mode === "registration") f.afterReserveWitness(() => Effect.sync(() => f.setRegistrationAllowed(false)))
        let mock: { mockRestore(): void } | undefined
        try {
          if (mode === "deadline") f.afterReserveWitness(() => Effect.sync(() => {
            mock = spyOn(Date, "now").mockImplementation(() => f.plan.limits.deadline + 1)
          }))
          expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
        } finally { mock?.mockRestore() }
        // Restoring external eligibility does not un-consume the parent.
        f.setRegistrationAllowed(true)
        if (mode === "parent-phase") yield* database.db.run(sql`update session_execution_attempt set phase='dispatching'
          where id=${parentAttemptID}`)
        if (mode === "oversized-claim") yield* database.db.run(sql`delete from session_execution_tool
          where attempt_id=${parentAttemptID} and call_id='oversized'`)
        expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
      }))
    })
  }
  test("active execution checks the shorter plan deadline, not only owner retention expiry", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "deadline.db")
    const f = fixture()
    await withDb(file, (database) => Effect.gen(function* () {
      const store = Store.make(database, f.trust)
      const r = yield* reserve(database.db, store, f)
      expect(yield* store.cancelAdmission(f.enrollment, f.proof)).toBe(false)
      expect(yield* store.executionCurrent(r.scope)).toBe(true)
      const mock = spyOn(Date, "now").mockImplementation(() => f.plan.limits.deadline + 1)
      try {
        expect(Date.now()).toBeLessThan(f.enrollment.expiresAt)
        expect(yield* store.executionCurrent(r.scope)).toBe(false)
        expect(yield* store.current(r.scope)).toBe(false)
      } finally { mock.mockRestore() }
    }))
  })
  test("schema-valid negative recheck preserves accepted diff receipt and publication without candidate", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "negative-recheck.db")
    const f = fixture()
    const scope = await withDb(file, (database) => Effect.gen(function* () {
      const store = Store.make(database, f.trust)
      const result = yield* complete(database.db, store, f, undefined, true)
      expect(yield* store.current(result.scope)).toBe(false)
      expect(yield* store.executionCurrent(result.scope)).toBe(false)
      expect(yield* store.lookupCommittedEvidence(result.scope, "diff")).toBeUndefined()
      const markers = yield* database.db.all(sql`select ordinal from verification_private_transition
        where json_extract(payload,'$.kind')='publication' order by ordinal`)
      expect(markers).toHaveLength(2)
      const claims = yield* database.db.all(sql`select name, outcome, source from session_execution_tool where executor='host' order by name`)
      expect(claims).toEqual([{ name: "verification_diff", outcome: "succeeded", source: "runtime" },
        { name: "verification_status", outcome: "succeeded", source: "runtime" }])
      return result.scope
    }))
    await withDb(file, (database) => Effect.gen(function* () {
      const store = Store.make(database, f.trust)
      expect(yield* store.lookupCommittedEvidence(scope, "test")).toBeUndefined()
      expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
    }))
  })
  test("forged public settlement after crash cannot substitute for protected publication marker", async () => {
    await using tmp = await tmpdir()
    const file = path.join(tmp.path, "forged-publication.db")
    const f = fixture()
    const result = await withDb(file, (database) => complete(database.db, Store.make(database, f.trust), f, "after-private-receipt"))
    expect(result.pendingAck).toBeDefined()
    await withDb(file, (database) => Effect.gen(function* () {
      // All hashes/acks and genuine private read receipts exist. Even a
      // coordinated malicious public-row rewrite cannot create the marker.
      yield* database.db.run(sql`update session_execution_tool set outcome='succeeded',source='runtime',
        evidence=${result.forgedJournal!} where attempt_id=${parentAttemptID} and call_id='call_diff'`)
      yield* database.db.run(sql`update session_execution_attempt set phase='settled' where id=${parentAttemptID}`)
      const store = Store.make(database, f.trust)
      expect(yield* store.confirmPublication(result.scope, result.pendingAck!)).toBe(false)
      expect(yield* store.current(result.scope)).toBe(false)
      expect(yield* store.lookupCommittedEvidence(result.scope, "diff")).toBeUndefined()
    }))
  })
  for (const stage of ["before-claim", "after-claim", "after-private-receipt"] as const) {
    test("crash " + stage + " never replays a pending effect or grants evidence", async () => {
      await using tmp = await tmpdir()
      const file = path.join(tmp.path, "claim.db")
      const f = fixture()
      const result = await withDb(file, (database) => complete(database.db, Store.make(database, f.trust), f, stage))
      for (let i = 0; i < 2; i++) {
        await withDb(file, (database) => Effect.gen(function* () {
          const store = Store.make(database, f.trust)
          expect(yield* store.reserve(f.request)).toEqual({ kind: "held" })
          expect(yield* store.executionCurrent(result.scope)).toBe(false)
          if (result.pending?.stage === "intent")
            expect(yield* store.settlementCurrent(result.scope, result.pending.intent)).toBe(false)
          expect(yield* store.current(result.scope)).toBe(false)
          expect(yield* store.lookupCommittedEvidence(result.scope, "test")).toBeUndefined()
          expect(yield* persist(store, result.scope, result.pending!, result.witnesses)).toBeUndefined()
          const claims = yield* database.db.all(sql`select outcome from session_execution_tool where executor='host' order by name desc`)
          expect(claims).toEqual(stage === "before-claim" ? [] : stage === "after-claim" ? [{ outcome: "unknown" }] :
            [{ outcome: "succeeded" }, { outcome: "unknown" }])
        }))
      }
    })
  }
})
