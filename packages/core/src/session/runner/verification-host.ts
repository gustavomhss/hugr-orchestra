export * as VerificationHost from "./verification-host"

import { createHash } from "node:crypto"
import path from "node:path"
import { isDeepStrictEqual, types } from "node:util"
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm"
import { Cause, Context, Effect, Layer } from "effect"
import { AgentV2 } from "../../agent"
import type { Database } from "../../database/database"
import { makeLocationNode } from "../../effect/app-node"
import type { EventV2 } from "../../event"
import type { Location } from "../../location"
import type { PermissionV2 } from "../../permission"
import type { ToolRegistry } from "../../tool/registry"
import type { SessionStore } from "../store"
import { SessionInput } from "../input"
import { SessionMessage } from "../message"
import type { SessionRecovery } from "../recovery"
import { SessionExecutionToolTable, SessionExecutionAttemptTable } from "../recovery.sql"
import type { SessionSchema } from "../schema"
import { SessionInputTable } from "../sql"
import { VerificationContinuation } from "./verification-continuation"
import { VerificationReadPort } from "./verification-read-port"
import { supportsDiscovery } from "./maestro-instructions"
import { BashOutput } from "../../tool/bash-output"

type Db = Database.Interface["db"]
type Boundary = VerificationContinuation.Boundary
type Plan = VerificationContinuation.VerificationPlanV1
type Intent = VerificationContinuation.ReadIntent
type Receipt = VerificationContinuation.ReadReceipt
type TestReceipt = VerificationContinuation.TestReceipt

/** A native, provider-requested test already settled by the real canonical registry and journal. */
export interface NativeSettledTest {
  readonly sessionID: SessionSchema.ID
  readonly inputID: SessionMessage.ID
  readonly seatID: string
  readonly worktree: string
  readonly workspaceID: string
  readonly attemptID: string
  readonly messageID: SessionMessage.ID
  readonly callID: string
  readonly receiptRef: string
  /** The actual registration object; the trusted admission adapter, not tool text, knows its custody. */
  readonly registration: object
  readonly state: SessionMessage.ToolStateCompleted
  readonly tree: string
}

export type PreAdmissionRequest = Pick<NativeSettledTest, "sessionID" | "inputID" | "seatID" | "worktree" | "workspaceID" | "registration">
export interface PreAdmission {
  readonly plan: Plan
  readonly boundary: Boundary
  /** Private record committed BEFORE D1; digest binds the exact {plan,boundary}. */
  readonly record: DurableAck
}
export interface SettledTest {
  readonly afterTest: Boundary
  readonly receipt: TestReceipt
}
type EvidenceProof = Extract<VerificationContinuation.Event, { readonly type: "revalidate-evidence" }>["evidence"]
export interface Prepared {
  readonly request: PreAdmissionRequest
  readonly state: VerificationContinuation.State
  readonly record: DurableAck
}

/** The read adapter returns a real observation, not a journal receipt. This runner owns that durable receipt reference. */
export interface ReadExecution {
  readonly observation: Omit<Receipt, "receiptRef">
  readonly stdout?: string
  readonly stderr?: string
}

type PrivateBinding = {
  readonly parentAttemptID: string
  readonly preAdmissionRef: string
  readonly preAdmissionDigest: string
}
export type PrivateTransition = PrivateBinding & { readonly state: VerificationContinuation.State } & (
  | { readonly stage: "intent"; readonly intent: Intent }
  | { readonly stage: "receipt"; readonly intent: Intent; readonly receipt: Receipt }
  | { readonly stage: "hold" }
)
export interface DurableAck {
  /** Opaque, non-bearer ID of the private committed and read-back transition. */
  readonly ref: string
  readonly digest: string
  readonly durable: true
}

