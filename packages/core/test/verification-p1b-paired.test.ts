// Offline paired request-envelope calibration. Synthetic trusted D1/jail and B1
// ports here model settled fixture evidence; B0 Linux and B1 authenticated persistence
// are qualified independently. Reader, registry, permission, runner, and provider
// request assembly are real; the provider is deterministic and never uses network.
import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { realpath, mkdir, readdir } from "node:fs/promises"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { eq } from "drizzle-orm"
import { Effect, Layer, Schema, Stream } from "effect"
import { LLMClient, LLMEvent, Model, type LLMRequest } from "@orchestra/llm"
import { route } from "@orchestra/llm/protocols/openai-chat"
import { AgentV2 } from "@orchestra/core/agent"
import { AgentPrompt } from "@orchestra/core/agent/prompt"
import { Database } from "@orchestra/core/database/database"
import { Global } from "@orchestra/core/global"
import { AppNodeBuilder } from "../src/effect/app-node-builder"
import { PermissionV2 } from "@orchestra/core/permission"
import { SessionV2 } from "@orchestra/core/session"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionRunner } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionExecutionAttemptTable, SessionExecutionToolTable } from "../src/session/recovery.sql"
import { Snapshot } from "@orchestra/core/snapshot"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { BashTool } from "@orchestra/core/tool/bash"
import { BashOutput } from "../src/tool/bash-output"
import { VerificationContinuation as P0 } from "../src/session/runner/verification-continuation"
import { VerificationHost as P1 } from "../src/session/runner/verification-host"
import { VerificationEvidenceReader } from "../src/session/runner/verification-evidence-reader"
import * as Decision from "../src/session/runner/verification-p1b-decision-reader"
import * as C from "../src/session/runner/verification-p1b-contract"
import type { VerificationReadPort as ReadPort } from "../src/session/runner/verification-read-port"
import { Harness, fragmentFixture, sessionID } from "./session-runner-harness"
import { PermissionFixture } from "./permission-fixture"
import { tmpdir } from "./fixture/tmpdir"
import { CostLedger, verdict } from "./verification-p1b-cost"

