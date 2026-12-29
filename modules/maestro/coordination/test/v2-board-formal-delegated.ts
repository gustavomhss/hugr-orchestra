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
import {reviewSkills,processNode,model,time,upstreamCard,fixtureGit} from './v2-board-formal-common'
import type {Prepared as PriorPrepared} from './v2-board-formal-task'
import {runPhase as runChild} from './v2-board-formal-backend'
export const prepare=(__incoming:PriorPrepared)=>Effect.gen(function*(){
const {svcTask,base,again,tasksV3,directory,managed,placement,auth,campaignReceipt,denied,taskChildId,taskExec,taskChild,armServices,port,stageSvc,db,relay,sessions,exactPrompt,proof,request,inbox,placementPorts,database,events,store,models,board,entries,cap,coreProjectID,authorityWriter,planReader,policyDrift,snap,dependent,cli,reviewModel,authority,processes,newValidation,full,skills,approved,env,arm,pinnedFile,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt,delegated}=__incoming
if(!delegated)return yield* Effect.die("Formal delegated scope changed")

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
return {tasksV3,placementPorts,relay,next,database,events,store,models,board,newReserved,entries,newMandate,stageSvc,denied,db,cap,nextRequest,coreProjectID,base,authorityWriter,planReader,policyDrift,svcTask,directory,managed,taskExec,armServices,port,snap,dependent,cli,reviewModel,sessions,authority,processes,newValidation,full,skills,approved,env,arm,pinnedFile,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt,campaignReceipt}
})
export type Prepared=NonNullable<Effect.Success<ReturnType<typeof prepare>>>
export const runPhase=(...args:Parameters<typeof prepare>)=>Effect.gen(function*(){const __next=yield* prepare(...args);if(!__next)return;const {tasksV3,placementPorts,relay,next,database,events,store,models,board,newReserved,entries,newMandate,stageSvc,denied,db,cap,nextRequest,coreProjectID,base,authorityWriter,planReader,policyDrift,svcTask,directory,managed,taskExec,armServices,port,snap,dependent,cli,reviewModel,sessions,authority,processes,newValidation,full,skills,approved,env,arm,pinnedFile,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt,campaignReceipt}=__next

  if(tasksV3&&placementPorts){if(!(yield* runChild(__next)))return}

return true
})