export interface Port {
  /** Read the already committed original pre-D1 admission for this input. Never infer it from prompt or provider output. */
  readonly preAdmitted: (request: PreAdmissionRequest) => Effect.Effect<PreAdmission | undefined>
  /** Verify the genuine settled test, trusted oracle and retained combined evidence against the private pre-admission.
   * The trusted adapter must attest actual noninteractive native process provenance under the canonical Bash
   * registration and lease, not merely that its output looks canonical. Terminal/PTY, background, substituted
   * executors or unprovable process custody must refuse. The P1 formatter/registry checks alone are not this proof. */
  readonly testReceipt: (test: NativeSettledTest, prepared: Prepared) => Effect.Effect<SettledTest | undefined>
  /** Re-attest immutable plan authority, exact operation, worktree, lease, policy, evidence and remaining allowance. */
  readonly boundary: (plan: Plan, step: VerificationContinuation.ReadStep) => Effect.Effect<Boundary | undefined>
  /** Bind the FULL private P0 state and receipt before the public claim/settlement. A missing or mismatched durable
   * readback ack stops the routine. This is not a provider-callable storage or authority interface. */
  readonly persistState: (transition: PrivateTransition, digest: string) => Effect.Effect<DurableAck | undefined>
  /** The adapter must call stillCurrent immediately before its one read dispatch, after its own authority checks. */
  readonly status: (intent: Intent, stillCurrent: Effect.Effect<boolean>) => Effect.Effect<ReadExecution>
  readonly diff: (intent: Intent, stillCurrent: Effect.Effect<boolean>) => Effect.Effect<ReadExecution>
  readonly revalidateEvidence: (plan: Plan, candidate: VerificationContinuation.CandidateIdentity,
    receipts: { readonly test: TestReceipt; readonly status: Receipt; readonly diff: Receipt }) => Effect.Effect<EvidenceProof | undefined>
}

export class Service extends Context.Service<Service, { readonly port?: Port }>()("@orchestra/v2/VerificationHost") {}

// No production admission source is installed by this slice. A separate, trusted Location host must provide the
// adapter with real lease/authority/evidence before any routine can run. The model cannot select this service.
export const node = makeLocationNode({ service: Service, layer: Layer.succeed(Service, Service.of({})), deps: [] })

const provenance = "host-continuation"
const protocol = VerificationContinuation.protocol
const receiptRef = (attempt: string, call: string) => "verification:v1:" + attempt + ":" + call
const providerRef = (attempt: string, call: string) => "provider-request:" + attempt + ":" + sha256(call)
const nameOf = (step: VerificationContinuation.ReadStep) => "verification_" + step
const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("hex")
// P0's bounded own-data-property snapshot rejects getters, proxies, cycles and exotic objects before accessing them.
function safeData<T>(value: T): T | undefined {
  return VerificationContinuation.copyVerificationData(value) as T | undefined
}
// The typed observation uses the small DTO guard. Full outputs are opaque primitives, not P0 data;
// the read adapter must already have inspected and retained them. Recheck their exact bytes here without
// serializing them into a plan, journal, private state, or model context.
function safeReadExecution(value: unknown): ReadExecution | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value) || types.isProxy(value) ||
    (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) return
  const descriptors = Object.getOwnPropertyDescriptors(value)
  if (Reflect.ownKeys(descriptors).some((key) => typeof key !== "string" ||
    !["observation", "stdout", "stderr"].includes(key) || !("value" in descriptors[key]) || !descriptors[key].enumerable)) return
  const observation = safeData(descriptors.observation?.value as ReadExecution["observation"] | undefined)
  if (!observation) return
  function text(raw: unknown, max: number): raw is string | undefined {
    return raw === undefined || typeof raw === "string" && raw.length <= max && VerificationReadPort.boundedUtf8(raw, max)
  }
  const stdout: unknown = descriptors.stdout?.value
  const stderr: unknown = descriptors.stderr?.value
  if (!text(stdout, VerificationReadPort.maxOutputBytes) || !text(stderr, VerificationReadPort.maxErrorBytes)) return
  return { observation, stdout, stderr }
}
const nonBearerRef = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9:._-]{0,255}$/.test(value)
const hex = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{64}$/.test(value)
const count = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0
const failureReasons = new Set<string>(["authority-unavailable", "stale-boundary", "unsupported-evidence", "process-failed",
  "process-timeout", "process-interrupted", "output-incomplete", "output-withheld", "retention-unavailable", "lease-ambiguous"])

const latestInput = (db: Db, sessionID: SessionSchema.ID) =>
  db.select({ id: SessionInputTable.id }).from(SessionInputTable)
    .where(and(eq(SessionInputTable.session_id, sessionID), isNotNull(SessionInputTable.promoted_seq)))
    .orderBy(desc(SessionInputTable.promoted_seq)).limit(1).get().pipe(Effect.orDie, Effect.map((row) => row?.id))

