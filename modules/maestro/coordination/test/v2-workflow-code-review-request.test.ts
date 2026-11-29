import { expect, test } from "bun:test"
import { createHash, generateKeyPairSync, sign } from "node:crypto"
import { unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { DateTime, Effect, Layer, Option, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Config } from "@orchestra/core/config"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { EventV2 } from "@orchestra/core/event"
import { FSUtil } from "@orchestra/core/fs-util"
import { GitCli } from "@orchestra/core/git-cli"
import { ModelV2 } from "@orchestra/core/model"
import { PermissionV2 } from "@orchestra/core/permission"
import { AppProcess } from "@orchestra/core/process"
import { Project } from "@orchestra/core/project"
import { ProviderV2 } from "@orchestra/core/provider"
import type { RelayWorkflowSession } from "@orchestra/core/relay-workflow-session"
import { ReviewRepoCI } from "@orchestra/core/review-toolkit/repo-ci"
import { SessionStore, SessionV2 } from "@orchestra/core/session"
import { SessionExecution } from "@orchestra/core/session/execution"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionMessageTable } from "@orchestra/core/session/sql"
import { SkillV2 } from "@orchestra/core/skill"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Tool } from "@orchestra/core/tool/tool"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { GovernanceDispatchV2 } from "../src/v2/governance/dispatch"
import { GovernanceEvidenceV2 } from "../src/v2/governance/evidence"
import { GovernanceRecordsV2 } from "../src/v2/governance/records"
import { WorkflowGateV2 } from "../src/v2/governance/workflow"
import { MaestroSeats } from "../src/v2/seats-service"
import { MaestroToolGate } from "../src/v2/tools/gate"
import { HostedPlanProof } from "../src/v2/tools/hosted-plan-proof"
import { MaestroReviewRecords } from "../src/v2/tools/review-records"
import { MaestroReviewTools } from "../src/v2/tools/review"
import { WorkflowRecordsV2 } from "../src/v2/workflow/records"
import { WorkflowReviewV2 } from "../src/v2/workflow/review"
import { session, toolsLayer, worktree } from "./fixture/v2-governance"

