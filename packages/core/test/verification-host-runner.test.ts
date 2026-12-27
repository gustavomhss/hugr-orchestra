import { describe, expect } from "bun:test"
import { createHash } from "node:crypto"
import { eq, sql } from "drizzle-orm"
import { Effect, Layer, Schema, Stream } from "effect"
import { LLMClient, LLMEvent, Model, type LLMRequest } from "@orchestra/llm"
import { route } from "@orchestra/llm/protocols/openai-chat"
import { AgentV2 } from "@orchestra/core/agent"
import { AgentPrompt } from "@orchestra/core/agent/prompt"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { SessionV2 } from "@orchestra/core/session"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionRunner } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SessionStore } from "@orchestra/core/session/store"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionInput } from "../src/session/input"
import { SessionRecovery } from "../src/session/recovery"
import { SessionExecutionToolTable } from "../src/session/recovery.sql"
import { SessionCompaction } from "@orchestra/core/session/compaction"
import { VerificationHost } from "../src/session/runner/verification-host"
import { VerificationContinuation } from "../src/session/runner/verification-continuation"
import { Snapshot } from "@orchestra/core/snapshot"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { BashTool } from "@orchestra/core/tool/bash"
import { BashOutput } from "../src/tool/bash-output"
import { VerificationReadPort } from "../src/session/runner/verification-read-port"
import { Harness, fragmentFixture, sessionID } from "./session-runner-harness"

const fingerprint: VerificationContinuation.WorkspaceFingerprint = {
  head: "a".repeat(40), indexTree: "b".repeat(40), candidateTree: "c".repeat(40),
  changedPaths: ["src/fixture.ts"], pathsSha256: "d".repeat(64),
}
const inputID = SessionMessage.ID.make("msg_verification_fixture")
const plan: VerificationContinuation.VerificationPlanV1 = {
  protocol: "candidate-verification/v1",
  binding: {
    planID: "fixture-plan", ownerSession: sessionID, inputID, seatID: AgentV2.defaultID,
    workspaceID: "implicit-local", canonicalWorktree: "/project", canonicalRepo: "/project/.git",
    policyRevision: "fixture-policy", authorizationRef: "PRIVATE_FIXTURE_AUTHORITY",
    childReceiptRef: "fixture-child", cardBinding: "fixture-card", leaseID: "PRIVATE_FIXTURE_LEASE",
  },
  baseHEAD: fingerprint.head, admittedPaths: fingerprint.changedPaths,
  test: { command: "bun test", args: ["test/example.ts"], oracleRef: "fixture-oracle" },
  read: { status: true, diff: true, fullEvidenceRequired: true },
  limits: { maxVisibleActions: 3, deadline: 100 },
}
const testText = "Synthetic foreground test capture; fixture exit 0"
const outputOf = (step: VerificationContinuation.ReadStep) => step === "status"
  ? " M src/fixture.ts\n" : "diff --git a/src/fixture.ts b/src/fixture.ts\n+ UNTRUSTED_RAW_FIXTURE_DIFF_DO_NOT_FORWARD\n"
const hash = (value: string) => createHash("sha256").update(value, "utf8").digest("hex")
const semanticMarker = "UNVALIDATED_SEMANTIC_MARKER"
const malformedSemanticModes = [
  "status-diff-fields", "status-candidate-fields", "malformed-diff-hash", "foreign-receipt-fingerprint",
  "malformed-receipt-fingerprint", "foreign-boundary-binding", "foreign-boundary-path", "malformed-boundary-path",
  "bad-evidence-ref", "malformed-evidence-hash",
] as const
type Mode = "disabled" | "success" | "test-failed" | "test-truncated" | "operator" | "synthetic" |
  "scoped" | "fixed" | "bad-test-ref" | "bad-oracle" | "bad-pre-admission" | "bad-pre-ref" | "getter-pre" | "getter-test" | "bad-binder" |
  "divergence" | "authority-lost" | "steer" | "steer-before-claim" | "ambiguous" | "bad-evidence" |
  "receipt-binder-failed" | "evidence-revoked" | "malformed-read" | "getter-read" | "oversize-read" | "large-read" |
  "one-block-test" | "forged-tail" | "test-preview" | "forged-registration" | "reserved-forged" | "reserved-held" |
  "failure-evidence-mismatch" | "partial-failure" | "failure-no-evidence-raw" | "refused-no-evidence" |
  typeof malformedSemanticModes[number]

