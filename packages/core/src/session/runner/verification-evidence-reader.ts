export * as VerificationEvidenceReader from "./verification-evidence-reader"

import { randomUUID } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { Cause, Effect } from "effect"
import { ToolOutputStore } from "../../tool-output-store"
import { ToolSafetyInspection } from "../../tool-safety-inspection"
import { VerificationContinuation } from "./verification-continuation"
import { count, fields, opaqueRef, safeBinding, sha, sortedPaths } from "./verification-continuation-ingress"
import { VerificationReadPort } from "./verification-read-port"
import { VerificationEvidenceManifest } from "./verification-evidence-manifest"
import { VerificationEvidenceArtifact } from "./verification-evidence-artifact"
import { d1Args, d1Command, maxPageBytes, oracleRef, profile } from "./verification-p1b-contract"
import type {
  CommittedEvidence, D1Attestation, EvidenceReader, EvidenceRequest, OwnerScope, PrivateStore,
} from "./verification-p1b-contract"

type Receipt = VerificationContinuation.TestReceipt | VerificationContinuation.ReadReceipt
type ReadIntent = VerificationContinuation.ReadIntent
type ReadOriginal = { readonly step: VerificationContinuation.ReadStep; readonly outcome: "succeeded" | "failed";
  readonly complete: boolean; readonly stdout: string; readonly stderr: string; readonly changesSha256: string;
  readonly failureReason?: VerificationContinuation.ReadFailureReason }
type Original = { readonly step: "test"; readonly outcome: "succeeded"; readonly complete: true; readonly combined: string } | ReadOriginal

/** Separate live source authorization. A generic credential/policy inspection
 * cannot attest that diagnostic bytes came from the admitted candidate. */
export type DiagnosticProof = {
  readonly phase: "retain" | "revalidate"
  readonly producer: ReadProducer
  readonly receiptRef: string
  readonly original: ReadOriginal
  readonly stdoutSha256: string
  readonly stderrSha256: string
  readonly stdoutBytes: number
  readonly stderrBytes: number
}
type Dependencies = {
  readonly root: string
  readonly managedRoot: string
  readonly store: Pick<ToolOutputStore.Interface, "load" | "retain" | "remove">
  readonly privateStore: Pick<PrivateStore, "current" | "executionCurrent" | "lookupCommittedEvidence">
  /** Host-owned fresh policy and output inspection. This does not grant source authority. */
  readonly inspect: (scope: OwnerScope, original: Original) => Effect.Effect<boolean>
  readonly authorizeDiagnostic?: (scope: OwnerScope, proof: DiagnosticProof) => Effect.Effect<boolean>
  readonly now?: () => number
}
type ReadProducer = {
  readonly step: VerificationContinuation.ReadStep
  readonly attemptID: string
  readonly callID: string
  readonly inputDigest: string
  readonly bindingDigest: string
  readonly beforeDigest: string
  readonly authorityRef: string
}
type TestProducer = {
  readonly step: "test"
  readonly attemptID: string
  readonly callID: string
  readonly messageID: string
  readonly beforeDigest: string
  readonly afterDigest: string
  readonly processRef: string
  readonly runtimeDigest: string
  readonly oracleProofRef: string
  readonly executedTests: number
}
type Producer = TestProducer | ReadProducer
type Manifest = {
  readonly version: "verification-evidence/v2"
  readonly nonce: string
  readonly scope: OwnerScope
  readonly producer: Producer
  readonly namespace: VerificationEvidenceArtifact.Namespace
  readonly artifact: ToolOutputStore.RetainedArtifact
}
const hash = VerificationEvidenceManifest.digest
const small = <T>(value: T) => VerificationContinuation.copyVerificationData(value) as T | undefined
const same = isDeepStrictEqual
const clock = (value: unknown): value is number => typeof value === "number" && count(value)
const proofRef = (value: unknown): value is string => opaqueRef(value) && value.length <= 256
const scopeKeys = ["ownerSession", "inputID", "planID", "parentAttemptID", "leaseID", "imageDigest",
  "epoch", "policyRevision", "accessRevision", "expiresAt"] as const
