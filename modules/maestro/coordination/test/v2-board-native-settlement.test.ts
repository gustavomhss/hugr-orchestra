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
import { WorkflowSettlementV2 } from "../src/v2/workflow/settlement"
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
        if (opts.cwd !== directory && (!managed.has(opts.cwd)||await fs.realpath(opts.cwd)!==opts.cwd)) throw Error("non-fixture Git cwd")
        const proc = Bun.spawn(
          ["git", "--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.autocrlf=false", ...args],
          {
            cwd: opts.cwd,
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
for (const mode of ["revoke", "complete"] as const) test(
  "real Board dispatch and recorded proposal compose with native approval and reservation: " + mode,
  () =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const directory = yield* worktree
          const transport = fixtureGit(directory)
          const gitLayer = Layer.mock(GitCli.Service, {
            ...transport,
            branch: (cwd) =>
              transport
                .run(["rev-parse", "--abbrev-ref", "HEAD"], { cwd })
                .pipe(Effect.map((r) => (r.exitCode === 0 ? r.text().trim() : undefined))),
            defaultBranch: (cwd) =>
              transport
                .run(["rev-parse", "--verify", "refs/heads/main"], { cwd })
                .pipe(Effect.map((r) => (r.exitCode === 0 ? { name: "main", ref: "refs/heads/main" } : undefined))),
            mergeBase: (cwd, ref, tip) =>
              transport
                .run(["merge-base", ref, tip ?? "HEAD"], { cwd })
                .pipe(Effect.map((r) => (r.exitCode === 0 ? r.text().trim() : undefined))),
            status: (cwd) =>
              transport.run(["status", "--porcelain=v1", "-z", "--untracked-files=all"], { cwd }).pipe(
                Effect.map((r) => {
                  if (r.exitCode !== 0) throw Error("fixture status failed")
                  return r
                    .text()
                    .split("\0")
                    .filter(Boolean)
                    .map((line) => ({
                      file: line.slice(3),
                      code: line.slice(0, 2),
                      status:
                        line.slice(0, 2).includes("?") || line.slice(0, 2).includes("A")
                          ? ("added" as const)
                          : line.slice(0, 2).includes("D")
                            ? ("deleted" as const)
                            : ("modified" as const),
                    }))
                }),
              ),
          })
          const entries = [
            new Config.Document({
              type: "document",
              info: new Config.Info({ maestro: { atlas: { projectID: Project.ID.global, directory: "." } } }),
            }),
          ]
          const configLayer = Layer.mock(Config.Service, { entries: () => Effect.succeed(entries) })
          const skillsLayer = Layer.mock(SkillV2.Service, { list: () => Effect.succeed([]) })
          yield* Effect.gen(function* () {
            const governance = yield* TaskGovernance.Service,
              { db } = yield* Database.Service,
              board = yield* Board.Service,
              store = yield* SessionStore.Service,
              events = yield* EventV2.Service,
              cli = yield* GitCli.Service,
              filesystem = yield* FSUtil.Service,
              config = yield* Config.Service,
              skills = yield* SkillV2.Service
            yield* atlas(directory)
            const git = Effect.fnUntraced(function* (...args: string[]) {
              const result = yield* cli.run(
                [
                  "-c",
                  "user.email=fixture@example.com",
                  "-c",
                  "user.name=Fixture",
                  "-c",
                  "commit.gpgsign=false",
                  ...args,
                ],
                { cwd: directory },
              )
              if (result.exitCode !== 0) return yield* Effect.die(result.stderr.toString())
              return result.text().trim()
            })
            yield* git("branch", "-M", "main")
            yield* git("add", ".")
            yield* git("commit", "-m", "Own evidence")
            yield* git("checkout", "-b", "work")
            yield* Effect.promise(async () => {
              await fs.mkdir(path.join(directory, "docs"), { recursive: true })
              await fs.writeFile(path.join(directory, "docs/plan.md"), "CSV export plan\n")
            })
            yield* git("add", "docs/plan.md")
            yield* git("commit", "-m", "Plan")

            const authoritySessionID = yield* session({ directory, agent: "maestro" }),
              executionSessionID = yield* session({ directory, agent: "archie", parentID: authoritySessionID })
            for (const id of [authoritySessionID, executionSessionID])
              yield* db.update(SessionTable).set({ model }).where(eq(SessionTable.id, id)).run().pipe(Effect.orDie)
            const ownerMessage = SessionMessage.User.make({
              id: SessionMessage.ID.make("msg_board_owner"),
              type: "user",
              text: "Plan a CSV export",
              time: { created: time.created },
            })
            const assessmentMessage = SessionMessage.Assistant.make({
              id: SessionMessage.ID.make("msg_board_assessment"),
              type: "assistant",
              agent: "maestro",
              model,
              finish: "stop",
              time,
              content: [],
            })
            yield* db
              .insert(SessionMessageTable)
              .values(
                [ownerMessage, assessmentMessage].map((msg, i) => {
                  const { id, type, ...data } = Schema.encodeSync(SessionMessage.Message)(msg)
                  return {
                    id: msg.id,
                    session_id: authoritySessionID,
                    type,
                    seq: i + 1,
                    time_created: DateTime.toEpochMillis(msg.time.created),
                    data,
                  }
                }),
              )
              .run()
              .pipe(Effect.orDie)
            const admissionTool = MaestroAdmissionTools.tools({
              db,
              events,
              store,
              gate: (ctx, owner, refusal) =>
                ctx.sessionID === authoritySessionID && ctx.agent === owner && owner === "maestro"
                  ? Effect.void
                  : Effect.fail(new Tool.Failure({ message: refusal })),
            })[MaestroAdmissionTools.name]
            yield* Tool.settle(
              admissionTool,
              {
                type: "tool-call",
                id: "call_admission_fixture",
                name: MaestroAdmissionTools.name,
                input: {
                  methodVersion: "admit-request-v1",
                  assessment: {
                    kind: "work",
                    goal: "Ship CSV",
                    known: [{ text: "CSV export requested", source: "stakeholder" }],
                    proposals: [],
                    unknowns: [],
                    uncertainty: "low",
                    activeWorkEffect: "none",
                    reason: "Goal clear",
                  },
                },
              },
              {
                sessionID: authoritySessionID,
                agent: AgentV2.defaultID,
                assistantMessageID: assessmentMessage.id,
                toolCallID: "call_admission_fixture",
              },
            )
            expect(
              (yield* MaestroAdmissionTools.read(db, {
                sessionID: authoritySessionID,
                messageID: ownerMessage.id,
                methodVersion: MaestroAdmissionTools.methodVersion,
              }))?.outcome,
            ).toBe("READY_TO_DRAFT")
            const authoringDirectory = yield* worktree
            const authoring = yield* AuthoringStore.open(authoringDirectory, Project.ID.global)
            const draft = yield* AuthoringGraph.project("Board fixture CSV", {
              retry_budget: 3,
              work_packages: [
                { id: "first", instructions: "Implement CSV", checklist: [{ id: "check", cmd: "true" }] },
              ],
            })
            const saved = yield* authoring.save({ body: draft })
            yield* authoring.publish(saved.id, saved.versionId)
            const port: RelayWorkflowBinding.PublicationPort & {
              readonly knowledge: NonNullable<RelayWorkflowBinding.PublicationPort["knowledge"]>
              readonly acceptance: typeof WorkflowRelayV2.ACCEPTANCE_CONTROLS
            } = {
              projectID: Project.ID.global,
              acceptance: WorkflowRelayV2.ACCEPTANCE_CONTROLS,
              use: (read) => read(authoring),
              skills: () => Effect.die("no skill selected"),
              knowledge: () => Effect.die("no knowledge selected"),
            }
            const publication = () => Effect.succeed(port)
            const maestro: Writer = {
              kind: "seat",
              seat: "maestro",
              sessionID: authoritySessionID,
              messageID: null,
              callID: null,
              model,
            }
            yield* board.project({ key: "NAT", name: "Native settlement", reason: "Disposable local proof" })
            yield* board.issue({ project: "NAT", title: "Proof", reason: "Local fixture" })
            yield* board.issue({project:"NAT",title:"Dependent",depends_on:["NAT-1"],reason:"Must not run before official closure"})
            yield* board.nativeCommand(
              { project: "NAT", number: 1, commandID: "adopt", expectedRevision: -1, action: { kind: "adopt" } },
              maestro,
            )
            yield* board.nativeCommand(
              {
                project: "NAT",
                number: 1,
                commandID: "bind",
                expectedRevision: 0,
                action: { kind: "bind", seat: "archie", sessionID: executionSessionID, model },
              },
              maestro,
            )
            const snap = yield* board.snapshot("NAT")
            const rows = yield* db
              .select()
              .from(EventV2.EventTable)
              .where(eq(EventV2.EventTable.aggregate_id, `board-native:${snap.project.id}`))
              .all()
              .pipe(Effect.orDie)
            const event = rows.find((row) => row.data.commandID === "bind")
            if (!event) return yield* Effect.die("Missing committed native bind")
            const logical = yield* UpstreamProvenanceV2.prepareBoardAuthor({ db, events, store, board }, event.id)
            expect(logical.taskId).toBe(
              UpstreamProvenanceV2.boardTaskID(snap.project.id, snap.issues[0].id, executionSessionID),
            )
            expect(yield* UpstreamProvenanceV2.prepareBoardAuthor({ db, events, store, board }, event.id)).toEqual(
              logical,
            )
            const field = (value: string) => ({ value, source: "upstream" as const })
            const boardProposal = {
              admissionMessageID: ownerMessage.id,
              methodVersion: "plan-v1",
              goal: field("CSV export"),
              acceptance: [field("A CSV downloads")],
              scope: [field("backend")],
              units: [units[0]],
              constraints: [],
              reviewRequirement: field("cold review"),
              assumptions: [],
              risks: [],
              workflow: { documentID: saved.id, parameters: {}, writePaths: ["src"] },
            }
            const boardReply = [
              "Draft only.",
              "```board-plan",
              JSON.stringify(boardProposal),
              "```",
              "```upstream-result",
              JSON.stringify(upstreamCard),
              "```",
            ].join("\n")
            const route = yield* NativeSession.committedDelivery(db, board, store, event.id)
            const promptID = NativeSession.promptID(route.intent),
              replyID = SessionMessage.ID.create()
            const messages = [
              SessionMessage.User.make({
                id: promptID,
                type: "user",
                text: route.intent.body,
                time: { created: time.created },
              }),
              SessionMessage.Assistant.make({
                id: replyID,
                type: "assistant",
                agent: "archie",
                model,
                finish: "stop",
                time,
                content: [{ type: "text", id: "txt_board", text: boardReply }],
              }),
            ]
            yield* db
              .insert(SessionInputTable)
              .values({
                id: promptID,
                session_id: executionSessionID,
                prompt: { text: route.intent.body },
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
            const writer: Writer = {
              kind: "seat",
              seat: "archie",
              sessionID: executionSessionID,
              messageID: replyID,
              callID: null,
              model,
            }
            const services = { db, board, store, governance }
            const result = yield* BoardNativeSettlement.settle(services, event.id, writer)
            const incompatible = {
              ...services,
              workflow: { observeHeld: () => Effect.die("wrong seat must not inspect native arm") },
            }
            expect(
              Exit.isFailure(yield* Effect.exit(BoardNativeSettlement.backendHeld(incompatible, event.id, writer))),
            ).toBe(true)

            expect(result.provenance).toEqual({
              eventID: event.id,
              authoritySessionID,
              executionSessionID,
              promptID,
              replyID,
            })
            expect(result.settled.structured?.upstreamResult).toEqual(upstreamCard)
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  BoardNativeSettlement.settle(services, event.id, {
                    ...writer,
                    messageID: SessionMessage.ID.create(),
                  }),
                ),
              ),
            ).toBe(true)
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  BoardNativeSettlement.settle(services, event.id, { ...writer, sessionID: authoritySessionID }),
                ),
              ),
            ).toBe(true)
            expect(Exit.isFailure(yield* Effect.exit(BoardNativeSettlement.settle(services, event.id, maestro)))).toBe(
              true,
            )
            expect((yield* board.nativeState("NAT", 1))?.column).toBe("archie-plan")
            expect((yield* board.nativeState("NAT", 1))?.revision).toBe(1)
            const origin = {
              eventID: event.id,
              parentSessionID: authoritySessionID,
              projectID: Project.ID.global,
              authorMessageID: replyID,
            }
            const proof = yield* UpstreamProvenanceV2.observeBoard({ db, events, store }, origin)
            expect(proof.dispatch).toMatchObject({
              kind: "board-native",
              eventID: event.id,
              boardProjectID: snap.project.id,
              issueID: snap.issues[0].id,
              promptID,
            })
            expect(proof.logicalTaskID).toBe(logical.taskId)
            const planServices = { db, events, store, board, atlas: { git: cli, fs: filesystem, config, skills } }
            let localArtifactPolicy: BoardNativeIntegration.Services["localArtifactPolicy"]
            let workflowEvidence:Pick<MaestroWorkflowHostV2.Interface,"observeHeld"|"verifyResolvedHeld"|"verifyIntegratedCandidate">={
              observeHeld:()=>Effect.fail(new RelayWorkflowBinding.Held({reason:"not armed"})),
              verifyResolvedHeld:()=>Effect.fail(new RelayWorkflowBinding.Held({reason:"not armed"})),
              verifyIntegratedCandidate:()=>Effect.fail(new RelayWorkflowBinding.Held({reason:"not armed"})),
            }
            nativeEvidence=(input,writer)=>BoardNativeEvidence.verify({...planServices,governance,workflow:workflowEvidence,localArtifactPolicy},input,writer).pipe(Effect.mapError(e=>new Board.RefusedError({message:e.message})))
            nativeClosure=(input,writer)=>BoardNativeIntegration.verifyClose({...planServices,workflow:workflowEvidence,localArtifactPolicy},input,writer).pipe(Effect.mapError(e=>new Board.RefusedError({message:e.message})))
            const planned = yield* MaestroPlanningTools.recordBoardPlan(planServices, publication, {
              eventID: event.id,
              authorMessageID: replyID,
            })
            expect(
              yield* MaestroPlanningTools.recordBoardPlan(planServices, publication, {
                eventID: event.id,
                authorMessageID: replyID,
              }),
            ).toEqual(planned)
            const revision = yield* GovernanceRecordsV2.readWorkflowRevision(db, planned.record.planRevisionID)
            expect(revision.revision).toBe("v4")
            expect(Exit.isFailure(yield* Effect.exit(WorkflowAdmissionV2.assertLegacyRevision(revision)))).toBe(true)
            expect(revision.upstreamAttribution).toEqual(proof)
            expect(revision.workflowBinding.publication.documentID).toBe(saved.id)
            yield* WorkflowAdmissionV2.upstream({ db, events, store }, revision)
            const planAction = {
              kind: "result",
              outcome: "plan-ready",
              sessionID: executionSessionID,
              candidateRef: revision.id,
              receiptRef: revision.id,
            } satisfies Extract<NativeAction,{kind:"result"}>
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  board.nativeCommand(
                    {
                      project: "NAT",
                      number: 1,
                      commandID: "plan-ready-no-mandate",
                      expectedRevision: 1,
                      action: planAction,
                    },
                    writer,
                  ),
                ),
              ),
            ).toBe(true)
            yield* board.nativeCommand(
              { project: "NAT", number: 1, commandID: "plan-ready", expectedRevision: 1, action: {...planAction,requiresMandate:true} },
              writer,
            )
            expect((yield* board.nativeState("NAT", 1))?.column).toBe("lucy-plan")
            expect(
              Exit.isFailure(yield* Effect.exit(NativeSession.committedDelivery(db, board, store, event.id))),
            ).toBe(true)
            expect(yield* UpstreamProvenanceV2.observeBoard({ db, events, store }, origin)).toEqual(proof)
            yield* WorkflowAdmissionV2.upstream({ db, events, store }, revision)
            for (const bad of [
              { ...origin, parentSessionID: executionSessionID },
              { ...origin, projectID: "foreign" },
              { ...origin, authorMessageID: SessionMessage.ID.create() },
              { ...origin, eventID: "evt_missing" },
            ]) {
              expect(
                Exit.isFailure(yield* Effect.exit(UpstreamProvenanceV2.observeBoard({ db, events, store }, bad))),
              ).toBe(true)
            }
            yield* db
              .update(SessionInputTable)
              .set({ prompt: { text: "tampered" } })
              .where(eq(SessionInputTable.id, promptID))
              .run()
              .pipe(Effect.orDie)
            expect(
              Exit.isFailure(yield* Effect.exit(UpstreamProvenanceV2.observeBoard({ db, events, store }, origin))),
            ).toBe(true)
            yield* db
              .update(SessionInputTable)
              .set({ prompt: { text: route.intent.body }, promoted_seq: null })
              .where(eq(SessionInputTable.id, promptID))
              .run()
              .pipe(Effect.orDie)
            expect(
              Exit.isFailure(yield* Effect.exit(UpstreamProvenanceV2.observeBoard({ db, events, store }, origin))),
            ).toBe(true)
            yield* db
              .update(SessionInputTable)
              .set({ promoted_seq: 1 })
              .where(eq(SessionInputTable.id, promptID))
              .run()
              .pipe(Effect.orDie)
            expect(yield* UpstreamProvenanceV2.observeBoard({ db, events, store }, origin)).toEqual(proof)
            const gate = (ctx: Tool.Context, owner: string, refusal: string) =>
              ctx.sessionID === authoritySessionID && ctx.agent === owner && owner === "maestro"
                ? Effect.void
                : Effect.fail(new Tool.Failure({ message: refusal }))
            const toolContext = {
              sessionID: authoritySessionID,
              agent: AgentV2.defaultID,
              assistantMessageID: assessmentMessage.id,
              toolCallID: "call_board_context",
            }
            const contextTool = MaestroPlanningTools.tools({ services: planServices, gate, publication })[
              MaestroPlanningTools.names.context
            ]
            yield* Tool.settle(
              contextTool,
              {
                type: "tool-call",
                id: toolContext.toolCallID,
                name: MaestroPlanningTools.names.context,
                input: { planRevisionID: revision.id },
              },
              toolContext,
            )
            const contextID = `evt_maestro_context_${GovernanceRecordsV2.hash({ sessionID: authoritySessionID, planRevisionID: revision.id })}`
            const context = yield* GovernanceRecordsV2.readContext(db, contextID)
            if (!context || context.mode !== "GROUNDED") return yield* Effect.die("Expected actual grounded context")
            const workCard =
              "## Completeness Criteria\nCSV downloads.\n## Success Criteria\nCSV works.\n## Invariants\nScope src.\n## Quality Standards\nTyped.\n## Definition of Done\nTests pass."
            const checks = [{ id: "spec", status: "PASS" as const, detail: "committed plan" }]
            const validation = yield* MaestroReviewRecords.recordValidation(planServices, {
              sessionID: authoritySessionID,
              planRevisionID: revision.id,
              contextRecordID: context.id,
              contextHash: context.contextHash,
              projectID: Project.ID.global,
              workCardID: "board-mandate-test",
              workCard,
              routedMemberID: "backend",
              validatorVersion: "validator-v1",
              checks,
            })
            if (!("reviewBaseSHA" in validation) || typeof validation.reviewBaseSHA !== "string")
              return yield* Effect.die("validation lacks native base")
            const reviewModel = {
              id: ModelV2.ID.make("fixture-lucy-model"),
              providerID: model.providerID,
              variant: ModelV2.VariantID.make("cold"),
            }
            const reviewSessions = yield* SessionV2.Service,
              reviewModels = yield* SessionSubagentModels.Service
            const planDispatch = (yield* db
              .select()
              .from(EventV2.EventTable)
              .where(eq(EventV2.EventTable.aggregate_id, `board-native:${snap.project.id}`))
              .all()
              .pipe(Effect.orDie)).find((r) => r.data.commandID === "plan-ready")!
            const processes = yield* AppProcess.Service
            const noopExecution = yield* SessionExecution.Service
            const reviewPermission = PermissionV2.Service.of({
              evaluate: () => Effect.die("unused fixture permission evaluate"),
              authorize: () => Effect.die("unused fixture permission authorize"),
              askExplicit: () => Effect.die("unused fixture permission askExplicit"),
              assert: () => Effect.void,
              ask: () => Effect.die("unused fixture permission ask"),
              reply: () => Effect.die("unused fixture permission reply"),
              cancelSession: () => Effect.void,
              get: () => Effect.die("unused fixture permission get"),
              forSession: () => Effect.die("unused fixture permission forSession"),
              list: () => Effect.die("unused fixture permission list"),
            })
            let reviewPhase: "plan" | "code" = "plan"
            let codeDecision: {verdict:"FIX_FIRST"|"APPROVE"} = {verdict:"FIX_FIRST"}
            let reviewDrains = 0
            const controlledExecution: SessionExecution.Interface = {
              ...noopExecution,
              resume: (id) =>
                Effect.gen(function* () {
                  const pending = yield* db
                    .select()
                    .from(SessionInputTable)
                    .where(eq(SessionInputTable.session_id, id))
                    .all()
                    .pipe(Effect.orDie)
                  const input = pending.find((r) => r.promoted_seq === null)
                  if (!input) return
                  reviewDrains++
                  expect((yield* BoardReviewSession.checkInbox(db, id))?.turn.promptID).toBe(input.id)
                  expect(
                    Exit.isFailure(
                      yield* Effect.exit(
                        reviewSessions.prompt({
                          id: SessionMessage.ID.create(),
                          sessionID: id,
                          prompt: { text: "unauthorized reviewer instruction" },
                          delivery: "queue",
                          resume: false,
                        }),
                      ),
                    ),
                  ).toBe(true)
                  expect(
                    Exit.isFailure(
                      yield* Effect.exit(
                        reviewSessions.prompt({
                          id: input.id,
                          sessionID: id,
                          prompt: { text: "altered review turn" },
                          delivery: "queue",
                          resume: false,
                        }),
                      ),
                    ),
                  ).toBe(true)
                  expect(
                    Exit.isFailure(
                      yield* Effect.exit(
                        reviewSessions.prompt({
                          id: input.id,
                          sessionID: id,
                          prompt: { text: input.prompt.text },
                          delivery: "steer",
                          resume: false,
                        }),
                      ),
                    ),
                  ).toBe(true)
                  expect(yield* SessionInput.promoteNextQueued(db, events, id)).toBe(true)
                  yield* BoardReviewSession.checkPromoted(db, id)
                  const brief = input.prompt.text,
                    messageID = SessionMessage.ID.create(),
                    callID = "call_fixture_" + messageID
                  let content: SessionMessage.Assistant["content"] = [
                    { type: "text", id: "text", text: eligibleEntry() },
                  ]
                  if (brief.includes("artifact JSON:") && !brief.includes("entry stage returned no eligible record")) {
                    const reviewInput = {
                      validationRecordID: validation.id,
                      workCard,
                      stage: reviewPhase,
                      verdict: reviewPhase === "plan" ? "APPROVE" : codeDecision.verdict,
                      findings:
                        reviewPhase === "plan" || codeDecision.verdict === "APPROVE"
                          ? []
                          : [
                              {
                                id: "Q1",
                                path: "src/alpha.ts",
                                line: 2,
                                message: "fixture defect",
                                severity: "P1",
                                confidence: "high",
                                lens: "correctness-logic",
                                class: "logic.invariant",
                                node: "lucy-review-prove-quote",
                                rule: "logic.invariant",
                                trigger: "fixture defect",
                                rungs: ["quote"],
                                evidence: { kind: "quote", path: "src/alpha.ts", startLine: 2, endLine: 2 },
                                status: "open",
                              },
                            ],
                      reviewMethodVersion: line(brief, "reviewMethodVersion: "),
                      routingDigest: line(brief, "routingDigest: "),
                      catalogDigest: line(brief, "catalogDigest: "),
                      items: JSON.parse(
                        brief.slice(brief.indexOf(HOST_OUTCOMES) + HOST_OUTCOMES.length).split("\n")[0],
                      ),
                      artifact: JSON.parse(line(brief, "artifact JSON: ")!),
                      checks: JSON.parse(line(brief, "checks JSON: ")!),
                    }
                    const running = SessionMessage.Assistant.make({
                      id: messageID,
                      type: "assistant",
                      agent: "lucy",
                      model: reviewModel,
                      time: { created: time.created },
                      content: [
                        {
                          type: "tool",
                          id: callID,
                          name: MaestroReviewTools.names.review,
                          time: { created: time.created },
                          state: { status: "running", input: reviewInput, structured: {}, content: [] },
                        },
                      ],
                    })
                    const runningEntries = yield* store.entries(id)
                    const {
                      id: runningID,
                      type: runningType,
                      ...runningData
                    } = Schema.encodeSync(SessionMessage.Message)(running)
                    yield* db
                      .insert(SessionMessageTable)
                      .values({
                        id: SessionMessage.ID.make(runningID),
                        session_id: id,
                        type: runningType,
                        seq: (runningEntries.at(-1)?.seq ?? 0) + 1,
                        time_created: DateTime.toEpochMillis(time.created),
                        data: runningData,
                      })
                      .run()
                      .pipe(Effect.orDie)
                    if(reviewPhase==="code"){
                      const before=yield* board.nativeState("NAT",1)
                      if(!before?.candidateRef)return yield* Effect.die("missing review candidate")
                      expect(before.column).toBe("lucy-code")
                      expect(BoardReviewReceipts.refusal([])).toBeUndefined()
                      const unproven:Writer={kind:"seat",seat:"lucy",sessionID:id,messageID,callID,model:reviewModel}
                      expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({project:"NAT",number:1,commandID:`missing-receipt-${id}`,expectedRevision:before.revision,action:{kind:"result",outcome:"review-pass",sessionID:id,receiptRef:"missing-native-review",candidateRef:before.candidateRef}},unproven)))).toBe(true)
                      expect(yield* board.nativeState("NAT",1)).toEqual(before)
                      expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({project:"NAT",number:2,commandID:`dependency-before-${id}`,expectedRevision:-1,action:{kind:"adopt"}},maestro)))).toBe(true)
                      expect(yield* board.nativeState("NAT",2)).toBeUndefined()
                    }
                    const out = yield* Tool.settle(
                      reviewRuntime.toolset[MaestroReviewTools.names.review],
                      { type: "tool-call", id: callID, name: MaestroReviewTools.names.review, input: reviewInput },
                      {
                        sessionID: id,
                        agent: AgentV2.ID.make("lucy"),
                        assistantMessageID: messageID,
                        toolCallID: callID,
                        model: reviewModel,
                      },
                    )
                    const completedContent: SessionMessage.Assistant["content"] = [
                      {
                        type: "tool",
                        id: callID,
                        name: MaestroReviewTools.names.review,
                        time,
                        state: {
                          status: "completed",
                          input: reviewInput,
                          structured: Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Unknown))(
                            out.structured,
                          ),
                          content: out.content,
                        },
                      },
                    ]
                    const completed = SessionMessage.Assistant.make({
                      id: messageID,
                      type: "assistant",
                      agent: "lucy",
                      model: reviewModel,
                      time,
                      finish: "tool-calls",
                      content: completedContent,
                    })
                    const {
                      id: _,
                      type: completedType,
                      ...completedData
                    } = Schema.encodeSync(SessionMessage.Message)(completed)
                    yield* db
                      .update(SessionMessageTable)
                      .set({ type: completedType, data: completedData })
                      .where(eq(SessionMessageTable.id, messageID))
                      .run()
                      .pipe(Effect.orDie)
                    content = [{ type: "text", id: "text", text: "recorded" }]
                    const terminal = SessionMessage.Assistant.make({
                      id: SessionMessage.ID.create(),
                      type: "assistant",
                      agent: "lucy",
                      model: reviewModel,
                      finish: "stop",
                      time,
                      content,
                    })
                    const {
                      id: terminalID,
                      type: terminalType,
                      ...terminalData
                    } = Schema.encodeSync(SessionMessage.Message)(terminal)
                    const finalEntries = yield* store.entries(id)
                    yield* db
                      .insert(SessionMessageTable)
                      .values({
                        id: SessionMessage.ID.make(terminalID),
                        session_id: id,
                        type: terminalType,
                        seq: (finalEntries.at(-1)?.seq ?? 0) + 1,
                        time_created: DateTime.toEpochMillis(time.created),
                        data: terminalData,
                      })
                      .run()
                      .pipe(Effect.orDie)
                    return
                  }
                  const assistant = SessionMessage.Assistant.make({
                    id: messageID,
                    type: "assistant",
                    agent: "lucy",
                    model: reviewModel,
                    finish: "stop",
                    time,
                    content,
                  })
                  const { id: _, type, ...data } = Schema.encodeSync(SessionMessage.Message)(assistant)
                  const entries = yield* store.entries(id)
                  yield* db
                    .insert(SessionMessageTable)
                    .values({
                      id: messageID,
                      session_id: id,
                      type,
                      seq: (entries.at(-1)?.seq ?? 0) + 1,
                      time_created: DateTime.toEpochMillis(time.created),
                      data,
                    })
                    .run()
                    .pipe(Effect.orDie)
                }).pipe(Effect.orDie),
            }
            const reviewRuntime = MaestroReviewTools.runtime({
              services: {
                ...planServices,
                atlas: { ...planServices.atlas, skills: { ...skills, list: () => Effect.succeed(reviewSkills()) } },
              },
              sessions: Option.some(reviewSessions),
              execution: Option.some(controlledExecution),
              gate: (ctx, owner, refusal) =>
                ctx.agent === owner ? Effect.void : Effect.fail(new Tool.Failure({ message: refusal })),
              processes,
              permission: reviewPermission,
              analyze: (step) =>
                Effect.succeed({
                  checks: step.packs.map((p) => ({
                    id: p.id,
                    pack: p.id,
                    lane: p.lane,
                    version: "fixture-controlled",
                    status: "pass" as const,
                    workspaceExecuted: false,
                  })),
                  items: {},
                  retained: { uri: "fixture:controlled", total: 0, unread: {} },
                }),
            })
            const reviewResult = yield* BoardNativeReview.request(
              { ...planServices, board, sessions: reviewSessions, models: reviewModels, review: reviewRuntime },
              { eventID: planDispatch.id, validationRecordID: validation.id, model: reviewModel, tier: "quick" },
            )
            expect(reviewResult.disposition).toBe("pass")
            if (!("action" in reviewResult) || !reviewResult.action)
              return yield* Effect.die("Board review did not produce native action")
            const reviewedReceipt = yield* WorkflowRecordsV2.review(db, reviewResult.receiptID)
            if (!reviewedReceipt) return yield* Effect.die("Missing native reviewed receipt")
            const originReceipt = yield* MaestroReviewRecords.boardOrigin(db, reviewResult.receiptID)
            expect(originReceipt?.reviewerSessionID).toBe(reviewResult.actor.sessionID ?? undefined)
            expect(originReceipt?.dispatchEventID).toBe(planDispatch.id)
            expect(originReceipt?.model).toEqual(reviewModel)
            if (!originReceipt) return yield* Effect.die("Missing origin")
            expect(
              Exit.isFailure(yield* Effect.exit(BoardReviewSession.checkInbox(db, originReceipt.reviewerSessionID))),
            ).toBe(true)
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  BoardReviewSession.finishTurn(db, originReceipt.reviewerSessionID, originReceipt.promptID),
                ),
              ),
            ).toBe(true)
            const beforePlanReplay = reviewDrains
            const planReplay = yield* BoardNativeReview.request(
              { ...planServices, board, sessions: reviewSessions, models: reviewModels, review: reviewRuntime },
              { eventID: planDispatch.id, validationRecordID: validation.id, model: reviewModel, tier: "quick" },
            )
            expect(planReplay.receiptID).toBe(reviewResult.receiptID)
            expect(reviewDrains).toBe(beforePlanReplay)

            let state = (yield* board.nativeState("NAT", 1))!
            yield* board.nativeCommand(
              {
                project: "NAT",
                number: 1,
                commandID: "plan-review-pass",
                expectedRevision: state.revision,
                action: reviewResult.action,
              },
              reviewResult.actor,
            )
            expect((yield* board.nativeState("NAT", 1))?.column).toBe("backend")
            const servicesM = {
              ...planServices,
              location: {
                directory: AbsolutePath.make(directory),
                project: { id: Project.ID.global, directory: AbsolutePath.make(directory) },
              },
              canonical: (id: string) => id,
            }
            const mandate = yield* BoardNativeMandate.propose(servicesM, {
              planRef: revision.id,
              validationRef: validation.id,
              model,
            })
            expect(
              yield* BoardNativeMandate.propose(servicesM, {
                planRef: revision.id,
                validationRef: validation.id,
                model,
              }),
            ).toEqual(mandate)
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  BoardNativeMandate.verifyPresentation(servicesM, {
                    planRef: revision.id,
                    validationRef: validation.id,
                    intent: { ...mandate.intent, prompt: "different prompt" },
                  }),
                ),
              ),
            ).toBe(true)
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  BoardNativeMandate.verifyPresentation(servicesM, {
                    planRef: revision.id,
                    validationRef: validation.id,
                    intent: { ...mandate.intent, model: "other/model" },
                  }),
                ),
              ),
            ).toBe(true)
            const approvalTools = MaestroApprovalTools.tools({
              services: planServices,
              gate,
              verifyBoardIntent: (value) => BoardNativeMandate.verifyPresentation(servicesM, value),
              verifyWorkflow: () =>
                RelayWorkflowBinding.revalidate(port, revision.workflowBinding).pipe(
                  Effect.andThen(WorkflowAdmissionV2.upstream({ db, events, store }, revision)),
                  Effect.mapError((error) => new Tool.Failure({ message: error.message })),
                ),
            })
            const presentID = SessionMessage.ID.make("msg_board_present"),
              callID = "call_board_present"
            const presentInput = {
              planRevisionID: revision.id,
              validationRecordID: validation.id,
              revisionHash: revision.revisionHash,
              validationHash: MaestroReviewRecords.hash(validation),
              contextHash: context.contextHash,
              contextRecordID: context.id,
              policyHash: validation.reviewPolicyHash,
              intent: mandate.intent,
              methodVersion: "present-v1",
              plan: revision.goal.value,
              provenance: "admission",
              assumptions: [],
              validationLedger: "spec: PASS",
              contextState: "CURRENT",
            }
            const output = yield* Tool.settle(
              approvalTools[MaestroApprovalTools.names.present],
              { type: "tool-call", id: callID, name: MaestroApprovalTools.names.present, input: presentInput },
              {
                sessionID: authoritySessionID,
                agent: AgentV2.defaultID,
                assistantMessageID: presentID,
                toolCallID: callID,
              },
            )
            const visible = output.content.flatMap((part) =>
              part.type === "text" ? [{ type: "text" as const, text: part.text }] : [],
            )
            const presented = SessionMessage.Assistant.make({
              id: presentID,
              type: "assistant",
              agent: "maestro",
              model,
              finish: "stop",
              time,
              content: [
                {
                  type: "tool",
                  id: callID,
                  name: MaestroApprovalTools.names.present,
                  time,
                  state: { status: "completed", input: presentInput, content: visible, structured: {} },
                },
              ],
            })
            const approve = SessionMessage.User.make({
              id: SessionMessage.ID.make("msg_board_approve"),
              type: "user",
              text: "aprovo",
              time: { created: time.created },
            })
            yield* db
              .insert(SessionMessageTable)
              .values(
                [presented, approve].map((msg, i) => {
                  const { id, type, ...data } = Schema.encodeSync(SessionMessage.Message)(msg)
                  return {
                    id: msg.id,
                    session_id: authoritySessionID,
                    type,
                    seq: i + 3,
                    time_created: DateTime.toEpochMillis(msg.time.created),
                    data,
                  }
                }),
              )
              .run()
              .pipe(Effect.orDie)
            const grant = yield* MaestroApprovalTools.grantAuthorization(planServices, {
              sessionID: authoritySessionID,
              validationRecordID: validation.id,
              approvalMessageID: approve.id,
            })
            expect(grant.taskIntentHash).toBe(GovernanceDispatchV2.taskIntentHash(mandate.intent))
            const request = {
              planRef: revision.id,
              validationRef: validation.id,
              mandateID: mandate.id,
              authorizationID: grant.id,
            }
            const reserved = yield* BoardNativeMandate.reserve(servicesM, request)
            expect((yield* BoardNativeMandate.reserve(servicesM, request)).reservation).toEqual(reserved.reservation)
            mandateWitness = (input) =>
              BoardNativeMandate.verifyAuthorization(servicesM, input).pipe(
                Effect.mapError((error) => new Board.RefusedError({ message: error.message })),
              )
            const command = {
              project: reserved.project,
              number: reserved.number,
              commandID: `authorize-${mandate.id}`,
              expectedRevision: reserved.revision,
              action: reserved.action,
            }
            yield* board.nativeCommand(command, reserved.writer)
            expect((yield* board.nativeState("NAT", 1))?.mandate?.sessionID).toBe(
              GovernanceDispatchV2.childSessionID(grant.id),
            )
            const replayState = yield* board.nativeState("NAT", 1)
            if (!replayState) return yield* Effect.die("missing authorized state")
            expect(yield* board.nativeCommand(command, reserved.writer)).toEqual(replayState)
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  GovernanceDispatchV2.reserve(servicesM, {
                    sessionID: authoritySessionID,
                    authorizationID: grant.id,
                    permission: reserved.reservation.permission,
                  }),
                ),
              ),
            ).toBe(true)
            const sessions = yield* SessionV2.Service,
              models = yield* SessionSubagentModels.Service
            const prepared = yield* BoardNativeMandate.prepareExecution({ ...servicesM, sessions, models }, request)
            const child = prepared.child.id,
              bound = prepared.bound,
              backendRoute = prepared.route,
              prompt = bound.origin.promptID
            expect(child).toBe(SessionV2.ID.make(reserved.reservation.childSessionID))
            expect(backendRoute.intent.body).toBe(mandate.intent.prompt)
            expect(backendRoute.intent.mandateID).toBe(mandate.id)
            expect(
              (yield* BoardNativeMandate.prepareExecution({ ...servicesM, sessions, models }, request)).bound,
            ).toEqual(bound)
            const oldLogical = yield* LogicalTaskV2.read(servicesM, child)
            expect(oldLogical?.taskId).toBe(bound.binding.logicalTaskID)
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  sessions.prompt({
                    id: prompt,
                    sessionID: child,
                    prompt: { text: backendRoute.intent.body },
                    delivery: "queue",
                    resume: false,
                  }),
                ),
              ),
            ).toBe(true)
            const env = yield* Effect.promise(scratch)
            const arm = <A, E>(effect: Effect.Effect<A, E, ArmState.Store>) =>
              Effect.promise(() => run(env, Effect.result(effect), { key: "board-arm-fixture" })).pipe(
                Effect.flatMap((r) => (r._tag === "Success" ? Effect.succeed(r.success) : Effect.fail(r.failure))),
              )
            const relay = {
              create: (input: ArmCreate.Input) => arm(ArmCreate.create(input)),
              holder: (token: RelayArm.Token) => arm(ArmCreate.holder(token)),
              currentStep: (token: RelayArm.Token, binding: RelayArm.WorkflowBinding) =>
                arm(RelayWorkflowCurrentStep.read(token, binding)).pipe(
                  Effect.mapError((error) =>
                    error instanceof RelayWorkflowBinding.Held
                      ? error
                      : new RelayWorkflowBinding.Held({ reason: "WORKFLOW_STATE_ACQUISITION" }),
                  ),
                ),
            }
            const armServices = {
              db,
              events,
              relay,
              authorize: WorkflowAdmissionV2.boardAuthority(servicesM, bound).pipe(
                Effect.mapError((error) => new RelayWorkflowBinding.Held({ reason: error.message })),
              ),
              materialized: RelayWorkflowBinding.revalidate(port, bound.binding.definition).pipe(
                Effect.mapError((error) =>
                  error instanceof RelayWorkflowBinding.Held
                    ? error
                    : new RelayWorkflowBinding.Held({ reason: "WORKFLOW_BINDING_ACQUISITION" }),
                ),
              ),
              directory,
              checks: new Set(WorkflowRelayV2.GLOBAL_ACCEPTANCE),
            }
            const view = yield* BoardArmV2.admit(armServices, bound)
            expect(view.state).toBe("active")
            expect(view.ledgerSeq).toBe(-1)
            expect(yield* BoardArmV2.admit(armServices, bound)).toEqual(view)
            expect(yield* WorkflowRecordsV2.read(db, child)).toEqual(bound)
            const admitted = yield* NativeSession.admitBoard(
              db,
              sessions,
              store,
              backendRoute.intent,
              backendRoute.guard,
              { resume: false },
            )
            expect(admitted.id).toBe(prompt)
            expect(
              (yield* NativeSession.admitBoard(db, sessions, store, backendRoute.intent, backendRoute.guard, {
                resume: false,
              })).id,
            ).toBe(prompt)
            yield* WorkflowAdmissionV2.boardAuthority(servicesM, bound, false, true)
            for (const bad of [
              { id: SessionMessage.ID.create(), text: backendRoute.intent.body, delivery: "queue" as const },
              { id: prompt, text: "tampered", delivery: "queue" as const },
              { id: prompt, text: backendRoute.intent.body, delivery: "steer" as const },
            ])
              expect(
                Exit.isFailure(
                  yield* Effect.exit(
                    sessions.prompt({
                      id: bad.id,
                      sessionID: child,
                      prompt: { text: bad.text },
                      delivery: bad.delivery,
                      resume: false,
                    }),
                  ),
                ),
              ).toBe(true)
            expect(
              yield* db
                .select()
                .from(SessionInputTable)
                .where(eq(SessionInputTable.session_id, child))
                .all()
                .pipe(Effect.orDie),
            ).toHaveLength(1)
            // Fixture assistant reply only after real input admission and promotion; no provider call.
            expect(yield* SessionInput.promoteNextQueued(db, events, child)).toBe(true)
            const userRow = yield* db
              .select()
              .from(SessionMessageTable)
              .where(eq(SessionMessageTable.id, prompt))
              .get()
              .pipe(Effect.orDie)
            if (!userRow) return yield* Effect.die("missing actual promoted user message")
            const lateReply = SessionMessage.ID.create(),
              assistant = SessionMessage.Assistant.make({
                id: lateReply,
                type: "assistant",
                agent: "backend",
                model,
                finish: "stop",
                time,
                content: [{ type: "text", id: "txt_late", text: backend }],
              })
            const { id, type, ...data } = Schema.encodeSync(SessionMessage.Message)(assistant)
            yield* db
              .insert(SessionMessageTable)
              .values({
                id: assistant.id,
                session_id: child,
                type,
                seq: userRow.seq + 1,
                time_created: DateTime.toEpochMillis(assistant.time.created),
                data,
              })
              .run()
              .pipe(Effect.orDie)
            const boundRow = { id: bound.origin.bindEventID }
            yield* Effect.promise(() =>
              fs.writeFile(path.join(directory, "src/alpha.ts"), "export const alpha = 3\n// fixture defect\n"),
            )
            const placed = {
              sessionID: authoritySessionID,
              projectID: Project.ID.global,
              planID: revision.id,
              taskID: child,
              directory,
              worktree: directory,
            }
            const inspection = WorkflowSettlementV2.inspectColdReview({ db, git: cli, fs: filesystem }, placed)
            const pendingReview = yield* inspection
            if (pendingReview.status !== "required") return yield* Effect.die("missing held code candidate")
            const settlement = {
              assistantMessageID: lateReply,
              expected: { position: view.position, attempt: view.attempt, ledgerSeq: view.ledgerSeq },
            }
            const holdID = WorkflowRecordsV2.reviewHoldID({ executionSessionID: child, token: bound.token, settlement })
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  WorkflowSettlementV2.settle({
                    checklist: [{ host_check: "cold-review" }],
                    coldReview: WorkflowSettlementV2.requireApprovedReview(pendingReview),
                    held: WorkflowRecordsV2.recordReviewHeld(
                      { db, events },
                      { executionSessionID: child, token: bound.token, settlement, candidate: pendingReview.candidate },
                    ),
                    graded: Effect.succeed(undefined),
                    transition: Effect.die("must not grade before review"),
                  }),
                ),
              ),
            ).toBe(true)
            expect(Exit.isFailure(yield* Effect.exit(BoardWorkflowMandate.assertNoHeldStep(db,bound,view)))).toBe(true)
            expect((yield* relay.currentStep(bound.token, bound.binding)).ledgerSeq).toBe(-1)
            state = (yield* board.nativeState("NAT", 1))!
            const candidateRef = `${validation.id}:${pendingReview.candidate.tree}:${pendingReview.candidate.sha256}`
            const transition = (input: RelayWorkflowTransition.Input) =>
              Effect.promise(() =>
                run(
                  env,
                  Effect.result(
                    Effect.gen(function* () {
                      const ports = yield* Effect.context<Requirements>()
                      const evaluator: RelayWorkflowTransition.Evaluator = {
                        evaluate: (plain, boundary) =>
                          RelayWorkflowEvaluator.native
                            .evaluate({ ...plain, binding: input.binding, settlement: input.settlement }, boundary)
                            .pipe(Effect.provide(ports)),
                        reconcile: (pending, checkpoint) =>
                          RelayWorkflowEvaluator.native.reconcile(pending, checkpoint).pipe(Effect.provide(ports)),
                      }
                      return yield* RelayWorkflowTransition.transition(input).pipe(
                        Effect.provideService(RelayWorkflowTransition.NativeEvaluator, evaluator),
                      )
                    }),
                  ),
                  { key: "board-arm-fixture" },
                ),
              ).pipe(
                Effect.flatMap((r) => (r._tag === "Success" ? Effect.succeed(r.success) : Effect.fail(r.failure))),
                Effect.mapError((error) =>
                  error instanceof RelayWorkflowBinding.Held
                    ? error
                    : new RelayWorkflowBinding.Held({ reason: "WORKFLOW_ARM_STATE_ACQUISITION" }),
                ),
              )
            let resolvedProof: MaestroWorkflowHostV2.ResolvedReviewHold | undefined
            const reviewHost: Parameters<typeof MaestroWorkflowHostV2.resolveReviewHold>[0] = {
              db,store,events,execution:Option.some(noopExecution),
              within: (_bound, use, phase) =>
                      use({
                        relay: { ...relay, transition,settledReceipt:(input)=>arm(RelayWorkflowEvaluator.settledReceipt(input)) },
                        decision: WorkflowAdmissionV2.boardAuthority(servicesM, bound, true, false, phase==="integration").pipe(
                          Effect.mapError((error) => new RelayWorkflowBinding.Held({ reason: error.message })),
                          Effect.asVoid,
                        ),
                        revalidate: armServices.materialized,
                        inspection,
                        checks: new Map([
                          ["cold-review", Effect.die("overridden exact review")],
                          ["package-verification", Effect.succeed({ status: "pass" as const, exitCode: 0 })],
                        ]),
                        host: placed,
                      }).pipe(
                        Effect.mapError((error) =>
                          error instanceof RelayWorkflowBinding.Held
                            ? error
                            : new RelayWorkflowBinding.Held({ reason: "WORKFLOW_SETTLEMENT_ACQUISITION" }),
                        ),
                      ),
            }
            const workflow: Pick<MaestroWorkflowHostV2.Interface, "resolveHeld"|"observeHeld"> = {
              observeHeld: input=>MaestroWorkflowHostV2.observeReviewHold(reviewHost,input),
              resolveHeld: (input) =>
                MaestroWorkflowHostV2.resolveReviewHold(reviewHost,input).pipe(
                  Effect.tap((proof) =>
                    Effect.sync(() => {
                      resolvedProof = proof
                    }),
                  ),
                ),
            }
            workflowEvidence={observeHeld:workflow.observeHeld,verifyResolvedHeld:input=>MaestroWorkflowHostV2.resolveReviewHold(reviewHost,input,"verify"),verifyIntegratedCandidate:input=>MaestroWorkflowHostV2.resolveReviewHold(reviewHost,input,"integration")}
            const holdAction = {
              kind: "result",
              outcome: "backend-ready",
              sessionID: child,
              receiptRef: holdID,
              candidateRef,
            } satisfies Extract<NativeAction,{kind:"result"}>
            yield* board.nativeCommand(
              {
                project: "NAT",
                number: 1,
                commandID: "backend-ready-code",
                expectedRevision: state.revision,
                action: holdAction,
              },
              { kind: "seat", seat: "backend", sessionID: child, messageID: lateReply, callID: null, model },
            )
            const backendReadyRow = (yield* db
              .select()
              .from(EventV2.EventTable)
              .where(eq(EventV2.EventTable.aggregate_id, `board-native:${snap.project.id}`))
              .all()
              .pipe(Effect.orDie)).find((r) => r.data.commandID === "backend-ready-code")
            if (!backendReadyRow) return yield* Effect.die("missing code dispatch event")
            reviewPhase = "code"
            const codeReview = yield* BoardNativeReview.request(
              {
                ...planServices,
                board,
                sessions: reviewSessions,
                models: reviewModels,
                review: reviewRuntime,
                workflow,
              },
              { eventID: backendReadyRow.id, validationRecordID: validation.id, model: reviewModel, tier: "quick" },
            )
            expect(codeReview.disposition).toBe("repair")
            if (!("action" in codeReview) || !codeReview.action) return yield* Effect.die("Missing code review repair")
            expect(codeReview.actor.sessionID).not.toBe(reviewResult.actor.sessionID)
            const codeOrigin = yield* MaestroReviewRecords.boardOrigin(db, codeReview.receiptID)
            expect(codeOrigin?.stage).toBe("code")
            expect(codeOrigin?.candidateRef).toBe(candidateRef)
            const repaired = yield* relay.currentStep(bound.token, bound.binding)
            expect(repaired.attempt).toBe(1)
            expect(repaired.ledgerSeq).toBeGreaterThan(-1)
            if (!resolvedProof) return yield* Effect.die("Missing same-arm evaluation proof")
            expect(repaired.ledgerSeq).toBe(resolvedProof.evaluation.ledgerSeq)
            expect(resolvedProof.codeReviewID).toBe(codeReview.receiptID)
            expect(resolvedProof.holdID).toBe(holdID)
            const beforeCodeReplay = reviewDrains
            const codeReplay = yield* BoardNativeReview.request(
              {
                ...planServices,
                board,
                sessions: reviewSessions,
                models: reviewModels,
                review: reviewRuntime,
                workflow,
              },
              { eventID: backendReadyRow.id, validationRecordID: validation.id, model: reviewModel, tier: "quick" },
            )
            expect(codeReplay.receiptID).toBe(codeReview.receiptID)
            expect(reviewDrains).toBe(beforeCodeReplay)
            expect(yield* relay.currentStep(bound.token, bound.binding)).toEqual(repaired)

            expect(yield* WorkflowRecordsV2.read(db, child)).toEqual(bound)
            state = (yield* board.nativeState("NAT", 1))!
            yield* board.nativeCommand(
              {
                project: "NAT",
                number: 1,
                commandID: "code-review-repair",
                expectedRevision: state.revision,
                action: codeReview.action,
              },
              codeReview.actor,
            )
            expect((yield* board.nativeState("NAT", 1))?.column).toBe("backend")
            const repairRow = (yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.aggregate_id,`board-native:${snap.project.id}`)).all().pipe(Effect.orDie)).find(r => r.data.commandID === "code-review-repair")
            if (!repairRow) return yield* Effect.die("missing repair dispatch")
            expect(Exit.isFailure(yield* Effect.exit(BoardWorkflowMandate.checkInbox(db,bound)))).toBe(true)
            yield* BoardWorkflowMandate.assertNoHeldStep(db,bound,repaired)
            const resumeServices:Parameters<typeof BoardNativeMandate.resumeExecution>[0] = {...servicesM,sessions,workflow:{current: (b) => Effect.gen(function*(){
              if("origin" in b){
                const w=yield* BoardWorkflowMandate.current(db,b)
                const latest=(yield* BoardWorkflowMandate.dispatches(db,b,w)).at(-1)
                if(latest?.rework && (yield* SessionInput.find(db,latest.promptID))?.promotedSeq===undefined)yield* reviewHost.within(b,p=>MaestroWorkflowHostV2.verifyReworkAtPlacement({db,store},b,p,latest))
              }
              const view=yield* relay.currentStep(b.token,b.binding)
              return {token:b.token,binding:b.binding,view}
            })}}
            const repairRequest = {eventID:repairRow.id,executionSessionID:child}
            const reworkLedgerFile=path.join(env.arms,bound.token,"ledger.jsonl")
            const reworkLedger=yield* Effect.promise(()=>fs.readFile(reworkLedgerFile,"utf8"))
            yield* Effect.promise(()=>fs.writeFile(path.join(directory,"src/alpha.ts"),"export const alpha = 9\n"))
            expect(Exit.isFailure(yield* Effect.exit(BoardNativeMandate.resumeExecution(resumeServices,repairRequest,{resume:false})))).toBe(true)
            expect(Exit.isFailure(yield* Effect.exit(BoardWorkflowMandate.checkInbox(db,bound)))).toBe(true)
            expect(yield* Effect.promise(()=>fs.readFile(reworkLedgerFile,"utf8"))).toBe(reworkLedger)
            yield* Effect.promise(()=>fs.writeFile(path.join(directory,"src/alpha.ts"),"export const alpha = 3\n// fixture defect\n"))
            const tamperedLines=reworkLedger.trimEnd().split("\n"),tampered=JSON.parse(tamperedLines.at(-1)!)
            tampered.h="0".repeat(64)
            tamperedLines[tamperedLines.length-1]=JSON.stringify(tampered)
            yield* Effect.promise(()=>fs.writeFile(reworkLedgerFile,tamperedLines.join("\n")+"\n"))
            expect(Exit.isFailure(yield* Effect.exit(BoardNativeMandate.resumeExecution(resumeServices,repairRequest,{resume:false})))).toBe(true)
            expect(Exit.isFailure(yield* Effect.exit(BoardWorkflowMandate.checkInbox(db,bound)))).toBe(true)
            yield* Effect.promise(()=>fs.writeFile(reworkLedgerFile,reworkLedger))
            const repairInput = yield* BoardNativeMandate.resumeExecution(resumeServices,repairRequest,{resume:false})
            expect(repairInput.bound).toEqual(bound)
            const repairPrompt = NativeSession.promptID(repairInput.route.intent)
            expect(repairPrompt).not.toBe(prompt)
            expect((yield* BoardNativeMandate.resumeExecution(resumeServices,repairRequest,{resume:false})).admitted).toEqual(repairInput.admitted)
            expect((yield* BoardWorkflowMandate.checkInbox(db,bound)).pendingDispatch).toBe(true)
            expect(yield* SessionInput.promoteNextQueued(db,events,child)).toBe(true)
            expect((yield* BoardWorkflowMandate.checkPromoted(db,bound)).currentDispatch.promptID).toBe(repairPrompt)
            expect((yield* NativeSession.historicalDelivery(db,store,boundRow.id)).reply?.replyID).toBe(lateReply)
            if (mode === "complete") {
              yield* Effect.promise(() => fs.writeFile(path.join(directory,"src/alpha.ts"),"export const alpha = 3\n"))
              const repairUser=yield* db.select().from(SessionMessageTable).where(eq(SessionMessageTable.id,repairPrompt)).get().pipe(Effect.orDie)
              if(!repairUser)return yield* Effect.die("missing promoted repair user")
              const fixedReply=SessionMessage.Assistant.make({...assistant,id:SessionMessage.ID.create(),content:[{type:"text",id:"txt_fixed",text:backend}]})
              const {id:_fixedEncodedID,type:fixedType,...fixedData}=Schema.encodeSync(SessionMessage.Message)(fixedReply)
              const fixedID=fixedReply.id
              yield* db.insert(SessionMessageTable).values({id:fixedID,session_id:child,type:fixedType,seq:repairUser.seq+1,time_created:DateTime.toEpochMillis(fixedReply.time.created),data:fixedData}).run().pipe(Effect.orDie)
              const fixedCandidate=yield* inspection
              if(fixedCandidate.status!=="required")return yield* Effect.die("corrected candidate must receive fresh review")
              expect(fixedCandidate.candidate.tree).not.toBe(pendingReview.candidate.tree)
              const fixedSettlement={assistantMessageID:fixedID,expected:{position:repaired.position,attempt:repaired.attempt,ledgerSeq:repaired.ledgerSeq}}
              yield* WorkflowRecordsV2.recordReviewHeld({db,events},{executionSessionID:child,token:bound.token,settlement:fixedSettlement,candidate:fixedCandidate.candidate})
              expect(yield* relay.currentStep(bound.token,bound.binding)).toEqual(repaired)
              const fixedWriter:Writer={kind:"seat",seat:"backend",sessionID:child,messageID:fixedID,callID:null,model}
              const fixedProof=yield* BoardNativeSettlement.backendHeld({db,board,store,governance,workflow},repairRow.id,fixedWriter)
              expect(fixedProof.proof.token).toBe(bound.token)
              expect(fixedProof.provenance.promptID).toBe(repairPrompt)
              state=(yield* board.nativeState("NAT",1))!
              yield* board.nativeCommand({project:"NAT",number:1,commandID:"backend-fixed",expectedRevision:state.revision,action:fixedProof.action},fixedWriter)
              const fixedEvent=(yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.aggregate_id,`board-native:${snap.project.id}`)).all().pipe(Effect.orDie)).find(r=>r.data.commandID==="backend-fixed")
              if(!fixedEvent)return yield* Effect.die("missing corrected candidate event")
              codeDecision.verdict="APPROVE"
              const approval=yield* BoardNativeReview.request({...planServices,board,sessions:reviewSessions,models:reviewModels,review:reviewRuntime,workflow},{eventID:fixedEvent.id,validationRecordID:validation.id,model:reviewModel,tier:"quick"})
              expect(approval.disposition).toBe("pass")
              if(!("action" in approval)||!approval.action)return yield* Effect.die("missing integration handoff")
              expect(approval.actor.sessionID).not.toBe(codeReview.actor.sessionID)
              expect(approval.actor.sessionID).not.toBe(reviewResult.actor.sessionID)
              expect((yield* relay.currentStep(bound.token,bound.binding)).state).toBe("complete")
              const ledgerFile=path.join(env.arms,bound.token,"ledger.jsonl")
              const ledger=yield* Effect.promise(()=>fs.readFile(ledgerFile,"utf8"))
              const anchor=String(JSON.parse(ledger.trim().split("\n").at(-1)!).h)
              const terminalInput={token:bound.token,binding:bound.binding,settlement:fixedSettlement,anchor,worktree:directory}
              const terminal=yield* arm(RelayWorkflowEvaluator.completedReceipt(terminalInput))
              expect(terminal.evaluation.outcome).toBe("complete")
              expect(terminal.evaluation.capture?.results.some(r=>r.provenance.eventID===approval.receiptID)).toBe(true)
              expect(Exit.isFailure(yield* Effect.exit(arm(RelayWorkflowEvaluator.completedReceipt({...terminalInput,anchor:"0".repeat(64)}))))).toBe(true)
              expect(Exit.isFailure(yield* Effect.exit(arm(RelayWorkflowEvaluator.completedReceipt({...terminalInput,settlement}))))).toBe(true)
              expect(yield* Effect.promise(()=>fs.readFile(ledgerFile,"utf8"))).toBe(ledger)

              expect(yield* WorkflowRecordsV2.read(db,child)).toEqual(bound)
              state=(yield* board.nativeState("NAT",1))!
              const approveCommand={project:"NAT",number:1,commandID:"code-review-approved",expectedRevision:state.revision,action:approval.action}
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({...approveCommand,commandID:"wrong-lucy-message"},{...approval.actor,messageID:SessionMessage.ID.create()})))).toBe(true)
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({...approveCommand,commandID:"wrong-lucy-call"},{...approval.actor,callID:"wrong-call"})))).toBe(true)
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({...approveCommand,commandID:"wrong-receipt",action:{...approval.action,receiptRef:codeReview.receiptID}},approval.actor)))).toBe(true)
              yield* Effect.promise(()=>fs.writeFile(path.join(directory,"src/alpha.ts"),"export const alpha = 4\n"))
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({...approveCommand,commandID:"changed-after-approval"},approval.actor)))).toBe(true)
              expect(yield* board.nativeState("NAT",1)).toEqual(state)
              expect(yield* Effect.promise(()=>fs.readFile(ledgerFile,"utf8"))).toBe(ledger)
              yield* Effect.promise(()=>fs.writeFile(path.join(directory,"src/alpha.ts"),"export const alpha = 3\n"))
              const approved=yield* board.nativeCommand(approveCommand,approval.actor)
              const integrated=yield* board.nativeState("NAT",1)
              expect(integrated?.column).toBe("integration")
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({project:"NAT",number:2,commandID:"dependency-before-closure",expectedRevision:-1,action:{kind:"adopt"}},maestro)))).toBe(true)
              expect(yield* board.nativeState("NAT",2)).toBeUndefined()
              expect(yield* board.nativeCommand(approveCommand,approval.actor)).toEqual(approved)
              expect(yield* board.nativeState("NAT",1)).toEqual(integrated)
              expect(yield* Effect.promise(()=>fs.readFile(ledgerFile,"utf8"))).toBe(ledger)

              if(!integrated?.candidateRef)return yield* Effect.die("missing integration candidate")
              const exactCandidate=integrated.candidateRef
              const general=yield* sessions.create({id:SessionV2.ID.create(),parentID:authoritySessionID,agent:AgentV2.ID.make("general"),model,location:(yield* store.get(authoritySessionID))!.location},{inheritParentPlacement:true})
              yield* sessions.setPermission({sessionID:general.id,permission:[{permission:"*",pattern:"*",action:"deny"},{permission:"read",pattern:"*",action:"allow"}]})
              expect((yield* store.permissions(general.id)).some(rule=>rule.action==="*"&&rule.effect==="deny")).toBe(true)
              state=(yield* board.nativeState("NAT",1))!
              yield* board.nativeCommand({project:"NAT",number:1,commandID:"bind-general",expectedRevision:state.revision,action:{kind:"bind",seat:"general",sessionID:general.id,model}},maestro)
              state=(yield* board.nativeState("NAT",1))!
              yield* board.nativeCommand({project:"NAT",number:1,commandID:"request-integration-report",expectedRevision:state.revision,action:{kind:"message",toSeat:"general",text:"Inspect the exact accepted candidate without edits. Return integration-report JSON."}},maestro)
              const reportEvent=(yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.aggregate_id,`board-native:${snap.project.id}`)).all().pipe(Effect.orDie)).find(r=>r.data.commandID==="request-integration-report")
              if(!reportEvent)return yield* Effect.die("missing integration report dispatch")
              const reportRoute=yield* NativeSession.committedDelivery(db,board,store,reportEvent.id)
              // NativeSession.admit defaults to scheduling the Session; this fixture supplies its no-provider execution layer.
              const generalInput=yield* NativeSession.admit(sessions,store,reportRoute.intent,reportRoute.guard)
              expect(yield* SessionInput.promoteNextQueued(db,events,general.id)).toBe(true)
              const reportUser=yield* db.select().from(SessionMessageTable).where(eq(SessionMessageTable.id,generalInput.id)).get().pipe(Effect.orDie)
              if(!reportUser)return yield* Effect.die("missing actual general prompt")
              const generalReply=SessionMessage.Assistant.make({id:SessionMessage.ID.create(),type:"assistant",agent:"general",model,time,finish:"stop",content:[{type:"text",id:"integration-report",text:"```integration-report\n"+JSON.stringify({candidateRef:exactCandidate,verdict:"ready",notes:["Read-only integration fixture"]})+"\n```"}]})
              const {id:_reportEncodedID,type:reportType,...reportData}=Schema.encodeSync(SessionMessage.Message)(generalReply)
              yield* db.insert(SessionMessageTable).values({id:generalReply.id,session_id:general.id,type:reportType,seq:reportUser.seq+1,time_created:DateTime.toEpochMillis(generalReply.time.created),data:reportData}).run().pipe(Effect.orDie)
              const integrator:Writer={kind:"seat",seat:"general",sessionID:general.id,messageID:generalReply.id,callID:null,model}
              // Scope the test policy to this exact disposable local card and candidate.
              localArtifactPolicy=scope=>scope.boardProjectID===snap.project.id&&scope.issueID===snap.issues[0].id&&scope.candidateRef===exactCandidate?Effect.succeed({closureAuthority:"maestro" as const}):Effect.fail(new ToolFailure({message:"wrong local artifact scope"}))
              const integrationServices={...planServices,workflow:workflowEvidence,localArtifactPolicy}
              const reportRequest={eventID:reportEvent.id,writer:integrator}
              expect(Exit.isFailure(yield* Effect.exit(BoardNativeIntegration.freeze({...integrationServices,localArtifactPolicy:undefined},reportRequest)))).toBe(true)
              expect(Exit.isFailure(yield* Effect.exit(BoardNativeIntegration.freeze(integrationServices,{...reportRequest,writer:{...integrator,messageID:SessionMessage.ID.create()}})))).toBe(true)
              yield* Effect.promise(()=>fs.writeFile(path.join(directory,"src/alpha.ts"),"export const alpha = 4\n"))
              expect(Exit.isFailure(yield* Effect.exit(BoardNativeIntegration.freeze(integrationServices,reportRequest)))).toBe(true)
              yield* Effect.promise(()=>fs.writeFile(path.join(directory,"src/alpha.ts"),"export const alpha = 3\n"))
              const artifactRef="refs/orchestra/board/result/"+GovernanceRecordsV2.hash([snap.project.id,snap.issues[0].id,mandate.id,exactCandidate])
              const targetRef="refs/orchestra/board/test-dangling"
              expect((yield* cli.run(["symbolic-ref",artifactRef,targetRef],{cwd:directory})).exitCode).toBe(0)
              expect(Exit.isFailure(yield* Effect.exit(BoardNativeIntegration.freeze(integrationServices,reportRequest)))).toBe(true)
              expect((yield* cli.run(["show-ref","--verify","--quiet",targetRef],{cwd:directory})).exitCode).toBe(1)
              expect((yield* cli.run(["symbolic-ref","--delete",artifactRef],{cwd:directory})).exitCode).toBe(0)
              const frozen=yield* BoardNativeIntegration.freeze(integrationServices,reportRequest)
              const artifact=yield* BoardNativeIntegration.read(integrationServices,frozen.receiptID)
              expect(artifact.artifactRef).toBe(artifactRef)
              expect(artifact.tree).toBe(fixedCandidate.candidate.tree)
              expect(artifact.ledgerAnchor).toBe(anchor)
              expect(yield* BoardNativeIntegration.freeze(integrationServices,reportRequest)).toEqual(frozen)
              state=(yield* board.nativeState("NAT",1))!
              const readyCommand={project:"NAT",number:1,commandID:"integration-ready",expectedRevision:state.revision,action:frozen.action}
              yield* board.nativeCommand(readyCommand,integrator)
              const ready=(yield* board.nativeState("NAT",1))!
              expect(ready.integrationRef).toBe(frozen.receiptID)
              expect(ready.column).toBe("integration")
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({project:"NAT",number:2,commandID:"dependency-before-official-close",expectedRevision:-1,action:{kind:"adopt"}},maestro)))).toBe(true)
              const closeCommand={project:"NAT",number:1,commandID:"official-close",expectedRevision:ready.revision,action:{kind:"close",candidateRef:exactCandidate,receiptRef:frozen.receiptID} satisfies Extract<NativeAction,{kind:"close"}>}
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({...closeCommand,commandID:"general-close"},integrator)))).toBe(true)
              const originalTree=yield* cli.run(["rev-parse","HEAD^{tree}"],{cwd:directory})
              expect(originalTree.exitCode).toBe(0)
              expect((yield* cli.run(["update-ref","--no-deref",artifactRef,originalTree.text().trim(),artifact.tree],{cwd:directory})).exitCode).toBe(0)
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({...closeCommand,commandID:"altered-ref-close"},maestro)))).toBe(true)
              expect((yield* cli.run(["update-ref","--no-deref",artifactRef,artifact.tree,originalTree.text().trim()],{cwd:directory})).exitCode).toBe(0)
              yield* Effect.promise(()=>fs.writeFile(path.join(directory,"src/alpha.ts"),"export const alpha = 4\n"))
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({...closeCommand,commandID:"altered-bytes-close"},maestro)))).toBe(true)
              expect(yield* board.nativeState("NAT",1)).toEqual(ready)
              yield* Effect.promise(()=>fs.writeFile(path.join(directory,"src/alpha.ts"),"export const alpha = 3\n"))
              const originalPolicy=localArtifactPolicy
              localArtifactPolicy=scope=>originalPolicy!(scope).pipe(Effect.as({closureAuthority:"owner" as const}))
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({...closeCommand,commandID:"owner-policy-required"},maestro)))).toBe(true)
              expect(yield* board.nativeState("NAT",1)).toEqual(ready)
              localArtifactPolicy=originalPolicy
              const closed=yield* board.nativeCommand(closeCommand,maestro)
              expect(closed.column).toBe("finished")
              expect(closed.closureRef).toBe(frozen.receiptID)
              expect((yield* cli.run(["rev-parse","HEAD"],{cwd:directory})).text().trim()).toBe(artifact.base)
              expect((yield* cli.run(["cat-file","-t",artifactRef],{cwd:directory})).text().trim()).toBe("tree")
              expect(yield* board.nativeCommand(closeCommand,maestro)).toEqual(closed)
              expect((yield* board.nativeCommand({project:"NAT",number:2,commandID:"dependent-adopt",expectedRevision:-1,action:{kind:"adopt"}},maestro)).column).toBe("archie-plan")
              expect(yield* Effect.promise(()=>fs.readFile(ledgerFile,"utf8"))).toBe(ledger)
              mandateWitness=undefined
              nativeEvidence=undefined
              nativeClosure=undefined
              return
            }
            // Restore fixture worktree only for the original later revocation/mandate replacement test.
            yield* Effect.promise(() => fs.writeFile(path.join(directory, "src/alpha.ts"), "export const alpha = 1\n"))

            expect((yield* NativeSession.historicalDelivery(db, store, boundRow.id)).reply?.replyID).toBe(lateReply)
            yield* board.hold("NAT", 1, { hold: true })
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  sessions.prompt({
                    id: prompt,
                    sessionID: child,
                    prompt: { text: backendRoute.intent.body },
                    delivery: "queue",
                    resume: false,
                  }),
                ),
              ),
            ).toBe(true)
            expect(Exit.isFailure(yield* Effect.exit(BoardNativeMandate.reserve(servicesM, request)))).toBe(true)
            expect(
              Exit.isFailure(yield* Effect.exit(NativeSession.committedDelivery(db, board, store, boundRow.id))),
            ).toBe(true)
            expect((yield* NativeSession.historicalDelivery(db, store, boundRow.id)).reply?.replyID).toBe(lateReply)
            yield* board.hold("NAT", 1, { hold: false })
            state = (yield* board.nativeState("NAT", 1))!
            const owner: Writer = {
              kind: "owner",
              seat: null,
              sessionID: null,
              messageID: null,
              callID: null,
              model: null,
            }
            yield* board.nativeCommand(
              {
                project: "NAT",
                number: 1,
                commandID: "revoke-old-mandate",
                expectedRevision: state.revision,
                action: { kind: "mandate-revoke", mandateID: mandate.id, reason: "fixture owner revoked" },
              },
              owner,
            )
            expect(Exit.isFailure(yield* Effect.exit(BoardWorkflowMandate.checkInbox(db, bound)))).toBe(true)
            expect(
              Exit.isFailure(yield* Effect.exit(NativeSession.committedDelivery(db, board, store, boundRow.id))),
            ).toBe(true)
            expect((yield* NativeSession.historicalDelivery(db, store, boundRow.id)).reply?.replyID).toBe(lateReply)
            state = (yield* board.nativeState("NAT", 1))!
            const lateAction = {
              kind: "result",
              outcome: "backend-ready",
              sessionID: child,
              receiptRef: lateReply,
              candidateRef: "old-candidate",
            } satisfies Extract<NativeAction,{kind:"result"}>
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  board.nativeCommand(
                    {
                      project: "NAT",
                      number: 1,
                      commandID: "late-result",
                      expectedRevision: state.revision,
                      action: lateAction,
                    },
                    { kind: "seat", seat: "backend", sessionID: child, messageID: lateReply, callID: null, model },
                  ),
                ),
              ),
            ).toBe(true)
            expect((yield* board.nativeState("NAT", 1))?.column).toBe("backend")
            const replacement = yield* BoardNativeMandate.propose(servicesM, {
              planRef: revision.id,
              validationRef: validation.id,
              model,
            })
            expect((yield* board.nativeState("NAT", 1))?.reviewCandidate).toBeUndefined()
            expect(replacement.id).not.toBe(mandate.id)
            expect(replacement.intent.prompt).not.toBe(mandate.intent.prompt)
            expect(
              Exit.isFailure(
                yield* Effect.exit(BoardNativeMandate.reserve(servicesM, { ...request, mandateID: replacement.id })),
              ),
            ).toBe(true)
            expect(
              isDeepStrictEqual(yield* LogicalTaskV2.read({ ...servicesM, canonical: (id) => id }, child), oldLogical),
            ).toBe(true)
            expect((yield* NativeSession.historicalDelivery(db, store, boundRow.id)).reply?.replyID).toBe(lateReply)
            mandateWitness = undefined
            nativeEvidence=undefined
            nativeClosure=undefined
          }).pipe(
            Effect.provide(
              Layer.mergeAll(
                boardExecutionLayer(directory, undefined, entries, [
                  [AppProcess.node, processNode],
                  [Board.node, boardNode],
                ]),
                gitLayer,
                configLayer,
                skillsLayer,
              ),
            ),
          )
        }),
      ),
    ),
  30000,
)

const formalPlan=(tasksV2:boolean,delegated=false,tasksV3=false,policyDrift=false,planDrift=false,rejectOnly=false,authorityRace?:'grant'|'reserve'|'create',prepareOnly=false)=>Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const directory = yield* worktree
          const coreProjectID = Project.ID.make("board-native-formal-plan")
          const entries = [
            new Config.Document({
              type: "document",
              info: new Config.Info({ maestro: { atlas: { projectID: coreProjectID, directory: "." } } }),
            }),
          ]
          const managed=new Set<string>()
          const transport = fixtureGit(directory,managed)
          const gitLayer = Layer.mock(GitCli.Service, {
            ...transport,
            branch: (cwd) =>
              transport
                .run(["rev-parse", "--abbrev-ref", "HEAD"], { cwd })
                .pipe(Effect.map((r) => (r.exitCode === 0 ? r.text().trim() : undefined))),
            defaultBranch: (cwd) =>
              transport
                .run(["rev-parse", "--verify", "refs/heads/main"], { cwd })
                .pipe(Effect.map((r) => (r.exitCode === 0 ? { name: "main", ref: "refs/heads/main" } : undefined))),
            mergeBase: (cwd, ref, tip) =>
              transport
                .run(["merge-base", ref, tip ?? "HEAD"], { cwd })
                .pipe(Effect.map((r) => (r.exitCode === 0 ? r.text().trim() : undefined))),
            status: (cwd) =>
              transport.run(["status", "--porcelain=v1", "-z", "--untracked-files=all"], { cwd }).pipe(
                Effect.map((r) => {
                  if (r.exitCode !== 0) throw Error("fixture status failed")
                  return r
                    .text()
                    .split("\0")
                    .filter(Boolean)
                    .map((line) => ({
                      file: line.slice(3),
                      code: line.slice(0, 2),
                      status:
                        line.slice(0, 2).includes("?") || line.slice(0, 2).includes("A")
                          ? ("added" as const)
                          : line.slice(0, 2).includes("D")
                            ? ("deleted" as const)
                            : ("modified" as const),
                    }))
                }),
              ),
          })
          const configLayer = Layer.mock(Config.Service, { entries: () => Effect.succeed(entries) })
          const skillsLayer = Layer.mock(SkillV2.Service, { list: () => Effect.succeed([]) })
          yield* Effect.gen(function* () {
            const database=yield* Database.Service
            const {db}=database,
              board = yield* Board.Service,
              store = yield* SessionStore.Service,
              events = yield* EventV2.Service,
              cli = yield* GitCli.Service,
              filesystem = yield* FSUtil.Service,
              config = yield* Config.Service,
              skills = yield* SkillV2.Service,
              sessions = yield* SessionV2.Service,
              models = yield* SessionSubagentModels.Service
            yield* atlas(directory, coreProjectID)
            yield* Effect.promise(async () => {
              await fs.mkdir(path.join(directory, "docs"), { recursive: true })
              await fs.writeFile(path.join(directory, "docs/plan.md"), "Fixture CSV plan\n")
              if(tasksV3){await fs.mkdir(path.join(directory,'test'),{recursive:true});await fs.writeFile(path.join(directory,'test/board-wp-integration.test.ts'),`import { test, expect } from 'bun:test'
import { readFileSync } from 'node:fs'
test('accepted API contract',()=>{expect(readFileSync(new URL('../src/schema/contract.txt',import.meta.url),'utf8')).toBe('columns: id,name\\n')})
test('export matches accepted API',()=>{expect(readFileSync(new URL('../src/export/report.txt',import.meta.url),'utf8')).toBe('export '+readFileSync(new URL('../src/schema/contract.txt',import.meta.url),'utf8'))})
`)}
            })

            const git = Effect.fnUntraced(function* (...args: string[]) {
              const r = yield* cli.run(
                [
                  "-c",
                  "user.email=fixture@example.com",
                  "-c",
                  "user.name=Fixture",
                  "-c",
                  "commit.gpgsign=false",
                  ...args,
                ],
                { cwd: directory },
              )
              if (r.exitCode !== 0) return yield* Effect.die(r.stderr.toString())
              return r.text().trim()
            })
            yield* git("branch", "-M", "main")
            yield* git("checkout", "-b", "repair-fixture")
            yield* git("add", ".")
            yield* git("commit", "-m", "Own context fixture")
            const placementPorts=tasksV3?{copies:yield* ProjectCopy.Service,directories:yield* ProjectDirectories.Service,git:yield* Git.Service,projects:yield* Project.Service}:undefined
            if(placementPorts){
             const projectResolver=yield* Project.Service,source=yield* placementPorts.git.repo.discover(AbsolutePath.make(directory))
             if(!source)return yield* Effect.die('Fixture Git source missing')
             yield* projectResolver.commit({store:source.commonDirectory,id:coreProjectID})
             expect((yield* projectResolver.resolve(AbsolutePath.make(directory))).id).toBe(coreProjectID)
            }
            yield* db
              .insert(ProjectTable)
              .values({ id: coreProjectID, worktree: AbsolutePath.make(directory), sandboxes: [] }).onConflictDoNothing()
              .run()
              .pipe(Effect.orDie)
            const authority = yield* session({ directory, agent: "maestro" })
            yield* db
              .update(SessionTable)
              .set({ project_id: coreProjectID, model })
              .where(eq(SessionTable.id, authority))
              .run()
              .pipe(Effect.orDie)
            yield* board.project({ key: "PLN", name: "Native formal plan", repo: coreProjectID, reason: "Fixture" })
            const snap = yield* board.snapshot("PLN")
            const cap = yield* board.nativeCapture(coreProjectID, {
              projectID: snap.project.id,
              commandID: crypto.randomUUID(),
              title: "CSV export",
              body: "Create a CSV export with observable acceptance.",
              epic: null,
            })
            if (!cap.issue) return yield* Effect.die("Captured card missing")
            const pinnedFile='test/board-wp-integration.test.ts',requiredCases=[{file:pinnedFile,name:'accepted API contract',minAssertions:1},{file:pinnedFile,name:'export matches accepted API',minAssertions:1}],ownerSelection={mode:'local-maestro-linear-named-v1' as const,requiredCases}
            const setPolicy=(expectedRevision:number,selection:BoardNative.WPAcceptanceSelection|null)=>board.nativeScope(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:'wp-acceptance-policy-set',issueID:cap.issue!.id,expectedRevision,selection}})
            const ownerReceipt=tasksV3?yield* setPolicy(-1,ownerSelection):undefined
            const reviewedPolicy:BoardNative.WPCoveragePolicy={kind:'named-package-cases-v1',policyRef:ownerReceipt?.eventID??'unused-legacy',requiredCases}
            if(ownerReceipt){expect(ownerReceipt).toMatchObject({kind:'wp-acceptance-policy',scopeID:cap.issue.id,policyRevision:0});expect(ownerReceipt.eventID).toMatch(/^evt_board_wp_policy_[a-f0-9]{64}$/);expect(BoardNative.ownerWPAcceptancePolicy(BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(db,snap.project.id)),cap.issue.id)).toEqual(BoardNative.normalizeWPCoveragePolicy(reviewedPolicy))}

            const campaignReceipt=delegated?yield* board.nativeScope(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:'campaign-create',title:'Fixture delegated scope',authoritySessionID:authority,memberWPIDs:[cap.issue.id],acquiredWPIDs:[cap.issue.id],budgetUsd:null}}):undefined
            if(campaignReceipt){
              const reference=yield* board.nativeCapture(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:'Reference campaign owned WP',body:'Distinct fixture intention',epic:null})
              if(!reference.issue)return yield* Effect.die('Reference campaign fixture missing')
              const otherCampaign=yield* board.nativeScope(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:'campaign-create',title:'Reference only for first WP',authoritySessionID:authority,memberWPIDs:[cap.issue.id,reference.issue.id],acquiredWPIDs:[reference.issue.id],budgetUsd:null}})
              expect(BoardNative.taskCampaignAuthority(yield* BoardNative.readProjectJournalEntries(db,snap.project.id),cap.issue.id,authority,otherCampaign.scopeID)).toBeUndefined()
            }
            const services = { db, events, store, board, sessions, models }
            const prepared = yield* BoardNativePlanning.stage(services, {
              boardProjectID: snap.project.id,
              issueID: cap.issue.id,
              captureActivityID: cap.activity,
              authoritySessionID: authority,
              model,
              ...(tasksV2?{planningMethod:tasksV3?"tasks-v3" as const:"tasks-v2" as const}:{}),
            })
            const frame = yield* BoardNativeAdmission.stageAuthority(services, prepared.route.intent.eventID)
            const insertReply = Effect.fnUntraced(function* (
              id: SessionV2.ID,
              promptID: SessionMessage.ID,
              agent: string,
              text: string,
            ) {
              const u = yield* db
                .select()
                .from(SessionMessageTable)
                .where(eq(SessionMessageTable.id, promptID))
                .get()
                .pipe(Effect.orDie)
              if (!u) return yield* Effect.die("Actual promoted input missing")
              const reply = SessionMessage.Assistant.make({
                id: SessionMessage.ID.create(),
                type: "assistant",
                agent,
                model,
                finish: "stop",
                time,
                content: [{ type: "text", id: "txt_fixture", text }],
              })
              const { type, ...data } = Schema.encodeSync(SessionMessage.Message)(reply)
              const { id: _, ...body } = data
              yield* db
                .insert(SessionMessageTable)
                .values({
                  id: reply.id,
                  session_id: id,
                  type,
                  seq: u.seq + 1,
                  time_created: DateTime.toEpochMillis(time.created),
                  data: body,
                })
                .run()
                .pipe(Effect.orDie)
              return reply
            })
            expect(yield* SessionInput.promoteNextQueued(db, events, authority)).toBe(true)
            const assessment = {
              kind: "work",
              goal: "CSV export",
              known: [{ text: "CSV export requested", source: "stakeholder" }],
              proposals: [],
              unknowns: [],
              uncertainty: "Bounded fixture",
              activeWorkEffect: "none",
              reason: "Goal clear",
            }
            yield* insertReply(
              authority,
              frame.messageID,
              "maestro",
              ["```board-admission", JSON.stringify(assessment), "```"].join("\n"),
            )
            const admission = yield* BoardNativeAdmission.settle(services, prepared.route.intent.eventID)
            expect(admission.record.outcome).toBe("READY_TO_DRAFT")
            const authoringDirectory = yield* worktree
            const authoring = yield* AuthoringStore.open(authoringDirectory, coreProjectID)
            const draft = yield* AuthoringGraph.project("Native formal plan fixture", {
              retry_budget: 3,
              work_packages: [
                { id: "first", instructions: "Implement CSV", checklist: [{ id: "check", cmd: "true" }] },
              ],
            })
            const saved = yield* authoring.save({ body: draft })
            yield* authoring.publish(saved.id, saved.versionId)
            const port: RelayWorkflowBinding.PublicationPort & {
              readonly knowledge: NonNullable<RelayWorkflowBinding.PublicationPort["knowledge"]>
              readonly acceptance: typeof WorkflowRelayV2.ACCEPTANCE_CONTROLS
            } = {
              projectID: coreProjectID,
              acceptance: WorkflowRelayV2.ACCEPTANCE_CONTROLS,
              use: (read) => read(authoring),
              skills: () => Effect.die("no skill selected"),
              knowledge: () => Effect.die("no knowledge selected"),
            }
            const publication = () => Effect.succeed(port)
            const field = (value: string) => ({ value, source: "upstream" as const })
const fixtureTasks=[
 {key:'schema',title:'Specify CSV schema',goal:'Define accepted column order',workCard:"## Completeness Criteria\nSpecify every column.\n## Success Criteria\nColumn order exact.\n## Invariants\nExisting API preserved.\n## Quality Standards\nExplicit typed schema.\n## Definition of Done\nSchema reviewed.",dependsOn:[]},
 {key:'export',title:'Implement CSV export',goal:'Export using accepted schema',workCard:"## Completeness Criteria\nExport all rows.\n## Success Criteria\nCSV matches schema.\n## Invariants\nNo API regressions.\n## Quality Standards\nDeterministic output.\n## Definition of Done\nExport tests pass.",dependsOn:['schema']}
].map(t=>({...t,...(tasksV3?{workflow:{documentID:saved.id,parameters:{},writePaths:[t.key==="schema"?"src/schema":"src/export"]}}:{})}))

            const proposal = {
              ...(tasksV2?{tasks:fixtureTasks}:{}),
              workCard:"## Completeness Criteria\nCSV export included.\n## Success Criteria\nCSV matches accepted columns.\n## Invariants\nExisting API preserved.\n## Quality Standards\nTyped deterministic output.\n## Definition of Done\nRequired tests and receipts pass.",
              methodVersion: "plan-v1",
              goal: field("CSV export"),
              acceptance: [field("CSV downloads")],
              scope: [field("backend")],
              units: [units[0]],
              constraints: [],
              reviewRequirement: field("cold review"),
              assumptions: [],
              risks: [],
              workflow: { documentID: saved.id, parameters: {}, writePaths: ["src"] },
            }
            const planText = (p: unknown) =>
              [
                "Draft only.",
                "```board-plan",
                JSON.stringify(p),
                "```",
                "```upstream-result",
                JSON.stringify(upstreamCard),
                "```",
              ].join("\n")
            const child = prepared.child.id
            expect(yield* SessionInput.promoteNextQueued(db, events, child)).toBe(true)
            const assistant = yield* insertReply(
              child,
              NativeSession.promptID(prepared.route.intent),
              "archie",
              planText({ ...proposal, admissionMessageID: "msg_unrelated_legacy" }),
            )
            const planServices = { ...services, atlas: { git: cli, fs: filesystem, config, skills } }
            const record = () =>
              MaestroPlanningTools.recordBoardPlan(planServices, publication, {
                eventID: prepared.route.intent.eventID,
                authorMessageID: assistant.id,
              })
            expect(Exit.isFailure(yield* Effect.exit(record()))).toBe(true)
            for(const workCard of [undefined,proposal.workCard+"\n## Invariants\nDuplicate section."]){
              const malformed=SessionMessage.Assistant.make({...assistant,content:[{type:"text",id:"txt_fixture",text:planText({...proposal,workCard})}]})
              const {id:_,type:__,...data}=Schema.encodeSync(SessionMessage.Message)(malformed)
              yield* db.update(SessionMessageTable).set({data}).where(eq(SessionMessageTable.id,assistant.id)).run().pipe(Effect.orDie)
              expect(Exit.isFailure(yield* Effect.exit(record()))).toBe(true)
            }
            if(tasksV2){
              const [schemaTask,exportTask]=fixtureTasks
              const invalid=[undefined,[schemaTask,schemaTask],[schemaTask,{...exportTask,dependsOn:["missing"]}],[{...schemaTask,dependsOn:["export"]},exportTask],[{...schemaTask,workCard:schemaTask.workCard.replace("## Definition of Done","## Missing")},exportTask]]
              if(tasksV3){
                invalid.push([schemaTask,{...exportTask,workflow:undefined}],[schemaTask,{...exportTask,workflow:{documentID:saved.id,parameters:{},writePaths:["docs"]}}],[schemaTask,{...exportTask,workflow:{documentID:saved.id,parameters:{},writePaths:["../escape"]}}])
              }else invalid.push([schemaTask,{...exportTask,workflow:{documentID:saved.id,parameters:{},writePaths:["src/export"]}}])
              for(const tasks of invalid){
                const malformed=SessionMessage.Assistant.make({...assistant,content:[{type:"text",id:"txt_fixture",text:planText({...proposal,tasks})}]})
                const {id:_,type:__,...data}=Schema.encodeSync(SessionMessage.Message)(malformed)
                yield* db.update(SessionMessageTable).set({data}).where(eq(SessionMessageTable.id,assistant.id)).run().pipe(Effect.orDie)
                expect(Exit.isFailure(yield* Effect.exit(record()))).toBe(true)
              }
              for(const fake of [{...proposal,workCard:proposal.workCard+"\n\n## Task decomposition (host-bound)\nFake host content."},{...proposal,tasks:fixtureTasks.map(t=>({...t,workCard:t.workCard+"\n\n## Task decomposition (host-bound)\nFake section."}))},...(tasksV3?[{...proposal,workCard:proposal.workCard+"\n\n"+BoardNative.wpAcceptanceHeading+"\nFake policy."},{...proposal,tasks:fixtureTasks.map(t=>({...t,workCard:t.workCard+"\n\n"+BoardNative.wpAcceptanceHeading+"\nFake policy."}))}]:[])]){
                const malformed=SessionMessage.Assistant.make({...assistant,content:[{type:"text",id:"txt_fixture",text:planText(fake)}]})
                const {id:_,type:__,...data}=Schema.encodeSync(SessionMessage.Message)(malformed)
                yield* db.update(SessionMessageTable).set({data}).where(eq(SessionMessageTable.id,assistant.id)).run().pipe(Effect.orDie)
                expect(Exit.isFailure(yield* Effect.exit(record()))).toBe(true)
              }
              expect((yield* board.nativeState("PLN",cap.issue!.number))?.column).toBe("archie-plan")
            }
            // Controlled fixture correction only: replace untrusted model output with valid proposal, never used as host evidence until validation below.
            const corrected = SessionMessage.Assistant.make({
              ...assistant,
              content: [{ type: "text", id: "txt_fixture", text: planText(proposal) }],
            })
            const { id: _, type: __, ...data } = Schema.encodeSync(SessionMessage.Message)(corrected)
            yield* db
              .update(SessionMessageTable)
              .set({ data })
              .where(eq(SessionMessageTable.id, assistant.id))
              .run()
              .pipe(Effect.orDie)
            const planned = yield* record()
            expect(yield* record()).toEqual(planned)
            const revision = yield* GovernanceRecordsV2.readWorkflowRevision(db, planned.record.planRevisionID)
            expect(revision.revision).toBe("v4")
            if(revision.revision!=='v4')return yield* Effect.die('Expected actual V4 plan')
            if(tasksV3){
              expect(revision.wpAcceptancePin).toEqual(BoardNative.makeWPAcceptancePin(reviewedPolicy))
              const weak={...reviewedPolicy,requiredCases:[reviewedPolicy.requiredCases[0]!]};expect(Exit.isFailure(yield* Effect.exit(MaestroPlanningTools.recordBoardPlan({...planServices,wpAcceptancePolicy:()=>Effect.succeed(weak)},publication,{eventID:prepared.route.intent.eventID,authorMessageID:assistant.id})))).toBe(true)
              const priorPins=yield* db.select({id:EventV2.EventTable.id}).from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,authority),eq(EventV2.EventTable.type,EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type,4)),sql`json_extract(${EventV2.EventTable.data},'$.upstreamAttribution.dispatch.eventID') = ${prepared.route.intent.eventID}`)).all().pipe(Effect.orDie)
              expect(priorPins).toEqual([{id:revision.id}])
              expect(yield* record()).toEqual(planned)
            }else expect(revision.wpAcceptancePin).toBeUndefined()

            expect(revision.admissionMessageID).toBe(admission.id)
            expect(revision.sessionID).toBe(authority)
            expect(revision.upstreamAttribution).toMatchObject({
              schema: "maestro-upstream-board-v1",
              authorSessionID: child,
              dispatch: { eventID: prepared.route.intent.eventID, issueID: cap.issue.id },
            })
            yield* WorkflowAdmissionV2.upstream(services, revision)
            expect(
              Exit.isFailure(
                yield* Effect.exit(
                  WorkflowAdmissionV2.upstream(services, { ...revision, admissionMessageID: "msg_unrelated_legacy" }),
                ),
              ),
            ).toBe(true)
            expect((yield* board.nativeState("PLN", cap.issue.number))?.column).toBe("archie-plan")
            expect(Exit.isFailure(yield* Effect.exit(sessions.resume(child)))).toBe(true)
            const governance=yield* TaskGovernance.Service,processes=yield* AppProcess.Service,noExec=yield* SessionExecution.Service
            const full={...planServices,governance,workflow:{
              observeHeld:()=>Effect.fail(new RelayWorkflowBinding.Held({reason:"No backend in repair fixture"})),
              verifyResolvedHeld:()=>Effect.fail(new RelayWorkflowBinding.Held({reason:"No backend in repair fixture"})),
              verifyIntegratedCandidate:()=>Effect.fail(new RelayWorkflowBinding.Held({reason:"No backend in repair fixture"})),
            }}
            const initial=yield* BoardNativePlanning.settlePlanning(full,publication,prepared.route.intent.eventID)
            const validationID="evt_maestro_validation_"+MaestroReviewRecords.hash([authority,"board-wp-"+revision.revisionHash])
            const validation=yield* GovernanceRecordsV2.readValidation(db,validationID)
            if(!validation)return yield* Effect.die("Actual validation missing")
            const planReader={db,store,events,board}
            const pin=Effect.fnUntraced(function*(eventID:string){const j=yield* board.nativeJournal(coreProjectID,cap.issue!.id);return j.entries.find(e=>e.id===eventID)!.seq})
            const firstSeq=yield* pin(initial.eventID)
            const firstPublic=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,firstSeq)
            expect(firstPublic).toMatchObject({kind:"verified",planRef:initial.planRef,review:{status:"pending"}})
            if(firstPublic.kind!=="verified")return yield* Effect.die("Expected first public plan")
            if(tasksV2){
              const schemaID=BoardNativeTaskPlan.taskID(snap.project.id,cap.issue!.id,"schema"),exportID=BoardNativeTaskPlan.taskID(snap.project.id,cap.issue!.id,"export")
              expect(firstPublic.tasks).toMatchObject([{id:schemaID,key:"schema",definitionStatus:"proposed",dependsOn:[]},{id:exportID,key:"export",definitionStatus:"proposed",dependsOn:[schemaID]}])
              expect(validation.workCard).toContain("Task decomposition (host-bound)")
              expect(validation.checks.map(c=>c.id)).toContain("task-contracts")
              if(tasksV3){
                expect(validation.checks.map(c=>c.id)).toContain("task-execution-bindings")
                expect(validation.checks.map(c=>c.id).join(',')).toBe(BoardNative.boardPlanGateCheckIDs('tasks-v3',revision.wpAcceptancePin))
                expect(validation.workCard).toContain(BoardNative.wpAcceptanceHeading);expect(validation.workCard).toContain(revision.wpAcceptancePin!.policyHash)
                expect(BoardNative.wpAcceptanceValidationMatches(revision,validation)).toBe(true)
                expect(BoardNative.wpAcceptanceValidationMatches(revision,{...validation,workCard:validation.workCard.replace(revision.wpAcceptancePin!.policyHash,'f'.repeat(64))})).toBe(false)
                expect(firstPublic.wpAcceptancePin).toEqual(revision.wpAcceptancePin)

                expect(revision.taskWorkflowBindings?.map(b=>[b.taskID,b.definition.writePaths])).toEqual([[schemaID,["src/schema"]],[exportID,["src/export"]]])
                expect(initial.state.taskGraph?.tasks[0]?.executionBindingHash).toBeTruthy()
                expect(initial.state.taskGraph?.tasks[0]?.executionBindingHash).not.toBe(initial.state.taskGraph?.tasks[1]?.executionBindingHash)
                expect(firstPublic.tasks?.[0]?.executionWorkflow).toMatchObject({documentID:saved.id,writePaths:["src/schema"]})
              }else expect(revision.taskWorkflowBindings).toBeUndefined()
              expect(initial.state.taskGraph).toMatchObject({validationRef:validation.id,workCardHash:validation.workCardHash,tasks:[{id:schemaID,dependsOn:[]},{id:exportID,dependsOn:[schemaID]}]})
              expect(firstPublic.tasks?.map(t=>t.executionReadiness)).toEqual(["awaiting-plan-review","awaiting-plan-review"])
            }else {expect(firstPublic.tasks).toBeNull();expect(initial.state.taskGraph).toBeUndefined()}


            const reviewModel={id:ModelV2.ID.make("repair-review-fixture"),providerID:model.providerID}
            // Controlled review analyzer and assistant fixture follows. It cannot certify actual sandbox execution.
const reviewPermission=PermissionV2.Service.of({evaluate:()=>Effect.die('unused'),authorize:()=>Effect.die('unused'),askExplicit:()=>Effect.die('unused'),assert:()=>Effect.void,ask:()=>Effect.die('unused'),reply:()=>Effect.die('unused'),cancelSession:()=>Effect.void,get:()=>Effect.die('unused'),forSession:()=>Effect.die('unused'),list:()=>Effect.die('unused')})
const appendAssistant=Effect.fnUntraced(function*(sid:SessionV2.ID,msg:SessionMessage.Assistant){const entries=yield* store.entries(sid);const {id:_,type,...data}=Schema.encodeSync(SessionMessage.Message)(msg);yield* db.insert(SessionMessageTable).values({id:msg.id,session_id:sid,type,seq:(entries.at(-1)?.seq??0)+1,time_created:DateTime.toEpochMillis(time.created),data}).run().pipe(Effect.orDie)})
let reviewRuntime:ReturnType<typeof MaestroReviewTools.runtime>
let repairDrains=0
let reviewValidation=validation,reviewWorkCard=validation.workCard,reviewVerdict:'FIX_FIRST'|'APPROVE'|'REJECT'=rejectOnly?'REJECT':'FIX_FIRST',reviewStage:'plan'|'code'='plan'
const controlled:SessionExecution.Interface={...noExec,resume:sid=>Effect.gen(function*(){
 const pending=(yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,sid)).all().pipe(Effect.orDie)).filter(x=>x.promoted_seq===null);if(pending.length!==1)return yield* Effect.die('Expected exact controlled Lucy turn');const next=pending[0]!;repairDrains++
 expect((yield* BoardReviewSession.checkInbox(db,sid))?.turn.promptID).toBe(next.id);expect(yield* SessionInput.promoteNextQueued(db,events,sid)).toBe(true);yield* BoardReviewSession.checkPromoted(db,sid)
 const brief=next.prompt.text,messageID=SessionMessage.ID.create(),callID='call_repair_fixture_'+messageID
 if(brief.includes('artifact JSON:')&&!brief.includes('entry stage returned no eligible record')){
  const reviewInput={validationRecordID:reviewValidation.id,workCard:reviewWorkCard,stage:reviewStage,verdict:reviewVerdict,findings:reviewVerdict==='APPROVE'?[]:[{id:'Q1',path:'docs/plan.md',line:1,message:'Fixture CSV plan omits explicit column ordering.',severity:'P1',confidence:'high',lens:'correctness-logic',class:'logic.invariant',node:'lucy-review-prove-quote',rule:'logic.invariant',trigger:'Column ordering not specified',rungs:['quote'],evidence:{kind:'quote',path:'docs/plan.md',startLine:1,endLine:1},status:'open'}],reviewMethodVersion:line(brief,'reviewMethodVersion: '),routingDigest:line(brief,'routingDigest: '),catalogDigest:line(brief,'catalogDigest: '),items:JSON.parse(brief.slice(brief.indexOf(HOST_OUTCOMES)+HOST_OUTCOMES.length).split('\n')[0]),artifact:JSON.parse(line(brief,'artifact JSON: ')!),checks:JSON.parse(line(brief,'checks JSON: ')!)}
  const running=SessionMessage.Assistant.make({id:messageID,type:'assistant',agent:'lucy',model:reviewModel,time:{created:time.created},content:[{type:'tool',id:callID,name:MaestroReviewTools.names.review,time:{created:time.created},state:{status:'running',input:reviewInput,structured:{},content:[]}}]});yield* appendAssistant(sid,running)
  const out=yield* Tool.settle(reviewRuntime.toolset[MaestroReviewTools.names.review],{type:'tool-call',id:callID,name:MaestroReviewTools.names.review,input:reviewInput},{sessionID:sid,agent:AgentV2.ID.make('lucy'),assistantMessageID:messageID,toolCallID:callID,model:reviewModel})
  const done=SessionMessage.Assistant.make({id:messageID,type:'assistant',agent:'lucy',model:reviewModel,time,finish:'tool-calls',content:[{type:'tool',id:callID,name:MaestroReviewTools.names.review,time,state:{status:'completed',input:reviewInput,structured:Schema.decodeUnknownSync(Schema.Record(Schema.String,Schema.Unknown))(out.structured),content:out.content}}]});const {id:_,type,...data}=Schema.encodeSync(SessionMessage.Message)(done);yield* db.update(SessionMessageTable).set({type,data}).where(eq(SessionMessageTable.id,messageID)).run().pipe(Effect.orDie)
  yield* appendAssistant(sid,SessionMessage.Assistant.make({id:SessionMessage.ID.create(),type:'assistant',agent:'lucy',model:reviewModel,finish:'stop',time,content:[{type:'text',id:'text',text:'recorded'}]}));return
 }
 yield* appendAssistant(sid,SessionMessage.Assistant.make({id:messageID,type:'assistant',agent:'lucy',model:reviewModel,finish:'stop',time,content:[{type:'text',id:'text',text:eligibleEntry()}]}))
}).pipe(Effect.orDie)}
reviewRuntime=MaestroReviewTools.runtime({services:{...full,atlas:{...full.atlas,skills:{...skills,list:()=>Effect.succeed(reviewSkills())}}},sessions:Option.some(sessions),execution:Option.some(controlled),gate:(ctx,owner,refusal)=>ctx.agent===owner?Effect.void:Effect.fail(new Tool.Failure({message:refusal})),processes,permission:reviewPermission,analyze:step=>Effect.succeed({checks:step.packs.map(p=>({id:p.id,pack:p.id,lane:p.lane,version:'fixture-controlled-repair',status:'pass' as const,workspaceExecuted:false})),items:{},retained:{uri:'fixture:controlled-repair',total:0,unread:{}}})})
const reviewSvc={...full,sessions,models,review:reviewRuntime}
let raceReviewCommit=false,racedReviewCommits=0
const checkpointHost=MaestroBoardPlanningHost.make({...services,withLocation:()=>Effect.die('Recorded review cannot acquire model catalog'),withSettlement:(p,use)=>p.id===authority?use({...full,board:raceReviewCommit?{...board,nativeCommandWithHost:(cmd,writer,ports)=>board.nativeCommandWithHost(cmd,writer,{...ports,verify:(input,actor)=>ports.verify(input,actor).pipe(Effect.tap(()=>board.settings('PLN',{budget_usd:0,reason:'Race after actual review evidence'},'owner').pipe(Effect.orDie,Effect.tap(()=>Effect.sync(()=>{racedReviewCommits++})))) )})}:board},publication):Effect.fail('Wrong review authority')})
const reviewScope=(r:typeof initial)=>({coreProjectID,boardProjectID:snap.project.id,issueID:cap.issue!.id,eventID:r.eventID,revision:r.state.revision})
const reconcileReview=(r:typeof initial)=>Effect.acquireUseRelease(Effect.sync(()=>{const old=[process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE,process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE] as const;process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE='1';process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE='1';return old}),()=>checkpointHost.reconcile(coreProjectID,cap.issue!.id,{projectID:snap.project.id,dispatchEventID:r.eventID,expectedRevision:r.state.revision,checkpoint:'plan-review'}),old=>Effect.sync(()=>{for(const [n,v] of [['ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE',old[0]],['ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE',old[1]]] as const){if(v===undefined)delete process.env[n];else process.env[n]=v}}));

if(planDrift){
 const weaker=yield* setPolicy(0,{...ownerSelection,requiredCases:[requiredCases[0]!]})
 expect(weaker.policyRevision).toBe(1)
 const obsolete=yield* Effect.exit(BoardNativeReview.settle(reviewSvc,{eventID:initial.eventID,validationRecordID:validation.id,model:reviewModel,tier:'quick'}));expect(Exit.isFailure(obsolete)).toBe(true);if(Exit.isFailure(obsolete))expect(String(obsolete.cause)).toContain('WORKFLOW_WP_POLICY_PIN_CHANGED')
 expect(repairDrains).toBe(0);expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('lucy-plan')
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,firstSeq)).toEqual(firstPublic)
 const restored=yield* setPolicy(1,ownerSelection);expect(restored.eventID).not.toBe(ownerReceipt!.eventID)
 expect(Exit.isFailure(yield* Effect.exit(BoardNativeReview.settle(reviewSvc,{eventID:initial.eventID,validationRecordID:validation.id,model:reviewModel,tier:'quick'})))).toBe(true)
 expect(repairDrains).toBe(0);expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,firstSeq)).toEqual(firstPublic)
 return
}

const seeded=yield* BoardNativeReview.request(reviewSvc,{eventID:initial.eventID,validationRecordID:validation.id,model:reviewModel,tier:'quick'})
const drains=repairDrains,inputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
if(rejectOnly){
 expect(seeded.disposition).toBe('escalate');if(seeded.disposition!=='escalate')return yield* Effect.die('Exact controlled reject required')
 const rejected=yield* reconcileReview(initial);expect(rejected).toMatchObject({kind:'plan-review-recorded',disposition:'rejected',receiptID:seeded.receiptID})
 if(rejected.kind!=='plan-review-recorded')return yield* Effect.die('Exact rejected checkpoint required')
 expect(yield* reconcileReview(initial)).toEqual(rejected)
 const rejectSeq=yield* pin(rejected.eventID)
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,rejectSeq)).toMatchObject({kind:'verified',planRef:initial.planRef,review:{status:'rejected',receiptID:seeded.receiptID,findings:[{path:'docs/plan.md',line:1,message:'Fixture CSV plan omits explicit column ordering.',severity:'P1'}]}})
 const rejectedState=yield* board.nativeState('PLN',cap.issue!.number);expect(rejectedState?.column).toBe('lucy-plan');expect(rejectedState?.planReviewRef).toBeUndefined();expect(rejectedState?.mandate).toBeUndefined();expect(rejectedState?.decisionID).toBeUndefined()
 expect(repairDrains).toBe(drains);expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(inputs);return
}
expect(seeded.disposition).toBe('repair');if(seeded.disposition!=='repair')return yield* Effect.die('Exact controlled repair required')
if(tasksV2&&!delegated){
 raceReviewCommit=true
 const raced=yield* Effect.exit(reconcileReview(initial));expect(Exit.isFailure(raced)).toBe(true);if(Exit.isFailure(raced))expect(String(raced.cause)).toContain('Recorded plan review resource or campaign authority changed')
 expect(racedReviewCommits).toBe(1);expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('lucy-plan')
 raceReviewCommit=false;yield* board.settings('PLN',{budget_usd:null,reason:'Restore review race cap'},'owner')
}
const repairDTO=yield* reconcileReview(initial);expect(repairDTO).toMatchObject({kind:'plan-review-recorded',disposition:'repair',receiptID:seeded.receiptID})
const repair=yield* BoardNativeReview.readRecordedPlanOutcome(full,yield* BoardNativeReview.recordedPlanSource(full,reviewScope(initial)))
if(!repair||repair.disposition!=='repair'||!('action' in repair)||!repair.action)return yield* Effect.die('Controlled exact FIX_FIRST required')
expect(repairDrains).toBe(drains);expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(inputs)
expect(repair.state.column).toBe('archie-plan');expect(repair.action.feedback).toContain('Column ordering not specified');expect(repair.actor.sessionID).not.toBe(child)
const fixSeq=yield* pin(repair.eventID)
const fixedPublic=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,fixSeq)
expect(fixedPublic).toMatchObject({kind:'verified',planRef:initial.planRef,review:{status:'changes-requested',receiptID:repair.receiptID,findings:[{path:'docs/plan.md',line:1,message:'Fixture CSV plan omits explicit column ordering.',severity:'P1'}]}})
if(tasksV2&&fixedPublic.kind==='verified'){expect(fixedPublic.tasks?.map(t=>t.definitionStatus)).toEqual(['repair-requested','repair-requested']);expect(fixedPublic.tasks?.map(t=>t.executionReadiness)).toEqual(['changes-required','changes-required']);expect(repair.state.taskGraph).toEqual(initial.state.taskGraph)}

expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,firstSeq)).toEqual(firstPublic)

const beforeReworkDrains=repairDrains
const againReview=yield* reconcileReview(initial)
expect(againReview).toEqual(repairDTO);expect(repairDrains).toBe(beforeReworkDrains)
const repairStage=yield* BoardNativePlanning.stageRework(services,repair.eventID)
expect(repairStage.child.id).toBe(child);expect(repairStage.child.model).toEqual(prepared.child.model);expect(repairStage.logical).toEqual(prepared.logical);expect(repairStage.route.intent.body).toContain(repair.receiptID);expect(repairStage.route.intent.body).toContain('Column ordering not specified')
const oldPrompt=NativeSession.promptID(prepared.route.intent),newPrompt=NativeSession.promptID(repairStage.route.intent)
expect(newPrompt).not.toBe(oldPrompt);expect((yield* SessionInput.find(db,oldPrompt))?.promotedSeq).not.toBeUndefined();expect((yield* SessionInput.find(db,newPrompt))?.promotedSeq).toBeUndefined()
expect((yield* BoardNativePlanning.stageRework(services,repair.eventID)).admitted.id).toBe(newPrompt)
expect(Exit.isFailure(yield* Effect.exit(sessions.prompt({sessionID:child,id:oldPrompt,prompt:{text:prepared.route.intent.body},delivery:'queue',resume:false})))).toBe(true)
expect(Exit.isFailure(yield* Effect.exit(sessions.prompt({sessionID:child,id:newPrompt,prompt:{text:'forged feedback'},delivery:'queue',resume:false})))).toBe(true)
expect(Exit.isFailure(yield* Effect.exit(sessions.resume(child)))).toBe(true)
expect(yield* SessionInput.promoteNextQueued(db,events,child)).toBe(true)
const repairedProposal={...proposal,acceptance:[field('CSV downloads with exact accepted column order')],workCard:proposal.workCard.replace('CSV matches accepted columns.','CSV matches accepted columns in the specified order.'),...(tasksV2?{tasks:fixtureTasks.map(t=>t.key==='export'?{...t,goal:'Export rows in explicit column order',workCard:t.workCard.replace('CSV matches schema.','CSV matches schema in the specified order.')}:t)}:{})}
const repaired=yield* insertReply(child,newPrompt,'archie',planText(repairedProposal))
const nextPlan=yield* BoardNativePlanning.settlePlanning(full,publication,repair.eventID)
expect(nextPlan.state.column).toBe('lucy-plan');expect(nextPlan.planRef).not.toBe(initial.planRef)
const nextRevision=yield* GovernanceRecordsV2.readWorkflowRevision(db,nextPlan.planRef)
expect(nextRevision.admissionMessageID).toBe(admission.id);expect(nextRevision.upstreamAttribution).toMatchObject({authorSessionID:child,authorMessageID:repaired.id,logicalTaskID:prepared.logical.taskId,dispatch:{eventID:repair.eventID,promptID:newPrompt}})
yield* WorkflowAdmissionV2.upstream(services,nextRevision)
expect((yield* sessions.list()).filter(x=>x.parentID===authority&&x.agent==='archie')).toHaveLength(1)
const nextSeq=yield* pin(nextPlan.eventID)
const newPublic=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,nextSeq)
expect(newPublic).toMatchObject({kind:'verified',planRef:nextPlan.planRef,review:{status:'pending'}})
if(newPublic.kind!=='verified')return yield* Effect.die('New exact plan missing')
expect(newPublic.sections.find(s=>s.title==='Success Criteria')?.body).toContain('specified order')
if(tasksV2){
 expect(newPublic.tasks?.map(t=>t.id)).toEqual(firstPublic.tasks?.map(t=>t.id))
 expect(newPublic.tasks?.map(t=>t.definitionStatus)).toEqual(['proposed','proposed'])
 const a=initial.state.taskGraph,b=nextPlan.state.taskGraph
 if(!a||!b)return yield* Effect.die('Expected immutable graph revisions')
 expect(a.validationRef).not.toBe(b.validationRef);expect(a.workCardHash).not.toBe(b.workCardHash)
 expect(a.tasks.map(t=>[t.id,t.dependsOn])).toEqual(b.tasks.map(t=>[t.id,t.dependsOn]))
 expect(a.tasks[0]!.definitionHash).toBe(b.tasks[0]!.definitionHash)
 if(tasksV3)expect(a.tasks.map(t=>t.executionBindingHash)).toEqual(b.tasks.map(t=>t.executionBindingHash))
 expect(a.tasks[1]!.definitionHash).not.toBe(b.tasks[1]!.definitionHash)
 expect(newPublic.tasks?.map(t=>t.executionReadiness)).toEqual(['awaiting-plan-review','awaiting-plan-review'])
 expect(newPublic.tasks?.find(t=>t.key==='export')?.goal).toBe('Export rows in explicit column order')
 expect(newPublic.tasks?.find(t=>t.key==='export')?.sections.find(x=>x.title==='Success Criteria')?.body).toContain('specified order')
}else expect(newPublic.tasks).toBeNull()

expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,firstSeq)).toEqual(firstPublic)
expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,fixSeq)).toEqual(fixedPublic)

// Controlled second reviewer/analyzer only: actual native APPROVE receipt in fixture, not real sandbox qualification.
const newValidation=yield* GovernanceRecordsV2.readValidation(db,nextPlan.validationRef!)
if(!newValidation)return yield* Effect.die("Second exact validation missing")
if(tasksV3){if(nextRevision.revision!=='v4')return yield* Effect.die('Expected actual repaired V4 revision');expect(nextRevision.wpAcceptancePin).toEqual(BoardNative.makeWPAcceptancePin(reviewedPolicy));expect(newPublic.wpAcceptancePin).toEqual(nextRevision.wpAcceptancePin);expect(newValidation.checks.map(c=>c.id).join(',')).toBe(BoardNative.boardPlanGateCheckIDs('tasks-v3',nextRevision.wpAcceptancePin));expect(BoardNative.wpAcceptanceValidationMatches(nextRevision,newValidation)).toBe(true)}

reviewValidation=newValidation;reviewWorkCard=newValidation.workCard;reviewVerdict="APPROVE"
const seededApproval=yield* BoardNativeReview.request(reviewSvc,{eventID:nextPlan.eventID,validationRecordID:newValidation.id,model:reviewModel,tier:"quick"})
expect(seededApproval.disposition).toBe('pass');if(seededApproval.disposition!=='pass')return yield* Effect.die('Exact controlled approval required')
const approvalDrains=repairDrains,approvalInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
const approvedDTO=yield* reconcileReview(nextPlan);expect(approvedDTO).toMatchObject({kind:'plan-review-recorded',disposition:'pass',receiptID:seededApproval.receiptID})
const approved=yield* BoardNativeReview.readRecordedPlanOutcome(full,yield* BoardNativeReview.recordedPlanSource(full,reviewScope(nextPlan)))
if(!approved||approved.disposition!=="pass"||!("state" in approved))return yield* Effect.die("Expected controlled native approval")
expect(yield* reconcileReview(initial)).toEqual(repairDTO);expect(yield* reconcileReview(nextPlan)).toEqual(approvedDTO)
expect(repairDrains).toBe(approvalDrains);expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(approvalInputs)
expect(approved.state.mandate).toBeUndefined()
expect(approved.state.column).toBe("backend");expect(approved.actor.sessionID).not.toBe(repair.actor.sessionID)
if(!tasksV3){expect(Exit.isFailure(yield* Effect.exit(setPolicy(-1,ownerSelection)))).toBe(true);expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('backend')}
const passSeq=yield* pin(approved.eventID)
const approvedPublic=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,passSeq)
expect(approvedPublic).toMatchObject({kind:"verified",planRef:nextPlan.planRef,review:{status:"recorded-approval",receiptID:approved.receiptID,findings:[]}})
if(tasksV2&&approvedPublic.kind==="verified"){
 expect(approvedPublic.tasks?.map(t=>t.definitionStatus)).toEqual(["plan-approved","plan-approved"])
 expect(approvedPublic.tasks?.map(t=>t.executionReadiness)).toEqual(["dependencies-satisfied","waiting-for-closure"])
 expect(approved.state.taskGraph).toEqual(nextPlan.state.taskGraph)
 const authorityWriter:Writer={kind:"seat",seat:"maestro",sessionID:authority,messageID:null,callID:null,model}
 expect(Exit.isFailure(yield* Effect.exit(board.nativeCommandWithHost({project:"PLN",number:cap.issue!.number,commandID:"task-proof-unqualified",expectedRevision:approved.state.revision,action:{kind:"mandate",planRef:nextPlan.planRef,validationRef:newValidation.id,reviewRef:approved.receiptID,model,prompt:"Fixture execution not authorized"}},authorityWriter,{verify:()=>Effect.fail(new Board.RefusedError({message:"No result"}))})))).toBe(true)
 expect(yield* board.nativeState("PLN",cap.issue!.number)).toEqual(approved.state)
 const svcTask={...full,models,placementPorts,location:{directory:AbsolutePath.make(directory),project:{id:coreProjectID,directory:AbsolutePath.make(directory)}},canonical:(id:string)=>id}
 const [rootTask,dependent]=approvedPublic.tasks!;const base={planRef:nextPlan.planRef,validationRef:newValidation.id,taskID:rootTask!.id,model}
 const denied=(op:Effect.Effect<unknown,unknown,never>)=>Effect.exit(op).pipe(Effect.map(Exit.isFailure))
if(authorityRace){
 if(!tasksV3||!delegated||!placementPorts||!ownerReceipt||!campaignReceipt)return yield* Effect.die('Exact v3 owner campaign fixture required')
 const inputBefore=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),drainsBefore=repairDrains
 const failure=Effect.fnUntraced(function*(op:Effect.Effect<unknown,unknown,never>,needle:string){
  const e=yield* Effect.exit(op);expect(Exit.isFailure(e)).toBe(true)
  if(Exit.isFailure(e))expect(String(e.cause)).toContain(needle)
 })
 yield* failure(BoardNativeTaskMandate.propose(svcTask,{...base,expectedTaskRevision:0}),'Exact Task generation changed')
 let proposal=yield* BoardNativeTaskMandate.propose(svcTask,{...base,expectedTaskRevision:-1})
 expect((yield* BoardNativeTaskMandate.propose(svcTask,{...base,expectedTaskRevision:-1})).id).toBe(proposal.id)
 yield* failure(BoardNativeTaskMandate.propose(svcTask,{...base,expectedTaskRevision:0}),'Exact Task generation changed')
 if(authorityRace==='grant'){
  const old=proposal.id,stopped=yield* BoardNativeTaskMandate.revoke(svcTask,{project:'PLN',number:cap.issue!.number,taskID:base.taskID,mandateID:old,reason:'Controlled generation boundary'})
  const revoked=stopped.taskRuns?.[base.taskID]
  if(!revoked||revoked.phase!=='revoked')return yield* Effect.die('Exact revoked generation missing')
  yield* failure(BoardNativeTaskMandate.propose(svcTask,{...base,expectedTaskRevision:-1}),'Exact Task generation changed')
  expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]).toEqual(revoked)
  proposal=yield* BoardNativeTaskMandate.propose(svcTask,{...base,expectedTaskRevision:revoked.revision})
  expect(proposal.id).not.toBe(old);expect(proposal.action.expectedTaskRevision).toBe(revoked.revision)
  expect((yield* BoardNativeTaskMandate.propose(svcTask,{...base,expectedTaskRevision:revoked.revision})).id).toBe(proposal.id)
  yield* failure(BoardNativeTaskMandate.propose(svcTask,{...base,expectedTaskRevision:-1}),'Exact Task generation changed')
 }
 const pi={...base,mandateID:proposal.id}
 managed.add(BoardNative.taskPlacementDirectory(directory,proposal.id))
 yield* BoardNativeTaskMandate.place(svcTask,pi)
 const authID=BoardNative.taskDelegatedAuthorizationID(proposal.id,campaignReceipt.eventID),reserveID=GovernanceDispatchV2.reservationID(authID),childID=SessionV2.ID.make(GovernanceDispatchV2.childSessionID(authID)),req={...pi,authorizationID:authID}
 let trips=0,commitChecks=0
 const trip=Effect.gen(function*(){
  trips++;expect(trips).toBe(1)
  const weaker=yield* setPolicy(0,{...ownerSelection,requiredCases:[requiredCases[0]!]}).pipe(Effect.orDie)
  expect(weaker.policyRevision).toBe(1);expect(weaker.eventID).not.toBe(ownerReceipt.eventID)
 })
 const transact:EventV2.Interface['transact']=(work,boundary)=>trip.pipe(Effect.andThen(events.transact(work,boundary)))
 const raceEvents={...events,transact}
 if(authorityRace==='grant'){
  yield* failure(BoardNativeTaskMandate.delegateAuthorization({...svcTask,events:raceEvents},pi),'Exact active owner WP acceptance policy revision required')
  expect(yield* GovernanceRecordsV2.row(db,authID)).toBeUndefined()
  expect(yield* GovernanceRecordsV2.row(db,reserveID)).toBeUndefined()
 }else{
  const auth=yield* BoardNativeTaskMandate.delegateAuthorization(svcTask,pi);expect(auth.id).toBe(authID)
  const originalGrant=yield* GovernanceRecordsV2.row(db,authID)
  if(authorityRace==='reserve'){
   yield* failure(BoardNativeTaskMandate.reserve({...svcTask,events:raceEvents},req),'board-native-task-policy-stale')
   expect(yield* GovernanceRecordsV2.row(db,reserveID)).toBeUndefined()
  }else{
   const reserved=yield* BoardNativeTaskMandate.reserve(svcTask,req);expect(reserved.reservation.childSessionID).toBe(childID)
   const originalReserve=yield* GovernanceRecordsV2.row(db,reserveID)
   const raceSessions={...sessions,create:(input:Parameters<SessionV2.Interface['create']>[0],options:Parameters<SessionV2.Interface['create']>[1])=>Effect.gen(function*(){
    if(input.id!==childID||!options?.beforeCommit)return yield* Effect.die('Expected exact guarded Task child')
    const guard=options.beforeCommit
    yield* trip
    return yield* sessions.create(input,{...options,beforeCommit:Effect.sync(()=>{commitChecks++}).pipe(Effect.andThen(guard))})
   })}
   yield* failure(BoardNativeTaskMandate.prepareExecution({...svcTask,sessions:raceSessions,models},req),'Task owner WP acceptance policy changed')
   expect(commitChecks).toBe(1)
   expect(yield* GovernanceRecordsV2.row(db,reserveID)).toEqual(originalReserve)
  }
  expect(yield* GovernanceRecordsV2.row(db,authID)).toEqual(originalGrant)
 }
 expect(trips).toBe(1)
 expect(yield* store.get(childID)).toBeUndefined()
 expect(yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.aggregate_id,childID)).all().pipe(Effect.orDie)).toHaveLength(0)
 const phase=authorityRace==='create'?'authorized':'placed'
 expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe(phase)
 const restored=yield* setPolicy(1,ownerSelection)
 expect(restored.policyRevision).toBe(2);expect(restored.eventID).not.toBe(ownerReceipt.eventID)
 expect(yield* denied(authorityRace==='grant'?BoardNativeTaskMandate.delegateAuthorization(svcTask,pi):authorityRace==='reserve'?BoardNativeTaskMandate.reserve(svcTask,req):BoardNativeTaskMandate.prepareExecution({...svcTask,sessions,models},req))).toBe(true)
 expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe(phase)
 expect(yield* store.get(childID)).toBeUndefined()
 expect(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).toEqual(inputBefore)
 expect(repairDrains).toBe(drainsBefore)
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,passSeq)).toEqual(approvedPublic)
 return
}

if(prepareOnly){
 if(!tasksV3||!delegated||!placementPorts||!campaignReceipt||nextRevision.revision!=='v4')return yield* Effect.die('Exact controlled Task preparation fixture required')
 const request={projectID:snap.project.id,taskID:rootTask!.id,planReviewEventID:approved.eventID,expectedTaskRevision:-1}
 const wanted=BoardNative.taskMandateIntent({projectID:snap.project.id,issueID:cap.issue!.id,taskID:base.taskID,expectedTaskRevision:-1,campaignID:campaignReceipt.scopeID,graph:approved.state.taskGraph!,reviewRef:approved.receiptID,plan:nextRevision,workCard:newValidation.workCard,model})
 const destination=BoardNative.taskPlacementDirectory(directory,wanted.id)
 managed.add(destination)
 const env=yield* Effect.promise(scratch)
 const arm=<A,E>(effect:Effect.Effect<A,E,ArmState.Store>)=>Effect.promise(()=>run(env,Effect.result(effect),{key:'board-task-prepare-fixture'})).pipe(Effect.flatMap(r=>r._tag==='Success'?Effect.succeed(r.success):Effect.fail(r.failure)))
 const relay={create:(i:ArmCreate.Input)=>arm(ArmCreate.create(i)),holder:(token:RelayArm.Token)=>arm(ArmCreate.holder(token)),currentStep:(token:RelayArm.Token,binding:RelayArm.WorkflowBinding,expectedDirectory?:string)=>arm(RelayWorkflowCurrentStep.read(token,binding,expectedDirectory)).pipe(Effect.mapError(e=>e instanceof RelayWorkflowBinding.Held?e:new RelayWorkflowBinding.Held({reason:'WORKFLOW_STATE_ACQUISITION'})))}
 const withChild:BoardNativeTaskPreparation.Ports['withChild']=(dir,use)=>Effect.gen(function*(){
  if(dir!==destination)return yield* Effect.die('Unexpected fixture child directory')
  const p=yield* placementPorts.projects.resolve(AbsolutePath.make(dir))
  expect(p.id).toBe(coreProjectID);expect(p.directory).toBe(dir)
  return yield* use(relay)
 })
 const ports:BoardNativeTaskPreparation.Ports={...svcTask,sessions,models,publication,withChild}
 const prep=(i:typeof request,extra:BoardNativeTaskPreparation.Ports=ports)=>BoardNativeTaskPreparation.prepare(extra,coreProjectID,cap.issue!.id,i,model)
 const drains=repairDrains
 expect(yield* denied(prep({...request,planReviewEventID:initial.eventID}))).toBe(true)
 expect(yield* denied(prep({...request,expectedTaskRevision:0}))).toBe(true)
 expect(yield* denied(prep({...request,taskID:dependent!.id}))).toBe(true)
 expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns).toBeUndefined()
 let promptCalls=0
 const lost={...ports,sessions:{...sessions,prompt:(i:Parameters<typeof sessions.prompt>[0],o:Parameters<typeof sessions.prompt>[1])=>{
  promptCalls++;expect(i.resume).toBe(false)
  return sessions.prompt(i,o).pipe(Effect.andThen(Effect.die('Controlled lost Task queue ACK after actual input commit')))
 }}}
 expect(yield* denied(prep(request,lost))).toBe(true)
 expect(promptCalls).toBe(1)
 const partial=(yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]
 if(!partial||partial.phase!=='bound'||!partial.sessionID)return yield* Effect.die('Expected partial Task queue')
 expect(partial.mandateID).toBe(wanted.id)
 const bound=yield* WorkflowRecordsV2.readTask(db,partial.sessionID)
 if(!bound)return yield* Effect.die('Expected exact durable arm binding')
 const pending=yield* SessionInput.find(db,bound.origin.promptID)
 expect(pending?.sessionID).toBe(partial.sessionID);expect(pending?.promotedSeq).toBeUndefined()
 const beforeQueue=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
 expect((yield* board.nativeJournal(coreProjectID,cap.issue!.id)).entries.filter(e=>e.kind==='task-queued')).toHaveLength(0)
 const historical=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,beforeQueue)
 expect(historical).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'bound'},{executionReadiness:'waiting-for-closure'}]})
 const retry:BoardNativeTaskPreparation.Ports={...ports,sessions:{...sessions,create:()=>Effect.die('Retry must not create child')},withChild:(d,use)=>withChild(d,r=>use({...r,create:()=>Effect.die('Retry must not re-arm')}))}
 const queued=yield* prep(request,retry)
 expect(queued).toMatchObject({kind:'task-queue-recorded',status:'queued',wakeRequested:false,mandateID:wanted.id,sessionID:partial.sessionID,promptID:pending!.id,admittedSeq:pending!.admittedSeq,taskID:base.taskID,campaignID:campaignReceipt.scopeID})
 expect(yield* prep(request,retry)).toEqual(queued)
 const nativeInput=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,SessionV2.ID.make(queued.sessionID))).all().pipe(Effect.orDie)
 expect(nativeInput).toHaveLength(1)
 expect(nativeInput[0]).toMatchObject({id:queued.promptID,wake_requested:false,promoted_seq:null,admitted_seq:queued.admittedSeq})
 expect(yield* sessions.context(SessionV2.ID.make(queued.sessionID))).toHaveLength(0)
 expect(Option.getOrUndefined(yield* relay.holder(bound.token))).toBe(queued.sessionID)
 const view=yield* relay.currentStep(bound.token,bound.binding,destination);expect(view).toMatchObject({state:'active',ledgerSeq:-1,attempt:0});expect(view.pending).toBeUndefined()
 const journal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
 expect(journal.entries.filter(e=>e.kind==='task-queued')).toMatchObject([{id:queued.eventID,taskID:base.taskID,receiptRef:queued.promptID}])
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,beforeQueue)).toEqual(historical)
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,journal.through!)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'queued'},{executionReadiness:'waiting-for-closure'}]})
 expect(repairDrains).toBe(drains)
 yield* board.settings('PLN',{budget_usd:0,reason:'Prepare replay resource hold'},'owner')
 expect(yield* denied(prep(request,retry))).toBe(true)
 yield* board.settings('PLN',{budget_usd:null,reason:'Restore prepare fixture'},'owner')
 yield* BoardNativeTaskMandate.revoke(svcTask,{project:'PLN',number:cap.issue!.number,taskID:base.taskID,mandateID:wanted.id,reason:'Controlled stop after queue'})
 expect(yield* denied(prep(request,retry))).toBe(true)
 expect(yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,SessionV2.ID.make(queued.sessionID))).all().pipe(Effect.orDie)).toEqual(nativeInput)
 return
}

 expect(yield* denied(BoardNativeTaskMandate.propose(svcTask,{...base,taskID:dependent!.id}))).toBe(true)
 yield* board.settings('PLN',{budget_usd:0,reason:'Fixture cap'},'owner');expect(yield* denied(BoardNativeTaskMandate.propose(svcTask,base))).toBe(true);yield* board.settings('PLN',{budget_usd:null,reason:'Restore fixture'},'owner')
 yield* board.hold('PLN',cap.issue!.number,{hold:true});expect(yield* denied(BoardNativeTaskMandate.propose(svcTask,base))).toBe(true);yield* board.hold('PLN',cap.issue!.number,{hold:false})
 const beforeChildren=(yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='backend').length
 if(nextRevision.revision!=='v4')return yield* Effect.die('Exact V4 plan required')
 const wanted=BoardNative.taskMandateIntent({projectID:snap.project.id,issueID:cap.issue!.id,taskID:rootTask!.id,expectedTaskRevision:-1,campaignID:campaignReceipt?.scopeID??null,graph:approved.state.taskGraph!,reviewRef:approved.receiptID,plan:nextRevision,workCard:newValidation.workCard,model})
 const forged={...wanted.action,prompt:wanted.action.prompt+'\nDo another Task'}
 expect(yield* denied(board.nativeCommandWithHost({project:'PLN',number:cap.issue!.number,commandID:wanted.id,expectedRevision:approved.state.revision,action:forged},authorityWriter,{verify:()=>Effect.fail(new Board.RefusedError({message:'No WP result'})),verifyTask:()=>Effect.succeed(forged)}))).toBe(true)
 expect(yield* denied(board.nativeCommandWithHost({project:'PLN',number:cap.issue!.number,commandID:wanted.id,expectedRevision:approved.state.revision,action:wanted.action},authorityWriter,{verify:()=>Effect.fail(new Board.RefusedError({message:'No WP result'})),verifyTask:()=>board.settings('PLN',{budget_usd:0,reason:'Concurrent resource gate'},'owner').pipe(Effect.as(wanted.action),Effect.mapError(e=>new Board.RefusedError({message:e.message})))}))).toBe(true)
 yield* board.settings('PLN',{budget_usd:null,reason:'Restore resource qualification'},'owner')

 const competing=yield* Effect.all([BoardNativeTaskMandate.propose(svcTask,base),BoardNativeTaskMandate.propose(svcTask,base)],{concurrency:2})
 const proposed=competing[0]!
 expect(competing[1]!.id).toBe(proposed.id);expect(competing[1]!.state).toEqual(proposed.state)
 expect(competing.some(x=>!x.replayed)).toBe(true);expect(proposed.id).toBe(wanted.id);expect(proposed.state.taskRuns?.[rootTask!.id]).toMatchObject({revision:0,phase:'proposed',mandateID:wanted.id,planRef:nextPlan.planRef});expect(proposed.state.column).toBe('backend');expect(proposed.state.mandate).toBeUndefined()
 expect(yield* denied(board.nativeCommand({project:'PLN',number:cap.issue!.number,commandID:proposed.id,expectedRevision:approved.state.revision,action:proposed.action},authorityWriter))).toBe(true)
 expect((yield* BoardNativeTaskMandate.propose(svcTask,base)).replayed).toBe(true)
 expect(yield* denied(BoardNativeTaskMandate.propose(svcTask,{...base,taskID:dependent!.id}))).toBe(true)
 const proposedAt=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
 const projectedProposal=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,proposedAt)
 expect(projectedProposal).toMatchObject({kind:'verified',review:{status:'recorded-approval'},tasks:[{taskMandateStatus:'proposed',executionReadiness:'dependencies-satisfied'},{executionReadiness:'waiting-for-closure'}]})
 const note=yield* board.nativeCommandWithHost({project:'PLN',number:cap.issue!.number,commandID:'task-annotation',expectedRevision:proposed.state.revision,action:{kind:'message',toSeat:'maestro',text:'Independent observation; no new work'}},authorityWriter,{verify:()=>Effect.fail(new Board.RefusedError({message:'No WP result'}))})
 expect(note.taskRuns?.[rootTask!.id]?.revision).toBe(0)
 const replay=yield* board.nativeCommandWithHost({project:'PLN',number:cap.issue!.number,commandID:proposed.id,expectedRevision:note.revision,action:proposed.action},authorityWriter,{verify:()=>Effect.fail(new Board.RefusedError({message:'No WP result'})),verifyTask:()=>Effect.die('Exact replay cannot reauthorize')})
 expect(replay.revision).toBe(proposed.state.revision);expect((yield* board.nativeState('PLN',cap.issue!.number))?.revision).toBe(note.revision)
 yield* board.hold('PLN',cap.issue!.number,{hold:true});const revokedInput={project:'PLN',number:cap.issue!.number,taskID:rootTask!.id,mandateID:proposed.id,reason:'Owner hold observed by Maestro'}
 const stopped=yield* BoardNativeTaskMandate.revoke(svcTask,revokedInput);expect(stopped.taskRuns?.[rootTask!.id]).toMatchObject({revision:1,phase:'revoked'});expect(yield* BoardNativeTaskMandate.revoke(svcTask,revokedInput)).toEqual(stopped)
 const stoppedAt=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,stoppedAt)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'revoked'},{executionReadiness:'waiting-for-closure'}]})
 expect(yield* denied(BoardNativeTaskMandate.propose(svcTask,base))).toBe(true);yield* board.hold('PLN',cap.issue!.number,{hold:false})
 const again=yield* BoardNativeTaskMandate.propose(svcTask,base);expect(again.id).not.toBe(proposed.id);expect(again.state.taskRuns?.[rootTask!.id]).toMatchObject({revision:2,phase:'proposed'});expect((yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='backend')).toHaveLength(beforeChildren)
 expect(yield* denied(BoardNativeTaskMandate.revoke(svcTask,revokedInput))).toBe(true)
 const taskJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
 expect(taskJournal.entries.filter(e=>e.kind==='task-mandate'||e.kind==='task-revoke').map(e=>[e.kind,e.taskID])).toEqual([['task-mandate',rootTask!.id],['task-revoke',rootTask!.id],['task-mandate',rootTask!.id]])
 expect(JSON.stringify(taskJournal)).not.toContain('Execute only the named canonical Task')
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,proposedAt)).toEqual(projectedProposal)
 const placement=tasksV3&&placementPorts?yield* Effect.gen(function*(){
  const input={...base,mandateID:again.id},destination=BoardNative.taskPlacementDirectory(directory,again.id)
  expect(yield* denied(BoardNativeTaskMandate.delegateAuthorization(svcTask,input))).toBe(true)
  managed.add(destination)
  yield* board.settings('PLN',{budget_usd:0,reason:'Placement cap fixture'},'owner');expect(yield* denied(BoardNativeTaskMandate.place(svcTask,input))).toBe(true);yield* board.settings('PLN',{budget_usd:null,reason:'Restore placement fixture'},'owner')
  const managedParent=path.dirname(destination),foreign=path.join(destination,'foreign-fixture')
  yield* Effect.promise(async()=>{await fs.mkdir(destination,{recursive:true});await fs.writeFile(path.join(managedParent,'.gitignore'),'*\n');await fs.writeFile(foreign,'foreign content')})
  expect(yield* denied(BoardNativeTaskMandate.place(svcTask,input))).toBe(true)
  expect(yield* Effect.promise(()=>fs.readFile(foreign,'utf8'))).toBe('foreign content')
  expect((yield* board.nativeJournal(coreProjectID,cap.issue!.id)).entries.filter(e=>e.kind==='task-place-request')).toHaveLength(0)
  yield* Effect.promise(async()=>{await fs.unlink(foreign);await fs.rmdir(destination)})
  const before=yield* BoardNativeTaskMandate.propose(svcTask,base);expect(before.state.taskRuns?.[base.taskID]?.phase).toBe('proposed')
  const lost={...svcTask,placementPorts:{...placementPorts,copies:{...placementPorts.copies,create:(i:Parameters<typeof placementPorts.copies.create>[0],o:Parameters<typeof placementPorts.copies.create>[1])=>placementPorts.copies.create(i,o).pipe(Effect.andThen(Effect.die('controlled lost worktree ack')))}}}
  expect(yield* denied(BoardNativeTaskMandate.place(lost,input))).toBe(true)
  const pending=yield* board.nativeState('PLN',cap.issue!.number);expect(pending?.taskRuns?.[base.taskID]?.phase).toBe('placement-reserved')
  const journal=yield* board.nativeJournal(coreProjectID,cap.issue!.id);expect(journal.entries.filter(e=>e.kind==='task-place-request')).toHaveLength(1);expect(journal.entries.filter(e=>e.kind==='task-placed')).toHaveLength(0)
  const registration=yield* placementPorts.directories.getRegistration({projectID:coreProjectID,directory:AbsolutePath.make(destination)});expect(registration?.strategy).toBe('git_worktree')
  const dirty=path.join(destination,'fixture-dirty');yield* Effect.promise(()=>fs.writeFile(dirty,'must survive'))
  expect(yield* denied(BoardNativeTaskMandate.place(svcTask,input))).toBe(true);expect(yield* Effect.promise(()=>fs.readFile(dirty,'utf8'))).toBe('must survive')
  yield* Effect.promise(()=>fs.unlink(dirty))
  const result=yield* BoardNativeTaskMandate.place(svcTask,input)
  expect(result.placement.directory).toBe(destination);expect(result.placement.registrationID).toBe(registration?.registrationID)
  expect(result.state.taskRuns?.[base.taskID]?.phase).toBe('placed');expect((yield* BoardNativeTaskMandate.place(svcTask,input)).placement).toEqual(result.placement)
  expect((yield* board.nativeJournal(coreProjectID,cap.issue!.id)).entries.filter(e=>e.kind==='task-placed')).toHaveLength(1)
  expect(yield* denied(placementPorts.copies.remove({projectID:coreProjectID,directory:AbsolutePath.make(destination),force:true}))).toBe(true)
  expect(yield* Effect.promise(()=>fs.realpath(destination))).toBe(destination)
  yield* placementPorts.copies.refresh({projectID:coreProjectID});expect((yield* placementPorts.directories.getRegistration({projectID:coreProjectID,directory:AbsolutePath.make(destination)}))?.registrationID).toBe(result.placement.registrationID)

  const original=yield* db.select().from(ProjectDirectoryTable).where(eq(ProjectDirectoryTable.directory,AbsolutePath.make(destination))).get().pipe(Effect.orDie)
  if(!original)return yield* Effect.die('Placement registration missing')
  yield* db.update(ProjectDirectoryTable).set({registration_id:'fixture-different-registration'}).where(eq(ProjectDirectoryTable.directory,AbsolutePath.make(destination))).run().pipe(Effect.orDie)
  expect(yield* denied(BoardNativeTaskMandate.delegateAuthorization(svcTask,input))).toBe(true)
  expect(yield* denied(BoardNativeTaskMandate.place(svcTask,input))).toBe(true)
  yield* db.update(ProjectDirectoryTable).set({registration_id:original.registration_id}).where(eq(ProjectDirectoryTable.directory,AbsolutePath.make(destination))).run().pipe(Effect.orDie)

  expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,journal.through!)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'placement-reserved'},{executionReadiness:'waiting-for-closure'}]})
  expect((yield* (yield* Project.Service).resolve(AbsolutePath.make(destination))).id).toBe(coreProjectID)
  expect((yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='backend')).toHaveLength(beforeChildren)
  return result.placement
 }):undefined
 const intent={subagentType:'backend',prompt:again.action.prompt,model:`${model.providerID}/${model.id}`}
 const auth=yield* (delegated?Effect.gen(function*(){
   const input={...base,mandateID:again.id}
   yield* board.hold('PLN',cap.issue!.number,{hold:true});expect(yield* denied(BoardNativeTaskMandate.delegateAuthorization(svcTask,input))).toBe(true);yield* board.hold('PLN',cap.issue!.number,{hold:false})
   yield* board.settings('PLN',{budget_usd:0,reason:'Delegated cap fixture'},'owner');expect(yield* denied(BoardNativeTaskMandate.delegateAuthorization(svcTask,input))).toBe(true);yield* board.settings('PLN',{budget_usd:null,reason:'Restore delegated fixture'},'owner')
   const dependencyWP=(yield* board.issue({project:'PLN',title:'Unclosed grant prerequisite',reason:'Fixture grant dependency'})).issue!
   yield* db.insert(BoardDependencyTable).values({issue_id:cap.issue!.id,depends_on_id:dependencyWP.id}).run().pipe(Effect.orDie)
   expect(yield* denied(BoardNativeTaskMandate.delegateAuthorization(svcTask,input))).toBe(true)
   yield* db.delete(BoardDependencyTable).where(and(eq(BoardDependencyTable.issue_id,cap.issue!.id),eq(BoardDependencyTable.depends_on_id,dependencyWP.id))).run().pipe(Effect.orDie)
   const a=yield* BoardNativeTaskMandate.delegateAuthorization(svcTask,input)
   expect(a).toMatchObject({methodVersion:'board-task-delegation-v1',authority:{kind:'campaign-acquisition',scopeEventID:campaignReceipt!.eventID,campaignID:campaignReceipt!.scopeID},boardOrigin:{taskID:rootTask!.id,mandateID:again.id,campaignID:campaignReceipt!.scopeID}})
   expect('approvalMessageID' in a).toBe(false)
   expect(yield* BoardNativeTaskMandate.delegateAuthorization(svcTask,input)).toEqual(a)
   expect(yield* GovernanceRecordsV2.readAuthorization(db,a.id,x=>x)).toBeUndefined()
   const approvalRows=yield* db.select({id:EventV2.EventTable.id}).from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,authority),inArray(EventV2.EventTable.type,[EventV2.versionedType(MaestroEvent.Approval.Presented.type,1),EventV2.versionedType(MaestroEvent.Approval.Decided.type,1)]))).all().pipe(Effect.orDie)
   expect(approvalRows).toHaveLength(0)

   const other=SessionMessage.ID.create()
   yield* sessions.prompt({sessionID:authority,id:other,prompt:{text:'Separate user conversation, no decision on this Task'},delivery:'queue',resume:false});expect(yield* SessionInput.promoteNextQueued(db,events,authority)).toBe(true)
   expect((yield* BoardNativeTaskMandate.delegateAuthorization(svcTask,input)).id).toBe(a.id)
   return a
 }):Effect.gen(function*(){
 expect(yield* denied(BoardNativeTaskMandate.delegateAuthorization(svcTask,{...base,mandateID:again.id}))).toBe(true)
 const taskContext=yield* GovernanceRecordsV2.readContext(db,newValidation.contextRecordID)
 if(!taskContext)return yield* Effect.die('Task approval context missing')
 const taskGate=(ctx:Tool.Context,owner:string,reason:string)=>ctx.sessionID===authority&&ctx.agent===owner&&owner==='maestro'?Effect.void:Effect.fail(new Tool.Failure({message:reason}))
 const approvalTools=MaestroApprovalTools.tools({services:planServices,gate:taskGate,verifyBoardIntent:value=>BoardNativeTaskMandate.verifyPresentation(svcTask,{...value,taskID:rootTask!.id,model}),verifyWorkflow:()=>RelayWorkflowBinding.revalidate(port,nextRevision.workflowBinding).pipe(Effect.andThen(WorkflowAdmissionV2.upstream(services,nextRevision)),Effect.mapError(e=>new Tool.Failure({message:String(e)})))})
 const ownerRequest=SessionMessage.ID.create();yield* sessions.prompt({sessionID:authority,id:ownerRequest,prompt:{text:'Present exact Task reservation for compatibility test'},delivery:'queue',resume:false});expect(yield* SessionInput.promoteNextQueued(db,events,authority)).toBe(true)
 const pid=SessionMessage.ID.create(),cid='call_task_present'
 const presentInput={planRevisionID:nextRevision.id,validationRecordID:newValidation.id,revisionHash:nextRevision.revisionHash,validationHash:MaestroReviewRecords.hash(newValidation),contextHash:taskContext.contextHash,contextRecordID:taskContext.id,policyHash:newValidation.reviewPolicyHash,intent,methodVersion:'task-compat-v1',plan:nextRevision.goal.value,provenance:'fixture',assumptions:[],validationLedger:'fixture',contextState:'CURRENT'}
 const out=yield* Tool.settle(approvalTools[MaestroApprovalTools.names.present],{type:'tool-call',id:cid,name:MaestroApprovalTools.names.present,input:presentInput},{sessionID:authority,agent:AgentV2.defaultID,assistantMessageID:pid,toolCallID:cid})
 const visible=out.content.flatMap(part=>part.type==='text'?[{type:'text' as const,text:part.text}]:[])
 yield* appendAssistant(authority,SessionMessage.Assistant.make({id:pid,type:'assistant',agent:'maestro',model,finish:'stop',time,content:[{type:'tool',id:cid,name:MaestroApprovalTools.names.present,time,state:{status:'completed',input:presentInput,content:visible,structured:{}}}]}))
 const uid=SessionMessage.ID.create();yield* sessions.prompt({sessionID:authority,id:uid,prompt:{text:'aprovo'},delivery:'queue',resume:false});expect(yield* SessionInput.promoteNextQueued(db,events,authority)).toBe(true)
 return yield* MaestroApprovalTools.grantAuthorization(planServices,{sessionID:authority,validationRecordID:newValidation.id,approvalMessageID:uid})
 }))
 expect(auth.taskIntentHash).toBe(GovernanceDispatchV2.taskIntentHash(intent))
 const request={...base,mandateID:again.id,authorizationID:auth.id}
 if(delegated){
  const authRow=yield* GovernanceRecordsV2.row(db,auth.id)
  if(!authRow)return yield* Effect.die('Exact delegated grant row missing')
  const data=Schema.decodeUnknownSync(MaestroEvent.Authorization.GrantedV2.data)(authRow.data)
  yield* db.update(EventV2.EventTable).set({data:{...data,authority:{...data.authority,scopeEventID:'evt_foreign_scope'}}}).where(eq(EventV2.EventTable.id,authRow.id)).run().pipe(Effect.orDie)
  expect(yield* denied(BoardNativeTaskMandate.reserve(svcTask,request))).toBe(true)
  yield* db.update(EventV2.EventTable).set({data:authRow.data}).where(eq(EventV2.EventTable.id,authRow.id)).run().pipe(Effect.orDie)
 }
 expect(yield* denied(GovernanceDispatchV2.reserve(svcTask,{sessionID:authority,authorizationID:auth.id,permission:[],requireCurrent:true}))).toBe(true)
 const raceBoard={...board,nativeCommandWithHost:(input:Parameters<typeof board.nativeCommandWithHost>[0],writer:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>board.settings('PLN',{budget_usd:0,reason:'Reservation commit race'},'owner').pipe(Effect.andThen(board.nativeCommandWithHost(input,writer,ports)))}
 expect(yield* denied(BoardNativeTaskMandate.reserve({...svcTask,board:raceBoard},request))).toBe(true)
 const pendingReservation=yield* GovernanceRecordsV2.row(db,GovernanceDispatchV2.reservationID(auth.id))
 expect(pendingReservation?.type).toBe(EventV2.versionedType(MaestroEvent.Dispatch.ReservedV4.type,4))
 expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[rootTask!.id]?.phase).toBe(tasksV3?'placed':'proposed')
 yield* board.settings('PLN',{budget_usd:null,reason:'Restore exact reservation retry'},'owner')
 const granted=yield* BoardNativeTaskMandate.reserve(svcTask,request)
 expect(granted.state.taskRuns?.[rootTask!.id]).toMatchObject({phase:'authorized',authorizationID:auth.id,sessionID:granted.reservation.childSessionID,reservationID:granted.reservation.id,mandateRevision:again.state.taskRuns?.[rootTask!.id]?.revision});expect(granted.state.column).toBe('backend');expect(granted.state.mandate).toBeUndefined()
 expect(granted.reservation.id).toBe(pendingReservation?.id)
 expect((yield* BoardNativeTaskMandate.reserve(svcTask,request)).reservation).toEqual(granted.reservation)
 expect(yield* store.get(SessionV2.ID.make(granted.reservation.childSessionID))).toBeUndefined()
 expect(yield* denied(BoardWorkflowMandate.boundForSession(db,granted.reservation.childSessionID))).toBe(true)
 expect(yield* denied(BoardWorkflowMandate.checkPrompt(db,{sessionID:granted.reservation.childSessionID,messageID:'msg_adversarial_task',prompt:Prompt.make({text:'Execute now'}),delivery:'queue'}))).toBe(true)
 expect(yield* denied(BoardNativeTaskMandate.reserve(svcTask,{...request,taskID:dependent!.id}))).toBe(true)
 const countBefore=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).entries.filter(e=>e.kind==='task-authorize').length;expect(countBefore).toBe(1)
 const taskExec={...svcTask,sessions,models}
 const reservedID=SessionV2.ID.make(granted.reservation.childSessionID)
 expect(yield* denied(sessions.create({id:reservedID,parentID:authority,agent:AgentV2.ID.make('backend'),model,location:(yield* store.get(authority))!.location},{inheritParentPlacement:true}))).toBe(true)
 const interruptedBind={...board,nativeCommandWithHost:(input:Parameters<typeof board.nativeCommandWithHost>[0],writer:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>board.hold('PLN',cap.issue!.number,{hold:true}).pipe(Effect.andThen(board.nativeCommandWithHost(input,writer,ports)))}
 expect(yield* denied(BoardNativeTaskMandate.prepareExecution({...taskExec,board:interruptedBind},request))).toBe(true)
 expect((yield* store.get(reservedID))?.id).toBe(reservedID)
 expect(yield* sessions.context(reservedID)).toHaveLength(0)
 expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[rootTask!.id]?.phase).toBe('authorized')
 yield* board.hold('PLN',cap.issue!.number,{hold:false})
 const taskChild=yield* BoardNativeTaskMandate.prepareExecution(taskExec,request)
 const taskChildId=taskChild.child.id
 expect(taskChildId).toBe(granted.reservation.childSessionID)
 expect(taskChild.child.parentID).toBe(authority)
 expect(taskChild.child.agent).toBe('backend');expect(taskChild.child.model).toEqual(model)
 expect(taskChild.bound.binding.logicalTaskID).toBe((yield* LogicalTaskV2.read(svcTask,taskChildId))?.taskId);expect(taskChild.bound.binding.logicalTaskID).not.toBe(rootTask!.id)
 expect(taskChild.bound.origin).toMatchObject({kind:'board-native-task',taskID:rootTask!.id,mandateID:again.id,authorizationID:auth.id,reservationID:granted.reservation.id})
 if(tasksV3){expect(taskChild.bound.binding.definition.writePaths).toEqual(['src/schema']);expect(nextRevision.workflowBinding.writePaths).toEqual(['src']);expect(WriteRootsV2.read(yield* store.permissions(taskChildId))).toEqual([path.join(placement!.directory,'src/schema')]);expect(taskChild.child.location.directory).toBe(placement!.directory)}
 expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[rootTask!.id]).toMatchObject({phase:'bound',sessionID:taskChildId,authorizationRevision:granted.state.taskRuns?.[rootTask!.id]?.revision})
 expect((yield* BoardNativeTaskMandate.prepareExecution(taskExec,request)).bound).toEqual(taskChild.bound)
 expect((yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='backend')).toHaveLength(beforeChildren+1)
 expect(yield* denied(sessions.prompt({id:SessionMessage.ID.make(taskChild.bound.origin.promptID),sessionID:taskChildId,prompt:{text:again.action.prompt},delivery:'queue',resume:false}))).toBe(true)
 const env=yield* Effect.promise(scratch)
 const arm=<A,E>(effect:Effect.Effect<A,E,ArmState.Store>)=>Effect.promise(()=>run(env,Effect.result(effect),{key:'board-task-arm-fixture'})).pipe(Effect.flatMap(r=>r._tag==='Success'?Effect.succeed(r.success):Effect.fail(r.failure)))
 const relay={create:(input:ArmCreate.Input)=>arm(ArmCreate.create(input)),holder:(token:RelayArm.Token)=>arm(ArmCreate.holder(token)),currentStep:(token:RelayArm.Token,binding:RelayArm.WorkflowBinding,expectedDirectory?:string)=>arm(RelayWorkflowCurrentStep.read(token,binding,expectedDirectory)).pipe(Effect.mapError(error=>error instanceof RelayWorkflowBinding.Held?error:new RelayWorkflowBinding.Held({reason:'WORKFLOW_STATE_ACQUISITION'})))}
 const armServices={db,events,relay,authorize:BoardNativeTaskMandate.verifyArmAuthorization(taskExec,request,taskChild.bound).pipe(Effect.mapError(error=>new RelayWorkflowBinding.Held({reason:error.message}))),materialized:RelayWorkflowBinding.revalidate(port,taskChild.bound.binding.definition).pipe(Effect.mapError(error=>error instanceof RelayWorkflowBinding.Held?error:new RelayWorkflowBinding.Held({reason:'WORKFLOW_BINDING_ACQUISITION'}))),directory:taskChild.child.location.directory,checks:new Set(WorkflowRelayV2.GLOBAL_ACCEPTANCE)}
 if(tasksV3)expect(yield* denied(BoardArmV2.admitTask({...armServices,directory},taskChild.bound))).toBe(true)
 const armView=yield* BoardArmV2.admitTask(armServices,taskChild.bound)
 expect(armView).toMatchObject({state:'active',ledgerSeq:-1,attempt:0})
 expect(Option.getOrUndefined(yield* relay.holder(taskChild.bound.token))).toBe(taskChildId)
 expect(yield* BoardArmV2.admitTask(armServices,taskChild.bound)).toEqual(armView)
 expect(yield* WorkflowRecordsV2.readTask(db,taskChildId)).toEqual(taskChild.bound)
 expect(yield* denied(WorkflowRecordsV2.read(db,taskChildId))).toBe(true)
 expect(yield* denied(WorkflowRecordsV2.holders(db,taskChild.bound.token))).toBe(true)
 expect(yield* denied(BoardWorkflowMandate.boundForSession(db,taskChildId))).toBe(true)
 expect(yield* denied(sessions.prompt({id:SessionMessage.ID.make(taskChild.bound.origin.promptID),sessionID:taskChildId,prompt:{text:again.action.prompt},delivery:'queue',resume:false}))).toBe(true)
 expect(yield* denied(sessions.resume(taskChildId))).toBe(true);expect(yield* denied(sessions.generate({sessionID:taskChildId,prompt:'must not run'}))).toBe(true);expect(yield* denied(sessions.compact({sessionID:taskChildId}))).toBe(true);expect(yield* denied(sessions.shell({sessionID:taskChildId,command:'printf no'}))).toBe(true);expect(yield* denied(sessions.synthetic({sessionID:taskChildId,text:'must not change task context',resume:false}))).toBe(true)
 expect(yield* sessions.context(taskChildId)).toHaveLength(0)
 expect(yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,taskChildId)).all().pipe(Effect.orDie)).toHaveLength(0)
 const taskAt=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,taskAt)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'bound'},{executionReadiness:'waiting-for-closure'}]})
 expect(yield* denied(BoardTaskWorkflowMandate.pristine(db,{...taskChild.bound,origin:{...taskChild.bound.origin,definitionHash:'0'.repeat(64)}}))).toBe(true)
 const stageSvc={...taskExec,relay}
 const exactPrompt={sessionID:taskChildId,id:SessionMessage.ID.make(taskChild.bound.origin.promptID),prompt:{text:again.action.prompt},delivery:'queue' as const,resume:false}
 expect(yield* denied(sessions.prompt(exactPrompt,{beforeCommit:Effect.void,beforeReconcile:Effect.void}))).toBe(true)
 expect(yield* denied(sessions.prompt({...exactPrompt,sessionID:authority}))).toBe(true)
 const capRace={...stageSvc,sessions:{...sessions,prompt:(i:Parameters<typeof sessions.prompt>[0],o:Parameters<typeof sessions.prompt>[1])=>board.settings('PLN',{budget_usd:0,reason:'Fixture task stage race'},'owner').pipe(Effect.orDie,Effect.andThen(sessions.prompt(i,o)))}}
 expect(yield* denied(BoardNativeTaskMandate.stageExecution(capRace,request))).toBe(true);expect(yield* SessionInput.find(db,taskChild.bound.origin.promptID)).toBeUndefined();yield* board.settings('PLN',{budget_usd:null,reason:'Restore fixture stage resource'},'owner')
 const lost={...stageSvc,sessions:{...sessions,prompt:(i:Parameters<typeof sessions.prompt>[0],o:Parameters<typeof sessions.prompt>[1])=>sessions.prompt(i,o).pipe(Effect.andThen(Effect.die('Controlled lost stage acknowledgement after native commit')))}}
 expect(yield* denied(BoardNativeTaskMandate.stageExecution(lost,request))).toBe(true)
 const prior=yield* SessionInput.find(db,taskChild.bound.origin.promptID);expect(prior?.promotedSeq).toBeUndefined();expect(prior?.sessionID).toBe(taskChildId)
 expect((yield* board.nativeJournal(coreProjectID,cap.issue!.id)).entries.filter(e=>e.kind==='task-queued')).toHaveLength(0)
 const beforeQueue=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
 const observedBefore=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,beforeQueue)
 expect(observedBefore).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'bound'},{executionReadiness:'waiting-for-closure'}]})
 if(observedBefore.kind==='verified')expect(observedBefore.tasks?.[0]?.taskAdmission).toBeUndefined()
 const staged=yield* BoardNativeTaskMandate.stageExecution(stageSvc,request)
 expect(staged).toMatchObject({sessionID:taskChildId,token:taskChild.bound.token,taskID:rootTask!.id,promptID:taskChild.bound.origin.promptID,status:'queued',admittedSeq:prior?.admittedSeq})
 expect(yield* BoardNativeTaskMandate.stageExecution(stageSvc,request)).toEqual(staged)
 const queueJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
 expect(queueJournal.entries.filter(e=>e.kind==='task-queued')).toMatchObject([{id:staged.eventID,taskID:rootTask!.id,receiptRef:staged.promptID}])
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,queueJournal.through!)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'queued',taskAdmission:{eventID:staged.eventID,promptID:staged.promptID,admittedSeq:staged.admittedSeq}},{executionReadiness:'waiting-for-closure'}]})
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,beforeQueue)).toEqual(observedBefore)
 const inbox=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,taskChildId)).all().pipe(Effect.orDie)
 expect(inbox).toHaveLength(1);expect(inbox[0]).toMatchObject({id:taskChild.bound.origin.promptID,wake_requested:false,promoted_seq:null,prompt_context:null});expect(inbox[0]!.prompt.text).toBe(again.action.prompt)
 expect(yield* sessions.context(taskChildId)).toHaveLength(0)
 expect(yield* denied(BoardNativeTaskMandate.prepareExecution(taskExec,request))).toBe(true)
 expect(yield* denied(BoardArmV2.admitTask(armServices,taskChild.bound))).toBe(true)
 expect(yield* denied(sessions.prompt(exactPrompt))).toBe(true);expect(yield* denied(sessions.resume(taskChildId))).toBe(true);expect(yield* denied(BoardWorkflowMandate.boundForSession(db,taskChildId))).toBe(true)
 expect((yield* relay.currentStep(taskChild.bound.token,taskChild.bound.binding)).ledgerSeq).toBe(-1)
 const proof=yield* BoardTaskWorkflowMandate.authorizeStage(db,taskChild.bound,relay)
 expect(yield* denied(sessions.prompt({...exactPrompt,prompt:{text:'wrong'}},proof.options))).toBe(true)
 expect(yield* denied(sessions.prompt({...exactPrompt,resume:true},proof.options))).toBe(true)


 yield* board.hold('PLN',cap.issue!.number,{hold:true});expect(yield* denied(BoardNativeTaskMandate.reserve(svcTask,request))).toBe(true)
 const stop=yield* BoardNativeTaskMandate.revoke(svcTask,{project:'PLN',number:cap.issue!.number,taskID:rootTask!.id,mandateID:again.id,reason:'Controlled revoke after reservation'});expect(stop.taskRuns?.[rootTask!.id]?.phase).toBe('revoked');yield* board.hold('PLN',cap.issue!.number,{hold:false});expect(yield* denied(BoardNativeTaskMandate.reserve(svcTask,request))).toBe(true)
 expect(yield* denied(BoardWorkflowMandate.boundForSession(db,granted.reservation.childSessionID))).toBe(true)
 expect(yield* denied(BoardTaskWorkflowMandate.pristine(db,taskChild.bound))).toBe(true)
 expect(yield* denied(BoardArmV2.admitTask(armServices,taskChild.bound))).toBe(true)
 expect((yield* relay.currentStep(taskChild.bound.token,taskChild.bound.binding)).ledgerSeq).toBe(-1)
 expect(yield* WorkflowRecordsV2.readTask(db,taskChildId)).toEqual(taskChild.bound)
 expect(yield* denied(BoardNativeTaskMandate.stageExecution(stageSvc,request))).toBe(true)
 expect(yield* denied(sessions.prompt(exactPrompt,proof.options))).toBe(true)
 const retained=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,taskChildId)).all().pipe(Effect.orDie)
 expect(retained).toEqual(inbox)
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,queueJournal.through!)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'queued',taskAdmission:{eventID:staged.eventID,promptID:staged.promptID}},{executionReadiness:'waiting-for-closure'}]})
 if(delegated){
  const newMandate=yield* BoardNativeTaskMandate.propose(svcTask,base)
  expect(newMandate.id).not.toBe(again.id)
  if(tasksV3){const nextDirectory=BoardNative.taskPlacementDirectory(directory,newMandate.id);managed.add(nextDirectory);const nextPlacement=yield* BoardNativeTaskMandate.place(svcTask,{...base,mandateID:newMandate.id});expect(nextPlacement.placement.directory).not.toBe(placement!.directory);expect(nextPlacement.placement.registrationID).not.toBe(placement!.registrationID);expect(yield* Effect.promise(()=>fs.realpath(placement!.directory))).toBe(placement!.directory)}
  const newAuth=yield* BoardNativeTaskMandate.delegateAuthorization(svcTask,{...base,mandateID:newMandate.id})
  expect(newAuth.id).not.toBe(auth.id);expect(newAuth.authority.scopeEventID).toBe(campaignReceipt!.eventID)
  const nextRequest={...base,mandateID:newMandate.id,authorizationID:newAuth.id}
  expect(yield* denied(BoardNativeTaskMandate.reserve(svcTask,{...nextRequest,authorizationID:auth.id}))).toBe(true)
  const newReserved=yield* BoardNativeTaskMandate.reserve(svcTask,nextRequest)
  expect(newReserved.reservation.childSessionID).not.toBe(taskChildId)
  const next=yield* BoardNativeTaskMandate.prepareExecution(taskExec,nextRequest)
  expect(next.bound.token).not.toBe(taskChild.bound.token);expect(next.bound.origin.promptID).not.toBe(taskChild.bound.origin.promptID)
  const nextArmServices={...armServices,directory:next.child.location.directory,authorize:BoardNativeTaskMandate.verifyArmAuthorization(taskExec,nextRequest,next.bound).pipe(Effect.mapError(error=>new RelayWorkflowBinding.Held({reason:error.message}))),materialized:RelayWorkflowBinding.revalidate(port,next.bound.binding.definition).pipe(Effect.mapError(error=>error instanceof RelayWorkflowBinding.Held?error:new RelayWorkflowBinding.Held({reason:'WORKFLOW_BINDING_ACQUISITION'})))}
  expect(yield* BoardArmV2.admitTask(nextArmServices,next.bound)).toMatchObject({ledgerSeq:-1,attempt:0})
  expect(yield* BoardNativeTaskMandate.stageExecution(stageSvc,nextRequest)).toMatchObject({status:'queued',promptID:next.bound.origin.promptID})
  expect(yield* denied(BoardTaskWorkflowMandate.authorizeStage(db,taskChild.bound,relay))).toBe(true)
  expect(yield* denied(sessions.prompt(exactPrompt,proof.options))).toBe(true)
  expect(yield* denied(BoardNativeTaskMandate.stageExecution(stageSvc,request))).toBe(true)
  expect(yield* WorkflowRecordsV2.readTask(db,taskChildId)).toEqual(taskChild.bound)
  expect((yield* relay.currentStep(taskChild.bound.token,taskChild.bound.binding)).ledgerSeq).toBe(-1)
  expect((yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,taskChildId)).all().pipe(Effect.orDie))).toEqual(inbox)
  if(tasksV3&&placementPorts){
   let calls=0
   const instructions=(yield* relay.currentStep(next.bound.token,next.bound.binding,next.child.location.directory)).instructions
   const runInput={database,events,store,models,board,projects:placementPorts.projects,child:next.child,commonDirectory:newReserved.reservation.boardOrigin.placement!.commonDirectory,entries}
   yield* withTaskRunner(runInput,req=>Stream.unwrap(Effect.sync(()=>{
    calls++;expect(req.tools).toHaveLength(0);expect(req.model.id).toBe(model.id);expect(req.model.provider).toBe(model.providerID)
    expect(JSON.stringify(req.messages)).toContain(newMandate.action.prompt.slice(0,80));expect(JSON.stringify(req.system)).toContain(instructions.slice(0,60))
    return taskAnswer('Controlled isolated Task reply; no acceptance or grading.')
   })),(runner,execution)=>Effect.gen(function*(){
    const op={...stageSvc,execution}
    expect(yield* denied(runner.run({sessionID:next.child.id,force:false}))).toBe(true);expect(calls).toBe(0)
    expect((yield* SessionInput.find(db,next.bound.origin.promptID))?.promotedSeq).toBeUndefined()
    yield* board.hold('PLN',cap.issue!.number,{hold:true});expect(yield* denied(BoardNativeTaskMandate.runExecution(op,nextRequest))).toBe(true);yield* board.hold('PLN',cap.issue!.number,{hold:false})
    expect(calls).toBe(0)
    const queued=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
    const loseSeal={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='task-turn-recorded'?Effect.die('controlled lost Board turn seal'):board.nativeCommandWithHost(req,actor,ports)}
    expect(yield* denied(BoardNativeTaskMandate.runExecution({...op,board:loseSeal},nextRequest))).toBe(true)
    expect(calls).toBe(1)
    expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('queued')
    const state=(yield* board.nativeState('PLN',cap.issue!.number))!,r=state.taskRuns![base.taskID]!
    const proof=yield* BoardNative.taskFirstTurnProof(db,{sessionID:next.child.id,promptID:r.promptID!,admittedSeq:r.admittedSeq!,prompt:r.prompt,model:r.model})
    const badAction={kind:'task-turn-recorded' as const,taskID:base.taskID,expectedTaskRevision:r.revision,planRef:nextRequest.planRef,mandateID:r.mandateID,sessionID:next.child.id,position:(yield* relay.currentStep(next.bound.token,next.bound.binding,next.child.location.directory)).position,receipt:{...proof,stepEndedEventID:'evt_forged_receipt'}}
    const badReq={project:'PLN',number:cap.issue!.number,commandID:'task-turn-recorded-'+r.mandateID,expectedRevision:state.revision,action:badAction}
    expect(yield* denied(board.nativeCommandWithHost(badReq,authorityWriter,{verify:()=>Effect.fail(new Board.RefusedError({message:'No result'})),verifyTask:()=>Effect.succeed(badAction)}))).toBe(true)
    const reply=yield* BoardNativeTaskMandate.runExecution(op,nextRequest)
    expect(reply).toMatchObject({sessionID:next.child.id,taskID:base.taskID,promptID:next.bound.origin.promptID,status:'recorded-ungraded',stepEventID:proof.stepEndedEventID})
    expect(calls).toBe(1);expect(yield* BoardNativeTaskMandate.runExecution(op,nextRequest)).toEqual(reply);expect(calls).toBe(1)
    expect(yield* denied(BoardNativeTaskMandate.observeTurnHeld(op,nextRequest))).toBe(true)
    const sealed=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
    expect(sealed.entries.filter(e=>e.kind==='task-turn-recorded')).toHaveLength(1)
    expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,queued)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'queued'},{executionReadiness:'waiting-for-closure'}]})
    expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,sealed.through!)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'turn-recorded',taskTurn:{eventID:reply.eventID,receipt:proof}},{executionReadiness:'waiting-for-closure'}]})

    expect(yield* denied(runner.run({sessionID:next.child.id,force:false}))).toBe(true)
    expect((yield* relay.currentStep(next.bound.token,next.bound.binding,next.child.location.directory)).ledgerSeq).toBe(-1)
    expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('turn-recorded')
    // Explicit disposable SQLite fixture for real HTTP/Chromium UI observation; never production DB.
    if(!policyDrift&&process.env.ORCHESTRA_LOCAL_TESTS==='1'&&process.env.BOARD_NATIVE_TASK_TURN_FIXTURE_DB){
     const snapshotPath=process.env.BOARD_NATIVE_TASK_TURN_FIXTURE_DB
     if(!path.isAbsolute(snapshotPath))return yield* Effect.die('Task turn fixture path must be absolute')
     yield* db.run(sql`VACUUM INTO ${snapshotPath}`).pipe(Effect.orDie)
    }

   }))
   yield* BoardNativeTaskMandate.revoke(svcTask,{project:'PLN',number:cap.issue!.number,taskID:base.taskID,mandateID:newMandate.id,reason:'Controlled successful qualification retained'})
   const lostMandate=yield* BoardNativeTaskMandate.propose(svcTask,base)
   const lostDirectory=BoardNative.taskPlacementDirectory(directory,lostMandate.id);managed.add(lostDirectory)
   yield* BoardNativeTaskMandate.place(svcTask,{...base,mandateID:lostMandate.id})
   const lostAuth=yield* BoardNativeTaskMandate.delegateAuthorization(svcTask,{...base,mandateID:lostMandate.id})
   const lostRequest={...base,mandateID:lostMandate.id,authorizationID:lostAuth.id}
   const lostReserved=yield* BoardNativeTaskMandate.reserve(svcTask,lostRequest)
   const lostChild=yield* BoardNativeTaskMandate.prepareExecution(taskExec,lostRequest)
   const lostArm={...armServices,directory:lostChild.child.location.directory,authorize:BoardNativeTaskMandate.verifyArmAuthorization(taskExec,lostRequest,lostChild.bound).pipe(Effect.mapError(error=>new RelayWorkflowBinding.Held({reason:error.message}))),materialized:RelayWorkflowBinding.revalidate(port,lostChild.bound.binding.definition).pipe(Effect.mapError(error=>error instanceof RelayWorkflowBinding.Held?error:new RelayWorkflowBinding.Held({reason:'WORKFLOW_BINDING_ACQUISITION'})))}
   yield* BoardArmV2.admitTask(lostArm,lostChild.bound);yield* BoardNativeTaskMandate.stageExecution(stageSvc,lostRequest)
   let lostCalls=0
   yield* withTaskRunner({...runInput,child:lostChild.child,commonDirectory:lostReserved.reservation.boardOrigin.placement!.commonDirectory},()=>Stream.unwrap(Effect.sync(()=>{
     lostCalls++;return Stream.fail(new LLMError({module:'fixture',method:'transport',reason:new TransportReason({message:'Controlled uncertain dispatch',kind:'connection'})}))
   })),(runner,execution)=>Effect.gen(function*(){
    const op={...stageSvc,execution}
    const preHeld=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
    expect(yield* denied(BoardNativeTaskMandate.observeTurnHeld(op,lostRequest))).toBe(true)
    expect(yield* denied(BoardNativeTaskMandate.runExecution(op,lostRequest))).toBe(true)
    expect(lostCalls).toBe(1)
    expect((yield* SessionInput.find(db,lostChild.bound.origin.promptID))?.promotedSeq).toBeDefined()
    expect(yield* denied(BoardNativeTaskMandate.runExecution(op,lostRequest))).toBe(true);expect(lostCalls).toBe(1)
    expect(yield* denied(runner.run({sessionID:lostChild.child.id,force:false}))).toBe(true)
    expect((yield* relay.currentStep(lostChild.bound.token,lostChild.bound.binding,lostChild.child.location.directory)).ledgerSeq).toBe(-1)
    expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('turn-held')
    const heldJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
    expect(heldJournal.entries.filter(e=>e.kind==='task-turn-held')).toHaveLength(1)
    expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,preHeld)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'queued'},{executionReadiness:'waiting-for-closure'}]})
    const observed=yield* BoardNativeTaskMandate.observeTurnHeld(op,lostRequest)
    expect(observed.status).toBe('outcome-unconfirmed');expect(observed.receipt).toMatchObject({attemptPhase:'settled',nativeReason:'failed'})
    expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,heldJournal.through!)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'turn-held',taskHeld:{eventID:observed.eventID,receipt:observed.receipt}},{executionReadiness:'waiting-for-closure'}]})
    expect(yield* BoardNativeTaskMandate.observeTurnHeld(op,lostRequest)).toEqual(observed);expect(lostCalls).toBe(1)
    expect(yield* BoardNativeTaskMandate.recordLocalExecution(stageSvc,lostRequest)).toEqual(observed);expect(lostCalls).toBe(1)
   }))
   yield* BoardNativeTaskMandate.revoke(svcTask,{project:'PLN',number:cap.issue!.number,taskID:base.taskID,mandateID:lostMandate.id,reason:'Controlled uncertain generation retained'})
   const toolMandate=yield* BoardNativeTaskMandate.propose(svcTask,base),toolDirectory=BoardNative.taskPlacementDirectory(directory,toolMandate.id)
   managed.add(toolDirectory)
   const toolPlacement=yield* BoardNativeTaskMandate.place(svcTask,{...base,mandateID:toolMandate.id})
   const toolAuth=yield* BoardNativeTaskMandate.delegateAuthorization(svcTask,{...base,mandateID:toolMandate.id})
   const toolRequest={...base,mandateID:toolMandate.id,authorizationID:toolAuth.id},toolReserved=yield* BoardNativeTaskMandate.reserve(svcTask,toolRequest)
   const toolChild=yield* BoardNativeTaskMandate.prepareExecution(taskExec,toolRequest)
   const toolArm={...armServices,directory:toolChild.child.location.directory,authorize:BoardNativeTaskMandate.verifyArmAuthorization(taskExec,toolRequest,toolChild.bound).pipe(Effect.mapError(error=>new RelayWorkflowBinding.Held({reason:error.message}))),materialized:RelayWorkflowBinding.revalidate(port,toolChild.bound.binding.definition).pipe(Effect.mapError(error=>error instanceof RelayWorkflowBinding.Held?error:new RelayWorkflowBinding.Held({reason:'WORKFLOW_BINDING_ACQUISITION'})))}
   yield* BoardArmV2.admitTask(toolArm,toolChild.bound);yield* BoardNativeTaskMandate.stageExecution(stageSvc,toolRequest)
   const approvedFile=path.join(toolDirectory,'src/schema/contract.txt'),foreignFile=path.join(toolDirectory,'src/export/forbidden.txt'),fileText='columns: id,name\n'
   let toolCalls=0
   yield* withTaskRunner({...runInput,child:toolChild.child,commonDirectory:toolReserved.reservation.boardOrigin.placement!.commonDirectory},req=>Stream.unwrap(Effect.sync(()=>{
    toolCalls++
    expect(req.model.id).toBe(model.id);expect(req.model.provider).toBe(model.providerID)
    expect(req.tools.map(t=>t.name)).toContain('write');expect(req.tools.every(t=>['read','write','edit'].includes(t.name))).toBe(true)
    if(toolCalls===1)return Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.toolCall({id:'schema-write',name:'write',input:{path:'src/schema/contract.txt',content:fileText}}),LLMEvent.toolCall({id:'foreign-write',name:'write',input:{path:'src/export/forbidden.txt',content:'must not exist'}}),LLMEvent.stepFinish({index:0,reason:'tool-calls'}),LLMEvent.finish({reason:'tool-calls'})])
    const tools=req.messages.flatMap(m=>m.role==='tool'?m.content:[]).filter(p=>p.type==='tool-result')
    const ok=tools.find(t=>t.id==='schema-write'),bad=tools.find(t=>t.id==='foreign-write')
    expect(ok?.result.type).not.toBe('error');expect(ok).toBeDefined();expect(bad?.result.type).toBe('error')
    return taskAnswer('Controlled Task wrote the reviewed schema only.')
   })),(runner,execution)=>Effect.gen(function*(){
    const op={...stageSvc,execution}
    expect(yield* denied(runner.run({sessionID:toolChild.child.id,force:false}))).toBe(true)
    expect(yield* denied(BoardNativeTaskMandate.recordLocalExecution(stageSvc,toolRequest))).toBe(true);expect(toolCalls).toBe(0)
    const lostTurn={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='task-turn-recorded'?Effect.die('controlled lost local outcome seal'):board.nativeCommandWithHost(req,actor,ports)}
    const started=Date.now()
    expect(yield* denied(BoardNativeTaskMandate.runLocalExecution({...op,board:lostTurn},toolRequest))).toBe(true);expect(toolCalls).toBe(2)
    expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('queued')
    const oldThrough=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!,pendingBefore=yield* SessionInput.find(db,toolChild.bound.origin.promptID)
    expect(pendingBefore?.promotedSeq).toBeDefined()
    const queueJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id),q=queueJournal.entries.find(e=>e.kind==='task-queued'&&e.receiptRef===toolChild.bound.origin.promptID)
    const queueRun=(yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]
    if(!q||!queueRun||queueRun.phase!=='queued')return yield* Effect.die('Exact queued turn required')
    const withChild:BoardNativeTaskPreparation.Ports['withChild']=(dir,use)=>Effect.gen(function*(){expect(dir).toBe(toolDirectory);return yield* use(relay)})
    const recPorts={...stageSvc,withChild},recInput={projectID:snap.project.id,taskID:base.taskID,queueEventID:q.id,expectedTaskRevision:queueRun.revision}
    const reconcile=(i=recInput)=>BoardNativeTaskPreparation.reconcileTask(recPorts,coreProjectID,cap.issue!.id,i)
    expect(yield* denied(reconcile({...recInput,queueEventID:'evt_missing_queue'}))).toBe(true)
    expect(yield* denied(reconcile({...recInput,expectedTaskRevision:queueRun.revision+1}))).toBe(true)
    expect(yield* denied(reconcile({...recInput,taskID:dependent!.id}))).toBe(true)
    yield* board.settings('PLN',{budget_usd:0,reason:'Recorded Task cap'},'owner')
    expect(yield* denied(reconcile())).toBe(true)
    yield* board.settings('PLN',{budget_usd:null,reason:'Restore recorded Task fixture'},'owner')
    const composed=yield* reconcile();expect(composed).toMatchObject({kind:'task-turn-recorded',status:'recorded-ungraded',queueEventID:q.id,taskID:base.taskID,sessionID:toolChild.child.id})
    expect(yield* reconcile()).toEqual(composed);expect(toolCalls).toBe(2)
    const receipt=yield* BoardNativeTaskMandate.recordLocalExecution(stageSvc,toolRequest)
    expect(receipt.eventID).toBe(composed.eventID)
    if(receipt.status!=='recorded-ungraded')return yield* Effect.die('Expected exact recorded local result')
    expect(yield* BoardNativeTaskMandate.recordLocalExecution(stageSvc,toolRequest)).toEqual(receipt)
    expect(yield* SessionInput.find(db,toolChild.bound.origin.promptID)).toEqual(pendingBefore)
    expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,oldThrough)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'queued'},{executionReadiness:'waiting-for-closure'}]})
    expect(toolCalls).toBe(2)
    console.log('G2Z native controlled local run wall ms',Date.now()-started)
    expect(receipt.status).toBe('recorded-ungraded');expect(toolCalls).toBe(2)
    expect(yield* Effect.promise(()=>fs.readFile(approvedFile,'utf8'))).toBe(fileText)
    expect(yield* Effect.promise(()=>fs.stat(foreignFile).then(()=>true,()=>false))).toBe(false)
    expect(yield* Effect.promise(()=>fs.stat(path.join(directory,'src/schema/contract.txt')).then(()=>true,()=>false))).toBe(false)
    expect((yield* placementPorts.git.history.head((yield* placementPorts.git.repo.discover(AbsolutePath.make(toolDirectory)))!))).toBe(toolPlacement.placement.baseSHA)
    const recorded=(yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]
    expect(recorded?.phase).toBe('turn-recorded')
    expect(recorded?.turn?.receipt.continuations?.[0]?.tools.map(x=>[x.callID,x.outcome]).sort()).toEqual([['foreign-write','failed'],['schema-write','succeeded']])
    expect(yield* BoardNativeTaskMandate.runLocalExecution(op,toolRequest)).toEqual(receipt);expect(toolCalls).toBe(2)
    const candidate=yield* BoardNativeTaskMandate.inspectTaskCandidate(op,toolRequest)
    expect(candidate).toMatchObject({baseSHA:toolPlacement.placement.baseSHA,worktree:toolDirectory,changedPaths:['src/schema/contract.txt'],turnEventID:receipt.eventID})
    expect(candidate.tree).not.toBe(candidate.baseSHA);expect(candidate.sha256).toHaveLength(64)
    expect((yield* relay.currentStep(toolChild.bound.token,toolChild.bound.binding,toolDirectory)).ledgerSeq).toBe(-1)
    const old=fileText;yield* Effect.promise(()=>fs.writeFile(approvedFile,old+'test-only new bytes'))
    expect((yield* BoardNativeTaskMandate.inspectTaskCandidate(op,toolRequest)).tree).not.toBe(candidate.tree)
    yield* Effect.promise(()=>fs.writeFile(approvedFile,old))
    expect((yield* BoardNativeTaskMandate.inspectTaskCandidate(op,toolRequest)).tree).toBe(candidate.tree)
    // Disposable fixture-only external interference: a foreign sibling change cannot become a Task candidate.
    yield* Effect.promise(async()=>{await fs.mkdir(path.dirname(foreignFile),{recursive:true});await fs.writeFile(foreignFile,'foreign fixture bytes')})
    expect(yield* denied(BoardNativeTaskMandate.inspectTaskCandidate(op,toolRequest))).toBe(true)
    expect(yield* Effect.promise(()=>fs.readFile(foreignFile,'utf8'))).toBe('foreign fixture bytes')
    yield* Effect.promise(()=>fs.unlink(foreignFile))
    expect((yield* BoardNativeTaskMandate.inspectTaskCandidate(op,toolRequest)).tree).toBe(candidate.tree)
    const beforeCandidate=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
    const ref=BoardNative.taskCandidateRef({boardProjectID:snap.project.id,issueID:cap.issue!.id,taskID:base.taskID,mandateID:toolMandate.id,turnEventID:receipt.eventID})
    const targetGit=Effect.fnUntraced(function*(args:string[]){const x=yield* cli.run(args,{cwd:toolDirectory});return x})
    const indexPath=(yield* targetGit(['rev-parse','--path-format=absolute','--git-path','index'])).text().trim()
    const beforeIndex=yield* Effect.promise(()=>fs.readFile(indexPath))
    const loseCandidate={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='task-candidate-recorded'?Effect.die('controlled lost candidate checkpoint'):board.nativeCommandWithHost(req,actor,ports)}
    expect(yield* denied(BoardNativeTaskMandate.freezeTaskCandidate({...op,board:loseCandidate},toolRequest))).toBe(true)
    expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('turn-recorded')
    expect((yield* targetGit(['--no-replace-objects','rev-parse','--verify',ref])).text().trim()).toBe(candidate.tree)
    yield* Effect.promise(()=>fs.writeFile(approvedFile,old+'replacement candidate'))
    expect(yield* denied(BoardNativeTaskMandate.freezeTaskCandidate(op,toolRequest))).toBe(true)
    expect((yield* targetGit(['--no-replace-objects','rev-parse','--verify',ref])).text().trim()).toBe(candidate.tree)
    yield* Effect.promise(()=>fs.writeFile(approvedFile,old))
    const state=(yield* board.nativeState('PLN',cap.issue!.number))!,r=state.taskRuns![base.taskID]!
    const badAction={kind:'task-candidate-recorded' as const,taskID:base.taskID,expectedTaskRevision:r.revision,planRef:toolRequest.planRef,mandateID:r.mandateID,sessionID:toolChild.child.id,position:candidate.position,receipt:{turnEventID:'evt_forged_turn',placementEventID:toolPlacement.placement.placementEventID,baseSHA:candidate.baseSHA,tree:candidate.tree,sha256:candidate.sha256,changedPaths:candidate.changedPaths,artifactRef:ref}}
    expect(yield* denied(board.nativeCommandWithHost({project:'PLN',number:cap.issue!.number,commandID:'task-candidate-recorded-'+r.mandateID,expectedRevision:state.revision,action:badAction},authorityWriter,{verify:()=>Effect.fail(new Board.RefusedError({message:'No result'})),verifyTask:()=>Effect.succeed(badAction)}))).toBe(true)
    const frozen=yield* BoardNativeTaskMandate.freezeTaskCandidate(op,toolRequest)
    expect(frozen).toMatchObject({status:'candidate-recorded',receipt:{turnEventID:receipt.eventID,tree:candidate.tree,sha256:candidate.sha256,artifactRef:ref}})
    expect(yield* BoardNativeTaskMandate.freezeTaskCandidate(op,toolRequest)).toEqual(frozen)
    expect(yield* BoardNativeTaskMandate.verifyFrozenTaskCandidate(op,toolRequest)).toEqual(frozen)
    const journal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
    expect(journal.entries.filter(e=>e.kind==='task-candidate-recorded')).toHaveLength(1)
    expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,beforeCandidate)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'turn-recorded'},{executionReadiness:'waiting-for-closure'}]})
    expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,journal.through!)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'candidate-recorded',taskCandidate:{eventID:frozen.eventID,receipt:frozen.receipt}},{executionReadiness:'waiting-for-closure'}]})
    expect((yield* targetGit(['update-ref','--no-deref',ref,candidate.baseSHA,candidate.tree])).exitCode).toBe(0)
    expect(yield* denied(BoardNativeTaskMandate.verifyFrozenTaskCandidate(op,toolRequest))).toBe(true)
    expect(yield* denied(BoardNativeTaskMandate.freezeTaskCandidate(op,toolRequest))).toBe(true)
    expect((yield* targetGit(['update-ref','--no-deref',ref,candidate.tree,candidate.baseSHA])).exitCode).toBe(0)
    expect((yield* targetGit(['update-ref','--no-deref','-d',ref,candidate.tree])).exitCode).toBe(0)
    expect(yield* denied(BoardNativeTaskMandate.freezeTaskCandidate(op,toolRequest))).toBe(true)
    expect((yield* targetGit(['show-ref','--verify','--quiet',ref])).exitCode).toBe(1)
    // Test-only repair of known fixture ref, not a product retry or overwrite.
    expect((yield* targetGit(['update-ref','--no-deref',ref,candidate.tree,'0'.repeat(candidate.tree.length)])).exitCode).toBe(0)
    expect(yield* BoardNativeTaskMandate.verifyFrozenTaskCandidate(op,toolRequest)).toEqual(frozen)
    expect(yield* Effect.promise(()=>fs.readFile(indexPath))).toEqual(beforeIndex)
    expect(toolCalls).toBe(2);expect((yield* relay.currentStep(toolChild.bound.token,toolChild.bound.binding,toolDirectory)).ledgerSeq).toBe(-1)
    const beforeReview=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
    const reviewRequest={...toolRequest,reviewModel},reviewOp={...op,sessions,models}
    const lead=SessionV2.ID.make(BoardNative.taskReviewSessionID(frozen.eventID,reviewModel))
    const beforeLucy=(yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='lucy').length
    const rawCreate={id:lead,parentID:authority,agent:AgentV2.ID.make('lucy'),model:reviewModel,location:(yield* store.get(authority))!.location}
    expect(yield* denied(sessions.create(rawCreate,{inheritParentPlacement:true}))).toBe(true)
    expect(yield* denied(sessions.create(rawCreate,{inheritParentPlacement:true,beforeCommit:Effect.void}))).toBe(true)
    const lostReview={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='task-review-bind'?Effect.die('controlled lost Task reviewer binding'):board.nativeCommandWithHost(req,actor,ports)}
    expect(yield* denied(BoardNativeTaskMandate.prepareTaskReview({...reviewOp,board:lostReview},reviewRequest))).toBe(true)
    expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('candidate-recorded')
    expect((yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='lucy')).toHaveLength(beforeLucy+1)
    const leadScope={boardProjectID:snap.project.id,issueID:cap.issue!.id,taskID:base.taskID,mandateID:toolRequest.mandateID,candidateEventID:frozen.eventID}
    const pinned=yield* BoardReviewSession.taskLeadReservation(db,leadScope)
    if(!pinned)return yield* Effect.die('Original Task review lead reservation missing')
    expect(pinned.data.sessionID).toBe(lead);expect(pinned.data.model).toEqual(reviewModel)
    const alt=SessionV2.ID.make(BoardNative.taskReviewSessionID(frozen.eventID,model))
    const deniedAlternate=yield* Effect.exit(BoardReviewSession.reserve(db,events,{...pinned.data,sessionID:alt,leadSessionID:alt,model}))
    expect(Exit.isFailure(deniedAlternate)).toBe(true)
    if(Exit.isFailure(deniedAlternate))expect(String(deniedAlternate.cause)).toContain('BOARD_TASK_REVIEW_LEAD_ALREADY_RESERVED')
    expect(yield* store.get(alt)).toBeUndefined();expect(yield* BoardReviewSession.taskLeadReservation(db,leadScope)).toEqual(pinned)
    expect(yield* denied(BoardNativeTaskMandate.prepareTaskReview(reviewOp,{...reviewRequest,reviewModel:model}))).toBe(true)
    expect((yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='lucy')).toHaveLength(beforeLucy+1)
    const oldPolicy=yield* models.get(authority),backendOnly={mode:'allowlist' as const,models:[{providerID:model.providerID,id:model.id}]};let narrowed=0
    const raceReviewBoard={...board,nativeCommandWithHost:(cmd:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>cmd.action.kind==='task-review-bind'?board.nativeCommandWithHost(cmd,actor,{...ports,verifyTask:(req,a,state)=>ports.verifyTask!(req,a,state).pipe(Effect.tap(()=>models.set(authority,backendOnly).pipe(Effect.tap(()=>Effect.sync(()=>{narrowed++})),Effect.orDie))) }):board.nativeCommandWithHost(cmd,actor,ports)}
    expect(yield* denied(BoardNativeTaskMandate.prepareTaskReview({...reviewOp,board:raceReviewBoard},reviewRequest))).toBe(true)
    expect(narrowed).toBe(1);expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('candidate-recorded');expect(yield* BoardReviewSession.taskLeadReservation(db,leadScope)).toEqual(pinned)
    yield* models.set(authority,oldPolicy)
    const review=yield* BoardNativeTaskMandate.prepareTaskReview(reviewOp,reviewRequest)
    expect(review).toMatchObject({status:'review-bound',reviewerSessionID:lead,candidateEventID:frozen.eventID,model:reviewModel})
    expect(yield* BoardNativeTaskMandate.prepareTaskReview(reviewOp,reviewRequest)).toEqual(review)
    const reviewer=yield* store.get(lead)
    expect(reviewer?.location.directory).toBe(directory);expect(reviewer?.agent).toBe('lucy');expect(reviewer?.parentID).toBe(authority)
    expect((yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='lucy')).toHaveLength(beforeLucy+1)
    expect(yield* denied(BoardNativeTaskMandate.prepareTaskReview(reviewOp,{...reviewRequest,reviewModel:model}))).toBe(true)
    expect(yield* denied(sessions.prompt({sessionID:lead,prompt:{text:'forged raw review'},delivery:'queue',resume:false}))).toBe(true)
    expect(yield* denied(sessions.resume(lead))).toBe(true);expect(yield* denied(sessions.switchModel({sessionID:lead,model}))).toBe(true);expect(yield* denied(sessions.setPermission({sessionID:lead,permission:[]}))).toBe(true)
    const turnKey='fixture-raw-task-review',promptID=BoardReviewSession.promptID(lead,turnKey),rawPrompt={text:'exact authorized but host stage unavailable'}
    yield* BoardReviewSession.authorize(db,events,{sessionID:lead,promptID,turnKey,prompt:Prompt.make(rawPrompt),finish:false})
    expect(yield* denied(sessions.prompt({id:promptID,sessionID:lead,prompt:rawPrompt,delivery:'queue',resume:false},{beforeCommit:Effect.void,beforeReconcile:Effect.void}))).toBe(true)
    expect(yield* sessions.context(lead)).toHaveLength(0);expect(yield* SessionInput.find(db,promptID)).toBeUndefined()
    const reviewJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
    expect(reviewJournal.entries.filter(e=>e.kind==='task-review-bind')).toHaveLength(1)
    expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,beforeReview)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'candidate-recorded'},{executionReadiness:'waiting-for-closure'}]})
    expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,reviewJournal.through!)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'review-bound',taskReview:{eventID:review.eventID,candidateEventID:frozen.eventID,reviewerSessionID:lead,model:reviewModel}},{executionReadiness:'waiting-for-closure'}]})
    yield* Effect.promise(()=>fs.writeFile(approvedFile,old+'review candidate drift'))
    yield* Effect.scoped(Effect.gen(function*(){
     const scratch=yield* ReviewScratch.create({worktree:toolDirectory,revision:frozen.receipt.tree})
     expect(scratch.revision).toBe(frozen.receipt.tree);expect(ReviewScratch.pristine(scratch,frozen.receipt.tree)).toBe(true)
     const reviewed=path.join(scratch.root,'src/schema/contract.txt')
     expect(yield* Effect.promise(()=>fs.readFile(reviewed,'utf8'))).toBe(old)
     if(process.platform!=='win32')expect((yield* Effect.promise(()=>fs.lstat(reviewed))).mode&0o777).toBe(0o644)
    })).pipe(Effect.provideService(AppProcess.Service,processes))
    expect(yield* denied(BoardNativeTaskMandate.prepareTaskReview(reviewOp,reviewRequest))).toBe(true)
    expect(yield* denied(BoardNativeTaskMandate.verifyFrozenTaskCandidate(op,toolRequest))).toBe(true)
    yield* Effect.promise(()=>fs.writeFile(approvedFile,old))
    expect(yield* BoardNativeTaskMandate.verifyFrozenTaskCandidate(op,toolRequest)).toEqual(frozen)
    expect(yield* BoardNativeTaskMandate.prepareTaskReview(reviewOp,reviewRequest)).toEqual(review)
    // Fixture-only reserved lens, independent of the lead's future real review round.
    const lens=SessionV2.ID.make(BoardNative.taskReviewFanoutID(lead,'fixture-stage-only'))
    const taskScope={taskID:base.taskID,mandateID:toolMandate.id,definitionHash:recorded!.definitionHash,candidateEventID:frozen.eventID}
    const lensScope={sessionID:lens,leadSessionID:lead,parentSessionID:lead,authoritySessionID:authority,projectID:coreProjectID,boardProjectID:snap.project.id,issueID:cap.issue!.id,dispatchEventID:frozen.eventID,validationRecordID:newValidation.id,candidateRef:frozen.receipt.artifactRef,stage:'code' as const,model:reviewModel,task:taskScope}
    yield* BoardReviewSession.reserve(db,events,lensScope)
    const physical=BoardNativeTaskMandate.verifyFrozenTaskCandidate(op,toolRequest).pipe(Effect.asVoid,Effect.mapError(e=>new RelayWorkflowBinding.Held({reason:'BOARD_TASK_REVIEW_ARTIFACT',detail:e.message})))
    const lensSession=yield* sessions.create({id:lens,parentID:lead,agent:AgentV2.ID.make('lucy'),model:reviewModel,location:reviewer!.location},{inheritParentPlacement:true,beforeCommit:physical.pipe(Effect.orDie)})
    expect(lensSession.parentID).toBe(lead);expect(lensSession.location.directory).toBe(directory)
    const lensKey='fixture-stage',lensPromptID=BoardReviewSession.promptID(lens,lensKey),lensPrompt=Prompt.make({text:'Inspect this exact frozen Task candidate; fixture staging only'})
    yield* BoardReviewSession.authorize(db,events,{sessionID:lens,promptID:lensPromptID,turnKey:lensKey,prompt:lensPrompt,finish:false})
    const stageOptions=yield* BoardReviewSession.authorizeTaskStage(db,lens,lensPromptID,physical)
    const lensInput={id:lensPromptID,sessionID:lens,prompt:{text:lensPrompt.text},delivery:'queue' as const,resume:false}
    expect(yield* denied(sessions.prompt(lensInput,{...stageOptions}))).toBe(true)
    expect(yield* denied(sessions.prompt({...lensInput,prompt:{text:'changed fixture'}},stageOptions))).toBe(true)
    expect(yield* denied(sessions.prompt({...lensInput,resume:true},stageOptions))).toBe(true)
    const stagedLens=yield* sessions.prompt(lensInput,stageOptions)
    expect(stagedLens.id).toBe(lensPromptID);expect((yield* sessions.prompt(lensInput,stageOptions)).id).toBe(lensPromptID)
    const lensRow=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id,lensPromptID)).get().pipe(Effect.orDie)
    expect(lensRow).toMatchObject({session_id:lens,promoted_seq:null,wake_requested:false,prompt_context:null})
    expect(yield* denied(BoardReviewSession.checkInbox(db,lens))).toBe(true)
    expect(yield* denied(BoardReviewSession.withTurn(db,lens,lensPromptID,Effect.void))).toBe(true)
    yield* BoardReviewSession.withTurn(db,lens,lensPromptID,Effect.gen(function*(){
      expect((yield* BoardReviewSession.checkInbox(db,lens))?.turn.promptID).toBe(lensPromptID)
      expect(yield* denied(BoardReviewSession.checkTaskTransport(db,lens))).toBe(true)
    }),physical)
    yield* board.hold('PLN',cap.issue!.number,{hold:true});expect(yield* denied(BoardReviewSession.withTurn(db,lens,lensPromptID,Effect.void,physical))).toBe(true);yield* board.hold('PLN',cap.issue!.number,{hold:false})
    yield* Effect.promise(()=>fs.writeFile(approvedFile,old+'stage drift'));expect(yield* denied(BoardReviewSession.withTurn(db,lens,lensPromptID,Effect.void,physical))).toBe(true);yield* Effect.promise(()=>fs.writeFile(approvedFile,old))
    expect(yield* sessions.context(lens)).toHaveLength(0);expect((yield* SessionInput.find(db,lensPromptID))?.promotedSeq).toBeUndefined()
    // Real native Lucy runner with scripted provider and explicit controlled analyzer only.
    yield* db.update(BoardProjectTable).set({review_tier:'quick'}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
    const reviewLead=yield* store.get(lead);if(!reviewLead)return yield* Effect.die('Native Lucy lead missing')
    expect(yield* denied(BoardNativeTaskMandate.recordRetainedTaskReview(reviewOp,toolRequest))).toBe(true)
    let nativeCalls=0,analyzes=0,recordReturned=0
    const emit=(id:string,name:string,input:Record<string,unknown>)=>Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.toolCall({id,name,input}),LLMEvent.stepFinish({index:0,reason:'tool-calls'}),LLMEvent.finish({reason:'tool-calls'})])
    yield* withTaskRunner({...runInput,child:reviewLead,commonDirectory:toolReserved.reservation.boardOrigin.placement!.commonDirectory},req=>Stream.unwrap(Effect.sync(()=>{
     nativeCalls++;expect(req.model.id).toBe(reviewModel.id);expect(req.model.provider).toBe(reviewModel.providerID);expect(req.tools.every(t=>['code_locate','code_query','code_search','review_history','review_analyze','review_probe','maestro_record_review','skill','discover_tools'].includes(t.name))).toBe(true)
     const results=req.messages.flatMap(m=>m.role==='tool'?m.content:[]).filter(p=>p.type==='tool-result'),done=results.find(t=>t.id==='task-lucy-record')
     if(done){expect(done.result.type).not.toBe('error');expect(JSON.stringify(done.result)).toContain('APPROVE');recordReturned++;return taskAnswer('Native Task review receipt recorded.')}
     const brief=req.messages.filter(m=>m.role==='user').at(-1)?.content.flatMap(p=>p.type==='text'?[p.text]:[]).join('\n')??''
     if(brief.includes('Stage: entry.'))return taskAnswer(eligibleEntry())
     if(!brief.includes('artifact JSON:')||brief.includes('entry stage returned no eligible record'))throw Error('Unexpected native Task review stage: '+brief.slice(0,240))
     expect(brief).toContain('Specify CSV schema');expect(brief).toContain('Schema reviewed.');expect(brief).toContain('Task decomposition (host-bound)')
     const artifact=JSON.parse(line(brief,'artifact JSON: ')!);expect(artifact).toEqual({baseSHA:frozen.receipt.baseSHA,headSHA:frozen.receipt.tree,changedPaths:frozen.receipt.changedPaths,sha256:frozen.receipt.sha256,worktree:toolDirectory})
     const marker=brief.indexOf(HOST_FACTS);if(marker<0)throw Error('Native host checks absent');expect(JSON.parse(brief.slice(marker+HOST_FACTS.length).split('\n')[0]).blockers).toEqual([])
     if(!req.tools.some(t=>t.name===MaestroReviewTools.names.review)){if(req.tools.some(t=>t.name==='discover_tools')&&!results.some(t=>t.id==='task-lucy-discover'))return emit('task-lucy-discover','discover_tools',{path:MaestroReviewTools.names.review});throw Error('Actual native finish record tool not advertised')}
     const outcomes=brief.indexOf(HOST_OUTCOMES);if(outcomes<0)throw Error('Host outcomes absent')
     return emit('task-lucy-record',MaestroReviewTools.names.review,{validationRecordID:newValidation.id,workCard:newValidation.workCard,stage:'code',verdict:'APPROVE',findings:[],reviewMethodVersion:line(brief,'reviewMethodVersion: '),routingDigest:line(brief,'routingDigest: '),catalogDigest:line(brief,'catalogDigest: '),items:JSON.parse(brief.slice(outcomes+HOST_OUTCOMES.length).split('\n')[0]),artifact,checks:JSON.parse(line(brief,'checks JSON: ')!)})
    })),(runner,execution,ports)=>Effect.scoped(Effect.gen(function*(){
     if(!ports)return yield* Effect.die('Native Lucy fixture ports absent')
     const runtime=MaestroReviewTools.runtime({services:{...full,atlas:{...full.atlas,skills:{...skills,list:()=>Effect.succeed(reviewSkills())}}},sessions:Option.some(sessions),execution:Option.some(execution),database,gate:ports.gate,permission:ports.permission,processes:ports.processes,analyze:step=>Effect.sync(()=>{analyzes++;expect(step.worktree).toBe(toolDirectory);expect(step.base).toBe(frozen.receipt.baseSHA);expect(step.head).toBe(frozen.receipt.tree);return {checks:step.packs.map(p=>({id:p.id,pack:p.id,lane:p.lane,version:'fixture-controlled-native-task-review',status:'pass' as const,workspaceExecuted:false})),items:{},retained:{uri:'fixture:controlled-native-task-review',total:0,unread:{}}}})})
     yield* ports.tools.register(TaskGovernance.frontierTools(runtime.toolset)).pipe(Effect.orDie)
     const taskReviewSvc={...reviewOp,review:runtime,reviewHost:{sessions,execution}}
     const taskReview=yield* BoardNativeTaskMandate.reviewTaskCandidate(taskReviewSvc,reviewRequest)
     expect(taskReview.status).toBe('review-receipt-recorded-not-graded')
     if(taskReview.status!=='review-receipt-recorded-not-graded')return yield* Effect.die('Expected actual scripted native Task receipt')
     expect(taskReview.verdict).toBe('APPROVE');expect(taskReview.reviewerSessionID).toBe(lead);expect(taskReview.candidateEventID).toBe(frozen.eventID);expect(nativeCalls).toBeGreaterThanOrEqual(3);expect(analyzes).toBeGreaterThan(0);expect(recordReturned).toBe(1)
     const taskReceipt=yield* MaestroReviewRecords.readTaskReview(db,taskReview.receiptID)
     expect(taskReceipt).toMatchObject({stage:'code',verdict:'APPROVE',artifact:{worktree:toolDirectory,baseSHA:frozen.receipt.baseSHA,headSHA:frozen.receipt.tree,sha256:frozen.receipt.sha256,changedPaths:frozen.receipt.changedPaths},taskOrigin:{task:taskScope,reviewerSessionID:lead,dispatchEventID:frozen.eventID,bindEventID:review.eventID,reviewSettings:{tier:'quick',acceptedUnavailable:[]}}})
     if(!taskReceipt)return yield* Effect.die('Exact native Task receipt absent')
     const o=taskReceipt.taskOrigin,admitted=yield* SessionInput.find(db,SessionMessage.ID.make(o.promptID));expect(admitted?.promotedSeq).toBeDefined();expect(admitted?.delivery).toBe('queue')
     const turns=yield* BoardReviewSession.recordedTurn(db,lead,o.promptID);expect(turns.reservation.task).toEqual(taskScope);expect(turns.turn.finish).toBe(true)
     const msgs=(yield* store.entries(lead)).map(x=>x.message),final=TaskTool.completedReply(msgs,SessionMessage.ID.make(o.promptID));if(!final)return yield* Effect.die('Native final reply absent');expect(final.agent).toBe('lucy');expect(final.model).toEqual(reviewModel);expect(final.finish).toBe('stop');expect(final.id).not.toBe(o.assistantMessageID)
     const rows=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.aggregate_id,lead)).orderBy(EventV2.EventTable.seq).all().pipe(Effect.orDie)
     const eventsFor=(def:{type:string;durable?:{version:number}},assistant?:string,call?:string)=>rows.filter(e=>e.type===EventV2.versionedType(def.type,def.durable!.version)&&(assistant===undefined||(e.data as {assistantMessageID?:string}).assistantMessageID===assistant)&&(call===undefined||(e.data as {callID?:string}).callID===call))
     const a=eventsFor(SessionEvent.PromptAdmitted).find(e=>e.seq===admitted!.admittedSeq),p=eventsFor(SessionEvent.Prompted).find(e=>e.seq===admitted!.promotedSeq);expect(a).toBeDefined();expect(p).toBeDefined()
     const starts=eventsFor(SessionEvent.Step.Started,o.assistantMessageID),ends=eventsFor(SessionEvent.Step.Ended,o.assistantMessageID),called=eventsFor(SessionEvent.Tool.Called,o.assistantMessageID,o.toolCallID),success=eventsFor(SessionEvent.Tool.Success,o.assistantMessageID,o.toolCallID)
     expect([starts.length,ends.length,called.length,success.length]).toEqual([1,1,1,1]);expect(eventsFor(SessionEvent.Step.Failed,o.assistantMessageID)).toHaveLength(0);expect(eventsFor(SessionEvent.Tool.Failed,o.assistantMessageID,o.toolCallID)).toHaveLength(0);expect(starts[0]!.seq).toBeGreaterThan(p!.seq);expect(called[0]!.seq).toBeGreaterThan(starts[0]!.seq);expect(success[0]!.seq).toBeGreaterThan(called[0]!.seq);expect(ends[0]!.seq).toBeGreaterThan(success[0]!.seq)
     expect(Schema.decodeUnknownSync(SessionEvent.Step.Started.data)(starts[0]!.data)).toMatchObject({sessionID:lead,agent:'lucy',model:reviewModel,assistantMessageID:o.assistantMessageID});expect(Schema.decodeUnknownSync(SessionEvent.Tool.Called.data)(called[0]!.data)).toMatchObject({tool:MaestroReviewTools.names.review,callID:o.toolCallID,provider:{executed:false}})
     const actual=Schema.decodeUnknownSync(SessionEvent.Tool.Success.data)(success[0]!.data);expect(actual.provider.executed).toBe(false);expect(actual.structured).toMatchObject({schema:'maestro-review-result-v1',reviewReceiptID:taskReceipt.id,childSessionID:lead,verdict:'APPROVE',findings:taskReceipt.findings})
     const finalStarts=eventsFor(SessionEvent.Step.Started,final.id),finalEnds=eventsFor(SessionEvent.Step.Ended,final.id);expect([finalStarts.length,finalEnds.length]).toEqual([1,1]);expect(finalStarts[0]!.seq).toBeGreaterThan(ends[0]!.seq);expect(eventsFor(SessionEvent.Step.Failed,final.id)).toHaveLength(0);expect(Schema.decodeUnknownSync(SessionEvent.Step.Ended.data)(finalEnds[0]!.data).finish).toBe('stop')
     const tool=yield* db.select().from(SessionExecutionToolTable).where(and(eq(SessionExecutionToolTable.assistant_message_id,SessionMessage.ID.make(o.assistantMessageID)),eq(SessionExecutionToolTable.call_id,o.toolCallID))).all().pipe(Effect.orDie);expect(tool).toHaveLength(1);expect(tool[0]).toMatchObject({name:MaestroReviewTools.names.review,executor:'orchestra',source:'runtime',outcome:'succeeded'})
     const attempts=yield* db.select().from(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.session_id,lead)).all().pipe(Effect.orDie),nativeAttempts=attempts.filter(a=>a.dispatched_at!==null);expect(nativeAttempts).toHaveLength(eventsFor(SessionEvent.Step.Started).length);expect(nativeAttempts.every(a=>a.phase==='settled'&&a.reason===null&&!a.terminal&&a.finished_at!==null)).toBe(true);expect(nativeAttempts.find(a=>a.id===tool[0]!.attempt_id)).toBeDefined();expect(attempts.some(a=>a.phase==='held'||a.phase==='dispatching')).toBe(false)
     const proof=yield* BoardNative.taskReviewNativeProof(db,taskReceipt.id)
     expect(proof).toMatchObject({promptID:o.promptID,admittedSeq:admitted!.admittedSeq,promotedSeq:admitted!.promotedSeq,assistantMessageID:o.assistantMessageID,toolCallID:o.toolCallID,stepStartedEventID:starts[0]!.id,stepEndedEventID:ends[0]!.id,calledEventID:called[0]!.id,successEventID:success[0]!.id,executionAttemptID:tool[0]!.attempt_id,finalReplyID:final.id,finalStepStartedEventID:finalStarts[0]!.id,finalStepEndedEventID:finalEnds[0]!.id})
     // Deliberate test-only evidence corruption: never accept projected approval without actual native settlement.
     yield* db.update(EventV2.EventTable).set({data:{...success[0]!.data,structured:{...actual.structured,reviewReceiptID:'forged-receipt'}}}).where(eq(EventV2.EventTable.id,success[0]!.id)).run().pipe(Effect.orDie)
     expect(yield* denied(BoardNative.taskReviewNativeProof(db,taskReceipt.id))).toBe(true)
     yield* db.update(EventV2.EventTable).set({data:success[0]!.data}).where(eq(EventV2.EventTable.id,success[0]!.id)).run().pipe(Effect.orDie)
     yield* db.update(SessionExecutionToolTable).set({source:'operator'}).where(and(eq(SessionExecutionToolTable.attempt_id,tool[0]!.attempt_id),eq(SessionExecutionToolTable.call_id,o.toolCallID))).run().pipe(Effect.orDie)
     expect(yield* denied(BoardNative.taskReviewNativeProof(db,taskReceipt.id))).toBe(true)
     yield* db.update(SessionExecutionToolTable).set({source:'runtime'}).where(and(eq(SessionExecutionToolTable.attempt_id,tool[0]!.attempt_id),eq(SessionExecutionToolTable.call_id,o.toolCallID))).run().pipe(Effect.orDie)
     expect(yield* BoardNative.taskReviewNativeProof(db,taskReceipt.id)).toEqual(proof)
     expect(yield* WorkflowReviewV2.receipt(db,authority,newValidation.id,frozen.receipt.tree)).toBeUndefined()
     expect((yield* MaestroReviewRecords.findReview({db},authority,newValidation.id))?.id).toBe(approved.receiptID)
     const beforeReplay=nativeCalls,beforeAnalyzerReplay=analyzes
     const original=yield* GovernanceRecordsV2.row(db,taskReceipt.id);if(!original)return yield* Effect.die('Private receipt event absent')
     yield* db.update(EventV2.EventTable).set({data:{...original.data,artifact:{...taskReceipt.artifact,sha256:'0'.repeat(64)}}}).where(eq(EventV2.EventTable.id,original.id)).run().pipe(Effect.orDie)
     expect(yield* denied(BoardNativeTaskMandate.reviewTaskCandidate(taskReviewSvc,reviewRequest))).toBe(true);expect(nativeCalls).toBe(beforeReplay);expect(analyzes).toBe(beforeAnalyzerReplay)
     yield* db.update(EventV2.EventTable).set({data:original.data}).where(eq(EventV2.EventTable.id,original.id)).run().pipe(Effect.orDie)

     expect(yield* BoardNativeTaskMandate.reviewTaskCandidate(taskReviewSvc,reviewRequest)).toEqual(taskReview);expect(nativeCalls).toBe(beforeReplay);expect(analyzes).toBe(beforeAnalyzerReplay)
     yield* db.update(BoardProjectTable).set({review_tier:'quick',review_accepted_unavailable:['unexpected-new-policy']}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
     expect(yield* denied(BoardNativeTaskMandate.reviewTaskCandidate(taskReviewSvc,reviewRequest))).toBe(true);expect(nativeCalls).toBe(beforeReplay)
     yield* db.update(BoardProjectTable).set({review_accepted_unavailable:null}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
     expect(yield* BoardNativeTaskMandate.reviewTaskCandidate(taskReviewSvc,reviewRequest)).toEqual(taskReview)
     expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('review-bound')
     expect((yield* relay.currentStep(toolChild.bound.token,toolChild.bound.binding,toolDirectory)).ledgerSeq).toBe(-1)
     const recordRequest={...toolRequest,reviewReceiptID:taskReceipt.id}
     const beforeVerdict=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
     const originalPrefix=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,beforeVerdict)
     expect(originalPrefix).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'review-bound'},{executionReadiness:'waiting-for-closure'}]})
     const forgedBoard={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>{
      if(req.action.kind!=='task-review-recorded')return board.nativeCommandWithHost(req,actor,ports)
      const forged={...req.action,receipt:{...req.action.receipt,successEventID:'forged-native-success'}}
      return board.nativeCommandWithHost({...req,action:forged},actor,{...ports,verifyTask:()=>Effect.succeed(forged)})
     }}
     expect(yield* denied(BoardNativeTaskMandate.recordTaskReview({...reviewOp,board:forgedBoard},recordRequest))).toBe(true)
     expect((yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through).toBe(beforeVerdict)
     const lostBoard={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='task-review-recorded'?Effect.die('controlled lost Board review seal'):board.nativeCommandWithHost(req,actor,ports)}
     expect(yield* denied(BoardNativeTaskMandate.recordRetainedTaskReview({...reviewOp,board:lostBoard},toolRequest))).toBe(true)
     expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('review-bound')
     const recordedReview=yield* BoardNativeTaskMandate.recordRetainedTaskReview(reviewOp,toolRequest)
     expect(yield* BoardNativeTaskMandate.recordRetainedTaskReview(reviewOp,toolRequest)).toEqual(recordedReview)
     expect(recordedReview).toMatchObject({status:'review-recorded-ungraded',receiptID:taskReceipt.id,verdict:'APPROVE'})
     expect(yield* BoardNativeTaskMandate.recordTaskReview(reviewOp,recordRequest)).toEqual(recordedReview)
     const recordedJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
     expect(recordedJournal.entries.filter(e=>e.kind==='task-review-recorded')).toMatchObject([{id:recordedReview.eventID,receiptRef:taskReceipt.id,taskID:base.taskID,from:'backend',to:'backend'}])
     expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('review-recorded')
     const recordedPlan=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,recordedJournal.through!)
     expect(recordedPlan).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'review-recorded',taskReviewResult:{eventID:recordedReview.eventID,reviewReceiptID:taskReceipt.id,verdict:'APPROVE',receipt:proof}},{executionReadiness:'waiting-for-closure'}]})
     expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,beforeVerdict)).toEqual(originalPrefix)
     expect(yield* denied(BoardNativeTaskMandate.reviewTaskCandidate(taskReviewSvc,reviewRequest))).toBe(true)
     expect(yield* denied(BoardNativeTaskMandate.freezeTaskCandidate(op,toolRequest))).toBe(true)
     yield* db.update(BoardProjectTable).set({review_accepted_unavailable:['future-review-policy']}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
     expect(yield* denied(BoardNativeTaskMandate.recordTaskReview(reviewOp,recordRequest))).toBe(true)
     expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,recordedJournal.through!)).toEqual(recordedPlan)
     yield* db.update(BoardProjectTable).set({review_accepted_unavailable:null}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
     expect(yield* BoardNativeTaskMandate.recordTaskReview(reviewOp,recordRequest)).toEqual(recordedReview)
     expect(nativeCalls).toBe(beforeReplay);expect(analyzes).toBe(beforeAnalyzerReplay)
     expect((yield* relay.currentStep(toolChild.bound.token,toolChild.bound.binding,toolDirectory)).ledgerSeq).toBe(-1)
     if(!policyDrift&&process.env.ORCHESTRA_LOCAL_TESTS==='1'&&process.env.BOARD_NATIVE_TASK_REVIEW_FIXTURE_DB){
      const snapshotPath=process.env.BOARD_NATIVE_TASK_REVIEW_FIXTURE_DB
      if(!path.isAbsolute(snapshotPath))return yield* Effect.die('Task review fixture path must be absolute')
      yield* db.run(sql`VACUUM INTO ${snapshotPath}`).pipe(Effect.orDie)
     }

     // Native signed boundary is real; unavailable mandatory sandbox must refuse before grade.
     let packageTransports=0,deterministicCommands=0,transitions=0
     const taskTransition=(input:RelayWorkflowTransition.Input)=>Effect.gen(function*(){
      const profile=yield* ToolSafety.RuntimeProfile,native=yield* ToolSafety.NativeContext,gradeCapability=yield* BoardTaskWorkflowMandate.GradeCapability
      expect(gradeCapability).toBeDefined()
      expect(profile).toMatchObject({requireSandbox:true,writeRoots:[],sandbox:{enabled:true,readRoots:[toolDirectory],readyPinned:true,unconfinedFallback:false}})
      expect(native?.directory).toBe(toolDirectory)
      transitions++
      return yield* Effect.promise(()=>run(env,Effect.result(Effect.gen(function*(){
       const context=yield* Effect.context<Requirements>()
       const evaluator:RelayWorkflowTransition.Evaluator={evaluate:(plain,boundary)=>RelayWorkflowEvaluator.native.evaluate({...plain,binding:input.binding,settlement:input.settlement},boundary).pipe(Effect.provide(context),Effect.provideService(BoardTaskWorkflowMandate.GradeCapability,gradeCapability),Effect.provideService(GateShell.Service,{run:()=>Effect.sync(()=>{deterministicCommands++}).pipe(Effect.andThen(Effect.die('Native Task preflight should stop before deterministic commands')))})),reconcile:(pending,checkpoint)=>RelayWorkflowEvaluator.native.reconcile(pending,checkpoint).pipe(Effect.provide(context))}
       return yield* RelayWorkflowTransition.transition(input).pipe(Effect.provideService(RelayWorkflowTransition.NativeEvaluator,evaluator),Effect.provideService(ToolSafety.RuntimeProfile,profile),Effect.provideService(ToolSafety.NativeContext,native),Effect.provideService(BoardTaskWorkflowMandate.GradeCapability,gradeCapability))
      })),{key:'board-task-arm-fixture'})).pipe(Effect.flatMap(r=>r._tag==='Success'?Effect.succeed(r.success):Effect.fail(r.failure)),Effect.mapError(e=>e instanceof RelayWorkflowBinding.Held?e:new RelayWorkflowBinding.Held({reason:'WORKFLOW_ARM_STATE_ACQUISITION'})))
     })
     const gradeRelay={...relay,transition:taskTransition,settledReceipt:(x:Parameters<typeof RelayWorkflowEvaluator.settledReceipt>[0])=>arm(RelayWorkflowEvaluator.settledReceipt(x))}
     const observedProcesses={...processes,run:(command:Parameters<AppProcess.Interface['run']>[0],options?:Parameters<AppProcess.Interface['run']>[1])=>Effect.sync(()=>{packageTransports++}).pipe(Effect.andThen(processes.run(command,options)))}
     const gradeServices={...reviewOp,execution:op.execution,relay:gradeRelay,publication:port,permission:{evaluate:()=>Effect.succeed('allow' as const)},processes:observedProcesses}
const noGradePorts={...reviewOp,execution:{exclusive:op.execution.exclusive},relay:{holder:gradeRelay.holder,currentStep:gradeRelay.currentStep,settledReceipt:gradeRelay.settledReceipt},publication:port}
const gradeReconcileInput={projectID:snap.project.id,taskID:base.taskID,reviewEventID:recordedReview.eventID,expectedTaskRevision:(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![base.taskID]!.revision}
const gradeReconcilePorts={...noGradePorts,publication:()=>Effect.succeed(port),withChild:((dir,use)=>Effect.gen(function*(){expect(dir).toBe(toolDirectory);return yield* use({create:()=>Effect.die('Read-only grade must not arm'),holder:gradeRelay.holder,currentStep:gradeRelay.currentStep,settledReceipt:gradeRelay.settledReceipt})})) satisfies BoardNativeTaskPreparation.Ports['withChild']}
const reconcileGrade=(i=gradeReconcileInput)=>BoardNativeTaskPreparation.reconcileGrade(gradeReconcilePorts,coreProjectID,cap.issue!.id,i)
expect(yield* denied(reconcileGrade())).toBe(true)
expect(yield* denied(reconcileGrade({...gradeReconcileInput,reviewEventID:review.eventID}))).toBe(true)
expect(yield* denied(reconcileGrade({...gradeReconcileInput,expectedTaskRevision:gradeReconcileInput.expectedTaskRevision+1}))).toBe(true)
expect(yield* denied(reconcileGrade({...gradeReconcileInput,taskID:dependent!.id}))).toBe(true)
expect([transitions,packageTransports,deterministicCommands]).toEqual([0,0,0])
     const beforeGrade=yield* relay.currentStep(toolChild.bound.token,toolChild.bound.binding,toolDirectory)
     const result=yield* Effect.exit(BoardNativeTaskMandate.gradeTaskReview(gradeServices,recordRequest))
     expect(Exit.isFailure(result)).toBe(true)
     console.log('Actual Task grade preflight result:',Exit.isFailure(result)?String(result.cause):result.value)
     expect(transitions).toBe(1);expect(packageTransports).toBe(0);expect(deterministicCommands).toBe(0)
     expect(yield* relay.currentStep(toolChild.bound.token,toolChild.bound.binding,toolDirectory)).toEqual(beforeGrade)
     expect(beforeGrade.ledgerSeq).toBe(-1);expect(beforeGrade.attempt).toBe(0);expect(beforeGrade.pending).toBeUndefined()
     expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('review-recorded')
     if(!Exit.isFailure(result))return yield* Effect.die('Actual native sandbox unexpectedly ran')
     expect(String(result.cause)).toContain('sandbox')
     expect(yield* denied(BoardNativeTaskMandate.recordTaskGrade(noGradePorts,recordRequest))).toBe(true)
     expect([transitions,packageTransports,deterministicCommands]).toEqual([1,0,0])

     // Synthetic controlled CHECK RESULTS in a disposable fixture only; no real test/shell is executed outside the sandbox.
     const recordedRun=(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![base.taskID]!
     const settlement=recordedRun.reviewResult!.settlement
     const exactMaterialized=yield* RelayWorkflowBinding.revalidate(port,toolChild.bound.binding.definition)
     expect(exactMaterialized.sprint.work_packages).toHaveLength(1)
     expect(exactMaterialized.sprint.work_packages[0]!.checklist?.filter(x=>!x.host_check).map(x=>x.cmd)).toEqual(['true'])
     let controlledPrepared=0,controlledCommands=0,controlledPackage=0,controlledCold=0
     const fixtureInput:RelayWorkflowTransition.Input={token:toolChild.bound.token,binding:toolChild.bound.binding,settlement,agentID:toolChild.bound.executionSessionID,
      revalidate:()=>Effect.gen(function*(){yield* BoardTaskWorkflowMandate.current(db,toolChild.bound);expect(yield* BoardNativeTaskMandate.verifyFrozenTaskCandidate(reviewOp,toolRequest)).toEqual(frozen);expect(yield* BoardNative.taskReviewNativeProof(db,taskReceipt.id)).toEqual(proof);expect((yield* RelayWorkflowBinding.revalidate(port,toolChild.bound.binding.definition)).definition).toEqual(exactMaterialized.definition)}).pipe(Effect.mapError(e=>e instanceof RelayWorkflowBinding.Held?e:new RelayWorkflowBinding.Held({reason:'CONTROLLED_FIXTURE_REVALIDATION'}))),
      prepare:()=>Effect.sync(()=>{controlledPrepared++}),
      hostChecks:new Map([
       ['package-verification',WorkflowSettlementV2.adapt(Effect.sync(()=>{controlledPackage++;return {status:'pass' as const,exitCode:0}}),{projectID:coreProjectID,sessionID:authority},'controlled-test-fixture-package-verification')],
       ['cold-review',WorkflowSettlementV2.adapt(BoardNative.taskReviewNativeProof(db,taskReceipt.id).pipe(Effect.tap(p=>Effect.sync(()=>{expect(p).toEqual(proof);controlledCold++})),Effect.as({status:'pass' as const,exitCode:0})),{projectID:coreProjectID,sessionID:authority},taskReceipt.id)]
      ])}
     const rawGrade=yield* Effect.promise(()=>run(env,Effect.result(RelayWorkflowTransition.transition(fixtureInput)),{key:'board-task-arm-fixture'}))
     expect(rawGrade._tag).toBe('Failure')
     const copiedGrade=yield* Effect.promise(()=>run(env,Effect.result(RelayWorkflowTransition.transition(fixtureInput).pipe(Effect.provideService(BoardTaskWorkflowMandate.GradeCapability,{}))),{key:'board-task-arm-fixture'}))
     expect(copiedGrade._tag).toBe('Failure')
     expect([controlledPrepared,controlledCommands,controlledPackage,controlledCold]).toEqual([0,0,0,0])
     const controlledGrade=yield* Effect.promise(()=>run(env,Effect.result(BoardTaskWorkflowMandate.withGrade(db,toolChild.bound,settlement,fixtureInput.revalidate(),Effect.gen(function*(){
      const context=yield* Effect.context<Requirements>()
      const evaluator:RelayWorkflowTransition.Evaluator={evaluate:(plain,boundary)=>RelayWorkflowEvaluator.native.evaluate({...plain,binding:fixtureInput.binding,settlement:fixtureInput.settlement},boundary).pipe(Effect.provideService(GateShell.Service,{run:x=>Effect.sync(()=>{expect(x.program).toBe('true');expect(x.cwd).toBe(toolDirectory);expect(x.env).toEqual(toolChild.bound.binding.definition.parameters);controlledCommands++;return {exitCode:0,output:'controlled fixture only'}})}),Effect.provide(context)),reconcile:(pending,checkpoint)=>RelayWorkflowEvaluator.native.reconcile(pending,checkpoint).pipe(Effect.provide(context))}
      return yield* RelayWorkflowTransition.transition(fixtureInput).pipe(Effect.provideService(RelayWorkflowTransition.NativeEvaluator,evaluator))
     }))),{key:'board-task-arm-fixture'})).pipe(Effect.flatMap(r=>r._tag==='Success'?Effect.succeed(r.success):Effect.fail(r.failure)))
     expect(controlledGrade).toMatchObject({outcome:'complete',failing:[],capture:{complete:true}})
     expect([controlledPrepared,controlledCommands,controlledPackage,controlledCold]).toEqual([1,1,1,1])
     const grade=yield* BoardNativeTaskMandate.gradeTaskReview(gradeServices,recordRequest)
     expect(grade).toMatchObject({status:'signed-terminal-grade-not-accepted',evaluation:controlledGrade,reviewEventID:recordedReview.eventID,reviewReceiptID:taskReceipt.id})
     const gradeView=yield* relay.currentStep(toolChild.bound.token,toolChild.bound.binding,toolDirectory)
     expect(gradeView.state).toBe('complete');expect(gradeView.ledgerSeq).toBe(controlledGrade.ledgerSeq)
     const signed=yield* gradeRelay.settledReceipt({token:toolChild.bound.token,binding:toolChild.bound.binding,settlement,worktree:toolDirectory,anchor:grade.anchor})
     expect(signed.checklist).toHaveLength(3);expect(signed.checklist.every(x=>x.verdict==='pass'&&x.graded_by==='deterministic')).toBe(true)
     expect(yield* BoardNativeTaskMandate.gradeTaskReview(gradeServices,recordRequest)).toEqual(grade)
     yield* Effect.promise(()=>fs.writeFile(approvedFile,fileText+'tampered-after-grade'))
     expect(yield* denied(BoardNativeTaskMandate.gradeTaskReview(gradeServices,recordRequest))).toBe(true)
     yield* Effect.promise(()=>fs.writeFile(approvedFile,fileText))
     const armDirectory=yield* arm(ArmState.dir(toolChild.bound.token)),ledgerPath=path.join(armDirectory,RelayArm.Files.ledger),originalLedger=yield* Effect.promise(()=>fs.readFile(ledgerPath))
     yield* Effect.gen(function*(){
      const mutated=originalLedger.toString('utf8').replace('"verdict":"pass"','"verdict":"fail"')
      expect(mutated).not.toBe(originalLedger.toString('utf8'))
      yield* Effect.promise(()=>fs.writeFile(ledgerPath,mutated))
      expect(yield* denied(BoardNativeTaskMandate.gradeTaskReview(gradeServices,recordRequest))).toBe(true)
     }).pipe(Effect.ensuring(Effect.promise(()=>fs.writeFile(ledgerPath,originalLedger))))
     expect(yield* BoardNativeTaskMandate.gradeTaskReview(gradeServices,recordRequest)).toEqual(grade)
     expect([transitions,packageTransports,deterministicCommands]).toEqual([1,0,0]);expect([controlledPrepared,controlledCommands,controlledPackage,controlledCold]).toEqual([1,1,1,1]);expect(nativeCalls).toBe(beforeReplay);expect(analyzes).toBe(beforeAnalyzerReplay)
     expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('review-recorded')
     expect((yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through).toBe(recordedJournal.through)
     expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,recordedJournal.through!)).toEqual(recordedPlan)
     const lostGradeBoard={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='task-grade-recorded'?Effect.die('controlled lost Task grade checkpoint'):board.nativeCommandWithHost(req,actor,ports)}
     expect(yield* denied(BoardNativeTaskMandate.recordTaskGrade({...noGradePorts,board:lostGradeBoard},recordRequest))).toBe(true)
     expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('review-recorded')
     const copiedWitnessBoard={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='task-grade-recorded'?board.nativeCommandWithHost(req,actor,{...ports,taskGradeWitness:{...ports.taskGradeWitness}}):board.nativeCommandWithHost(req,actor,ports)}
     expect(yield* denied(BoardNativeTaskMandate.recordTaskGrade({...noGradePorts,board:copiedWitnessBoard},recordRequest))).toBe(true)
     expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('review-recorded')
yield* board.settings('PLN',{budget_usd:0,reason:'Retained signed grade cap'},'owner')
expect(yield* denied(reconcileGrade())).toBe(true)
yield* board.settings('PLN',{budget_usd:null,reason:'Restore retained grade cap'},'owner')
const composedGrade=yield* reconcileGrade()
expect(composedGrade).toMatchObject({kind:'task-grade-recorded',status:'grade-recorded-not-accepted',reviewEventID:recordedReview.eventID,reviewReceiptID:taskReceipt.id,sessionID:toolChild.child.id,outcome:'complete',anchor:grade.anchor})
expect(yield* reconcileGrade()).toEqual(composedGrade)
     const gradeRecorded=yield* BoardNativeTaskMandate.recordTaskGrade(noGradePorts,recordRequest)
     expect(gradeRecorded.eventID).toBe(composedGrade.eventID)
     expect(gradeRecorded).toMatchObject({status:'grade-recorded-not-accepted',proof:{anchor:grade.anchor,evaluation:controlledGrade}})
     expect(gradeRecorded.proof.checklist).toHaveLength(3)
     expect(yield* BoardNativeTaskMandate.recordTaskGrade(noGradePorts,recordRequest)).toEqual(gradeRecorded)
     expect(yield* BoardNativeTaskMandate.gradeTaskReview(gradeServices,recordRequest)).toEqual(grade)
     expect(yield* BoardNativeTaskMandate.recordTaskReview(reviewOp,recordRequest)).toEqual(recordedReview)
     const gradeJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
     expect(gradeJournal.entries.filter(e=>e.kind==='task-grade-recorded')).toMatchObject([{id:gradeRecorded.eventID,receiptRef:grade.anchor,taskID:base.taskID,from:'backend',to:'backend'}])
     expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('grade-recorded')
     const gradePlan=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,gradeJournal.through!)
     expect(gradePlan).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'grade-recorded',taskGradeResult:{eventID:gradeRecorded.eventID,reviewEventID:recordedReview.eventID,reviewReceiptID:taskReceipt.id,proof:gradeRecorded.proof}},{executionReadiness:'waiting-for-closure'}]})
     expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,recordedJournal.through!)).toEqual(recordedPlan)
     expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('backend')
     expect([transitions,packageTransports,deterministicCommands]).toEqual([1,0,0]);expect([controlledPrepared,controlledCommands,controlledPackage,controlledCold]).toEqual([1,1,1,1])
     expect(yield* relay.currentStep(toolChild.bound.token,toolChild.bound.binding,toolDirectory)).toEqual(gradeView)
     if(!policyDrift&&process.env.ORCHESTRA_LOCAL_TESTS==='1'&&process.env.BOARD_NATIVE_TASK_GRADE_FIXTURE_DB){
      const snapshotPath=process.env.BOARD_NATIVE_TASK_GRADE_FIXTURE_DB
      if(!path.isAbsolute(snapshotPath))return yield* Effect.die('Task grade fixture path must be absolute')
      yield* db.run(sql`VACUUM INTO ${snapshotPath}`).pipe(Effect.orDie)
     }
     // The official local Task closure is separate from its signed grade. Explicit fixture policy only.
     const depBase={...base,taskID:dependent!.id}
     expect(yield* denied(BoardNativeTaskMandate.propose(svcTask,depBase))).toBe(true)
     const acceptRequest={...recordRequest,gradeEventID:gradeRecorded.eventID}
     const gradeEvent=(yield* BoardNative.readJournalEntries(db,snap.project.id)).find(x=>x.id===gradeRecorded.eventID)!
     const expectedObject=BoardNative.taskAcceptedCommit({tree:frozen.receipt.tree,baseSHA:frozen.receipt.baseSHA,gradeEventID:gradeRecorded.eventID,occurredAt:gradeEvent.event.occurredAt!})
     const acceptedRef=BoardNative.taskAcceptedRef({boardProjectID:snap.project.id,issueID:cap.issue!.id,taskID:base.taskID,mandateID:toolMandate.id,gradeEventID:gradeRecorded.eventID})
     const hash=yield* targetGit(['rev-parse','HEAD']);expect(hash.text().trim()).toBe(frozen.receipt.baseSHA)
     const computed=yield* cli.run(['hash-object','-t','commit','--stdin'],{cwd:toolDirectory,stdin:Stream.make(expectedObject.bytes)});expect(computed.exitCode).toBe(0);expect(computed.text().trim()).toBe(expectedObject.commitSHA)
     expect(yield* denied(BoardNativeTaskMandate.acceptTask({...gradeServices,wpAcceptancePolicy:()=>Effect.succeed(undefined)},acceptRequest))).toBe(true)
     expect(yield* denied(BoardNativeTaskMandate.acceptTask({...gradeServices,localArtifactPolicy:()=>Effect.succeed({closureAuthority:'owner' as const})},acceptRequest))).toBe(true)
     expect((yield* targetGit(['show-ref','--verify','--quiet',acceptedRef])).exitCode).toBe(1)
     const acceptSvc=gradeServices
     const beforeAcceptance=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,gradeJournal.through!)
     expect(beforeAcceptance).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'grade-recorded'},{executionReadiness:'waiting-for-closure'}]})
const acceptInput={projectID:snap.project.id,taskID:base.taskID,gradeEventID:gradeRecorded.eventID,expectedTaskRevision:(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![base.taskID]!.revision}
const acceptFromHost=(i=acceptInput,ports=gradeReconcilePorts)=>BoardNativeTaskPreparation.acceptTask(ports,coreProjectID,cap.issue!.id,i)
expect(yield* denied(acceptFromHost({...acceptInput,gradeEventID:recordedReview.eventID}))).toBe(true)
expect(yield* denied(acceptFromHost({...acceptInput,expectedTaskRevision:acceptInput.expectedTaskRevision+1}))).toBe(true)
expect(yield* denied(acceptFromHost({...acceptInput,taskID:dependent!.id}))).toBe(true)
yield* board.settings('PLN',{budget_usd:0,reason:'Official Task acceptance cap'},'owner')
expect(yield* denied(acceptFromHost())).toBe(true)
yield* board.settings('PLN',{budget_usd:null,reason:'Restore official Task acceptance cap'},'owner')
expect((yield* targetGit(['show-ref','--verify','--quiet',acceptedRef])).exitCode).toBe(1)
     const lostAcceptedBoard={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='task-accepted'?Effect.die('controlled lost official Task acceptance seal'):board.nativeCommandWithHost(req,actor,ports)}
     expect(yield* denied(BoardNativeTaskMandate.acceptTask({...acceptSvc,board:lostAcceptedBoard},acceptRequest))).toBe(true)
     expect((yield* targetGit(['rev-parse','--verify',acceptedRef])).text().trim()).toBe(expectedObject.commitSHA)
     expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,gradeJournal.through!)).toEqual(beforeAcceptance)
     expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[base.taskID]?.phase).toBe('grade-recorded')
     expect(yield* denied(BoardNativeTaskMandate.propose(svcTask,depBase))).toBe(true)
     const forgedAcceptedBoard={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>{
      if(req.action.kind!=='task-accepted')return board.nativeCommandWithHost(req,actor,ports)
      const forged={...req.action,proof:{...req.action.proof,commitSHA:'0'.repeat(req.action.proof.commitSHA.length)}}
      return board.nativeCommandWithHost({...req,action:forged},actor,{...ports,verifyTask:()=>Effect.succeed(forged)})
     }}
     expect(yield* denied(BoardNativeTaskMandate.acceptTask({...acceptSvc,board:forgedAcceptedBoard},acceptRequest))).toBe(true)
     const copiedAcceptBoard={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='task-accepted'?board.nativeCommandWithHost(req,actor,{...ports,taskGradeWitness:{...ports.taskGradeWitness}}):board.nativeCommandWithHost(req,actor,ports)}
     expect(yield* denied(BoardNativeTaskMandate.acceptTask({...acceptSvc,board:copiedAcceptBoard},acceptRequest))).toBe(true)
     const copiedArtifactBoard={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='task-accepted'?board.nativeCommandWithHost(req,actor,{...ports,taskAcceptanceWitness:{...ports.taskAcceptanceWitness}}):board.nativeCommandWithHost(req,actor,ports)}
     expect(yield* denied(BoardNativeTaskMandate.acceptTask({...acceptSvc,board:copiedArtifactBoard},acceptRequest))).toBe(true)

     expect((yield* targetGit(['update-ref','--no-deref',acceptedRef,frozen.receipt.baseSHA,expectedObject.commitSHA])).exitCode).toBe(0)
     expect(yield* denied(BoardNativeTaskMandate.acceptTask(acceptSvc,acceptRequest))).toBe(true)
     expect((yield* targetGit(['rev-parse','--verify',acceptedRef])).text().trim()).toBe(frozen.receipt.baseSHA)
     expect((yield* targetGit(['update-ref','--no-deref',acceptedRef,expectedObject.commitSHA,frozen.receipt.baseSHA])).exitCode).toBe(0)

const official=yield* acceptFromHost()
expect(official).toMatchObject({kind:'task-accepted',status:'accepted',gradeEventID:gradeRecorded.eventID,taskID:base.taskID,commitSHA:expectedObject.commitSHA,acceptedRef})
expect(yield* acceptFromHost()).toEqual(official)
     const accepted=yield* BoardNativeTaskMandate.acceptTask(acceptSvc,acceptRequest)
     expect(accepted.eventID).toBe(official.eventID)
     expect(accepted).toMatchObject({status:'accepted',taskID:base.taskID,commitSHA:expectedObject.commitSHA,acceptedRef})
     expect((yield* targetGit(['cat-file','commit',accepted.commitSHA])).stdout).toEqual(expectedObject.bytes)
     expect((yield* targetGit(['rev-parse','--verify',acceptedRef])).text().trim()).toBe(accepted.commitSHA)
     expect((yield* targetGit(['rev-parse','HEAD'])).text().trim()).toBe(frozen.receipt.baseSHA)
     expect(yield* Effect.promise(()=>fs.readFile(indexPath))).toEqual(beforeIndex)
     const closedJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
     expect(closedJournal.entries.filter(e=>e.kind==='task-accepted')).toMatchObject([{id:accepted.eventID,receiptRef:accepted.commitSHA,taskID:base.taskID,from:'backend',to:'backend'}])
     expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('backend')
     const closedPlan=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,closedJournal.through!)
     expect(closedPlan).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'accepted',taskAcceptance:{eventID:accepted.eventID,proof:{commitSHA:accepted.commitSHA,acceptedRef,gradeEventID:gradeRecorded.eventID}}},{executionReadiness:'dependencies-satisfied'}]})
     expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,gradeJournal.through!)).toEqual(beforeAcceptance)
     expect(yield* BoardNativeTaskMandate.acceptTask(acceptSvc,acceptRequest)).toEqual(accepted)
     yield* Effect.promise(()=>fs.writeFile(approvedFile,fileText+'fixture changed after official acceptance'))
     expect(yield* BoardNativeTaskMandate.acceptTask({...gradeServices,localArtifactPolicy:undefined},acceptRequest)).toEqual(accepted)
const historicalOnly={...gradeReconcilePorts,withChild:(()=>Effect.die('Historical accepted replay must not open child')) satisfies BoardNativeTaskPreparation.Ports['withChild']}
expect(yield* acceptFromHost(acceptInput,historicalOnly)).toEqual(official)
     yield* Effect.promise(()=>fs.writeFile(approvedFile,fileText))
     expect((yield* targetGit(['update-ref','--no-deref','-d',acceptedRef,accepted.commitSHA])).exitCode).toBe(0)
     expect(yield* denied(BoardNativeTaskMandate.acceptTask(acceptSvc,acceptRequest))).toBe(true)
     expect(yield* denied(acceptFromHost(acceptInput,historicalOnly))).toBe(true)
     expect((yield* targetGit(['show-ref','--verify','--quiet',acceptedRef])).exitCode).toBe(1)
     expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,closedJournal.through!)).toEqual(closedPlan)
     expect((yield* targetGit(['update-ref','--no-deref',acceptedRef,accepted.commitSHA,'0'.repeat(accepted.commitSHA.length)])).exitCode).toBe(0)
     expect(yield* acceptFromHost(acceptInput,historicalOnly)).toEqual(official)
     expect(yield* BoardNativeTaskMandate.acceptTask(acceptSvc,acceptRequest)).toEqual(accepted)
     expect(yield* denied(BoardNativeTaskMandate.revoke(svcTask,{project:'PLN',number:cap.issue!.number,taskID:base.taskID,mandateID:toolMandate.id,reason:'must not revoke accepted Task'}))).toBe(true)
     expect(yield* denied(BoardNativeTaskMandate.gradeTaskReview(gradeServices,recordRequest))).toBe(true)
     expect([transitions,packageTransports,deterministicCommands]).toEqual([1,0,0]);expect([controlledPrepared,controlledCommands,controlledPackage,controlledCold]).toEqual([1,1,1,1])
     expect((yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through).toBe(closedJournal.through)
     if(!policyDrift&&process.env.ORCHESTRA_LOCAL_TESTS==='1'&&process.env.BOARD_NATIVE_TASK_ACCEPTANCE_FIXTURE_DB){
      const snapshotPath=process.env.BOARD_NATIVE_TASK_ACCEPTANCE_FIXTURE_DB
      if(!path.isAbsolute(snapshotPath))return yield* Effect.die('Task acceptance fixture path must be absolute')
      yield* db.run(sql`VACUUM INTO ${snapshotPath}`).pipe(Effect.orDie)
     }

     // Only official accepted sibling basis permits next native detached worktree and staged Task.
     expect(yield* denied(BoardNativeTaskPreparation.wpIntegrationSource(gradeReconcilePorts,coreProjectID,cap.issue!.id,{projectID:snap.project.id,taskID:base.taskID,acceptanceEventID:accepted.eventID,expectedTaskRevision:(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![base.taskID]!.revision}))).toBe(true)
     const depMandate=yield* BoardNativeTaskMandate.propose(svcTask,depBase)
     const expectedBasis={taskID:base.taskID,acceptanceEventID:accepted.eventID,commitSHA:accepted.commitSHA,tree:frozen.receipt.tree,acceptedRef}
     expect(depMandate.action.basis).toEqual(expectedBasis)
     expect(JSON.parse(depMandate.action.prompt.slice(depMandate.action.prompt.indexOf('\n')+1)).basis).toEqual(expectedBasis)
     expect(yield* acceptFromHost(acceptInput,historicalOnly)).toEqual(official)
     const depReplay=yield* BoardNativeTaskMandate.propose(svcTask,depBase)
     expect(depReplay.id).toBe(depMandate.id);expect(depReplay.action).toEqual(depMandate.action)
     const depDir=BoardNative.taskPlacementDirectory(directory,depMandate.id);managed.add(depDir)
     const depPlaceRequest={...depBase,mandateID:depMandate.id}
     expect((yield* targetGit(['update-ref','--no-deref','-d',acceptedRef,accepted.commitSHA])).exitCode).toBe(0)
     expect(yield* denied(BoardNativeTaskMandate.place(svcTask,depPlaceRequest))).toBe(true)
     expect(yield* Effect.promise(()=>fs.stat(depDir).then(()=>true,()=>false))).toBe(false)
     expect((yield* targetGit(['update-ref','--no-deref',acceptedRef,accepted.commitSHA,'0'.repeat(accepted.commitSHA.length)])).exitCode).toBe(0)
     yield* db.update(BoardProjectTable).set({budget_usd:0}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
     expect(yield* denied(BoardNativeTaskMandate.place(svcTask,depPlaceRequest))).toBe(true)
     yield* db.update(BoardProjectTable).set({budget_usd:null}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
     const depPlacement=yield* BoardNativeTaskMandate.place(svcTask,depPlaceRequest)
     expect(depPlacement.placement.baseSHA).toBe(accepted.commitSHA)
     expect((yield* cli.run(['rev-parse','HEAD'],{cwd:depDir})).text().trim()).toBe(accepted.commitSHA)
     expect(yield* Effect.promise(()=>fs.readFile(path.join(depDir,'src/schema/contract.txt'),'utf8'))).toBe(fileText)
     expect((yield* cli.run(['rev-parse','HEAD'],{cwd:directory})).text().trim()).toBe(frozen.receipt.baseSHA)
     const depAuth=yield* BoardNativeTaskMandate.delegateAuthorization(svcTask,depPlaceRequest)
     const depRequest={...depPlaceRequest,authorizationID:depAuth.id},depReserved=yield* BoardNativeTaskMandate.reserve(svcTask,depRequest)
     const depChild=yield* BoardNativeTaskMandate.prepareExecution(taskExec,depRequest)
     expect(depChild.child.location.directory).toBe(depDir)
     expect(depReserved.reservation.boardOrigin.placement?.baseSHA).toBe(accepted.commitSHA)
     expect(depChild.bound.binding.definition.writePaths).toEqual(['src/export'])
     expect(WriteRootsV2.read(yield* store.permissions(depChild.child.id))).toEqual([path.join(depDir,'src/export')])
     const depArm={...armServices,directory:depDir,authorize:BoardNativeTaskMandate.verifyArmAuthorization(taskExec,depRequest,depChild.bound).pipe(Effect.mapError(error=>new RelayWorkflowBinding.Held({reason:error.message}))),materialized:RelayWorkflowBinding.revalidate(port,depChild.bound.binding.definition).pipe(Effect.mapError(error=>error instanceof RelayWorkflowBinding.Held?error:new RelayWorkflowBinding.Held({reason:'WORKFLOW_BINDING_ACQUISITION'})))}
     yield* BoardArmV2.admitTask(depArm,depChild.bound)
     const depStaged=yield* BoardNativeTaskMandate.stageExecution(stageSvc,depRequest)
     expect(depStaged.status).toBe('queued')
     const depInput=yield* SessionInput.find(db,SessionMessage.ID.make(depChild.bound.origin.promptID));expect(depInput?.promotedSeq).toBeUndefined();expect(depInput?.delivery).toBe('queue');expect(depInput?.prompt.text).toContain(accepted.commitSHA)
     expect(yield* sessions.context(depChild.child.id)).toHaveLength(0)
     expect(yield* relay.currentStep(depChild.bound.token,depChild.bound.binding,depDir)).toMatchObject({state:'active',ledgerSeq:-1,attempt:0})
     const finalJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
     const finalPlan=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,finalJournal.through!)
     expect(finalPlan).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'accepted',taskAcceptance:{eventID:accepted.eventID}},{taskMandateStatus:'queued',taskDependencyBasis:expectedBasis,executionReadiness:'dependencies-satisfied'}]})
     expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,closedJournal.through!)).toEqual(closedPlan)
     expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('backend')
     expect(nativeCalls).toBe(beforeReplay);expect(analyzes).toBe(beforeAnalyzerReplay)
     if(!policyDrift&&process.env.ORCHESTRA_LOCAL_TESTS==='1'&&process.env.BOARD_NATIVE_TASK_DEPENDENT_FIXTURE_DB){
      const snapshotPath=process.env.BOARD_NATIVE_TASK_DEPENDENT_FIXTURE_DB
      if(!path.isAbsolute(snapshotPath))return yield* Effect.die('Dependent task fixture path must be absolute')
      yield* db.run(sql`VACUUM INTO ${snapshotPath}`).pipe(Effect.orDie)
     }
     // Real native dependent Charlie execution observes the accepted API through its read tool.
     const depOutput=path.join(depDir,'src/export/report.txt'),depAPI=path.join(depDir,'src/schema/contract.txt'),depText='export columns: id,name\n'
     let depCalls=0
     const depEmit=(calls:ReadonlyArray<{id:string;name:string;input:Record<string,unknown>}>)=>Stream.fromIterable([LLMEvent.stepStart({index:0}),...calls.map(x=>LLMEvent.toolCall(x)),LLMEvent.stepFinish({index:0,reason:'tool-calls'}),LLMEvent.finish({reason:'tool-calls'})])
     yield* withTaskRunner({...runInput,child:depChild.child,commonDirectory:depReserved.reservation.boardOrigin.placement!.commonDirectory},req=>Stream.unwrap(Effect.sync(()=>{
      depCalls++;expect(req.model.id).toBe(model.id);expect(req.model.provider).toBe(model.providerID);expect(req.tools.every(t=>['read','write','edit'].includes(t.name))).toBe(true)
      if(depCalls===1){expect(JSON.stringify(req.messages)).toContain(accepted.commitSHA);return depEmit([{id:'dep-read-api',name:'read',input:{path:'src/schema/contract.txt'}}])}
      const results=req.messages.flatMap(m=>m.role==='tool'?m.content:[]).filter(p=>p.type==='tool-result'),read=results.find(t=>t.id==='dep-read-api')
      expect(read?.result.type).not.toBe('error');expect(JSON.stringify(read?.result)).toContain('columns: id,name')
      if(depCalls===2)return depEmit([{id:'dep-write-export',name:'write',input:{path:'src/export/report.txt',content:depText}},{id:'dep-forbidden-api-write',name:'write',input:{path:'src/schema/contract.txt',content:'forbidden'}}])
      expect(depCalls).toBe(3);expect(results.find(t=>t.id==='dep-write-export')?.result.type).not.toBe('error');expect(results.find(t=>t.id==='dep-forbidden-api-write')?.result.type).toBe('error');return taskAnswer('Controlled consumer read the accepted API and wrote only its export.')
     })),(runner,execution)=>Effect.gen(function*(){
      const depOp={...stageSvc,execution}
      expect(yield* denied(runner.run({sessionID:depChild.child.id,force:false}))).toBe(true)
      const depTurn=yield* BoardNativeTaskMandate.runLocalExecution(depOp,depRequest)
      expect(depTurn.status).toBe('recorded-ungraded');expect(depCalls).toBe(3)
      expect(yield* Effect.promise(()=>fs.readFile(depAPI,'utf8'))).toBe(fileText);expect(yield* Effect.promise(()=>fs.readFile(depOutput,'utf8'))).toBe(depText)
      const depRun=(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![dependent!.id]!
      expect(depRun.turn!.receipt.continuations!.flatMap(x=>x.tools.map(t=>[t.callID,t.outcome])).sort()).toEqual([['dep-forbidden-api-write','failed'],['dep-read-api','succeeded'],['dep-write-export','succeeded']])
      expect(yield* BoardNativeTaskMandate.runLocalExecution(depOp,depRequest)).toEqual(depTurn);expect(depCalls).toBe(3)
      const depCandidate=yield* BoardNativeTaskMandate.inspectTaskCandidate(depOp,depRequest);expect(depCandidate).toMatchObject({baseSHA:accepted.commitSHA,changedPaths:['src/export/report.txt'],worktree:depDir,turnEventID:depTurn.eventID})
      const depFrozen=yield* BoardNativeTaskMandate.freezeTaskCandidate(depOp,depRequest);expect(depFrozen.receipt.baseSHA).toBe(accepted.commitSHA);expect(depFrozen.receipt.tree).toBe(depCandidate.tree)
      const depReviewReq={...depRequest,reviewModel},depReviewOp={...depOp,sessions,models},depPrepared=yield* BoardNativeTaskMandate.prepareTaskReview(depReviewOp,depReviewReq),depLead=yield* store.get(depPrepared.reviewerSessionID)
      if(!depLead)return yield* Effect.die('Dependent Lucy lead missing')
      expect(depLead.id).not.toBe(lead)
      let depLucyCalls=0,depAnalyze=0,depRecordReturned=0
      const emitReview=(id:string,name:string,input:Record<string,unknown>)=>depEmit([{id,name,input}])
      yield* withTaskRunner({...runInput,child:depLead,commonDirectory:depReserved.reservation.boardOrigin.placement!.commonDirectory},req=>Stream.unwrap(Effect.sync(()=>{
       depLucyCalls++;expect(req.model.id).toBe(reviewModel.id);expect(req.model.provider).toBe(reviewModel.providerID);expect(req.tools.every(t=>['code_locate','code_query','code_search','review_history','review_analyze','review_probe','maestro_record_review','skill','discover_tools'].includes(t.name))).toBe(true)
       const results=req.messages.flatMap(m=>m.role==='tool'?m.content:[]).filter(p=>p.type==='tool-result'),done=results.find(t=>t.id==='dep-lucy-record')
       if(done){expect(done.result.type).not.toBe('error');expect(JSON.stringify(done.result)).toContain('APPROVE');depRecordReturned++;return taskAnswer('Native dependent Task review receipt recorded.')}
       const brief=req.messages.filter(m=>m.role==='user').at(-1)?.content.flatMap(p=>p.type==='text'?[p.text]:[]).join('\n')??''
       if(brief.includes('Stage: entry.'))return taskAnswer(eligibleEntry())
       expect(brief).toContain(dependent!.title);expect(brief).toContain('Task decomposition (host-bound)')
       const artifact=JSON.parse(line(brief,'artifact JSON: ')!);expect(artifact).toEqual({baseSHA:accepted.commitSHA,headSHA:depFrozen.receipt.tree,changedPaths:['src/export/report.txt'],sha256:depFrozen.receipt.sha256,worktree:depDir})
       const marker=brief.indexOf(HOST_FACTS);expect(marker).toBeGreaterThanOrEqual(0);expect(JSON.parse(brief.slice(marker+HOST_FACTS.length).split('\n')[0]).blockers).toEqual([])
       if(!req.tools.some(t=>t.name===MaestroReviewTools.names.review)){if(req.tools.some(t=>t.name==='discover_tools')&&!results.some(t=>t.id==='dep-lucy-discover'))return emitReview('dep-lucy-discover','discover_tools',{path:MaestroReviewTools.names.review});throw Error('Dependent native finish tool not advertised')}
       const outcomes=brief.indexOf(HOST_OUTCOMES);expect(outcomes).toBeGreaterThanOrEqual(0)
       return emitReview('dep-lucy-record',MaestroReviewTools.names.review,{validationRecordID:newValidation.id,workCard:newValidation.workCard,stage:'code',verdict:'APPROVE',findings:[],reviewMethodVersion:line(brief,'reviewMethodVersion: '),routingDigest:line(brief,'routingDigest: '),catalogDigest:line(brief,'catalogDigest: '),items:JSON.parse(brief.slice(outcomes+HOST_OUTCOMES.length).split('\n')[0]),artifact,checks:JSON.parse(line(brief,'checks JSON: ')!)})
      })),(_runner,depReviewExecution,ports)=>Effect.scoped(Effect.gen(function*(){
       if(!ports)return yield* Effect.die('Dependent native review ports absent')
       const runtime=MaestroReviewTools.runtime({services:{...full,atlas:{...full.atlas,skills:{...skills,list:()=>Effect.succeed(reviewSkills())}}},sessions:Option.some(sessions),execution:Option.some(depReviewExecution),database,gate:ports.gate,permission:ports.permission,processes:ports.processes,analyze:step=>Effect.sync(()=>{depAnalyze++;expect(step.worktree).toBe(depDir);expect(step.base).toBe(accepted.commitSHA);expect(step.head).toBe(depFrozen.receipt.tree);return {checks:step.packs.map(p=>({id:p.id,pack:p.id,lane:p.lane,version:'fixture-controlled-dependent-review',status:'pass' as const,workspaceExecuted:false})),items:{},retained:{uri:'fixture:controlled-dependent-review',total:0,unread:{}}}})})
       yield* ports.tools.register(TaskGovernance.frontierTools(runtime.toolset)).pipe(Effect.orDie)
       const depReviewSvc={...depReviewOp,review:runtime,reviewHost:{sessions,execution:depReviewExecution}},depReview=yield* BoardNativeTaskMandate.reviewTaskCandidate(depReviewSvc,depReviewReq)
       if(depReview.status!=='review-receipt-recorded-not-graded')return yield* Effect.die('Expected controlled dependent review receipt')
       expect(depReview.verdict).toBe('APPROVE');expect(depReview.reviewerSessionID).toBe(depPrepared.reviewerSessionID);expect(depRecordReturned).toBe(1);expect(depAnalyze).toBeGreaterThan(0)
       const depProof=yield* BoardNative.taskReviewNativeProof(db,depReview.receiptID),depRecordReq={...depRequest,reviewReceiptID:depReview.receiptID},depReviewed=yield* BoardNativeTaskMandate.recordTaskReview(depReviewOp,depRecordReq)
       expect(depReviewed.status).toBe('review-recorded-ungraded');expect(depProof.successEventID).toBeDefined();const depLucyCount=depLucyCalls
       let depTransitions=0,depTransports=0,depCommands=0
       const depTransition=(input:RelayWorkflowTransition.Input)=>Effect.gen(function*(){
        const profile=yield* ToolSafety.RuntimeProfile,native=yield* ToolSafety.NativeContext,capability=yield* BoardTaskWorkflowMandate.GradeCapability
        expect(profile).toMatchObject({requireSandbox:true,writeRoots:[],sandbox:{enabled:true,readRoots:[depDir],readyPinned:true,unconfinedFallback:false}});expect(native?.directory).toBe(depDir);depTransitions++
        return yield* Effect.promise(()=>run(env,Effect.result(Effect.gen(function*(){
         const ctx=yield* Effect.context<Requirements>(),evaluator:RelayWorkflowTransition.Evaluator={evaluate:(plain,boundary)=>RelayWorkflowEvaluator.native.evaluate({...plain,binding:input.binding,settlement:input.settlement},boundary).pipe(Effect.provide(ctx),Effect.provideService(BoardTaskWorkflowMandate.GradeCapability,capability),Effect.provideService(GateShell.Service,{run:()=>Effect.sync(()=>{depCommands++}).pipe(Effect.andThen(Effect.die('Dependent real preflight must HOLD before command')))})),reconcile:(pending,checkpoint)=>RelayWorkflowEvaluator.native.reconcile(pending,checkpoint).pipe(Effect.provide(ctx))}
         return yield* RelayWorkflowTransition.transition(input).pipe(Effect.provideService(RelayWorkflowTransition.NativeEvaluator,evaluator),Effect.provideService(ToolSafety.RuntimeProfile,profile),Effect.provideService(ToolSafety.NativeContext,native),Effect.provideService(BoardTaskWorkflowMandate.GradeCapability,capability))
        })),{key:'board-task-arm-fixture'})).pipe(Effect.flatMap(r=>r._tag==='Success'?Effect.succeed(r.success):Effect.fail(r.failure)),Effect.mapError(e=>e instanceof RelayWorkflowBinding.Held?e:new RelayWorkflowBinding.Held({reason:'WORKFLOW_ARM_STATE_ACQUISITION'})))
       })
       const depGradeRelay={...gradeRelay,transition:depTransition},depProcesses={...processes,run:(command:Parameters<AppProcess.Interface['run']>[0],options?:Parameters<AppProcess.Interface['run']>[1])=>Effect.sync(()=>{depTransports++}).pipe(Effect.andThen(processes.run(command,options)))}
       const depGradeSvc={...depReviewOp,execution:depOp.execution,relay:depGradeRelay,publication:port,permission:{evaluate:()=>Effect.succeed('allow' as const)},processes:depProcesses}
       const depBefore=yield* relay.currentStep(depChild.bound.token,depChild.bound.binding,depDir),unavailable=yield* Effect.exit(BoardNativeTaskMandate.gradeTaskReview(depGradeSvc,depRecordReq))
       expect(Exit.isFailure(unavailable)).toBe(true);if(Exit.isFailure(unavailable))expect(String(unavailable.cause)).toContain('sandbox');expect([depTransitions,depTransports,depCommands]).toEqual([1,0,0]);expect(yield* relay.currentStep(depChild.bound.token,depChild.bound.binding,depDir)).toEqual(depBefore)
       const depSettlement=(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![dependent!.id]!.reviewResult!.settlement,depMaterialized=yield* RelayWorkflowBinding.revalidate(port,depChild.bound.binding.definition)
       const declared=depMaterialized.sprint.work_packages[0]!.checklist!.filter(c=>!c.host_check).map(c=>c.cmd);expect(declared).toEqual(['true'])
       const depPackageScope=BoardNative.packageObservationScope(depChild.bound,depFrozen.eventID,depFrozen.receipt,depReview.receiptID,depSettlement),packageFile=pinnedFile
       const packageXML='<testsuites tests="2" assertions="2" failures="0" skipped="0"><testsuite tests="2" assertions="2" failures="0" skipped="0"><testcase file="'+packageFile+'" name="accepted API contract" assertions="1"/><testcase file="'+packageFile+'" name="export matches accepted API" assertions="1"/></testsuite></testsuites>';const parsed=yield* WorkflowSettlementV2.parsePackageReport(packageXML,0);if(parsed.outcome.status!=='pass'||!parsed.report)return yield* Effect.die('Controlled package report must parse');const depReport=parsed.report;
       expect(yield* denied(BoardNativePackage.record({db,events,git:cli},depChild.bound,depPackageScope,depDir,depReport))).toBe(true);
       expect(yield* denied(BoardNativePackage.inventory(cli,depDir,depFrozen.receipt.tree,{...depReport,cases:[...depReport.cases,depReport.cases[0]!]}))).toBe(true);
       expect(yield* denied(BoardNativePackage.inventory(cli,depDir,depFrozen.receipt.tree,{...depReport,cases:depReport.cases.map(c=>({...c,file:'../not-test.ts'}))}))).toBe(true);
       expect(yield* denied(BoardNativePackage.inventory(cli,depDir,depFrozen.receipt.tree,{...depReport,cases:depReport.cases.map(c=>({...c,file:'test/no-such-file.ts'}))}))).toBe(true);
       const beforeObservation=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.type,EventV2.versionedType(MaestroEvent.Task.PackageObserved.type,1))).all().pipe(Effect.orDie);expect(beforeObservation).toHaveLength(0)
       let depObservation:Effect.Success<ReturnType<typeof BoardNativePackage.record>>|undefined;
       let depFixtureCount=0,depHostCount=0,depColdCount=0
       const depFixtureInput:RelayWorkflowTransition.Input={token:depChild.bound.token,binding:depChild.bound.binding,settlement:depSettlement,agentID:depChild.bound.executionSessionID,revalidate:()=>Effect.gen(function*(){yield* BoardTaskWorkflowMandate.current(db,depChild.bound);expect(yield* BoardNativeTaskMandate.verifyFrozenTaskCandidate(depReviewOp,depRequest)).toEqual(depFrozen);expect(yield* BoardNative.taskReviewNativeProof(db,depReview.receiptID)).toEqual(depProof);expect((yield* RelayWorkflowBinding.revalidate(port,depChild.bound.binding.definition)).definition).toEqual(depMaterialized.definition)}).pipe(Effect.mapError(e=>e instanceof RelayWorkflowBinding.Held?e:new RelayWorkflowBinding.Held({reason:'CONTROLLED_DEPENDENT_REVALIDATION'}))),prepare:()=>Effect.gen(function*(){depObservation=yield* BoardNativePackage.record({db,events,git:cli},depChild.bound,depPackageScope,depDir,depReport);expect(yield* BoardNativePackage.record({db,events,git:cli},depChild.bound,depPackageScope,depDir,depReport)).toEqual(depObservation)}),hostChecks:new Map([['package-verification',(x:RelayArm.HostCheckInput)=>WorkflowSettlementV2.adapt(Effect.sync(()=>{expect(depObservation?.id).toMatch(/^evt_board_package_[a-f0-9]{64}$/);depHostCount++;return {status:'pass' as const,exitCode:0}}),{projectID:coreProjectID,sessionID:authority},depObservation?.id)(x)],['cold-review',WorkflowSettlementV2.adapt(BoardNative.taskReviewNativeProof(db,depReview.receiptID).pipe(Effect.tap(x=>Effect.sync(()=>{expect(x).toEqual(depProof);depColdCount++})),Effect.as({status:'pass' as const,exitCode:0})),{projectID:coreProjectID,sessionID:authority},depReview.receiptID)]])}
       const depControlled=yield* Effect.promise(()=>run(env,Effect.result(BoardTaskWorkflowMandate.withGrade(db,depChild.bound,depSettlement,depFixtureInput.revalidate(),Effect.gen(function*(){
        const ctx=yield* Effect.context<Requirements>(),nativeEvaluator:RelayWorkflowTransition.Evaluator={evaluate:(plain,boundary)=>RelayWorkflowEvaluator.native.evaluate({...plain,binding:depFixtureInput.binding,settlement:depFixtureInput.settlement},boundary).pipe(Effect.provideService(GateShell.Service,{run:x=>Effect.sync(()=>{expect(x.program).toBe('true');expect(x.cwd).toBe(depDir);expect(x.env).toEqual(depChild.bound.binding.definition.parameters);depFixtureCount++;return {exitCode:0,output:'controlled dependent fixture only'}})}),Effect.provide(ctx)),reconcile:(pending,checkpoint)=>RelayWorkflowEvaluator.native.reconcile(pending,checkpoint).pipe(Effect.provide(ctx))}
        return yield* RelayWorkflowTransition.transition(depFixtureInput).pipe(Effect.provideService(RelayWorkflowTransition.NativeEvaluator,nativeEvaluator))
       }))),{key:'board-task-arm-fixture'})).pipe(Effect.flatMap(r=>r._tag==='Success'?Effect.succeed(r.success):Effect.fail(r.failure)))
       expect(depControlled).toMatchObject({outcome:'complete',failing:[],capture:{complete:true}});expect([depFixtureCount,depHostCount,depColdCount]).toEqual([1,1,1])
       const depObserved=depObservation;if(!depObserved)return yield* Effect.die('Actual controlled package observation absent');expect(yield* BoardNative.readPackageObservation(db,depObserved.id,depPackageScope)).toEqual(depObserved.body);const packageBlob=(yield* cli.run(['--no-replace-objects','rev-parse',depFrozen.receipt.tree+':'+packageFile],{cwd:depDir})).text().trim();expect(depObserved.body.caseInventory).toEqual([{file:packageFile,name:'accepted API contract',assertions:1,blobSHA:packageBlob},{file:packageFile,name:'export matches accepted API',assertions:1,blobSHA:packageBlob}]);expect(yield* denied(BoardNative.readPackageObservation(db,depObserved.id,{...depPackageScope,candidateEventID:'wrong'}))).toBe(true);
       const depGrade=yield* BoardNativeTaskMandate.gradeTaskReview(depGradeSvc,depRecordReq);expect(depGrade.status).toBe('signed-terminal-grade-not-accepted');expect(depGrade.proof.checklist).toHaveLength(3);expect(depGrade.proof.checklist.find(x=>x.host_check==='package-verification')?.event_id).toBe(depObserved.id);
       const observationRow=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,depObserved.id)).get().pipe(Effect.orDie);if(!observationRow)return yield* Effect.die('Package receipt missing')
       const forgedObservation=structuredClone(observationRow.data) as {caseInventory:{name:string}[]};forgedObservation.caseInventory[0]!.name='altered';yield* db.update(EventV2.EventTable).set({data:forgedObservation}).where(eq(EventV2.EventTable.id,depObserved.id)).run().pipe(Effect.orDie);expect(yield* denied(BoardNativeTaskMandate.gradeTaskReview(depGradeSvc,depRecordReq))).toBe(true);yield* db.update(EventV2.EventTable).set({data:observationRow.data}).where(eq(EventV2.EventTable.id,depObserved.id)).run().pipe(Effect.orDie);expect(yield* BoardNativeTaskMandate.gradeTaskReview(depGradeSvc,depRecordReq)).toEqual(depGrade);
       expect(yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.type,EventV2.versionedType(MaestroEvent.Task.PackageObserved.type,1))).all().pipe(Effect.orDie)).toHaveLength(1)

       const depGradeRecord=yield* BoardNativeTaskMandate.recordTaskGrade(depGradeSvc,depRecordReq),depAcceptReq={...depRecordReq,gradeEventID:depGradeRecord.eventID}
       const depAcceptSvc=depGradeSvc
       const wpInput={planRef:depRequest.planRef,validationRef:depRequest.validationRef},wpSvc=depReviewOp;
       expect(yield* denied(BoardNativeTaskMandate.composeWPChain(wpSvc,wpInput))).toBe(true);
       const depAccepted=yield* BoardNativeTaskMandate.acceptTask(depAcceptSvc,depAcceptReq);expect(depAccepted.status).toBe('accepted');expect(yield* BoardNativeTaskMandate.acceptTask(depAcceptSvc,depAcceptReq)).toEqual(depAccepted)
       const acceptedRaw=yield* cli.run(['--no-replace-objects','cat-file','commit',depAccepted.commitSHA],{cwd:depDir})
       expect(acceptedRaw.text()).toContain('parent '+accepted.commitSHA+'\n')
       expect((yield* cli.run(['--no-replace-objects','show',depAccepted.commitSHA+':src/schema/contract.txt'],{cwd:depDir})).text()).toBe(fileText);expect((yield* cli.run(['--no-replace-objects','show',depAccepted.commitSHA+':src/export/report.txt'],{cwd:depDir})).text()).toBe(depText)
       expect(depLucyCalls).toBe(depLucyCount);expect([depTransitions,depTransports,depCommands,depFixtureCount,depHostCount,depColdCount]).toEqual([1,0,0,1,1,1]);expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('backend')
       const bothJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id),bothPlan=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,bothJournal.through!)
       expect(bothPlan).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'accepted',taskAcceptance:{proof:{commitSHA:accepted.commitSHA}}},{taskMandateStatus:'accepted',taskDependencyBasis:expectedBasis,taskAcceptance:{proof:{baseSHA:accepted.commitSHA,commitSHA:depAccepted.commitSHA}}}]})
       if(!policyDrift&&process.env.ORCHESTRA_LOCAL_TESTS==='1'&&process.env.BOARD_NATIVE_BOTH_TASKS_FIXTURE_DB){const snapshotPath=process.env.BOARD_NATIVE_BOTH_TASKS_FIXTURE_DB;if(!path.isAbsolute(snapshotPath))return yield* Effect.die('Both Task fixture path must be absolute');yield* db.run(sql`VACUUM INTO ${snapshotPath}`).pipe(Effect.orDie)}
       const beforeChain=(yield* board.nativeState('PLN',cap.issue!.number))!,sourceDir=depReserved.reservation.boardOrigin.placement!.sourceDirectory,commonDir=depReserved.reservation.boardOrigin.placement!.commonDirectory;
       const sourceGit=(args:string[])=>cli.run(['--no-replace-objects',...args],{cwd:sourceDir});const sourceHead=(yield* sourceGit(['rev-parse','HEAD'])).text(),sourceStatus=(yield* sourceGit(['status','--porcelain=v1','-z'])).stdout;
       expect(yield* denied(BoardNativeTaskMandate.composeWPChain({...wpSvc,wpAcceptancePolicy:()=>Effect.succeed(undefined)},wpInput))).toBe(true);
       expect(yield* denied(BoardNativeTaskMandate.composeWPChain({...wpSvc,localArtifactPolicy:()=>Effect.succeed({closureAuthority:'owner' as const,linearTaskChain:'general-after-reviewed-deltas-v1' as const})},wpInput))).toBe(true);
       const copiedChain={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Parameters<typeof board.nativeCommandWithHost>[1],ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='wp-chain-ready'?board.nativeCommandWithHost(req,actor,{...ports,wpChainWitness:{...ports.wpChainWitness}}):board.nativeCommandWithHost(req,actor,ports)};expect(yield* denied(BoardNativeTaskMandate.composeWPChain({...wpSvc,board:copiedChain},wpInput))).toBe(true);
       const lostChain={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Parameters<typeof board.nativeCommandWithHost>[1],ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='wp-chain-ready'?Effect.die('controlled lost WP chain checkpoint'):board.nativeCommandWithHost(req,actor,ports)};expect(yield* denied(BoardNativeTaskMandate.composeWPChain({...wpSvc,board:lostChain},wpInput))).toBe(true);
       expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('backend');expect((yield* sourceGit(['update-ref','--no-deref','-d',accepted.acceptedRef,accepted.commitSHA])).exitCode).toBe(0);expect(yield* denied(BoardNativeTaskMandate.composeWPChain(wpSvc,wpInput))).toBe(true);expect((yield* sourceGit(['show-ref','--verify','--quiet',accepted.acceptedRef])).exitCode).toBe(1);expect((yield* sourceGit(['update-ref','--no-deref',accepted.acceptedRef,accepted.commitSHA,'0'.repeat(accepted.commitSHA.length)])).exitCode).toBe(0);
       yield* db.update(BoardProjectTable).set({budget_usd:0}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie);expect(yield* denied(BoardNativeTaskMandate.composeWPChain(wpSvc,wpInput))).toBe(true);yield* db.update(BoardProjectTable).set({budget_usd:null}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie);
       const chain=yield* BoardNativeTaskMandate.composeWPChain(wpSvc,wpInput);expect(chain.status).toBe('ready-for-integration');expect(chain.proof).toMatchObject({baseSHA:frozen.receipt.baseSHA,headSHA:depAccepted.commitSHA,tree:depFrozen.receipt.tree,sourceDirectory:sourceDir,commonDirectory:commonDir,changedPaths:['src/export/report.txt','src/schema/contract.txt'],acceptances:[{taskID:base.taskID,acceptanceEventID:accepted.eventID,commitSHA:accepted.commitSHA},{taskID:dependent!.id,acceptanceEventID:depAccepted.eventID,commitSHA:depAccepted.commitSHA}]});
       const chainState=(yield* board.nativeState('PLN',cap.issue!.number))!;expect(chainState).toMatchObject({column:'integration',wpChain:{chainRef:chain.chainRef,proof:chain.proof}});expect(chainState.mandate).toBeUndefined();expect(chainState.backendRef).toBeUndefined();expect(chainState.reviewedRef).toBeUndefined();expect(chainState.integrationRef).toBeUndefined();expect(chainState.closureRef).toBeUndefined();expect(BoardNative.publicState(chainState).mandateWaiting).toBe(false);
       expect(yield* BoardNativeTaskMandate.composeWPChain(wpSvc,wpInput)).toEqual(chain);expect((yield* board.nativeState('PLN',cap.issue!.number))?.revision).toBe(beforeChain.revision+1);expect((yield* sourceGit(['rev-parse','HEAD'])).text()).toBe(sourceHead);expect((yield* sourceGit(['status','--porcelain=v1','-z'])).stdout).toEqual(sourceStatus);
       const later=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!;expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,bothJournal.through!)).toEqual(bothPlan);const stillAccepted=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,later);expect(stillAccepted).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'accepted'},{taskMandateStatus:'accepted'}]});
       yield* Effect.promise(()=>fs.writeFile(depOutput,depText+'later external mutation\n'));expect(yield* BoardNativeTaskMandate.composeWPChain(wpSvc,wpInput)).toEqual(chain);yield* Effect.promise(()=>fs.writeFile(depOutput,depText));
       expect((yield* sourceGit(['update-ref','--no-deref','-d',depAccepted.acceptedRef,depAccepted.commitSHA])).exitCode).toBe(0);expect(yield* denied(BoardNativeTaskMandate.composeWPChain(wpSvc,wpInput))).toBe(true);expect((yield* sourceGit(['show-ref','--verify','--quiet',depAccepted.acceptedRef])).exitCode).toBe(1);expect((yield* sourceGit(['update-ref','--no-deref',depAccepted.acceptedRef,depAccepted.commitSHA,'0'.repeat(depAccepted.commitSHA.length)])).exitCode).toBe(0);
       expect(yield* BoardNativeTaskMandate.composeWPChain(wpSvc,wpInput)).toEqual(chain);
       if(!policyDrift&&process.env.ORCHESTRA_LOCAL_TESTS==='1'&&process.env.BOARD_NATIVE_WP_CHAIN_FIXTURE_DB){const snapshotPath=process.env.BOARD_NATIVE_WP_CHAIN_FIXTURE_DB;if(!path.isAbsolute(snapshotPath))return yield* Effect.die('WP chain fixture path must be absolute');yield* db.run(sql`VACUUM INTO ${snapshotPath}`).pipe(Effect.orDie)}
       const generalSvc={...depGradeSvc,...wpSvc,relay:depGradeRelay,publication:port,sessions,models},generalReq={...wpInput,model:reviewModel},generalID=SessionV2.ID.make(BoardNative.wpIntegrationSessionID(chain.chainRef,generalReq.model));
       const authorityInfo=yield* store.get(authority);if(!authorityInfo)return yield* Effect.die('Fixture authority absent');
       const noWPResult=()=>Effect.fail(new Board.RefusedError({message:'No legacy result'})),fakeClose={kind:'close' as const,candidateRef:chain.chainRef,receiptRef:'forged'};
       expect(yield* denied(board.nativeCommandWithHost({project:'PLN',number:cap.issue!.number,commandID:'forged-wp-close',expectedRevision:chainState.revision,action:fakeClose},authorityWriter,{verify:noWPResult,verifyClose:()=>Effect.succeed(fakeClose)}))).toBe(true)
       expect(yield* denied(board.nativeCommandWithHost({project:'PLN',number:cap.issue!.number,commandID:'forged-wp-bind',expectedRevision:chainState.revision,action:{kind:'bind',seat:'general',sessionID:generalID,model:reviewModel}},authorityWriter,{verify:noWPResult}))).toBe(true)
       expect((yield* board.nativeState('PLN',cap.issue!.number))?.revision).toBe(chainState.revision)
       expect(yield* denied(sessions.create({id:generalID,parentID:authority,agent:AgentV2.ID.make('general'),model:reviewModel,location:authorityInfo.location},{beforeCommit:Effect.void,inheritParentPlacement:true}))).toBe(true);expect(yield* store.get(generalID)).toBeUndefined()
       yield* db.update(BoardProjectTable).set({budget_usd:0}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie);expect(yield* denied(BoardNativeTaskMandate.prepareWPIntegration(generalSvc,generalReq))).toBe(true);yield* db.update(BoardProjectTable).set({budget_usd:null}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
       const leafReservation=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(depReserved.reservation.id))).get().pipe(Effect.orDie);
       if(!leafReservation)return yield* Effect.die('Terminal Task placement reservation missing');
       const forgedReservation=structuredClone(leafReservation.data) as {boardOrigin:{placement:{placementEventID:string}}};forgedReservation.boardOrigin.placement.placementEventID='forged-placement-event';
       yield* db.update(EventV2.EventTable).set({data:forgedReservation}).where(eq(EventV2.EventTable.id,leafReservation.id)).run().pipe(Effect.orDie);
       expect(yield* denied(BoardNativeTaskMandate.prepareWPIntegration(generalSvc,generalReq))).toBe(true);expect(yield* store.get(generalID)).toBeUndefined();
       yield* db.update(EventV2.EventTable).set({data:leafReservation.data}).where(eq(EventV2.EventTable.id,leafReservation.id)).run().pipe(Effect.orDie);
       const lostGeneralBind={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='wp-chain-bind'?Effect.die('controlled lost General bind'):board.nativeCommandWithHost(req,actor,ports)}
       const lostBind=yield* Effect.exit(BoardNativeTaskMandate.prepareWPIntegration({...generalSvc,board:lostGeneralBind},generalReq));expect(Exit.isFailure(lostBind)).toBe(true);if(Exit.isFailure(lostBind))console.log('Actual General bind loss: '+String(lostBind.cause))
       const generalChild=yield* store.get(generalID);expect(generalChild).toMatchObject({id:generalID,agent:'general',parentID:authority,model:reviewModel,location:authorityInfo.location});expect(yield* sessions.context(generalID)).toHaveLength(0)
       expect((yield* board.nativeState('PLN',cap.issue!.number))?.wpChainGeneral).toBeUndefined()
const chainScope={boardProjectID:snap.project.id,issueID:cap.issue!.id,chainRef:chain.chainRef},chainLive=yield* BoardNative.currentWPChain(db,chainScope)
const originalGeneral=yield* BoardNative.wpIntegrationChildPin(db,chain.chainRef,chainLive.parent)
expect(originalGeneral?.row.id).toBe(generalID);expect(originalGeneral?.model).toEqual(reviewModel)
const alternativeGeneral=SessionV2.ID.make(BoardNative.wpIntegrationSessionID(chain.chainRef,model))
expect(yield* denied(BoardNativeTaskMandate.prepareWPIntegration(generalSvc,{...generalReq,model}))).toBe(true)
expect(yield* store.get(alternativeGeneral)).toBeUndefined()
const generalPriorCeiling=yield* models.get(authority),excludeGeneral={mode:'allowlist' as const,models:[{providerID:model.providerID,id:model.id}]};let generalNarrowed=0
const generalRaceBoard={...board,nativeCommandWithHost:(cmd:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>cmd.action.kind==='wp-chain-bind'?board.nativeCommandWithHost(cmd,actor,{...ports,verifyWPChain:(req,a,state)=>ports.verifyWPChain!(req,a,state).pipe(Effect.tap(()=>models.set(authority,excludeGeneral).pipe(Effect.tap(()=>Effect.sync(()=>{generalNarrowed++})),Effect.orDie))) }):board.nativeCommandWithHost(cmd,actor,ports)}
expect(yield* denied(BoardNativeTaskMandate.prepareWPIntegration({...generalSvc,board:generalRaceBoard},generalReq))).toBe(true)
expect(generalNarrowed).toBe(1);expect((yield* board.nativeState('PLN',cap.issue!.number))?.wpChainGeneral).toBeUndefined()
yield* models.set(authority,generalPriorCeiling)
expect((yield* BoardNative.wpIntegrationChildPin(db,chain.chainRef,chainLive.parent))?.row.id).toBe(generalID)
       const copiedGeneralBind={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='wp-chain-bind'?board.nativeCommandWithHost(req,actor,{...ports,wpChainWitness:{...ports.wpChainWitness}}):board.nativeCommandWithHost(req,actor,ports)}
       expect(yield* denied(BoardNativeTaskMandate.prepareWPIntegration({...generalSvc,board:copiedGeneralBind},generalReq))).toBe(true)
       const generalPrepared=yield* BoardNativeTaskMandate.prepareWPIntegration(generalSvc,generalReq);expect(generalPrepared.status).toBe('bound');expect(generalPrepared.sessionID).toBe(generalID);expect(yield* BoardNativeTaskMandate.prepareWPIntegration(generalSvc,generalReq)).toEqual(generalPrepared)
       const exactGeneral=yield* BoardPlanningSession.exactWPIntegration(db,generalID);expect(exactGeneral.promptID).toBe(generalPrepared.promptID);for(const part of [accepted.commitSHA,depAccepted.commitSHA,chain.proof.sha256,depGrade.proof.anchor,'src/schema/contract.txt','src/export/report.txt','+columns: id,name','+export columns: id,name',...BoardNative.wpAxioms])expect(exactGeneral.body).toContain(part)
       const rawGeneral={sessionID:generalID,id:generalPrepared.promptID,prompt:{text:exactGeneral.body},delivery:'queue' as const,resume:false}
       expect(yield* denied(sessions.prompt(rawGeneral,{beforeCommit:Effect.void,beforeReconcile:Effect.void}))).toBe(true);expect(yield* denied(sessions.resume(generalID))).toBe(true);expect(yield* SessionInput.find(db,generalPrepared.promptID)).toBeUndefined()
       yield* db.insert(SessionInputTable).values({id:generalPrepared.promptID,session_id:generalID,prompt:{text:exactGeneral.body},delivery:'queue',admitted_seq:100000}).run().pipe(Effect.orDie)
       expect(yield* denied(BoardNativeTaskMandate.stageWPIntegration(generalSvc,generalReq))).toBe(true);
       expect((yield* board.nativeState('PLN',cap.issue!.number))?.wpChainGeneral?.queued).toBeUndefined();
       yield* db.delete(SessionInputTable).where(eq(SessionInputTable.id,generalPrepared.promptID)).run().pipe(Effect.orDie)
       const lostGeneralQueue={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='wp-chain-queued'?Effect.die('controlled lost General queue seal'):board.nativeCommandWithHost(req,actor,ports)}
       const lostQueue=yield* Effect.exit(BoardNativeTaskMandate.stageWPIntegration({...generalSvc,board:lostGeneralQueue},generalReq));expect(Exit.isFailure(lostQueue)).toBe(true);if(Exit.isFailure(lostQueue)){console.log('Actual General queue loss: '+String(lostQueue.cause));expect(String(lostQueue.cause)).toContain('controlled lost General queue seal')}
       const generalPending=yield* SessionInput.find(db,generalPrepared.promptID);expect(generalPending?.delivery).toBe('queue');expect(generalPending?.promotedSeq).toBeUndefined();expect((yield* board.nativeState('PLN',cap.issue!.number))?.wpChainGeneral?.queued).toBeUndefined();expect(yield* sessions.context(generalID)).toHaveLength(0)
       const goodStage=yield* BoardPlanningSession.authorizeWPIntegrationStage(db,generalID,generalPrepared.promptID,Effect.void);expect(yield* denied(sessions.prompt(rawGeneral,{...goodStage}))).toBe(true)
       const generalQueued=yield* BoardNativeTaskMandate.stageWPIntegration(generalSvc,generalReq);expect(generalQueued.status).toBe('queued');expect(generalQueued.promptID).toBe(generalPrepared.promptID);expect(generalQueued.admittedSeq).toBe(generalPending?.admittedSeq);expect(yield* BoardNativeTaskMandate.stageWPIntegration(generalSvc,generalReq)).toEqual(generalQueued)
       const wpPorts={...generalSvc,publication:()=>Effect.succeed(port),withChild:((dir,use)=>Effect.gen(function*(){expect(dir).toBe(depDir);return yield* use(depGradeRelay)})) satisfies BoardNativeTaskPreparation.Ports['withChild']}
       const wpHostInput={projectID:snap.project.id,taskID:dependent!.id,acceptanceEventID:depAccepted.eventID,expectedTaskRevision:(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![dependent!.id]!.revision}
       const wpHost=yield* BoardNativeTaskPreparation.prepareWPIntegration(wpPorts,coreProjectID,cap.issue!.id,wpHostInput,()=>Effect.succeed(reviewModel));expect(wpHost).toMatchObject({kind:'wp-integration-queued',eventID:generalQueued.eventID,sessionID:generalID,promptID:generalQueued.promptID,wakeRequested:false})
       expect(yield* BoardNativeTaskPreparation.prepareWPIntegration(wpPorts,coreProjectID,cap.issue!.id,wpHostInput,()=>Effect.succeed(reviewModel))).toEqual(wpHost)
       const generalInputs=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,generalID)).all().pipe(Effect.orDie);expect(generalInputs).toHaveLength(1);expect(generalInputs[0]).toMatchObject({id:generalQueued.promptID,admitted_seq:generalQueued.admittedSeq,promoted_seq:null,wake_requested:false,prompt_context:null,delivery:'queue'})
       const generalState=(yield* board.nativeState('PLN',cap.issue!.number))!;expect(generalState).toMatchObject({column:'integration',revision:chainState.revision+2,wpChainGeneral:{action:{sessionID:generalID,chainRef:chain.chainRef},queued:{action:{promptID:generalQueued.promptID,admittedSeq:generalQueued.admittedSeq}}}});expect(generalState.integrationRef).toBeUndefined();expect(generalState.closureRef).toBeUndefined();
       const assessmentHostInput={projectID:snap.project.id,queueEventID:generalQueued.eventID,expectedRevision:generalState.revision};expect(yield* denied(BoardNativeTaskPreparation.reconcileWPAssessment(wpPorts,coreProjectID,cap.issue!.id,assessmentHostInput))).toBe(true)
       expect(yield* sessions.context(generalID)).toHaveLength(0);expect(yield* denied(sessions.resume(generalID))).toBe(true)
       yield* db.update(BoardProjectTable).set({budget_usd:0}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie);expect(yield* denied(BoardNativeTaskMandate.stageWPIntegration(generalSvc,generalReq))).toBe(true);yield* db.update(BoardProjectTable).set({budget_usd:null}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
       expect((yield* sourceGit(['update-ref','--no-deref','-d',depAccepted.acceptedRef,depAccepted.commitSHA])).exitCode).toBe(0);expect(yield* denied(BoardNativeTaskMandate.stageWPIntegration(generalSvc,generalReq))).toBe(true);expect((yield* sourceGit(['update-ref','--no-deref',depAccepted.acceptedRef,depAccepted.commitSHA,'0'.repeat(depAccepted.commitSHA.length)])).exitCode).toBe(0)
       expect(yield* BoardNativeTaskMandate.stageWPIntegration(generalSvc,generalReq)).toEqual(generalQueued);expect((yield* board.nativeState('PLN',cap.issue!.number))?.revision).toBe(generalState.revision);expect([depTransitions,depTransports,depCommands,depFixtureCount,depHostCount,depColdCount]).toEqual([1,0,0,1,1,1]);expect(depLucyCalls).toBe(depLucyCount);
       if(!policyDrift&&process.env.ORCHESTRA_LOCAL_TESTS==='1'&&process.env.BOARD_NATIVE_WP_GENERAL_FIXTURE_DB){const snapshotPath=process.env.BOARD_NATIVE_WP_GENERAL_FIXTURE_DB;if(!path.isAbsolute(snapshotPath))return yield* Effect.die('WP General fixture path must be absolute');yield* db.run(sql`VACUUM INTO ${snapshotPath}`).pipe(Effect.orDie)}
       const generalBefore=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!,generalBeforePlan=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,generalBefore);expect(generalBeforePlan.kind).toBe('verified');if(generalBeforePlan.kind==='verified')expect(generalBeforePlan.wpAssessment).toBeUndefined();
       const namedPolicy=reviewedPolicy;const namedSvc=generalSvc;expect(yield* denied(BoardNativeTaskMandate.closeWPChain(namedSvc,generalReq))).toBe(true)
       const actualGeneral=yield* store.get(generalQueued.sessionID);if(!actualGeneral)return yield* Effect.die('Actual General child missing');let generalCalls=0;
       const report={candidateRef:chain.chainRef,verdict:'ready' as const,axioms:BoardNative.wpAxioms.map(name=>({name,status:'satisfied' as const,evidence:[chain.chainRef,...chain.proof.acceptances.map(a=>a.acceptanceEventID)],note:'Controlled fixture assessment of exact declared WP evidence.'})),notes:['Controlled General assessment; named package test coverage is not verified.']};
       const renderReport=(r:unknown)=>'```integration-report\n'+JSON.stringify(r)+'\n```';
       expect(BoardNative.parseWPAssessment(chain.chainRef,chain.proof,renderReport(report)).report).toEqual(report);
       expect(()=>BoardNative.parseWPAssessment(chain.chainRef,chain.proof,renderReport({...report,axioms:report.axioms.slice(1)}))).toThrow();
       expect(()=>BoardNative.parseWPAssessment(chain.chainRef,chain.proof,renderReport({...report,axioms:report.axioms.map(a=>({...a,evidence:['invented']}))}))).toThrow();
       expect(()=>BoardNative.parseWPAssessment(chain.chainRef,chain.proof,renderReport({...report,axioms:report.axioms.map(a=>({...a,evidence:[chain.chainRef,accepted.eventID]}))}))).toThrow();
       expect(()=>BoardNative.parseWPAssessment(chain.chainRef,chain.proof,renderReport({...report,candidateRef:'wrong'}))).toThrow();
       const blockedReport={...report,verdict:'blocked' as const,axioms:report.axioms.map((a,i)=>i===0?{...a,status:'blocked' as const,evidence:[],note:'Missing required case evidence'}:a)};expect(BoardNative.parseWPAssessment(chain.chainRef,chain.proof,renderReport(blockedReport)).report).toEqual(blockedReport)
       yield* withTaskRunner({...runInput,child:actualGeneral,commonDirectory:chain.proof.commonDirectory},req=>Stream.unwrap(Effect.sync(()=>{generalCalls++;expect(generalCalls).toBe(1);expect(req.model.id).toBe(generalReq.model.id);expect(req.model.provider).toBe(generalReq.model.providerID);expect(req.tools).toHaveLength(0);const text=req.messages.filter(m=>m.role==='user').at(-1)?.content.flatMap(p=>p.type==='text'?[p.text]:[]).join('\n')??'';expect(text).toBe(exactGeneral.body);for(const item of [chain.chainRef,accepted.commitSHA,depAccepted.commitSHA,depGrade.proof.anchor,'src/schema/contract.txt','src/export/report.txt',...BoardNative.wpAxioms])expect(text).toContain(item);return taskAnswer(renderReport(report))})),(generalRunner,generalExecution)=>Effect.gen(function*(){
        const runGeneralSvc={...generalSvc,execution:generalExecution};expect(yield* denied(generalRunner.run({sessionID:generalID,force:false}))).toBe(true);expect(generalCalls).toBe(0);expect((yield* SessionInput.find(db,generalQueued.promptID))?.promotedSeq).toBeUndefined();
        yield* db.update(BoardProjectTable).set({budget_usd:0}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie);expect(yield* denied(BoardNativeTaskMandate.runWPIntegration(runGeneralSvc,generalReq))).toBe(true);expect(generalCalls).toBe(0);yield* db.update(BoardProjectTable).set({budget_usd:null}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie);
        const lostAssessment={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='wp-chain-assessment'?Effect.die('controlled lost General assessment seal'):board.nativeCommandWithHost(req,actor,ports)};
        const lost=yield* Effect.exit(BoardNativeTaskMandate.runWPIntegration({...runGeneralSvc,board:lostAssessment},generalReq));expect(Exit.isFailure(lost)).toBe(true);if(Exit.isFailure(lost)){console.log('Actual General assessment loss: '+String(lost.cause));expect(String(lost.cause)).toContain('controlled lost General assessment seal')}expect(generalCalls).toBe(1);expect((yield* SessionInput.find(db,generalQueued.promptID))?.promotedSeq).toBeDefined();expect((yield* board.nativeState('PLN',cap.issue!.number))?.wpChainGeneral?.assessment).toBeUndefined();
        const tampered={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>{if(req.action.kind!=='wp-chain-assessment')return board.nativeCommandWithHost(req,actor,ports);const forged={...req.action,receipt:{...req.action.receipt,reportHash:'0'.repeat(64)}};return board.nativeCommandWithHost({...req,action:forged},actor,{...ports,verifyWPChain:()=>Effect.succeed(forged)})}};
        expect(yield* denied(BoardNativeTaskMandate.runWPIntegration({...runGeneralSvc,board:tampered},generalReq))).toBe(true);expect(generalCalls).toBe(1);const hostAssessment=yield* BoardNativeTaskPreparation.reconcileWPAssessment(wpPorts,coreProjectID,cap.issue!.id,assessmentHostInput);expect(hostAssessment).toMatchObject({kind:'wp-assessment-recorded',coverage:'declared-controls-only',verdict:'ready'});const assessed=yield* BoardNativeTaskMandate.runWPIntegration(runGeneralSvc,generalReq);expect(assessed.eventID).toBe(hostAssessment.eventID);expect(assessed.status).toBe('assessment-recorded-not-accepted');expect(assessed.report).toEqual(report);expect(yield* BoardNativeTaskMandate.runWPIntegration(runGeneralSvc,generalReq)).toEqual(assessed);expect(generalCalls).toBe(1);
        const after=(yield* board.nativeState('PLN',cap.issue!.number))!;expect(after.column).toBe('integration');expect(after.revision).toBe(generalState.revision+1);expect(after.wpChainGeneral?.assessment?.action.receipt.turn.replyID).toBe(assessed.replyID);expect(after.integrationRef).toBeUndefined();expect(after.closureRef).toBeUndefined();expect(yield* denied(sessions.resume(generalID))).toBe(true);expect(generalCalls).toBe(1);
        const assessmentThrough=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!,publicAssessment=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,assessmentThrough);expect(publicAssessment).toMatchObject({kind:'verified',wpAssessment:{eventID:assessed.eventID,replyID:assessed.replyID,reportHash:assessed.reportHash,report,coverage:'declared-controls-only'}});expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,generalBefore)).toEqual(generalBeforePlan);expect(JSON.stringify(publicAssessment)).not.toContain('[Board-host read-only integration context');
        const stats=yield* BoardNativeInsights.read(planReader,coreProjectID,{period:'year',timezone:'UTC',scope:'wp',scopeID:cap.issue!.id});expect(stats.kind).toBe('bound');if(stats.kind==='bound'){const general=stats.byModel.filter(x=>x.seat==='general');expect(general).toHaveLength(1);expect(general[0]!.metrics).toMatchObject({started:1,settled:1,unknownCost:1,usd:null})}
        expect([depTransitions,depTransports,depCommands,depFixtureCount,depHostCount,depColdCount]).toEqual([1,0,0,1,1,1]);expect(depLucyCalls).toBe(depLucyCount);expect((yield* sourceGit(['rev-parse','HEAD'])).text()).toBe(sourceHead);expect((yield* sourceGit(['status','--porcelain=v1','-z'])).stdout).toEqual(sourceStatus);
        if(!policyDrift&&process.env.ORCHESTRA_LOCAL_TESTS==='1'&&process.env.BOARD_NATIVE_WP_ASSESSMENT_FIXTURE_DB){const snapshotPath=process.env.BOARD_NATIVE_WP_ASSESSMENT_FIXTURE_DB;if(!path.isAbsolute(snapshotPath))return yield* Effect.die('WP assessment fixture path must be absolute');yield* db.run(sql`VACUUM INTO ${snapshotPath}`).pipe(Effect.orDie)}
        expect(BoardNative.wpCoverageSatisfied(namedPolicy,depObserved.body)).toBe(true);
        const weakened={...namedPolicy,requiredCases:[namedPolicy.requiredCases[0]!]};expect(BoardNative.wpCoverageSatisfied(weakened,depObserved.body)).toBe(true)
        const weakClose=yield* Effect.exit(BoardNativeTaskMandate.closeWPChain({...namedSvc,localArtifactPolicy:()=>Effect.succeed({closureAuthority:'maestro' as const,linearTaskChain:'general-after-reviewed-deltas-v1' as const,wpAcceptance:weakened})},generalReq));expect(Exit.isFailure(weakClose)).toBe(true);if(Exit.isFailure(weakClose))expect(String(weakClose.cause)).toContain('Current WP acceptance policy differs from reviewed pin')
        const staleClose=yield* Effect.exit(BoardNativeTaskMandate.closeWPChain({...namedSvc,wpAcceptancePolicy:()=>Effect.succeed(weakened)},generalReq));expect(Exit.isFailure(staleClose)).toBe(true);if(Exit.isFailure(staleClose))expect(String(staleClose.cause)).toContain('WORKFLOW_WP_POLICY_PIN_CHANGED')
        expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('integration')
        expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,assessmentThrough)).toEqual(publicAssessment)

        expect(yield* denied(BoardNativeTaskMandate.closeWPChain({...runGeneralSvc,wpAcceptancePolicy:()=>Effect.succeed(undefined)},generalReq))).toBe(true);
        expect(yield* denied(BoardNativeTaskMandate.closeWPChain({...namedSvc,localArtifactPolicy:()=>Effect.succeed({closureAuthority:'owner' as const,linearTaskChain:'general-after-reviewed-deltas-v1' as const,wpAcceptance:namedPolicy})},generalReq))).toBe(true);
        expect(yield* denied(BoardNativeTaskMandate.closeWPChain(namedSvc,{...generalReq,model}))).toBe(true);
        const missingPolicy={...namedPolicy,requiredCases:[...namedPolicy.requiredCases,{file:packageFile,name:'not observed',minAssertions:1}]},tooHigh={...namedPolicy,requiredCases:namedPolicy.requiredCases.map(c=>({...c,minAssertions:2}))};
        expect(BoardNative.wpCoverageSatisfied(missingPolicy,depObserved.body)).toBe(false);expect(BoardNative.wpCoverageSatisfied(tooHigh,depObserved.body)).toBe(false);
        for(const p of [missingPolicy,tooHigh])expect(yield* denied(BoardNativeTaskMandate.closeWPChain({...namedSvc,localArtifactPolicy:()=>Effect.succeed({closureAuthority:'maestro' as const,linearTaskChain:'general-after-reviewed-deltas-v1' as const,wpAcceptance:p})},generalReq))).toBe(true)
        expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('integration');
        const downstream=yield* board.nativeCapture(coreProjectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:'WP consumer after integrated CSV',body:'Requires officially closed CSV export',epic:null});if(!downstream.issue)return yield* Effect.die('Downstream WP fixture missing');
        yield* db.insert(BoardDependencyTable).values({issue_id:downstream.issue.id,depends_on_id:cap.issue!.id}).run().pipe(Effect.orDie);
        const downInput={boardProjectID:snap.project.id,issueID:downstream.issue.id,captureActivityID:downstream.activity,authoritySessionID:authority,model,planningMethod:'tasks-v3' as const};
        expect(yield* denied(BoardNativePlanning.stage(services,downInput))).toBe(true);expect(yield* board.nativeState('PLN',downstream.issue.number)).toBeUndefined();
        let weakForwarded=0
        const weakenedCore={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>{if(req.action.kind!=='wp-chain-close')return board.nativeCommandWithHost(req,actor,ports);weakForwarded++;const weak=BoardNative.normalizeWPCoveragePolicy(weakened),proof={...req.action.proof,policy:weak,policyHash:BoardNative.wpCoveragePolicyHash(weak)},receiptRef=BoardNative.wpCloseReceiptID(snap.project.id,cap.issue!.id,req.action.chainRef,proof),forged={...req.action,proof,receiptRef};return board.nativeCommandWithHost({...req,action:forged,commandID:receiptRef},actor,{...ports,verifyWPChain:()=>Effect.succeed(forged)})}}
        const coreWeak=yield* Effect.exit(BoardNativeTaskMandate.closeWPChain({...namedSvc,board:weakenedCore},generalReq));expect(Exit.isFailure(coreWeak)).toBe(true);if(Exit.isFailure(coreWeak))expect(String(coreWeak.cause)).toContain('Official closure requires exact reviewed WP acceptance policy pin');expect(weakForwarded).toBe(1);expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('integration')
        const copiedClose={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='wp-chain-close'?board.nativeCommandWithHost(req,actor,{...ports,wpChainWitness:{},taskGradeWitness:{}}):board.nativeCommandWithHost(req,actor,ports)};
        expect(yield* denied(BoardNativeTaskMandate.closeWPChain({...namedSvc,board:copiedClose},generalReq))).toBe(true);expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('integration');
        yield* db.update(BoardProjectTable).set({budget_usd:0}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie);expect(yield* denied(BoardNativeTaskMandate.closeWPChain(namedSvc,generalReq))).toBe(true);yield* db.update(BoardProjectTable).set({budget_usd:null}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
        if(policyDrift){
          let forwarded=0
          const beforeDrift=(yield* board.nativeState('PLN',cap.issue!.number))!,weakOwner={...ownerSelection,requiredCases:[requiredCases[0]!]}
          const ownerRace={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind!=='wp-chain-close'?board.nativeCommandWithHost(req,actor,ports):Effect.gen(function*(){forwarded++;const changed=yield* setPolicy(0,weakOwner);expect(changed.policyRevision).toBe(1);expect(changed.eventID).not.toBe(ownerReceipt!.eventID);const current=BoardNative.ownerWPAcceptancePolicy(BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(db,snap.project.id)),cap.issue!.id)!;expect(current.policyRef).toBe(changed.eventID);expect(BoardNative.wpCoverageSatisfied(current,depObserved.body)).toBe(true);return yield* board.nativeCommandWithHost(req,actor,{...ports,verifyWPChain:()=>Effect.succeed(req.action as Extract<typeof req.action,{kind:'wp-chain-close'}>)})})}
          const raced=yield* Effect.exit(BoardNativeTaskMandate.closeWPChain({...namedSvc,board:ownerRace},generalReq));expect(Exit.isFailure(raced)).toBe(true);if(Exit.isFailure(raced))expect(String(raced.cause)).toContain('Exact active owner WP acceptance policy revision required');expect(forwarded).toBe(1)
          expect(yield* denied(BoardNativeTaskMandate.closeWPChain(namedSvc,generalReq))).toBe(true)
          const restored=yield* setPolicy(1,ownerSelection);expect(restored.policyRevision).toBe(2);expect(restored.eventID).not.toBe(ownerReceipt!.eventID);expect(yield* denied(BoardNativeTaskMandate.closeWPChain(namedSvc,generalReq))).toBe(true)
          const revoked=yield* setPolicy(2,null);expect(revoked.policyRevision).toBe(3);expect(yield* denied(BoardNativeTaskMandate.closeWPChain(namedSvc,generalReq))).toBe(true)
          expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,assessmentThrough)).toEqual(publicAssessment)
          expect(yield* board.nativeState('PLN',cap.issue!.number)).toEqual(beforeDrift)
          expect(yield* denied(BoardNativePlanning.stage(services,downInput))).toBe(true);expect(yield* board.nativeState('PLN',downstream.issue.number)).toBeUndefined()
          const selected=yield* board.nativeProject(coreProjectID);if(selected.kind!=='bound')return yield* Effect.die('Expected drift project');expect(selected.campaigns.find(c=>c.campaignID===campaignReceipt?.scopeID)?.activeWPIDs).toContain(cap.issue!.id)
          expect(generalCalls).toBe(1);expect([depTransitions,depTransports,depCommands,depFixtureCount,depHostCount,depColdCount]).toEqual([1,0,0,1,1,1]);expect(depLucyCalls).toBe(depLucyCount);expect((yield* sourceGit(['rev-parse','HEAD'])).text()).toBe(sourceHead);expect((yield* sourceGit(['status','--porcelain=v1','-z'])).stdout).toEqual(sourceStatus)
          return
        }
        let closureAckLost=0;const lostAck={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='wp-chain-close'?board.nativeCommandWithHost(req,actor,ports).pipe(Effect.tap(()=>Effect.sync(()=>{closureAckLost++})),Effect.andThen(Effect.die('controlled lost official closure ACK'))):board.nativeCommandWithHost(req,actor,ports)};
        const lostClose=yield* Effect.exit(BoardNativeTaskMandate.closeWPChain({...namedSvc,board:lostAck},generalReq));expect(Exit.isFailure(lostClose)).toBe(true);if(Exit.isFailure(lostClose))console.log('Actual official closure loss: '+String(lostClose.cause));expect(closureAckLost).toBe(1);expect((yield* board.nativeState('PLN',cap.issue!.number))?.column).toBe('finished')
        const closeHostInput={projectID:snap.project.id,assessmentEventID:assessed.eventID,expectedRevision:after.revision};const closedHost=yield* BoardNativeTaskPreparation.closeWP({...wpPorts,withChild:(()=>Effect.die('Historical closure cannot open child')) satisfies BoardNativeTaskPreparation.Ports['withChild']},coreProjectID,cap.issue!.id,closeHostInput);expect(closedHost).toMatchObject({kind:'wp-officially-closed',status:'officially-closed'});
        const closed=yield* BoardNativeTaskMandate.closeWPChain(namedSvc,generalReq);expect(closed.eventID).toBe(closedHost.eventID);expect(closed.status).toBe('officially-closed');expect(closed.proof).toMatchObject({chainEventID:chain.eventID,assessmentEventID:assessed.eventID,assessmentReplyID:assessed.replyID,gradeEventID:depGradeRecord.eventID,gradeAnchor:depGrade.proof.anchor,packageObservationID:depObserved.id,packageReportHash:depObserved.body.reportHash,commitSHA:depAccepted.commitSHA,tree:depFrozen.receipt.tree,acceptedRef:depAccepted.acceptedRef,policy:BoardNative.normalizeWPCoveragePolicy(namedPolicy),policyHash:BoardNative.wpCoveragePolicyHash(namedPolicy)})
        const closedState=(yield* board.nativeState('PLN',cap.issue!.number))!;expect(closedState).toMatchObject({column:'finished',revision:after.revision+1,closureRef:closed.receiptRef,integrationRef:closed.receiptRef});expect(closedState.wpChainClosure?.action.proof).toEqual(closed.proof)
        const selected=yield* board.nativeProject(coreProjectID);if(selected.kind!=='bound')return yield* Effect.die('Selected closure project missing');const campaign=selected.campaigns.find(c=>c.campaignID===campaignReceipt?.scopeID);expect(campaign?.memberWPIDs).toContain(cap.issue!.id);expect(campaign?.activeWPIDs).not.toContain(cap.issue!.id)
        const closureThrough=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!,closedPublic=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,closureThrough);expect(closedPublic).toMatchObject({kind:'verified',wpClosure:{eventID:closed.eventID,receiptRef:closed.receiptRef,proof:closed.proof},wpAssessment:{coverage:'declared-controls-only'}});expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,assessmentThrough)).toEqual(publicAssessment);
        yield* db.update(BoardProjectTable).set({budget_usd:0}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie);expect(yield* BoardNativeTaskMandate.closeWPChain({...namedSvc,localArtifactPolicy:()=>Effect.die('Historical closed replay cannot consult policy')},generalReq)).toEqual(closed);yield* db.update(BoardProjectTable).set({budget_usd:null}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
        expect(yield* BoardNativeTaskMandate.closeWPChain({...namedSvc,wpAcceptancePolicy:()=>Effect.die('Historical closure cannot consult owner policy port')},generalReq)).toEqual(closed);expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,closureThrough)).toEqual(closedPublic);expect(yield* denied(setPolicy(0,null))).toBe(true);expect((yield* board.nativeScopeOptions(coreProjectID)).candidates.find(c=>c.issueID===cap.issue!.id)?.wpPolicy).toEqual({canSet:false,canRevoke:false,reason:'Exact open captured WP required'})
        const nextWP=yield* BoardNativePlanning.stage(services,downInput);expect((yield* board.nativeState('PLN',downstream.issue.number))?.column).toBe('archie-plan');expect(nextWP.admitted.delivery).toBe('queue');expect(nextWP.admitted.promotedSeq).toBeUndefined();expect(generalCalls).toBe(1);expect([depTransitions,depTransports,depCommands,depFixtureCount,depHostCount,depColdCount]).toEqual([1,0,0,1,1,1]);expect(depLucyCalls).toBe(depLucyCount);expect((yield* sourceGit(['rev-parse','HEAD'])).text()).toBe(sourceHead);expect((yield* sourceGit(['status','--porcelain=v1','-z'])).stdout).toEqual(sourceStatus)
        if(!policyDrift&&process.env.ORCHESTRA_LOCAL_TESTS==='1'&&process.env.BOARD_NATIVE_WP_CLOSURE_FIXTURE_DB){const snapshotPath=process.env.BOARD_NATIVE_WP_CLOSURE_FIXTURE_DB;if(!path.isAbsolute(snapshotPath))return yield* Effect.die('Official closure fixture path must be absolute');yield* db.run(sql`VACUUM INTO ${snapshotPath}`).pipe(Effect.orDie)}

       }),'general')




      })),'task-review')

     }))
    })),'task-review')




   }))
  }
 }

}

expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,firstSeq)).toEqual(firstPublic)
expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,fixSeq)).toEqual(fixedPublic)
expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,nextSeq)).toEqual(newPublic)

          }).pipe(
            Effect.provide(
              Layer.mergeAll(
                boardExecutionLayer(directory, undefined, entries, tasksV3?[]:[[AppProcess.node, processNode]],tasksV3),
                gitLayer,
                configLayer,
                skillsLayer,
              ),
            ),
          )
        }),
      ),
    )
test("reserved Board author binds formal plan to exact native Maestro admission",()=>formalPlan(false),30000)
test("tasks-v2 exact Task contracts survive actual controlled FIX_FIRST and fresh approval",()=>formalPlan(true),30000)

test("campaign delegated Task native grant to pristine Relay arm without direct owner approval",()=>formalPlan(true,true),30000)

test("tasks-v3 exact reviewed selected workflow and physical Task scope with delegated stage",()=>formalPlan(true,true,true),600000)
test("tasks-v3 exact owner policy drift holds official closure even after restored content",()=>formalPlan(true,true,true,true),600000)
test("tasks-v3 owner policy drift holds stale Lucy plan review before any controlled turn",()=>formalPlan(true,true,true,false,true),30000)

test('tasks-v2 recorded Lucy rejection remains held with exact historical review',()=>formalPlan(true,false,false,false,false,true),30000)

for(const race of ['grant','reserve','create'] as const)test('tasks-v3 owner revision fences '+race,()=>formalPlan(true,true,true,false,false,false,race),30000)

test('tasks-v3 composed preparation reconciles native input ACK without wake',()=>formalPlan(true,true,true,false,false,false,undefined,true),60000)