function fixture(mode: Mode) {
  const requests: LLMRequest[] = []
  const attempts: VerificationContinuation.ReadIntent[] = []
  let admissions = 0
  let lookups = 0
  let getterCalls = 0
  let remaining = 2
  let now = 0
  let ackNumber = 0
  let database: Database.Interface | undefined
  let events: EventV2.Interface | undefined
  let parentAttemptID = ""
  let canonicalRegistration: object | undefined
  const db = () => {
    if (!database) throw new Error("Missing fixture database")
    return database.db
  }
  const boundary = (step: VerificationContinuation.Step, actions: number,
    changes: Partial<VerificationContinuation.Boundary> = {}): VerificationContinuation.Boundary => ({
    binding: plan.binding, step, now: ++now, remainingVisibleActions: actions,
    authorized: true, materialized: true, exclusive: true, foreground: true, native: true,
    unscoped: true, workflowFree: true, unsteered: true, workspaceVerified: true, idle: true,
    authorityRef: "fixture-authority-" + step, fingerprint, ...changes,
  })
  // This test-only binder uses an isolated in-memory SQLite table and reads the committed payload back.
  // Product has NO authority or persistence implementation wired for this interface.
  const retain = Effect.fnUntraced(function* (ref: string, text: string) {
    yield* db().run(sql`insert into verification_fixture_private (ref, body, digest) values (${ref}, ${text}, ${hash(text)})`).pipe(Effect.orDie)
    const rows = yield* db().all<{ body: string; digest: string }>(sql`select body, digest from verification_fixture_private where ref=${ref}`).pipe(Effect.orDie)
    return rows.length === 1 && rows[0].body === text && rows[0].digest === hash(text)
  })
  const read = (intent: VerificationContinuation.ReadIntent, stillCurrent: Effect.Effect<boolean>) =>
    Effect.gen(function* () {
      // Real runner claim must already exist, with its private committed ack, BEFORE an adapter can read.
      const rows = yield* db().select().from(SessionExecutionToolTable).where(eq(SessionExecutionToolTable.attempt_id, parentAttemptID))
        .all().pipe(Effect.orDie)
      const claim = rows.find((row) => row.call_id === intent.callID)
      expect(claim).toMatchObject({
        name: "verification_" + intent.step, executor: "host", assistant_message_id: null, outcome: "unknown", source: null,
      })
      const journal = JSON.parse(claim!.evidence!)
      const privateRows = yield* db().all<{ body: string; digest: string }>(
        sql`select body, digest from verification_fixture_private where ref=${journal.intentStateRef}`).pipe(Effect.orDie)
      expect(privateRows[0].digest).toBe(journal.intentStateDigest)
      expect(hash(privateRows[0].body)).toBe(journal.intentStateDigest)
      expect(JSON.parse(privateRows[0].body).state.pending.callID).toBe(intent.callID)
      expect(intent.attemptID).not.toBe(parentAttemptID)
      expect(yield* stillCurrent).toBe(true)
      attempts.push(intent)
      remaining--
      const partialFailure = mode === "partial-failure" || mode === "failure-evidence-mismatch"
      const noEvidence = mode === "failure-no-evidence-raw" || mode === "refused-no-evidence"
      const stdout = mode === "refused-no-evidence" ? undefined
        : mode === "oversize-read" ? "OVERSIZE_RAW_" + "x".repeat(VerificationReadPort.maxOutputBytes)
        : mode === "large-read" && intent.step === "diff" ? outputOf(intent.step) + "LARGE_RAW_FIXTURE_PAYLOAD\n" + "x".repeat(45_000)
        : partialFailure || mode === "failure-no-evidence-raw" ? "RAW_FAILURE_FIXTURE_DIAGNOSTIC"
        : outputOf(intent.step)
      const stderr = mode === "refused-no-evidence" ? undefined : partialFailure ? "RAW_FAILURE_FIXTURE_STDERR" : ""
      const ref = "fixture-evidence-" + intent.step
      // Oversized or explicitly unbound bytes are not retained by the negative fixture.
      if (!noEvidence && mode !== "oversize-read") expect(yield* retain(ref, JSON.stringify({ stdout, stderr }))).toBe(true)
      if (mode === "steer" && intent.step === "status") {
        yield* SessionInput.admit(db(), events!, {
          id: SessionMessage.ID.make("msg_verification_steer"), sessionID,
          prompt: Prompt.make({ text: "New owner steer during status" }), delivery: "steer",
        }, undefined, false).pipe(Effect.orDie)
      }
      const observation: VerificationHost.ReadExecution["observation"] = {
        protocol: intent.protocol, binding: intent.binding, step: intent.step, attemptID: intent.attemptID,
        callID: intent.callID, authorityRef: intent.authorityRef, inputDigest: intent.inputDigest,
        before: intent.before, after: intent.before, provenance: "host-continuation",
        outcome: mode === "ambiguous" ? "ambiguous" : mode === "refused-no-evidence" ? "refused"
          : partialFailure || mode === "failure-no-evidence-raw" ? "failed" : "succeeded",
        exit: mode === "refused-no-evidence" ? undefined : partialFailure || mode === "failure-no-evidence-raw" ? 1 : 0,
        timeout: false, truncated: partialFailure,
        ...(partialFailure ? { failureReason: "output-incomplete" as const } : mode === "refused-no-evidence"
          ? { failureReason: "authority-unavailable" as const } : {}),
        ...(noEvidence ? {} : { evidence: { ref, stdoutSha256: mode === "bad-evidence" || mode === "failure-evidence-mismatch" ? "e".repeat(64) : hash(stdout!),
          stderrSha256: hash(stderr!), stdoutBytes: Buffer.byteLength(stdout!), stderrBytes: Buffer.byteLength(stderr!),
          complete: !partialFailure, verified: true, available: true } }),
        ...(partialFailure || noEvidence ? {} : { observedChangedPaths: fingerprint.changedPaths,
          ...(intent.step === "diff" ? { candidateTree: fingerprint.candidateTree, fullDiffSha256: hash(stdout!) } : {}) }),
      }
      // These are structurally plain but not admissible typed receipts. They intentionally inject data into
      // known fields, not just an unknown-property/getter path. A valid digest-looking status candidate field
      // is also invalid because only the diff operation may author the candidate identity.
      const semanticObservation = mode === "status-diff-fields" && intent.step === "status"
        ? { ...observation, fullDiffSha256: semanticMarker + "\nraw" }
        : mode === "status-candidate-fields" && intent.step === "status"
          ? { ...observation, candidateTree: fingerprint.candidateTree, fullDiffSha256: hash(stdout!) }
          : mode === "malformed-diff-hash" && intent.step === "diff"
            ? { ...observation, fullDiffSha256: semanticMarker + "\nraw" }
            : mode === "foreign-receipt-fingerprint" || mode === "malformed-receipt-fingerprint"
              ? { ...observation, after: { ...intent.before, changedPaths: [
                (mode === "foreign-receipt-fingerprint" ? "outside/" : "../") + semanticMarker,
              ] } }
              : mode === "bad-evidence-ref"
                ? { ...observation, evidence: { ...observation.evidence!, ref: semanticMarker + "\nraw" } }
                : mode === "malformed-evidence-hash"
                  ? { ...observation, evidence: { ...observation.evidence!, stdoutSha256: semanticMarker + "\nraw" } }
                  : observation
      const result = { observation: mode === "malformed-read"
        ? { ...semanticObservation, injectedExtraField: "UNVALIDATED_RECEIPT_MARKER" } : semanticObservation, stdout, stderr }
      return mode === "getter-read" ? Object.defineProperty(result, "stdout", { enumerable: true, get() {
        getterCalls++
        throw new Error("Untrusted read envelope getter must not execute")
      } }) : result
    })
  let replay: VerificationContinuation.State | undefined
  const port: VerificationHost.Port = {
    ...((mode === "reserved-forged" || mode === "reserved-held") ? { reserved: () => true, executeD1: () => Effect.die("Held or substituted Bash never gets D1 authority") } : {}),
    preAdmitted: (request) => Effect.gen(function* () {
      lookups++
      if (mode === "reserved-held") return
      if (request.inputID !== inputID || request.registration !== canonicalRegistration) return
      // Read the FIXED pre-D1 privately committed record. No post-test construction of admission.
      const records = yield* db().all<{ body: string; digest: string }>(
        sql`select body, digest from verification_fixture_private where ref='fixture-pre-admission'`).pipe(Effect.orDie)
      const record = records[0]
      if (!record || hash(record.body) !== record.digest || mode === "bad-pre-admission") return
      const pre = JSON.parse(record.body) as Pick<VerificationHost.PreAdmission, "plan" | "boundary">
      const admitted = { ...pre, record: { ref: mode === "bad-pre-ref" ? ".fixture-pre-admission" : "fixture-pre-admission", digest: record.digest, durable: true } } satisfies VerificationHost.PreAdmission
      return mode === "getter-pre" ? Object.defineProperty(admitted, "plan", { enumerable: true, get() {
        getterCalls++
        throw new Error("Untrusted pre-admission getter must not execute")
      } }) : admitted
    }),
    testReceipt: (test, prepared) => Effect.gen(function* () {
      admissions++
      // The plan is the fixed host fixture above, not a command parsed into authorization from the prompt.
      expect(prepared.state.plan).toEqual(plan)
      expect(prepared.request.inputID).toBe(inputID)
      expect(test.registration === canonicalRegistration).toBe(true)
      parentAttemptID = test.attemptID
      const combined = BashOutput.combinedCapture(test.state.structured, test.state.content)
      if (combined === undefined) return
      expect(test.state.content).toEqual(BashOutput.content({ output: testText, exit: 0, truncated: false }))
      expect(yield* retain("fixture-test-combined", combined)).toBe(true)
      // Trusted synthetic fixture oracle receipt, independent of the command text and exit status.
      const count = mode === "bad-oracle" ? 0 : 1
      expect(yield* retain("fixture-oracle-proof", JSON.stringify({ fixtureObserved: true, count }))).toBe(true)
      const settled = {
        afterTest: boundary("test", 2),
        receipt: {
          protocol: plan.protocol, binding: plan.binding, step: "test", provenance: "provider-request",
          executor: "orchestra", providerExecuted: false, singleTool: true, tool: "bash", settlementVerified: true,
          messageID: test.messageID, attemptID: test.attemptID, callID: test.callID,
          receiptRef: mode === "bad-test-ref" ? "forged-reference" : test.receiptRef,
          authorityRef: "fixture-authority-test", inputDigest: VerificationContinuation.testInputDigest(plan),
          command: plan.test.command, args: plan.test.args, before: fingerprint, after: fingerprint,
          oracle: { ref: plan.test.oracleRef, proofRef: "fixture-oracle-proof", verified: true, nonzero: true, executedTests: count },
          outcome: "succeeded", exit: 0, timeout: false, truncated: false,
          evidence: { channel: "combined", ref: "fixture-test-combined", combinedSha256: hash(combined),
            combinedBytes: Buffer.byteLength(combined), complete: true, verified: true, available: true },
        },
      } satisfies VerificationHost.SettledTest
      return mode === "getter-test" ? Object.defineProperty(settled, "receipt", { enumerable: true, get() {
        getterCalls++
        throw new Error("Untrusted test receipt getter must not execute")
      } }) : settled
    }),
    boundary: (p, step) => Effect.sync(() => {
      expect(p).toEqual(plan)
      if (attempts.length && mode === "foreign-boundary-binding")
        return boundary(step, remaining, { binding: { ...plan.binding, canonicalWorktree: "/foreign/" + semanticMarker } })
      if (attempts.length && (mode === "foreign-boundary-path" || mode === "malformed-boundary-path"))
        return boundary(step, remaining, { fingerprint: { ...fingerprint, changedPaths: [
          (mode === "foreign-boundary-path" ? "outside/" : "../") + semanticMarker,
        ] } })
      return boundary(step, remaining, mode === "divergence" && attempts.length
        ? { fingerprint: { ...fingerprint, pathsSha256: "e".repeat(64) } }
        : mode === "steer" && attempts.length ? { unsteered: false }
          : mode === "authority-lost" && step === "diff" ? { authorized: false } : {})
    }),
    persistState: (transition, digest, witnesses) => Effect.gen(function* () {
      if (mode === "success" || mode === "large-read") {
        expect(witnesses?.length).toBeGreaterThan(0)
        if (!replay) throw new Error("Missing actual pre-admission fixture state")
        for (const event of witnesses ?? []) replay = VerificationContinuation.reduce(replay, event).state
        expect(replay).toEqual(transition.state)
      }
      const ref = "fixture-state-" + ++ackNumber
      const text = JSON.stringify(transition)
      expect(hash(text)).toBe(digest)
      expect(yield* retain(ref, text)).toBe(true)
      if (mode === "steer-before-claim" && transition.stage === "intent") {
        yield* SessionInput.admit(db(), events!, {
          id: SessionMessage.ID.make("msg_steer_before_claim"), sessionID,
          prompt: Prompt.make({ text: "New owner steer before host claim" }), delivery: "steer",
        }, undefined, false).pipe(Effect.orDie)
      }
      if (mode === "bad-binder") return { ref, digest: "f".repeat(64), durable: true } satisfies VerificationHost.DurableAck
      if (mode === "receipt-binder-failed" && transition.stage === "receipt") return
      return { ref, digest, durable: true } satisfies VerificationHost.DurableAck
    }),
    status: read, diff: read,
    revalidateEvidence: (p, candidate, receipts) => Effect.gen(function* () {
      expect(p).toEqual(plan)
      if (mode === "evidence-revoked") return
      const test = receipts.test.evidence
      const status = receipts.status.evidence
      const diff = receipts.diff.evidence
      if (!test || test.channel !== "combined" || !status || !diff) return
      for (const ref of [test.ref, status.ref, diff.ref]) {
        const rows = yield* db().all<{ body: string; digest: string }>(
          sql`select body, digest from verification_fixture_private where ref=${ref}`).pipe(Effect.orDie)
        const row = rows[0]
        if (!row || hash(row.body) !== row.digest) return
        if (ref === test.ref) {
          if (hash(row.body) !== test.combinedSha256 || Buffer.byteLength(row.body) !== test.combinedBytes) return
        } else {
          const bytes = JSON.parse(row.body) as { stdout: string; stderr: string }
          const e = ref === status.ref ? status : diff
          if (hash(bytes.stdout) !== e.stdoutSha256 || hash(bytes.stderr) !== e.stderrSha256 ||
            Buffer.byteLength(bytes.stdout) !== e.stdoutBytes || Buffer.byteLength(bytes.stderr) !== e.stderrBytes) return
        }
      }
      const proof = { candidateDigest: candidate.candidateDigest, proofRef: "fixture-evidence-recheck", verified: true as const,
        testEvidence: test, statusEvidence: status, diffEvidence: diff }
      if (!(yield* retain(proof.proofRef, JSON.stringify(proof)))) return
      return proof
    }),
  }
  const client = Layer.mock(LLMClient.Service, {
    stream: (request: LLMRequest) => {
      requests.push(request)
      if (requests.length !== 1 || mode === "synthetic") return Stream.fromIterable(fragmentFixture("text", "answer", ["Fixture answer"]).completeEvents)
      expect(request.tools.some((tool) => tool.name === "bash")).toBe(true)
      return Stream.make(
        LLMEvent.stepStart({ index: 0 }),
        LLMEvent.toolCall({ id: "real-test-call", name: "bash", input: { command: "bun test test/example.ts", background: false } }),
        LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" }),
      )
    },
  })
  const replacements = [
    [Snapshot.node, Layer.mock(Snapshot.Service, { capture: () => Effect.succeed(Snapshot.ID.make(fingerprint.candidateTree)), files: () => Effect.succeed([]) })] as const,
    ...(mode !== "disabled" ? [[VerificationHost.node, Layer.succeed(VerificationHost.Service, VerificationHost.Service.of({ port }))] as const] : []),
    ...(mode === "operator" ? [[SessionCompaction.node, Layer.succeed(SessionCompaction.Service, SessionCompaction.Service.of({
      compact: () => Effect.die("Unexpected fixture manual compaction"),
      compactAfterOverflow: () => Effect.die("Unexpected fixture overflow compaction"),
      transform: ({ messages }) => Effect.succeed(messages), compactIfNeeded: () => Effect.succeed(false),
      // Deliberate fixture tampering: operator evidence must not become runtime-authenticated continuation admission.
      afterStep: () => db().update(SessionExecutionToolTable).set({ source: "operator" })
        .where(eq(SessionExecutionToolTable.call_id, "real-test-call")).run().pipe(Effect.orDie, Effect.asVoid),
    }))] as const] : []),
  ]
  const run = Harness.make({
    client, models: SessionRunnerModel.layerWith(() => Effect.succeed(Model.make({
      id: "fixture", provider: "fake", route: route.with({ limits: { context: 100_000, output: 5_000 } }),
    }))),
    echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({
      ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => ["fixture_" + i, Tool.make({
        description: "Unused fixture schema", input: Schema.Struct({}), output: Schema.Struct({}), execute: () => Effect.die("Unexpected fixture call"),
      })])),
      // The process result here is synthetic, but lowering is LITERALLY the built-in Bash helper with the original
      // input/output/structured schemas. Registration custody is the explicit trusted fixture token, not its name.
      bash: Tool.make({
        description: "Fixture bun test foreground bash command",
        input: BashTool.Input,
        output: BashOutput.Output, structured: BashOutput.StructuredOutput,
        execute: () => mode === "reserved-forged" ? Effect.die("Reserved turn ran substituted Bash") : Effect.succeed({
          exit: mode === "test-failed" ? 1 : 0, truncated: mode === "test-truncated",
          output: mode === "test-preview" ? testText + "x".repeat(100_000) : testText,
        }),
        toStructuredOutput: ({ output }) => BashOutput.structured(output),
        toModelOutput: ({ output }) => {
          const lowered = BashOutput.content(output)
          if (mode === "one-block-test") return lowered.slice(0, 1)
          if (mode === "forged-tail") return [lowered[0], { type: "text" as const, text: "Command exited with code 99." }]
          return lowered
        },
      }),
    }))),
    systemContext: Harness.systemContextLayer,
    skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
    replacements,
  })
  const setup = Effect.gen(function* () {
    yield* Harness.setup
    database = yield* Database.Service
    events = yield* EventV2.Service
    const registry = yield* ToolRegistry.Service
    canonicalRegistration = mode === "forged-registration" ? {}
      : (yield* registry.materialize([], { advertisedNames: ["bash"] })).registrationIdentity("bash")
    expect(canonicalRegistration).toBeDefined()
    // All fixture values are synthetic; no real Git/process/credential/provider is touched by this test.
    yield* db().run(sql`create table verification_fixture_private (ref text primary key, body text not null, digest text not null)`).pipe(Effect.orDie)
    const admissionBoundary = boundary("test", 3)
    replay = VerificationContinuation.admit(plan, admissionBoundary)
    expect(yield* retain("fixture-pre-admission", JSON.stringify({ plan, boundary: admissionBoundary }))).toBe(true)
    const agents = yield* AgentV2.Service
    yield* agents.transform((draft) => draft.update(AgentV2.defaultID, (info) => {
      info.native = true; info.system = AgentPrompt.maestro; info.mode = "primary"; info.steps = mode === "fixed" ? 2 : 10
    }))
    if (mode === "scoped") {
      const store = yield* SessionStore.Service
      yield* store.narrow(sessionID, { skills: { entry: "held", allow: [] }, tools: ["bash"], budgets: { loads: 0, toolCalls: 3 } })
    }
    const sessions = yield* SessionV2.Service
    yield* sessions.prompt({ id: inputID, sessionID, prompt: Prompt.make({ text: "Use bash bun test test/example.ts for the fixture" }), resume: false })
  })
  return { run, setup, requests, attempts, db, get admissions() { return admissions }, get lookups() { return lookups }, get getterCalls() { return getterCalls } }
}

