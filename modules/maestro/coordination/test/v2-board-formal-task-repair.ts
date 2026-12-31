import {expect} from 'bun:test'
import fs from 'node:fs/promises'
import {Effect,Option} from 'effect'
import {AppProcess} from '@orchestra/core/process'
import {BoardNative} from '@orchestra/core/board/native'
import {EventV2} from '@orchestra/core/event'
import {BoardTaskWorkflowMandate} from '@orchestra/core/board/task-workflow-mandate'
import {PermissionV2} from '@orchestra/core/permission'
import {RelayWorkflowBinding} from '@orchestra/core/relay-workflow-binding'
import {RelayWorkflowEvaluator} from '@orchestra/core/relay-workflow-evaluator'
import {RelayWorkflowTransition} from '@orchestra/core/relay-workflow-transition'
import {SessionInput,SessionV2} from '@orchestra/core/session'
import {SessionMessage} from '@orchestra/core/session/message'
import {TaskGovernance} from '@orchestra/core/tool/task-governance'
import {GateShell} from '@orchestra/relay/gate/shell'
import {run} from '@orchestra/relay/test/arm-harness'
import type {Requirements} from '@orchestra/relay/test/arm-harness'
import type {Writer} from '@orchestra/schema/board'
import {BoardNativeTaskMandate} from '../src/v2/board-native-task-mandate'
import {BoardNativeTaskPreparation} from '../src/v2/board-native-task-preparation'
import {BoardNativePlanRead} from '../src/v2/board-native-plan-read'
import {MaestroReviewTools} from '../src/v2/tools/review'
import {MaestroReviewRecords} from '../src/v2/tools/review-records'
import {WorkflowSettlementV2} from '../src/v2/workflow/settlement'
import {withTaskRunner} from './fixture/board-task-runner'
import {reviewSkills} from './v2-board-formal-common'
import type {Prepared} from './v2-board-formal-backend-run'

// Fixture models/analyzers and deterministic check results are controlled; the actual
// native SessionRunner, journal/proofs, Git refs, and signed Relay ledger are used.
export const recordReview=(p:Prepared,...args:Parameters<Parameters<typeof withTaskRunner>[2]>)=>Effect.gen(function*(){
 const [,execution,ports]=args
 if(!ports)return yield* Effect.die('Native review fixture ports required')
 const runtime=MaestroReviewTools.runtime({services:{...p.full,atlas:{...p.full.atlas,skills:{...p.skills,list:()=>Effect.succeed(reviewSkills())}}},sessions:Option.some(p.sessions),execution:Option.some(execution),database:p.database,gate:ports.gate,permission:ports.permission,processes:ports.processes,analyze:step=>Effect.sync(()=>{
  p.analyzes++;expect(step.worktree).toBe(p.toolDirectory);expect(step.base).toBe(p.frozen.receipt.baseSHA);expect(step.head).toBe(p.frozen.receipt.tree)
  return {checks:step.packs.map(x=>({id:x.id,pack:x.id,lane:x.lane,version:'controlled-repair-fixture',status:'pass' as const,workspaceExecuted:false})),items:{},retained:{uri:'fixture:controlled-repair',total:0,unread:{}}}
 })})
 yield* ports.tools.register(TaskGovernance.frontierTools(runtime.toolset)).pipe(Effect.orDie)
 const result=yield* BoardNativeTaskMandate.reviewTaskCandidate({...p.reviewOp,review:runtime,reviewHost:{sessions:p.sessions,execution}},p.reviewRequest)
 if(result.status!=='review-receipt-recorded-not-graded')return yield* Effect.die('Actual native independent review required')
 const receipt=yield* MaestroReviewRecords.readTaskReview(p.db,result.receiptID)
 if(!receipt)return yield* Effect.die('Native Task receipt missing')
 expect(receipt.artifact.headSHA).toBe(p.frozen.receipt.tree);expect(receipt.taskOrigin.reviewerSessionID).toBe(p.lead);expect(receipt.taskOrigin.dispatchEventID).toBe(p.frozen.eventID)
 const proof=yield* BoardNative.taskReviewNativeProof(p.db,receipt.id)
 const recorded=yield* BoardNativeTaskMandate.recordRetainedTaskReview(p.reviewOp,p.toolRequest)
 expect(recorded).toMatchObject({status:'review-recorded-ungraded',receiptID:receipt.id,verdict:receipt.verdict})
 return {receipt,recorded,proof,permission:ports.permission}
})
type Reviewed=Effect.Success<ReturnType<typeof recordReview>>

