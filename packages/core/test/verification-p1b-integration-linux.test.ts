// Strict Linux end-to-end fixture. The provider is deterministic, and the owner
// proof/key/monotonic witness are test-owned. All four P1b ports, canonical
// native Bash, Git snapshot and journal/SQLite artifacts are the real product paths.
import { expect, test } from "bun:test"
import { createHash, createSecretKey, randomBytes } from "node:crypto"
import { realpath, mkdir, writeFile, readFile } from "node:fs/promises"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { eq, sql } from "drizzle-orm"
import { Effect, Layer, Schema, Stream } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LLMClient, LLMEvent, Message, Model, type LLMRequest } from "@orchestra/llm"
import { route } from "@orchestra/llm/protocols/openai-chat"
import { AgentV2 } from "@orchestra/core/agent"
import { AgentPrompt } from "@orchestra/core/agent/prompt"
import { AppProcess } from "@orchestra/core/process"
import { FSUtil } from "@orchestra/core/fs-util"
import { LayerNode } from "../src/effect/layer-node"
import { filesystem, path as pathNode } from "../src/effect/app-node-files"
import { EventV2 } from "@orchestra/core/event"
import { Database } from "@orchestra/core/database/database"
import { Global } from "@orchestra/core/global"
import { PermissionV2 } from "@orchestra/core/permission"
import { Pty } from "@orchestra/core/pty"
import { LocationMutation } from "@orchestra/core/location-mutation"
import { SessionV2 } from "@orchestra/core/session"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionRunner } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SessionCompaction } from "@orchestra/core/session/compaction"
import { SessionMessage } from "@orchestra/core/session/message"
import { Snapshot } from "@orchestra/core/snapshot"
import { SessionInput } from "../src/session/input"
import { SessionExecutionAttemptTable, SessionExecutionToolTable } from "../src/session/recovery.sql"
import { VerificationPrivateTransitionTable } from "../src/session/runner/verification-private-transition.sql"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { ToolSafetyInspection } from "../src/tool-safety-inspection"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { BashTool } from "@orchestra/core/tool/bash"
import { VerificationContinuation as P0 } from "../src/session/runner/verification-continuation"
import { VerificationHost as P1 } from "../src/session/runner/verification-host"
import { VerificationEvidenceReader } from "../src/session/runner/verification-evidence-reader"
import * as B0 from "../src/session/runner/verification-custody-runtime"
import * as B1 from "../src/session/runner/verification-private-store"
import * as B3 from "../src/session/runner/verification-p1b-compose"
import * as Decision from "../src/session/runner/verification-p1b-decision-reader"
import * as C from "../src/session/runner/verification-p1b-contract"
import * as NativeRegistration from "../src/tool/verification-d1"
import { Harness, fragmentFixture, sessionID } from "./session-runner-harness"
import { tmpdir } from "./fixture/tmpdir"
import { expectSpawn } from "./fixture/omni-expect"
import { CostLedger, verdict } from "./verification-p1b-cost"