const usedPlan = (db: Db, sessionID: SessionSchema.ID, planID: string) =>
  db.select({ callID: SessionExecutionToolTable.call_id }).from(SessionExecutionToolTable)
    .innerJoin(SessionExecutionAttemptTable, eq(SessionExecutionAttemptTable.id, SessionExecutionToolTable.attempt_id))
    .where(and(eq(SessionExecutionAttemptTable.session_id, sessionID), eq(SessionExecutionToolTable.executor, "host"),
      sql`case when json_valid(${SessionExecutionToolTable.evidence}) then
        json_extract(${SessionExecutionToolTable.evidence}, '$.protocol') end = ${protocol}`,
      sql`case when json_valid(${SessionExecutionToolTable.evidence}) then
        json_extract(${SessionExecutionToolTable.evidence}, '$.planKey') end = ${sha256(planID)}`))
    .limit(1).get().pipe(Effect.orDie, Effect.map((row) => row !== undefined))

type PrepareInput = {
  readonly port: Port
  readonly db: Db
  readonly session: SessionSchema.Info
  readonly seatID: string
  readonly registration: object
}
type Input = PrepareInput & {
  readonly events: EventV2.Interface
  readonly store: SessionStore.Interface
  readonly attempt: SessionRecovery.Handle
  readonly prepared: Prepared
  /** Fresh runner checks of seat, placement, native engine, tool registration, permissions and workflow/scope. */
  readonly revalidate: Effect.Effect<boolean>
}

function matchesBinding(binding: VerificationContinuation.PlanBinding, request: PreAdmissionRequest) {
  return binding.ownerSession === request.sessionID && binding.inputID === request.inputID && binding.seatID === request.seatID &&
    binding.workspaceID === request.workspaceID && binding.canonicalWorktree === request.worktree
}

/** Read only a trusted pre-existing private record, before starting the provider turn. No new authorization is created. */
export const prepare = Effect.fnUntraced(function* (input: PrepareInput) {
  if (yield* SessionInput.hasPending(input.db, input.session.id, "steer")) return
  const inputID = yield* latestInput(input.db, input.session.id)
  if (!inputID) return
  const request: PreAdmissionRequest = {
    sessionID: input.session.id, inputID, seatID: input.seatID, worktree: input.session.location.directory,
    workspaceID: input.session.location.workspaceID ?? "implicit-local", registration: input.registration,
  }
  const admission = safeData(yield* input.port.preAdmitted({ ...request }))
  if (!admission) return
  const checked = VerificationContinuation.admitUnknown(admission.plan, admission.boundary)
  if (checked.type !== "admitted" || checked.state.phase !== "await-test" || !matchesBinding(checked.state.plan.binding, request) ||
    admission.record?.durable !== true || !nonBearerRef(admission.record.ref) ||
    admission.record.digest !== sha256(JSON.stringify({ plan: admission.plan, boundary: admission.boundary }))) return
  if (yield* usedPlan(input.db, input.session.id, checked.state.plan.binding.planID)) return
  return { request, state: checked.state, record: { ...admission.record } } satisfies Prepared
}, Effect.catchCauseIf((cause) => !Cause.hasInterrupts(cause), () => Effect.succeed(undefined)))

const observedTest = Effect.fnUntraced(function* (input: Input) {
  const rows = yield* input.db.select().from(SessionExecutionToolTable)
    .where(eq(SessionExecutionToolTable.attempt_id, input.attempt.id)).all().pipe(Effect.orDie)
  const row = rows[0]
  if (rows.length !== 1 || !row?.assistant_message_id || row.executor !== "orchestra" || row.name !== "bash" ||
    row.source !== "runtime" || row.outcome !== "succeeded") return
  const stored = yield* input.store.message(row.assistant_message_id)
  if (stored?.sessionID !== input.session.id || stored.message.type !== "assistant") return
  const message = stored.message
  if (message.agent !== input.seatID || message.error || !message.time.completed || message.finish !== "tool-calls") return
  const calls = message.content.filter((part) => part.type === "tool")
  const tool = calls[0]
  if (calls.length !== 1 || !tool || tool.id !== row.call_id || tool.name !== "bash" ||
    tool.provider?.executed !== false || tool.time.pruned || tool.state.status !== "completed") return
  const state = tool.state
  if (typeof state.input.command !== "string" || (state.input.background !== undefined && state.input.background !== false) ||
    (state.input.workdir !== undefined && (typeof state.input.workdir !== "string" ||
      path.resolve(input.session.location.directory, state.input.workdir) !== path.resolve(input.session.location.directory)))) return
  if (state.outputPaths?.length || state.attachments?.length || state.metadata?.lean || state.result !== undefined ||
    BashOutput.combinedCapture(state.structured, state.content) === undefined) return
  // No snapshot or unknown file comparison means no automatic read continuation. This is not a substitute for
  // the independently attested HEAD/index/changed-path fingerprint and disposable-worktree lease in the port.
  if (!message.snapshot?.start || message.snapshot.start !== message.snapshot.end || message.snapshot.files?.length !== 0) return
  const inputID = yield* latestInput(input.db, input.session.id)
  if (!inputID) return
  const test: NativeSettledTest = {
    sessionID: input.session.id, inputID, seatID: input.seatID, worktree: input.session.location.directory,
    workspaceID: input.session.location.workspaceID ?? "implicit-local", attemptID: input.attempt.id,
    messageID: row.assistant_message_id, callID: row.call_id, receiptRef: providerRef(input.attempt.id, row.call_id),
    registration: input.registration, state, tree: message.snapshot.start,
  }
  return test
})