const maxCombined = 1024 * 1024
const json = (text: string): unknown => {
  try {
    const value: unknown = JSON.parse(text)
    return JSON.stringify(value) === text ? value : undefined
  } catch { return undefined }
}
function scopeOf(value: OwnerScope): OwnerScope | undefined {
  const scope = small(value)
  if (!scope || !fields(scope, scopeKeys) || !sha(scope.imageDigest) ||
      !clock(scope.epoch) || !clock(scope.accessRevision) || !clock(scope.expiresAt) ||
      ![scope.ownerSession, scope.inputID, scope.planID, scope.parentAttemptID, scope.leaseID, scope.policyRevision].every(proofRef)) return
  return Object.freeze(scope)
}
function belongs(binding: VerificationContinuation.PlanBinding, scope: OwnerScope) {
  return binding && safeBinding(binding) &&
    binding.ownerSession === scope.ownerSession && binding.inputID === scope.inputID && binding.planID === scope.planID &&
    binding.leaseID === scope.leaseID && binding.policyRevision === scope.policyRevision
}
const fingerprintHash = (value: VerificationContinuation.WorkspaceFingerprint) =>
  hash(JSON.stringify([value.head, value.indexTree, value.candidateTree, value.pathsSha256, value.changedPaths]))
const bindingHash = (value: VerificationContinuation.PlanBinding) =>
  hash(JSON.stringify(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)))