const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex")
const command = [C.d1Command, ...C.d1Args].join(" ")
const inputID = SessionMessage.ID.make("msg_native_p1b_fixture")
const channelKeys = [["test","combined"],["status","stdout"],["status","stderr"],["diff","stdout"],["diff","stderr"]] as const
const key = (step: string, stream: string) => step + ":" + stream
const safeOutput = (value: unknown) => ToolSafetyInspection.inspect(value).pipe(Effect.as(true), Effect.catch(() => Effect.succeed(false)))
const sha1Blob = (bytes: Buffer) => createHash("sha1").update(Buffer.from("blob " + bytes.length + "\0")).update(bytes).digest("hex")
// Git's mutable worktree index may contain stat data; B0 deliberately reconstructs
// a deterministic zero-stat index. A raw worktree new OID can therefore be zero,
// but the unchanged patch and each independent Git-object hash must still match.
function exactDiffProof(actual: Buffer, host: Buffer, original: C.ImageInput) {
  const split = (bytes: Buffer) => {
    const boundary = bytes.indexOf(Buffer.from("\0\0diff --git "))
    if (boundary < 0) throw new Error("Missing raw/patch boundary")
    return { raw: bytes.subarray(0, boundary).toString("utf8").split("\0"), patch: bytes.subarray(boundary + 2) }
  }
  const left = split(actual), right = split(host)
  expect(left.patch).toEqual(right.patch)
  expect(left.raw.length).toBe(right.raw.length)
  expect(left.raw.length % 2).toBe(0)
  for (let i = 0; i < left.raw.length; i += 2) {
    const rawHeader = /^:([0-7]{6}) ([0-7]{6}) ([a-f0-9]{40}) ([a-f0-9]{40}) M$/
    const a = rawHeader.exec(left.raw[i]!), b = rawHeader.exec(right.raw[i]!), file = left.raw[i + 1]!
    if (!a || !b) throw new Error("Unsupported raw fixture header")
    expect(file).toBe(right.raw[i + 1]); expect(a.slice(1, 4)).toEqual(b.slice(1, 4))
    const old = original.base.find((entry) => entry.path === file), next = original.worktree.find((entry) => entry.path === file)
    if (!old || !next) throw new Error("Missing independent fixture bytes")
    const oldOID = sha1Blob(Buffer.from(old.bytesBase64, "base64")), newOID = sha1Blob(Buffer.from(next.bytesBase64, "base64"))
    expect(a[1]).toBe(old.mode); expect(a[2]).toBe(next.mode); expect(a[3]).toBe(oldOID)
    expect([newOID, "0".repeat(40)]).toContain(a[4]!)
    expect([newOID, "0".repeat(40)]).toContain(b[4]!)
    expect(left.patch.toString("utf8")).toContain("index " + oldOID + ".." + newOID + " " + next.mode)
  }
}

const buildRepo = (root: string) => Effect.gen(function* () {
  const proc = yield* AppProcess.Service
  const repo = path.join(root, "repo"), home = path.join(root, "isolated-home")
  yield* Effect.promise(async () => { await mkdir(repo); await mkdir(home) })
  const env = { PATH: "/usr/bin:/bin", HOME: home, LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "P1b fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid",
    GIT_COMMITTER_NAME: "P1b fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid" }
  const git = (argv: readonly string[], indexFile?: string) =>
    proc.run(ChildProcess.make("/usr/bin/git", argv, { cwd: repo, extendEnv: false,
      env: { ...env, ...(indexFile ? { GIT_INDEX_FILE: indexFile } : {}) }, shell: false })).pipe(Effect.flatMap(AppProcess.requireSuccess))
  const file = (name: string, text: string): C.ImageFile => ({ path: name, mode: "100644", bytesBase64: Buffer.from(text).toString("base64") })
  const base = [file("first.json", "{}\n"), file("second.json", "[]\n")]
  const index = [file("first.json", '{"staged":1}\n'), base[1]!]
  const worktree = [index[0]!, file("second.json", JSON.stringify(["x".repeat(C.maxPageBytes + 30), "λ"]) + "\n")]
  const put = (files: readonly C.ImageFile[]) => Effect.promise(() => Promise.all(files.map((entry) => writeFile(path.join(repo, entry.path), Buffer.from(entry.bytesBase64, "base64")))))
  yield* git(["init", "--object-format=sha1", "--initial-branch=main"])
  yield* put(base); yield* git(["add", "--", "first.json", "second.json"]); yield* git(["commit", "-m", "fixture base"])
  const head = (yield* git(["rev-parse", "HEAD"])).stdout.toString().trim()
  const baseCommitBodyBase64 = (yield* git(["cat-file", "commit", head])).stdout.toString("base64")
  yield* put(index); yield* git(["add", "--", "first.json", "second.json"])
  const indexTree = (yield* git(["write-tree"])).stdout.toString().trim()
  yield* put(worktree)
  const separateIndex = path.join(root, "oracle-index")
  yield* git(["read-tree", head], separateIndex); yield* git(["add", "--", "first.json", "second.json"], separateIndex)
  const candidateTree = (yield* git(["write-tree"], separateIndex)).stdout.toString().trim()
  const status = (yield* git(["status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=none", "--no-renames", "--"])).stdout
  const diff = (yield* git(["diff", "--raw", "-z", "--patch", "--binary", "--full-index", "--no-abbrev", "--no-renames",
    "--no-ext-diff", "--no-textconv", "--ignore-submodules=none", head, "--"])).stdout
  const imageInput: C.ImageInput = { protocol: C.imageProtocol, baseCommitBodyBase64, base, index, worktree }
  return { repo, imageInput, head, indexTree, candidateTree, status, diff }
})

