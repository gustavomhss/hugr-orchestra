import { expect } from "bun:test"
import { createHash, generateKeyPairSync, sign } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { and, eq } from "drizzle-orm"
import { DateTime, Effect, Layer, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Config } from "@orchestra/core/config"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { FSUtil } from "@orchestra/core/fs-util"
import { GitCli } from "@orchestra/core/git-cli"
import { ModelV2 } from "@orchestra/core/model"
import { Project } from "@orchestra/core/project"
import { ProviderV2 } from "@orchestra/core/provider"
import { Relay } from "@orchestra/core/relay"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { AuthoringGraph } from "@orchestra/relay/authoring/graph"
import { AuthoringStore } from "@orchestra/relay/authoring/store"
import { ReviewRouting } from "@orchestra/core/review/routing"
import { SessionSchema, SessionStore } from "@orchestra/core/session"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionMessageTable } from "@orchestra/core/session/sql"
import { SkillV2 } from "@orchestra/core/skill"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { TaskTool } from "@orchestra/core/tool/task"
import { Tool } from "@orchestra/core/tool/tool"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { taskHash } from "../../src/task-hash"
import { UpstreamResult } from "../../src/upstream-result"
import { GovernanceEvidenceV2 } from "../../src/v2/governance/evidence"
import { GovernanceRecordsV2 } from "../../src/v2/governance/records"
import { LogicalTaskV2 } from "../../src/v2/governance/logical-task"
import { ReviewResultV2 } from "../../src/v2/governance/review-result"
import { MaestroSeats } from "../../src/v2/seats-service"
import { MaestroApprovalTools } from "../../src/v2/tools/approval"
import { MaestroToolGate } from "../../src/v2/tools/gate"
import { HostedPlanProof } from "../../src/v2/tools/hosted-plan-proof"
import { MaestroReviewRecords } from "../../src/v2/tools/review-records"
import { ReviewRoundV2 } from "../../src/v2/tools/review-round"
import { WorkflowRelayV2 } from "../../src/v2/workflow/relay"
import { UpstreamProvenanceV2 } from "../../src/v2/workflow/upstream-provenance"
import { session, toolsLayer, worktree } from "./v2-governance"

type Options = {
  readonly realPublication?: boolean
  readonly registeredTools?: boolean
  readonly nativeDatabase?: string
  readonly alternatePayload?: boolean
  readonly alternateCard?: boolean
  readonly literalTuiFiles?: boolean
}