function matchesTest(plan: Plan, receipt: TestReceipt, test: NativeSettledTest) {
  const combined = BashOutput.combinedCapture(test.state.structured, test.state.content)
  const evidence = receipt.evidence
  return combined !== undefined && evidence?.channel === "combined" &&
    evidence.complete && evidence.verified && evidence.available && nonBearerRef(evidence.ref) &&
    evidence.combinedSha256 === sha256(combined) && evidence.combinedBytes === Buffer.byteLength(combined, "utf8") &&
    matchesBinding(plan.binding, test) &&
    receipt.attemptID === test.attemptID && receipt.callID === test.callID && receipt.messageID === test.messageID &&
    receipt.receiptRef === test.receiptRef && receipt.provenance === "provider-request" &&
    receipt.executor === "orchestra" && receipt.providerExecuted === false && receipt.singleTool && receipt.settlementVerified &&
    receipt.before.candidateTree === test.tree && receipt.after?.candidateTree === test.tree &&
    test.state.input.command === [plan.test.command, ...plan.test.args].join(" ")
}

const stillCurrent = (input: Input, test: NativeSettledTest) =>
  Effect.gen(function* () {
    if (yield* SessionInput.hasPending(input.db, input.session.id, "steer")) return false
    if ((yield* latestInput(input.db, input.session.id)) !== test.inputID) return false
    return yield* input.revalidate
  }).pipe(Effect.catchCauseIf((cause) => !Cause.hasInterrupts(cause), () => Effect.succeed(false)))

// Recovery evidence is visible to the session owner. Keep the accepted P0 state projection and an exact digest
// before dispatch, not the private binding/authority/lease, commands, paths or raw bytes. P1 never reconstructs
// or replays a pending state from this ledger; the trusted binder owns the full private plan and evidence.
const journalEvidence = (state: VerificationContinuation.State, intent: Intent, preAdmission: DurableAck, intentAck: DurableAck,
  receipt?: Receipt, known = false, receiptAck?: DurableAck) =>
  JSON.stringify({
    protocol, provenance, planKey: sha256(state.plan.binding.planID), inputKey: sha256(state.plan.binding.inputID),
    phase: state.phase, stateDigest: sha256(JSON.stringify(state)),
    preAdmissionRef: preAdmission.ref, preAdmissionDigest: preAdmission.digest,
    intentStateRef: intentAck.ref, intentStateDigest: intentAck.digest,
    ...(receiptAck ? { receiptStateRef: receiptAck.ref, receiptStateDigest: receiptAck.digest } : {}),
    remainingVisibleActions: state.remainingVisibleActions, visibleActions: state.visibleActions,
    intent: { step: intent.step, attemptID: intent.attemptID, callID: intent.callID, inputDigest: intent.inputDigest,
      beforeDigest: sha256(JSON.stringify(intent.before)), bindingDigest: sha256(JSON.stringify(intent.binding)) },
    ...(state.test ? { testReceiptRef: state.test.receiptRef, testEvidenceRef: state.test.evidence && nonBearerRef(state.test.evidence.ref) ? state.test.evidence.ref : undefined } : {}),
    ...(state.status ? { statusReceiptRef: state.status.receiptRef } : {}),
    ...(state.diff ? { diffReceiptRef: state.diff.receiptRef } : {}),
    ...(state.phase === "await-decision" ? { candidateDigest: state.candidate.candidateDigest, evidenceReady: state.evidenceReady } : {}),
    ...(state.phase === "held" ? { reason: state.reason } : {}),
    ...(receipt ? { receiptDigest: sha256(JSON.stringify(receipt)), outcome: known ? receipt.outcome : "unresolved" } : {}),
    ...(known && receipt ? {
      receiptRef: receipt.receiptRef,
      exit: typeof receipt.exit === "number" && Number.isInteger(receipt.exit) ? receipt.exit : undefined,
      timeout: typeof receipt.timeout === "boolean" ? receipt.timeout : undefined,
      truncated: typeof receipt.truncated === "boolean" ? receipt.truncated : undefined,
      failureReason: receipt.failureReason && failureReasons.has(receipt.failureReason) ? receipt.failureReason : undefined,
      ...(receipt.after ? { afterDigest: sha256(JSON.stringify(receipt.after)) } : {}),
      ...(receipt.evidence && nonBearerRef(receipt.evidence.ref) && hex(receipt.evidence.stdoutSha256) &&
        hex(receipt.evidence.stderrSha256) && count(receipt.evidence.stdoutBytes) && count(receipt.evidence.stderrBytes) &&
        [receipt.evidence.complete, receipt.evidence.verified, receipt.evidence.available].every((value) => typeof value === "boolean") ? {
        evidenceRef: receipt.evidence.ref, stdoutSha256: receipt.evidence.stdoutSha256,
        stderrSha256: receipt.evidence.stderrSha256, stdoutBytes: receipt.evidence.stdoutBytes, stderrBytes: receipt.evidence.stderrBytes,
        complete: receipt.evidence.complete, verified: receipt.evidence.verified, available: receipt.evidence.available,
      } : {}),
    } : {}),
  })

