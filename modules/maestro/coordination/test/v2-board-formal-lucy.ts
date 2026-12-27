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
export const runPhase=(__incoming:PriorPrepared,...__args:Parameters<Parameters<typeof withTaskRunner>[2]>)=>Effect.gen(function*(){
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
     expect<unknown>(depChild.child.location.directory).toBe(depDir)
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
     expect(__incoming.nativeCalls).toBe(beforeReplay);expect(__incoming.analyzes).toBe(beforeAnalyzerReplay)
     if(!policyDrift&&process.env.ORCHESTRA_LOCAL_TESTS==='1'&&process.env.BOARD_NATIVE_TASK_DEPENDENT_FIXTURE_DB){
      const snapshotPath=process.env.BOARD_NATIVE_TASK_DEPENDENT_FIXTURE_DB
      if(!path.isAbsolute(snapshotPath))return yield* Effect.die('Dependent task fixture path must be absolute')
      yield* db.run(sql`VACUUM INTO ${snapshotPath}`).pipe(Effect.orDie)
     }
     // Real native dependent backend specialist execution observes the accepted API through its read tool.
     const depOutput=path.join(depDir,'src/export/report.txt'),depAPI=path.join(depDir,'src/schema/contract.txt'),depText='export columns: id,name\n'
     let depCalls=0
     const depEmit=(calls:ReadonlyArray<{id:string;name:string;input:Record<string,unknown>}>)=>Stream.fromIterable([LLMEvent.stepStart({index:0}),...calls.map(x=>LLMEvent.toolCall(x)),LLMEvent.stepFinish({index:0,reason:'tool-calls'}),LLMEvent.finish({reason:'tool-calls'})])
     yield* withTaskRunner({...runInput,child:depChild.child,commonDirectory:depReserved.reservation.boardOrigin.placement!.commonDirectory},req=>Stream.unwrap(Effect.sync(():Stream.Stream<LLMEvent,LLMError>=>{
      depCalls++;expect<unknown>(req.model.id).toBe(model.id);expect<unknown>(req.model.provider).toBe(model.providerID);expect(req.tools.every(t=>['read','write','edit'].includes(t.name))).toBe(true)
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
      yield* withTaskRunner({...runInput,child:depLead,commonDirectory:depReserved.reservation.boardOrigin.placement!.commonDirectory},req=>Stream.unwrap(Effect.sync(():Stream.Stream<LLMEvent,LLMError>=>{
       depLucyCalls++;expect<unknown>(req.model.id).toBe(reviewModel.id);expect<unknown>(req.model.provider).toBe(reviewModel.providerID);expect(req.tools.every(t=>['code_locate','code_query','code_search','review_history','review_analyze','review_probe','maestro_record_review','skill','discover_tools'].includes(t.name))).toBe(true)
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
         // As with the first Task, explicitly withhold the pinned sandbox source.
         return yield* RelayWorkflowTransition.transition(input).pipe(Effect.provideService(ToolSafetySandboxRuntime.Source,undefined),Effect.provideService(RelayWorkflowTransition.NativeEvaluator,evaluator),Effect.provideService(ToolSafety.RuntimeProfile,profile),Effect.provideService(ToolSafety.NativeContext,native),Effect.provideService(BoardTaskWorkflowMandate.GradeCapability,capability))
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
       const generalQueued=yield* BoardNativeTaskMandate.stageWPIntegration(generalSvc,generalReq);expect(generalQueued.status).toBe('queued');expect(generalQueued.promptID).toBe(generalPrepared.promptID);expect<unknown>(generalQueued.admittedSeq).toBe(generalPending?.admittedSeq);expect(yield* BoardNativeTaskMandate.stageWPIntegration(generalSvc,generalReq)).toEqual(generalQueued)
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
       yield* withTaskRunner({...runInput,child:actualGeneral,commonDirectory:chain.proof.commonDirectory},req=>Stream.unwrap(Effect.sync(()=>{generalCalls++;expect(generalCalls).toBe(1);expect<unknown>(req.model.id).toBe(generalReq.model.id);expect<unknown>(req.model.provider).toBe(generalReq.model.providerID);expect(req.tools).toHaveLength(0);const text=req.messages.filter(m=>m.role==='user').at(-1)?.content.flatMap(p=>p.type==='text'?[p.text]:[]).join('\n')??'';expect(text).toBe(exactGeneral.body);for(const item of [chain.chainRef,accepted.commitSHA,depAccepted.commitSHA,depGrade.proof.anchor,'src/schema/contract.txt','src/export/report.txt',...BoardNative.wpAxioms])expect(text).toContain(item);return taskAnswer(renderReport(report))})),(generalRunner,generalExecution)=>Effect.gen(function*(){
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

})
