import { expect, test } from "bun:test"
import { createHash, generateKeyPairSync, sign } from "node:crypto"
import { writeFileSync } from "node:fs"
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { and, eq } from "drizzle-orm"
import { Effect, Exit, Layer, Tracer } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Config } from "@orchestra/core/config"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { FSUtil } from "@orchestra/core/fs-util"
import { GitCli } from "@orchestra/core/git-cli"
import { Project } from "@orchestra/core/project"
import { ReviewRepoCI } from "@orchestra/core/review-toolkit/repo-ci"
import { SessionStore } from "@orchestra/core/session"
import { SessionMessage } from "@orchestra/core/session/message"
import { SkillV2 } from "@orchestra/core/skill"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Tool } from "@orchestra/core/tool/tool"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { GovernanceEvidenceV2 } from "../src/v2/governance/evidence"
import { GovernanceRecordsV2 } from "../src/v2/governance/records"
import { MaestroSeats } from "../src/v2/seats-service"
import { MaestroApprovalTools } from "../src/v2/tools/approval"
import { MaestroToolGate } from "../src/v2/tools/gate"
import { HostedPlanProof } from "../src/v2/tools/hosted-plan-proof"
import { MaestroReviewRecords } from "../src/v2/tools/review-records"
import { session, toolsLayer, worktree } from "./fixture/v2-governance"