const persistPrivate = Effect.fnUntraced(function* (input: Input, transition: PrivateTransition) {
  const copy = structuredClone(transition)
  const digest = sha256(JSON.stringify(copy))
  const ack = safeData(yield* input.port.persistState(copy, digest))
  return ack?.durable === true && ack.digest === digest && sha256(JSON.stringify(copy)) === digest &&
    nonBearerRef(ack.ref) ? { ...ack } : undefined
})

const privateHold = Effect.fnUntraced(function* (input: Input, binding: PrivateBinding, state: VerificationContinuation.State) {
  const held = state.phase === "held" ? state : VerificationContinuation.reduce(state, { type: "hold", reason: "manual-hold" }).state
  // A refusal before claim is not a dispatched tool. Preserve the private held state without inventing a public
  // tool receipt or altering a previously settled status receipt. A missing ack never authorizes a later action.
  yield* persistPrivate(input, { ...binding, stage: "hold", state: held })
  return false
})

/** An intent is an exclusive insert, never SessionRecovery.tool's null-assistant retry/reopen path. */
const writeIntent = Effect.fnUntraced(function* (input: Input, test: NativeSettledTest,
  state: VerificationContinuation.State, intent: Intent, ack: DurableAck, first: boolean) {
  return yield* input.events.transact(Effect.gen(function* () {
    if (yield* SessionInput.hasPending(input.db, input.session.id, "steer")) return false
    if ((yield* latestInput(input.db, input.session.id)) !== test.inputID) return false
    const attempt = yield* input.db.select().from(SessionExecutionAttemptTable)
      .where(eq(SessionExecutionAttemptTable.id, input.attempt.id)).get().pipe(Effect.orDie)
    if (attempt?.session_id !== input.session.id || attempt.phase !== "dispatching") return false
    const realTest = yield* input.db.select().from(SessionExecutionToolTable).where(and(
      eq(SessionExecutionToolTable.attempt_id, input.attempt.id), eq(SessionExecutionToolTable.call_id, test.callID),
    )).get().pipe(Effect.orDie)
    if (realTest?.assistant_message_id !== test.messageID || realTest.name !== "bash" || realTest.executor !== "orchestra" ||
      realTest.outcome !== "succeeded" || realTest.source !== "runtime") return false
    if (first) {
      // Existing recovery evidence may be free text. Only our own typed records enter this check.
      // No automatic retry/reconciliation of a used plan across attempts, even if a prior read settled.
      if (yield* usedPlan(input.db, input.session.id, intent.binding.planID)) return false
    } else {
      const status = state.status
      if (!status) return false
      const prior = yield* input.db.select({ id: SessionExecutionToolTable.call_id }).from(SessionExecutionToolTable)
        .where(and(eq(SessionExecutionToolTable.attempt_id, input.attempt.id),
          eq(SessionExecutionToolTable.call_id, status.callID), eq(SessionExecutionToolTable.name, nameOf("status")),
          eq(SessionExecutionToolTable.executor, "host"), isNull(SessionExecutionToolTable.assistant_message_id),
          eq(SessionExecutionToolTable.source, "runtime"), eq(SessionExecutionToolTable.outcome, "succeeded"),
          sql`case when json_valid(${SessionExecutionToolTable.evidence}) then
            json_extract(${SessionExecutionToolTable.evidence}, '$.receiptDigest') end = ${sha256(JSON.stringify(status))}`))
        .get().pipe(Effect.orDie)
      if (!prior) return false
    }
    yield* input.db.insert(SessionExecutionToolTable).values({
      attempt_id: input.attempt.id, call_id: intent.callID, name: nameOf(intent.step), executor: "host",
      evidence: journalEvidence(state, intent, input.prepared.record, ack),
    }).run().pipe(Effect.orDie)
    return true
  }))
})

