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
import type {Prepared as PriorPrepared} from './v2-board-formal-delegated'
import {runPhase as runChild} from './v2-board-formal-backend-run'
export const prepare=(__incoming:PriorPrepared)=>Effect.gen(function*(){
const {relay,next,database,events,store,models,board,placementPorts,newReserved,entries,newMandate,stageSvc,denied,db,cap,nextRequest,coreProjectID,base,authorityWriter,planReader,policyDrift,svcTask,directory,managed,taskExec,armServices,port,snap,dependent,cli,reviewModel,sessions,authority,processes,newValidation,full,skills,approved,env,arm,pinnedFile,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt,campaignReceipt,tasksV3}=__incoming
if(!tasksV3||!placementPorts)return yield* Effect.die("Formal physical task scope changed")

   let calls=0
   const instructions=(yield* relay.currentStep(next.bound.token,next.bound.binding,next.child.location.directory)).instructions
   const runInput={database,events,store,models,board,projects:placementPorts.projects,child:next.child,commonDirectory:newReserved.reservation.boardOrigin.placement!.commonDirectory,entries}
   yield* withTaskRunner(runInput,req=>Stream.unwrap(Effect.sync(()=>{
    calls++;expect(req.tools).toHaveLength(0);expect<unknown>(req.model.id).toBe(model.id);expect<unknown>(req.model.provider).toBe(model.providerID)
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
return {runInput,toolChild,toolReserved,get toolCalls(){return toolCalls},set toolCalls(value){toolCalls=value},fileText,stageSvc,denied,toolRequest,board,cap,base,coreProjectID,db,toolDirectory,relay,snap,dependent,planReader,approvedFile,foreignFile,directory,placementPorts,toolPlacement,toolMandate,cli,authorityWriter,reviewModel,sessions,models,authority,store,events,processes,newValidation,full,skills,database,approved,policyDrift,env,arm,port,svcTask,managed,taskExec,armServices,pinnedFile,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt,campaignReceipt}
})
export type Prepared=NonNullable<Effect.Success<ReturnType<typeof prepare>>>
export const runPhase=(...args:Parameters<typeof prepare>)=>Effect.gen(function*(){const __next=yield* prepare(...args);if(!__next)return;const {runInput,toolChild,toolReserved,fileText,stageSvc,denied,toolRequest,board,cap,base,coreProjectID,db,toolDirectory,relay,snap,dependent,planReader,approvedFile,foreignFile,directory,placementPorts,toolPlacement,toolMandate,cli,authorityWriter,reviewModel,sessions,models,authority,store,events,processes,newValidation,full,skills,database,approved,policyDrift,env,arm,port,svcTask,managed,taskExec,armServices,pinnedFile,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt,campaignReceipt}=__next

   yield* withTaskRunner({...runInput,child:toolChild.child,commonDirectory:toolReserved.reservation.boardOrigin.placement!.commonDirectory},req=>Stream.unwrap(Effect.sync(():Stream.Stream<LLMEvent,LLMError>=>{
    __next.toolCalls++
    expect<unknown>(req.model.id).toBe(model.id);expect<unknown>(req.model.provider).toBe(model.providerID)
    expect(req.tools.map(t=>t.name)).toContain('write');expect(req.tools.every(t=>['read','write','edit'].includes(t.name))).toBe(true)
    if(__next.toolCalls===1)return Stream.fromIterable([LLMEvent.stepStart({index:0}),LLMEvent.toolCall({id:'schema-write',name:'write',input:{path:'src/schema/contract.txt',content:fileText}}),LLMEvent.toolCall({id:'foreign-write',name:'write',input:{path:'src/export/forbidden.txt',content:'must not exist'}}),LLMEvent.stepFinish({index:0,reason:'tool-calls'}),LLMEvent.finish({reason:'tool-calls'})])
    const tools=req.messages.flatMap(m=>m.role==='tool'?m.content:[]).filter(p=>p.type==='tool-result')
    const ok=tools.find(t=>t.id==='schema-write'),bad=tools.find(t=>t.id==='foreign-write')
    expect(ok?.result.type).not.toBe('error');expect(ok).toBeDefined();expect(bad?.result.type).toBe('error')
    return taskAnswer('Controlled Task wrote the reviewed schema only.')
   })),(runner,execution)=>Effect.gen(function*(){yield* runChild(__next,runner,execution)}))

return true
})
