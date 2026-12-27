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
import { ToolFailure } from "@orchestra/llm"
import { BoardNativeEvidence } from "../src/v2/board-native-evidence"
import { BoardNativeReview } from "../src/v2/board-native-review"
import { HOST_OUTCOMES, line, eligibleEntry } from "./fixture/lucy-governed-data"
import { PermissionV2 } from "@orchestra/core/permission"
import { ArmCreate } from "@orchestra/relay/arm/create"
import { ArmState } from "@orchestra/relay/arm/state"
import { scratch, run, cleanup } from "@orchestra/relay/test/arm-harness"
import { RelayArm } from "@orchestra/schema/relay-arm"
import { RelayWorkflowCurrentStep } from "@orchestra/core/relay-workflow-currentstep"
import { BoardReviewSession } from "@orchestra/core/board/review-session"
import { Prompt } from "@orchestra/schema/prompt"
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
import { and, eq, inArray } from "drizzle-orm"
import { AppProcess } from "@orchestra/core/process"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { Database } from "@orchestra/core/database/database"
import { SessionV2, SessionStore, SessionSubagentModels, SessionInput } from "@orchestra/core/session"
import { Board } from "@orchestra/core/board/board"
import { BoardDependencyTable } from "@orchestra/core/board/sql"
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
      Effect.promise(async () => {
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
            stdin: "ignore",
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

const formalPlan=(tasksV2:boolean,delegated=false,tasksV3=false)=>Effect.runPromise(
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
            const { db } = yield* Database.Service,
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
              for(const fake of [{...proposal,workCard:proposal.workCard+"\n\n## Task decomposition (host-bound)\nFake host content."},{...proposal,tasks:fixtureTasks.map(t=>({...t,workCard:t.workCard+"\n\n## Task decomposition (host-bound)\nFake section."}))}]){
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
let reviewValidation=validation,reviewWorkCard=validation.workCard,reviewVerdict:'FIX_FIRST'|'APPROVE'='FIX_FIRST'
const controlled:SessionExecution.Interface={...noExec,resume:sid=>Effect.gen(function*(){
 const pending=(yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,sid)).all().pipe(Effect.orDie)).filter(x=>x.promoted_seq===null);if(pending.length!==1)return yield* Effect.die('Expected exact controlled Lucy turn');const next=pending[0]!;repairDrains++
 expect((yield* BoardReviewSession.checkInbox(db,sid))?.turn.promptID).toBe(next.id);expect(yield* SessionInput.promoteNextQueued(db,events,sid)).toBe(true);yield* BoardReviewSession.checkPromoted(db,sid)
 const brief=next.prompt.text,messageID=SessionMessage.ID.create(),callID='call_repair_fixture_'+messageID
 if(brief.includes('artifact JSON:')&&!brief.includes('entry stage returned no eligible record')){
  const reviewInput={validationRecordID:reviewValidation.id,workCard:reviewWorkCard,stage:'plan',verdict:reviewVerdict,findings:reviewVerdict==='APPROVE'?[]:[{id:'Q1',path:'docs/plan.md',line:1,message:'Fixture CSV plan omits explicit column ordering.',severity:'P1',confidence:'high',lens:'correctness-logic',class:'logic.invariant',node:'lucy-review-prove-quote',rule:'logic.invariant',trigger:'Column ordering not specified',rungs:['quote'],evidence:{kind:'quote',path:'docs/plan.md',startLine:1,endLine:1},status:'open'}],reviewMethodVersion:line(brief,'reviewMethodVersion: '),routingDigest:line(brief,'routingDigest: '),catalogDigest:line(brief,'catalogDigest: '),items:JSON.parse(brief.slice(brief.indexOf(HOST_OUTCOMES)+HOST_OUTCOMES.length).split('\n')[0]),artifact:JSON.parse(line(brief,'artifact JSON: ')!),checks:JSON.parse(line(brief,'checks JSON: ')!)}
  const running=SessionMessage.Assistant.make({id:messageID,type:'assistant',agent:'lucy',model:reviewModel,time:{created:time.created},content:[{type:'tool',id:callID,name:MaestroReviewTools.names.review,time:{created:time.created},state:{status:'running',input:reviewInput,structured:{},content:[]}}]});yield* appendAssistant(sid,running)
  const out=yield* Tool.settle(reviewRuntime.toolset[MaestroReviewTools.names.review],{type:'tool-call',id:callID,name:MaestroReviewTools.names.review,input:reviewInput},{sessionID:sid,agent:AgentV2.ID.make('lucy'),assistantMessageID:messageID,toolCallID:callID,model:reviewModel})
  const done=SessionMessage.Assistant.make({id:messageID,type:'assistant',agent:'lucy',model:reviewModel,time,finish:'tool-calls',content:[{type:'tool',id:callID,name:MaestroReviewTools.names.review,time,state:{status:'completed',input:reviewInput,structured:Schema.decodeUnknownSync(Schema.Record(Schema.String,Schema.Unknown))(out.structured),content:out.content}}]});const {id:_,type,...data}=Schema.encodeSync(SessionMessage.Message)(done);yield* db.update(SessionMessageTable).set({type,data}).where(eq(SessionMessageTable.id,messageID)).run().pipe(Effect.orDie)
  yield* appendAssistant(sid,SessionMessage.Assistant.make({id:SessionMessage.ID.create(),type:'assistant',agent:'lucy',model:reviewModel,finish:'stop',time,content:[{type:'text',id:'text',text:'recorded'}]}));return
 }
 yield* appendAssistant(sid,SessionMessage.Assistant.make({id:messageID,type:'assistant',agent:'lucy',model:reviewModel,finish:'stop',time,content:[{type:'text',id:'text',text:eligibleEntry()}]}))
}).pipe(Effect.orDie)}
reviewRuntime=MaestroReviewTools.runtime({services:{...full,atlas:{...full.atlas,skills:{...skills,list:()=>Effect.succeed(reviewSkills())}}},sessions:Option.some(sessions),execution:Option.some(controlled),gate:(ctx,owner,refusal)=>ctx.agent===owner?Effect.void:Effect.fail(new Tool.Failure({message:refusal})),processes,permission:reviewPermission,analyze:step=>Effect.succeed({checks:step.packs.map(p=>({id:p.id,pack:p.id,lane:p.lane,version:'fixture-controlled-repair',status:'pass' as const,workspaceExecuted:false})),items:{},retained:{uri:'fixture:controlled-repair',total:0,unread:{}}})})
const reviewSvc={...full,sessions,models,review:reviewRuntime}
const repair=yield* BoardNativeReview.settle(reviewSvc,{eventID:initial.eventID,validationRecordID:validation.id,model:reviewModel,tier:'quick'});if(repair.disposition!=='repair'||!('action' in repair)||!repair.action||!('state' in repair))return yield* Effect.die('Controlled exact FIX_FIRST required')
expect(repair.state.column).toBe('archie-plan');expect(repair.action.feedback).toContain('Column ordering not specified');expect(repair.actor.sessionID).not.toBe(child)
const fixSeq=yield* pin(repair.eventID)
const fixedPublic=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,fixSeq)
expect(fixedPublic).toMatchObject({kind:'verified',planRef:initial.planRef,review:{status:'changes-requested',receiptID:repair.receiptID,findings:[{path:'docs/plan.md',line:1,message:'Fixture CSV plan omits explicit column ordering.',severity:'P1'}]}})
if(tasksV2&&fixedPublic.kind==='verified'){expect(fixedPublic.tasks?.map(t=>t.definitionStatus)).toEqual(['repair-requested','repair-requested']);expect(fixedPublic.tasks?.map(t=>t.executionReadiness)).toEqual(['changes-required','changes-required']);expect(repair.state.taskGraph).toEqual(initial.state.taskGraph)}

expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,firstSeq)).toEqual(firstPublic)

