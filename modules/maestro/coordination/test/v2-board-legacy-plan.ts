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
import {reviewSkills,processNode,model,time,upstreamCard,backend,fixtureGit} from './v2-board-legacy-common'
import type {Prepared as PriorPrepared} from './v2-board-legacy-outer'
import {runPhase as runChild} from './v2-board-legacy-review'
export const prepare=(__incoming:PriorPrepared)=>Effect.gen(function*(){const {directory,mode}=__incoming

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
            __incoming.nativeEvidence=(input,writer)=>BoardNativeEvidence.verify({...planServices,governance,workflow:workflowEvidence,localArtifactPolicy},input,writer).pipe(Effect.mapError(e=>new Board.RefusedError({message:e.message})))
            __incoming.nativeClosure=(input,writer)=>BoardNativeIntegration.verifyClose({...planServices,workflow:workflowEvidence,localArtifactPolicy},input,writer).pipe(Effect.mapError(e=>new Board.RefusedError({message:e.message})))
            const planned = yield* MaestroPlanningTools.recordBoardPlan(planServices, publication, {
              eventID: event.id,
              authorMessageID: replyID,
            })
            if (mode === "revoke") {
              expect(
                yield* MaestroPlanningTools.recordBoardPlan(planServices, publication, {
                  eventID: event.id,
                  authorMessageID: replyID,
                }),
              ).toEqual(planned)
            }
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
return {noopExecution,db,reviewSessions,events,validation,workCard,reviewModel,store,board,maestro,planServices,skills,processes,reviewModels,planDispatch,directory,revision,gate,port,context,authoritySessionID,get mandateWitness(){return __incoming.mandateWitness},set mandateWitness(value){__incoming.mandateWitness=value},cli,filesystem,get workflowEvidence(){return workflowEvidence},set workflowEvidence(value){workflowEvidence=value},snap,mode,governance,get localArtifactPolicy(){return localArtifactPolicy},set localArtifactPolicy(value){localArtifactPolicy=value},get nativeEvidence(){return __incoming.nativeEvidence},set nativeEvidence(value){__incoming.nativeEvidence=value},get nativeClosure(){return __incoming.nativeClosure},set nativeClosure(value){__incoming.nativeClosure=value}}
})
export type Prepared=NonNullable<Effect.Success<ReturnType<typeof prepare>>>
export const runPhase=(__incoming:PriorPrepared)=>Effect.gen(function*(){const __next=yield* prepare(__incoming);if(__next)yield* runChild(__next)})