function verifiedEvidence(execution: ReadExecution, receipt: Receipt) {
  const e = receipt.evidence
  // A pre-dispatch refusal or withheld failure need not have evidence; it must not smuggle raw unbound bytes.
  if (e === undefined) return receipt.outcome !== "succeeded" && execution.stdout === undefined && execution.stderr === undefined
  if (typeof e !== "object" || e === null || Array.isArray(e)) return false
  // Retained diagnostic output can be incomplete on failure, never on success. In either case the port must
  // supply the exact inspected, assigned/read-back channels transiently for this check. No raw bytes enter P0.
  return typeof execution.stdout === "string" && typeof execution.stderr === "string" &&
    typeof e.complete === "boolean" && (receipt.outcome !== "succeeded" || e.complete === true) &&
    e.verified === true && e.available === true && nonBearerRef(e.ref) &&
    Buffer.byteLength(execution.stdout, "utf8") === e.stdoutBytes &&
    Buffer.byteLength(execution.stderr, "utf8") === e.stderrBytes &&
    sha256(execution.stdout) === e.stdoutSha256 && sha256(execution.stderr) === e.stderrSha256
}

function matchesIntent(intent: Intent, receipt: Receipt) {
  return receipt.protocol === protocol && receipt.provenance === provenance && receipt.step === intent.step &&
    receipt.attemptID === intent.attemptID && receipt.callID === intent.callID && receipt.inputDigest === intent.inputDigest &&
    receipt.authorityRef === intent.authorityRef && isDeepStrictEqual(receipt.binding, intent.binding) &&
    isDeepStrictEqual(receipt.before, intent.before)
}

/** Only a validated receipt from P0's ledger reaches this boundary. Unknown outcomes stay at their original claim. */
const settleRead = Effect.fnUntraced(function* (
  input: Input, state: VerificationContinuation.State, intent: Intent, receipt: Receipt,
  intentAck: DurableAck, receiptAck: DurableAck,
) {
  if (receipt.outcome !== "succeeded" && receipt.outcome !== "failed" && receipt.outcome !== "refused")
    return yield* Effect.die("Unresolved verification read cannot settle")
  const outcome = receipt.outcome === "succeeded" ? "succeeded" : "failed"
  return yield* input.events.transact(Effect.gen(function* () {
    const row = yield* input.db.select().from(SessionExecutionToolTable).where(and(
      eq(SessionExecutionToolTable.attempt_id, input.attempt.id), eq(SessionExecutionToolTable.call_id, intent.callID),
    )).get().pipe(Effect.orDie)
    if (!row || row.executor !== "host" || row.name !== nameOf(intent.step) || row.assistant_message_id !== null ||
      row.outcome !== "unknown" || row.source !== null) return yield* Effect.die("Verification intent changed before receipt")
    yield* input.db.update(SessionExecutionToolTable).set({
      outcome, source: "runtime", evidence: journalEvidence(state, intent, input.prepared.record, intentAck, receipt, true, receiptAck),
    }).where(and(eq(SessionExecutionToolTable.attempt_id, input.attempt.id),
      eq(SessionExecutionToolTable.call_id, intent.callID), isNull(SessionExecutionToolTable.source))).run().pipe(Effect.orDie)
    // No synthetic owner/system prompt, fabricated assistant, provider step, or automatic decision is published.
  }))
})

/**
 * undefined = ordinary manual path (no admitted routine); false = stop automatic continuation.
 * Even an evidenceReady candidate is durable/manual until there is a genuinely admitted P1b reader and decision path.
 * Only a new P0 transition effect can dispatch, never recovered pending state.
 */