const beforeReworkDrains=repairDrains
const againReview=yield* BoardNativeReview.settle(reviewSvc,{eventID:initial.eventID,validationRecordID:validation.id,model:reviewModel,tier:'quick'})
expect(againReview.eventID).toBe(repair.eventID);expect(repairDrains).toBe(beforeReworkDrains)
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
reviewValidation=newValidation;reviewWorkCard=newValidation.workCard;reviewVerdict="APPROVE"
const approved=yield* BoardNativeReview.settle(reviewSvc,{eventID:nextPlan.eventID,validationRecordID:newValidation.id,model:reviewModel,tier:"quick"})
if(approved.disposition!=="pass"||!("state" in approved))return yield* Effect.die("Expected controlled native approval")
expect(approved.state.column).toBe("backend");expect(approved.actor.sessionID).not.toBe(repair.actor.sessionID)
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
 const relay={create:(input:ArmCreate.Input)=>arm(ArmCreate.create(input)),holder:(token:RelayArm.Token)=>arm(ArmCreate.holder(token)),currentStep:(token:RelayArm.Token,binding:RelayArm.WorkflowBinding)=>arm(RelayWorkflowCurrentStep.read(token,binding)).pipe(Effect.mapError(error=>error instanceof RelayWorkflowBinding.Held?error:new RelayWorkflowBinding.Held({reason:'WORKFLOW_STATE_ACQUISITION'})))}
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

test("tasks-v3 exact reviewed selected workflow and physical Task scope with delegated stage",()=>formalPlan(true,true,true),45000)
