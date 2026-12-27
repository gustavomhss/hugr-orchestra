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
import type {Prepared as PriorPrepared} from './v2-board-legacy-review'
export const runPhase=(__incoming:PriorPrepared)=>Effect.gen(function*(){const {servicesM,reserved,mandate,board,grant,authoritySessionID,request,db,events,port,directory,store,revision,cli,filesystem,validation,noopExecution,snap,planServices,reviewSessions,reviewModels,reviewRuntime,reviewModel,reviewResult,mode,governance,maestro}=__incoming

            __incoming.mandateWitness = (input) =>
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
            if (mode === "revoke") {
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
            }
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
            if (mode === "revoke") {
              expect(
                (yield* BoardNativeMandate.prepareExecution({ ...servicesM, sessions, models }, request)).bound,
              ).toEqual(bound)
            }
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
            if (mode === "revoke") {
              expect(yield* BoardArmV2.admit(armServices, bound)).toEqual(view)
            }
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
            if (mode === "revoke") {
              expect(
                (yield* NativeSession.admitBoard(db, sessions, store, backendRoute.intent, backendRoute.guard, {
                  resume: false,
                })).id,
              ).toBe(prompt)
              yield* WorkflowAdmissionV2.boardAuthority(servicesM, bound, false, true)
            }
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
            __incoming.state = (yield* board.nativeState("NAT", 1))!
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
            __incoming.workflowEvidence={observeHeld:workflow.observeHeld,verifyResolvedHeld:input=>MaestroWorkflowHostV2.resolveReviewHold(reviewHost,input,"verify"),verifyIntegratedCandidate:input=>MaestroWorkflowHostV2.resolveReviewHold(reviewHost,input,"integration")}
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
                expectedRevision: __incoming.state.revision,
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
            __incoming.reviewPhase = "code"
            const pathCheckedReview: Pick<typeof reviewRuntime, "governed"> = mode === "revoke" ? yield* Effect.gen(function*(){
              const foreignRoot = yield* worktree
              return {
              governed: (p, id, origin, host) => reviewRuntime.governed(p, id, origin && {
                ...origin,
                bindLead: x => Effect.gen(function* () {
                  const before = yield* board.nativeState("NAT", 1).pipe(Effect.orDie), drains = __incoming.reviewDrains
                  for (const worktree of [foreignRoot, "."]) {
                    const rejected = yield* Effect.exit(origin.bindLead({...x, artifact: {...x.artifact, worktree}}))
                    expect(Exit.isFailure(rejected)).toBe(true)
                    if (Exit.isFailure(rejected)) expect(String(rejected.cause)).toContain("Review artifact differs from original held bytes")
                    expect(yield* board.nativeState("NAT", 1).pipe(Effect.orDie)).toEqual(before)
                    expect(__incoming.reviewDrains).toBe(drains)
                  }
                  return yield* origin.bindLead({...x, artifact: {...x.artifact, worktree: x.artifact.worktree + path.sep + "."}})
                }),
              }, host),
              } satisfies Pick<typeof reviewRuntime, "governed">
            }) : reviewRuntime
            const codeReview = yield* BoardNativeReview.request(
              {
                ...planServices,
                board,
                sessions: reviewSessions,
                models: reviewModels,
                review: pathCheckedReview,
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
            if (mode === "revoke") {
              const beforeCodeReplay = __incoming.reviewDrains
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
              if(codeReplay.disposition==="blocked")return yield* Effect.die("Exact retained review receipt expected")
              expect(codeReplay.receiptID).toBe(codeReview.receiptID)
              expect(__incoming.reviewDrains).toBe(beforeCodeReplay)
              expect(yield* relay.currentStep(bound.token, bound.binding)).toEqual(repaired)
            }

            expect(yield* WorkflowRecordsV2.read(db, child)).toEqual(bound)
            __incoming.state = (yield* board.nativeState("NAT", 1))!
            yield* board.nativeCommand(
              {
                project: "NAT",
                number: 1,
                commandID: "code-review-repair",
                expectedRevision: __incoming.state.revision,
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
            if (mode === "revoke") {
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
            }
            const repairInput = yield* BoardNativeMandate.resumeExecution(resumeServices,repairRequest,{resume:false})
            expect(repairInput.bound).toEqual(bound)
            const repairPrompt = NativeSession.promptID(repairInput.route.intent)
            expect(repairPrompt).not.toBe(prompt)
            if (mode === "revoke") {
              expect((yield* BoardNativeMandate.resumeExecution(resumeServices,repairRequest,{resume:false})).admitted).toEqual(repairInput.admitted)
            }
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
              __incoming.state=(yield* board.nativeState("NAT",1))!
              yield* board.nativeCommand({project:"NAT",number:1,commandID:"backend-fixed",expectedRevision:__incoming.state.revision,action:fixedProof.action},fixedWriter)
              const fixedEvent=(yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.aggregate_id,`board-native:${snap.project.id}`)).all().pipe(Effect.orDie)).find(r=>r.data.commandID==="backend-fixed")
              if(!fixedEvent)return yield* Effect.die("missing corrected candidate event")
              __incoming.codeDecision.verdict="APPROVE"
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
              __incoming.state=(yield* board.nativeState("NAT",1))!
              const approveCommand={project:"NAT",number:1,commandID:"code-review-approved",expectedRevision:__incoming.state.revision,action:approval.action}
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({...approveCommand,commandID:"wrong-lucy-message"},{...approval.actor,messageID:SessionMessage.ID.create()})))).toBe(true)
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({...approveCommand,commandID:"wrong-lucy-call"},{...approval.actor,callID:"wrong-call"})))).toBe(true)
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({...approveCommand,commandID:"wrong-receipt",action:{...approval.action,receiptRef:codeReview.receiptID}},approval.actor)))).toBe(true)
              yield* Effect.promise(()=>fs.writeFile(path.join(directory,"src/alpha.ts"),"export const alpha = 4\n"))
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({...approveCommand,commandID:"changed-after-approval"},approval.actor)))).toBe(true)
              expect(yield* board.nativeState("NAT",1)).toEqual(__incoming.state)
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
              __incoming.state=(yield* board.nativeState("NAT",1))!
              yield* board.nativeCommand({project:"NAT",number:1,commandID:"bind-general",expectedRevision:__incoming.state.revision,action:{kind:"bind",seat:"general",sessionID:general.id,model}},maestro)
              __incoming.state=(yield* board.nativeState("NAT",1))!
              yield* board.nativeCommand({project:"NAT",number:1,commandID:"request-integration-report",expectedRevision:__incoming.state.revision,action:{kind:"message",toSeat:"general",text:"Inspect the exact accepted candidate without edits. Return integration-report JSON."}},maestro)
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
              __incoming.localArtifactPolicy=scope=>scope.boardProjectID===snap.project.id&&scope.issueID===snap.issues[0].id&&scope.candidateRef===exactCandidate?Effect.succeed({closureAuthority:"maestro" as const}):Effect.fail(new ToolFailure({message:"wrong local artifact scope"}))
              const integrationServices={...planServices,workflow:__incoming.workflowEvidence,localArtifactPolicy:__incoming.localArtifactPolicy}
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
              __incoming.state=(yield* board.nativeState("NAT",1))!
              const readyCommand={project:"NAT",number:1,commandID:"integration-ready",expectedRevision:__incoming.state.revision,action:frozen.action}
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
              const originalPolicy=__incoming.localArtifactPolicy
              __incoming.localArtifactPolicy=scope=>originalPolicy!(scope).pipe(Effect.as({closureAuthority:"owner" as const}))
              expect(Exit.isFailure(yield* Effect.exit(board.nativeCommand({...closeCommand,commandID:"owner-policy-required"},maestro)))).toBe(true)
              expect(yield* board.nativeState("NAT",1)).toEqual(ready)
              __incoming.localArtifactPolicy=originalPolicy
              const closed=yield* board.nativeCommand(closeCommand,maestro)
              expect(closed.column).toBe("finished")
              expect(closed.closureRef).toBe(frozen.receiptID)
              expect((yield* cli.run(["rev-parse","HEAD"],{cwd:directory})).text().trim()).toBe(artifact.base)
              expect((yield* cli.run(["cat-file","-t",artifactRef],{cwd:directory})).text().trim()).toBe("tree")
              expect(yield* board.nativeCommand(closeCommand,maestro)).toEqual(closed)
              expect((yield* board.nativeCommand({project:"NAT",number:2,commandID:"dependent-adopt",expectedRevision:-1,action:{kind:"adopt"}},maestro)).column).toBe("archie-plan")
              expect(yield* Effect.promise(()=>fs.readFile(ledgerFile,"utf8"))).toBe(ledger)
              __incoming.mandateWitness=undefined
              __incoming.nativeEvidence=undefined
              __incoming.nativeClosure=undefined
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
            __incoming.state = (yield* board.nativeState("NAT", 1))!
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
                expectedRevision: __incoming.state.revision,
                action: { kind: "mandate-revoke", mandateID: mandate.id, reason: "fixture owner revoked" },
              },
              owner,
            )
            expect(Exit.isFailure(yield* Effect.exit(BoardWorkflowMandate.checkInbox(db, bound)))).toBe(true)
            expect(
              Exit.isFailure(yield* Effect.exit(NativeSession.committedDelivery(db, board, store, boundRow.id))),
            ).toBe(true)
            expect((yield* NativeSession.historicalDelivery(db, store, boundRow.id)).reply?.replyID).toBe(lateReply)
            __incoming.state = (yield* board.nativeState("NAT", 1))!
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
                      expectedRevision: __incoming.state.revision,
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
            __incoming.mandateWitness = undefined
            __incoming.nativeEvidence=undefined
            __incoming.nativeClosure=undefined

})
