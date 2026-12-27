import { fixtureGitCwd } from "./fixture/board-git-cwd"
import {ReviewScratch} from "@orchestra/core/review-toolkit/scratch-copy"
import {withTaskRunner,taskAnswer} from "./fixture/board-task-runner"
import {BoardNativeInsights} from "../src/v2/board-native-insights"
import {BoardNativePackage} from "../src/v2/board-native-package"
import { Git } from "@orchestra/core/git"
import { ProjectCopy } from "@orchestra/core/project-copy"
import { ProjectDirectories } from "@orchestra/core/project/directories"
import {BoardNativeTaskPlan} from "../src/v2/board-native-task-plan"
import {BoardNativePlanRead} from "../src/v2/board-native-plan-read"
import { MaestroWorkflowHostV2 } from "../src/v2/workflow/host"
import { WorkflowSettlementV2 } from "../src/v2/workflow/settlement"
import { RelayWorkflowTransition } from "@orchestra/core/relay-workflow-transition"
import { RelayWorkflowEvaluator } from "@orchestra/core/relay-workflow-evaluator"
import type { Requirements } from "@orchestra/relay/test/arm-harness"
import { SessionExecution } from "@orchestra/core/session/execution"
import { MaestroReviewTools } from "../src/v2/tools/review"
import { BoardReviewReceipts } from "@orchestra/core/board/review-receipts"
import { BoardNativeIntegration } from "../src/v2/board-native-integration"
import { BoardNativePlanning } from "../src/v2/board-native-planning"
import { BoardNativeAdmission } from "../src/v2/board-native-admission"
import { ProjectTable,ProjectDirectoryTable } from "@orchestra/core/project/sql"
import { ToolFailure,LLMError,TransportReason,LLMEvent } from "@orchestra/llm"
import { BoardNativeEvidence } from "../src/v2/board-native-evidence"
import { BoardNativeReview } from "../src/v2/board-native-review"
import {MaestroBoardPlanningHost} from "../src/v2/board-planning-host"
import {BoardNativeTaskPreparation} from "../src/v2/board-native-task-preparation"
import { HOST_OUTCOMES, HOST_FACTS, line, eligibleEntry } from "./fixture/lucy-governed-data"
import { PermissionV2 } from "@orchestra/core/permission"
import { ToolSafety } from "@orchestra/core/tool-safety"
import { ToolSafetySandboxRuntime } from "@orchestra/core/tool-safety-sandbox-runtime"
import { GateShell } from "@orchestra/relay/gate/shell"
import { ArmCreate } from "@orchestra/relay/arm/create"
import { ArmState } from "@orchestra/relay/arm/state"
import { scratch, run, cleanup } from "@orchestra/relay/test/arm-harness"
import { RelayArm } from "@orchestra/schema/relay-arm"
import { RelayWorkflowCurrentStep } from "@orchestra/core/relay-workflow-currentstep"
import { BoardReviewSession } from "@orchestra/core/board/review-session"
import { Prompt } from "@orchestra/schema/prompt"
import { SessionEvent } from "@orchestra/schema/session-event"
import { TaskTool } from "@orchestra/core/tool/task"
import { SessionExecutionAttemptTable,SessionExecutionToolTable } from "@orchestra/core/session/recovery.sql"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { BoardTaskWorkflowMandate } from "@orchestra/core/board/task-workflow-mandate"
import { BoardWorkflowMandate } from "@orchestra/core/board/workflow-mandate"
import { BoardArmV2 } from "../src/v2/workflow/board-arm"
import { WorkflowRecordsV2 } from "../src/v2/workflow/records"
import { LogicalTaskV2 } from "../src/v2/governance/logical-task"
import { BoardNative } from "@orchestra/core/board/native"
import { BoardNativeMandate } from "../src/v2/board-native-mandate"
import { WriteRootsV2 } from "../src/v2/governance/write-roots"
import { BoardNativeTaskMandate } from "../src/v2/board-native-task-mandate"
import { MaestroReviewRecords } from "../src/v2/tools/review-records"
import { ReviewArtifactsV2 } from "../src/v2/tools/review-artifacts"
import { MaestroApprovalTools } from "../src/v2/tools/approval"
import { AbsolutePath } from "@orchestra/core/schema"
import { GovernanceDispatchV2 } from "../src/v2/governance/dispatch"
import fs from "node:fs/promises"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { Config } from "@orchestra/core/config"
import { GitCli } from "@orchestra/core/git-cli"
import { FSUtil } from "@orchestra/core/fs-util"
import { SkillV2 } from "@orchestra/core/skill"
import { AgentV2 } from "@orchestra/core/agent"
import { Tool } from "@orchestra/core/tool/tool"
import { Project } from "@orchestra/core/project"
import { RelayWorkflowBinding } from "@orchestra/core/relay-workflow-binding"
import { atlas,units } from "./fixture/native-board-atlas"
import { AuthoringStore } from "@orchestra/relay/authoring/store"
import { AuthoringGraph } from "@orchestra/relay/authoring/graph"
import { MaestroAdmissionTools } from "../src/v2/tools/admission"
import { MaestroPlanningTools } from "../src/v2/tools/planning"
import { GovernanceRecordsV2 } from "../src/v2/governance/records"
import { WorkflowAdmissionV2 } from "../src/v2/governance/workflow-admission"
import { UpstreamProvenanceV2 } from "../src/v2/workflow/upstream-provenance"
import { WorkflowRelayV2 } from "../src/v2/workflow/relay"
import type { NativeAction } from "@orchestra/schema/board"
import { afterAll, expect, test } from "bun:test"
import { DateTime, Effect, Exit, Layer, Option, Schema, Stream } from "effect"
import { and, eq, inArray, sql } from "drizzle-orm"
import { AppProcess } from "@orchestra/core/process"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { Database } from "@orchestra/core/database/database"
import { SessionV2, SessionStore, SessionSubagentModels, SessionInput } from "@orchestra/core/session"
import {BoardPlanningSession} from "@orchestra/core/board/planning-session"
import { Board } from "@orchestra/core/board/board"
import { WorkflowReviewV2 } from "../src/v2/workflow/review"
import { BoardDependencyTable, BoardProjectTable } from "@orchestra/core/board/sql"
import { EventV2 } from "@orchestra/core/event"
import { Credential } from "@orchestra/core/credential"
import { Global } from "@orchestra/core/global"
import { NativeSession } from "@orchestra/core/board/native-session"
import type { Writer } from "@orchestra/schema/board"
import { BoardNativeSettlement } from "../src/v2/board-native-settlement"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionMessageTable, SessionInputTable, SessionTable } from "@orchestra/core/session/sql"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { TaskGovernance } from "@orchestra/core/tool/task-governance"
import { governanceLayer, boardExecutionLayer, session, worktree } from "./fixture/v2-governance"

