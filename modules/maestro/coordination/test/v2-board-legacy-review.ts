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
import type {Prepared as PriorPrepared} from './v2-board-legacy-plan'
import {runPhase as runChild} from './v2-board-legacy-execution'
export const prepare=(__incoming:PriorPrepared)=>Effect.gen(function*(){const {noopExecution,db,reviewSessions,events,validation,workCard,reviewModel,store,board,maestro,planServices,skills,processes,reviewModels,planDispatch,directory,revision,gate,port,context,authoritySessionID,cli,filesystem,snap,mode,governance}=__incoming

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
            if (mode === "revoke") {
              const beforePlanReplay = reviewDrains
              const planReplay = yield* BoardNativeReview.request(
                { ...planServices, board, sessions: reviewSessions, models: reviewModels, review: reviewRuntime },
                { eventID: planDispatch.id, validationRecordID: validation.id, model: reviewModel, tier: "quick" },
              )
              if(planReplay.disposition==="blocked")return yield* Effect.die("Exact retained review receipt expected")
              expect(planReplay.receiptID).toBe(reviewResult.receiptID)
              expect(reviewDrains).toBe(beforePlanReplay)
            }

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
            if (mode === "revoke") {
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
            }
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
            if (mode === "revoke") {
              expect((yield* BoardNativeMandate.reserve(servicesM, request)).reservation).toEqual(reserved.reservation)
            }
return {get mandateWitness(){return __incoming.mandateWitness},set mandateWitness(value){__incoming.mandateWitness=value},servicesM,reserved,mandate,board,grant,authoritySessionID,request,db,events,port,directory,store,revision,cli,filesystem,get state(){return state},set state(value){state=value},validation,noopExecution,get workflowEvidence(){return __incoming.workflowEvidence},set workflowEvidence(value){__incoming.workflowEvidence=value},snap,get reviewPhase(){return reviewPhase},set reviewPhase(value){reviewPhase=value},planServices,reviewSessions,reviewModels,reviewRuntime,reviewModel,reviewResult,get reviewDrains(){return reviewDrains},set reviewDrains(value){reviewDrains=value},mode,governance,get codeDecision(){return codeDecision},set codeDecision(value){codeDecision=value},maestro,get localArtifactPolicy(){return __incoming.localArtifactPolicy},set localArtifactPolicy(value){__incoming.localArtifactPolicy=value},get nativeEvidence(){return __incoming.nativeEvidence},set nativeEvidence(value){__incoming.nativeEvidence=value},get nativeClosure(){return __incoming.nativeClosure},set nativeClosure(value){__incoming.nativeClosure=value}}
})
export type Prepared=NonNullable<Effect.Success<ReturnType<typeof prepare>>>
export const runPhase=(__incoming:PriorPrepared)=>Effect.gen(function*(){const __next=yield* prepare(__incoming);if(__next)yield* runChild(__next)})
