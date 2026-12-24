// This service is host-only. Do not install it in the default runner. All operations require
// the protected owner's live current check; enrollment records are not bearer capabilities.
import { Effect, Exit } from "effect"
import { isDeepStrictEqual, types } from "node:util"
import { CrossSpawnSpawner } from "../../cross-spawn-spawner"
import { AppProcessError } from "../../process"
import { VerificationReadPort } from "./verification-read-port"
import { safeBinding, safeFingerprint, bindingOf, fingerprintOf, opaqueRef, snapshotData, fields } from "./verification-continuation-ingress"
import * as Contract from "./verification-p1b-contract"
import { VerificationContinuation as P0 } from "./verification-continuation"
import type { VerificationHost as P1 } from "./verification-host"
import { materialize, sha256, type Materialization } from "./verification-custody-image"
import { launcher, normalizePins, checkPins, gitArgs, type Pins, type Run, type DiagnosticSink, type DiagnosticPhase } from "./verification-custody-launcher"

export const disabled: Contract.CustodyRuntime = {
  available: Effect.succeed(false),
  seal: () => Effect.succeed(undefined),
  verifyImage: () => Effect.succeed(false),
  verifyIssuedD1: () => Effect.succeed(false),
  withReadLease: () => Effect.succeed(undefined),
  executeD1: () => Effect.succeed({ type: "refused" }),
}
type Entry = {
  readonly materialized: Materialization
  busy: boolean
  poisoned: boolean
  scopeKey?: string
  binding?: P0.PlanBinding
  enrollment?: Contract.Enrollment
  d1Used: boolean
  d1Verified: boolean
  readonly attempts: Set<string>
  readonly readSteps: Set<"status" | "diff">
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const bindingMatches = (a: P0.PlanBinding, b: P0.PlanBinding) => {
  const parsed = bindingOf(a), other = bindingOf(b)
  return !!parsed && !!other && safeBinding(parsed) && safeBinding(other) &&
    (Object.keys(parsed) as Array<keyof P0.PlanBinding>).every((key) => parsed[key] === other[key])
}
const fingerprintMatches = (a: P0.WorkspaceFingerprint, b: P0.WorkspaceFingerprint) => {
  const parsed = fingerprintOf(a), other = fingerprintOf(b)
  return !!parsed && !!other && safeFingerprint(parsed) && safeFingerprint(other) &&
    parsed.head === other.head && parsed.indexTree === other.indexTree && parsed.candidateTree === other.candidateTree &&
    parsed.pathsSha256 === other.pathsSha256 && same(parsed.changedPaths, other.changedPaths)
}
const normalizedEnrollment = (input: unknown): Contract.Enrollment | undefined => {
  try {
    const candidate = fields(snapshotData(input), ["profile", "binding", "imageDigest", "fingerprint", "epoch", "accessRevision", "expiresAt"]) as Contract.Enrollment | undefined
    if (!candidate ||
        candidate.profile !== Contract.profile || typeof candidate.imageDigest !== "string" || !/^[a-f0-9]{64}$/.test(candidate.imageDigest) ||
        !Number.isSafeInteger(candidate.epoch) || candidate.epoch < 0 ||
        !Number.isSafeInteger(candidate.accessRevision) || candidate.accessRevision < 0 ||
        !Number.isSafeInteger(candidate.expiresAt) || candidate.expiresAt <= Date.now()) return
    const binding = bindingOf(candidate.binding), fingerprint = fingerprintOf(candidate.fingerprint)
    if (!binding || !safeBinding(binding) || !fingerprint || !safeFingerprint(fingerprint)) return
    return Object.freeze({ profile: Contract.profile, binding: Object.freeze({ ...binding }), imageDigest: candidate.imageDigest,
      fingerprint: Object.freeze({ ...fingerprint, changedPaths: Object.freeze([...fingerprint.changedPaths]) }),
      epoch: candidate.epoch, accessRevision: candidate.accessRevision, expiresAt: candidate.expiresAt })
  } catch { return undefined }
}
const bindEnrollment = (entry: Entry, enrollment: Contract.Enrollment, image: Contract.SealedImage) => {
  if (entry.poisoned || entry.materialized.image !== image || enrollment.imageDigest !== image.imageDigest ||
      !fingerprintMatches(enrollment.fingerprint, image.fingerprint) ||
      (entry.enrollment && !isDeepStrictEqual(entry.enrollment, enrollment)) ||
      (entry.binding && !bindingMatches(entry.binding, enrollment.binding))) return false
  entry.enrollment = enrollment
  entry.binding = enrollment.binding
  return true
}
const freezeData = <T>(value: T): T => {
  if (value && typeof value === "object") {
    for (const nested of Object.values(value)) freezeData(nested)
    Object.freeze(value)
  }
  return value
}
const validOwner = (scope: Contract.OwnerScope, enrollment: Contract.Enrollment, image: Contract.SealedImage) =>
  enrollment.profile === Contract.profile && scope.planID === enrollment.binding.planID &&
  scope.ownerSession === enrollment.binding.ownerSession && scope.inputID === enrollment.binding.inputID &&
  scope.leaseID === enrollment.binding.leaseID && scope.policyRevision === enrollment.binding.policyRevision &&
  scope.imageDigest === enrollment.imageDigest && scope.imageDigest === image.imageDigest &&
  scope.epoch === enrollment.epoch && scope.accessRevision === enrollment.accessRevision &&
  scope.expiresAt === enrollment.expiresAt && Number.isSafeInteger(scope.expiresAt) && scope.expiresAt > Date.now() &&
  Number.isSafeInteger(scope.epoch) && scope.epoch >= 0 && Number.isSafeInteger(scope.accessRevision) && scope.accessRevision >= 0 &&
  opaqueRef(scope.parentAttemptID) && opaqueRef(scope.ownerSession) && opaqueRef(scope.inputID) &&
  opaqueRef(scope.planID) && opaqueRef(scope.leaseID) && opaqueRef(scope.policyRevision) &&
  safeBinding(enrollment.binding) && fingerprintMatches(enrollment.fingerprint, image.fingerprint)
const scopeKey = (scope: Contract.OwnerScope) => JSON.stringify([
  scope.ownerSession, scope.inputID, scope.planID, scope.parentAttemptID, scope.leaseID,
  scope.imageDigest, scope.epoch, scope.policyRevision, scope.accessRevision, scope.expiresAt,
])
const normalizedScope = (input: unknown): Contract.OwnerScope | undefined => {
  try {
    const scope = fields(snapshotData(input), ["ownerSession", "inputID", "planID", "parentAttemptID", "leaseID",
      "imageDigest", "epoch", "policyRevision", "accessRevision", "expiresAt"]) as Contract.OwnerScope | undefined
    if (!scope || !opaqueRef(scope.ownerSession) || !opaqueRef(scope.inputID) || !opaqueRef(scope.planID) ||
        !opaqueRef(scope.parentAttemptID) || !opaqueRef(scope.leaseID) || !opaqueRef(scope.policyRevision) ||
        typeof scope.imageDigest !== "string" || !/^[a-f0-9]{64}$/.test(scope.imageDigest) ||
        !Number.isSafeInteger(scope.epoch) || scope.epoch < 0 ||
        !Number.isSafeInteger(scope.accessRevision) || scope.accessRevision < 0 ||
        !Number.isSafeInteger(scope.expiresAt) || scope.expiresAt <= Date.now()) return
    return freezeData(scope)
  } catch { return undefined }
}
const normalizedIntent = (input: unknown): P0.ReadIntent | undefined => {
  try {
    const intent = fields(snapshotData(input), ["protocol", "binding", "step", "attemptID", "callID", "authorityRef",
      "inputDigest", "before", "paths", "provenance"]) as P0.ReadIntent | undefined
    if (!intent || !opaqueRef(intent.attemptID) || !opaqueRef(intent.callID) || !opaqueRef(intent.authorityRef) ||
        intent.protocol !== "candidate-verification/v1" || intent.provenance !== "host-continuation" ||
        (intent.step !== "status" && intent.step !== "diff")) return
    const digest = P0.tryReadInputDigest(intent)
    if (!digest || digest !== intent.inputDigest) return
    return freezeData(intent)
  } catch { return undefined }
}
type RequestFacts = Omit<Contract.D1Request, "registration">
const normalizedRequest = (input: unknown, registration: object): RequestFacts | undefined => {
  try {
    if (!input || typeof input !== "object" || types.isProxy(input) || ![Object.prototype, null].includes(Object.getPrototypeOf(input))) return
    const ds = Object.getOwnPropertyDescriptors(input)
    const keys = ["registration", "parentAttemptID", "messageID", "callID", "command", "args"] as const
    if (Reflect.ownKeys(ds).length !== keys.length || keys.some((key) => !Object.hasOwn(ds, key) ||
        !Object.hasOwn(ds[key]!, "value") || !ds[key]!.enumerable) || ds.registration!.value !== registration) return
    // Registration is an opaque canonical identity. Do not clone/serialize it; only copy the non-capability DTO.
    const facts = snapshotData(Object.fromEntries(keys.filter((key) => key !== "registration").map((key) => [key, ds[key]!.value]))) as RequestFacts
    if (!opaqueRef(facts.parentAttemptID) || !opaqueRef(facts.messageID) || !opaqueRef(facts.callID) ||
        facts.command !== Contract.d1Command || !isDeepStrictEqual(facts.args, Contract.d1Args)) return
    return freezeData(facts)
  } catch { return undefined }
}

// This witness snapshots the actual joined read before handing mutable Buffer views to a callback.
// Neither capture count alone nor a callback's self-generated digest is proof.
type ReadWitness = {
  readonly exit: number
  readonly stdout: Buffer
  readonly stderr: Buffer
}
export const readMatches = (value: P1.ReadExecution, intent: P0.ReadIntent, image: Contract.SealedImage, actual: ReadWitness) => {
  try {
    if (!value || typeof value !== "object" || types.isProxy(value) ||
        ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return false
    const fields = Object.getOwnPropertyDescriptors(value)
    if (Reflect.ownKeys(fields).some((key) => typeof key !== "string" ||
        !["observation", "stdout", "stderr"].includes(key) || !Object.hasOwn(fields[key]!, "value") || !fields[key]!.enumerable)) return false
    const obs = snapshotData(fields.observation?.value) as P1.ReadExecution["observation"] | undefined
    if (!obs || obs.protocol !== intent.protocol || obs.provenance !== intent.provenance || obs.step !== intent.step ||
        obs.attemptID !== intent.attemptID || obs.callID !== intent.callID || obs.authorityRef !== intent.authorityRef ||
        obs.inputDigest !== intent.inputDigest || !bindingMatches(obs.binding, intent.binding) ||
        !fingerprintMatches(obs.before, image.fingerprint) || !obs.after || !fingerprintMatches(obs.after, image.fingerprint) ||
        obs.exit !== actual.exit || obs.timeout !== false || obs.truncated !== false) return false
    const stdout: unknown = fields.stdout?.value, stderr: unknown = fields.stderr?.value
    const evidence = obs.evidence
    const bytesMatch = () => typeof stdout === "string" && typeof stderr === "string" &&
      stdout.length <= VerificationReadPort.maxOutputBytes && stderr.length <= VerificationReadPort.maxErrorBytes &&
      VerificationReadPort.boundedUtf8(stdout, VerificationReadPort.maxOutputBytes) &&
      VerificationReadPort.boundedUtf8(stderr, VerificationReadPort.maxErrorBytes) &&
      Buffer.from(stdout, "utf8").equals(actual.stdout) && Buffer.from(stderr, "utf8").equals(actual.stderr)
    const evidenceMatches = () => evidence !== undefined && evidence.channel === "separate" &&
      opaqueRef(evidence.ref) && evidence.complete === true && evidence.available === true && evidence.verified === true &&
      evidence.stdoutBytes === actual.stdout.length && evidence.stderrBytes === actual.stderr.length &&
      evidence.stdoutSha256 === sha256(actual.stdout) && evidence.stderrSha256 === sha256(actual.stderr)
    if (obs.outcome === "succeeded") {
      return obs.failureReason === undefined && actual.exit === 0 && actual.stderr.length === 0 &&
        same(obs.observedChangedPaths, image.fingerprint.changedPaths) && bytesMatch() && evidenceMatches() &&
        (intent.step === "diff" ? obs.candidateTree === image.fingerprint.candidateTree && obs.fullDiffSha256 === sha256(actual.stdout)
          : obs.candidateTree === undefined && obs.fullDiffSha256 === undefined)
    }
    // A real joined read followed by a known policy/interpretation/retention failure remains non-successful.
    // No invented candidate metadata, diagnostic bytes or evidence may accompany a withheld outcome.
    if (obs.observedChangedPaths !== undefined || obs.candidateTree !== undefined || obs.fullDiffSha256 !== undefined) return false
    if (obs.outcome === "failed" && obs.failureReason === "unsupported-evidence")
      return evidence === undefined && stdout === undefined && stderr === undefined
    if (obs.outcome === "failed" && obs.failureReason === "output-withheld" ||
        obs.outcome === "refused" && obs.failureReason === "output-withheld" ||
        obs.outcome === "ambiguous" && obs.failureReason === "retention-unavailable" ||
        obs.outcome === "ambiguous" && obs.failureReason === "stale-boundary")
      return evidence === undefined && stdout === undefined && stderr === undefined
    // An actual non-zero read exit with independently exact, authorized diagnostics is not a candidate receipt.
    return obs.outcome === "failed" && obs.failureReason === "process-failed" && actual.exit !== 0 &&
      (evidence === undefined ? stdout === undefined && stderr === undefined : bytesMatch() && evidenceMatches())
  } catch { return false }
}

/** A status capture is evidence only on actual complete zero-exit Git, never on settled known failure.
 * The predicate is not custody by itself; callers must supply the verified launcher result. */
export const statusMatches = (run: Run | undefined, image: Contract.SealedImage) => !!run &&
  run.result.exitCode === 0 && run.result.stdoutTruncated === false && run.result.stderrTruncated === false &&
  run.result.output === undefined && run.result.outputTruncated !== true && !run.result.stderr.length &&
  same(VerificationReadPort.statusPaths(run.result.stdout), image.fingerprint.changedPaths)

export const make = (options: { readonly pins: Pins; readonly registration: object; readonly onDiagnostic?: DiagnosticSink }) =>
  Effect.gen(function* () {
    const sink = options.onDiagnostic
    const report = (phase: DiagnosticPhase) => { try { sink?.(phase) } catch { /* private diagnostics cannot grant authority */ } }
    const pins = normalizePins(options.pins)
    if (!pins || !checkPins(pins)) { report("runtime-pin"); return disabled }
    // Explicit strict backend, never global flag/fallback; no PTY or adoption.
    const built = yield* CrossSpawnSpawner.makeWith("strict").pipe(Effect.exit)
    if (!Exit.isSuccess(built) || !CrossSpawnSpawner.usesOmni(built.value)) { report("spawn-or-timeout"); return disabled }
    const spawner = built.value
    const registration = options.registration
    const launch = launcher(spawner, pins, report)
    const images = new WeakMap<Contract.SealedImage, Entry>()
    const digests = new Set<string>()
    // At most one issuance per sealed image and at most 64 sealed digests. Never reconstructed from a DTO or on reopen.
    const issued = new Map<string, { readonly entry: Entry; readonly attestation: Contract.D1Attestation }>()
    const acquire = (scope: Contract.OwnerScope, enrollment: Contract.Enrollment, image: Contract.SealedImage) => {
      const entry = images.get(image)
      const normalized = normalizedEnrollment(enrollment)
      if (!entry || !normalized || entry.busy || entry.poisoned || !validOwner(scope, normalized, image)) return
      const key = scopeKey(scope)
      if ((entry.scopeKey && entry.scopeKey !== key) || !bindEnrollment(entry, normalized, image)) return
      entry.scopeKey = key
      entry.busy = true
      return entry
    }
    const admitted = (scope: Contract.OwnerScope, current: Effect.Effect<boolean>) =>
      current.pipe(Effect.map((yes) => yes === true && scope.expiresAt > Date.now()))
    const run = (entry: Entry, scope: Contract.OwnerScope, current: Effect.Effect<boolean>, operation: "status" | "diff" | "test") => {
      const valid = admitted(scope, current)
      const monitor: Effect.Effect<undefined> = Effect.suspend(() =>
        valid.pipe(Effect.flatMap((yes) => yes ? Effect.sleep("25 millis").pipe(Effect.andThen(monitor)) : Effect.succeed(undefined))))
      let joined = false
      return Effect.gen(function* () {
        if (!(yield* valid)) return
        const actual = yield* Effect.raceFirst(launch(entry.materialized, operation, scope.ownerSession), monitor)
        if (!actual || !(yield* valid)) return
        joined = true
        return actual
      }).pipe(Effect.ensuring(Effect.sync(() => {
        // An uncertain process end poisons this lease, no new effects even after caller recovery.
        if (!joined) entry.poisoned = true
      })))
    }
    const runtime: Contract.CustodyRuntime = {
      available: Effect.sync(() => !!checkPins(pins)),
      verifyImage: (enrollment, image) => Effect.sync(() => {
        const entry = images.get(image)
        const normalized = normalizedEnrollment(enrollment)
        // This checks only protected custody identity; B1 supplies owner authorization separately.
        return !!entry && !!normalized && bindEnrollment(entry, normalized, image)
      }),
      verifyIssuedD1: (attestation) => Effect.sync(() => {
        try {
          const copy = snapshotData(attestation) as Contract.D1Attestation | undefined
          if (!copy || typeof copy !== "object" || !opaqueRef(copy.processRef)) return false
          const proof = issued.get(copy.processRef)
          if (!proof || proof.entry.poisoned || !proof.entry.d1Verified || !proof.entry.enrollment ||
              proof.entry.enrollment.expiresAt <= Date.now() ||
              proof.entry.scopeKey !== scopeKey(proof.attestation.scope) ||
              proof.entry.materialized.image.imageDigest !== proof.attestation.scope.imageDigest) return false
          // Exact copies of real issued data are valid; unrelated or mutated caller values are not.
          // This is issuance, not authorization: B1 must also verify protected current owner scope and B2 evidence.
          return isDeepStrictEqual(copy, proof.attestation)
        } catch { return false }
      }),
      seal: (input) => Effect.gen(function* () {
        if (!checkPins(pins)) { report("runtime-pin"); return }
        if (digests.size >= 64) { report("image-admission"); return }
        const result = materialize(input)
        if (!result) { report("image-admission"); return }
        if (digests.has(result.image.imageDigest)) { report("image-duplicate"); return }
        digests.add(result.image.imageDigest)
        // A real immutable candidate, actual Git status and namespace evidence are prerequisites for enrollment.
        const ready = yield* launch(result, "status", "custody-enrollment")
        if (!ready) return
        if (!statusMatches(ready, result.image)) { report("git-status"); return }
        images.set(result.image, { materialized: result, busy: false, poisoned: false, d1Used: false, d1Verified: false, attempts: new Set(), readSteps: new Set() })
        return result.image
      }),
      executeD1: (scopeValue, enrollmentValue, image, requestValue, current) => Effect.suspend((): Effect.Effect<Contract.D1Execution> => {
        // Snapshot before any caller effect/yield. The receipt and all process actions use only the owned version.
        const owner = normalizedScope(scopeValue)
        const enrollment = normalizedEnrollment(enrollmentValue)
        const request = normalizedRequest(requestValue, registration)
        if (!owner || !enrollment || !request || !images.has(image) || request.parentAttemptID !== owner.parentAttemptID ||
            !validOwner(owner, enrollment, image)) return Effect.succeed({ type: "refused" } as const)
        return Effect.gen(function* () {
          if (!(yield* admitted(owner, current))) return { type: "refused" } as const
          const messageID = request.messageID, callID = request.callID
          const e = acquire(owner, enrollment, image)
          if (!e) return { type: "refused" } as const
          let finished = false
          return yield* Effect.gen(function* () {
            if (e.d1Used) { finished = true; return { type: "refused" } as const }
            e.d1Used = true
            const pre = yield* run(e, owner, current, "status")
            if (!statusMatches(pre, image)) return { type: "unknown" } as const
            const actual = yield* run(e, owner, current, "test")
            if (!actual?.report || actual.result.stdout.length > 1024 * 1024) return { type: "unknown" } as const
            const bytes = actual.result.stdout
            const output = bytes.toString("utf8")
            if (!Buffer.from(output).equals(bytes)) return { type: "unknown" } as const
            const post = yield* run(e, owner, current, "status")
            if (!statusMatches(post, image) || !(yield* admitted(owner, current))) return { type: "unknown" } as const
            finished = true
            const canonical = { output, exit: actual.result.exitCode, truncated: false }
            if (!actual.report.success) return { type: "settled", output: canonical } as const
            e.d1Verified = true
            const attestation: Contract.D1Attestation = {
              profile: Contract.profile, scope: owner, messageID, callID,
              processRef: actual.processRef, executable: "/usr/bin/python3", argv: ["-m", "unittest", "orchestra_candidate_json"],
              runtimeDigest: actual.runtimeDigest, nonInteractive: true, joined: true, isolated: true, exit: 0,
              capturedSha256: sha256(bytes), capturedBytes: bytes.length, oracleRef: Contract.oracleRef,
              oracleProofRef: "oracle:" + sha256(JSON.stringify([actual.processRef, actual.report.tests, image.imageDigest, actual.runtimeDigest])),
              executedTests: actual.report.executed, testIDs: actual.report.tests, before: image.fingerprint, after: image.fingerprint,
            }
            const stored = freezeData(snapshotData(attestation) as Contract.D1Attestation)
            issued.set(attestation.processRef, { entry: e, attestation: stored })
            return { type: "settled", output: canonical, attestation } as const
          }).pipe(Effect.ensuring(Effect.sync(() => { e.busy = false; if (!finished) e.poisoned = true })))
        })
      }),
      withReadLease: (scopeValue, enrollmentValue, image, intentValue, current, use) => Effect.gen(function* () {
        // All identities and selection are copied and frozen before current/use can mutate caller memory.
        const owner = normalizedScope(scopeValue)
        const enrollment = normalizedEnrollment(enrollmentValue)
        const intent = normalizedIntent(intentValue)
        if (!owner || !enrollment || !intent || !images.has(image) || !validOwner(owner, enrollment, image) ||
            !bindingMatches(intent.binding, enrollment.binding) || !fingerprintMatches(intent.before, image.fingerprint) ||
            !(yield* admitted(owner, current))) return
        const e = acquire(owner, enrollment, image)
        if (!e) return
        const attempt = intent.attemptID
        if (!e.d1Verified || e.attempts.has(attempt) || e.readSteps.has(intent.step) ||
            (intent.step === "diff" && !e.readSteps.has("status"))) { e.busy = false; return }
        e.attempts.add(attempt)
        e.readSteps.add(intent.step)
        let alive = true
        let complete = false
        type Phase = "pre" | "pre-running" | "run" | "run-running" | "post" | "post-running" | "done"
        const state: { phase: Phase; actual?: ReadWitness } = { phase: "pre" }
        const active = () => alive && !e.poisoned
        const fault = () => { if (alive) e.poisoned = true }
        const fail = () => Effect.fail(new AppProcessError({ command: "verification-custody", cause: new Error("custody read unavailable") }))
        const io: Contract.CustodyIO = {
          capture: () => Effect.suspend(() => {
            if (!active() || state.phase !== "pre" && state.phase !== "post") {
              fault()
              return Effect.succeed(undefined)
            }
            const pre = state.phase === "pre"
            state.phase = pre ? "pre-running" : "post-running"
            return run(e, owner, current, "status").pipe(Effect.map((actual) => {
              if (!actual || !statusMatches(actual, image) || !active()) { fault(); return undefined }
              state.phase = pre ? "run" : "done"
              return { fingerprint: image.fingerprint, changes: image.changes, status: actual.result }
            }))
          }),
          run: (commandValue) => Effect.suspend(() => {
            let command: VerificationReadPort.Command | undefined
            try { command = fields(snapshotData(commandValue), ["cwd", "argv", "env", "limits"]) as VerificationReadPort.Command | undefined } catch { /* malformed host command */ }
            if (!command || !active() || state.phase !== "run" || command.cwd !== enrollment.binding.canonicalWorktree ||
                !same(command.argv, gitArgs(intent.step, image.fingerprint.head)) ||
                !same(command.env, { GIT_OPTIONAL_LOCKS: "0", GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0", GIT_NO_REPLACE_OBJECTS: "1", LC_ALL: "C" }) ||
                command.limits?.timeout !== "15 seconds" || command.limits.maxOutputBytes !== VerificationReadPort.maxOutputBytes ||
                command.limits.maxErrorBytes !== VerificationReadPort.maxErrorBytes) { fault(); return fail() }
            state.phase = "run-running"
            return run(e, owner, current, intent.step).pipe(Effect.flatMap((actual) => {
              if (!actual || !active()) { fault(); return fail() }
              state.actual = { exit: actual.result.exitCode, stdout: Buffer.from(actual.result.stdout), stderr: Buffer.from(actual.result.stderr) }
              state.phase = "post"
              return Effect.succeed(actual.result)
            }))
          }),
        }
        // Scope survives through capture/retention; no re-entrant operation and no retained IO capability.
        return yield* Effect.gen(function* () {
          const result = yield* use(io)
          if (!(yield* admitted(owner, current)) || e.poisoned || state.phase !== "done" ||
              !state.actual || !readMatches(result, intent, image, state.actual)) return
          complete = result.observation.outcome === "succeeded"
          return result
        }).pipe(Effect.ensuring(Effect.sync(() => { alive = false; e.busy = false; if (!complete) e.poisoned = true })))
      }),
    }
    return runtime
  })
