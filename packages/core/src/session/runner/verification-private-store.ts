export * as VerificationPrivateStore from "./verification-private-store"

import { createHmac, timingSafeEqual, type KeyObject } from "node:crypto"
import { types } from "node:util"
import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm"
import { Cause, Effect } from "effect"
import type { Database } from "../../database/database"
import { SessionInputTable } from "../sql"
import { SessionExecutionAttemptTable, SessionExecutionToolTable } from "../recovery.sql"
import { VerificationContinuation as P0 } from "./verification-continuation"
import { opaqueRef, sha, fields } from "./verification-continuation-ingress"
import type { VerificationHost as P1 } from "./verification-host"
import type { Enrollment, OwnerScope, PrivateStore, PromotionRequest, ReservationRequest, ReservationResult, VerifiedD1Record, CommittedEvidence } from "./verification-p1b-contract"
import { VerificationPrivateTransitionTable as Table } from "./verification-private-transition.sql"
import { admission, advance, d1Record, reservation, digest, hash, integer, parse, same, scopeFor, snapshot,
  maxPayload, maxRows, version, type Admission, type Append, type Payload, type Reservation } from "./verification-private-codec"

type Db = Database.Interface["db"]
type Row = typeof Table.$inferSelect
type Head = { readonly ordinal: number; readonly digest: string }
type Anchor = Head | "missing"

/** This must live OUTSIDE the session database and outside candidate/runtime
 * write access. CAS is durable, monotonic, never resets or rolls back, including
 * after a crash. undefined means unavailable (not "missing"). No default
 * implementation, key generation, file fallback or trust-on-first-read. */
export interface Witness {
  readonly read: (key: string) => Effect.Effect<Anchor | undefined>
  readonly advance: (key: string, prior: Anchor, next: Head) => Effect.Effect<boolean>
}

/** Host-side trust boundary, not a model tool or a shape check on supplied DTOs.
 * authorizeAdmission binds an actual sealed image and normative owner's approval.
 * authorizeReservation checks the live registration object; verifyD1 verifies
 * the actual custodian's child/join/oracle and the bound retained capture. */
export interface Authority {
  readonly authorizeAdmission: (admission: Admission, ownerProof: unknown) => Effect.Effect<boolean>
  /** Explicit owner withdrawal of the exact original, unreserved enrollment. */
  readonly authorizeCancel: (enrollment: Enrollment, ownerProof: unknown) => Effect.Effect<boolean>
  readonly authorizeReservation: (request: ReservationRequest, enrollment: Enrollment) => Effect.Effect<boolean>
  /** Positive live host validation for an otherwise conclusively absent
   * admission. Never consult model arguments to decide whether fallback is safe. */
  readonly authorizeAbsence: (request: ReservationRequest) => Effect.Effect<boolean>
  /** Trusted owner authorization to close this actual prior, no-plan input.
   * This does not itself promote a target input or permit any tool execution. */
  readonly authorizePromotion: (request: PromotionRequest) => Effect.Effect<boolean>
  readonly current: (enrollment: Enrollment, scope?: OwnerScope) => Effect.Effect<boolean>
  readonly verifyD1: (scope: OwnerScope, record: VerifiedD1Record) => Effect.Effect<boolean>
  readonly authorizeRevoke: (scope: OwnerScope, ownerProof: unknown) => Effect.Effect<boolean>
}

export type ProtectedTrust = {
  /** Independently provisioned, dedicated >=256-bit secret; never a DB field. */
  readonly key: KeyObject
  readonly witness: Witness
  readonly authority: Authority
}
type History = {
  readonly head: Head
  readonly admission: Admission
  readonly admissionAck: P1.DurableAck
  readonly state: P0.State
  readonly reservation?: Reservation
  readonly d1?: VerifiedD1Record
  readonly lastAppend?: Append
  readonly appendAcks: readonly { readonly value: Append; readonly ack: P1.DurableAck }[]
  readonly publications: readonly P1.DurableAck[]
  readonly revoked: boolean
}

const genesis = "0".repeat(64)
const identity = (owner: string, input: string) => hash(JSON.stringify([version, "owner-input", owner, input]))
// A separate protected monotonic witness prevents reusing an actual provider
// attempt under another input/plan even if its reservation SQL row was rolled back.
const parentKey = (scope: Pick<OwnerScope, "parentAttemptID">) => hash(JSON.stringify([version, "parent-attempt", scope.parentAttemptID]))
const parentHead = (scope: OwnerScope): Head => ({ ordinal: 0, digest: digest(scope) })
// Protected supersede-only marker, deliberately NOT a journal tip or
// reservation. It permanently retires the same input even when the public
// promotion transaction aborts or the promoted input projection rolls back.
const retiredHead = (owner: string, input: string): Head =>
  ({ ordinal: 0, digest: digest([version, "manual-retired", owner, input]) })
const headOf = (row: Row): Head => ({ ordinal: row.ordinal, digest: row.digest })
const ack = (row: Row, digest: string): P1.DurableAck => ({ ref: "verification-private:" + row.digest, digest, durable: true })
const signedBytes = (row: Omit<Row, "digest" | "mac">) =>
  JSON.stringify([version, row.owner_session, row.input_id, row.plan_id, row.ordinal, row.reservation_parent_attempt_id, row.previous, row.payload])
const scopeValid = (scope: OwnerScope, h: History) => !!h.reservation && !h.revoked && same(scope, h.reservation.scope)
const guarded = <A>(effect: Effect.Effect<A>, fallback: A) =>
  effect.pipe(Effect.catchCauseIf((cause) => !Cause.hasInterrupts(cause), () => Effect.succeed(fallback)))