const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex")
const inputID = SessionMessage.ID.make("msg_p1b_pair")
const command = [C.d1Command, ...C.d1Args].join(" ")
const channels = [
  ["test", "combined"], ["status", "stdout"], ["status", "stderr"], ["diff", "stdout"], ["diff", "stderr"],
] as const
const key = (step: string, stream: string) => step + ":" + stream
function corpus(heldOut: boolean) {
  const file = heldOut ? "fresh nested.json" : "known.json"
  const newLine = heldOut ? "b".repeat(C.maxPageBytes + 17) + " λ" : "new λ"
  const old = "a".repeat(40), next = "b".repeat(40)
  const fingerprint: P0.WorkspaceFingerprint = { head: old, indexTree: "c".repeat(40), candidateTree: "d".repeat(40),
    changedPaths: [file], pathsSha256: hash(file + newLine) }
  const changes: ReadPort.BlobProof[] = [{ path: file, oldMode: "100644", newMode: "100644", oldObject: old, newObject: next }]
  const originals = { test: "Synthetic oracle fixture: unittest ran 2 tests.\n", status: " M " + file + "\0",
    diff: ":100644 100644 " + old + " " + next + " M\0" + file + "\0\0diff --git a/" + file + " b/" + file +
      "\nindex " + old + ".." + next + " 100644\n--- a/" + file + "\n+++ b/" + file + "\n@@ -1 +1 @@\n-old\n+" + newLine + "\n" }
  return { fingerprint, changes, originals }
}
type PairResult = ReturnType<CostLedger["summary"]> & { pages: number; decision: ReturnType<typeof verdict> }
type Negative = "revoked-after-leaf" | "projection-mismatch" | "projection-truncated" | "windows-retention-denied"
function arm(optimized: boolean, heldOut: boolean, batched?: boolean): Promise<PairResult>
function arm(optimized: true, heldOut: false, batched: false, negative: Negative): Promise<void>
async function arm(optimized: boolean, heldOut: boolean, batched = false, negative?: Negative): Promise<PairResult | void> {
  const windowsDenied = negative === "windows-retention-denied"
  const publicationNegative = negative !== undefined && !windowsDenied
  const manual = !optimized || windowsDenied
  const temp = await tmpdir()
  try {
    const root = await realpath(temp.path)
    const managedRoot = path.join(root, ToolOutputStore.MANAGED_DIRECTORY)
    const evidenceRoot = path.join(root, "private-evidence")
    await mkdir(managedRoot, { mode: 0o700 })
    const { fingerprint, changes, originals } = corpus(heldOut)
    const binding: P0.PlanBinding = { planID: "fixture-pair-plan", ownerSession: sessionID, inputID, seatID: AgentV2.defaultID,
      workspaceID: "implicit-local", canonicalWorktree: "/project", canonicalRepo: "/project/.git",
      policyRevision: "fixture-policy", authorizationRef: "fixture-owner-explicit", childReceiptRef: "fixture-child", cardBinding: "fixture-card", leaseID: "fixture-lease" }
    const plan: P0.VerificationPlanV1 = { protocol: P0.protocol, binding, baseHEAD: fingerprint.head, admittedPaths: fingerprint.changedPaths,
      test: { command: C.d1Command, args: C.d1Args, oracleRef: C.oracleRef }, read: { status: true, diff: true, fullEvidenceRequired: true },
      limits: { maxVisibleActions: 3, deadline: 9000 } }
    let clock = 1, remaining = 2, grant = false, executing = true, ownerAllowed = true
    let injections = 0, retainAttempts = 0, inspections = 0, withheldBase64: string | undefined
    const withheldMarker = "UNQUALIFIED_TEST_PAGE_PROJECTION"
    let owner: C.OwnerScope | undefined
    let reader: C.EvidenceReader
    let decisionPort: P1.DecisionPort | undefined
    let state: P0.State | undefined
    const committed = new Map<P0.Step, C.CommittedEvidence>()
    const privateStore = {
      current: (scope: C.OwnerScope) => Effect.sync(() => ownerAllowed && isDeepStrictEqual(scope, owner)),
      executionCurrent: (scope: C.OwnerScope) => Effect.sync(() => executing && isDeepStrictEqual(scope, owner)),
      lookupCommittedEvidence: (scope: C.OwnerScope, step: P0.Step) => Effect.sync(() =>
        !executing && isDeepStrictEqual(scope, owner) && state?.phase === "await-decision" && state.evidenceReady ? committed.get(step) : undefined),
    }
    const boundary = (step: P0.Step, actions: number): P0.Boundary => ({
      binding, step, now: ++clock, remainingVisibleActions: actions, authorized: true, materialized: true,
      exclusive: true, foreground: true, native: true, unscoped: true, workflowFree: true, unsteered: true, workspaceVerified: true,
      idle: true, authorityRef: "fixture-authority-" + step, fingerprint,
    })
    const before = boundary("test", 3)
    const pre = { plan, boundary: before, record: { ref: "fixture-pre", digest: hash(JSON.stringify({ plan, boundary: before })), durable: true as const } }
    const read = (intent: P0.ReadIntent, current: Effect.Effect<boolean>) => Effect.gen(function* () {
      if (!(yield* current) || !owner) return yield* Effect.die("Fixture lost authority")
      const stdout = originals[intent.step], stderr = ""
      remaining--
      const retained = yield* reader.retainRead(owner, { intent, changes, stdout, stderr, outcome: "succeeded", complete: true })
      if (!retained) return yield* Effect.die("Actual evidence binder refused")
      const { paths, ...identity } = intent
      return { stdout, stderr, observation: { ...identity, after: fingerprint, outcome: "succeeded" as const, exit: 0, timeout: false, truncated: false,
        observedChangedPaths: paths, ...(intent.step === "diff" ? { candidateTree: fingerprint.candidateTree, fullDiffSha256: hash(stdout) } : {}),
        evidence: { ref: retained.ref, channel: "separate" as const, stdoutSha256: hash(stdout), stderrSha256: hash(stderr),
          stdoutBytes: Buffer.byteLength(stdout), stderrBytes: 0, complete: true, verified: true, available: true } } }
    })
    const port: P1.Port = {
      preAdmitted: (request) => Effect.sync(() => {
        if (!optimized || owner || request.inputID !== inputID) return
        owner = { ownerSession: sessionID, inputID, planID: binding.planID, parentAttemptID: request.parentAttemptID, leaseID: binding.leaseID,
          imageDigest: hash("fixture-image"), epoch: 1, policyRevision: binding.policyRevision, accessRevision: 1, expiresAt: 9000 }
        state = P0.admit(plan, before)
        return pre
      }),
      testReceipt: (native) => Effect.gen(function* () {
        if (!owner || native.attemptID !== owner.parentAttemptID) return
        const combined = BashOutput.combinedCapture(native.state.structured, native.state.content)
        if (combined !== originals.test) return
        // Scripted D1 oracle fixture, NOT a claim that the native Linux process ran.
        const attestation: C.D1Attestation = { profile: C.profile, scope: owner, messageID: native.messageID, callID: native.callID,
          processRef: "fixture-process", executable: "/usr/bin/python3", argv: ["-m", "unittest", "orchestra_candidate_json"], runtimeDigest: hash("fixture-runtime"),
          nonInteractive: true, joined: true, isolated: true, exit: 0, capturedSha256: hash(combined), capturedBytes: Buffer.byteLength(combined),
          oracleRef: C.oracleRef, oracleProofRef: "fixture-oracle", executedTests: 2, testIDs: ["fixture.one", "fixture.two"], before: fingerprint, after: fingerprint }
        retainAttempts++
        const evidence = yield* reader.retainTest(owner, attestation, combined)
        if (windowsDenied) expect(evidence).toBeUndefined()
        if (!evidence) return
        const receipt: P0.TestReceipt = { protocol: P0.protocol, binding, step: "test", provenance: "provider-request", executor: "orchestra",
          providerExecuted: false, singleTool: true, tool: "bash", settlementVerified: true, messageID: native.messageID,
          attemptID: native.attemptID, callID: native.callID, receiptRef: native.receiptRef, authorityRef: before.authorityRef, inputDigest: P0.testInputDigest(plan),
          before: fingerprint, after: fingerprint, outcome: "succeeded", exit: 0, timeout: false, truncated: false, command: C.d1Command, args: C.d1Args,
          oracle: { ref: C.oracleRef, proofRef: attestation.oracleProofRef, nonzero: true, verified: true, executedTests: 2 }, evidence }
        return { receipt, afterTest: boundary("test", remaining) }
      }),
      boundary: (_plan, step) => Effect.sync(() => boundary(step, remaining)),
      persistState: (transition, digest, witnesses) => Effect.sync(() => {
        if (!owner || !state || !witnesses || hash(JSON.stringify(transition)) !== digest) return
        for (const event of witnesses) state = P0.reduce(state, event).state
        if (!isDeepStrictEqual(state, transition.state)) return
        for (const receipt of [state.test, state.status, state.diff]) if (receipt)
          committed.set(receipt.step, { scope: owner, receipt, receiptDigest: hash(JSON.stringify(receipt)) })
        return { durable: true, digest, ref: "fixture-private-" + clock } as const
      }),
      status: read, diff: read,
      revalidateEvidence: (_plan, candidate, receipts) => Effect.gen(function* () {
        if (!owner || !receipts.test.evidence || !receipts.status.evidence || !receipts.diff.evidence) return
        for (const receipt of [receipts.test, receipts.status, receipts.diff]) if (!(yield* reader.verifyRetained(owner, receipt))) return
        return { candidateDigest: candidate.candidateDigest, proofRef: "fixture-recheck", verified: true as const,
          testEvidence: receipts.test.evidence, statusEvidence: receipts.status.evidence, diffEvidence: receipts.diff.evidence }
      }),
    }
    // A request script receives no private receipt references and never calls reader.read directly.
    const requests: LLMRequest[] = [], observed = new Map<string, Buffer>(), pieces = new Map<string, Buffer[]>()
    const nextOffsets = new Map<string, number>(channels.map(([step, stream]) => [key(step, stream), 0]))
    const costs = new CostLedger()
    let pages = 0, done: ReturnType<typeof verdict> | undefined, d1ExitZero = false, originalD1: Buffer | undefined
    let pending: { id: string; name: string; step: P0.Step; stream: C.StreamName; offset?: number }[] = []
    const client = Layer.mock(LLMClient.Service, {
      stream: (request: LLMRequest) => {
        requests.push(request)
        if (windowsDenied) {
          expect(request.tools.some((tool) => tool.name === Decision.name)).toBe(false)
          expect(request.tools.some((tool) => tool.name === "bash")).toBe(true)
          expect(request.tools.some((tool) => tool.name === "unused_0")).toBe(true)
        }
        let delivered = 0
        for (const call of pending) {
          const result = request.messages.flatMap((message) => message.content).find((part) => part.type === "tool-result" && part.id === call.id)
          if (!result || result.type !== "tool-result" || result.result.type === "error") throw new Error("Missing real settlement")
          delivered += Buffer.byteLength(JSON.stringify(result.result), "utf8")
          const raw = result.result.type === "text" ? String(result.result.value) : result.result.type === "content" &&
            result.result.value[0]?.type === "text" ? result.result.value[0].text : undefined
          if (raw === undefined) throw new Error("Missing exact result bytes")
          if (call.name === Decision.name) {
            const p = JSON.parse(raw) as C.EvidencePage
            expect(p.step).toBe(call.step); expect(p.stream).toBe(call.stream); expect(p.offset === call.offset).toBe(true)
            const id = key(p.step, p.stream), prior = pieces.get(id) ?? [], bytes = Buffer.from(p.base64, "base64")
            expect(bytes.length).toBe(p.bytes); prior.push(bytes); pages++
            if (p.nextOffset === undefined) {
              const original = Buffer.concat(prior); expect(original.length).toBe(p.totalBytes); expect(hash(original)).toBe(p.sha256)
              if (id === "test:combined") expect(originalD1 !== undefined && original.equals(originalD1)).toBe(true)
              observed.set(id, original); nextOffsets.delete(id); pieces.delete(id)
            } else { expect(p.nextOffset).toBe(p.offset + p.bytes); nextOffsets.set(id, p.nextOffset); pieces.set(id, prior) }
          } else {
            if (call.step === "test") {
              originalD1 = Buffer.from(raw)
              d1ExitZero = result.result.type === "content" && result.result.value[1]?.type === "text" && result.result.value[1].text === "Command exited with code 0."
            }
            observed.set(key(call.step, call.stream), Buffer.from(raw))
            if (call.step !== "test") observed.set(key(call.step, "stderr"), Buffer.alloc(0))
          }
        }
        pending = []
        const send = (operations: readonly { name: string; input: object; step: P0.Step; stream: C.StreamName; offset?: number }[]) => {
          const events = operations.map(({ name, input, step, stream, offset }, index) => {
            expect(request.tools.some((tool) => tool.name === name)).toBe(true)
            const id = "fixture-call-" + requests.length + "-" + index
            pending.push({ id, name, step, stream, offset })
            return LLMEvent.toolCall({ id, name, input })
          })
          const emitted = [LLMEvent.stepStart({ index: 0 }), ...events,
            LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" })]
          const category = requests.length === 1 ? "D1" : manual ? "manual-" + operations[0]!.step : (batched ? "D2-reader-batch" : "D2-reader-page")
          return Stream.fromIterable(costs.add(request, category, emitted, delivered))
        }
        if (requests.length === 1) return send([{ name: "bash", input: { command }, step: "test", stream: "combined" }])
        if (!manual && nextOffsets.size) {
          expect(request.tools.map((tool) => tool.name)).toEqual([Decision.name])
          expect(JSON.stringify(request.system)).not.toContain("verification:v1:")
          const wanted = channels.filter(([step, stream]) => nextOffsets.has(key(step, stream))).slice(0, batched ? channels.length : 1)
          return send(wanted.map(([step, stream]) => {
            const offset = nextOffsets.get(key(step, stream))!
            return { name: Decision.name, input: { step, stream, offset, limit: C.maxPageBytes }, step, stream, offset }
          }))
        }
        if (manual) {
          if (!observed.has("status:stdout")) return send([{ name: "bash", input: { command: "git status" }, step: "status", stream: "stdout" }])
          if (!observed.has("diff:stdout")) return send([{ name: "bash", input: { command: "git diff" }, step: "diff", stream: "stdout" }])
        }
        for (const [step, stream] of channels) expect(observed.get(key(step, stream))?.toString("utf8"))
          .toBe(stream === "stderr" ? "" : originals[step])
        done = verdict(observed, d1ExitZero, fingerprint.changedPaths)
        expect(done.manualReviewEligible).toBe(true)
        return Stream.fromIterable(costs.add(request, manual ? "ordinary-manual-review" : "D2-manual-review",
          fragmentFixture("text", "decision", [JSON.stringify(done)]).completeEvents, delivered))
      },
      prepare: () => Effect.die("No real provider transport in offline calibration"),
    })
    // Wrap only the actual generic registry projection boundary, AFTER successful real B2 leaf read.
    // The original managed store/retention stays real; no fake evidence page is admitted by the reader.
    const instrumentedStore = Layer.effect(ToolOutputStore.Service, Effect.gen(function* () {
      const base = yield* ToolOutputStore.Service
      return ToolOutputStore.Service.of({ ...base, bound: (input) => base.bound(input).pipe(Effect.map((result) => {
        const structured = input.output.structured as Partial<C.EvidencePage> | undefined
        if (!publicationNegative || typeof structured?.base64 !== "string" || structured.step !== "test") return result
        injections++; withheldBase64 = structured.base64
        if (negative === "revoked-after-leaf") { ownerAllowed = false; grant = false; return result }
        return { ...result, output: { ...result.output, content: [{ type: "text" as const, text: withheldMarker }] },
          ...(negative === "projection-truncated" ? { outputPaths: [path.join(root, "UNQUALIFIED_TEST_PREVIEW")] } : {}) }
      })) })
    })).pipe(Layer.provide(AppNodeBuilder.build(ToolOutputStore.nodeWithoutConfig, [[Global.node, Global.layerWith({ data: root })]])))
    const layer = Harness.layer({ client, models: SessionRunnerModel.layerWith(() => Effect.succeed(Model.make({
      id: "fixture", provider: "fake", route: route.with({ limits: { context: 100_000, output: 5000 } }),
    }))), echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({
      ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => ["unused_" + i, Tool.make({
        description: "Inert fixture", input: Schema.Struct({}), output: Schema.Struct({}), execute: () => Effect.die("Unexpected tool"),
      })])),
      bash: Tool.make({ description: "Fixture Bash", input: BashTool.Input, output: BashOutput.Output, structured: BashOutput.StructuredOutput,
        execute: (input) => Effect.succeed({ exit: 0, truncated: false, output: input.command === command ? originals.test :
          input.command === "git status" ? originals.status : input.command === "git diff" ? originals.diff : "Unexpected command" }),
        toStructuredOutput: ({ output }) => BashOutput.structured(output), toModelOutput: ({ output }) => BashOutput.content(output) }),
    }))),
    permissions: Layer.effect(PermissionV2.Service, Effect.gen(function* () {
      const base = yield* PermissionV2.Service
      return PermissionV2.Service.of({ ...base, assert: (input) => input.action === Decision.name ? Effect.void : base.assert(input) })
    })).pipe(Layer.provide(PermissionFixture.normalLayer)),
    systemContext: Harness.systemContextLayer, skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
    nodes: [ToolOutputStore.node],
    replacements: [
      [Global.node, Global.layerWith({ data: root })],
      ...(publicationNegative ? [[ToolOutputStore.node, instrumentedStore] as const] : []),
      [Snapshot.node, Layer.mock(Snapshot.Service, { capture: () => Effect.succeed(Snapshot.ID.make(fingerprint.candidateTree)), files: () => Effect.succeed([]) })],
      [P1.node, Layer.succeed(P1.Service, P1.Service.of(optimized ? { port, decision: { prepare: (req) => decisionPort?.prepare(req) ?? Effect.succeed(undefined) } } : {}))],
    ],
    })
    return await Effect.runPromise(Effect.gen(function* () {
      yield* Harness.setup
      const db = (yield* Database.Service).db
      const store = yield* ToolOutputStore.Service
      reader = VerificationEvidenceReader.make({ root: evidenceRoot, managedRoot, store, privateStore,
        inspect: () => Effect.sync(() => { inspections++; return true }), now: () => clock })
      const claims = new Set<string>()
      decisionPort = yield* Decision.makePort({ reader, privateStore,
        open: (request) => Effect.gen(function* () {
          if (!grant) return undefined
          if (!owner || request.inputID !== inputID || request.sessionID !== sessionID || executing) return false
          const rows = yield* db.select().from(SessionExecutionToolTable).where(eq(SessionExecutionToolTable.attempt_id, owner.parentAttemptID)).all().pipe(Effect.orDie)
          if (rows.length !== 3 || rows.some((r) => r.outcome !== "succeeded" || r.source !== "runtime")) return false
          const attempt = yield* db.select().from(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.id, request.decisionAttemptID)).get().pipe(Effect.orDie)
          if (attempt?.session_id !== sessionID || attempt.phase !== "preparing") return false
          claims.add(request.decisionAttemptID)
          return owner
        }),
        authorized: (admission) => Effect.gen(function* () {
          const attempt = yield* db.select().from(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.id, admission.decisionAttemptID)).get().pipe(Effect.orDie)
          return grant && claims.has(admission.decisionAttemptID) && isDeepStrictEqual(admission.scope, owner) && attempt?.session_id === sessionID &&
            (attempt.phase === "preparing" || attempt.phase === "dispatching")
        }),
      })
      yield* (yield* AgentV2.Service).transform((draft) => draft.update(AgentV2.defaultID, (info) => {
        info.native = true; info.system = AgentPrompt.maestro; info.mode = "primary"; info.steps = 20
      }))
      const sessions = yield* SessionV2.Service
      yield* sessions.prompt({ id: inputID, sessionID, prompt: Prompt.make({ text: "Verify this fixture and inspect original evidence." }), resume: false })
      const runner = yield* SessionRunner.Service
      yield* runner.run({ sessionID, force: true })
      if (windowsDenied) {
        // The ordinary provider request really settled D1, but the B2 reader could not establish
        // the owner-private POSIX namespace. No host continuation, D2 reader, or retained original.
        expect(retainAttempts).toBe(1)
        expect(inspections).toBeGreaterThan(0)
        expect(state?.phase).toBe("await-test")
        expect(committed.size).toBe(0)
        expect(pages).toBe(0)
        expect(requests).toHaveLength(4)
        expect(done?.manualReviewEligible).toBe(true)
        expect(costs.summary().calls.map((call) => call.category)).toEqual(["D1", "manual-status", "manual-diff", "ordinary-manual-review"])
        if (!owner) return yield* Effect.die("Missing original fixture scope")
        expect(yield* reader.read(owner, { step: "test", stream: "combined", offset: 0, limit: 4096 })).toBeUndefined()
        expect(yield* Effect.promise(() => readdir(managedRoot))).toEqual([])
        const manifests = yield* Effect.promise(() => readdir(evidenceRoot).catch((error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return []
          throw error
        }))
        expect(manifests).toEqual([])
        const rows = yield* db.select().from(SessionExecutionToolTable).all().pipe(Effect.orDie)
        expect(rows).toHaveLength(3)
        for (const row of rows) expect(row).toMatchObject({ name: "bash", executor: "orchestra", outcome: "succeeded", source: "runtime" })
        return
      }
      if (optimized) {
        expect(requests.length).toBe(1); expect(state?.phase).toBe("await-decision")
        executing = false; grant = true // explicit fixture owner authorization, same original input
        yield* runner.run({ sessionID, force: true })
      }
      if (publicationNegative) {
        expect(injections).toBe(1); expect(withheldBase64).toBeDefined()
        expect(requests).toHaveLength(2) // D1 plus explicit D2 invocation; no automatic follow-up inference
        const transcript = JSON.stringify(yield* sessions.context(sessionID))
        expect(transcript).toContain("Verification evidence unavailable after settlement; manual review required")
        expect(transcript).not.toContain(withheldBase64!); expect(transcript).not.toContain(withheldMarker)
        expect(transcript).not.toContain("UNQUALIFIED_TEST_PREVIEW"); expect(transcript).not.toContain('"base64"')
        expect(JSON.stringify(requests)).not.toContain(withheldBase64!)
        const rows = yield* db.select().from(SessionExecutionToolTable).all().pipe(Effect.orDie)
        expect(rows.filter((row) => row.name === Decision.name)).toHaveLength(1)
        expect(rows.find((row) => row.name === Decision.name)).toMatchObject({ outcome: "failed", source: "runtime" })
        if (!owner) return yield* Effect.die("Missing original fixture scope")
        if (negative === "revoked-after-leaf") expect(yield* reader.read(owner, { step: "test", stream: "combined", offset: 0, limit: 4096 })).toBeUndefined()
        ownerAllowed = true // fixture authority restored to prove retained originals were never erased/modified
        const retained = committed.get("test")
        expect(retained).toBeDefined(); expect(yield* reader.verifyRetained(owner, retained!.receipt)).toBe(true)
        return
      }
      if (!done) return yield* Effect.die("No actual scripted decision")
      const cost = costs.summary()
      expect(cost.requests).toBe(requests.length)
      return { ...cost, pages, decision: done }
    }).pipe(Effect.provide(layer), Effect.scoped))
  } finally { await temp[Symbol.asyncDispose]() }
}