const signedGrade=(p:Prepared,review:Reviewed,negative:boolean)=>Effect.gen(function*(){
 const {board,cap,base,db,toolChild,toolDirectory,relay,env,arm,coreProjectID,authority}=p
 const current=(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![base.taskID]!,settlement=current.reviewResult!.settlement
 expect(current.reviewResult?.verdict).toBe(negative?'FIX_FIRST':'APPROVE')
 const before=yield* relay.currentStep(toolChild.bound.token,toolChild.bound.binding,toolDirectory)
 expect(before.attempt).toBe(settlement.expected.attempt);expect(before.ledgerSeq).toBe(settlement.expected.ledgerSeq)
 let commands=0,cold=0,packageChecks=0
 // Use signed native evaluator, but do not execute any actual shell/package command outside its sandbox.
 const input:RelayWorkflowTransition.Input={token:toolChild.bound.token,binding:toolChild.bound.binding,settlement,agentID:toolChild.bound.executionSessionID,
  revalidate:()=>Effect.gen(function*(){
   yield* BoardTaskWorkflowMandate.current(db,toolChild.bound)
   expect(yield* BoardNativeTaskMandate.verifyFrozenTaskCandidate(p.reviewOp,p.toolRequest)).toEqual(p.frozen)
   expect(yield* BoardNative.taskReviewNativeProof(db,review.receipt.id)).toEqual(review.proof)
   expect((yield* RelayWorkflowBinding.revalidate(p.port,toolChild.bound.binding.definition)).definition).toEqual(toolChild.bound.binding.definition)
  }).pipe(Effect.mapError(e=>e instanceof RelayWorkflowBinding.Held?e:new RelayWorkflowBinding.Held({reason:'CONTROLLED_REPAIR_FIXTURE_REVALIDATION'}))),
  hostChecks:new Map([
   // Negative fixture package FAIL is controlled and never masquerades as an actual passing observation.
   ['package-verification',WorkflowSettlementV2.adapt(Effect.sync(()=>{packageChecks++;return negative?{status:'fail' as const,exitCode:1}:{status:'pass' as const,exitCode:0}}),{projectID:coreProjectID,sessionID:authority},'controlled-repair-package-fixture')],
   ['cold-review',WorkflowSettlementV2.adapt(BoardNative.taskReviewNativeProof(db,review.receipt.id).pipe(Effect.tap(proof=>Effect.sync(()=>{expect(proof).toEqual(review.proof);cold++})),Effect.as(negative?{status:'fail' as const,exitCode:1}:{status:'pass' as const,exitCode:0})),{projectID:coreProjectID,sessionID:authority},review.receipt.id)]
  ])}
 const authorityGuard=negative?BoardTaskWorkflowMandate.withRepairGrade:BoardTaskWorkflowMandate.withGrade
 // A real signed transition is required: the preparation/grade record can't accept a fabricated witness.
 const evaluation=yield* Effect.promise(()=>run(env,Effect.result(authorityGuard(db,toolChild.bound,settlement,input.revalidate(),Effect.gen(function*(){
  const context=yield* Effect.context<Requirements>()
  const evaluator:RelayWorkflowTransition.Evaluator={evaluate:(plain,boundary)=>RelayWorkflowEvaluator.native.evaluate({...plain,binding:input.binding,settlement},boundary).pipe(Effect.provideService(GateShell.Service,{run:x=>Effect.sync(()=>{expect(x.program).toBe('true');expect(x.cwd).toBe(toolDirectory);commands++;return {exitCode:0,output:'controlled repair fixture only'}})}),Effect.provide(context)),reconcile:(pending,checkpoint)=>RelayWorkflowEvaluator.native.reconcile(pending,checkpoint).pipe(Effect.provide(context))}
  return yield* RelayWorkflowTransition.transition(input).pipe(Effect.provideService(RelayWorkflowTransition.NativeEvaluator,evaluator))
 }))),{key:'board-task-arm-fixture'})).pipe(Effect.flatMap(r=>r._tag==='Success'?Effect.succeed(r.success):Effect.fail(r.failure)))
 expect([commands,cold,packageChecks]).toEqual([1,1,1])
 const view=yield* relay.currentStep(toolChild.bound.token,toolChild.bound.binding,toolDirectory)
 const signed=yield* arm(RelayWorkflowEvaluator.settledReceipt({token:toolChild.bound.token,binding:toolChild.bound.binding,settlement,worktree:toolDirectory}))
 expect(signed.evaluation).toEqual(evaluation);expect(signed.view.ledgerSeq).toBe(view.ledgerSeq);expect(view.ledgerSeq).toBeGreaterThan(before.ledgerSeq)
 expect(signed.checklist.find(c=>c.item===evaluation.capture?.results.find(r=>r.provenance.eventID===review.receipt.id)?.name)).toMatchObject({verdict:negative?'fail':'pass',event_id:review.receipt.id,graded_by:'deterministic'})
 expect(view.state).toBe(negative?'active':'complete')
 if(negative)expect(view.attempt).toBe(before.attempt+1)
 expect(evaluation.outcome).toBe(negative?'gate-fail':'complete')
 const gradeRelay={...relay,transition:()=>Effect.die('Signed fixture receipt must be consumed without a second transition'),settledReceipt:(x:Parameters<typeof RelayWorkflowEvaluator.settledReceipt>[0])=>arm(RelayWorkflowEvaluator.settledReceipt(x))}
 const services={...p.reviewOp,execution:p.op.execution,relay:gradeRelay,publication:p.port,permission:{evaluate:()=>Effect.succeed('allow' as const)},processes:p.processes}
 const ports={...services,publication:()=>Effect.succeed(p.port),withChild:((dir,use)=>Effect.gen(function*(){expect(dir).toBe(toolDirectory);return yield* use(gradeRelay)})) satisfies BoardNativeTaskPreparation.Ports['withChild']}
 return {before,view,evaluation,signed,services,ports}
})

export const repairRound=(p:Prepared,first:Reviewed)=>Effect.gen(function*(){
 const {board,cap,base,db,toolChild,toolDirectory,toolRequest,coreProjectID,relay,snap,dependent,stageSvc,reviewModel,store,reviewOp,targetGit,denied,frozen}=p
 expect(first.receipt.verdict).toBe('FIX_FIRST')
 expect(first.receipt.findings).toMatchObject([{path:'src/schema/contract.txt',line:1,message:'CSV schema must use an explicit delimiter.'}])
 const previous=(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![base.taskID]!
 const oldQueue=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).entries.find(e=>e.kind==='task-queued')!
 const oldInput=yield* SessionInput.find(db,toolChild.bound.origin.promptID)
 const oldThrough=(yield* board.nativeJournal(coreProjectID,cap.issue!.id)).through!
 const prior=yield* BoardNativePlanRead.read(p.planReader,coreProjectID,cap.issue!.id,oldThrough)
 const repairInput={projectID:snap.project.id,taskID:base.taskID,reviewEventID:first.recorded.eventID,expectedTaskRevision:previous.revision}
 expect(prior).toMatchObject({kind:'verified',tasks:[{taskRepairPrepareCheckpoint:{reviewEventID:repairInput.reviewEventID,expectedTaskRevision:repairInput.expectedTaskRevision}},{executionReadiness:'waiting-for-closure'}]})
 expect(yield* denied(BoardNativeTaskPreparation.repairSource(p.stageSvc,coreProjectID,cap.issue!.id,{...repairInput,taskID:dependent!.id}))).toBe(true)
 expect(yield* denied(BoardNativeTaskPreparation.repairSource(p.stageSvc,coreProjectID,cap.issue!.id,{...repairInput,reviewEventID:p.review.eventID}))).toBe(true)
 const repair=yield* signedGrade(p,first,true)
 const prepare=(ports=repair.ports,input=repairInput)=>BoardNativeTaskPreparation.prepareRepair(ports,coreProjectID,cap.issue!.id,input).pipe(Effect.provideService(PermissionV2.Service,first.permission),Effect.provideService(AppProcess.Service,p.processes))
 const currentBefore=(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![base.taskID]!
 expect(currentBefore.phase).toBe('review-recorded');expect(currentBefore.gradeResult).toBeUndefined();expect(currentBefore.acceptance).toBeUndefined()
 // Simulate lost ACK after native repair checkpoint committed, then reconcile the same input.
 const lostBoard={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Writer,ports:Parameters<typeof board.nativeCommandWithHost>[2])=>board.nativeCommandWithHost(req,actor,ports).pipe(Effect.flatMap(state=>req.action.kind==='task-repair-prepared'?Effect.die('controlled lost repair acknowledgement'):Effect.succeed(state)))}
 expect(yield* denied(prepare({...repair.ports,board:lostBoard}))).toBe(true)
 const prepared=(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![base.taskID]!
 expect(prepared.phase).toBe('repair-prepared');expect(prepared.repair?.action.reviewReceiptID).toBe(first.receipt.id)
 expect(prepared.repair?.action.proof.anchor).toBe(repair.signed.anchor);expect(prepared.repair?.action.cursor.attempt).toBe(repair.view.attempt);expect(prepared.repair?.action.cursor.ledgerSeq).toBe(repair.view.ledgerSeq)
 expect(prepared.repair?.candidate).toEqual(frozen.receipt);expect(prepared.repair?.history).toMatchObject([{receipt:previous.turn!.receipt}])
 expect([prepared.mandateID,prepared.sessionID,prepared.authorizationID,prepared.placement]).toEqual([previous.mandateID,previous.sessionID,previous.authorizationID,previous.placement])
 const round=yield* BoardNative.taskRoundCustody(db,{sessionID:toolChild.child.id,promptID:BoardNative.taskRoundPromptID(toolChild.bound.origin.promptID,prepared),prompt:BoardNative.taskRunPrompt(prepared),model:prepared.model,history:prepared.repair!.history})
 expect(round.q).toBeUndefined();expect(round.messages).toHaveLength(0);expect(round.attempts).toHaveLength(0)
 const queued=yield* prepare()
 expect(queued).toMatchObject({kind:'task-repair-queued',status:'queued',mandateID:previous.mandateID,sessionID:toolChild.child.id,wakeRequested:false})
 expect(queued.promptID).not.toBe(toolChild.bound.origin.promptID)
 expect(yield* prepare()).toEqual(queued)
 expect(yield* relay.currentStep(toolChild.bound.token,toolChild.bound.binding,toolDirectory)).toEqual(repair.view)
 expect(Option.getOrUndefined(yield* relay.holder(toolChild.bound.token))).toBe(toolChild.child.id)
 expect(yield* SessionInput.find(db,toolChild.bound.origin.promptID)).toEqual(oldInput)
 expect((yield* SessionInput.find(db,SessionMessage.ID.make(queued.promptID)))?.promotedSeq).toBeUndefined()
 expect((yield* targetGit(['rev-parse','--verify',frozen.receipt.artifactRef])).text().trim()).toBe(frozen.receipt.tree)
 const historical=yield* BoardNativePlanRead.read(p.planReader,coreProjectID,cap.issue!.id,oldThrough)
 expect(prior).toMatchObject({kind:'verified',tasks:[{taskReviewResult:{reviewReceiptID:first.receipt.id,verdict:'FIX_FIRST'}},{executionReadiness:'waiting-for-closure'}]})
 expect(historical).toMatchObject({kind:'verified',tasks:[{taskReviewResult:{reviewReceiptID:first.receipt.id,verdict:'FIX_FIRST'},taskMandateStatus:'review-recorded'},{executionReadiness:'waiting-for-closure'}]})
 const queuedState=(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![base.taskID]!
 const queueJournal=yield* board.nativeJournal(coreProjectID,cap.issue!.id)
 expect(queueJournal.entries.filter(e=>e.kind==='task-queued')).toHaveLength(2)
 const queuedPlan=yield* BoardNativePlanRead.read(p.planReader,coreProjectID,cap.issue!.id,queueJournal.through!)
 expect(queuedPlan).toMatchObject({kind:'verified',tasks:[{taskStartCheckpoint:{queueEventID:queued.eventID,expectedTaskRevision:queuedState.revision,status:'queued'}},{executionReadiness:'waiting-for-closure'}]})
 if(queuedPlan.kind==='verified')expect(queuedPlan.tasks?.[0]?.taskRepairPrepareCheckpoint).toBeUndefined()
 const startInput={projectID:snap.project.id,taskID:base.taskID,queueEventID:queued.eventID,expectedTaskRevision:queuedState.revision}
 const start=(input=startInput)=>BoardNativeTaskPreparation.startTask(repair.ports,p.op.execution,coreProjectID,cap.issue!.id,input,(_parent,model)=>Effect.succeed(model))
 expect(yield* denied(start({...startInput,queueEventID:EventV2.ID.make(oldQueue.id),expectedTaskRevision:previous.revision}))).toBe(true)
 const turn=yield* start()
 if(turn.kind!=='task-turn-recorded')return yield* Effect.die('Exact native repair turn required')
 expect(turn.promptID).toBe(queued.promptID);expect(yield* start()).toEqual(turn)
 const after=(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![base.taskID]!
 expect(after.turn?.receipt.continuations?.flatMap(r=>r.tools.map(t=>[t.callID,t.outcome])).sort()).toEqual([['repair-foreign-write','failed'],['repair-schema-write','succeeded']])
 expect(yield* Effect.promise(()=>fs.readFile(p.approvedFile,'utf8'))).toBe(p.fileText+'delimiter: comma\n')
 expect(yield* relay.currentStep(toolChild.bound.token,toolChild.bound.binding,toolDirectory)).toEqual(repair.view)
 expect(yield* denied(prepare())).toBe(true)
 const corrected=yield* BoardNativeTaskMandate.freezeTaskCandidate(p.op,toolRequest)
 expect(corrected.eventID).not.toBe(frozen.eventID);expect(corrected.receipt.tree).not.toBe(frozen.receipt.tree);expect(corrected.receipt.artifactRef).not.toBe(frozen.receipt.artifactRef);expect(corrected.receipt.baseSHA).toBe(frozen.receipt.baseSHA)
 expect((yield* targetGit(['rev-parse','--verify',frozen.receipt.artifactRef])).text().trim()).toBe(frozen.receipt.tree)
 const review=yield* BoardNativeTaskMandate.prepareTaskReview(reviewOp,p.reviewRequest)
 const lead=SessionV2.ID.make(review.reviewerSessionID)
 expect(lead).not.toBe(p.lead)
 const reviewLead=yield* store.get(lead);if(!reviewLead)return yield* Effect.die('Fresh independent reviewer missing')
 const second:Prepared={...p,review,lead,reviewLead,frozen:corrected,taskScope:{...p.taskScope,candidateEventID:corrected.eventID},nativeCalls:0,analyzes:0,recordReturned:0}
 expect((yield* board.nativeJournal(coreProjectID,cap.issue!.id)).entries.filter(e=>e.kind==='task-repair-prepared')).toHaveLength(1)
 return {second,repair:{firstCandidate:frozen,firstReview:first.receipt.id,view:repair.view}}
})
type Repair=Effect.Success<ReturnType<typeof repairRound>>['repair']

export const acceptRepair=(p:Prepared,review:Reviewed,repair:Repair)=>Effect.gen(function*(){
 expect(review.receipt.verdict).toBe('APPROVE');expect(review.receipt.id).not.toBe(repair.firstReview)
 const {base,board,cap,toolRequest,dependent,svcTask,coreProjectID,snap,denied,toolChild,targetGit}=p
 const current=(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![base.taskID]!
 const request={...toolRequest,reviewReceiptID:review.receipt.id}
 expect(yield* denied(BoardNativeTaskPreparation.repairSource(svcTask,coreProjectID,cap.issue!.id,{projectID:snap.project.id,taskID:base.taskID,reviewEventID:review.recorded.eventID,expectedTaskRevision:current.revision}))).toBe(true)
 expect(yield* denied(BoardNativeTaskMandate.propose(svcTask,{...base,taskID:dependent!.id}))).toBe(true)
 const grade=yield* signedGrade(p,review,false)
 expect(grade.before.attempt).toBe(repair.view.attempt);expect(grade.before.ledgerSeq).toBe(repair.view.ledgerSeq)
 const recorded=yield* BoardNativeTaskMandate.recordTaskGrade(grade.services,request)
 expect(recorded.proof.anchor).toBe(grade.signed.anchor)
 const event=(yield* BoardNative.readJournalEntries(p.db,snap.project.id)).find(e=>e.id===recorded.eventID)!
 const expected=BoardNative.taskAcceptedCommit({tree:p.frozen.receipt.tree,baseSHA:repair.firstCandidate.receipt.baseSHA,gradeEventID:recorded.eventID,occurredAt:event.event.occurredAt!})
 const input={projectID:snap.project.id,taskID:base.taskID,gradeEventID:recorded.eventID,expectedTaskRevision:(yield* board.nativeState('PLN',cap.issue!.number))!.taskRuns![base.taskID]!.revision}
 const accepted=yield* BoardNativeTaskPreparation.acceptTask(grade.ports,coreProjectID,cap.issue!.id,input)
 expect(accepted.commitSHA).toBe(expected.commitSHA)
 expect((yield* targetGit(['cat-file','commit',accepted.commitSHA])).stdout).toEqual(expected.bytes)
 expect((yield* targetGit(['rev-parse','--verify',repair.firstCandidate.receipt.artifactRef])).text().trim()).toBe(repair.firstCandidate.receipt.tree)
 expect(yield* BoardNativeTaskPreparation.acceptTask(grade.ports,coreProjectID,cap.issue!.id,input)).toEqual(accepted)
 const state=(yield* board.nativeState('PLN',cap.issue!.number))!
 expect(state.column).toBe('backend');expect(state.taskRuns?.[base.taskID]?.phase).toBe('accepted')
 expect(state.taskRuns?.[base.taskID]?.acceptance?.candidateEventID).toBe(p.frozen.eventID)
 const proposal=yield* BoardNativeTaskMandate.propose(svcTask,{...base,taskID:dependent!.id})
 expect(proposal.action.basis).toMatchObject({commitSHA:accepted.commitSHA,tree:p.frozen.receipt.tree})
 expect((yield* board.nativeJournal(coreProjectID,cap.issue!.id)).entries.filter(e=>e.kind==='task-accepted')).toHaveLength(1)
 expect(Option.getOrUndefined(yield* grade.services.relay.holder(toolChild.bound.token))).toBe(toolChild.child.id)
 console.log('Controlled real native FIX_FIRST/repair receipt and accepted commit:',accepted.commitSHA,'same token',toolChild.bound.token,'retry',grade.before.attempt)
})