/** Constructs a dormant host-only store. Neither a protected witness nor an owner
 * authenticator is installed by the product; absent trust is fail-closed. */
export function make(database: Database.Interface, trust: ProtectedTrust): PrivateStore {
  const db = database.db
  // No key material is serialized, logged or accepted in a plan.
  const mac = (bytes: string) => createHmac("sha256", trust.key).update(bytes, "utf8").digest("hex")
  const keyValid = () => trust.key.type === "secret" && (trust.key.symmetricKeySize ?? 0) >= 32
  // This active map is intentionally NOT reconstructed from the durable journal.
  // A reopened database can support authenticated historical evidence reads, not
  // another D1 or host read, nor a resumed provider turn.
  const publicationPending = (h: History) => {
    const last = h.appendAcks.at(-1)
    return last?.value.transition.stage === "receipt" &&
      !h.publications.some((ack) => same(ack, last.ack)) ? last : undefined
  }
  const active = new Map<string, OwnerScope>()
  const locallyActive = (scope: OwnerScope) => same(active.get(identity(scope.ownerSession, scope.inputID)), scope)

  const readRows = (owner: string, input: string) => db.select({
    owner_session: Table.owner_session, input_id: Table.input_id, ordinal: Table.ordinal,
    plan_id: sql<string>`case when length(${Table.plan_id}) <= 512 then ${Table.plan_id} else '' end`,
    reservation_parent_attempt_id: sql<string | null>`case when ${Table.reservation_parent_attempt_id} is null then null
      when length(${Table.reservation_parent_attempt_id}) <= 512 then ${Table.reservation_parent_attempt_id} else '' end`,
    previous: sql<string>`case when length(${Table.previous}) = 64 then ${Table.previous} else '' end`,
    digest: sql<string>`case when length(${Table.digest}) = 64 then ${Table.digest} else '' end`,
    mac: sql<string>`case when length(${Table.mac}) = 64 then ${Table.mac} else '' end`,
    payload: sql<string>`case when length(cast(${Table.payload} as blob)) <= ${maxPayload} then ${Table.payload} else '' end`,
  }).from(Table).where(and(eq(Table.owner_session, owner), eq(Table.input_id, input)))
    .orderBy(asc(Table.ordinal)).limit(maxRows + 1).all().pipe(Effect.orDie)

  const load = Effect.fnUntraced(function* (owner: string, input: string) {
    if (!keyValid() || !opaqueRef(owner) || !opaqueRef(input)) return
    const key = identity(owner, input)
    const tip = yield* trust.witness.read(key)
    if (tip === undefined) return
    const rows = yield* readRows(owner, input)
    if (tip === "missing") return rows.length === 0 ? "missing" as const : undefined
    if (!integer(tip.ordinal) || !sha(tip.digest) || rows.length === 0 || rows.length > maxRows ||
      tip.ordinal !== rows.length - 1) return
    let h: History | undefined
    let previous = genesis
    for (const [ordinal, row] of rows.entries()) {
      if (row.owner_session !== owner || row.input_id !== input || row.ordinal !== ordinal || row.previous !== previous ||
        !opaqueRef(row.plan_id) || !sha(row.digest) || !sha(row.mac) || !row.payload) return
      const bytes = signedBytes(row)
      if (row.digest !== hash(bytes) || !timingSafeEqual(Buffer.from(row.mac, "hex"), Buffer.from(mac(bytes), "hex"))) return
      const value = parse(row.payload)
      if (!h) {
        const a = admission(value)
        if (!a || row.reservation_parent_attempt_id !== null || a.plan.binding.planID !== row.plan_id || a.plan.binding.ownerSession !== owner || a.plan.binding.inputID !== input) return
        const state = P0.admit(a.plan, a.boundary)
        h = { head: headOf(row), admission: a, admissionAck: ack(row, digest({ plan: a.plan, boundary: a.boundary })),
          state, appendAcks: [], publications: [], revoked: false }
      } else {
        if (row.plan_id !== h.admission.plan.binding.planID || h.revoked || !value || typeof value !== "object") return
        const kind = (value as { kind?: unknown }).kind
        if (kind !== "reserve" && row.reservation_parent_attempt_id !== null) return
        if (kind === "reserve") {
          if (h.reservation) return
          const r = reservation(value, h.admission)
          if (!r || row.reservation_parent_attempt_id !== r.scope.parentAttemptID ||
            !same(yield* trust.witness.read(parentKey(r.scope)), parentHead(r.scope))) return
          h = { ...h, reservation: r, head: headOf(row) }
        } else if (kind === "d1") {
          const body = fields(value, ["kind", "record"])
          if (!body || !h.reservation || h.d1 || h.lastAppend) return
          const record = d1Record(body.record, h.admission, h.reservation.scope)
          if (!record) return
          h = { ...h, d1: record, head: headOf(row) }
        } else if (kind === "append") {
          if (!h.reservation) return
          const next = advance(value, h.state, h.admission, h.reservation, h.admissionAck, h.d1)
          if (!next || (next.payload.transition.stage !== "hold" && publicationPending(h))) return
          h = { ...h, state: next.state, lastAppend: next.payload, head: headOf(row),
            appendAcks: [...h.appendAcks, { value: next.payload, ack: ack(row, next.payload.digest) }] }
        } else if (kind === "publication") {
          const body = fields(value, ["kind", "receiptAck"])
          const pending = publicationPending(h)
          if (!body || !pending || !same(body.receiptAck, pending.ack)) return
          h = { ...h, publications: [...h.publications, pending.ack], head: headOf(row) }
        } else if (kind === "cancel" && fields(value, ["kind"]) && !h.reservation && !h.d1 && !h.lastAppend) {
          // Terminal owner withdrawal. No parent is allocated; no manual fallback.
          h = { ...h, revoked: true, head: headOf(row) }
        } else if (kind === "revoke" && fields(value, ["kind"]) && h.reservation) {
          h = { ...h, revoked: true, head: headOf(row) }
        } else return
      }
      previous = row.digest
    }
    // Independent tip AND a fresh read after decoding; a stale SQL snapshot cannot
    // verify a concurrent revocation or append that changed the protected witness.
    if (!h || !same(h.head, tip) || !same(yield* trust.witness.read(key), tip)) return
    return h
  })

  const write = Effect.fnUntraced(function* (owner: string, input: string, planID: string, prior: Anchor, value: Payload) {
    if (!keyValid() || (database.inTransaction && (yield* database.inTransaction))) return
    const ordinal = prior === "missing" ? 0 : prior.ordinal + 1
    if (ordinal >= maxRows) return
    const payload = JSON.stringify(value)
    if (Buffer.byteLength(payload, "utf8") > maxPayload || parse(payload) === undefined) return
    const body = { owner_session: owner, input_id: input, plan_id: planID, ordinal,
      reservation_parent_attempt_id: value.kind === "reserve" ? value.scope.parentAttemptID : null,
      previous: prior === "missing" ? genesis : prior.digest, payload }
    const bytes = signedBytes(body)
    const row: Row = { ...body, digest: hash(bytes), mac: mac(bytes) }
    const key = identity(owner, input)
    // Permanently consume parent attempt before advancing plan witness. Crash or
    // a competing admission after this CAS burns the attempt, not a retry token.
    if (value.kind === "reserve" && !(yield* trust.witness.advance(parentKey(value.scope), "missing",
      parentHead(value.scope)))) return
    // Advance protected external witness FIRST. A failure after this point
    // burns the admission/transition permanently (mismatch HOLD); never heal by
    // falling back to an earlier row, resetting the witness or reissuing a claim.
    if (!(yield* trust.witness.advance(key, prior, headOf(row)))) return
    yield* db.insert(Table).values(row).run().pipe(Effect.orDie)
    const reread = yield* load(owner, input)
    return reread && reread !== "missing" && same(reread.head, headOf(row)) ? { row, history: reread } : undefined
  })

  // Only the current promoted input, no pending steer, is eligible. This is
  // corroboration of live Session authority, not its source of authentication.
  const latestPromoted = (sessionID: string) =>
    db.select({ id: sql<string>`case when length(${SessionInputTable.id}) <= 512 then ${SessionInputTable.id} else '' end` }).from(SessionInputTable)
      .where(and(sql`${SessionInputTable.session_id} = ${sessionID}`, isNotNull(SessionInputTable.promoted_seq)))
      .orderBy(desc(SessionInputTable.promoted_seq)).limit(1).get().pipe(Effect.orDie)
  const liveInput = Effect.fnUntraced(function* (binding: Pick<P0.PlanBinding, "ownerSession" | "inputID">) {
    if ((yield* latestPromoted(binding.ownerSession))?.id !== binding.inputID) return false
    const steer = yield* db.select({ exists: sql<number>`1` }).from(SessionInputTable)
      .where(sql`${SessionInputTable.session_id} = ${binding.ownerSession} and ${SessionInputTable.promoted_seq} is null and ${SessionInputTable.delivery} = 'steer'`)
      .limit(1).get().pipe(Effect.orDie)
    return !steer
  })
  const attempt = (scope: Pick<OwnerScope, "parentAttemptID">) => db.select({
    // Omit arbitrary public review notes entirely.
    session_id: sql<string>`case when length(${SessionExecutionAttemptTable.session_id}) <= 512 then ${SessionExecutionAttemptTable.session_id} else '' end`,
    phase: sql<string>`case when length(${SessionExecutionAttemptTable.phase}) <= 32 then ${SessionExecutionAttemptTable.phase} else '' end`,
    terminal: SessionExecutionAttemptTable.terminal,
  }).from(SessionExecutionAttemptTable)
    .where(eq(SessionExecutionAttemptTable.id, scope.parentAttemptID)).get().pipe(Effect.orDie)
  const hasClaim = (scope: Pick<OwnerScope, "parentAttemptID">) => db.select({ exists: sql<number>`1` })
    .from(SessionExecutionToolTable).where(eq(SessionExecutionToolTable.attempt_id, scope.parentAttemptID))
    .limit(1).get().pipe(Effect.orDie, Effect.map(Boolean))
  const journal = (scope: Pick<OwnerScope, "parentAttemptID">) => db.select({
    call_id: sql<string>`case when length(${SessionExecutionToolTable.call_id}) <= 512 then ${SessionExecutionToolTable.call_id} else '' end`,
    name: sql<string>`case when length(${SessionExecutionToolTable.name}) <= 64 then ${SessionExecutionToolTable.name} else '' end`,
    executor: sql<string>`case when length(${SessionExecutionToolTable.executor}) <= 32 then ${SessionExecutionToolTable.executor} else '' end`,
    assistant_message_id: sql<string | null>`case when ${SessionExecutionToolTable.assistant_message_id} is null then null
      when length(${SessionExecutionToolTable.assistant_message_id}) <= 512 then ${SessionExecutionToolTable.assistant_message_id} else '' end`,
    outcome: sql<string>`case when length(${SessionExecutionToolTable.outcome}) <= 32 then ${SessionExecutionToolTable.outcome} else '' end`,
    source: sql<string | null>`case when ${SessionExecutionToolTable.source} is null then null
      when length(${SessionExecutionToolTable.source}) <= 32 then ${SessionExecutionToolTable.source} else '' end`,
    // Bound UTF-8 bytes *inside SQL*, before driver materialization. Keep an
    // explicit validity bit; oversized is never treated as no claim/NULL.
    evidence_valid: sql<number>`case when ${SessionExecutionToolTable.evidence} is null or
      (typeof(${SessionExecutionToolTable.evidence}) = 'text' and length(cast(${SessionExecutionToolTable.evidence} as blob)) <= 32768)
      then 1 else 0 end`,
    evidence: sql<string | null>`case when ${SessionExecutionToolTable.evidence} is null then null
      when typeof(${SessionExecutionToolTable.evidence}) = 'text' and length(cast(${SessionExecutionToolTable.evidence} as blob)) <= 32768
      then ${SessionExecutionToolTable.evidence} else '' end`,
  }).from(SessionExecutionToolTable)
    .where(eq(SessionExecutionToolTable.attempt_id, scope.parentAttemptID)).limit(4).all().pipe(Effect.orDie)
  type JournalRow = Effect.Success<ReturnType<typeof journal>>[number]
  const stillCurrent = Effect.fnUntraced(function* (h: History, scope?: OwnerScope) {
    if (h.revoked || (scope && !scopeValid(scope, h)) || Date.now() >= h.admission.enrollment.expiresAt ||
      !(yield* liveInput(h.admission.plan.binding)) || !(yield* trust.authority.current(h.admission.enrollment, scope))) return false
    return same(yield* trust.witness.read(identity(h.admission.plan.binding.ownerSession, h.admission.plan.binding.inputID)), h.head) &&
      Date.now() < h.admission.enrollment.expiresAt
  })

  const nativeJournal = (rows: readonly JournalRow[], d1: VerifiedD1Record) =>
    rows.every((row) => row.evidence_valid === 1) && rows.filter((row) => row.executor === "orchestra" && row.name === "bash" && row.call_id === d1.attestation.callID &&
      row.assistant_message_id === d1.attestation.messageID && row.outcome === "succeeded" && row.source === "runtime").length === 1
  const readJournal = (rows: readonly JournalRow[], h: History, intent: P0.ReadIntent, receipt?: P0.ReadReceipt) => {
    const claim = rows.find((row) => row.call_id === intent.callID)
    const admitted = h.appendAcks.find((entry) => entry.value.transition.stage === "intent" &&
      same(entry.value.transition.intent, intent))
    if (!admitted || !claim || claim.evidence_valid !== 1 || claim.executor !== "host" || claim.name !== "verification_" + intent.step ||
      claim.assistant_message_id !== null || typeof claim.evidence !== "string" || claim.evidence.length > 32768) return false
    const body = parse(claim.evidence) as Record<string, unknown> | undefined
    if (!body || body.protocol !== P0.protocol || body.provenance !== "host-continuation" ||
      body.planKey !== hash(h.admission.plan.binding.planID) || body.inputKey !== hash(h.admission.plan.binding.inputID) ||
      body.preAdmissionRef !== h.admissionAck.ref || body.preAdmissionDigest !== h.admissionAck.digest ||
      body.intentStateRef !== admitted.ack.ref || body.intentStateDigest !== admitted.ack.digest) return false
    const publicIntent = fields(body.intent, ["step", "attemptID", "callID", "inputDigest", "beforeDigest", "bindingDigest"])
    if (!publicIntent || publicIntent.step !== intent.step || publicIntent.attemptID !== intent.attemptID ||
      publicIntent.callID !== intent.callID || publicIntent.inputDigest !== intent.inputDigest ||
      publicIntent.beforeDigest !== digest(intent.before) || publicIntent.bindingDigest !== digest(intent.binding)) return false
    if (!receipt) return claim.outcome === "unknown" && claim.source === null &&
      body.stateDigest === digest(admitted.value.transition.state) && body.phase === admitted.value.transition.state.phase
    const settled = h.appendAcks.find((entry) => entry.value.transition.stage === "receipt" &&
      same(entry.value.transition.receipt, receipt))
    return !!settled && claim.source === "runtime" && claim.outcome === (receipt.outcome === "succeeded" ? "succeeded" : "failed") &&
      body.receiptStateRef === settled.ack.ref && body.receiptStateDigest === settled.ack.digest &&
      body.stateDigest === digest(settled.value.transition.state) && body.phase === settled.value.transition.state.phase &&
      body.receiptRef === receipt.receiptRef && body.receiptDigest === digest(receipt)
  }

  const admit = Effect.fnUntraced(function* (enrollment: Enrollment, plan: P0.VerificationPlanV1, boundary: P0.Boundary, proof: unknown) {
    const a = admission(snapshot({ kind: "admit", enrollment, plan, boundary }))
    if (!a || Date.now() >= a.enrollment.expiresAt || Date.now() >= a.plan.limits.deadline ||
      !(yield* trust.authority.authorizeAdmission(a, proof)) || !(yield* trust.authority.current(a.enrollment)) ||
      !(yield* liveInput(a.plan.binding))) return
    const b = a.plan.binding
    if ((yield* load(b.ownerSession, b.inputID)) !== "missing") return
    const result = yield* write(b.ownerSession, b.inputID, b.planID, "missing", a)
    if (!result || !(yield* stillCurrent(result.history))) return
    return { plan: a.plan, boundary: a.boundary, record: result.history.admissionAck }
  })
  // This is invoked before the runner's actual promotion transaction; that
  // transaction must compare the exact prior and chosen new input. A protected
  // retirement can only make the prior input ineligible, never select a new one.
  const authorizePromotion = Effect.fnUntraced(function* (request: PromotionRequest) {
    const checked = fields(snapshot(request), ["sessionID", "inputID", "parentAttemptID", "seatID", "worktree", "workspaceID"])
    if (!checked || !opaqueRef(checked.sessionID) || !opaqueRef(checked.inputID) || !opaqueRef(checked.parentAttemptID) ||
      !opaqueRef(checked.seatID) || !opaqueRef(checked.workspaceID) || typeof checked.worktree !== "string" ||
      checked.worktree.length === 0 || checked.worktree.length > 4096 || !keyValid() ||
      (database.inTransaction && (yield* database.inTransaction))) return false
    request = Object.freeze(checked as unknown as PromotionRequest)
    const { sessionID, inputID } = request
    const validRequest = Effect.gen(function* () {
      const parent = yield* attempt(request)
      return parent?.session_id === sessionID && parent.phase === "preparing" && !parent.terminal &&
        !(yield* hasClaim(request)) && (yield* latestPromoted(sessionID))?.id === inputID
    })
    const noRows = db.select({ exists: sql<number>`1` }).from(Table)
      .where(and(eq(Table.owner_session, sessionID), eq(Table.input_id, inputID)))
      .limit(1).get().pipe(Effect.orDie, Effect.map((row) => !row))
    if (!(yield* validRequest) || !(yield* trust.authority.authorizePromotion(request))) return false
    const key = identity(sessionID, inputID)
    const marker = retiredHead(sessionID, inputID)
    const tip = yield* trust.witness.read(key)
    if (tip === "missing") {
      // Competing admit and promotion must use the SAME protected input CAS.
      // An unrecognized/corrupt/consumed plan is never absence.
      if ((yield* load(sessionID, inputID)) !== "missing" || !(yield* validRequest) ||
        !(yield* trust.witness.advance(key, "missing", marker))) return false
    } else if (!same(tip, marker)) return false
    // Only this method recognizes the marker. All ordinary load/admit/reserve
    // paths see no authenticatable journal, fail closed and cannot reissue D1.
    return same(yield* trust.witness.read(key), marker) && (yield* noRows) &&
      (yield* trust.authority.authorizePromotion(request)) && (yield* validRequest) &&
      same(yield* trust.witness.read(key), marker) && (yield* noRows)
  })
  const held = { kind: "held" } as const satisfies ReservationResult
  const reserve = Effect.fnUntraced(function* (request: ReservationRequest) {
    if (!request || types.isProxy(request) || (Object.getPrototypeOf(request) !== Object.prototype &&
      Object.getPrototypeOf(request) !== null)) return held
    const members = Object.getOwnPropertyDescriptors(request)
    const names = ["sessionID", "inputID", "seatID", "worktree", "workspaceID", "registration", "parentAttemptID"]
    if (Reflect.ownKeys(members).length !== names.length || names.some((name) => !members[name] ||
      !("value" in members[name]!) || !members[name]!.enumerable)) return held
    // Preserve the actual registration object by identity while freezing only
    // the validated data request across asynchronous authority/SQL checks.
    request = Object.freeze({ ...request })
    if (!opaqueRef(request.sessionID) || !opaqueRef(request.inputID) || !opaqueRef(request.parentAttemptID) ||
      !opaqueRef(request.seatID) || !opaqueRef(request.workspaceID) || typeof request.worktree !== "string" ||
      request.worktree.length === 0 || request.worktree.length > 4096 || typeof request.registration !== "object" ||
      request.registration === null || types.isProxy(request.registration) || !keyValid() ||
      (database.inTransaction && (yield* database.inTransaction))) return held
    const input = { ownerSession: request.sessionID, inputID: request.inputID }
    // Classify before ordinary compaction while the real recovery attempt may
    // still be preparing. Capture its exact original phase; a phase transition
    // during asynchronous authorization/CAS/SQL is uncertainty, never a grant.
    // executionCurrent, D1 and settlementCurrent still require dispatching.
    const originalPhase = (yield* attempt(request))?.phase
    if (originalPhase !== "preparing" && originalPhase !== "dispatching") return held
    const validRequest = Effect.gen(function* () {
      const parent = yield* attempt(request)
      return parent?.session_id === request.sessionID && parent.phase === originalPhase && !parent.terminal &&
        !(yield* hasClaim(request)) && (yield* liveInput(input))
    })
    if (!(yield* validRequest)) return held
    const h = yield* load(request.sessionID, request.inputID)
    if (h === undefined) return held
    if (h === "missing") {
      // Absent is not merely "no ack". Verify no independent parent residue
      // AND no SQL reservation; consume this attempt as conclusively manual with
      // protected CAS so it can never race into a later custodial D1.
      const key = parentKey(request)
      const previousParent = yield* trust.witness.read(key)
      const parentResidual = db.select({ exists: sql<number>`1` }).from(Table)
        .where(eq(Table.reservation_parent_attempt_id, request.parentAttemptID)).limit(1).get().pipe(Effect.orDie)
      if (previousParent !== "missing" || (yield* parentResidual) || !(yield* validRequest) ||
        !(yield* trust.authority.authorizeAbsence(request))) return held
      const manual: Head = { ordinal: 0, digest: digest([version, "manual", request.sessionID, request.inputID, request.parentAttemptID]) }
      if (!(yield* trust.witness.advance(key, "missing", manual))) return held
      const freshlyAbsent = Effect.gen(function* () {
        return same(yield* trust.witness.read(key), manual) && (yield* load(request.sessionID, request.inputID)) === "missing" &&
          !(yield* parentResidual) && (yield* validRequest)
      })
      // The final authority call can itself suspend. Recheck the entire local
      // and protected absence witness after it returns, never grant manual
      // fallback from a pre-callback phase/input/claim observation.
      if (!(yield* freshlyAbsent) || !(yield* trust.authority.authorizeAbsence(request)) || !(yield* freshlyAbsent)) return held
      return { kind: "absent" } as const
    }
    if (h.reservation || h.revoked) return held
    const b = h.admission.plan.binding
    if (b.seatID !== request.seatID || b.canonicalWorktree !== request.worktree || b.workspaceID !== request.workspaceID ||
      Date.now() >= h.admission.plan.limits.deadline || !(yield* stillCurrent(h)) ||
      !(yield* trust.authority.authorizeReservation(request, h.admission.enrollment))) return held
    const scope = scopeFor(h.admission.enrollment, request.parentAttemptID)
    if (!(yield* validRequest)) return held
    const result = yield* write(b.ownerSession, b.inputID, b.planID, h.head, { kind: "reserve", scope })
    // Witness/SQL commit is asynchronous; it consumes the right, not a promise
    // that the original live predicates survived. Recheck registration, parent,
    // input, absence of claims, owner and the *plan* deadline before returning.
    if (!result || !(yield* trust.authority.authorizeReservation(request, result.history.admission.enrollment)) ||
      !(yield* validRequest) || !(yield* stillCurrent(result.history, scope)) ||
      Date.now() >= result.history.admission.plan.limits.deadline || !(yield* validRequest) ||
      Date.now() >= result.history.admission.plan.limits.deadline) return held
    active.set(identity(scope.ownerSession, scope.inputID), scope)
    return { kind: "reserved", value: { scope, enrollment: h.admission.enrollment, admission: {
      plan: h.admission.plan, boundary: h.admission.boundary, record: h.admissionAck,
    } } } as const
  })
  const recordD1 = Effect.fnUntraced(function* (scope: OwnerScope, input: VerifiedD1Record) {
    scope = snapshot<OwnerScope>(scope)!
    if (!scope || !locallyActive(scope)) return false
    const h = yield* load(scope.ownerSession, scope.inputID)
    if (!h || h === "missing" || h.d1 || h.lastAppend || !(yield* stillCurrent(h, scope)) ||
      Date.now() >= h.admission.plan.limits.deadline) return false
    const record = d1Record(snapshot(input), h.admission, scope)
    if (!record || !(yield* trust.authority.verifyD1(scope, record))) return false
    const parent = yield* attempt(scope)
    const rows = yield* journal(scope)
    // At actual capture time the native Bash row is claimed but its assistant
    // result need not yet be published. The settled real journal is additionally
    // mandatory before the first private test-settled witness is appended.
    if (parent?.session_id !== scope.ownerSession || parent.phase !== "dispatching" || rows.length !== 1 ||
      rows[0]?.evidence_valid !== 1 || rows[0]?.executor !== "orchestra" || rows[0]?.name !== "bash" || rows[0]?.call_id !== record.attestation.callID ||
      (rows[0]?.assistant_message_id !== null && rows[0]?.assistant_message_id !== record.attestation.messageID) ||
      !((rows[0]?.outcome === "unknown" && rows[0]?.source === null) ||
        (rows[0]?.outcome === "succeeded" && rows[0]?.source === "runtime" &&
          rows[0]?.assistant_message_id === record.attestation.messageID))) return false
    const result = yield* write(scope.ownerSession, scope.inputID, scope.planID, h.head, { kind: "d1", record })
    return !!result && (yield* stillCurrent(result.history, scope))
  })
  const current = Effect.fnUntraced(function* (scope: OwnerScope) {
    scope = snapshot<OwnerScope>(scope)!
    if (!scope) return false
    const h = yield* load(scope.ownerSession, scope.inputID)
    if (!h || h === "missing" || !(yield* stillCurrent(h, scope))) return false
    if (locallyActive(scope) && h.state.phase !== "await-decision")
      return h.state.phase !== "held" && !publicationPending(h) && Date.now() < h.admission.plan.limits.deadline
    return h.state.phase === "await-decision" && h.state.evidenceReady && !!(yield* lookupCommittedEvidence(scope, "test"))
  })
  const executionCurrent = Effect.fnUntraced(function* (scope: OwnerScope) {
    scope = snapshot<OwnerScope>(scope)!
    if (!scope || !locallyActive(scope)) return false
    const h = yield* load(scope.ownerSession, scope.inputID)
    if (!h || h === "missing" || h.state.phase === "held" || h.state.phase === "await-decision" || publicationPending(h) ||
      Date.now() >= h.admission.plan.limits.deadline || !(yield* stillCurrent(h, scope))) return false
    const parent = yield* attempt(scope)
    return parent?.session_id === scope.ownerSession && parent.phase === "dispatching" && !parent.terminal &&
      Date.now() < h.admission.plan.limits.deadline
  })
  // A known, already-joined B0 result may be retained/settled after the
  // shorter execution deadline. This predicate proves ONLY the outstanding
  // authenticated claim and current owner-retention; B3 still must verify the
  // exact genuine B0-issued observation. Never use this predicate to dispatch.
  const settlementCurrent = Effect.fnUntraced(function* (scope: OwnerScope, intent: P0.ReadIntent) {
    scope = snapshot<OwnerScope>(scope)!
    intent = snapshot<P0.ReadIntent>(intent)!
    if (!scope || !intent || !locallyActive(scope)) return false
    const h = yield* load(scope.ownerSession, scope.inputID)
    if (!h || h === "missing" || !h.d1 || !scopeValid(scope, h) || publicationPending(h) ||
      !(h.state.phase === "status-pending" || h.state.phase === "diff-pending") || !same(h.state.pending, intent) ||
      h.lastAppend?.transition.stage !== "intent" || !same(h.lastAppend.transition.intent, intent) ||
      !(yield* stillCurrent(h, scope))) return false
    const d1 = h.d1
    const exactClaim = Effect.gen(function* () {
      const parent = yield* attempt(scope)
      const rows = yield* journal(scope)
      if (parent?.session_id !== scope.ownerSession || parent.phase !== "dispatching" || parent.terminal ||
        rows.length !== (intent.step === "status" ? 2 : 3) || !nativeJournal(rows, d1) ||
        !readJournal(rows, h, intent)) return false
      if (intent.step === "diff") {
        const prior = h.appendAcks.find((entry) => entry.value.transition.stage === "receipt" && entry.value.transition.receipt.step === "status")
        const t = prior?.value.transition
        if (!prior || t?.stage !== "receipt" || t.receipt.outcome !== "succeeded" ||
          !h.publications.some((published) => same(published, prior.ack)) || !readJournal(rows, h, t.intent, t.receipt)) return false
      }
      return true
    })
    return (yield* exactClaim) && (yield* stillCurrent(h, scope)) && (yield* exactClaim) &&
      (yield* stillCurrent(h, scope)) && locallyActive(scope)
  })
  const lookupD1 = Effect.fnUntraced(function* (scope: OwnerScope, messageID: string, callID: string) {
    scope = snapshot<OwnerScope>(scope)!
    if (!scope || !locallyActive(scope)) return
    const h = yield* load(scope.ownerSession, scope.inputID)
    if (!h || h === "missing" || !h.d1 || h.d1.attestation.messageID !== messageID || h.d1.attestation.callID !== callID ||
      !(yield* stillCurrent(h, scope)) || !(yield* trust.authority.verifyD1(scope, h.d1)) ||
      !nativeJournal(yield* journal(scope), h.d1)) return
    return h.d1
  })
  const append = Effect.fnUntraced(function* (scope: OwnerScope, transition: P1.PrivateTransition, witnesses: readonly P0.Event[], digest: string) {
    scope = snapshot<OwnerScope>(scope)!
    if (!scope || !locallyActive(scope)) return
    const h = yield* load(scope.ownerSession, scope.inputID)
    if (!h || h === "missing" || !h.reservation || !scopeValid(scope, h)) return
    const next = advance(snapshot({ kind: "append", transition, witnesses, digest }), h.state, h.admission,
      h.reservation, h.admissionAck, h.d1)
    if (!next || (next.payload.transition.stage !== "hold" && publicationPending(h))) return
    const safeTransition = next.payload.transition
    // On stale authority, persist only a redacted hold with no added evidence.
    // Refuse all effect-driving and receipt acknowledgments under lost authority.
    const live = yield* stillCurrent(h, scope)
    if (!live && (safeTransition.stage !== "hold" || next.payload.witnesses.some((event) => event.type !== "hold" && event.type !== "recover"))) return
    if (safeTransition.stage === "hold" && next.payload.witnesses.some((event) => event.type === "test-settled") &&
      (!h.d1 || !nativeJournal(yield* journal(scope), h.d1))) return
    if (safeTransition.stage !== "hold") {
      // A deadline blocks a *new* intent, not authentication of an already
      // claimed real receipt (which P0 may hold). Owner-retention/access and
      // exact durable claim still gate that receipt and publication.
      if ((safeTransition.stage === "intent" && Date.now() >= h.admission.plan.limits.deadline) || !h.d1) return
      const parent = yield* attempt(scope)
      const rows = yield* journal(scope)
      if (parent?.session_id !== scope.ownerSession || parent.phase !== "dispatching" || !nativeJournal(rows, h.d1)) return
      if (safeTransition.stage === "intent") {
        if (safeTransition.intent.step === "status" ? rows.length !== 1 : rows.length !== 2) return
        if (safeTransition.intent.step === "diff") {
          const earlier = h.lastAppend?.transition
          if (earlier?.stage !== "receipt" || earlier.receipt.step !== "status" || earlier.receipt.outcome !== "succeeded" ||
            !readJournal(rows, h, earlier.intent, earlier.receipt)) return
        }
      } else if (!readJournal(rows, h, safeTransition.intent)) return
    }
    const result = yield* write(scope.ownerSession, scope.inputID, scope.planID, h.head, next.payload)
    if (!result || (safeTransition.stage !== "hold" && !(yield* stillCurrent(result.history, scope)))) return
    // A receipt still needs actual public runtime settlement and a second
    // authenticated publication marker. Keep only the live callback capability;
    // executionCurrent/current do not authorize a pending publication.
    if (safeTransition.stage === "hold") active.delete(identity(scope.ownerSession, scope.inputID))
    return ack(result.row, next.payload.digest)
  })
  const confirmPublication = Effect.fnUntraced(function* (scope: OwnerScope, receiptAck: P1.DurableAck) {
    scope = snapshot<OwnerScope>(scope)!
    receiptAck = snapshot<P1.DurableAck>(receiptAck)!
    if (!scope || !receiptAck || !locallyActive(scope)) return false
    const h = yield* load(scope.ownerSession, scope.inputID)
    if (!h || h === "missing" || !h.d1 || !(yield* stillCurrent(h, scope))) return false
    const pending = publicationPending(h)
    const t = pending?.value.transition
    if (!pending || !same(receiptAck, pending.ack) || t?.stage !== "receipt") return false
    const parent = yield* attempt(scope)
    const rows = yield* journal(scope)
    if (parent?.session_id !== scope.ownerSession || parent.phase !== "dispatching" || parent.terminal ||
      !nativeJournal(rows, h.d1) || !readJournal(rows, h, t.intent, t.receipt)) return false
    const result = yield* write(scope.ownerSession, scope.inputID, scope.planID, h.head,
      { kind: "publication", receiptAck: pending.ack })
    if (!result || !(yield* stillCurrent(result.history, scope)) ||
      !result.history.publications.some((ack) => same(ack, receiptAck))) return false
    if (h.state.phase === "held" || h.state.phase === "await-decision")
      active.delete(identity(scope.ownerSession, scope.inputID))
    return true
  })
  const lookupCommittedEvidence = Effect.fnUntraced(function* (scope: OwnerScope, step: P0.Step) {
    scope = snapshot<OwnerScope>(scope)!
    if (!scope || !["test", "status", "diff"].includes(step)) return
    const h = yield* load(scope.ownerSession, scope.inputID)
    if (!h || h === "missing" || h.state.phase !== "await-decision" || !h.state.evidenceReady || !h.d1 ||
      !(yield* stillCurrent(h, scope))) return
    const { test, status, diff } = h.state
    const parent = yield* attempt(scope)
    const rows = yield* journal(scope)
    // Require the actual canonical public settlement too: private commit before
    // a crash or owner-entered reconciliation is NOT a committed candidate.
    if (!test || !status || !diff || rows.length !== 3 || parent?.session_id !== scope.ownerSession ||
      (parent.phase !== "dispatching" && parent.phase !== "settled") || !nativeJournal(rows, h.d1)) return
    const settled = h.appendAcks.filter((entry) => entry.value.transition.stage === "receipt")
    if (settled.length !== 2 || h.publications.length !== 2 || !settled.every((entry) => {
      if (!h.publications.some((ack) => same(ack, entry.ack))) return false
      const t = entry.value.transition
      return t.stage === "receipt" && t.receipt.outcome === "succeeded" && readJournal(rows, h, t.intent, t.receipt)
    }) || !(yield* stillCurrent(h, scope))) return
    const receipt = step === "test" ? test : step === "status" ? status : diff
    return { scope, receipt, receiptDigest: digest(receipt) } satisfies CommittedEvidence
  })
  const cancelAdmission = Effect.fnUntraced(function* (enrollment: Enrollment, proof: unknown) {
    enrollment = snapshot<Enrollment>(enrollment)!
    if (!enrollment?.binding) return false
    const binding = enrollment.binding
    const h = yield* load(binding.ownerSession, binding.inputID)
    if (!h || h === "missing" || h.revoked || h.reservation || !same(enrollment, h.admission.enrollment) ||
      !(yield* trust.authority.authorizeCancel(h.admission.enrollment, proof))) return false
    const result = yield* write(binding.ownerSession, binding.inputID, binding.planID, h.head, { kind: "cancel" })
    return !!result && result.history.revoked && !result.history.reservation
  })
  const revoke = Effect.fnUntraced(function* (scope: OwnerScope, proof: unknown) {
    scope = snapshot<OwnerScope>(scope)!
    if (!scope || !(yield* trust.authority.authorizeRevoke(scope, proof))) return false
    const h = yield* load(scope.ownerSession, scope.inputID)
    if (!h || h === "missing" || !scopeValid(scope, h)) return false
    const result = yield* write(scope.ownerSession, scope.inputID, scope.planID, h.head, { kind: "revoke" })
    active.delete(identity(scope.ownerSession, scope.inputID))
    return !!result && result.history.revoked
  })
  return {
    admit: (...args) => guarded(admit(...args), undefined),
    authorizePromotion: (request) => guarded(authorizePromotion(request), false),
    reserve: (request) => guarded(reserve(request), held),
    current: (scope) => guarded(current(scope), false),
    executionCurrent: (scope) => guarded(executionCurrent(scope), false),
    settlementCurrent: (...args) => guarded(settlementCurrent(...args), false),
    recordD1: (...args) => guarded(recordD1(...args), false),
    lookupD1: (...args) => guarded(lookupD1(...args), undefined),
    append: (...args) => guarded(append(...args), undefined),
    confirmPublication: (...args) => guarded(confirmPublication(...args), false),
    lookupCommittedEvidence: (...args) => guarded(lookupCommittedEvidence(...args), undefined),
    cancelAdmission: (...args) => guarded(cancelAdmission(...args), false),
    revoke: (...args) => guarded(revoke(...args), false),
  }
}