function reviewSkills() {
  const root = path.resolve(import.meta.dir, "../../../specialists/lucy/skills")
  const skill = (name: string, file: string) => ({
    name,
    location: AbsolutePath.make(path.join(root, file)),
    content: "Procedure.",
  })
  return [
    skill("lucy-review", "lucy-review/SKILL.md"),
    skill("lucy-review-plan", "lucy-review/plan/SKILL.md"),
    skill("lucy-review-code", "lucy-review/code/SKILL.md"),
    skill("lucy-review-rereview", "lucy-review/rereview/SKILL.md"),
    skill("lucy-lens-correctness-logic", "lucy-lens/correctness/logic/SKILL.md"),
    skill("lucy-lens-correctness-edges", "lucy-lens/correctness/edges/SKILL.md"),
    skill("lucy-lens-correctness-reliability", "lucy-lens/correctness/reliability/SKILL.md"),
    skill("lucy-lens-tests", "lucy-lens/tests/SKILL.md"),
    skill("lucy-review-prove-quote", "lucy-review/prove/quote/SKILL.md"),
    skill("lucy-review-prove-property", "lucy-review/prove/property/SKILL.md"),
  ]
}

afterAll(cleanup)

const processNode = makeGlobalNode({
  service: AppProcess.Service,
  layer: Layer.mock(AppProcess.Service, {
    run: () => Effect.die("unexpected process in recorded settlement fixture"),
    runStream: () => Stream.die("unexpected stream"),
    spawn: () => Effect.die("unexpected spawn"),
  }),
  deps: [],
})
const model = { id: ModelV2.ID.make("fixture-model"), providerID: ProviderV2.ID.make("fixture-provider") }
const time = { created: DateTime.makeUnsafe(1), completed: DateTime.makeUnsafe(2) }
const upstreamCard = {
  outcome: "done",
  artifacts: [{ kind: "plan", path: "docs/plan.md" }],
  blockers: [],
  risks: [],
  nextActions: [],
}
const upstream = ["Draft only.", "", "```upstream-result", JSON.stringify(upstreamCard), "```"].join("\n")
const backend = [
  "Worker claims.",
  "",
  "```backend-result",
  JSON.stringify({
    outcome: "done",
    changes: [],
    checks: [{ checkId: "c1", command: "true", cwd: ".", status: "pass", exitCode: 0 }],
    blockers: [],
    risks: [],
    nextActions: [],
  }),
  "```",
].join("\n")
const seed = Effect.fnUntraced(function* (directory: string, agent: string, text: string) {
  const { db } = yield* Database.Service
  const authoritySessionID = yield* session({ directory, agent: "maestro" })
  const executionSessionID = yield* session({ directory, agent, parentID: authoritySessionID })
  yield* db.update(SessionTable).set({ model }).where(eq(SessionTable.id, executionSessionID)).run().pipe(Effect.orDie)
  const promptID = SessionMessage.ID.create(),
    replyID = SessionMessage.ID.create()
  const messages = [
    SessionMessage.User.make({
      id: promptID,
      type: "user",
      text: "Board work fixture",
      time: { created: time.created },
    }),
    SessionMessage.Assistant.make({
      id: replyID,
      type: "assistant",
      agent,
      model,
      finish: "stop",
      time,
      content: [{ type: "text", id: "txt_recorded", text }],
    }),
  ]
  yield* db
    .insert(SessionInputTable)
    .values({
      id: promptID,
      session_id: executionSessionID,
      prompt: { text: "Board work fixture" },
      delivery: "queue",
      admitted_seq: 0,
      promoted_seq: 1,
    })
    .run()
    .pipe(Effect.orDie)
  yield* db
    .insert(SessionMessageTable)
    .values(
      messages.map((msg, i) => {
        const { id, type, ...data } = Schema.encodeSync(SessionMessage.Message)(msg)
        return {
          id: msg.id,
          session_id: executionSessionID,
          type,
          seq: i + 1,
          time_created: DateTime.toEpochMillis(msg.time.created),
          data,
        }
      }),
    )
    .run()
    .pipe(Effect.orDie)
  return { executionSessionID, authoritySessionID, promptID, replyID }
})
test(
  "native recorded settlement parses persisted replies, rejects wrong identity and never certifies worker claim",
  () =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const directory = yield* worktree
          yield* Effect.gen(function* () {
            const gov = yield* TaskGovernance.Service,
              { db } = yield* Database.Service
            if (!gov.settleRecorded) return yield* Effect.die("Missing native settlement host port")
            const settle = gov.settleRecorded
            const a = yield* seed(directory, "archie", upstream)
            expect((yield* settle(a)).structured?.upstreamResult).toEqual(upstreamCard)
            expect(Exit.isFailure(yield* Effect.exit(settle({ ...a, replyID: SessionMessage.ID.create() })))).toBe(true)
            expect(
              Exit.isFailure(yield* Effect.exit(settle({ ...a, authoritySessionID: SessionV2.ID.create() }))),
            ).toBe(true)
            yield* db
              .update(SessionInputTable)
              .set({ promoted_seq: null })
              .where(eq(SessionInputTable.id, a.promptID))
              .run()
              .pipe(Effect.orDie)
            expect(Exit.isFailure(yield* Effect.exit(settle(a)))).toBe(true)
            const b = yield* seed(directory, "backend", backend)
            const result = yield* settle(b)
            expect(result.structured?.workResult).toMatchObject({
              memberId: "backend",
              executionSessionId: b.executionSessionID,
              authoritySessionId: b.authoritySessionID,
              outcome: "done",
              verification: { state: "not-host-verified" },
              acceptance: { state: "pending" },
            })
            const j = yield* seed(directory, "jimmy", "I claim to have finished discovery.")
            expect((yield* settle(j)).structured?.workResult).toMatchObject({
              memberId: "jimmy",
              referencesChecked: false,
            })
            const loose = yield* seed(directory, "archie", "Trust me, this is ready.")
            expect((yield* settle(loose)).structured?.upstreamResult).toBeUndefined()
          }).pipe(Effect.provide(governanceLayer(directory, undefined, [], [[AppProcess.node, processNode]])))
        }),
      ),
    ),
  30000,
)