// B2 positively attests POSIX owner and mode; Windows has no qualified owner-private namespace.
// Keep all positive calibration/publication cases unchanged on supported hosts, and exercise the refusal on Windows.
for (const heldOut of [false, true]) test.skipIf(process.platform === "win32")("paired offline verification envelope calibration: " + (heldOut ? "held-out" : "primary"), async () => {
  const manual = await arm(false, heldOut), serial = await arm(true, heldOut), batch = await arm(true, heldOut, true)
  expect(manual.decision).toEqual(serial.decision); expect(manual.decision).toEqual(batch.decision)
  expect(manual.requests).toBe(4)
  expect(serial.requests).toBe(serial.pages + 2)
  expect(serial.pages).toBe(heldOut ? 6 : 5); expect(batch.pages).toBe(serial.pages)
  expect(batch.requests).toBe(heldOut ? 4 : 3)
  // Deliberately no assertion of savings. The exact measured byte and request costs
  // include explicit D2 and every reader page, even if it is worse than manual.
  console.log(JSON.stringify({ calibration: "p1b-paired-offline", cohort: heldOut ? "held-out" : "primary", manual, serial, batch, billing: "unknown",
    fixture: "synthetic D1 and Git outputs, manual stderr declared empty; actual runner and reader transport" }))
})

for (const mode of ["revoked-after-leaf", "projection-mismatch", "projection-truncated"] as const) test.skipIf(process.platform === "win32")(
  "manual reader publication redacts unqualified post-settlement page: " + mode,
  () => arm(true, false, false, mode),
)

test.if(process.platform === "win32")("Windows B2 retention refusal preserves the ordinary manual verification route",
  () => arm(true, false, false, "windows-retention-denied"),
)