const exercise = Effect.fn("HostedCodeReviewRequest.exercise")(function* (directory: string, receipts: string) {
  const { db } = yield* Database.Service
  const store = yield* SessionStore.Service
  const events = yield* EventV2.Service
  const git = yield* GitCli.Service
  const agents = yield* AgentV2.Service
  const sessions = yield* SessionV2.Service
  const services = { db, store, events, atlas: { git, config: yield* Config.Service, fs: yield* FSUtil.Service, skills: yield* SkillV2.Service } }
  const command = (...args: string[]) => git.run([
    "-c", "user.name=Fixture", "-c", "user.email=fixture@example.com", "-c", "commit.gpgsign=false", ...args,
  ], { cwd: directory }).pipe(Effect.map((result) => {
    expect(result.exitCode).toBe(0)
    return result.text().trim()
  }))
  const source = path.join(directory, "source.ts")
  yield* command("init", "-q", "-b", "dev")
  yield* Effect.promise(() => writeFile(source, "export const value = 1\n"))
  yield* Effect.promise(() => writeFile(path.join(directory, "package.json"), JSON.stringify({
    name: "review-fixture", scripts: { "test:ci": "exit 98" },
  })))
  yield* command("add", "-A")
  yield* command("commit", "-q", "-m", "baseline")
  const base = yield* command("rev-parse", "HEAD")
  yield* Effect.promise(() => writeFile(path.join(directory, "plan.md"), "# Reviewed plan\n"))
  yield* command("add", "-A")
  yield* command("commit", "-q", "-m", "plan")
  const head = yield* command("rev-parse", "HEAD")
  const tree = yield* command("rev-parse", "HEAD^{tree}")
  const projectID = Project.ID.global
  const sessionID = yield* session({ directory, agent: "maestro" })
  const parent = yield* store.get(sessionID)
  const current = yield* GovernanceEvidenceV2.current(git, directory)
  if (!parent || !current) return yield* Effect.die("fixture parent or Git context is missing")
  const contextRecordID = EventV2.ID.make("evt_fixture_workflow_context")
  const validationRecordID = EventV2.ID.make("evt_fixture_workflow_validation")
  const field = { value: "Ship the fixture", source: "maestro" as const }
  const workflowBinding = {
    publication: { projectID, documentID: "doc", activeVersionID: "version",
      immutableVersionBodyChecksum: "a".repeat(64), livePublicationChecksum: "b".repeat(64) },
    materialization: { schemaIdentifier: "RelaySprint.Sprint" as const, digest: "c".repeat(64), byteLength: 1 },
    resolvedSkills: [], parameters: { SOL_GUARD_BASE: base }, writePaths: ["source.ts"],
  }
  const plan = {
    sessionID, admissionMessageID: "msg_fixture_owner", methodVersion: "fixture-plan", revision: "v3" as const,
    goal: field, acceptance: [field], scope: [field], constraints: [], reviewRequirement: field,
    contextRequirement: "PENDING" as const, assumptions: [], risks: [], status: "PROPOSED" as const, workflowBinding,
  }
  const revisionHash = GovernanceRecordsV2.hash(plan)
  const planRevisionID = EventV2.ID.make(`evt_maestro_plan_revision_${revisionHash}`)
  const contextHash = GovernanceRecordsV2.hash(current)
  const key = generateKeyPairSync("ed25519")
  const environment = {
    ORCHESTRA_REVIEW_CI_REQUIRED: "1", ORCHESTRA_REVIEW_CI_WORKTREE: directory, ORCHESTRA_REVIEW_CI_DIRECTORY: receipts,
    ORCHESTRA_REVIEW_CI_PUBLIC_KEY: key.publicKey.export({ format: "der", type: "spki" }).toString("base64"),
  }
  yield* Effect.acquireRelease(
    Effect.sync(() => {
      const prior = Object.keys(environment).map((name) => ({ name, value: process.env[name] }))
      Object.assign(process.env, environment)
      return prior
    }),
    (prior) => Effect.sync(() => {
      for (const entry of prior) {
        if (entry.value === undefined) delete process.env[entry.name]
        if (entry.value !== undefined) process.env[entry.name] = entry.value
      }
    }),
  )
  const signReceipt = (receipt: { base: string; head: string; tree: string; holdChallenge?: string }) => Effect.promise(async () => {
    const bytes = Buffer.from(JSON.stringify({
      version: 1, platform: "linux", repository: "fixture/review", worktree: directory, ...receipt,
      checks: [{ id: "repo:bun run test:ci", invocation: "fixture", workflow: "test-ci.yml", status: "pass",
        snapshot: head, run: 1, job: 1, attempt: 1 }],
    }))
    await writeFile(path.join(receipts, `${receipt.head}.json`), JSON.stringify({
      receipt: bytes.toString("base64"), signature: sign(null, bytes, key.privateKey).toString("base64"),
    }))
    const digest = createHash("sha256").update(bytes).digest("hex")
    expect(await ReviewRepoCI.capture({ worktree: directory, base: receipt.base, head: receipt.head })).toMatchObject({ digest })
    return digest
  })
  const planDigest = yield* signReceipt({ base, head, tree })
  const workCard = "fixture work card\n06-hosted-plan-payload: " + planDigest
  yield* events.publish(MaestroEvent.PlanRevision.RecordedV3, { ...plan, id: planRevisionID, revisionHash, createdAt: 1 }, { id: planRevisionID })
  yield* events.publish(MaestroEvent.Context.Recorded, {
    id: contextRecordID, sessionID, planRevisionID, projectID, directory, mode: "UNGROUNDED", branch: current.branch,
    headSHA: head, changedPaths: [], currentEvidenceIdentityHash: contextHash, contextHash, status: "CURRENT", createdAt: 1,
  }, { id: contextRecordID })
  const binding = { sessionID, projectID, routedMemberID: "backend", workCardHash: MaestroReviewRecords.workCardHash(workCard),
    rosterHash: "d".repeat(64), grantHash: "e".repeat(64), reviewPolicyHash: "f".repeat(64) }
  const actor = MaestroReviewRecords.actor(parent, "maestro")
  yield* events.publish(MaestroEvent.Validation.RecordedV3, {
    ...binding, planRevisionID, contextRecordID, contextHash, reviewBaseSHA: base, workCardID: "fixture-card", workCard,
    actor, validatorID: "maestro", validatorVersion: "fixture", outcome: "VALID",
    checks: [{ id: HostedPlanProof.checkID, status: "PASS", detail: planDigest }],
  }, { id: validationRecordID })
  yield* events.publish(MaestroEvent.Review.ReceivedV2, {
    ...binding, actor: MaestroReviewRecords.actor(parent, "lucy"), validationRecordID, reviewerID: "lucy",
    reviewMethodVersion: "review-v2/plan/standard", verdict: "APPROVE", findings: [], stage: "plan", hostedChecksDigest: planDigest,
    artifact: { workCardHash: binding.workCardHash, sha256: "a".repeat(64), baseSHA: base,
      headSHA: head, worktree: directory, changedPaths: ["plan.md"] },
  })
  const approvalMessageID = "msg_fixture_approval"
  const authorizationID = EventV2.ID.make(`evt_maestro_authorization_${createHash("sha256")
    .update(`${sessionID}\0${validationRecordID}\0${approvalMessageID}`).digest("hex")}`)
  const childID = yield* session({ directory, agent: "backend", parentID: sessionID,
    id: GovernanceDispatchV2.childSessionID(authorizationID) })
  const bound = {
    executionSessionID: childID, authorityMessageID: SessionMessage.ID.make("msg_fixture_dispatch"), authorityCallID: "call_fixture_task",
    token: "fixture-arm", binding: { definition: workflowBinding, planRevisionID, executionSessionID: childID,
      authoritySessionID: sessionID, logicalTaskID: `task_${childID}` },
  }
  yield* events.publish(MaestroEvent.Task.WorkflowBound, bound, { id: WorkflowGateV2.eventID(childID) })
  const time = DateTime.makeUnsafe(1)
  const reply = SessionMessage.Assistant.make({ id: SessionMessage.ID.make("msg_fixture_held_reply"), type: "assistant",
    agent: "backend", model: { id: ModelV2.ID.make("fixture"), providerID: ProviderV2.ID.make("fixture") },
    content: [], time: { created: time, completed: time }, finish: "stop" })
  const encoded = Schema.encodeSync(SessionMessage.Message)(reply)
  yield* db.insert(SessionMessageTable).values({ id: reply.id, session_id: childID, type: reply.type,
    seq: 1, time_created: 1, data: encoded }).run().pipe(Effect.orDie)

  yield* Effect.promise(() => writeFile(source, "export const value = 2\n"))
  const result = yield* WorkflowReviewV2.result(git, {
    worktree: directory, base: head, writePaths: workflowBinding.writePaths, maxOutputBytes: 1024 * 1024,
  })
  if (result.status !== "ready") return yield* Effect.die(`fixture did not produce a ready result: ${result.status}`)
  const expected = { position: "fixture-final", attempt: 0, ledgerSeq: 3 }
  const view: { value: RelayWorkflowSession.Current["view"] } = {
    value: { ...expected, state: "active", index: 0, wp: "fixture-final", instructions: "" },
  }
  let analyzed = 0
  const rotateDuringAnalysis: { effect?: Effect.Effect<unknown> } = {}
  const definition = MaestroReviewTools.tools({
    services, gate: MaestroToolGate.make(agents, MaestroSeats.make(["backend", "lucy"])),
    permission: yield* PermissionV2.Service, sessions: Option.some(sessions), execution: Option.some(yield* SessionExecution.Service),
    processes: yield* AppProcess.Service,
    workflowHost: Option.some({ current: (candidate) => Effect.sync(() => {
      expect(candidate).toEqual(bound)
      return { token: bound.token, binding: bound.binding, view: view.value }
    }) }),
    analyze: () => Effect.gen(function* () {
      analyzed++
      if (rotateDuringAnalysis.effect) yield* rotateDuringAnalysis.effect
      return { checks: [], items: {}, retained: { uri: "fixture", total: 0, unread: {} } }
    }),
  })[MaestroReviewTools.names.request]
  const request = Tool.settle(definition, { type: "tool-call", id: "call_review", name: MaestroReviewTools.names.request,
    input: { validationRecordID, workCard, reviewMethodVersion: "review-v2/code/standard", stage: "code", tier: "standard" },
  }, { sessionID, agent: AgentV2.defaultID, assistantMessageID: SessionMessage.ID.make("msg_fixture_review"), toolCallID: "call_review" })
  const refused = (reason: string) => Effect.map(Effect.flip(request), (error) => expect(error.message).toContain(reason))
  const candidate = { base: head, head: result.tree, tree: result.tree }
  const wrongChallenge = "0".repeat(32)
  yield* signReceipt({ ...candidate, holdChallenge: wrongChallenge })
  yield* refused("WORKFLOW_CODE_REVIEW_TARGET_UNRECORDED")
  yield* WorkflowRecordsV2.recordReviewHeld(services, {
    executionSessionID: childID, token: bound.token, settlement: { assistantMessageID: reply.id, expected },
    target: { validationRecordID, resultTree: result.tree, hostedProofRequired: true },
  })
  const hold = yield* WorkflowRecordsV2.reviewHoldAt(db, { executionSessionID: childID, token: bound.token, expected })
  if (!hold?.challenge) return yield* Effect.die("fixture host did not record a challenge")
  yield* signReceipt({ ...candidate, holdChallenge: hold.challenge })
  yield* refused("WORKFLOW_CODE_REVIEW_TARGET_UNRECORDED")
  const taskIntentHash = GovernanceDispatchV2.taskIntentHash({ subagentType: "backend", prompt: "Do the fixture work" })
  yield* events.publish(MaestroEvent.Authorization.Granted, {
    ...binding, approvalMessageID, validationRecordID, actor, reviewerID: "lucy", taskIntentHash, methodVersion: "fixture",
  }, { id: authorizationID })
  yield* events.publish(MaestroEvent.Dispatch.ReservedV2, { sessionID, projectID, authorizationID, childSessionID: childID,
    routedMemberID: "backend", taskIntentHash, permission: [],
  }, { id: GovernanceDispatchV2.reservationID(authorizationID) })
  expect(yield* WorkflowRecordsV2.dispatchValidation(db, bound, projectID)).toBe(validationRecordID)

  view.value = { ...view.value, ledgerSeq: expected.ledgerSeq + 1 }
  yield* refused("WORKFLOW_CODE_REVIEW_TARGET_UNRECORDED")
  view.value = { ...view.value, ledgerSeq: expected.ledgerSeq }
  yield* Effect.promise(() => unlink(path.join(receipts, `${result.tree}.json`)))
  yield* refused("WORKFLOW_COLD_REVIEW_HOSTED_PROOF_MISSING")
  yield* signReceipt({ ...candidate, holdChallenge: wrongChallenge })
  yield* refused("WORKFLOW_HOSTED_C_CHALLENGE_MISMATCH")
  expect(analyzed).toBe(0)

  yield* signReceipt({ ...candidate, holdChallenge: hold.challenge })
  rotateDuringAnalysis.effect = signReceipt({ ...candidate, holdChallenge: wrongChallenge })
  yield* refused("WORKFLOW_COLD_REVIEW_HOSTED_PROOF_MISSING")
  delete rotateDuringAnalysis.effect
  yield* signReceipt({ ...candidate, holdChallenge: hold.challenge })
  // The only call that reaches the injected Session-creation boundary has the exact active signed C.
  yield* refused(`Session ${sessionID} is not available`)
  expect(analyzed).toBe(2)
})

test.skipIf(process.platform !== "linux")("hosted code review requires its exact authorized native hold before Lucy fans out", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const directory = yield* worktree
    const receipts = yield* worktree
    let created = 0
    const unusedRevert = () => Effect.die("Review admission does not revert a Session")
    yield* exercise(directory, receipts).pipe(Effect.provide(Layer.mergeAll(
      toolsLayer(directory), AppNodeBuilder.build(AppProcess.node),
      Layer.mock(AgentV2.Service, { get: (id) => Effect.succeed(id === AgentV2.defaultID ? AgentV2.Info.empty(id) : undefined) }),
      Layer.mock(SkillV2.Service, { list: () => Effect.succeed([]) }),
      Layer.mock(SessionExecution.Service, {}), Layer.mock(PermissionV2.Service, {}),
      Layer.mock(SessionV2.Service, {
        create: (input) => Effect.suspend(() => {
          created++
          return Effect.fail(new SessionV2.NotFoundError({ sessionID: input.id ?? SessionV2.ID.make("ses_fixture_lucy") }))
        }),
        revert: { stage: unusedRevert, clear: unusedRevert, commit: unusedRevert },
      }),
    )))
    expect(created).toBe(1)
  })))
})