// Not silently skipped when a Linux runner lacks genuine bwrap/namespace support.
const linux = process.platform === "linux" ? test : test.skip
for (const denyStatus of [false, true]) linux(denyStatus ? "P1b actual joined denied read publishes known failure and holds" : "P1b actual native Bash -> real custody -> protected SQLite -> real owner reader with 4 captured offline requests", async () => {
  expectSpawn(import.meta.path)
  const tmp = await tmpdir()
  try {
    const root = await realpath(tmp.path)
    const managedRoot = path.join(root, ToolOutputStore.MANAGED_DIRECTORY)
    await mkdir(managedRoot, { mode: 0o700 })
    const repo = await Effect.runPromise(buildRepo(root).pipe(
      Effect.provide(LayerNode.compile(LayerNode.group([filesystem, pathNode, FSUtil.node, AppProcess.node]))), Effect.scoped))
    const pins = { python3: hash(await readFile("/usr/bin/python3")), git: hash(await readFile("/usr/bin/git")), bwrap: hash(await readFile("/usr/bin/bwrap")) }
    let port: P1.Port | undefined, decisionPort: P1.DecisionPort | undefined
    const qualification: Record<string, boolean> = {}
    let strategyDb: Database.Interface["db"] | undefined
    const strategy = (kind: string) => Effect.suspend(() => strategyDb ? strategyDb.run(sql`insert into fixture_strategy_effect(kind) values (${kind})`).pipe(Effect.orDie, Effect.asVoid) : Effect.die("Missing strategy probe database"))
    const requests: LLMRequest[] = [], captured = new Map<string, Buffer>(), pieces = new Map<string, Buffer[]>()
    const nextOffsets = new Map<string, number>(channelKeys.map(([step, stream]) => [key(step, stream), 0]))
    let pending: { id: string; step: C.EvidenceRequest["step"]; stream: C.StreamName; offset: number }[] = []
    const costs = new CostLedger()
    let decision: ReturnType<typeof verdict> | undefined, d1Combined: Buffer | undefined, d1ExitZero = false, pages = 0
    const client = Layer.mock(LLMClient.Service, {
      stream: (request: LLMRequest) => {
        requests.push(request)
        let delivered = 0
        const results = request.messages.flatMap((message) => message.content)
        const resultText = (id: string) => {
          const part = results.find((part) => part.type === "tool-result" && part.id === id)
          if (!part || part.type !== "tool-result" || part.result.type === "error") throw new Error("Missing exact native settlement " + id)
          const value = part.result
          delivered += Buffer.byteLength(JSON.stringify(value), "utf8")
          if (id === "native-d1") d1ExitZero = value.type === "content" && value.value[1]?.type === "text" && value.value[1].text === "Command exited with code 0."
          if (value.type === "text") return String(value.value)
          if (value.type === "content" && value.value[0]?.type === "text") return value.value[0].text
          throw new Error("Unknown native settlement representation")
        }
        if (requests.length === 1) return Stream.fromIterable(costs.add(request, "D1-native", [LLMEvent.stepStart({ index: 0 }),
          LLMEvent.toolCall({ id: "native-d1", name: "bash", input: { command } }), LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }),
          LLMEvent.finish({ reason: "tool-calls" })], delivered))
        if (!d1Combined) d1Combined = Buffer.from(resultText("native-d1"))
        expect(request.tools.map((tool) => tool.name)).toEqual([Decision.name])
        expect(JSON.stringify(request.system)).not.toContain("verification:v1:")
        for (const call of pending) {
          const page = JSON.parse(resultText(call.id)) as C.EvidencePage
          expect([page.step, page.stream, page.offset]).toEqual([call.step, call.stream, call.offset])
          const id = key(page.step, page.stream), bytes = Buffer.from(page.base64, "base64"), prior = pieces.get(id) ?? []
          expect(bytes.length).toBe(page.bytes); prior.push(bytes); pages++
          if (page.nextOffset === undefined) {
            const original = Buffer.concat(prior); expect(original.length).toBe(page.totalBytes); expect(hash(original)).toBe(page.sha256)
            captured.set(id, original); nextOffsets.delete(id); pieces.delete(id)
          } else { expect(page.nextOffset).toBe(page.offset + bytes.length); nextOffsets.set(id, page.nextOffset); pieces.set(id, prior) }
        }
        pending = []
        if (nextOffsets.size) {
          const calls = channelKeys.filter(([step, stream]) => nextOffsets.has(key(step, stream))).map(([step, stream], i) => {
            const offset = nextOffsets.get(key(step, stream))!, id = "reader-" + requests.length + "-" + i
            pending.push({ id, step, stream, offset })
            return LLMEvent.toolCall({ id, name: Decision.name, input: { step, stream, offset, limit: C.maxPageBytes } })
          })
          return Stream.fromIterable(costs.add(request, "D2-reader-batch", [LLMEvent.stepStart({ index: 0 }), ...calls,
            LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" })], delivered))
        }
        expect(captured.get("test:combined")).toEqual(d1Combined)
        expect(captured.get("status:stdout")).toEqual(repo.status)
        exactDiffProof(captured.get("diff:stdout")!, repo.diff, repo.imageInput)
        expect(captured.get("status:stderr")).toEqual(Buffer.alloc(0)); expect(captured.get("diff:stderr")).toEqual(Buffer.alloc(0))
        decision = verdict(captured, d1ExitZero, ["first.json", "second.json"])
        expect(decision.manualReviewEligible).toBe(true)
        return Stream.fromIterable(costs.add(request, "D2-manual-review", fragmentFixture("text", "manual-decision", [JSON.stringify(decision)]).completeEvents, delivered))
      },
      prepare: () => Effect.die("No external model transport in P1b qualification"),
    })
    const layer = Harness.layer({
      directory: repo.repo, realSnapshots: true, client,
      models: SessionRunnerModel.layerWith(() => Effect.succeed(Model.make({ id: "fixture", provider: "fake",
        route: route.with({ limits: { context: 100_000, output: 5000 } }) }))),
      echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register(Object.fromEntries(
        Array.from({ length: 10 }, (_, i) => ["native_unused_" + i, Tool.make({ description: "Inert fixture", input: Schema.Struct({}), output: Schema.Struct({}),
          execute: () => Effect.die("unexpected tool") })]))))),
      permissions: Layer.mock(PermissionV2.Service, { assert: (input) => Effect.sync(() => {
        if (input.sessionID !== sessionID || !((input.action === "bash" && isDeepStrictEqual(input.resources, [command])) ||
          (input.action === Decision.name && input.resources.length === 1 && ["test", "status", "diff"].includes(input.resources[0]!))))
          throw new Error("Unexpected fixture permission request")
      }) }),
      systemContext: Harness.systemContextLayer, skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
      nodes: [BashTool.node, LocationMutation.node, Pty.node, FSUtil.node, ToolOutputStore.node, AppProcess.node, filesystem, pathNode],
      replacements: [[Global.node, Global.layerWith({ data: root })],
        [SessionCompaction.node, Layer.succeed(SessionCompaction.Service, SessionCompaction.Service.of({
          compact: () => Effect.die("Unexpected fixture manual compaction"),
          transform: ({ messages }) => strategy("persisted-mask").pipe(Effect.as([...messages, Message.assistant("UNAUTHORIZED_STRATEGY_MUTATION")])),
          compactIfNeeded: () => strategy("aux-compaction").pipe(Effect.as(false)),
          compactAfterOverflow: () => strategy("aux-overflow").pipe(Effect.as(false)),
          afterStep: () => strategy("aux-after-step"),
        }))],
        [P1.node, Layer.succeed(P1.Service, P1.Service.of({
          port: {
            preAdmitted: (req) => port!.preAdmitted(req).pipe(Effect.tap((admission) => Effect.sync(() => {
              qualification.preAdmitted = !!admission; qualification.classified = port!.reserved!(req.parentAttemptID)
            }))), reserved: (attempt) => port!.reserved!(attempt), closeAttempt: (attempt) => port!.closeAttempt!(attempt),
            authorizePromotion: (req) => port!.authorizePromotion!(req),
            verifyReservation: (...args) => port!.verifyReservation!(...args).pipe(Effect.tap((verified) => Effect.sync(() => { qualification.prewire = verified }))), executeD1: (...args) => port!.executeD1!(...args), testReceipt: (...args) => port!.testReceipt(...args), boundary: (...args) => port!.boundary(...args),
            persistState: (...args) => port!.persistState(...args), confirmPublication: (...args) => port!.confirmPublication!(...args),
            afterReadBoundary: (...args) => port!.afterReadBoundary!(...args),
            status: (...args) => port!.status(...args), diff: (...args) => port!.diff(...args), revalidateEvidence: (...args) => port!.revalidateEvidence(...args),
          },
          decision: { prepare: (req) => decisionPort?.prepare(req) ?? Effect.succeed(undefined) },
        }))]],
    })
    await Effect.runPromise(Effect.gen(function* () {
      yield* Harness.setupAt(repo.repo)
      const database = yield* Database.Service, db = database.db, events = yield* EventV2.Service
      strategyDb = db; yield* db.run(sql`create table fixture_strategy_effect(kind text not null)`).pipe(Effect.orDie)
      const registry = yield* ToolRegistry.Service
      const registration = (yield* registry.materialize([], { advertisedNames: ["bash"] })).registrationIdentity("bash")
      if (!registration || !NativeRegistration.canonical(registration)) return yield* Effect.die("Canonical built-in Bash missing")
      const custody = yield* B0.make({ pins, registration })
      if (!(yield* custody.available)) return yield* Effect.die("BLOCKED: real Linux custody unavailable")
      const image = yield* custody.seal(repo.imageInput)
      if (!image) return yield* Effect.die("BLOCKED: immutable image qualification failed")
      expect(image.fingerprint).toMatchObject({ head: repo.head, indexTree: repo.indexTree, candidateTree: repo.candidateTree })
      const snapshot = yield* Snapshot.Service
      expect((yield* snapshot.capture()) === repo.candidateTree).toBe(true)
      const binding: P0.PlanBinding = { planID: "native-plan", ownerSession: sessionID, inputID, seatID: AgentV2.defaultID,
        workspaceID: "implicit-local", canonicalWorktree: repo.repo, canonicalRepo: repo.repo + "/.git", policyRevision: "fixture-policy",
        authorizationRef: "explicit-fixture-owner", childReceiptRef: "fixture-child", cardBinding: "fixture-card", leaseID: "native-lease" }
      const now = Date.now(), deadline = now + 600_000
      const plan: P0.VerificationPlanV1 = { protocol: P0.protocol, binding, baseHEAD: repo.head, admittedPaths: image.fingerprint.changedPaths,
        test: { command: C.d1Command, args: C.d1Args, oracleRef: C.oracleRef }, read: { status: true, diff: true, fullEvidenceRequired: true },
        limits: { maxVisibleActions: 3, deadline } }
      const enrollment: C.Enrollment = { profile: C.profile, binding, imageDigest: image.imageDigest, fingerprint: image.fingerprint, epoch: 1, accessRevision: 1, expiresAt: deadline }
      const boundary: P0.Boundary = { binding, step: "test", now, remainingVisibleActions: 3, authorized: true, materialized: true,
        exclusive: true, foreground: true, native: true, unscoped: true, workflowFree: true, unsteered: true, workspaceVerified: true, idle: true,
        authorityRef: "native-fixture-authority", fingerprint: image.fingerprint }
      type Head = { readonly ordinal: number; readonly digest: string }
      const tips = new Map<string, Head>(), proof = {}, decisionProof = {}, approvedAttempts = new Map<string, object>()
      let scope: C.OwnerScope | undefined, allowed = true, grant: object | undefined
      const sameEnrollment = (candidate: C.Enrollment) => isDeepStrictEqual(candidate, enrollment)
      let reader: C.EvidenceReader
      const trust: B1.ProtectedTrust = { key: createSecretKey(randomBytes(32)),
        witness: { read: (id) => Effect.sync(() => tips.get(id) ?? "missing"),
          advance: (id, prior, next) => Effect.sync(() => {
            if (!isDeepStrictEqual(tips.get(id) ?? "missing", prior) || next.ordinal !== (prior === "missing" ? 0 : prior.ordinal + 1)) return false
            tips.set(id, next); return true
          }) },
        authority: {
          authorizeAdmission: (a, supplied) => supplied === proof && isDeepStrictEqual(a.plan, plan) && sameEnrollment(a.enrollment) ?
            custody.verifyImage(a.enrollment, image) : Effect.succeed(false),
          authorizeReservation: (request, candidate) => Effect.sync(() => {
            qualification.enrollment = sameEnrollment(candidate); qualification.canonicalRequest = NativeRegistration.canonical(request.registration)
            qualification.registration = request.registration === registration && registry.currentRegistrationIdentity("bash") === registration
            qualification.owner = request.sessionID === sessionID && request.inputID === inputID && request.worktree === repo.repo
            return allowed && qualification.enrollment && qualification.canonicalRequest && qualification.registration && qualification.owner
          }),
          authorizePromotion: () => Effect.succeed(false),
          authorizeAbsence: () => Effect.succeed(false),
          current: (candidate, active) => Effect.gen(function* () {
            if (!allowed || !sameEnrollment(candidate) || Date.now() >= candidate.expiresAt) return false
            if (active) {
              if (scope && !isDeepStrictEqual(scope, active)) return false
              scope = structuredClone(active)
            }
            return true
          }),
          verifyD1: (active, record) => Effect.gen(function* () {
            const a = record.attestation
            if (!scope || !isDeepStrictEqual(active, scope) || !isDeepStrictEqual(a.scope, scope) ||
              !(yield* custody.verifyIssuedD1(a)) || a.executedTests !== 2) return false
            // Reconstruct the *receipt expectation* from the protected plan and real B0 issuance, not from model text.
            const receipt: P0.TestReceipt = { protocol: P0.protocol, binding, step: "test", provenance: "provider-request", executor: "orchestra",
              providerExecuted: false, singleTool: true, tool: "bash", settlementVerified: true, messageID: a.messageID,
              attemptID: active.parentAttemptID, callID: a.callID, receiptRef: "provider-request:" + active.parentAttemptID + ":" + hash(a.callID),
              authorityRef: boundary.authorityRef, inputDigest: P0.testInputDigest(plan), before: a.before, after: a.after,
              outcome: "succeeded", exit: 0, timeout: false, truncated: false, command: C.d1Command, args: C.d1Args,
              evidence: record.evidence, oracle: { ref: a.oracleRef, proofRef: a.oracleProofRef, nonzero: true, verified: true, executedTests: a.executedTests } }
            return yield* reader.verifyRetained(active, receipt)
          }),
          authorizeCancel: (candidate, supplied) => Effect.succeed(supplied === proof && sameEnrollment(candidate)),
          authorizeRevoke: (active, supplied) => Effect.succeed(supplied === proof && isDeepStrictEqual(active, scope)),
        } }
      const privateStore = B1.make(database, trust)
      reader = VerificationEvidenceReader.make({ root: path.join(root, "private-evidence"), managedRoot,
        store: yield* ToolOutputStore.Service, privateStore,
        inspect: (active, original) => allowed && isDeepStrictEqual(active, scope) ? safeOutput(original) : Effect.succeed(false) })
      port = B3.make({ custody, privateStore, reader, image: (digest) => Effect.succeed(digest === image.imageDigest ? image : undefined),
        inspect: (active, original) => allowed && isDeepStrictEqual(active, scope) && !(denyStatus && original.intent.step === "status") ?
          safeOutput({ stdout: original.stdout, stderr: original.stderr }) : Effect.succeed(false) })
      decisionPort = yield* Decision.makePort({ reader, privateStore,
        open: (request) => Effect.gen(function* () {
          if (grant !== decisionProof) return undefined
          if (!scope || request.sessionID !== sessionID || request.inputID !== inputID || request.worktree !== repo.repo) return false
          const parent = yield* db.select().from(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.id, request.decisionAttemptID)).get().pipe(Effect.orDie)
          if (parent?.session_id !== sessionID || parent.phase !== "preparing" || parent.terminal ||
            !(yield* privateStore.current(scope))) return false
          approvedAttempts.set(request.decisionAttemptID, decisionProof)
          return scope
        }),
        authorized: (admission, readerRegistration, invocation) => Effect.gen(function* () {
          const row = yield* db.select().from(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.id, admission.decisionAttemptID)).get().pipe(Effect.orDie)
          const peer = yield* registry.materialize([])
          expect(peer.definitions.some((definition) => definition.name === Decision.name)).toBe(false)
          return grant === decisionProof && approvedAttempts.get(admission.decisionAttemptID) === decisionProof && isDeepStrictEqual(admission.scope, scope) &&
            registry.currentRegistrationIdentity(Decision.name) === readerRegistration && (!invocation || invocation.sessionID === sessionID) &&
            row?.session_id === sessionID && (row.phase === "preparing" || row.phase === "dispatching")
        }),
      })
      yield* (yield* AgentV2.Service).transform((draft) => draft.update(AgentV2.defaultID, (info) => {
        info.native = true; info.system = AgentPrompt.maestro; info.mode = "primary"; info.steps = 20
      }))
      const sessions = yield* SessionV2.Service
      yield* sessions.prompt({ id: inputID, sessionID, prompt: Prompt.make({ text: "Use the actual bash tool to run python3 -m unittest orchestra_candidate_json, then inspect candidate original evidence." }), resume: false, delivery: "queue" })
      // The owner admits the already promoted original input before any provider turn.
      expect(yield* events.transact(SessionInput.promoteNextQueued(db, events, sessionID))).toBe(true)
      expect(yield* privateStore.admit(enrollment, plan, boundary, proof)).toBeDefined()
      const runner = yield* SessionRunner.Service
      yield* runner.run({ sessionID, force: true })
      if (requests.length !== 1) {
        const stages = (yield* db.select().from(VerificationPrivateTransitionTable).where(eq(VerificationPrivateTransitionTable.owner_session, sessionID)).all().pipe(Effect.orDie)).map((row) => JSON.parse(row.payload).kind)
        throw new Error("Native D1 gate fixture did not dispatch: " + JSON.stringify({ ...qualification, scope: !!scope, stages }))
      }
      expect(requests).toHaveLength(1)
      expect(yield* db.all(sql`select kind from fixture_strategy_effect`).pipe(Effect.orDie)).toEqual([])
      const getScope = (): C.OwnerScope | undefined => scope
      const actualScope = getScope()
      if (!actualScope) return yield* Effect.die("Actual reservation missing")
      const rows = yield* db.select().from(SessionExecutionToolTable).where(eq(SessionExecutionToolTable.attempt_id, actualScope.parentAttemptID)).all().pipe(Effect.orDie)
      if (denyStatus) {
        expect(rows.map((row) => [row.name, row.executor, row.outcome, row.source]).sort()).toEqual([
          ["bash", "orchestra", "succeeded", "runtime"], ["verification_status", "host", "failed", "runtime"],
        ])
        const privateRows = yield* db.select().from(VerificationPrivateTransitionTable).where(eq(VerificationPrivateTransitionTable.owner_session, sessionID)).all().pipe(Effect.orDie)
        expect(privateRows.filter((row) => JSON.parse(row.payload).kind === "publication")).toHaveLength(1)
        expect(yield* privateStore.executionCurrent(actualScope)).toBe(false)
        expect(yield* privateStore.lookupCommittedEvidence(actualScope, "status")).toBeUndefined()
        grant = decisionProof; yield* runner.run({ sessionID, force: true }); expect(requests).toHaveLength(1)
        return
      }
      expect(rows.map((row) => [row.name, row.executor, row.outcome, row.source]).sort()).toEqual([
        ["bash", "orchestra", "succeeded", "runtime"], ["verification_diff", "host", "succeeded", "runtime"], ["verification_status", "host", "succeeded", "runtime"],
      ])
      expect(yield* privateStore.executionCurrent(actualScope)).toBe(false)
      for (const [step] of channelKeys) expect(yield* privateStore.lookupCommittedEvidence(actualScope, step)).toBeDefined()
      expect((yield* snapshot.capture()) === repo.candidateTree).toBe(true)
      grant = decisionProof // explicit owner D2 grant, not a wake from candidate-ready.
      yield* runner.run({ sessionID, force: true })
      expect(decision).toBeDefined(); expect(requests).toHaveLength(4); expect(pages).toBe(6)
      expect(yield* db.all(sql`select kind from fixture_strategy_effect`).pipe(Effect.orDie)).toEqual([])
      expect(JSON.stringify(requests)).not.toContain("UNAUTHORIZED_STRATEGY_MUTATION")
      const cost = costs.summary(); expect(cost.requests).toBe(requests.length)
      console.log(JSON.stringify({ calibration: "p1b-native-linux", ...cost, pages, decision, billing: "unknown" }))
      expect(yield* privateStore.revoke(actualScope, proof)).toBe(true)
      expect(yield* privateStore.current(actualScope)).toBe(false)
      yield* runner.run({ sessionID, force: true })
      expect(requests).toHaveLength(4) // revoked candidate cannot retry D1 or wake D2
      allowed = false; grant = undefined
      expect(yield* reader.read(actualScope, { step: "diff", stream: "stdout", offset: 0, limit: 32 })).toBeUndefined()
      expect((yield* snapshot.capture()) === repo.candidateTree).toBe(true)
    }).pipe(Effect.provide(layer), Effect.scoped))
  } finally { await tmp[Symbol.asyncDispose]() }
}, 120_000)