function fixtureGit(directory: string,managed=new Set<string>()): Pick<GitCli.Interface, "run"> {
  return {
    run: (args, opts) =>
      Effect.gen(function*(){
        const input=Stream.isStream(opts.stdin)?Buffer.concat((yield* Stream.runCollect(opts.stdin).pipe(Effect.orDie)).map(x=>Buffer.from(x))):"ignore" as const
        return yield* Effect.promise(async () => {
        const cwd = await fixtureGitCwd(directory, opts.cwd, managed)
        const proc = Bun.spawn(
          ["git", "--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.autocrlf=false", ...args],
          {
            cwd,
            env: {
              PATH: process.env.PATH ?? "/usr/bin:/bin",
              HOME: directory,
              GIT_CONFIG_NOSYSTEM: "1",
              GIT_CONFIG_GLOBAL: "/dev/null",
              GIT_OPTIONAL_LOCKS: "0",
              ...opts.env,
            },
            stdin: input,
            stdout: "pipe",
            stderr: "pipe",
          },
        )
        const [out, err, exitCode] = await Promise.all([
          new Response(proc.stdout).arrayBuffer(),
          new Response(proc.stderr).arrayBuffer(),
          proc.exited,
        ])
        const stdout = Buffer.from(out),
          stderr = Buffer.from(err),
          truncated = opts.maxOutputBytes !== undefined && stdout.length > opts.maxOutputBytes
        const capped = truncated ? stdout.subarray(0, opts.maxOutputBytes) : stdout
        return { exitCode, stdout: capped, stderr, truncated, text: () => capped.toString("utf8") }
        })
      }),
  }
}
const projectID = Project.ID.global