export const afterTest = Effect.fnUntraced(function* (input: Input) {
  const test = yield* observedTest(input)
  if (!test || test.inputID !== input.prepared.request.inputID || test.registration !== input.prepared.request.registration ||
    !(yield* stillCurrent(input, test))) return undefined
  let state = input.prepared.state
  const plan = state.plan
  const settledTest = safeData(yield* input.port.testReceipt({ ...test, state: structuredClone(test.state) },
    { ...input.prepared, state: structuredClone(input.prepared.state), request: { ...input.prepared.request }, record: { ...input.prepared.record } }))
  if (!settledTest) return undefined
  const privateBinding = { parentAttemptID: input.attempt.id, preAdmissionRef: input.prepared.record.ref,
    preAdmissionDigest: input.prepared.record.digest }
  const tested = VerificationContinuation.reduce(state, {
    type: "test-settled", receipt: settledTest.receipt, boundary: settledTest.afterTest,
  })
  if (!tested.accepted || tested.replay || tested.state.phase !== "ready-status" || !tested.state.test ||
    !matchesTest(plan, tested.state.test, test)) {
    // The existing real test receipt remains in the provider journal. If the host proof fails either the P0
    // or canonical D1 checks, retain only a hold of the original admitted state, never the rejected test DTO.
    const reason = tested.state.phase === "held" ? tested.state.reason : "receipt-mismatch"
    yield* privateHold(input, privateBinding, VerificationContinuation.reduce(state, { type: "hold", reason }).state)
    return undefined
  }
  state = tested.state
  const current = stillCurrent(input, test)
  for (const step of ["status", "diff"] as const) {
    if (!(yield* current)) return yield* privateHold(input, privateBinding, state)
    const boundary = safeData(yield* input.port.boundary(structuredClone(plan), step))
    if (!boundary) return yield* privateHold(input, privateBinding, state)
    const planned = VerificationContinuation.reduce(state, {
      type: "plan-read", step, attemptID: "verification_attempt_" + crypto.randomUUID(),
      callID: "verification_" + step + "_" + crypto.randomUUID(), boundary,
    })
    const intent = planned.effect
    if (!planned.accepted || planned.replay || !intent) return yield* privateHold(input, privateBinding, planned.state)
    state = planned.state
    const intentAck = yield* persistPrivate(input, { ...privateBinding, stage: "intent", state, intent })
    // A crash after the private ack but before the claim has no dispatched read. Nothing replays that orphan state.
    if (!intentAck || !(yield* current) || !(yield* writeIntent(input, test, state, intent, intentAck, step === "status")))
      return yield* privateHold(input, privateBinding, state)
    // No default execution implementation. The trusted read port checks its own exact authority and the supplied
    // current-input/registration predicate immediately before its one read. The journal is already durable.
    const execution = safeReadExecution(yield* (step === "status" ? input.port.status(structuredClone(intent), current) : input.port.diff(structuredClone(intent), current)))
    if (!execution?.observation) return yield* privateHold(input, privateBinding, VerificationContinuation.reduce(state, { type: "recover" }).state)
    const receipt: Receipt = { ...execution.observation, receiptRef: receiptRef(input.attempt.id, intent.callID) }
    const after = safeData(yield* input.port.boundary(structuredClone(plan), step))
    const identity = matchesIntent(intent, receipt)
    const evidenceVerified = verifiedEvidence(execution, receipt)
    const eligible = identity && evidenceVerified && after !== undefined &&
      (receipt.outcome === "succeeded" || receipt.outcome === "failed" || receipt.outcome === "refused")
    const attempted = eligible && after ? VerificationContinuation.reduce(state, { type: "read-settled", receipt, boundary: after })
      : VerificationContinuation.reduce(state, { type: "recover" })
    // Only a positively classified, scope-validated read-receipt may settle the runtime claim. A rejected
    // receipt is not authority, even when its own call and attempt IDs match. A real validated observation may
    // still be held by P0 for qualification failure (e.g. a scoped fingerprint changed).
    const accepted = eligible && attempted.accepted && !attempted.replay ? attempted.state.ledger.flatMap((entry) =>
      entry.type === "read-receipt" && entry.receipt.provenance === "host-continuation" &&
        entry.receipt.attemptID === intent.attemptID && entry.receipt.callID === intent.callID &&
        entry.receipt.receiptRef === receipt.receiptRef ? [entry.receipt] : [])[0] : undefined
    // Do not give the private binder the original, rejected DTO, even if identity happened to match.
    // The already committed claim stays unknown; the private held transition contains only the prior typed intent.
    if (!accepted) return yield* privateHold(input, privateBinding, VerificationContinuation.reduce(state, { type: "recover" }).state)
    const settled = attempted
    state = settled.state
    if (state.phase === "await-decision" && state.test && state.status && state.diff) {
      const proof = safeData(yield* input.port.revalidateEvidence(structuredClone(plan), structuredClone(state.candidate),
        structuredClone({ test: state.test, status: state.status, diff: state.diff })))
      const fresh = safeData(yield* input.port.boundary(structuredClone(plan), "diff"))
      state = proof && fresh && (yield* current)
        ? VerificationContinuation.reduce(state, { type: "revalidate-evidence", boundary: fresh, evidence: proof }).state
        : VerificationContinuation.reduce(state, { type: "hold", reason: "incomplete-evidence" }).state
    }
    const receiptAck = yield* persistPrivate(input, { ...privateBinding, stage: "receipt", state, intent, receipt: accepted })
    if (!receiptAck) return false // Leave the claimed operation open for the real recovery hold.
    yield* settleRead(input, state, intent, accepted, intentAck, receiptAck)
    if (!settled.accepted || settled.replay || state.phase === "held") return false
    if (!(yield* current) || (step === "status" && state.phase !== "ready-diff"))
      return yield* privateHold(input, privateBinding, state)
  }
  // No P1b reader/decision admission exists. Even a privately verified candidate stops here.
  return false
}, Effect.catchCauseIf((cause) => !Cause.hasInterrupts(cause), () => Effect.succeed(false)))