const setup = Effect.fn("HostedApprovalFixture.setup")(function* (
  directory: string, receipts: string, globalData: string, options: Options,
) {
  const database = yield* Database.Service
  const store = yield* SessionStore.Service
  const events = yield* EventV2.Service
  const git = yield* GitCli.Service
  const config = yield* Config.Service
  const fs = yield* FSUtil.Service
  const skills = yield* SkillV2.Service
  const agents = yield* AgentV2.Service
  if (options.registeredTools) yield* agents.transform((draft) => {
    draft.update(AgentV2.defaultID, () => {})
  })
  const fault: {
    duringWorkflow?: Effect.Effect<void>
    duringContextRead?: Effect.Effect<void>
    afterWorkflowRead?: Effect.Effect<void>
    afterProtectedRender?: Effect.Effect<void>
  } = {}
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
    if (options.literalTuiFiles) {
      await mkdir(path.join(directory, "packages/tui/src/util"), { recursive: true })
      await mkdir(path.join(directory, "packages/tui/test/util"), { recursive: true })
      await writeFile(path.join(directory, "packages/tui/src/util/error.ts"),
        await readFile(new URL("../../../../../packages/tui/src/util/error.ts", import.meta.url)))
      await writeFile(path.join(directory, "packages/tui/test/util/error.test.ts"),
        await readFile(new URL("../../../../../packages/tui/test/util/error.test.ts", import.meta.url)))
    }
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
  const payloadDigest = options.alternatePayload ? alternateDigest : exactDigest
  yield* publish(options.alternatePayload ? signedLF : bytes)

  const sessionID = yield* session({ directory, agent: "maestro" })
  const current = yield* GovernanceEvidenceV2.current(git, directory)
  const info = yield* store.get(sessionID)
  if (!current || !info) return yield* Effect.die("fixture context is missing")
  const contextRecordID = EventV2.ID.make("evt_hosted_approval_context")
  const validationRecordID = EventV2.ID.make("evt_hosted_approval_validation")
  const projectID = Project.ID.global
  // The store is fixture-owned, outside the clean checkout, and never uses the live Relay data directory.
  const publication = options.realPublication || options.registeredTools ? yield* Effect.gen(function* () {
    const authoringDirectory = options.registeredTools
      ? (yield* Relay.Service).paths.root
      : path.join(receipts, "authoring")
    const authoring = yield* AuthoringStore.open(authoringDirectory, projectID)
    const saved = yield* authoring.save({ body: yield* AuthoringGraph.project("Synthetic approval publication", {
      retry_budget: 0,
      work_packages: [{ id: "work", instructions: "Perform synthetic fixture work.",
        checklist: [{ id: "review", host_check: "cold-review" }] }],
    }) })
    yield* authoring.publish(saved.id, saved.versionId)
    const port: RelayWorkflowBinding.PublicationPort = {
      projectID, use: (read) => read(authoring),
      protect: (read) => AuthoringStore.protect(authoringDirectory, projectID, read),
      skills: () => Effect.die("Fixture has no selected skills"),
      ...(options.registeredTools ? { acceptance: WorkflowRelayV2.ACCEPTANCE_CONTROLS } : {}),
    }
    const acquired = yield* RelayWorkflowBinding.acquire({
      port, projectID, documentID: saved.id, parameters: { SOL_GUARD_BASE: base }, writePaths: ["source.ts", "test.ts"],
    })
    return { authoring, authoringDirectory, port, acquired, documentID: saved.id }
  }) : undefined
  const upstreamAttribution = options.registeredTools ? yield* seedUpstream(services, directory, sessionID) : undefined
  const field = { value: "Ship the fixture", source: "maestro" as const }
  const plan = {
    sessionID, admissionMessageID: "msg_hosted_approval_owner", methodVersion: "fixture-plan", revision: "v3" as const,
    goal: field, acceptance: [field], scope: [field], constraints: [], reviewRequirement: field,
    contextRequirement: "PENDING" as const, assumptions: [], risks: [], status: "PROPOSED" as const,
    ...(upstreamAttribution ? { upstreamAttribution } : {}),
    workflowBinding: publication?.acquired.definition ?? {
      publication: { projectID, documentID: "doc", activeVersionID: "version",
        immutableVersionBodyChecksum: "a".repeat(64), livePublicationChecksum: "b".repeat(64) },
      materialization: { schemaIdentifier: "RelaySprint.Sprint" as const, digest: "c".repeat(64), byteLength: 1 },
      resolvedSkills: [], parameters: { SOL_GUARD_BASE: base }, writePaths: ["source.ts", "test.ts"],
    },
  }
  const revisionHash = GovernanceRecordsV2.hash(plan)
  const planRevisionID = EventV2.ID.make(`evt_maestro_plan_revision_${revisionHash}`)
  const contextHash = GovernanceRecordsV2.hash(current)
  const workCard = `fixture work card\n${HostedPlanProof.checkID}: ${options.alternateCard ? alternateDigest : exactDigest}\n`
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
    checks: [{ id: HostedPlanProof.checkID, status: "PASS", detail: payloadDigest }], outcome: "VALID",
  }, { id: validationRecordID })
  const recordReview = (hostedChecksDigest: string, overrides: {
    readonly tier?: "standard" | "quick"
    readonly workCardHash?: string
    readonly artifactWorkCardHash?: string
    readonly includeHostRound?: boolean
  } = {}) => Effect.gen(function* () {
    const executionTier = overrides.tier ?? "standard"
    const routing: ReviewRouting.Record = {
      version: "route-v1", catalog: "b".repeat(64), profile: { id: "plan", source: "request" },
      tier: { id: executionTier, source: "request", requested: executionTier, signals: [] },
      overlays: [], languages: [], lenses: [], packs: [], deviations: [],
      budget: { lensChildren: 1, samples: 1, verifiers: 1, itemsPerLens: 1, loadsPerSession: 1,
        candidatesPerChild: 1, candidatesPerVerifier: 1, toolCallsPerSession: 1, probeAttempts: 1 },
    }
    const reviewMethodVersion = ReviewResultV2.method({ profile: "plan", tier: executionTier })
    const routingDigest = ReviewRouting.digest(routing)
    const catalogDigest = routing.catalog
    const round = ReviewRoundV2.publish(routing, { executionTier, reviewMethodVersion, routingDigest, catalogDigest })
    if (round.status !== "ok") return yield* Effect.die("fixture host routing failed to encode")
    return yield* events.publish(MaestroEvent.Review.ReceivedV2, {
      ...shared, validationRecordID, actor: MaestroReviewRecords.actor(info, "lucy"), reviewerID: "lucy",
      workCardHash: overrides.workCardHash ?? shared.workCardHash,
      reviewMethodVersion, verdict: "APPROVE", findings: [], stage: "plan", hostedChecksDigest, routingDigest, catalogDigest,
      ...(overrides.includeHostRound === false ? {} : { hostRound: round.hostRound }),
      artifact: { workCardHash: overrides.artifactWorkCardHash ?? shared.workCardHash, sha256: "d".repeat(64),
        baseSHA: base, headSHA: head, worktree: directory, changedPaths: ["source.ts", "test.ts"] },
    })
  })
  yield* recordReview(payloadDigest)

  const definition = options.registeredTools ? undefined : MaestroApprovalTools.tools({
    services, gate: MaestroToolGate.make(agents, MaestroSeats.make(["backend", "lucy"])),
    // The legacy fault-hook fixture has synthetic publication authority only. Real-publication controls use SQLite.
    protectWorkflow: (_session, revisionID, effect) => publication
      ? Effect.gen(function* () {
        const revision = yield* GovernanceRecordsV2.readWorkflowRevision(database.db, revisionID)
        return yield* RelayWorkflowBinding.protect(publication.port, revision.workflowBinding,
          effect.pipe(Effect.tap(() => Effect.suspend(() => fault.afterProtectedRender ?? Effect.void))))
      }).pipe(Effect.mapError((error) => error instanceof RelayWorkflowBinding.Held
        ? MaestroToolGate.hold(error.reason, error.detail ?? error.reason) : error))
      : effect,
    verifyWorkflow: (_session, revisionID) => publication
      ? Effect.gen(function* () {
        const revision = yield* GovernanceRecordsV2.readWorkflowRevision(database.db, revisionID)
        yield* RelayWorkflowBinding.revalidate(publication.port, revision.workflowBinding)
        yield* Effect.suspend(() => fault.afterWorkflowRead ?? Effect.void)
      }).pipe(Effect.catchTag("RelayWorkflow.Held", (held) =>
        Effect.fail(MaestroToolGate.hold(held.reason, held.detail ?? held.reason))))
      : Effect.suspend(() => fault.duringWorkflow ?? Effect.void),
  })[MaestroApprovalTools.names.present]
  const input = {
    planRevisionID, contextRecordID, validationRecordID, contextHash, revisionHash,
    validationHash: MaestroReviewRecords.hash({ id: validationRecordID, ...validation.data }),
    policyHash: shared.reviewPolicyHash, intent: { subagentType: "backend", prompt: "Do the fixture work" },
    methodVersion: "fixture-presentation", plan: field.value, provenance: "fixture", assumptions: [],
    validationLedger: "guard: PASS", contextState: "CURRENT",
  }
  // Replay controls may seed historical presentation data, never owner decisions or execution authority.
  // Keep this byte-equivalent to the native tool's durable presentation so removing its gate would replay successfully.
  const seedPresentation = MaestroApprovalTools.presentApproval(services, {
    ...input, sessionID, assistantMessageID: "msg_present", callID: "call_present", projectID, memberID: "maestro",
    taskHash: taskHash({ ...input.intent, planRevisionID, revisionHash, validationRecordID,
      validationHash: input.validationHash, contextHash, policyHash: shared.reviewPolicyHash,
      workflowBinding: plan.workflowBinding, writePaths: plan.workflowBinding.writePaths }),
    provenance: `admission ${plan.admissionMessageID}`,
    validationLedger: validation.data.checks.map((check) => `${check.id}: ${check.status} (${check.detail})`).join("\n"),
    contextState: "CURRENT",
  }, Effect.void)
  const call = { type: "tool-call" as const, id: "call_present", name: MaestroApprovalTools.names.present, input }
  const caller = { sessionID, agent: AgentV2.defaultID, assistantMessageID: SessionMessage.ID.make("msg_present") }
  const registry = yield* ToolRegistry.Service
  const present = definition ? Tool.settle(definition, call, { ...caller, toolCallID: call.id })
    : Effect.gen(function* () {
      const tools = yield* registry.materialize([{ action: "*", resource: "*", effect: "allow" }])
      expect(tools.definition(call.name)).toBeDefined()
      const settled = yield* tools.settle({ ...caller, call }).pipe(Effect.orDie)
      if (settled.result.type === "error") return yield* new Tool.Failure({ message: String(settled.result.value) })
      return settled.output ?? (yield* Effect.die("The registered approval did not produce native output"))
    })
  const records = database.db.select().from(EventV2.EventTable).where(and(
    eq(EventV2.EventTable.aggregate_id, sessionID),
    eq(EventV2.EventTable.type, EventV2.versionedType(MaestroEvent.Approval.Presented.type, 1)),
  )).all().pipe(Effect.orDie)

  return {
    alternateDigest, base, bytes, command, current, directory, exactDigest, fault, git, head, present, publish,
    receiptFile, receipts, recordReview, records, services, sessionID, signedLF, tree, validationRecordID, workCard,
    publication, payloadDigest, seedPresentation, validation: { id: validationRecordID, ...validation.data },
    globalData, input, nativeDatabase: options.nativeDatabase,
  }
})