const exercise = Effect.fn("HostedApprovalFixture.exercise")(function* (directory: string, receipts: string) {
  const database = yield* Database.Service
  const store = yield* SessionStore.Service
  const events = yield* EventV2.Service
  const git = yield* GitCli.Service
  const config = yield* Config.Service
  const fs = yield* FSUtil.Service
  const skills = yield* SkillV2.Service
  const agents = yield* AgentV2.Service
  const fault: { duringWorkflow?: Effect.Effect<void>; duringContextRead?: Effect.Effect<void> } = {}
  const approvalGit: GitCli.Interface = {
    ...git,
    run: (args, options) => Effect.suspend(() => {
      const read = git.run(args, options)
      if (args[0] === "rev-parse" && args[1] === "HEAD" && fault.duringContextRead)
        return fault.duringContextRead.pipe(Effect.andThen(read))
      return read
    }),
  }
  const services = { db: database.db, store, events, atlas: { config, git: approvalGit, fs, skills } }
  const command = (...args: string[]) =>
    git.run(["-c", "user.name=Fixture", "-c", "user.email=fixture@example.com", "-c", "commit.gpgsign=false", ...args], {
      cwd: directory,
    }).pipe(Effect.map((result) => {
      expect(result.exitCode).toBe(0)
      return result.text().trim()
    }))
  yield* command("init", "-q", "-b", "dev")
  yield* command("config", "diff.orderFile", "/dev/null")
  yield* Effect.promise(async () => {
    await mkdir(path.join(directory, ".atlas"))
    await writeFile(path.join(directory, ".atlas", "memory.jsonl"), "{}\n")
    await writeFile(path.join(directory, "source.ts"), "export const source = 0\n")
    await writeFile(path.join(directory, "test.ts"), "export const value = 0\n")
  })
  yield* command("add", "-A")
  yield* command("commit", "-q", "-m", "baseline")
  const base = yield* command("rev-parse", "HEAD")
  yield* Effect.promise(async () => {
    await writeFile(path.join(directory, "source.ts"), "export const source = 1\n")
    await writeFile(path.join(directory, "test.ts"), "export const value = 1\n")
  })
  yield* command("add", "-A")
  yield* command("commit", "-q", "-m", "fixture plan")
  const head = yield* command("rev-parse", "HEAD")
  const tree = yield* command("rev-parse", "HEAD^{tree}")
  const key = generateKeyPairSync("ed25519")
  const environment = {
    ORCHESTRA_REVIEW_CI_REQUIRED: "1",
    ORCHESTRA_REVIEW_CI_WORKTREE: directory,
    ORCHESTRA_REVIEW_CI_DIRECTORY: receipts,
    ORCHESTRA_REVIEW_CI_PUBLIC_KEY: key.publicKey.export({ format: "der", type: "spki" }).toString("base64"),
    ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE: "/dev/null",
    ORCHESTRA_REVIEW_CI_GUARD_BASE: base,
  }
  yield* Effect.acquireRelease(
    Effect.sync(() => {
      const previous = Object.entries(environment).map(([name, value]) => {
        const prior = process.env[name]
        process.env[name] = value
        return { name, prior }
      })
      return previous
    }),
    (previous) => Effect.sync(() => {
      for (const { name, prior } of previous) {
        if (prior === undefined) {
          delete process.env[name]
          continue
        }
        process.env[name] = prior
      }
    }),
  )
  const bytes = Buffer.from(JSON.stringify({
    version: 1, platform: "linux", repository: "fixture/approval", worktree: directory, base, head, tree,
    checks: [{ id: "check", invocation: "fixture", workflow: "test-ci.yml", status: "pass", snapshot: head,
      run: 1, job: 1, attempt: 1 }],
  }))
  const receiptFile = path.join(receipts, `${head}.json`)
  const publish = (value: Buffer) => Effect.promise(() => writeFile(receiptFile, JSON.stringify({
    receipt: value.toString("base64"), signature: sign(null, value, key.privateKey).toString("base64"),
  })))
  const exactDigest = createHash("sha256").update(bytes).digest("hex")
  const signedLF = Buffer.concat([bytes, Buffer.from("\n")])
  const alternateDigest = createHash("sha256").update(signedLF).digest("hex")
  yield* publish(bytes)

  const sessionID = yield* session({ directory, agent: "maestro" })
  const current = yield* GovernanceEvidenceV2.current(git, directory)
  const info = yield* store.get(sessionID)
  if (!current || !info) return yield* Effect.die("fixture context is missing")
  const contextRecordID = EventV2.ID.make("evt_hosted_approval_context")
  const validationRecordID = EventV2.ID.make("evt_hosted_approval_validation")
  const projectID = Project.ID.global
  const field = { value: "Ship the fixture", source: "maestro" as const }
  const plan = {
    sessionID, admissionMessageID: "msg_hosted_approval_owner", methodVersion: "fixture-plan", revision: "v3" as const,
    goal: field, acceptance: [field], scope: [field], constraints: [], reviewRequirement: field,
    contextRequirement: "PENDING" as const, assumptions: [], risks: [], status: "PROPOSED" as const,
    workflowBinding: {
      publication: { projectID, documentID: "doc", activeVersionID: "version",
        immutableVersionBodyChecksum: "a".repeat(64), livePublicationChecksum: "b".repeat(64) },
      materialization: { schemaIdentifier: "RelaySprint.Sprint" as const, digest: "c".repeat(64), byteLength: 1 },
      resolvedSkills: [], parameters: { SOL_GUARD_BASE: base }, writePaths: ["source.ts", "test.ts"],
    },
  }
  const revisionHash = GovernanceRecordsV2.hash(plan)
  const planRevisionID = EventV2.ID.make(`evt_maestro_plan_revision_${revisionHash}`)
  const contextHash = GovernanceRecordsV2.hash(current)
  const workCard = `fixture work card\n${HostedPlanProof.checkID}: ${exactDigest}`
  yield* events.publish(MaestroEvent.PlanRevision.RecordedV3, {
    ...plan, id: planRevisionID, revisionHash, createdAt: 1,
  }, { id: planRevisionID })
  yield* events.publish(MaestroEvent.Context.Recorded, {
    id: contextRecordID, sessionID, planRevisionID, projectID, directory, mode: "UNGROUNDED",
    branch: current.branch, headSHA: head, changedPaths: [], currentEvidenceIdentityHash: contextHash,
    contextHash, status: "CURRENT", createdAt: 1,
  }, { id: contextRecordID })
  const shared = { sessionID, projectID, routedMemberID: "backend", workCardHash: MaestroReviewRecords.workCardHash(workCard),
    rosterHash: "fixture-roster", grantHash: "fixture-grant", reviewPolicyHash: "fixture-policy" }
  const validation = yield* events.publish(MaestroEvent.Validation.RecordedV3, {
    ...shared, planRevisionID, contextRecordID, contextHash, reviewBaseSHA: base, workCardID: "fixture-card", workCard,
    actor: MaestroReviewRecords.actor(info, "maestro"), validatorID: "maestro", validatorVersion: "fixture",
    checks: [{ id: HostedPlanProof.checkID, status: "PASS", detail: exactDigest }], outcome: "VALID",
  }, { id: validationRecordID })
  const recordReview = (hostedChecksDigest: string) => events.publish(MaestroEvent.Review.ReceivedV2, {
    ...shared, validationRecordID, actor: MaestroReviewRecords.actor(info, "lucy"), reviewerID: "lucy",
    reviewMethodVersion: "review-v2/plan/standard", verdict: "APPROVE", findings: [], stage: "plan",
    hostedChecksDigest,
    artifact: { workCardHash: shared.workCardHash, sha256: "d".repeat(64), baseSHA: base, headSHA: head,
      worktree: directory, changedPaths: ["source.ts", "test.ts"] },
  })
  yield* recordReview(exactDigest)

  const definition = MaestroApprovalTools.tools({
    services, gate: MaestroToolGate.make(agents, MaestroSeats.make(["backend", "lucy"])),
    verifyWorkflow: () => Effect.suspend(() => fault.duringWorkflow ?? Effect.void),
  })[MaestroApprovalTools.names.present]
  const input = {
    planRevisionID, contextRecordID, validationRecordID, contextHash, revisionHash,
    validationHash: MaestroReviewRecords.hash({ id: validationRecordID, ...validation.data }),
    policyHash: shared.reviewPolicyHash, intent: { subagentType: "backend", prompt: "Do the fixture work" },
    methodVersion: "fixture-presentation", plan: field.value, provenance: "fixture", assumptions: [],
    validationLedger: "guard: PASS", contextState: "CURRENT",
  }
  const present = Tool.settle(definition, { type: "tool-call", id: "call_present", name: MaestroApprovalTools.names.present,
    input }, { sessionID, agent: AgentV2.ID.make("maestro"), assistantMessageID: SessionMessage.ID.make("msg_present"),
    toolCallID: "call_present" })
  const records = database.db.select().from(EventV2.EventTable).where(and(
    eq(EventV2.EventTable.aggregate_id, sessionID),
    eq(EventV2.EventTable.type, EventV2.versionedType(MaestroEvent.Approval.Presented.type, 1)),
  )).all().pipe(Effect.orDie)

  yield* publish(signedLF)
  const resigned = yield* Effect.promise(() => ReviewRepoCI.capture({ worktree: directory, head, base }))
  expect(resigned).toMatchObject({ digest: alternateDigest })
  expect((yield* Effect.flip(present)).message).toBe("Approval presentation requires lucy APPROVE")
  expect(yield* records).toHaveLength(0)

  yield* recordReview(alternateDigest)
  expect(yield* MaestroReviewRecords.findReview(services, sessionID, validationRecordID)).toMatchObject({
    verdict: "APPROVE",
    hostedChecksDigest: alternateDigest,
  })
  expect((yield* Effect.flip(present)).message).toContain("WORKFLOW_HOSTED_PLAN_PAYLOAD_MISMATCH")
  expect(yield* records).toHaveLength(0)
  yield* recordReview(exactDigest)

  for (const mutation of [publish(signedLF), Effect.promise(() => unlink(receiptFile))]) {
    yield* publish(bytes)
    fault.duringWorkflow = mutation
    expect((yield* Effect.flip(present)).message).toBe("Approval presentation requires the same current lucy APPROVE")
    expect(yield* records).toHaveLength(0)
  }
  yield* publish(bytes)
  fault.duringWorkflow = command("commit", "--allow-empty", "-q", "-m", "move checkout HEAD").pipe(Effect.asVoid, Effect.orDie)
  expect((yield* Effect.flip(present)).message).toContain("Approval presentation context is stale")
  expect(yield* command("rev-parse", "HEAD")).not.toBe(head)
  expect(yield* command("rev-parse", "HEAD^{tree}")).toBe(tree)
  expect(yield* records).toHaveLength(0)
  yield* command("update-ref", "HEAD", head)

  const order = yield* command("diff", "--name-status", base, head)
  const drift = path.join(receipts, "same-order")
  yield* Effect.promise(() => writeFile(drift, "source.ts\ntest.ts\n"))
  const driftOrder = command("config", "diff.orderFile", drift).pipe(Effect.asVoid, Effect.orDie)
  const driftDuringContextRead = Effect.sync(() => {
    fault.duringContextRead = driftOrder
  })
  for (const mutation of [driftOrder, driftDuringContextRead]) {
    fault.duringWorkflow = mutation
    expect((yield* Effect.flip(present)).message).toContain("WORKFLOW_GIT_ORDER_CHANGED")
    expect(yield* command("diff", "--name-status", base, head)).toBe(order)
    expect(yield* records).toHaveLength(0)
    delete fault.duringContextRead
    yield* command("config", "diff.orderFile", "/dev/null")
  }

  delete fault.duringWorkflow
  const guardObject = path.join(directory, ".git", "objects", base.slice(0, 2), base.slice(2))
  expect(yield* command("cat-file", "-t", base)).toBe("commit")
  const guardBytes = yield* Effect.promise(() => readFile(guardObject))
  const approvingReview = yield* MaestroReviewRecords.findReview(services, sessionID, validationRecordID)
  expect(approvingReview).toMatchObject({ verdict: "APPROVE", hostedChecksDigest: exactDigest })
  const rejectMissingGuard = (presentationCount: number) => Effect.gen(function* () {
    fault.duringWorkflow = Effect.promise(() => unlink(guardObject))
    expect((yield* Effect.flip(present)).message).toContain("WORKFLOW_GUARD_BASE_UNAVAILABLE")
    expect(yield* records).toHaveLength(presentationCount)
    expect(yield* GovernanceEvidenceV2.current(git, directory)).toEqual(current)
    expect(yield* MaestroReviewRecords.findReview(services, sessionID, validationRecordID)).toEqual(approvingReview)
    yield* Effect.promise(() => writeFile(guardObject, guardBytes))
    delete fault.duringWorkflow
  })

  const source = path.join(directory, "source.ts")
  const sourceBefore = yield* Effect.promise(() => readFile(source))
  const memory = path.join(directory, ".atlas", "memory.jsonl")
  const memoryBefore = yield* Effect.promise(() => readFile(memory))
  const untracked = path.join(directory, ".atlas", "orientation.jsonl")
  const receiptBefore = yield* Effect.promise(() => readFile(receiptFile))
  const mutations = [
    {
      file: source, contents: "export const source = 200\n", expectedStatus: "M source.ts",
      expectedError: "Approval presentation context is stale",
      restore: () => writeFile(source, sourceBefore),
    },
    {
      file: memory, contents: '{}\n{"note":"new memory"}\n', expectedStatus: "M .atlas/memory.jsonl",
      expectedError: "WORKFLOW_APPROVAL_WORKTREE_DIRTY",
      restore: () => writeFile(memory, memoryBefore),
    },
    {
      file: untracked, contents: '{"note":"new untracked orientation"}\n', expectedStatus: "?? .atlas/orientation.jsonl",
      expectedError: "WORKFLOW_APPROVAL_WORKTREE_DIRTY",
      restore: () => unlink(untracked),
    },
  ]
  const rejectFinalLookupDrift = (presentationCount: number) => Effect.forEach(mutations, (mutation) =>
    Effect.gen(function* () {
      const lookedUp: unknown[] = []
      // Apply the write as the second real signed lookup completes, before its caller checks the checkout again.
      const tracer = Tracer.make({ span: (options) => new class extends Tracer.NativeSpan {
        override end(time: bigint, exit: Exit.Exit<unknown, unknown>) {
          super.end(time, exit)
          if (this.name !== "MaestroReviewRecords.findReview" || !Exit.isSuccess(exit)) return
          lookedUp.push(exit.value)
          if (lookedUp.length === 2) writeFileSync(mutation.file, mutation.contents)
        }
      }(options) })
      expect((yield* Effect.flip(present.pipe(Effect.withTracer(tracer)))).message).toContain(mutation.expectedError)
      expect(lookedUp).toEqual([approvingReview, approvingReview])
      expect(yield* Effect.promise(() => readFile(receiptFile))).toEqual(receiptBefore)
      expect(yield* command("rev-parse", "HEAD")).toBe(head)
      expect(yield* command("rev-parse", "HEAD^{tree}")).toBe(tree)
      expect(yield* command("config", "--get", "diff.orderFile")).toBe("/dev/null")
      expect(yield* command("status", "--porcelain=v1", "--untracked-files=all")).toBe(mutation.expectedStatus)
      expect(yield* records).toHaveLength(presentationCount)
      if (mutation.file !== source)
        expect(yield* GovernanceEvidenceV2.current(git, directory)).toEqual(current)
      yield* Effect.promise(mutation.restore)
      expect(yield* command("status", "--porcelain=v1", "--untracked-files=all")).toBe("")
      expect(yield* GovernanceEvidenceV2.current(git, directory)).toEqual(current)
    }),
  )

  yield* rejectMissingGuard(0)
  yield* rejectFinalLookupDrift(0)
  const rendered = yield* present
  expect(rendered.content).toEqual([{ type: "text", text: expect.stringContaining("Maestro plan approval") }])
  expect(yield* records).toHaveLength(1)
  yield* rejectMissingGuard(1)
  yield* rejectFinalLookupDrift(1)
  expect(yield* present).toEqual(rendered)
  expect(yield* records).toHaveLength(1)

  fault.duringWorkflow = publish(signedLF)
  expect((yield* Effect.flip(present)).message).toBe("Approval presentation requires the same current lucy APPROVE")
  expect(yield* records).toHaveLength(1)
  yield* publish(bytes)
  fault.duringWorkflow = driftDuringContextRead
  expect((yield* Effect.flip(present)).message).toContain("WORKFLOW_GIT_ORDER_CHANGED")
  expect(yield* command("diff", "--name-status", base, head)).toBe(order)
  expect(yield* records).toHaveLength(1)
  delete fault.duringContextRead
  delete fault.duringWorkflow
  yield* command("config", "diff.orderFile", "/dev/null")
  expect(yield* present).toEqual(rendered)
  expect(yield* records).toHaveLength(1)
})

test.skipIf(process.platform !== "linux")("native approval fences hosted evidence and same-output Git order drift at presentation", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const directory = yield* worktree
    const receipts = yield* worktree
    yield* exercise(directory, receipts).pipe(Effect.provide(Layer.mergeAll(
      toolsLayer(directory),
      Layer.mock(SkillV2.Service, { list: () => Effect.succeed([]) }),
      Layer.mock(AgentV2.Service, {
        get: (id) => Effect.succeed(id === AgentV2.defaultID ? AgentV2.Info.empty(id) : undefined),
      }),
    )))
  })))
})