function readProducer(intent: ReadIntent): ReadProducer {
  return { step: intent.step, attemptID: intent.attemptID, callID: intent.callID, inputDigest: intent.inputDigest,
    authorityRef: intent.authorityRef, bindingDigest: bindingHash(intent.binding), beforeDigest: fingerprintHash(intent.before) }
}
function testProducer(scope: OwnerScope, attestation: D1Attestation): TestProducer {
  return { step: "test", attemptID: scope.parentAttemptID, callID: attestation.callID, messageID: attestation.messageID,
    beforeDigest: fingerprintHash(attestation.before), afterDigest: fingerprintHash(attestation.after),
    processRef: attestation.processRef, runtimeDigest: attestation.runtimeDigest, oracleProofRef: attestation.oracleProofRef,
    executedTests: attestation.executedTests }
}
function decodeChannel(value: unknown, maximum: number): string | undefined {
  if (typeof value !== "string" || value.length > Math.ceil(maximum / 3) * 4) return
  const bytes = Buffer.from(value, "base64")
  if (bytes.length > maximum || bytes.toString("base64") !== value) return
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)
    return Buffer.from(text, "utf8").equals(bytes) ? text : undefined
  } catch { return undefined }
}
function decodeOriginal(text: string, producer: Producer): Original | undefined {
  // Whole artifact is acquired and checked by ToolOutputStore.load. Parse exact
  // canonical envelopes; inspect and hash *decoded* bytes in every channel.
  const value = json(text)
  if (producer.step === "test") {
    const p = fields(value, ["version", "attemptID", "callID", "messageID", "combinedBase64"])
    if (!p || p.version !== "verification-test-original/v1" || p.attemptID !== producer.attemptID ||
        p.callID !== producer.callID || p.messageID !== producer.messageID) return
    const combined = decodeChannel(p.combinedBase64, maxCombined)
    return combined === undefined ? undefined : { step: "test", outcome: "succeeded", complete: true, combined }
  }
  const p = fields(value, ["protocol", "attemptID", "callID", "inputDigest", "outcome", "complete", "changesSha256",
    "stdoutBase64", "stderrBase64"], ["failureReason"])
  if (!p || p.protocol !== VerificationContinuation.protocol || p.attemptID !== producer.attemptID || p.callID !== producer.callID ||
      p.inputDigest !== producer.inputDigest || !sha(p.changesSha256) || typeof p.complete !== "boolean") return
  const stdout = decodeChannel(p.stdoutBase64, VerificationReadPort.maxOutputBytes)
  const stderr = decodeChannel(p.stderrBase64, VerificationReadPort.maxErrorBytes)
  if (stdout === undefined || stderr === undefined) return
  if (p.outcome === "succeeded" && p.complete && p.failureReason === undefined && stderr === "")
    return { step: producer.step, outcome: "succeeded", complete: true, stdout, stderr, changesSha256: p.changesSha256 }
  if (p.outcome === "failed" && (p.failureReason === "process-failed" || p.failureReason === "output-incomplete") &&
      (stdout !== "" || stderr !== ""))
    return { step: producer.step, outcome: "failed", complete: p.complete, failureReason: p.failureReason,
      stdout, stderr, changesSha256: p.changesSha256 }
}
function receiptMatches(scope: OwnerScope, receipt: Receipt, producer: Producer, original: Original) {
  const e = receipt.evidence
  if (receipt.protocol !== VerificationContinuation.protocol || !belongs(receipt.binding, scope) ||
      !proofRef(receipt.receiptRef) || !e || !VerificationEvidenceManifest.validRef(e.ref) || e.verified !== true ||
      e.available !== true || e.complete !== original.complete || receipt.step !== producer.step ||
      receipt.step !== original.step || receipt.outcome !== original.outcome || receipt.attemptID !== producer.attemptID ||
      receipt.callID !== producer.callID || fingerprintHash(receipt.before) !== producer.beforeDigest) return false
  if (receipt.outcome === "succeeded" && (receipt.exit !== 0 || receipt.timeout !== false || receipt.truncated !== false ||
      !receipt.after || fingerprintHash(receipt.after) !== fingerprintHash(receipt.before))) return false
  if (producer.step === "test" && receipt.step === "test" && original.step === "test" && e.channel === "combined") {
    return receipt.attemptID === scope.parentAttemptID && receipt.messageID === producer.messageID &&
      receipt.receiptRef === "provider-request:" + scope.parentAttemptID + ":" + hash(producer.callID) &&
      receipt.after !== undefined && fingerprintHash(receipt.after) === producer.afterDigest &&
      receipt.command === d1Command && same(receipt.args, d1Args) && receipt.provenance === "provider-request" &&
      receipt.executor === "orchestra" && receipt.providerExecuted === false && receipt.tool === "bash" &&
      receipt.singleTool === true && receipt.settlementVerified === true && receipt.oracle.ref === oracleRef &&
      receipt.oracle.proofRef === producer.oracleProofRef && receipt.oracle.verified === true && receipt.oracle.nonzero === true &&
      receipt.oracle.executedTests === producer.executedTests && e.combinedSha256 === hash(original.combined) &&
      e.combinedBytes === Buffer.byteLength(original.combined, "utf8")
  }
  if (producer.step === "test" || receipt.step === "test" || original.step === "test" || e.channel !== "separate") return false
  // The manifest fingerprint is immutable and bound above. A successful
  // observation must additionally corroborate every path in actual retained
  // bytes; no successful receipt may omit or invent semantic evidence fields.
  if (receipt.outcome === "succeeded") {
    const paths = receipt.step === "status" ? VerificationReadPort.statusPaths(Buffer.from(original.stdout, "utf8"))
      : VerificationReadPort.diffPaths(Buffer.from(original.stdout, "utf8"))
    if (!paths || paths.length === 0 || !sortedPaths(paths) || !same(receipt.observedChangedPaths, paths) ||
        !same(paths, receipt.before.changedPaths)) return false
    if (receipt.step === "diff" && (receipt.candidateTree !== receipt.before.candidateTree ||
        receipt.fullDiffSha256 !== e.stdoutSha256 || receipt.fullDiffSha256 !== hash(original.stdout))) return false
  } else if (receipt.observedChangedPaths !== undefined) return false
  if ((receipt.step === "status" || receipt.outcome !== "succeeded") &&
      (receipt.candidateTree !== undefined || receipt.fullDiffSha256 !== undefined)) return false
  return receipt.provenance === "host-continuation" && receipt.inputDigest === producer.inputDigest &&
    receipt.receiptRef === "verification:v1:" + scope.parentAttemptID + ":" + producer.callID &&
    receipt.authorityRef === producer.authorityRef && bindingHash(receipt.binding) === producer.bindingDigest &&
    receipt.failureReason === original.failureReason &&
    e.stdoutSha256 === hash(original.stdout) && e.stdoutBytes === Buffer.byteLength(original.stdout, "utf8") &&
    e.stderrSha256 === hash(original.stderr) && e.stderrBytes === Buffer.byteLength(original.stderr, "utf8")
}