export type HostedApprovalFixture = Effect.Success<ReturnType<typeof setup>>

export function withHostedApproval<A, E, R>(use: (fixture: HostedApprovalFixture) => Effect.Effect<A, E, R>, options: Options = {}) {
  return Effect.scoped(Effect.gen(function* () {
    const directory = yield* worktree
    const receipts = yield* worktree
    const globalData = yield* worktree
    const host = toolsLayer(directory, [], { globalData, nativeDatabase: options.nativeDatabase })
    return yield* setup(directory, receipts, globalData, options).pipe(Effect.flatMap(use), Effect.provide(
      options.registeredTools ? host : Layer.mergeAll(
        host,
        Layer.mock(AgentV2.Service, {
          get: (id) => Effect.succeed(id === AgentV2.defaultID ? AgentV2.Info.empty(id) : undefined),
        }),
      ),
    ))
  }))
}

/** Record a synthetic completed upstream Task in the fixture so the real approval verifies its attribution. */
const seedUpstream = Effect.fn("HostedApprovalFixture.seedUpstream")(function* (
  services: Parameters<typeof UpstreamProvenanceV2.observe>[0],
  directory: string,
  parentSessionID: SessionSchema.ID,
) {
  const projectID = Project.ID.global
  const authorSessionID = yield* session({ directory, agent: "archie", parentID: parentSessionID })
  const binding = yield* LogicalTaskV2.ensure(
    { ...services, canonical: (id) => id },
    { executionSessionID: authorSessionID, authoritySessionID: parentSessionID, projectID, memberID: "archie", source: "host" },
  )
  const parentMessageID = SessionMessage.ID.make("msg_fixture_upstream_dispatch")
  const parentCallID = "call_fixture_upstream"
  const authorMessageID = SessionMessage.ID.make("msg_fixture_upstream_author")
  const prompt = "Prepare the fixture plan"
  const promptID = TaskTool.taskPromptID({
    sessionID: parentSessionID, agent: AgentV2.defaultID, assistantMessageID: parentMessageID, toolCallID: parentCallID,
  }, authorSessionID)
  const text = [
    "```upstream-result",
    JSON.stringify({ outcome: "done", artifacts: [{ kind: "plan", path: "docs/plan.md" }], blockers: [], risks: [], nextActions: [] }),
    "```",
  ].join("\n")
  const upstreamResult = UpstreamResult.parse(text)
  if (!upstreamResult) return yield* Effect.die("Fixture upstream result is invalid")
  const model = { id: ModelV2.ID.make("model"), providerID: ProviderV2.ID.make("provider") }
  const time = { created: DateTime.makeUnsafe(1_700_000_000_000), completed: DateTime.makeUnsafe(1_700_000_000_001) }
  const rows: [SessionSchema.ID, SessionMessage.Message][] = [
    [parentSessionID, SessionMessage.Assistant.make({
      id: parentMessageID, type: "assistant", agent: AgentV2.defaultID, model, finish: "tool-calls", time,
      content: [{
        type: "tool", id: parentCallID, name: TaskTool.name, time,
        state: {
          status: "completed", input: { subagent_type: "archie", description: "plan", prompt }, content: [],
          structured: Schema.encodeSync(TaskTool.Output)({
            sessionID: authorSessionID, agent: AgentV2.ID.make("archie"), text,
            sessionId: authorSessionID, parentSessionId: parentSessionID, agentId: AgentV2.ID.make("archie"),
            structured: { upstreamResult },
          }),
        },
      }],
    })],
    [authorSessionID, SessionMessage.User.make({ id: promptID, type: "user", text: prompt, time })],
    [authorSessionID, SessionMessage.Assistant.make({
      id: authorMessageID, type: "assistant", agent: "archie", model, finish: "stop", time,
      content: [{ type: "text", id: "txt_fixture_upstream", text }],
    })],
  ]
  yield* services.db.insert(SessionMessageTable).values(rows.map(([sessionID, message], index) => ({
    id: message.id, session_id: sessionID, type: message.type, seq: index + 1,
    time_created: DateTime.toEpochMillis(message.time.created), data: Schema.encodeSync(SessionMessage.Message)(message),
  }))).run().pipe(Effect.orDie)
  return yield* UpstreamProvenanceV2.observe(services, {
    projectID, parentSessionID, parentMessageID, parentCallID, authorSessionID, authorMessageID, logicalTaskID: binding.taskId,
  })
})