describe("default-off native read-only verification continuation", () => {
  const held = fixture("reserved-held")
  held.run.effect("a consumed/revoked/private held attempt stops before the provider request", () => Effect.gen(function* () {
    yield* held.setup
    yield* (yield* SessionRunner.Service).run({ sessionID, force: true })
    expect(held.requests).toHaveLength(0)
    expect(held.admissions).toBe(0)
    expect(held.attempts).toEqual([])
  }))
  const reserved = fixture("reserved-forged")
  reserved.run.effect("a reserved D1 cannot launch a same-name substituted Bash or fall back to manual continuation", () => Effect.gen(function* () {
    yield* reserved.setup
    const runner = yield* SessionRunner.Service
    yield* runner.run({ sessionID, force: true })
    expect(reserved.requests).toHaveLength(1)
    expect(reserved.admissions).toBe(0)
    expect(reserved.attempts).toEqual([])
    const rows = yield* reserved.db().select().from(SessionExecutionToolTable).all().pipe(Effect.orDie)
    expect(rows.every((row) => row.executor !== "host")).toBe(true)
    expect(rows.find((row) => row.name === "bash")?.outcome).toBe("failed")
  }))
  for (const mode of ["disabled", "test-failed", "test-truncated", "operator", "synthetic", "scoped", "fixed", "bad-test-ref", "bad-oracle", "bad-pre-admission", "bad-pre-ref", "getter-pre", "getter-test", "one-block-test", "forged-tail", "test-preview", "forged-registration"] as const) {
    const f = fixture(mode)
    f.run.effect("does not dispatch without a proved provider test and eligible host admission: " + mode, () =>
      Effect.gen(function* () {
        yield* f.setup
        const runner = yield* SessionRunner.Service
        yield* runner.run({ sessionID, force: true })
        expect(f.attempts).toEqual([])
        expect(f.admissions).toBe(mode === "bad-test-ref" || mode === "bad-oracle" || mode === "getter-test" ? 1 : 0)
        expect(f.getterCalls).toBe(0)
        if (mode === "bad-test-ref" || mode === "bad-oracle") {
          const states = yield* f.db().all<{ body: string }>(
            sql`select body from verification_fixture_private where ref like 'fixture-state-%'`).pipe(Effect.orDie)
          expect(states).toHaveLength(1)
          const held = JSON.parse(states[0].body)
          expect(held.stage).toBe("hold")
          expect(held.state.phase).toBe("held")
          expect(held.state.ledger.every((entry: { type: string }) => entry.type === "hold")).toBe(true)
          expect(states[0].body).not.toContain("forged-reference")
          expect(states[0].body).not.toContain('"executedTests":0')
        }
        if (mode === "disabled" || mode === "scoped" || mode === "fixed") expect(f.lookups).toBe(0)
        const rows = yield* f.db().select().from(SessionExecutionToolTable).all().pipe(Effect.orDie)
        expect(rows.some((row) => row.name.startsWith("verification_"))).toBe(false)
        expect(f.requests.some((request) => request.system.some((part) => part.text.includes("Host read-only verification recorded")))).toBe(false)
      }))
  }

  for (const mode of ["success", "large-read"] as const) {
    const f = fixture(mode)
    f.run.effect("settles one real provider test and two sequential host receipts, then stops at manual candidate: " + mode, () =>
      Effect.gen(function* () {
        yield* f.setup
        const runner = yield* SessionRunner.Service
        yield* runner.run({ sessionID, force: true })
        expect(f.admissions).toBe(1)
        expect(f.requests).toHaveLength(1)
        expect(f.attempts.map((intent) => intent.step)).toEqual(["status", "diff"])
        expect(new Set(f.attempts.map((intent) => intent.attemptID)).size).toBe(2)
        const rows = yield* f.db().select().from(SessionExecutionToolTable).all().pipe(Effect.orDie)
        const test = rows.find((row) => row.call_id === "real-test-call")
        expect(test).toMatchObject({ name: "bash", executor: "orchestra", source: "runtime", outcome: "succeeded" })
        expect(test?.assistant_message_id).toBeTruthy()
        const hostRows = rows.filter((row) => row.executor === "host")
        expect(hostRows).toHaveLength(2)
        for (const row of hostRows) {
          expect(row).toMatchObject({ assistant_message_id: null, source: "runtime", outcome: "succeeded" })
          expect(row.evidence).not.toContain("UNTRUSTED_RAW_FIXTURE_DIFF")
          expect(row.evidence).not.toContain("PRIVATE_FIXTURE_AUTHORITY")
          expect(row.evidence).not.toContain("PRIVATE_FIXTURE_LEASE")
        }
        expect(JSON.parse(hostRows.find((row) => row.name === "verification_diff")!.evidence!)).toMatchObject({
          phase: "await-decision", evidenceReady: true,
        })
        const recovery = yield* SessionRecovery.status(f.db(), sessionID)
        expect(recovery.state).toBe("idle")
        expect(recovery.continuation).toBeUndefined()
        const sessions = yield* SessionV2.Service
        const messages = yield* sessions.context(sessionID)
        expect(messages.filter((message) => message.type === "assistant")).toHaveLength(1)
        expect(messages.some((message) => message.type === "synthetic")).toBe(false)
        const durable = yield* f.db().all<{ body: string }>(sql`select body from verification_fixture_private where ref='fixture-evidence-diff'`).pipe(Effect.orDie)
        expect(durable[0].body).toContain("UNTRUSTED_RAW_FIXTURE_DIFF")
        if (mode === "large-read") {
          expect(durable[0].body).toContain("LARGE_RAW_FIXTURE_PAYLOAD")
          expect(JSON.parse(durable[0].body).stdout.length).toBeGreaterThan(40_000)
          const states = yield* f.db().all<{ body: string }>(sql`select body from verification_fixture_private where ref like 'fixture-state-%'`).pipe(Effect.orDie)
          expect(JSON.stringify(states)).not.toContain("LARGE_RAW_FIXTURE_PAYLOAD")
          expect(JSON.stringify(hostRows)).not.toContain("LARGE_RAW_FIXTURE_PAYLOAD")
        }
        // No P1b reader/admission is installed. A later explicit owner input is a normal model turn, never an
        // automatic decision, and private evidence references/raw content are not placed in any instruction role.
        yield* sessions.prompt({ sessionID, prompt: Prompt.make({ text: "New explicit manual input" }), resume: false })
        yield* runner.run({ sessionID, force: true })
        expect(f.requests).toHaveLength(2)
        expect(f.attempts.map((intent) => intent.step)).toEqual(["status", "diff"])
        const later = JSON.stringify({ system: f.requests[1].system, messages: f.requests[1].messages })
        expect(later).toContain("New explicit manual input")
        for (const forbidden of ["Host read-only verification recorded", "UNTRUSTED_RAW_FIXTURE_DIFF", "LARGE_RAW_FIXTURE_PAYLOAD",
          "PRIVATE_FIXTURE_AUTHORITY", "PRIVATE_FIXTURE_LEASE", "verification:v1:", "fixture-evidence-diff"])
          expect(later).not.toContain(forbidden)
      }))
  }

  for (const mode of ["bad-binder", "divergence", "authority-lost", "steer", "steer-before-claim", "ambiguous", "bad-evidence", "receipt-binder-failed", "evidence-revoked", "malformed-read", "getter-read", "oversize-read", "failure-evidence-mismatch", "partial-failure", "failure-no-evidence-raw", "refused-no-evidence", ...malformedSemanticModes] as const) {
    const f = fixture(mode)
    f.run.effect("stops before any later read on a changed or incomplete boundary: " + mode, () =>
      Effect.gen(function* () {
        yield* f.setup
        const runner = yield* SessionRunner.Service
        const result = yield* runner.run({ sessionID, force: true }).pipe(Effect.exit)
        const semanticMalformed = (malformedSemanticModes as readonly Mode[]).includes(mode)
        const ambiguous = semanticMalformed || mode === "ambiguous" || mode === "bad-evidence" ||
          mode === "receipt-binder-failed" || mode === "malformed-read" || mode === "getter-read" ||
          mode === "oversize-read" || mode === "failure-evidence-mismatch" || mode === "failure-no-evidence-raw"
        const diffClaimed = mode === "evidence-revoked" || mode === "malformed-diff-hash"
        expect(result._tag).toBe(ambiguous ? "Failure" : "Success")
        expect(f.attempts.map((intent) => intent.step)).toEqual(mode === "bad-binder" || mode === "steer-before-claim" ? [] :
          diffClaimed ? ["status", "diff"] : ["status"])
        const rows = yield* f.db().select().from(SessionExecutionToolTable).all().pipe(Effect.orDie)
        expect(rows.some((row) => row.name === "verification_diff")).toBe(diffClaimed)
        if (mode === "evidence-revoked") expect(JSON.parse(rows.find((row) => row.name === "verification_diff")!.evidence!).phase).toBe("held")
        const status = yield* SessionRecovery.status(f.db(), sessionID)
        if (ambiguous) {
          const unknown = mode === "malformed-diff-hash" ? "verification_diff" : "verification_status"
          expect(rows.find((row) => row.name === unknown)).toMatchObject({ outcome: "unknown", source: null })
          if (mode === "malformed-diff-hash")
            expect(rows.find((row) => row.name === "verification_status")).toMatchObject({ outcome: "succeeded", source: "runtime" })
          expect(status.state).toBe("held")
          // The private binder received the safe P0 intent/hold only, never the original rejected DTO or raw bytes.
          if (semanticMalformed || mode === "malformed-read" || mode === "getter-read" || mode === "oversize-read" ||
            mode === "failure-evidence-mismatch" || mode === "failure-no-evidence-raw") {
            const retained = yield* f.db().all<{ body: string }>(
              sql`select body from verification_fixture_private where ref like 'fixture-state-%'`).pipe(Effect.orDie)
            expect(retained.some((row) => {
              const value = JSON.parse(row.body)
              return value.stage === "hold" && value.state.phase === "held" && !Object.hasOwn(value, "receipt")
            })).toBe(true)
            expect(JSON.stringify(retained)).not.toContain("UNVALIDATED_RECEIPT_MARKER")
            expect(JSON.stringify(retained)).not.toContain("OVERSIZE_RAW_")
            expect(JSON.stringify(retained)).not.toContain("RAW_FAILURE_FIXTURE_")
            expect(JSON.stringify(retained)).not.toContain(semanticMarker)
            expect(JSON.stringify(rows)).not.toContain(semanticMarker)
            expect(retained.some((row) => {
              const value = JSON.parse(row.body)
              return value.stage === "receipt" && value.receipt?.step === (mode === "malformed-diff-hash" ? "diff" : "status")
            })).toBe(false)
            expect(f.getterCalls).toBe(0)
          }
          const retry = yield* runner.run({ sessionID, force: true }).pipe(Effect.exit)
          expect(retry._tag).toBe("Failure")
          expect(f.attempts).toHaveLength(diffClaimed ? 2 : 1)
        }
        // A genuine (scoped and syntactically valid) changed fingerprint is an actual read, not a rejected DTO.
        // It may be physically settled; never confuse that with a qualified candidate or dispatch the next read.
        if (mode === "divergence") {
          const actual = rows.find((row) => row.name === "verification_status")!
          expect(actual).toMatchObject({ outcome: "succeeded", source: "runtime" })
          expect(JSON.parse(actual.evidence!)).toMatchObject({ phase: "held", reason: "fingerprint-diverged" })
        }
        if (mode === "partial-failure" || mode === "refused-no-evidence") {
          const actual = rows.find((row) => row.name === "verification_status")!
          expect(actual).toMatchObject({ outcome: "failed", source: "runtime" })
          const recorded = JSON.parse(actual.evidence!)
          expect(recorded).toMatchObject({ phase: "held", outcome: mode === "partial-failure" ? "failed" : "refused" })
          if (mode === "partial-failure") expect(recorded).toMatchObject({
            evidenceRef: "fixture-evidence-status", complete: false, verified: true, available: true,
            stdoutSha256: hash("RAW_FAILURE_FIXTURE_DIAGNOSTIC"), stderrSha256: hash("RAW_FAILURE_FIXTURE_STDERR"),
          })
          else expect(recorded).not.toHaveProperty("evidenceRef")
          const states = yield* f.db().all<{ body: string }>(
            sql`select body from verification_fixture_private where ref like 'fixture-state-%'`).pipe(Effect.orDie)
          expect(states.some((row) => JSON.parse(row.body).stage === "receipt")).toBe(true)
          expect(JSON.stringify(states)).not.toContain("RAW_FAILURE_FIXTURE_")
          expect(actual.evidence).not.toContain("RAW_FAILURE_FIXTURE_")
        }
        expect(f.requests).toHaveLength(mode === "steer" || mode === "steer-before-claim" ? 2 : 1)
        if (mode === "steer") expect(JSON.stringify(f.requests[1].messages)).toContain("New owner steer during status")
        if (mode === "steer-before-claim") expect(JSON.stringify(f.requests[1].messages)).toContain("New owner steer before host claim")
        expect(f.requests.some((request) => request.system.some((part) => part.text.includes("Host read-only verification recorded")))).toBe(false)
      }))
  }
})
