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
import type {Prepared as PriorPrepared} from './v2-board-formal-backend-run'
export const runMatrix=(__incoming:PriorPrepared,...__args:Parameters<Parameters<typeof withTaskRunner>[2]>)=>Effect.gen(function*(){
const {full,skills,sessions,database,toolDirectory,frozen,reviewOp,reviewRequest,lead,db,taskScope,review,store,reviewModel,denied,authority,newValidation,approved,snap,board,cap,base,relay,toolChild,toolRequest,coreProjectID,planReader,op,policyDrift,env,arm,processes,port,dependent,approvedFile,fileText,svcTask,toolMandate,targetGit,cli,indexPath,beforeIndex,directory,managed,taskExec,armServices,stageSvc,runInput,models,pinnedFile,events,authorityWriter,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt,campaignReceipt}=__incoming
const [runner,execution,ports]=__args

     if(!ports)return yield* Effect.die('Native Lucy fixture ports absent')
     const runtime=MaestroReviewTools.runtime({services:{...full,atlas:{...full.atlas,skills:{...skills,list:()=>Effect.succeed(reviewSkills())}}},sessions:Option.some(sessions),execution:Option.some(execution),database,gate:ports.gate,permission:ports.permission,processes:ports.processes,analyze:step=>Effect.sync(()=>{__incoming.analyzes++;expect(step.worktree).toBe(toolDirectory);expect(step.base).toBe(frozen.receipt.baseSHA);expect(step.head).toBe(frozen.receipt.tree);return {checks:step.packs.map(p=>({id:p.id,pack:p.id,lane:p.lane,version:'fixture-controlled-native-task-review',status:'pass' as const,workspaceExecuted:false})),items:{},retained:{uri:'fixture:controlled-native-task-review',total:0,unread:{}}}})})
     yield* ports.tools.register(TaskGovernance.frontierTools(runtime.toolset)).pipe(Effect.orDie)
     const taskReviewSvc={...reviewOp,review:runtime,reviewHost:{sessions,execution}}
     const taskReview=yield* BoardNativeTaskMandate.reviewTaskCandidate(taskReviewSvc,reviewRequest)
     expect(taskReview.status).toBe('review-receipt-recorded-not-graded')
     if(taskReview.status!=='review-receipt-recorded-not-graded')return yield* Effect.die('Expected actual scripted native Task receipt')
     expect(taskReview.verdict).toBe('APPROVE');expect(taskReview.reviewerSessionID).toBe(lead);expect(taskReview.candidateEventID).toBe(frozen.eventID);expect(__incoming.nativeCalls).toBeGreaterThanOrEqual(3);expect(__incoming.analyzes).toBeGreaterThan(0);expect(__incoming.recordReturned).toBe(1)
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
     const beforeReplay=__incoming.nativeCalls,beforeAnalyzerReplay=__incoming.analyzes
     const original=yield* GovernanceRecordsV2.row(db,taskReceipt.id);if(!original)return yield* Effect.die('Private receipt event absent')
     yield* db.update(EventV2.EventTable).set({data:{...original.data,artifact:{...taskReceipt.artifact,sha256:'0'.repeat(64)}}}).where(eq(EventV2.EventTable.id,original.id)).run().pipe(Effect.orDie)
     expect(yield* denied(BoardNativeTaskMandate.reviewTaskCandidate(taskReviewSvc,reviewRequest))).toBe(true);expect(__incoming.nativeCalls).toBe(beforeReplay);expect(__incoming.analyzes).toBe(beforeAnalyzerReplay)
     yield* db.update(EventV2.EventTable).set({data:original.data}).where(eq(EventV2.EventTable.id,original.id)).run().pipe(Effect.orDie)

     expect(yield* BoardNativeTaskMandate.reviewTaskCandidate(taskReviewSvc,reviewRequest)).toEqual(taskReview);expect(__incoming.nativeCalls).toBe(beforeReplay);expect(__incoming.analyzes).toBe(beforeAnalyzerReplay)
     yield* db.update(BoardProjectTable).set({review_tier:'quick',review_accepted_unavailable:['unexpected-new-policy']}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
     expect(yield* denied(BoardNativeTaskMandate.reviewTaskCandidate(taskReviewSvc,reviewRequest))).toBe(true);expect(__incoming.nativeCalls).toBe(beforeReplay)
     yield* db.update(BoardProjectTable).set({review_accepted_unavailable:null}).where(eq(BoardProjectTable.id,snap.project.id)).run().pipe(Effect.orDie)
     expect(yield* BoardNativeTaskMandate.reviewTaskCandidate(taskReviewSvc,reviewRequest)).toEqual(taskReview)
     const reviewBoundState=(yield* board.nativeState('PLN',cap.issue!.number))!
     expect(reviewBoundState.taskRuns?.[base.taskID]?.phase).toBe('review-bound')
     expect(BoardNative.publicState(reviewBoundState).mandateWaiting).toBe(false)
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
     expect<unknown>(yield* BoardNativeTaskMandate.recordTaskReview(reviewOp,recordRequest)).toEqual(recordedReview)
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
     expect<unknown>(yield* BoardNativeTaskMandate.recordTaskReview(reviewOp,recordRequest)).toEqual(recordedReview)
     expect(__incoming.nativeCalls).toBe(beforeReplay);expect(__incoming.analyzes).toBe(beforeAnalyzerReplay)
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
       // The unavailable pinned-runtime branch must not depend on what the hosted Linux runner has installed.
       return yield* RelayWorkflowTransition.transition(input).pipe(Effect.provideService(ToolSafetySandboxRuntime.Source,undefined),Effect.provideService(RelayWorkflowTransition.NativeEvaluator,evaluator),Effect.provideService(ToolSafety.RuntimeProfile,profile),Effect.provideService(ToolSafety.NativeContext,native),Effect.provideService(BoardTaskWorkflowMandate.GradeCapability,gradeCapability))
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
     expect([transitions,packageTransports,deterministicCommands]).toEqual([1,0,0]);expect([controlledPrepared,controlledCommands,controlledPackage,controlledCold]).toEqual([1,1,1,1]);expect(__incoming.nativeCalls).toBe(beforeReplay);expect(__incoming.analyzes).toBe(beforeAnalyzerReplay)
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
     expect<unknown>(yield* BoardNativeTaskMandate.recordTaskReview(reviewOp,recordRequest)).toEqual(recordedReview)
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
     expect<unknown>(accepted.eventID).toBe(official.eventID)
     expect(accepted).toMatchObject({status:'accepted',taskID:base.taskID,commitSHA:expectedObject.commitSHA,acceptedRef})
     expect((yield* targetGit(['cat-file','commit',accepted.commitSHA])).stdout).toEqual(expectedObject.bytes)
     expect((yield* targetGit(['rev-parse','--verify',acceptedRef])).text().trim()).toBe(accepted.commitSHA)
     expect((yield* targetGit(['rev-parse','HEAD'])).text().trim()).toBe(frozen.receipt.baseSHA)
     expect(yield* Effect.promise(()=>fs.readFile(indexPath))).toEqual(beforeIndex)
     const closedJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
     expect(closedJournal.entries.filter(e=>e.kind==='task-accepted')).toMatchObject([{id:accepted.eventID,receiptRef:accepted.commitSHA,taskID:base.taskID,from:'backend',to:'backend'}])
     const acceptedTaskState=(yield* board.nativeState('PLN',cap.issue!.number))!
     expect(acceptedTaskState.column).toBe('backend')
     expect(BoardNative.publicState(acceptedTaskState).mandateWaiting).toBe(false)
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

return {prior:__incoming,depBase,accepted,acceptedRef,gradeReconcilePorts,acceptFromHost,acceptInput,historicalOnly,official,closedJournal,closedPlan,beforeReplay,beforeAnalyzerReplay,gradeRelay}
})
export type RootOutcome=Effect.Success<ReturnType<typeof runMatrix>>