// Never catch an interruption as a successful verification or usable ref.
const guarded = <A>(effect: Effect.Effect<A>) =>
  effect.pipe(Effect.catchCauseIf((cause) => !Cause.hasInterrupts(cause),
    () => Effect.succeed(undefined)))

/** No service, registration, or permission grant is installed by default. Every
 * method requires a genuine host-owned scope and fresh authority; a stored hash
 * or possession of a ref/path is never a grant. Content is returned only from
 * the active committed receipt, not from the staging interface. */
export function make(deps: Dependencies): EvidenceReader {
  const manifests = VerificationEvidenceManifest.make(deps.root)
  const originals = VerificationEvidenceArtifact.make(deps.managedRoot)
  const live = (scope: OwnerScope) => Effect.gen(function* () {
    const now = (deps.now ?? Date.now)()
    if (!clock(now) || now >= scope.expiresAt) return false
    return (yield* deps.privateStore.current(scope)) === true && (deps.now ?? Date.now)() < scope.expiresAt
  })
  const stageLive = (scope: OwnerScope) => Effect.gen(function* () {
    return (yield* live(scope)) && (yield* deps.privateStore.executionCurrent(scope)) === true && (yield* live(scope))
  })
  const inspect = (scope: OwnerScope, original: Original) => Effect.gen(function* () {
    if (!(yield* live(scope))) return false
    const safe = yield* ToolSafetyInspection.inspect(original).pipe(Effect.map(() => true), Effect.catch(() => Effect.succeed(false)))
    return safe && (yield* deps.inspect(scope, Object.freeze(original))) === true && (yield* live(scope))
  })
  const diagnostic = (scope: OwnerScope, producer: ReadProducer, original: ReadOriginal, phase: DiagnosticProof["phase"]) =>
    Effect.gen(function* () {
      if (original.outcome === "succeeded") return true
      const authorize = deps.authorizeDiagnostic
      if (!authorize || !(yield* live(scope))) return false
      const proof: DiagnosticProof = Object.freeze({ phase, producer: Object.freeze(producer), original: Object.freeze(original),
        receiptRef: "verification:v1:" + scope.parentAttemptID + ":" + producer.callID,
        stdoutSha256: hash(original.stdout), stderrSha256: hash(original.stderr),
        stdoutBytes: Buffer.byteLength(original.stdout, "utf8"), stderrBytes: Buffer.byteLength(original.stderr, "utf8") })
      return (yield* authorize(scope, proof)) === true && (yield* live(scope))
    })
  const bind = (scope: OwnerScope, namespace: VerificationEvidenceArtifact.Namespace, producer: Producer,
    artifact: ToolOutputStore.RetainedArtifact) => Effect.gen(function* () {
      if (!(yield* stageLive(scope)) || !same(namespace, yield* originals.namespace)) return
      const manifest: Manifest = { version: "verification-evidence/v2", nonce: randomUUID(), scope, producer, namespace, artifact }
      return yield* manifests.persist(JSON.stringify(manifest))
    })
  const retainTest: EvidenceReader["retainTest"] = (owner, value, combined) => guarded(Effect.gen(function* () {
    const scope = scopeOf(owner)
    const attestation = small(value)
    if (!scope || !attestation || !same(scope, attestation.scope) || attestation.profile !== profile ||
        !proofRef(attestation.callID) || !proofRef(attestation.messageID) || !proofRef(attestation.processRef) ||
        !sha(attestation.runtimeDigest) || attestation.executable !== "/usr/bin/python3" ||
        !same(attestation.argv, ["-m", "unittest", ...d1Args]) || attestation.nonInteractive !== true ||
        attestation.joined !== true || attestation.isolated !== true || attestation.exit !== 0 || attestation.oracleRef !== oracleRef ||
        !proofRef(attestation.oracleProofRef) || !clock(attestation.executedTests) || attestation.executedTests === 0 ||
        !Array.isArray(attestation.testIDs) || attestation.testIDs.length !== attestation.executedTests ||
        !attestation.testIDs.every(proofRef) || new Set(attestation.testIDs).size !== attestation.executedTests ||
        !same(attestation.before, attestation.after) || !VerificationReadPort.boundedUtf8(combined, maxCombined) ||
        attestation.capturedSha256 !== hash(combined) || attestation.capturedBytes !== Buffer.byteLength(combined, "utf8")) return
    const original: Original = { step: "test", outcome: "succeeded", complete: true, combined }
    if (!(yield* stageLive(scope)) || !(yield* inspect(scope, original))) return
    const namespace = yield* originals.namespace
    if (!namespace) return
    const producer = testProducer(scope, attestation)
    const text = JSON.stringify({ version: "verification-test-original/v1", attemptID: producer.attemptID,
      callID: producer.callID, messageID: producer.messageID, combinedBase64: Buffer.from(combined, "utf8").toString("base64") })
    const retention: ToolOutputStore.Retention = {}
    let committed = false
    return yield* Effect.uninterruptibleMask((restore) => Effect.gen(function* () {
      const artifact = yield* restore(deps.store.retain(text, retention))
      if ((yield* restore(originals.load(namespace, artifact))) !== text || !(yield* restore(inspect(scope, original)))) return
      const ref = yield* bind(scope, namespace, producer, artifact)
      if (!ref) return
      committed = true
      if (!(yield* stageLive(scope)) || !same(namespace, yield* originals.namespace)) return
      return { ref, channel: "combined" as const, combinedSha256: hash(combined), combinedBytes: Buffer.byteLength(combined, "utf8"),
        complete: true, verified: true, available: true }
    }).pipe(Effect.catch(() => Effect.succeed(undefined)), Effect.ensuring(Effect.suspend(() =>
      !committed && retention.artifact ? deps.store.remove(retention.artifact).pipe(Effect.ignore) : Effect.void))))
  }))
  const retainRead: EvidenceReader["retainRead"] = (owner, input) => guarded(Effect.gen(function* () {
    const scope = scopeOf(owner)
    if (!scope || !(yield* stageLive(scope))) return
    const namespace = yield* originals.namespace
    if (!namespace) return
    // The P1 port snapshots and validates intent, per-path proof, stream bounds,
    // supported syntax and diagnostic qualification before this binder can run.
    const capture = (value: VerificationReadPort.RetainInput): ReadOriginal => ({
      step: value.intent.step, outcome: value.outcome, complete: value.complete,
      stdout: value.stdout, stderr: value.stderr, changesSha256: hash(JSON.stringify(value.changes)),
      ...(value.failureReason ? { failureReason: value.failureReason } : {}),
    })
    const check: VerificationReadPort.Lease["inspectOutput"] = (value) =>
      Effect.gen(function* () {
        if (!belongs(value.intent.binding, scope) || !(yield* stageLive(scope))) return false
        return (yield* inspect(scope, capture(value))) && (yield* stageLive(scope))
      })
    const authorizeDiagnostic: VerificationReadPort.Lease["authorizeDiagnostic"] = (value) =>
      Effect.gen(function* () {
        if (!belongs(value.intent.binding, scope) || !(yield* stageLive(scope))) return false
        return (yield* diagnostic(scope, readProducer(value.intent), capture(value), "retain")) && (yield* stageLive(scope))
      })
    const retained = yield* VerificationReadPort.retainWithOutputStore({
      retain: deps.store.retain, remove: deps.store.remove,
      load: (artifact) => Effect.gen(function* () {
        const result = yield* originals.load(namespace, artifact)
        if (result === undefined) return yield* new ToolOutputStore.StorageError({ operation: "verify",
          cause: new Error("Unavailable retained original") })
        return result
      }),
    }, check, (intent, artifact) => belongs(intent.binding, scope)
      ? bind(scope, namespace, readProducer(intent), artifact) : Effect.succeed(undefined), authorizeDiagnostic)(input)
    return retained && (yield* stageLive(scope)) && same(namespace, yield* originals.namespace) ? retained : undefined
  }))

  const acquire = (scope: OwnerScope, receipt: Receipt) => Effect.gen(function* () {
    if (!(yield* live(scope)) || !receipt.evidence || !VerificationEvidenceManifest.validRef(receipt.evidence.ref)) return
    const text = yield* manifests.load(receipt.evidence.ref)
    if (!text) return
    const data = fields(json(text), ["version", "nonce", "scope", "producer", "namespace", "artifact"])
    if (!data || data.version !== "verification-evidence/v2" || !proofRef(data.nonce) || !same(data.scope, scope)) return
    const producer = data.producer as Producer
    const namespace = fields(data.namespace, ["dev", "ino"])
    if (!namespace || typeof namespace.dev !== "string" || typeof namespace.ino !== "string" ||
        !same(namespace, yield* originals.namespace)) return
    const artifact = fields(data.artifact, ["path", "digest", "bytes", "length"])
    if (!producer || !artifact || typeof artifact.path !== "string" || !sha(artifact.digest) ||
        !clock(artifact.bytes) || artifact.bytes > ToolOutputStore.MAX_RETAINED_BYTES || !clock(artifact.length)) return
    const payload = yield* originals.load(namespace as VerificationEvidenceArtifact.Namespace, artifact as unknown as ToolOutputStore.RetainedArtifact)
    if (payload === undefined || Buffer.byteLength(payload, "utf8") !== artifact.bytes ||
        payload.length !== artifact.length || hash(payload) !== artifact.digest) return
    const original = decodeOriginal(payload, producer)
    if (!original || !receiptMatches(scope, receipt, producer, original) || !(yield* inspect(scope, original))) return
    if (original.step !== "test" && original.outcome === "failed" &&
        (producer.step === "test" || !(yield* diagnostic(scope, producer, original, "revalidate")))) return
    if (!same(namespace, yield* originals.namespace) || !(yield* live(scope))) return
    return original
  })
  const verifyRetained: EvidenceReader["verifyRetained"] = (owner, value) => guarded(Effect.gen(function* () {
    const scope = scopeOf(owner)
    const receipt = small(value)
    return !!(scope && receipt && (yield* acquire(scope, receipt)))
  })).pipe(Effect.map((result) => result === true))

  const read: EvidenceReader["read"] = (owner, value) => guarded(Effect.gen(function* () {
    const scope = scopeOf(owner)
    const request = small(value)
    if (!scope || !request || !fields(request, ["step", "stream", "offset", "limit"]) ||
        !["test", "status", "diff"].includes(request.step) ||
        !(request.step === "test" ? request.stream === "combined" : request.stream === "stdout" || request.stream === "stderr") ||
        !clock(request.offset) || !clock(request.limit) || request.limit < 1 || request.limit > maxPageBytes ||
        !(yield* live(scope))) return
    const committed = small(yield* deps.privateStore.lookupCommittedEvidence(scope, request.step))
    if (!validCommit(scope, request, committed)) return
    const original = yield* acquire(scope, committed.receipt)
    // The frozen D2 interface selects candidate evidence only; failed even if
    // completely retained, partial, held and unknown evidence are never pages.
    if (!original || original.outcome !== "succeeded" || !original.complete) return
    const content = original.step === "test" ? original.combined : request.stream === "stdout" ? original.stdout : original.stderr
    const bytes = Buffer.from(content, "utf8")
    if (request.offset > bytes.length) return
    const page = bytes.subarray(request.offset, request.offset + request.limit)
    const end = request.offset + page.length
    // Recheck the same authenticated receipt and current access after full
    // acquisition, including when a concurrent revoke or replacement occurred.
    const fresh = small(yield* deps.privateStore.lookupCommittedEvidence(scope, request.step))
    if (!same(fresh, committed) || !(yield* live(scope))) return
    return { step: request.step, stream: request.stream, receiptRef: committed.receipt.receiptRef,
      evidenceRef: committed.receipt.evidence!.ref, offset: request.offset, bytes: page.length, totalBytes: bytes.length,
      sha256: hash(bytes), base64: page.toString("base64"), ...(end < bytes.length ? { nextOffset: end } : {}), complete: true }
  }))
  return { retainTest, retainRead, verifyRetained, read }
}

function validCommit(scope: OwnerScope, request: EvidenceRequest, value: CommittedEvidence | undefined): value is CommittedEvidence {
  return !!value && !!fields(value, ["scope", "receipt", "receiptDigest"]) && same(scope, value.scope) &&
    !!value.receipt && value.receipt.step === request.step && value.receipt.outcome === "succeeded" &&
    value.receiptDigest === hash(JSON.stringify(value.receipt))
}