type RunnerDependencies = {
  readonly host: { readonly port?: Port }
  readonly db: Db
  readonly events: EventV2.Interface
  readonly store: SessionStore.Interface
  readonly agents: AgentV2.Interface
  readonly tools: ToolRegistry.Interface
  readonly location: Location.Interface
  readonly engineOf: (session: SessionSchema.Info) => Effect.Effect<unknown, unknown>
  readonly currentWorkflow: (sessionID: SessionSchema.ID) => Effect.Effect<unknown, unknown>
}
type RunnerTurn = {
  readonly session: SessionSchema.Info
  readonly attempt: SessionRecovery.Handle
  readonly agent: AgentV2.Selection
  readonly provider: boolean
  readonly hosted: boolean
  readonly workflow: boolean
  readonly scoped: boolean
  readonly terminal: boolean
  readonly browse: boolean
  readonly active: boolean
  readonly offered: readonly { readonly name: string }[]
  readonly materialization?: ToolRegistry.Materialization
  readonly rules: PermissionV2.Ruleset
}

/** Keep eligibility, pre-D1 admission and post-D1 fresh boundary checks together, outside the provider turn itself. */
export function bindRunner(deps: RunnerDependencies) {
  return {
    turn(input: RunnerTurn) {
      const { session, attempt, agent } = input
      const port = deps.host.port
      const eligible = !!port && input.provider && !input.hosted && !input.workflow && !input.scoped && !input.terminal &&
        input.browse && input.active && agent.id === AgentV2.defaultID && agent.info?.native && supportsDiscovery(agent) &&
        !session.parentID && !session.revert
      const registration = eligible && input.offered.some((definition) => definition.name === "bash")
        ? input.materialization?.registrationIdentity("bash") : undefined
      const unavailable = Effect.succeed(undefined)
      return {
        prepare: port && registration
          ? prepare({ port, db: deps.db, session, seatID: agent.id, registration }) : unavailable,
        complete(prepared: Prepared | undefined) {
          if (!port || !registration || !prepared) return unavailable
          return afterTest({
            port, db: deps.db, events: deps.events, store: deps.store, attempt, session, seatID: agent.id, registration, prepared,
            revalidate: Effect.gen(function* () {
              const fresh = yield* deps.store.get(session.id)
              if (!fresh || fresh.parentID || fresh.revert || fresh.projectID !== session.projectID ||
                fresh.agent !== session.agent || !isDeepStrictEqual(fresh.model, session.model) ||
                fresh.location.directory !== deps.location.directory || fresh.location.workspaceID !== deps.location.workspaceID ||
                (yield* deps.store.scope(session.id)) || (yield* deps.engineOf(fresh)) || (yield* deps.currentWorkflow(session.id))) return false
              const selected = yield* deps.agents.select(fresh.agent)
              if (selected.id !== agent.id || !selected.info?.native || selected.info.system !== agent.info?.system ||
                selected.info.steps !== agent.info?.steps || !supportsDiscovery(selected)) return false
              const rules = [...selected.info.permissions.map((rule) => ({ ...rule })), ...(yield* deps.store.permissions(session.id))]
              if (!isDeepStrictEqual(rules, input.rules)) return false
              const current = yield* deps.tools.materialize(rules, { advertisedNames: ["bash"] })
              return current.registrationIdentity("bash") === registration && current.definitions.some((definition) => definition.name === "bash")
            }).pipe(Effect.catch(() => Effect.succeed(false))),
          })
        },
      }
    },
  }
}