let mandateWitness:
  | ((
      input: Parameters<Board.Interface["nativeCommand"]>[0],
    ) => Effect.Effect<Extract<NativeAction, { kind: "mandate-authorize" }>, Board.RefusedError>)
  | undefined
let nativeClosure: ((input:Parameters<Board.Interface["nativeCommand"]>[0],writer:Writer)=>Effect.Effect<Extract<NativeAction,{kind:"close"}>,Board.RefusedError>) | undefined
let nativeEvidence: ((input:Parameters<Board.Interface["nativeCommand"]>[0],writer:Writer)=>Effect.Effect<Extract<NativeAction,{kind:"result"}>,Board.RefusedError>) | undefined
const boardNode = makeGlobalNode({
  service: Board.Service,
  layer: Board.layerWith({
    poll: false,
    nativeVerifyMandate: (input) =>
      mandateWitness ? mandateWitness(input) : Effect.fail(new Board.RefusedError({ message: "no mandate verifier" })),
    nativeVerifyClose: (input,writer)=>nativeClosure?nativeClosure(input,writer):Effect.fail(new Board.RefusedError({message:"No qualified closure verifier"})),
    nativeVerify: (input,writer) => nativeEvidence?nativeEvidence(input,writer):Effect.fail(new Board.RefusedError({ message: "No production acceptance verifier" })),
  }),
  deps: [Database.node, EventV2.node, Credential.node, AppProcess.node, Global.node],
})
