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
import type {Prepared as PriorPrepared} from './v2-board-formal-plan'
import {runProof} from './v2-board-formal-proof'
import {runReviewProof} from './v2-board-formal-review-proof'
import {runPhase as runChild} from './v2-board-formal-delegated'
export const prepare=(__incoming:PriorPrepared)=>Effect.gen(function*(){
const {approvedPublic,approved,nextPlan,authority,board,cap,newValidation,full,models,placementPorts,directory,coreProjectID,authorityRace,tasksV3,delegated,ownerReceipt,campaignReceipt,db,managed,setPolicy,ownerSelection,requiredCases,events,sessions,store,planReader,passSeq,prepareOnly,nextRevision,snap,publication,initial,planServices,port,services,appendAssistant,database,entries,policyDrift,cli,reviewModel,processes,skills,pinnedFile,reviewedPolicy,tasksV2,qualification}=__incoming
if(!tasksV2||approvedPublic.kind!=="verified")return yield* Effect.die("Formal task scope changed")

 expect(approvedPublic.tasks?.map(t=>t.definitionStatus)).toEqual(["plan-approved","plan-approved"])
 expect(approvedPublic.tasks?.map(t=>t.executionReadiness)).toEqual(["dependencies-satisfied","waiting-for-closure"])
 expect(approved.state.taskGraph).toEqual(nextPlan.state.taskGraph)
 expect(BoardNative.publicState(approved.state).mandateWaiting).toBe(false)
 const authorityWriter:Writer={kind:"seat",seat:"maestro",sessionID:authority,messageID:null,callID:null,model}
 expect(Exit.isFailure(yield* Effect.exit(board.nativeCommandWithHost({project:"PLN",number:cap.issue!.number,commandID:"task-proof-unqualified",expectedRevision:approved.state.revision,action:{kind:"mandate",planRef:nextPlan.planRef,validationRef:newValidation.id,reviewRef:approved.receiptID,model,prompt:"Fixture execution not authorized"}},authorityWriter,{verify:()=>Effect.fail(new Board.RefusedError({message:"No result"}))})))).toBe(true)
 expect(yield* board.nativeState("PLN",cap.issue!.number)).toEqual(approved.state)
 const svcTask={...full,models,placementPorts,location:{directory:AbsolutePath.make(directory),project:{id:coreProjectID,directory:AbsolutePath.make(directory)}},canonical:(id:string)=>id}
 const [rootTask,dependent]=approvedPublic.tasks!;const base={planRef:nextPlan.planRef,validationRef:newValidation.id,taskID:rootTask!.id,model}
 const denied=(op:Effect.Effect<unknown,unknown,never>)=>Effect.exit(op).pipe(Effect.map(Exit.isFailure))
if(authorityRace==='proof'){yield* runProof(__incoming,svcTask,base);return}
if(authorityRace==='review-proof'){yield* runReviewProof(__incoming,svcTask);return}
if(authorityRace){
 if(!tasksV3||!delegated||!placementPorts||!ownerReceipt||!campaignReceipt)return yield* Effect.die('Exact v3 owner campaign fixture required')
 const inputBefore=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),drainsBefore=__incoming.repairDrains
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
 const destination=BoardNative.taskPlacementDirectory(directory,proposal.id)
 managed.add(destination)
 yield* BoardNativeTaskMandate.place(svcTask,pi)
 expect(yield* Effect.promise(()=>fs.readFile(path.join(destination,'src/alpha.ts'),'utf8'))).toBe('export const alpha = 1\n')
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
  const auth=yield* BoardNativeTaskMandate.delegateAuthorization(svcTask,pi);expect<unknown>(auth.id).toBe(authID)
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
 expect(__incoming.repairDrains).toBe(drainsBefore)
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
  expect(p.id).toBe(coreProjectID);expect<unknown>(p.directory).toBe(dir)
  return yield* use(relay)
 })
 const ports:BoardNativeTaskPreparation.Ports={...svcTask,sessions,models,publication,withChild}
 const prep=(i:typeof request,extra:BoardNativeTaskPreparation.Ports=ports)=>BoardNativeTaskPreparation.prepare(extra,coreProjectID,cap.issue!.id,i,model)
 const drains=__incoming.repairDrains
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
 expect<unknown>(pending?.sessionID).toBe(partial.sessionID);expect(pending?.promotedSeq).toBeUndefined()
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
 expect(__incoming.repairDrains).toBe(drains)
 yield* board.settings('PLN',{budget_usd:0,reason:'Prepare replay resource hold'},'owner')
 expect(yield* denied(prep(request,retry))).toBe(true)
 yield* board.settings('PLN',{budget_usd:null,reason:'Restore prepare fixture'},'owner')
 yield* BoardNativeTaskMandate.revoke(svcTask,{project:'PLN',number:cap.issue!.number,taskID:base.taskID,mandateID:wanted.id,reason:'Controlled stop after queue'})
 expect(yield* denied(prep(request,retry))).toBe(true)
 expect(yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,SessionV2.ID.make(queued.sessionID))).all().pipe(Effect.orDie)).toEqual(nativeInput)
 return
}

 const beforeChildren=(yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='backend').length
 if(nextRevision.revision!=='v4')return yield* Effect.die('Exact V4 plan required')
 const wanted=BoardNative.taskMandateIntent({projectID:snap.project.id,issueID:cap.issue!.id,taskID:rootTask!.id,expectedTaskRevision:-1,campaignID:campaignReceipt?.scopeID??null,graph:approved.state.taskGraph!,reviewRef:approved.receiptID,plan:nextRevision,workCard:newValidation.workCard,model})

 const v2Campaign=!tasksV3&&delegated,v2Owner=!tasksV3&&!delegated
 if(qualification.startsWith('v2-campaign-')&&!v2Campaign)return yield* Effect.die('Expected exact v2 campaign proof scope')
 if(qualification==='v2-owner-compatibility-matrix'&&!v2Owner)return yield* Effect.die('Expected exact v2 explicit owner proof scope')
 const ownerMatrix=qualification==='v2-owner-compatibility-matrix'
 const grantMatrix=tasksV3||ownerMatrix||qualification==='v2-campaign-grant-reserve-matrix'
 const queueFaults=!v2Campaign||qualification==='v2-campaign-queue-fault-matrix'
 const again=yield* ((v2Campaign||v2Owner)&&qualification!=='v2-campaign-proposal-matrix'&&!ownerMatrix
  ? Effect.gen(function*(){
    // Actual native first generation. Exhaustive pre-grant proposal controls live in
    // the separately discovered v2 campaign proposal matrix (same initial approval).
    const proposal=yield* BoardNativeTaskMandate.propose(svcTask,base)
    expect(proposal.id).toBe(wanted.id)
    expect(proposal.action).toEqual(wanted.action)
    expect(proposal.state.taskRuns?.[rootTask!.id]).toMatchObject({revision:0,phase:'proposed',mandateID:wanted.id,planRef:nextPlan.planRef})
    expect(proposal.state.column).toBe('backend');expect(proposal.state.mandate).toBeUndefined()
    expect((yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='backend')).toHaveLength(beforeChildren)
    return proposal
  })
  : Effect.gen(function*(){
   expect(yield* denied(BoardNativeTaskMandate.propose(svcTask,{...base,taskID:dependent!.id}))).toBe(true)
   yield* board.settings('PLN',{budget_usd:0,reason:'Fixture cap'},'owner');expect(yield* denied(BoardNativeTaskMandate.propose(svcTask,base))).toBe(true);yield* board.settings('PLN',{budget_usd:null,reason:'Restore fixture'},'owner')
   yield* board.hold('PLN',cap.issue!.number,{hold:true});expect(yield* denied(BoardNativeTaskMandate.propose(svcTask,base))).toBe(true);yield* board.hold('PLN',cap.issue!.number,{hold:false})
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
   return again
  }))
 if(qualification==='v2-campaign-proposal-matrix'){
  expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,passSeq)).toEqual(approvedPublic)
  expect((yield* sessions.list()).filter(c=>c.parentID===authority&&c.agent==='backend')).toHaveLength(beforeChildren)
  return
 }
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
  expect(yield* Effect.promise(()=>fs.readFile(path.join(destination,'src/alpha.ts'),'utf8'))).toBe('export const alpha = 1\n')
  const dirty=path.join(destination,'fixture-dirty');yield* Effect.promise(()=>fs.writeFile(dirty,'must survive'))
  expect(yield* denied(BoardNativeTaskMandate.place(svcTask,input))).toBe(true);expect(yield* Effect.promise(()=>fs.readFile(dirty,'utf8'))).toBe('must survive')
  yield* Effect.promise(()=>fs.unlink(dirty))
  const result=yield* BoardNativeTaskMandate.place(svcTask,input)
  expect<unknown>(result.placement.directory).toBe(destination);expect<unknown>(result.placement.registrationID).toBe(registration?.registrationID)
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
 if(grantMatrix){
    yield* board.hold('PLN',cap.issue!.number,{hold:true});expect(yield* denied(BoardNativeTaskMandate.delegateAuthorization(svcTask,input))).toBe(true);yield* board.hold('PLN',cap.issue!.number,{hold:false})
    yield* board.settings('PLN',{budget_usd:0,reason:'Delegated cap fixture'},'owner');expect(yield* denied(BoardNativeTaskMandate.delegateAuthorization(svcTask,input))).toBe(true);yield* board.settings('PLN',{budget_usd:null,reason:'Restore delegated fixture'},'owner')
    const dependencyWP=(yield* board.issue({project:'PLN',title:'Unclosed grant prerequisite',reason:'Fixture grant dependency'})).issue!
    yield* db.insert(BoardDependencyTable).values({issue_id:cap.issue!.id,depends_on_id:dependencyWP.id}).run().pipe(Effect.orDie)
    expect(yield* denied(BoardNativeTaskMandate.delegateAuthorization(svcTask,input))).toBe(true)
    yield* db.delete(BoardDependencyTable).where(and(eq(BoardDependencyTable.issue_id,cap.issue!.id),eq(BoardDependencyTable.depends_on_id,dependencyWP.id))).run().pipe(Effect.orDie)
 }
   const a=yield* BoardNativeTaskMandate.delegateAuthorization(svcTask,input)
   expect(a).toMatchObject({methodVersion:'board-task-delegation-v1',authority:{kind:'campaign-acquisition',scopeEventID:campaignReceipt!.eventID,campaignID:campaignReceipt!.scopeID},boardOrigin:{taskID:rootTask!.id,mandateID:again.id,campaignID:campaignReceipt!.scopeID}})
   expect('approvalMessageID' in a).toBe(false)
 if(grantMatrix){
    expect(yield* BoardNativeTaskMandate.delegateAuthorization(svcTask,input)).toEqual(a)
 }
   expect(yield* GovernanceRecordsV2.readAuthorization(db,a.id,x=>x)).toBeUndefined()
   const approvalRows=yield* db.select({id:EventV2.EventTable.id}).from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,authority),inArray(EventV2.EventTable.type,[EventV2.versionedType(MaestroEvent.Approval.Presented.type,1),EventV2.versionedType(MaestroEvent.Approval.Decided.type,1)]))).all().pipe(Effect.orDie)
   expect(approvalRows).toHaveLength(0)

 if(grantMatrix){
    const other=SessionMessage.ID.create()
    yield* sessions.prompt({sessionID:authority,id:other,prompt:{text:'Separate user conversation, no decision on this Task'},delivery:'queue',resume:false});expect(yield* SessionInput.promoteNextQueued(db,events,authority)).toBe(true)
    expect((yield* BoardNativeTaskMandate.delegateAuthorization(svcTask,input)).id).toBe(a.id)
 }
   return a
 }):Effect.gen(function*(){
 expect(yield* denied(BoardNativeTaskMandate.delegateAuthorization(svcTask,{...base,mandateID:again.id}))).toBe(true)
 if(!newValidation.contextRecordID)return yield* Effect.die("Exact repaired plan context reference missing")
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
 if(delegated&&grantMatrix){
  const authRow=yield* GovernanceRecordsV2.row(db,auth.id)
  if(!authRow)return yield* Effect.die('Exact delegated grant row missing')
  const data=Schema.decodeUnknownSync(MaestroEvent.Authorization.GrantedV2.data)(authRow.data)
  yield* db.update(EventV2.EventTable).set({data:{...data,authority:{...data.authority,scopeEventID:'evt_foreign_scope'}}}).where(eq(EventV2.EventTable.id,authRow.id)).run().pipe(Effect.orDie)
  expect(yield* denied(BoardNativeTaskMandate.reserve(svcTask,request))).toBe(true)
  yield* db.update(EventV2.EventTable).set({data:authRow.data}).where(eq(EventV2.EventTable.id,authRow.id)).run().pipe(Effect.orDie)
 }
 const pendingReservation=grantMatrix?yield* Effect.gen(function*(){
  expect(yield* denied(GovernanceDispatchV2.reserve(svcTask,{sessionID:authority,authorizationID:auth.id,permission:[],requireCurrent:true}))).toBe(true)
  const raceBoard={...board,nativeCommandWithHost:(input:Parameters<typeof board.nativeCommandWithHost>[0],writer:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>board.settings('PLN',{budget_usd:0,reason:'Reservation commit race'},'owner').pipe(Effect.andThen(board.nativeCommandWithHost(input,writer,ports)))}
  expect(yield* denied(BoardNativeTaskMandate.reserve({...svcTask,board:raceBoard},request))).toBe(true)
  const pendingReservation=yield* GovernanceRecordsV2.row(db,GovernanceDispatchV2.reservationID(auth.id))
  expect(pendingReservation?.type).toBe(EventV2.versionedType(MaestroEvent.Dispatch.ReservedV4.type,4))
  expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[rootTask!.id]?.phase).toBe(tasksV3?'placed':'proposed')
  yield* board.settings('PLN',{budget_usd:null,reason:'Restore exact reservation retry'},'owner')
  return pendingReservation
 }):undefined
 const granted=yield* BoardNativeTaskMandate.reserve(svcTask,request)
 expect(granted.state.taskRuns?.[rootTask!.id]).toMatchObject({phase:'authorized',authorizationID:auth.id,sessionID:granted.reservation.childSessionID,reservationID:granted.reservation.id,mandateRevision:again.state.taskRuns?.[rootTask!.id]?.revision});expect(granted.state.column).toBe('backend');expect(granted.state.mandate).toBeUndefined()
 if(grantMatrix){
  expect<unknown>(granted.reservation.id).toBe(pendingReservation?.id)
  expect((yield* BoardNativeTaskMandate.reserve(svcTask,request)).reservation).toEqual(granted.reservation)
 }
 expect(yield* store.get(SessionV2.ID.make(granted.reservation.childSessionID))).toBeUndefined()
 if(grantMatrix){
  expect(yield* denied(BoardWorkflowMandate.boundForSession(db,granted.reservation.childSessionID))).toBe(true)
  expect(yield* denied(BoardWorkflowMandate.checkPrompt(db,{sessionID:granted.reservation.childSessionID,messageID:'msg_adversarial_task',prompt:Prompt.make({text:'Execute now'}),delivery:'queue'}))).toBe(true)
  expect(yield* denied(BoardNativeTaskMandate.reserve(svcTask,{...request,taskID:dependent!.id}))).toBe(true)
 }
 const countBefore=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).entries.filter(e=>e.kind==='task-authorize').length;expect(countBefore).toBe(1)
 const taskExec={...svcTask,sessions,models}
 const reservedID=SessionV2.ID.make(granted.reservation.childSessionID)
 if(grantMatrix){
  expect(yield* denied(sessions.create({id:reservedID,parentID:authority,agent:AgentV2.ID.make('backend'),model,location:(yield* store.get(authority))!.location},{inheritParentPlacement:true}))).toBe(true)
  const interruptedBind={...board,nativeCommandWithHost:(input:Parameters<typeof board.nativeCommandWithHost>[0],writer:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>board.hold('PLN',cap.issue!.number,{hold:true}).pipe(Effect.andThen(board.nativeCommandWithHost(input,writer,ports)))}
  expect(yield* denied(BoardNativeTaskMandate.prepareExecution({...taskExec,board:interruptedBind},request))).toBe(true)
  expect((yield* store.get(reservedID))?.id).toBe(reservedID)
  expect(yield* sessions.context(reservedID)).toHaveLength(0)
  expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[rootTask!.id]?.phase).toBe('authorized')
  yield* board.hold('PLN',cap.issue!.number,{hold:false})
 }
 const taskChild=yield* BoardNativeTaskMandate.prepareExecution(taskExec,request)
 const taskChildId=taskChild.child.id
 expect<unknown>(taskChildId).toBe(granted.reservation.childSessionID)
 expect(taskChild.child.parentID).toBe(authority)
 expect<unknown>(taskChild.child.agent).toBe('backend');expect(taskChild.child.model).toEqual(model)
 expect<unknown>(taskChild.bound.binding.logicalTaskID).toBe((yield* LogicalTaskV2.read(svcTask,taskChildId))?.taskId);expect(taskChild.bound.binding.logicalTaskID).not.toBe(rootTask!.id)
 expect(taskChild.bound.origin).toMatchObject({kind:'board-native-task',taskID:rootTask!.id,mandateID:again.id,authorizationID:auth.id,reservationID:granted.reservation.id})
 if(tasksV3){expect(taskChild.bound.binding.definition.writePaths).toEqual(['src/schema']);expect(nextRevision.workflowBinding.writePaths).toEqual(['src']);expect(WriteRootsV2.read(yield* store.permissions(taskChildId))).toEqual([path.join(placement!.directory,'src/schema')]);expect(taskChild.child.location.directory).toBe(placement!.directory)}
 expect((yield* board.nativeState('PLN',cap.issue!.number))?.taskRuns?.[rootTask!.id]).toMatchObject({phase:'bound',sessionID:taskChildId,authorizationRevision:granted.state.taskRuns?.[rootTask!.id]?.revision})
 if(grantMatrix){
  expect((yield* BoardNativeTaskMandate.prepareExecution(taskExec,request)).bound).toEqual(taskChild.bound)
 }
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
 if(grantMatrix){
  expect(yield* BoardArmV2.admitTask(armServices,taskChild.bound)).toEqual(armView)
 }
 expect(yield* WorkflowRecordsV2.readTask(db,taskChildId)).toEqual(taskChild.bound)
 if(grantMatrix){
  expect(yield* denied(WorkflowRecordsV2.read(db,taskChildId))).toBe(true)
  expect(yield* denied(WorkflowRecordsV2.holders(db,taskChild.bound.token))).toBe(true)
  expect(yield* denied(BoardWorkflowMandate.boundForSession(db,taskChildId))).toBe(true)
  expect(yield* denied(sessions.prompt({id:SessionMessage.ID.make(taskChild.bound.origin.promptID),sessionID:taskChildId,prompt:{text:again.action.prompt},delivery:'queue',resume:false}))).toBe(true)
  expect(yield* denied(sessions.resume(taskChildId))).toBe(true);expect(yield* denied(sessions.generate({sessionID:taskChildId,prompt:'must not run'}))).toBe(true);expect(yield* denied(sessions.compact({sessionID:taskChildId}))).toBe(true);expect(yield* denied(sessions.shell({sessionID:taskChildId,command:'printf no'}))).toBe(true);expect(yield* denied(sessions.synthetic({sessionID:taskChildId,text:'must not change task context',resume:false}))).toBe(true)
 }
 expect(yield* sessions.context(taskChildId)).toHaveLength(0)
 expect(yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,taskChildId)).all().pipe(Effect.orDie)).toHaveLength(0)
 const taskAt=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,taskAt)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'bound'},{executionReadiness:'waiting-for-closure'}]})
 if(grantMatrix){
  expect(yield* denied(BoardTaskWorkflowMandate.pristine(db,{...taskChild.bound,origin:{...taskChild.bound.origin,definitionHash:'0'.repeat(64)}}))).toBe(true)
 }
 if(ownerMatrix||(v2Campaign&&qualification!=='v2-campaign-queue-generation-matrix'&&qualification!=='v2-campaign-queue-fault-matrix')){
  // The named original and grant boundary case both reach the genuine pristine
  // native arm with no input/promotion. A separate same-authority case runs the
  // entire queued admission/revoke/new-generation stale proof below.
  expect((yield* relay.currentStep(taskChild.bound.token,taskChild.bound.binding)).ledgerSeq).toBe(-1)
  expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,passSeq)).toEqual(approvedPublic)
  return
 }
 const stageSvc={...taskExec,relay}
 const exactPrompt={sessionID:taskChildId,id:SessionMessage.ID.make(taskChild.bound.origin.promptID),prompt:{text:again.action.prompt},delivery:'queue' as const,resume:false}
 const prior=queueFaults?yield* Effect.gen(function*(){
 expect(yield* denied(sessions.prompt(exactPrompt,{beforeCommit:Effect.void,beforeReconcile:Effect.void}))).toBe(true)
 expect(yield* denied(sessions.prompt({...exactPrompt,sessionID:authority}))).toBe(true)
 const capRace={...stageSvc,sessions:{...sessions,prompt:(i:Parameters<typeof sessions.prompt>[0],o:Parameters<typeof sessions.prompt>[1])=>board.settings('PLN',{budget_usd:0,reason:'Fixture task stage race'},'owner').pipe(Effect.orDie,Effect.andThen(sessions.prompt(i,o)))}}
 expect(yield* denied(BoardNativeTaskMandate.stageExecution(capRace,request))).toBe(true);expect(yield* SessionInput.find(db,taskChild.bound.origin.promptID)).toBeUndefined();yield* board.settings('PLN',{budget_usd:null,reason:'Restore fixture stage resource'},'owner')
 const lost={...stageSvc,sessions:{...sessions,prompt:(i:Parameters<typeof sessions.prompt>[0],o:Parameters<typeof sessions.prompt>[1])=>sessions.prompt(i,o).pipe(Effect.andThen(Effect.die('Controlled lost stage acknowledgement after native commit')))}}
 expect(yield* denied(BoardNativeTaskMandate.stageExecution(lost,request))).toBe(true)
 const prior=yield* SessionInput.find(db,taskChild.bound.origin.promptID);expect(prior?.promotedSeq).toBeUndefined();expect(prior?.sessionID).toBe(taskChildId)
 expect((yield* board.nativeJournal(coreProjectID,cap.issue!.id)).entries.filter(e=>e.kind==='task-queued')).toHaveLength(0)
  return prior
 }):undefined
 const beforeQueue=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
 const observedBefore=yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,beforeQueue)
 expect(observedBefore).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'bound'},{executionReadiness:'waiting-for-closure'}]})
 if(observedBefore.kind==='verified')expect(observedBefore.tasks?.[0]?.taskAdmission).toBeUndefined()
 const staged=yield* BoardNativeTaskMandate.stageExecution(stageSvc,request)
 expect(staged).toMatchObject({sessionID:taskChildId,token:taskChild.bound.token,taskID:rootTask!.id,promptID:taskChild.bound.origin.promptID,status:'queued',...(queueFaults?{admittedSeq:prior?.admittedSeq}:{})})
 if(queueFaults)expect(yield* BoardNativeTaskMandate.stageExecution(stageSvc,request)).toEqual(staged)
 const queueJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
 expect(queueJournal.entries.filter(e=>e.kind==='task-queued')).toMatchObject([{id:staged.eventID,taskID:rootTask!.id,receiptRef:staged.promptID}])
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,queueJournal.through!)).toMatchObject({kind:'verified',tasks:[{taskMandateStatus:'queued',taskAdmission:{eventID:staged.eventID,promptID:staged.promptID,admittedSeq:staged.admittedSeq}},{executionReadiness:'waiting-for-closure'}]})
 expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,beforeQueue)).toEqual(observedBefore)
 const inbox=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,taskChildId)).all().pipe(Effect.orDie)
 expect(inbox).toHaveLength(1);expect(inbox[0]).toMatchObject({id:taskChild.bound.origin.promptID,wake_requested:false,promoted_seq:null,prompt_context:null});expect(inbox[0]!.prompt.text).toBe(again.action.prompt);expect(inbox[0]!.admitted_seq).toBe(staged.admittedSeq)
 expect(yield* sessions.context(taskChildId)).toHaveLength(0)
 if(queueFaults){
 expect(yield* denied(BoardNativeTaskMandate.prepareExecution(taskExec,request))).toBe(true)
 expect(yield* denied(BoardArmV2.admitTask(armServices,taskChild.bound))).toBe(true)
 expect(yield* denied(sessions.prompt(exactPrompt))).toBe(true);expect(yield* denied(sessions.resume(taskChildId))).toBe(true);expect(yield* denied(BoardWorkflowMandate.boundForSession(db,taskChildId))).toBe(true)
 expect((yield* relay.currentStep(taskChild.bound.token,taskChild.bound.binding)).ledgerSeq).toBe(-1)
 }
 const proof=yield* BoardTaskWorkflowMandate.authorizeStage(db,taskChild.bound,relay)
 if(queueFaults){
 expect(yield* denied(sessions.prompt({...exactPrompt,prompt:{text:'wrong'}},proof.options))).toBe(true)
 expect(yield* denied(sessions.prompt({...exactPrompt,resume:true},proof.options))).toBe(true)


 }
 if(qualification==='v2-campaign-queue-fault-matrix'){
  expect(yield* BoardNativePlanRead.read(planReader,coreProjectID,cap.issue!.id,passSeq)).toEqual(approvedPublic)
  expect((yield* relay.currentStep(taskChild.bound.token,taskChild.bound.binding)).ledgerSeq).toBe(-1)
  return
 }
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
return {delegated,svcTask,base,again,tasksV3,directory,managed,placement,auth,campaignReceipt,denied,taskChildId,taskExec,taskChild,armServices,port,stageSvc,db,relay,sessions,exactPrompt,proof,request,inbox,placementPorts,database,events,store,models,board,entries,cap,coreProjectID,authorityWriter,planReader,policyDrift,snap,dependent,cli,reviewModel,authority,processes,newValidation,full,skills,approved,env,arm,pinnedFile,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt}
})
export type Prepared=NonNullable<Effect.Success<ReturnType<typeof prepare>>>
export const runPhase=(...args:Parameters<typeof prepare>)=>Effect.gen(function*(){const __next=yield* prepare(...args);if(!__next)return;const {delegated,svcTask,base,again,tasksV3,directory,managed,placement,auth,campaignReceipt,denied,taskChildId,taskExec,taskChild,armServices,port,stageSvc,db,relay,sessions,exactPrompt,proof,request,inbox,placementPorts,database,events,store,models,board,entries,cap,coreProjectID,authorityWriter,planReader,policyDrift,snap,dependent,cli,reviewModel,authority,processes,newValidation,full,skills,approved,env,arm,pinnedFile,reviewedPolicy,services,ownerSelection,requiredCases,setPolicy,ownerReceipt}=__next

 if(delegated){if(!(yield* runChild(__next)))return}


return true
})
