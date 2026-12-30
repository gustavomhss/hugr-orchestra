import { Board as BoardSchema } from "@orchestra/schema/board"
import { checkedBody, checkedHTTP, verifiedPlan } from "./board-native-reconcile-http"
import assert from "node:assert/strict"
import {Effect} from "effect"
import type {prepare} from "./board-native-reconcile-setup"
import {proveTaskStart} from "./board-native-task-start-proof"
import {proveTaskReviewStart,probeTaskGradeStart} from "./board-native-task-review-grade-proof"
type Prepared=NonNullable<Effect.Success<ReturnType<typeof prepare>>>
export const finish=(ctx:Prepared)=>Effect.gen(function*(){
const {preparePositive,ownerPolicy,campaign,GovernanceRecordsV2,db,plan,controlledBoardPlanApproval,reviewerServices,sessions,exec,reviewModel,Context,context,AppProcess,BoardNativeReview,settled,SessionInputTable,post,reviewCheckpoint,board,cap,snap,request,singleTaskWP,preSealSeed,SessionV2,SessionStore,WorkflowRecordsV2,SessionInput,eq,Git,ProjectDirectories,parent,locations,Relay,Option,fs,coldPath,coldSeed,directory,ProjectV2,Location,assertTaskShape,other,taskOutcomePositive,taskOutcomeHeld,EventV2,atlas,loc,canonicalMemberId,lc,ProjectCopy,BoardNativeTaskMandate,Exit,path,BoardMetricFacts,taskReviewPreparePositive,BoardNative,cli,AgentV2,BoardReviewSession,taskReviewReconcilePositive,Tools,SkillV2,skills,AbsolutePath,MaestroReviewTools,Config,Database,Global,MaestroToolGate,MaestroSeats,PermissionV2,taskReviewReconcileBlocked,TaskGovernance,MaestroReviewRecords,taskGradeReconcilePositive,relay,pinnedFile,root,taskAcceptancePositive,BoardPlanningSession,wpAssessmentPositive,fenced,wpClosePositive,progressPositive,requiredCases,childID,dirty,admitted}=ctx

 if(preparePositive){
  assert.ok(ownerPolicy&&campaign)
  const validation=yield* GovernanceRecordsV2.readValidation(db,plan.body.readiness.validationID)
  assert.ok(validation)
  const seed=controlledBoardPlanApproval({services:reviewerServices,sessions,execution:exec,model:reviewModel,validation,processes:Context.get(context,AppProcess.Service)})
  const review=yield* BoardNativeReview.request({...reviewerServices,host:undefined,review:seed.runtime},{eventID:settled.body.eventID,validationRecordID:validation.id,model:reviewModel,tier:'quick'})
  assert.equal(review.disposition,'pass');if(review.disposition!=='pass')throw Error('Expected actual controlled tool receipt')
  const seedCounts=seed.counts();assert.equal(seedCounts.records,1);assert.ok(seedCounts.drains>=2&&seedCounts.controlledAnalyzerCalls>0)
  assert.equal(ctx.transportAttempts,2);assert.equal(ctx.calls,2)
  const beforeReconcileInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
  const beforeReconcileSeats=yield* sessions.list()
  ctx.dropKind='plan-review-recorded';assert.equal((yield* post(reviewCheckpoint)).status,503);const droppedApproval=ctx.dropped
  const approval=checkedHTTP(yield* post(reviewCheckpoint),BoardSchema.NativePlanningReconcileReceipt);assert.equal(approval.status,200,JSON.stringify(approval.body));assert.deepEqual(approval.body,droppedApproval);assert.equal(approval.body.kind,'plan-review-recorded');assert.equal(approval.body.disposition,'pass');assert.ok(approval.body.kind==='plan-review-recorded'&&approval.body.disposition==='pass');assert.equal(approval.body.receiptID,review.receiptID)
  assert.deepEqual((yield* post(reviewCheckpoint)).body,approval.body)
  assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforeReconcileInputs);assert.deepEqual(yield* sessions.list(),beforeReconcileSeats);assert.deepEqual(seed.counts(),seedCounts);assert.equal(ctx.transportAttempts,2)
  const reviewed=yield* board.nativeState('REC',cap.issue.number);assert.equal(reviewed?.column,'backend');assert.equal(reviewed?.planReviewRef,review.receiptID);assert.equal(reviewed?.decisionID,undefined)
  const prepareRoute='/issue/'+cap.issue.id+'/task/prepare',prepareInput={projectID:snap.project.id,taskID:plan.body.tasks[0].id,planReviewEventID:approval.body.eventID,expectedTaskRevision:-1}
  const prepare=(body=prepareInput)=>request(prepareRoute,'POST',body)
  if(ctx.taskStartMode){const r=yield* board.nativeProject(parent.projectID);assert.ok(r.kind==='bound');const projected=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+r.through)).body;assert.deepEqual(projected.tasks[0].taskPrepareCheckpoint,{planReviewEventID:prepareInput.planReviewEventID,expectedTaskRevision:-1});assert.equal(projected.tasks[0].taskStartCheckpoint,undefined);assert.equal(projected.tasks[1].taskPrepareCheckpoint,undefined)}

  assert.equal((yield* prepare({...prepareInput,planReviewEventID:settled.body.eventID})).status,409)
  assert.equal((yield* prepare({...prepareInput,expectedTaskRevision:0})).status,409)
  assert.equal((yield* prepare({...prepareInput,taskID:singleTaskWP?'btk_'+'0'.repeat(64):plan.body.tasks[1].id})).status,409)
  assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforeReconcileInputs)
  assert.deepEqual(yield* sessions.list(),beforeReconcileSeats)
if(preSealSeed){
 const lost=yield* prepare();assert.equal(lost.status,409,JSON.stringify(lost.body));assert.equal(ctx.lostPreSeal,1)
 const state=yield* board.nativeState('REC',cap.issue.number),run=state?.taskRuns?.[prepareInput.taskID]
 assert.ok(run?.sessionID&&run.placement);assert.equal(run?.phase,'bound')
 const taskSession=SessionV2.ID.make(run.sessionID),store=Context.get(context,SessionStore.Service),child=yield* store.get(taskSession);assert.ok(child)
 const bound=yield* WorkflowRecordsV2.readTask(db,taskSession);assert.ok(bound)
 const pending=yield* SessionInput.find(db,bound.origin.promptID);assert.ok(pending);assert.equal(pending.sessionID,taskSession);assert.equal(pending.promotedSeq,undefined)
 const raw=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,taskSession)).all().pipe(Effect.orDie)
 assert.equal(raw.length,1);assert.equal(raw[0]!.id,pending.id);assert.equal(raw[0]!.admitted_seq,pending.admittedSeq);assert.equal(raw[0]!.wake_requested,false);assert.equal(raw[0]!.promoted_seq,null);assert.equal(raw[0]!.prompt_context,null)
 assert.equal((yield* sessions.context(taskSession)).length,0)
 const gitNative=Context.get(context,Git.Service),directories=Context.get(context,ProjectDirectories.Service),physical=yield* gitNative.repo.discover(child.location.directory);assert.ok(physical)
 const storedContext=yield* GovernanceRecordsV2.readContext(db,validation.contextRecordID!);assert.ok(storedContext);assert.equal(storedContext.mode,'GROUNDED');assert.equal(yield* gitNative.history.head(physical),storedContext.headSHA)
 const registration=yield* directories.getRegistration({projectID:parent.projectID,directory:child.location.directory});assert.ok(registration);assert.equal(registration.registrationID,run.placement.registrationID)
 const childLC=yield* locations.contextEffect(child.location),relay=Context.get(childLC,Relay.Service);assert.equal(Option.getOrUndefined(yield* relay.holder(bound.token)),taskSession)
 const cursor=yield* relay.currentStep(bound.token,bound.binding,child.location.directory);assert.equal(cursor.state,'active');assert.equal(cursor.ledgerSeq,-1);assert.equal(cursor.attempt,0);assert.equal(cursor.pending,undefined)
 const journal=yield* board.nativeJournal(parent.projectID,cap.issue.id);assert.equal(journal.entries.filter(e=>e.kind==='task-queued').length,0)
 const historical=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+journal.through));assert.equal(historical.status,200);assert.equal(historical.body.tasks[0].taskMandateStatus,'bound')
 const sessionIDs=(yield* sessions.list()).map(s=>s.id).sort(),inputIDs=(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).map(r=>r.id).sort(),registrationIDs=(yield* directories.listRegistrations(parent.projectID)).map(r=>r.registrationID).sort()
 const partial={coreProjectID:parent.projectID,projectID:snap.project.id,issueID:cap.issue.id,taskID:prepareInput.taskID,planRef:settled.body.planRef,planReviewEventID:approval.body.eventID,campaignID:campaign.scopeID,expectedTaskRevision:prepareInput.expectedTaskRevision,mandateID:run.mandateID,sessionID:taskSession,promptID:pending.id,admittedSeq:pending.admittedSeq}
 yield* Effect.promise(()=>fs.writeFile(coldPath,JSON.stringify({partial,request:prepareInput,sessionIDs,inputIDs,registrationIDs,through:journal.through,childDirectory:child.location.directory,registrationID:registration.registrationID,headSHA:storedContext.headSHA,armToken:bound.token}),{flag:'wx',mode:0o600}))
 assert.deepEqual(seed.counts(),seedCounts);assert.equal(ctx.transportAttempts,2)
 console.log(JSON.stringify({coldPreSealSeed:true,nativeInputCommitted:true,boardQueueSealAbsent:true,lostPreSeal:ctx.lostPreSeal,taskSession,taskProviderCalls:0,wakeRequested:false}))
 return
}
  ctx.dropKind='task-queue-recorded'
  const lost=yield* prepare();assert.equal(lost.status,503,JSON.stringify(lost.body));const droppedQueue=ctx.dropped
  const received=coldSeed?undefined:yield* prepare()
if(received){assert.equal(received.status,200,JSON.stringify(received.body));assert.deepEqual(received.body,droppedQueue)}
const queue=received?checkedHTTP(received,BoardSchema.NativeTaskPrepareReceipt).body:checkedBody(droppedQueue,BoardSchema.NativeTaskPrepareReceipt)
assert.ok(queue)

  assert.equal(queue.kind,'task-queue-recorded');assert.equal(queue.status,'queued');assert.equal(queue.wakeRequested,false);assert.equal(queue.campaignID,campaign.scopeID);assert.equal(queue.taskID,prepareInput.taskID);assert.equal(queue.planReviewEventID,approval.body.eventID)
  if(!coldSeed)assert.deepEqual((yield* prepare()).body,queue)
  const taskSession=SessionV2.ID.make(queue.sessionID),store=Context.get(context,SessionStore.Service)
  const taskChild=yield* store.get(taskSession);assert.ok(taskChild)
  assert.equal(taskChild.parentID,parent.id);assert.equal(taskChild.agent,'backend');assert.equal(taskChild.projectID,parent.projectID);assert.notEqual(taskChild.location.directory,directory)
  assert.equal((yield* sessions.list()).filter(s=>s.parentID===parent.id&&s.agent==='backend').length,1)
  const bound=yield* WorkflowRecordsV2.readTask(db,taskSession);assert.ok(bound);assert.equal(bound.origin.promptID,queue.promptID);assert.deepEqual(bound.binding.definition.writePaths,['src/schema'])
  const inputs=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,taskSession)).all().pipe(Effect.orDie)
  assert.equal(inputs.length,1);assert.equal(inputs[0]!.id,queue.promptID);assert.equal(inputs[0]!.wake_requested,false);assert.equal(inputs[0]!.promoted_seq,null);assert.equal(inputs[0]!.admitted_seq,queue.admittedSeq);assert.equal(inputs[0]!.prompt_context,null)
  assert.equal((yield* sessions.context(taskSession)).length,0)
  const after=yield* board.nativeState('REC',cap.issue.number),taskRun=after?.taskRuns?.[prepareInput.taskID]
  assert.ok(taskRun?.placement);assert.equal(taskRun.phase,'queued');assert.equal(taskRun.placement.directory,taskChild.location.directory)
  const gitNative=Context.get(context,Git.Service),project=Context.get(context,ProjectV2.Service),directories=Context.get(context,ProjectDirectories.Service)
  const physical=yield* gitNative.repo.discover(taskChild.location.directory);assert.ok(physical)
  const planRevision=yield* GovernanceRecordsV2.readWorkflowRevision(db,settled.body.planRef)
  assert.equal(planRevision.revision,'v4')
  const recordedContext=yield* GovernanceRecordsV2.readContext(db,validation.contextRecordID!);assert.ok(recordedContext);assert.equal(recordedContext.mode,'GROUNDED')
  assert.equal(yield* gitNative.history.head(physical),recordedContext.headSHA)
  assert.equal(physical.worktree,taskChild.location.directory)
  assert.equal((yield* project.resolve(taskChild.location.directory)).id,parent.projectID)
  const registration=yield* directories.getRegistration({projectID:parent.projectID,directory:taskChild.location.directory});assert.ok(registration);assert.equal(registration.strategy,'git_worktree');assert.equal(registration.registrationID,taskRun.placement.registrationID)
  const childLC=yield* locations.contextEffect(taskChild.location),childRelay=Context.get(childLC,Relay.Service)
  assert.equal(Context.get(childLC,Location.Service).directory,taskChild.location.directory)
  assert.equal(Option.getOrUndefined(yield* childRelay.holder(bound.token)),taskSession)
  const cursor=yield* childRelay.currentStep(bound.token,bound.binding,taskChild.location.directory);assert.equal(cursor.state,'active');assert.equal(cursor.ledgerSeq,-1);assert.equal(cursor.attempt,0);assert.equal(cursor.pending,undefined)
  const journal=yield* board.nativeJournal(parent.projectID,cap.issue.id)
  assert.deepEqual(journal.entries.filter(e=>e.kind==='task-queued').map(e=>({id:e.id,taskID:e.taskID,receiptRef:e.receiptRef})),[{id:queue.eventID,taskID:prepareInput.taskID,receiptRef:queue.promptID}])
  const publicPlan=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+journal.through))
  assert.equal(publicPlan.status,200,JSON.stringify(publicPlan.body));assert.equal(publicPlan.body.tasks[0].taskMandateStatus,'queued');assertTaskShape(publicPlan.body)
  if(!coldSeed){
   const reconcileRoute='/issue/'+cap.issue.id+'/task/reconcile',reconcileInput={projectID:snap.project.id,taskID:queue.taskID,queueEventID:queue.eventID,expectedTaskRevision:taskRun.revision}
   const beforeTaskReconcileInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforeTaskReconcileSessions=yield* sessions.list(),beforeTaskReconcileJournal=yield* board.nativeJournal(parent.projectID,cap.issue.id)
   const previousTaskReconcileFlag=process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_RECONCILE
   delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_RECONCILE
   const disabled=yield* request(reconcileRoute,'POST',reconcileInput);assert.equal(disabled.status,409);assert.ok(JSON.stringify(disabled.body).includes('Native Task reconciliation is disabled.'))
   process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_RECONCILE='1'
   yield* Effect.gen(function*(){
    const unpromoted=yield* request(reconcileRoute,'POST',reconcileInput);assert.equal(unpromoted.status,409,JSON.stringify(unpromoted.body));assert.ok(JSON.stringify(unpromoted.body).includes('No exact recorded Task outcome'),JSON.stringify(unpromoted.body))
    assert.equal((yield* request(reconcileRoute,'POST',{...reconcileInput,queueEventID:'evt_missing_queue'})).status,409)
    assert.equal((yield* request(reconcileRoute,'POST',{...reconcileInput,expectedTaskRevision:reconcileInput.expectedTaskRevision+1})).status,409)
    assert.equal((yield* request(reconcileRoute,'POST',{...reconcileInput,expectedTaskRevision:-1})).status,400)
    assert.equal((yield* request('/issue/'+other.issue.id+'/task/reconcile','POST',reconcileInput)).status,409)
    yield* board.settings('REC',{budget_usd:0,reason:'Recorded Task outcome cap'},'owner')
    assert.equal((yield* request(reconcileRoute,'POST',reconcileInput)).status,409)
    yield* board.settings('REC',{budget_usd:null,reason:'Restore recorded Task outcome cap'},'owner')
   }).pipe(Effect.ensuring(Effect.sync(()=>{if(previousTaskReconcileFlag===undefined)delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_RECONCILE;else process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_RECONCILE=previousTaskReconcileFlag})))
   assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforeTaskReconcileInputs)
   assert.deepEqual(yield* sessions.list(),beforeTaskReconcileSessions)
   assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),beforeTaskReconcileJournal)
   assert.equal(ctx.transportAttempts,2)
   console.log('Actual CLI task outcome checkpoint refuses unpromoted exact queue without new work')
  }
  assert.deepEqual(seed.counts(),seedCounts);assert.equal(ctx.transportAttempts,2);assert.equal(ctx.calls,2)
if(ctx.taskStartMode){yield* proveTaskStart(ctx,queue);return}
if(taskOutcomePositive||taskOutcomeHeld){
 const outcomeKind=taskOutcomeHeld?'task-turn-held':'task-turn-recorded',outcomeStatus=taskOutcomeHeld?'outcome-unconfirmed':'recorded-ungraded',expectedTaskCalls=taskOutcomeHeld?1:2
 assert.ok(taskRun?.authorizationID&&taskRun.placement)
 const recInput={projectID:snap.project.id,taskID:queue.taskID,queueEventID:queue.eventID,expectedTaskRevision:taskRun.revision},recRoute='/issue/'+cap.issue.id+'/task/reconcile'
 const recRequest={planRef:queue.planRef,validationRef:validation.id,taskID:queue.taskID,mandateID:queue.mandateID,authorizationID:taskRun.authorizationID,model:taskRun.model}
 let intercepted=0
 const loss={...board,nativeCommandWithHost:(cmd:Parameters<typeof board.nativeCommandWithHost>[0],writer:Parameters<typeof board.nativeCommandWithHost>[1],ports:Parameters<typeof board.nativeCommandWithHost>[2])=>cmd.action.kind===outcomeKind?Effect.sync(()=>{intercepted++}).pipe(Effect.andThen(Effect.die('Controlled lost native local outcome seal'))):board.nativeCommandWithHost(cmd,writer,ports)}
 const services={db,events:Context.get(context,EventV2.Service),store,board:loss,atlas:reviewerServices.atlas,location:loc,canonical:canonicalMemberId,models:reviewerServices.models,placementPorts:{copies:Context.get(lc,ProjectCopy.Service),directories,git:gitNative,projects:project},relay:childRelay,execution:exec}
 ctx.taskSeed=true
 const prior=yield* Effect.exit(BoardNativeTaskMandate.runLocalExecution(services,recRequest)).pipe(Effect.ensuring(Effect.sync(()=>{ctx.taskSeed=false})))
 assert.ok(Exit.isFailure(prior));assert.equal(intercepted,1);assert.equal(ctx.taskCalls,expectedTaskCalls);assert.equal(ctx.transportAttempts,2+expectedTaskCalls)
 if(taskOutcomeHeld)assert.equal(yield* Effect.promise(()=>fs.stat(path.join(taskChild.location.directory,'src/schema/contract.txt')).then(()=>true,()=>false)),false)
 else assert.equal(yield* Effect.promise(()=>fs.readFile(path.join(taskChild.location.directory,'src/schema/contract.txt'),'utf8')),'columns: id,name\n')
 assert.equal(yield* Effect.promise(()=>fs.stat(path.join(taskChild.location.directory,'src/export/forbidden.txt')).then(()=>true,()=>false)),false)
 assert.equal(yield* Effect.promise(()=>fs.stat(path.join(directory,'src/schema/contract.txt')).then(()=>true,()=>false)),false)
 const persisted=yield* board.nativeState('REC',cap.issue.number);assert.equal(persisted?.taskRuns?.[queue.taskID]?.phase,'queued')
 assert.ok((yield* SessionInput.find(db,bound.origin.promptID))?.promotedSeq!==undefined)
 const before=yield* board.nativeJournal(parent.projectID,cap.issue.id),beforeFacts=yield* BoardMetricFacts.read(db,[taskSession]),beforeInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforeSessions=(yield* sessions.list()).map(s=>s.id).sort()
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_RECONCILE='1'
 const rec=(body=recInput)=>request(recRoute,'POST',body)
 yield* board.settings('REC',{budget_usd:0,reason:'Recorded Task cap'},'owner')
 assert.equal((yield* rec()).status,409)
 yield* board.settings('REC',{budget_usd:null,reason:'Restore recorded Task fixture'},'owner')
 assert.equal((yield* rec({...recInput,queueEventID:'evt_wrong_queue'})).status,409)
 ctx.dropKind=outcomeKind;assert.equal((yield* rec()).status,503);const lostReceipt=ctx.dropped
 const recorded=checkedHTTP(yield* rec(),BoardSchema.NativeTaskReconcileReceipt);assert.equal(recorded.status,200,JSON.stringify(recorded.body));assert.deepEqual(recorded.body,lostReceipt);assert.equal(recorded.body.kind,outcomeKind);assert.equal(recorded.body.status,outcomeStatus);assert.equal(recorded.body.queueEventID,queue.eventID);assert.equal(recorded.body.sessionID,taskSession);if(!taskOutcomeHeld){assert.ok(recorded.body.kind==='task-turn-recorded');assert.equal(recorded.body.promptID,bound.origin.promptID)}else assert.ok(recorded.body.kind==='task-turn-held')
 assert.deepEqual((yield* rec()).body,recorded.body)
 const journalAfter=yield* board.nativeJournal(parent.projectID,cap.issue.id)
 assert.deepEqual(journalAfter.entries.filter(e=>e.kind===outcomeKind).map(e=>e.id),[recorded.body.eventID])
 const oldPlan=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+before.through));assert.equal(oldPlan.status,200);assert.equal(oldPlan.body.tasks[0].taskMandateStatus,'queued')
 const resultPlan=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+journalAfter.through));assert.equal(resultPlan.status,200);assert.equal(resultPlan.body.tasks[0].taskMandateStatus,taskOutcomeHeld?'turn-held':'turn-recorded');const turn=taskOutcomeHeld?resultPlan.body.tasks[0].taskHeld:resultPlan.body.tasks[0].taskTurn;assert.ok(turn);assert.equal(turn.eventID,recorded.body.eventID);assertTaskShape(resultPlan.body)
 assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforeInputs);assert.deepEqual((yield* sessions.list()).map(s=>s.id).sort(),beforeSessions);assert.deepEqual(yield* BoardMetricFacts.read(db,[taskSession]),beforeFacts)
 assert.equal((yield* childRelay.currentStep(bound.token,bound.binding,taskChild.location.directory)).ledgerSeq,-1)
 assert.equal(ctx.taskCalls,expectedTaskCalls);assert.equal(ctx.transportAttempts,2+expectedTaskCalls);assert.equal(ctx.calls,2);assert.deepEqual(seed.counts(),seedCounts)
if(taskReviewPreparePositive){
 assert.equal(taskOutcomeHeld,false)
 const current=yield* board.nativeState('REC',cap.issue.number),turnRun=current?.taskRuns?.[queue.taskID];assert.ok(turnRun);assert.equal(turnRun.phase,'turn-recorded')
 const reviewRoute='/issue/'+cap.issue.id+'/task/review/prepare',reviewRequest={projectID:snap.project.id,taskID:queue.taskID,turnEventID:recorded.body.eventID,expectedTaskRevision:turnRun.revision}
 const prepareReview=(body=reviewRequest)=>request(reviewRoute,'POST',body)
 const beforeReviewJournal=yield* board.nativeJournal(parent.projectID,cap.issue.id),beforeReviewSessions=(yield* sessions.list()).map(s=>s.id).sort(),beforeReviewInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforeReviewFacts=yield* BoardMetricFacts.read(db,[taskSession])
 const previousReviewPrepareFlag=process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_PREPARE
 delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_PREPARE
 const disabled=yield* prepareReview();assert.equal(disabled.status,409);assert.ok(JSON.stringify(disabled.body).includes('Native Task review preparation is disabled'))
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_PREPARE='1'
 assert.equal((yield* prepareReview({...reviewRequest,turnEventID:queue.eventID})).status,409)
 assert.equal((yield* prepareReview({...reviewRequest,expectedTaskRevision:turnRun.revision+1})).status,409)
 assert.equal((yield* prepareReview({...reviewRequest,taskID:singleTaskWP?'btk_'+'0'.repeat(64):plan.body.tasks[1].id})).status,409)
 assert.equal((yield* request('/issue/'+other.issue.id+'/task/review/prepare','POST',reviewRequest)).status,409)
 assert.equal((yield* prepareReview({...reviewRequest,expectedTaskRevision:-1})).status,400)
 yield* board.settings('REC',{budget_usd:0,reason:'Candidate preparation cap'},'owner')
 assert.equal((yield* prepareReview()).status,409)
 yield* board.settings('REC',{budget_usd:null,reason:'Restore candidate preparation cap'},'owner')
 assert.deepEqual((yield* sessions.list()).map(s=>s.id).sort(),beforeReviewSessions)
 assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),beforeReviewJournal)
 assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforeReviewInputs)
 ctx.dropKind='task-review-prepared';const lost=yield* prepareReview();assert.equal(lost.status,503,JSON.stringify(lost.body));const droppedPrepared=ctx.dropped
 const prepared=checkedHTTP(yield* prepareReview(),BoardSchema.NativeTaskReviewPrepareReceipt);assert.equal(prepared.status,200,JSON.stringify(prepared.body));assert.deepEqual(prepared.body,droppedPrepared)
 const value=prepared.body;assert.equal(value.kind,'task-review-prepared');assert.equal(value.status,'review-bound');assert.equal(value.taskID,queue.taskID);assert.equal(value.sessionID,taskSession);assert.equal(value.turnEventID,recorded.body.eventID);assert.equal(value.expectedTaskRevision,turnRun.revision);assert.equal(value.mandateID,queue.mandateID)
 assert.deepEqual((yield* prepareReview()).body,value)
 const state=yield* board.nativeState('REC',cap.issue.number),run=state?.taskRuns?.[queue.taskID];assert.ok(run?.candidate&&run.review);assert.equal(run.phase,'review-bound')
 const candidate=run.candidate.receipt
 assert.equal(candidate.turnEventID,recorded.body.eventID)
 assert.equal(candidate.baseSHA,recordedContext.headSHA)
 assert.equal(candidate.artifactRef,BoardNative.taskCandidateRef({boardProjectID:snap.project.id,issueID:cap.issue.id,taskID:queue.taskID,mandateID:queue.mandateID,turnEventID:recorded.body.eventID}))
 assert.deepEqual(candidate.changedPaths,['src/schema/contract.txt']);assert.notEqual(candidate.tree,candidate.baseSHA)
 assert.equal(run.review.candidateEventID,value.candidateEventID)
 assert.equal(run.review.reviewerSessionID,value.reviewerSessionID)
 const inChild=(args:string[])=>cli.run(args,{cwd:taskChild.location.directory})
 const direct=yield* inChild(['symbolic-ref','-q',candidate.artifactRef]);assert.equal(direct.exitCode,1);assert.equal(direct.truncated,false)
 const tree=yield* inChild(['--no-replace-objects','rev-parse','--verify',candidate.artifactRef]);assert.equal(tree.exitCode,0);assert.equal(tree.text().trim(),candidate.tree)
 const type=yield* inChild(['--no-replace-objects','cat-file','-t',candidate.tree]);assert.equal(type.exitCode,0);assert.equal(type.text().trim(),'tree')
 const bytes=yield* inChild(['--no-replace-objects','show',candidate.tree+':src/schema/contract.txt']);assert.equal(bytes.exitCode,0);assert.equal(bytes.text(),'columns: id,name\n')
 const changed=yield* inChild(['--no-replace-objects','diff','--name-only',candidate.baseSHA,candidate.tree]);assert.equal(changed.exitCode,0);assert.equal(changed.text().trim(),'src/schema/contract.txt')
 const reviewerID=SessionV2.ID.make(value.reviewerSessionID),reviewer=yield* store.get(reviewerID);assert.ok(reviewer)
 assert.equal(reviewer.agent,'lucy');assert.equal(reviewer.parentID,parent.id);assert.equal(reviewer.projectID,parent.projectID);assert.equal(reviewer.location.directory,parent.location.directory);assert.equal(reviewer.location.workspaceID,parent.location.workspaceID);assert.notEqual(reviewer.id,taskSession);assert.deepEqual(reviewer.model,run.review.model)
 const alice=yield* Context.get(lc,AgentV2.Service).get(AgentV2.ID.make('lucy'));assert.ok(alice?.native)
 assert.deepEqual(reviewer.model,alice.model??parent.model)
 assert.equal(reviewerID,BoardNative.taskReviewSessionID(value.candidateEventID,run.review.model))
 const actualPin=yield* BoardReviewSession.taskLeadReservation(db,{boardProjectID:snap.project.id,issueID:cap.issue.id,taskID:queue.taskID,mandateID:queue.mandateID,candidateEventID:value.candidateEventID});assert.ok(actualPin);assert.equal(actualPin.data.sessionID,reviewerID);assert.deepEqual(actualPin.data.model,reviewer.model)
 const afterReviewSessions=(yield* sessions.list()).map(s=>s.id).sort();assert.deepEqual(afterReviewSessions,[...beforeReviewSessions,reviewerID].sort())
 assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforeReviewInputs);assert.equal((yield* sessions.context(reviewerID)).length,0);assert.deepEqual(yield* BoardMetricFacts.read(db,[taskSession]),beforeReviewFacts)
 const afterReviewJournal=yield* board.nativeJournal(parent.projectID,cap.issue.id)
 assert.deepEqual(afterReviewJournal.entries.slice(0,beforeReviewJournal.entries.length),beforeReviewJournal.entries)
 assert.deepEqual(afterReviewJournal.entries.slice(beforeReviewJournal.entries.length).map(e=>[e.kind,e.id]),[['task-candidate-recorded',value.candidateEventID],['task-review-bind',value.eventID]])
 const historic=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+beforeReviewJournal.through));assert.equal(historic.status,200);assert.deepEqual(historic.body,resultPlan.body)
 const afterPlan=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+afterReviewJournal.through));assert.equal(afterPlan.status,200);assert.equal(afterPlan.body.tasks[0].taskMandateStatus,'review-bound');assert.ok(afterPlan.body.tasks[0].taskCandidate&&afterPlan.body.tasks[0].taskReview);assert.equal(afterPlan.body.tasks[0].taskCandidate.eventID,value.candidateEventID);assert.equal(afterPlan.body.tasks[0].taskReview.eventID,value.eventID);assertTaskShape(afterPlan.body)
 // Fixture-only interference: new uncommitted bytes cannot substitute the frozen candidate or produce a new reviewer.
 const contract=path.join(taskChild.location.directory,'src/schema/contract.txt'),original=yield* Effect.promise(()=>fs.readFile(contract))
 yield* Effect.promise(()=>fs.writeFile(contract,Buffer.concat([original,Buffer.from('unexpected drift\n')])))
 const drift=yield* prepareReview().pipe(Effect.ensuring(Effect.promise(()=>fs.writeFile(contract,original))))
 assert.equal(drift.status,409);assert.equal((yield* inChild(['--no-replace-objects','rev-parse','--verify',candidate.artifactRef])).text().trim(),candidate.tree)
 assert.deepEqual((yield* prepareReview()).body,value)
 assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),afterReviewJournal)
 assert.deepEqual((yield* sessions.list()).map(s=>s.id).sort(),afterReviewSessions)
 assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforeReviewInputs)
 assert.equal((yield* childRelay.currentStep(bound.token,bound.binding,taskChild.location.directory)).ledgerSeq,-1)
 assert.equal(ctx.taskCalls,2);assert.equal(ctx.transportAttempts,4);assert.deepEqual(seed.counts(),seedCounts)
if(ctx.taskReviewStartMode==='review'||ctx.taskReviewStartMode==='review-unknown'){yield* proveTaskReviewStart(ctx,queue,value);return}
if(taskReviewReconcilePositive){
 const reconcileRoute='/issue/'+cap.issue.id+'/task/review/reconcile',reconcileInput={projectID:snap.project.id,taskID:queue.taskID,reviewBindEventID:value.eventID,expectedTaskRevision:run.revision}
 const recReview=(body=reconcileInput)=>request(reconcileRoute,'POST',body)
 const oldFlag=process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_RECONCILE
 delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_RECONCILE
 const disabled=yield* recReview();assert.equal(disabled.status,409);assert.ok(JSON.stringify(disabled.body).includes('Native Task review reconciliation is disabled'))
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_RECONCILE='1'
 const missing=yield* recReview();assert.equal(missing.status,409,JSON.stringify(missing.body));assert.ok(JSON.stringify(missing.body).includes('No exact retained native Task review verdict'))
 assert.equal((yield* recReview({...reconcileInput,reviewBindEventID:value.candidateEventID})).status,409)
 assert.equal((yield* recReview({...reconcileInput,expectedTaskRevision:run.revision+1})).status,409)
 assert.equal((yield* recReview({...reconcileInput,expectedTaskRevision:-1})).status,400)
 assert.equal((yield* request('/issue/'+other.issue.id+'/task/review/reconcile','POST',reconcileInput)).status,409)
 assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),afterReviewJournal)
 assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforeReviewInputs)
 assert.equal(ctx.transportAttempts,4);assert.equal((yield* sessions.context(reviewerID)).length,0)
 // Fixture-only owner-selected quick tier, actual product scope and current model unchanged.
 yield* board.settings('REC',{review_tier:'quick',reason:'Controlled native Lucy fixture tier'},'owner')
 const reviewReq={...recRequest,reviewModel:run.review.model}
 const reviewLC=yield* locations.contextEffect(reviewer.location),actualReviewTools=Context.get(reviewLC,Tools.Service)
 const again=yield* locations.contextEffect((yield* store.get(reviewerID))!.location)
 assert.equal(Context.get(again,Tools.Service),actualReviewTools)
 const actualReviewSkills=Context.get(reviewLC,SkillV2.Service)
 if(actualReviewSkills!==skills)yield* actualReviewSkills.transform(d=>d.source(SkillV2.DirectorySource.make({type:'directory',path:AbsolutePath.make(path.resolve(import.meta.dir,'../../../../modules/maestro/specialists/lucy/skills'))}),{first:true}))
 const reviewSeats=Context.getOption(reviewLC,MaestroSeats.Service);assert.ok(Option.isSome(reviewSeats),"Native Lucy seats unavailable")
 const runtime=MaestroReviewTools.runtime({
  services:{...reviewerServices,atlas:{...reviewerServices.atlas,config:Context.get(reviewLC,Config.Service),skills:actualReviewSkills}},database:Context.get(context,Database.Service),global:Context.get(context,Global.Service),
  gate:MaestroToolGate.make(Context.get(reviewLC,AgentV2.Service),reviewSeats.value),
  permission:Context.get(reviewLC,PermissionV2.Service),sessions:Option.some(sessions),execution:Option.some(exec),processes:Context.get(context,AppProcess.Service),
  analyze:step=>Effect.sync(()=>{
   ctx.taskLucyAnalyzerCalls++
   assert.equal(step.worktree,taskChild.location.directory);assert.equal(step.base,candidate.baseSHA);assert.equal(step.head,candidate.tree)
   if(taskReviewReconcileBlocked)assert.ok(step.packs.some(p=>p.id==='gitleaks'),'Expected actual routed controlled required pack')
return {checks:step.packs.map(p=>taskReviewReconcileBlocked&&p.id==='gitleaks'?{id:p.id,pack:p.id,lane:p.lane,version:'fixture-controlled-cli-native-task-review',status:'not-run' as const,reason:'Controlled fixture unavailable; analyzer not executed',workspaceExecuted:false}:{id:p.id,pack:p.id,lane:p.lane,version:'fixture-controlled-cli-native-task-review',status:'pass' as const,workspaceExecuted:false}),items:{},retained:{uri:'fixture:controlled-cli-native-task-review',total:0,unread:{}}}
  })
 })
 // Exact prior controlled native receipt seeded in a scoped registered runtime, not a projected answer/inserted receipt.
 const priorReview=yield* Effect.scoped(Effect.gen(function*(){
  yield* actualReviewTools.register(TaskGovernance.frontierTools(runtime.toolset)).pipe(Effect.orDie)
  ctx.taskLucySeed={model:run.review!.model,validationID:validation.id,workCard:validation.workCard,artifact:{baseSHA:candidate.baseSHA,headSHA:candidate.tree,changedPaths:candidate.changedPaths,sha256:candidate.sha256,worktree:taskChild.location.directory}}
  return yield* BoardNativeTaskMandate.reviewTaskCandidate({...services,board,sessions,review:runtime,reviewHost:{sessions,execution:exec}},reviewReq).pipe(Effect.ensuring(Effect.sync(()=>{ctx.taskLucySeed=undefined})))
 }))
if(taskReviewReconcileBlocked){
 assert.equal(priorReview.status,'review-blocked');if(priorReview.status!=='review-blocked')throw Error('Expected genuine retained controlled blocked Task review')
 assert.equal(priorReview.reviewerSessionID,reviewerID);assert.equal(priorReview.candidateEventID,value.candidateEventID)
 assert.ok(ctx.taskLucyCalls>=2&&ctx.taskLucyAnalyzerCalls>0);assert.equal(ctx.taskLucyRecordReturned,0)
 const scope={authoritySessionID:parent.id,projectID:parent.projectID,boardProjectID:snap.project.id,issueID:cap.issue.id,validationRecordID:validation.id,candidateEventID:value.candidateEventID,candidateRef:candidate.artifactRef,taskID:queue.taskID,mandateID:queue.mandateID,definitionHash:run.definitionHash,reviewerSessionID:reviewerID,model:run.review!.model}
 const proof=yield* BoardNative.taskReviewBlockedNativeProof(db,scope)
 assert.equal(proof.replyID,priorReview.blocked.sourceReplyID);assert.equal(proof.promptID,priorReview.blocked.promptID);assert.deepEqual(proof.blockers,priorReview.blocked.blockers);assert.ok(proof.blockers.length>0)
 const beforeReceipt=yield* board.nativeJournal(parent.projectID,cap.issue.id),inputsAfterSeed=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),sessionsAfterSeed=(yield* sessions.list()).map(s=>s.id).sort(),factsAfterSeed=yield* BoardMetricFacts.read(db,[taskSession,reviewerID]),attemptsAfterSeed=ctx.transportAttempts,lucyAfterSeed=ctx.taskLucyCalls,analyzesAfterSeed=ctx.taskLucyAnalyzerCalls
 assert.equal((yield* board.nativeState('REC',cap.issue.number))?.taskRuns?.[queue.taskID]?.phase,'review-bound')
 assert.equal(beforeReceipt.entries.filter(e=>e.kind==='task-review-recorded'||e.kind==='task-review-blocked').length,0)
 // Exact disposable proof tamper: projected reply remains unchanged, durable Step.Ended changes -> proof and route held.
 const stepID=EventV2.ID.make(proof.stepEndedEventID)
 const ended=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,stepID)).get().pipe(Effect.orDie);assert.ok(ended)
 yield* db.update(EventV2.EventTable).set({data:{...(ended.data as Record<string,unknown>),finish:'tool-calls'}}).where(eq(EventV2.EventTable.id,stepID)).run().pipe(Effect.orDie)
 yield* Effect.gen(function*(){
  assert.ok(Exit.isFailure(yield* Effect.exit(BoardNative.taskReviewBlockedNativeProof(db,scope))))
  assert.equal((yield* recReview()).status,409)
 }).pipe(Effect.ensuring(db.update(EventV2.EventTable).set({data:ended.data}).where(eq(EventV2.EventTable.id,stepID)).run().pipe(Effect.orDie,Effect.asVoid)))
 assert.deepEqual(yield* BoardNative.taskReviewBlockedNativeProof(db,scope),proof)
 yield* board.settings('REC',{budget_usd:0,reason:'Retained blocked Lucy cap'},'owner');assert.equal((yield* recReview()).status,409);yield* board.settings('REC',{budget_usd:null,reason:'Restore blocked Lucy cap'},'owner')
 ctx.dropKind='task-review-blocked';const lost=yield* recReview();assert.equal(lost.status,503,JSON.stringify(lost.body));const droppedBlocked=ctx.dropped
 const verified=checkedHTTP(yield* recReview(),BoardSchema.NativeTaskReviewReconcileReceipt);assert.equal(verified.status,200,JSON.stringify(verified.body));assert.deepEqual(verified.body,droppedBlocked);assert.ok(verified.body.kind==='task-review-blocked')
 assert.equal(verified.body.kind,'task-review-blocked');assert.equal(verified.body.status,'review-blocked');assert.equal(verified.body.sourceReplyID,proof.replyID);assert.equal(verified.body.reviewBindEventID,value.eventID);assert.equal(verified.body.reviewerSessionID,reviewerID);assert.equal(verified.body.candidateEventID,value.candidateEventID);assert.equal('verdict' in verified.body,false);assert.equal('receiptID' in verified.body,false)
 assert.deepEqual((yield* recReview()).body,verified.body)
 const lastJournal=yield* board.nativeJournal(parent.projectID,cap.issue.id)
 assert.deepEqual(lastJournal.entries.slice(0,beforeReceipt.entries.length),beforeReceipt.entries);assert.deepEqual(lastJournal.entries.slice(beforeReceipt.entries.length).map(e=>[e.kind,e.id]),[['task-review-blocked',verified.body.eventID]])
 const historical=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+beforeReceipt.through));assert.equal(historical.status,200);assert.equal(historical.body.tasks[0].taskMandateStatus,'review-bound');assert.equal(historical.body.tasks[0].taskReviewBlocked,undefined);assert.equal(historical.body.tasks[0].taskReviewResult,undefined)
 const currentRead=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+lastJournal.through));assert.equal(currentRead.status,200);assert.equal(currentRead.body.tasks[0].taskMandateStatus,'review-bound');assert.deepEqual(currentRead.body.tasks[0].taskReviewBlocked,{eventID:verified.body.eventID,candidateEventID:value.candidateEventID,reviewerSessionID:reviewerID,receipt:proof});assert.equal(currentRead.body.tasks[0].taskReviewResult,undefined);assertTaskShape(currentRead.body)
 // Actual existing internal reviewer entry must HOLD before governed runtime, now blocked sidecar is committed.
 const againReview=yield* Effect.exit(BoardNativeTaskMandate.reviewTaskCandidate({...services,board,sessions,review:{governed:()=>Effect.die('Blocked review must not redispatch')},reviewHost:{sessions,execution:exec}},reviewReq))
 assert.ok(Exit.isFailure(againReview));if(Exit.isFailure(againReview))assert.ok(String(againReview.cause).includes('BOARD_TASK_REVIEW_ALREADY_BLOCKED'),String(againReview.cause))
 assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),inputsAfterSeed);assert.deepEqual((yield* sessions.list()).map(s=>s.id).sort(),sessionsAfterSeed);assert.deepEqual(yield* BoardMetricFacts.read(db,[taskSession,reviewerID]),factsAfterSeed)
 assert.equal((yield* childRelay.currentStep(bound.token,bound.binding,taskChild.location.directory)).ledgerSeq,-1)
 assert.equal(ctx.transportAttempts,attemptsAfterSeed);assert.equal(ctx.taskLucyCalls,lucyAfterSeed);assert.equal(ctx.taskLucyAnalyzerCalls,analyzesAfterSeed);assert.equal(ctx.taskLucyRecordReturned,0)
 if(oldFlag===undefined)delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_RECONCILE;else process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_RECONCILE=oldFlag
 console.log(JSON.stringify({actualHost:true,http:true,controlledNativeBlockedReview:true,controlledLucyTurns:ctx.taskLucyCalls,controlledUnavailableAnalyzerFacts:ctx.taskLucyAnalyzerCalls,blocked:verified.body,verifiedNativeProof:proof.stepEndedEventID,reconciliationTransportCalls:ctx.transportAttempts-attemptsAfterSeed,reconciliationAnalyzerCalls:ctx.taskLucyAnalyzerCalls-analyzesAfterSeed,noVerdict:true,noGrade:true,dependentWaiting:true}))
 return
}
 assert.equal(priorReview.status,'review-receipt-recorded-not-graded');if(priorReview.status!=='review-receipt-recorded-not-graded')throw Error('Expected actual controlled native Lucy verdict receipt')
 assert.equal(priorReview.verdict,'APPROVE');assert.equal(priorReview.reviewerSessionID,reviewerID);assert.equal(priorReview.candidateEventID,value.candidateEventID)
 assert.ok(ctx.taskLucyCalls>=3&&ctx.taskLucyAnalyzerCalls>0);assert.equal(ctx.taskLucyRecordReturned,1)
 const nativeReceipt=yield* MaestroReviewRecords.readTaskReview(db,priorReview.receiptID);assert.ok(nativeReceipt)
 assert.equal(nativeReceipt.taskOrigin.reviewerSessionID,reviewerID);assert.equal(nativeReceipt.taskOrigin.bindEventID,value.eventID)
 const proof=yield* BoardNative.taskReviewNativeProof(db,priorReview.receiptID)
 const beforeReceipt=yield* board.nativeJournal(parent.projectID,cap.issue.id),inputsAfterSeed=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),sessionsAfterSeed=(yield* sessions.list()).map(s=>s.id).sort(),factsAfterSeed=yield* BoardMetricFacts.read(db,[taskSession,reviewerID]),attemptsAfterSeed=ctx.transportAttempts,lucyAfterSeed=ctx.taskLucyCalls,analyzesAfterSeed=ctx.taskLucyAnalyzerCalls
 assert.equal((yield* board.nativeState('REC',cap.issue.number))?.taskRuns?.[queue.taskID]?.phase,'review-bound')
 assert.equal(beforeReceipt.entries.filter(e=>e.kind==='task-review-recorded').length,0)
 yield* board.settings('REC',{budget_usd:0,reason:'Retained Lucy verdict cap'},'owner');assert.equal((yield* recReview()).status,409);yield* board.settings('REC',{budget_usd:null,reason:'Restore retained Lucy verdict cap'},'owner')
 yield* board.settings('REC',{review_tier:'deep',reason:'Retained Lucy review settings drift'},'owner');assert.equal((yield* recReview()).status,409);yield* board.settings('REC',{review_tier:'quick',reason:'Restore exact fixture review settings'},'owner')
 ctx.dropKind='task-review-recorded';const lost=yield* recReview();assert.equal(lost.status,503,JSON.stringify(lost.body));const droppedVerdict=ctx.dropped
 const verified=checkedHTTP(yield* recReview(),BoardSchema.NativeTaskReviewReconcileReceipt);assert.equal(verified.status,200,JSON.stringify(verified.body));assert.deepEqual(verified.body,droppedVerdict);assert.ok(verified.body.kind==='task-review-recorded')
 assert.equal(verified.body.kind,'task-review-recorded');assert.equal(verified.body.status,'review-recorded-ungraded');assert.equal(verified.body.receiptID,priorReview.receiptID);assert.equal(verified.body.verdict,'APPROVE');assert.equal(verified.body.reviewBindEventID,value.eventID);assert.equal(verified.body.reviewerSessionID,reviewerID);assert.equal(verified.body.candidateEventID,value.candidateEventID)
 assert.deepEqual((yield* recReview()).body,verified.body)
 const lastJournal=yield* board.nativeJournal(parent.projectID,cap.issue.id);assert.deepEqual(lastJournal.entries.slice(0,beforeReceipt.entries.length),beforeReceipt.entries);assert.deepEqual(lastJournal.entries.slice(beforeReceipt.entries.length).map(e=>[e.kind,e.id]),[['task-review-recorded',verified.body.eventID]])
 const historical=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+beforeReceipt.through));assert.equal(historical.status,200);assert.equal(historical.body.tasks[0].taskMandateStatus,'review-bound');assert.equal(historical.body.tasks[0].taskReviewResult,undefined)
 const currentRead=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+lastJournal.through));assert.equal(currentRead.status,200);assert.equal(currentRead.body.tasks[0].taskMandateStatus,'review-recorded');assert.deepEqual(currentRead.body.tasks[0].taskReviewResult,{eventID:verified.body.eventID,reviewReceiptID:priorReview.receiptID,verdict:'APPROVE',receipt:proof});assertTaskShape(currentRead.body)
 assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),inputsAfterSeed);assert.deepEqual((yield* sessions.list()).map(s=>s.id).sort(),sessionsAfterSeed);assert.deepEqual(yield* BoardMetricFacts.read(db,[taskSession,reviewerID]),factsAfterSeed)
 assert.equal((yield* childRelay.currentStep(bound.token,bound.binding,taskChild.location.directory)).ledgerSeq,-1)
 assert.equal(ctx.transportAttempts,attemptsAfterSeed);assert.equal(ctx.taskLucyCalls,lucyAfterSeed);assert.equal(ctx.taskLucyAnalyzerCalls,analyzesAfterSeed);assert.equal(ctx.taskLucyRecordReturned,1)
if(taskGradeReconcilePositive){
 const {BoardTaskWorkflowMandate}=yield* Effect.promise(()=>import('@orchestra/core/board/task-workflow-mandate'))
 const {RelayWorkflowBinding}=yield* Effect.promise(()=>import('@orchestra/core/relay-workflow-binding'))
 const {RelayWorkflowEvaluator}=yield* Effect.promise(()=>import('@orchestra/core/relay-workflow-evaluator'))
 const {RelayWorkflowTransition}=yield* Effect.promise(()=>import('@orchestra/core/relay-workflow-transition'))
 const {WorkflowRelayV2}=yield* Effect.promise(()=>import('@orchestra/maestro/test/native-board-reconcile'))
 const {WorkflowSettlementV2}=yield* Effect.promise(()=>import('@orchestra/maestro/test/native-board-reconcile'))
 const {BoardNativePackage}=yield* Effect.promise(()=>import('@orchestra/maestro/test/native-board-reconcile'))
 const {ArmState}=yield* Effect.promise(()=>import('@orchestra/relay/arm/state'))
 const {ArmLoad}=yield* Effect.promise(()=>import('@orchestra/relay/arm/load'))
 const {LedgerVerify}=yield* Effect.promise(()=>import('@orchestra/relay/ledger/verify'))
 const {GateShell}=yield* Effect.promise(()=>import('@orchestra/relay/gate/shell'))
 const {JudgeConfig}=yield* Effect.promise(()=>import('@orchestra/relay/judge/config'))
 const {Redacted}=yield* Effect.promise(()=>import('effect'))
 const {RelayArm}=yield* Effect.promise(()=>import('@orchestra/schema/relay-arm'))
 const gradeRoute='/issue/'+cap.issue.id+'/task/grade/reconcile'
 const runGrade=(yield* board.nativeState('REC',cap.issue.number))?.taskRuns?.[queue.taskID]
 assert.ok(runGrade?.reviewResult&&runGrade.phase==='review-recorded')
 const gradeInput={projectID:snap.project.id,taskID:queue.taskID,reviewEventID:verified.body.eventID,expectedTaskRevision:runGrade.revision}
 const recGrade=(body=gradeInput)=>request(gradeRoute,'POST',body)
 delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_GRADE_RECONCILE
 const disabled=yield* recGrade();assert.equal(disabled.status,409);assert.ok(JSON.stringify(disabled.body).includes('Native Task grade reconciliation is disabled'))
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_GRADE_RECONCILE='1'
 const preGrade=yield* childRelay.currentStep(bound.token,bound.binding,taskChild.location.directory)
 assert.equal(preGrade.ledgerSeq,-1);assert.equal(preGrade.pending,undefined)
 const journalBefore=yield* board.nativeJournal(parent.projectID,cap.issue.id)
 assert.equal((yield* recGrade()).status,409)
 assert.equal((yield* recGrade({...gradeInput,reviewEventID:value.eventID})).status,409)
 assert.equal((yield* recGrade({...gradeInput,expectedTaskRevision:gradeInput.expectedTaskRevision+1})).status,409)
 assert.equal((yield* recGrade({...gradeInput,expectedTaskRevision:-1})).status,400)
 assert.equal((yield* request('/issue/'+other.issue.id+'/task/grade/reconcile','POST',gradeInput)).status,409)
 assert.deepEqual(yield* childRelay.currentStep(bound.token,bound.binding,taskChild.location.directory),preGrade)
 assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),journalBefore)
 assert.equal(ctx.transportAttempts,attemptsAfterSeed)
 const liveGradeProbe=ctx.taskReviewStartMode==='grade'?yield* probeTaskGradeStart(ctx,queue,gradeInput):undefined
 if(liveGradeProbe?.terminal)return
 // Controlled prior grade only in disposable fixture. Existing native HMAC evaluator and actual exact binding/settlement;
 // test-only GateShell responds to a single exact authored 'true' command without spawning it.
 const placement=taskChild.location.directory,settlement=runGrade.reviewResult.settlement
 const authoritySeats=Context.getOption(lc,MaestroSeats.Service);assert.ok(Option.isSome(authoritySeats),"Native Maestro seats unavailable")
 const publication=yield* WorkflowRelayV2.publication(relay,parent,{store,seats:authoritySeats.value,atlas:reviewerServices.atlas})
 const materialized=yield* RelayWorkflowBinding.revalidate(publication,bound.binding.definition)
 assert.equal(materialized.sprint.work_packages.length,1)
 assert.deepEqual(materialized.sprint.work_packages[0]!.checklist?.filter(x=>!x.host_check).map(x=>x.cmd),['true'])
 const guard=Effect.gen(function*(){
  yield* BoardTaskWorkflowMandate.current(db,bound)
  const exact=yield* BoardNativeTaskMandate.verifyFrozenTaskCandidate({...services,board},recRequest)
  assert.equal(exact.eventID,value.candidateEventID);assert.deepEqual(exact.receipt,candidate)
  assert.deepEqual(yield* BoardNative.taskReviewNativeProof(db,priorReview.receiptID),proof)
  assert.deepEqual((yield* RelayWorkflowBinding.revalidate(publication,bound.binding.definition)).definition,materialized.definition)
 }).pipe(Effect.tapCause(c=>Effect.sync(()=>console.error('Controlled grade fixture guard failed',String(c)))),Effect.mapError(e=>e instanceof RelayWorkflowBinding.Held?e:new RelayWorkflowBinding.Held({reason:'CONTROLLED_GRADE_FIXTURE_REVALIDATION'})))
 let seedPrepared=0,seedCommands=0,seedPackage=0,seedCold=0,beforeEntered=0,beforeReturned=0
const namedScope=BoardNative.packageObservationScope(bound,value.candidateEventID,candidate,priorReview.receiptID,settlement)
const xml='<testsuites tests="1" assertions="1" failures="0" skipped="0"><testsuite tests="1" assertions="1" failures="0" skipped="0"><testcase file="'+pinnedFile+'" name="accepted API contract" assertions="1"/></testsuite></testsuites>'
const parsed=singleTaskWP?yield* WorkflowSettlementV2.parsePackageReport(xml,0):undefined
if(singleTaskWP&&(!parsed?.report||parsed.outcome.status!=='pass'))return yield* Effect.die('Controlled single-WP named report must parse')
let namedObservation:Effect.Success<ReturnType<typeof BoardNativePackage.record>>|undefined
 const priorInput={token:bound.token,binding:bound.binding,settlement,agentID:taskSession,revalidate:()=>guard,prepare:()=>Effect.gen(function*(){seedPrepared++;if(singleTaskWP){if(!parsed?.report)return yield* Effect.die('Controlled report unavailable');namedObservation=yield* BoardNativePackage.record({db,events:Context.get(context,EventV2.Service),git:cli},bound,namedScope,placement,parsed.report)}}),hostChecks:new Map([
  ['package-verification',(x:import('@orchestra/schema/relay-arm').RelayArm.HostCheckInput)=>WorkflowSettlementV2.adapt(Effect.sync(()=>{if(singleTaskWP)assert.ok(namedObservation?.id.startsWith('evt_board_package_'));seedPackage++;return {status:'pass' as const,exitCode:0}}),{projectID:parent.projectID,sessionID:parent.id},singleTaskWP?namedObservation?.id:'controlled-cli-fixture-package-verification')(x)],
  ['cold-review',WorkflowSettlementV2.adapt(BoardNative.taskReviewNativeProof(db,priorReview.receiptID).pipe(Effect.tap(p=>Effect.sync(()=>{assert.deepEqual(p,proof);seedCold++})),Effect.as({status:'pass' as const,exitCode:0})),{projectID:parent.projectID,sessionID:parent.id},priorReview.receiptID)]
 ])}
 // Read ONLY the already-generated isolated fixture key. Never read user's real key or log it. If fixture global
 // data not underneath root, fail here and launch with proper isolated XDG_DATA_HOME under this test root.
 const fixtureRoot=yield* Effect.promise(()=>fs.realpath(root)),fixtureKey=yield* Effect.promise(()=>fs.realpath(childRelay.paths.key))
 const relKey=path.relative(fixtureRoot,fixtureKey)
 assert.ok(relKey&&!relKey.startsWith('..'+path.sep)&&relKey!=='..'&&!path.isAbsolute(relKey),'Fixture-only ledger key custody required')
 assert.equal(path.basename(fixtureKey),'ledger.key')
 const key=yield* Effect.promise(()=>fs.readFile(fixtureKey,'utf8'));assert.ok(/^[0-9a-f]{64}$/.test(key),'Invalid disposable fixture key format')
 const seedArm=ArmState.Store.of({armsDir:childRelay.paths.arms,ledgerKey:Option.some(Redacted.make(key))})
 const seedDir=path.join(seedArm.armsDir,bound.token)
 const seedLoad=yield* ArmLoad.arm(seedDir);assert.equal(seedLoad.meta.workdir,placement)
 const seedVerify=yield* LedgerVerify.verify(path.join(seedDir,RelayArm.Files.ledger),Redacted.make(key));assert.equal(seedVerify.exit,2)
 console.log('Controlled prior grade arm loaded, missing ledger verified')
 const actualGit=GateShell.Git.of({run:(cwd,args)=>Effect.gen(function*(){
  assert.equal(cwd,placement);assert.deepEqual(args,['rev-parse','HEAD'])
  const r=yield* cli.run(['--no-replace-objects','rev-parse','HEAD'],{cwd})
  if(r.truncated)return yield* new GateShell.Unavailable({reason:'spawn'})
  return {exitCode:r.exitCode,stdout:new Uint8Array(r.stdout)}
 }).pipe(Effect.mapError(()=>new GateShell.Unavailable({reason:'spawn'})))})
 const noCommand=GateShell.Service.of({run:()=>Effect.die('No actual command invocation allowed')})
 const controlled=GateShell.Service.of({run:x=>Effect.sync(()=>{assert.equal(x.program,'true');assert.equal(x.cwd,placement);assert.deepEqual(x.env,bound.binding.definition.parameters);seedCommands++;return {exitCode:0,output:'controlled fixture result only; no execution'}})})
 const evaluator:import('@orchestra/core/relay-workflow-transition').RelayWorkflowTransition.Evaluator={evaluate:(plain,boundary)=>RelayWorkflowEvaluator.native.evaluate({...plain,binding:bound.binding,settlement},{...boundary,before:()=>Effect.gen(function*(){beforeEntered++;const result=yield* boundary.before();beforeReturned++;return result}).pipe(Effect.tapCause(c=>Effect.sync(()=>console.error('Controlled grade before failed',String(c)))))}).pipe(Effect.provideService(GateShell.Service,controlled)),reconcile:(input,checkpoint)=>RelayWorkflowEvaluator.native.reconcile(input,checkpoint)}
 const signedGrade=yield* BoardTaskWorkflowMandate.withGrade(db,bound,settlement,guard,RelayWorkflowTransition.transition(priorInput).pipe(
  Effect.provideService(RelayWorkflowTransition.NativeEvaluator,evaluator),
  Effect.provideService(GateShell.Service,noCommand),Effect.provideService(GateShell.Git,actualGit),
  Effect.provideService(JudgeConfig.Service,{judge:()=>Effect.die('No model judge permitted')}),
  Effect.provideService(ArmState.Store,seedArm)
 )).pipe(Effect.tapCause(()=>Effect.sync(()=>console.error('Controlled grade fixture counters',JSON.stringify({beforeEntered,beforeReturned,seedPrepared,seedCommands,seedPackage,seedCold})))))
 assert.equal(signedGrade.outcome,'complete');assert.deepEqual(signedGrade.failing,[]);assert.deepEqual([seedPrepared,seedCommands,seedPackage,seedCold],[1,1,1,1])
 assert.ok(childRelay.settledReceipt)
 const signed=yield* childRelay.settledReceipt({token:bound.token,binding:bound.binding,settlement,worktree:placement})
if(singleTaskWP){
 assert.ok(namedObservation)
 assert.deepEqual(yield* BoardNative.readPackageObservation(db,namedObservation.id,namedScope),namedObservation.body)
 const blob=(yield* cli.run(['--no-replace-objects','rev-parse',candidate.tree+':'+pinnedFile],{cwd:placement})).text().trim()
 assert.deepEqual(namedObservation.body.caseInventory,[{file:pinnedFile,name:'accepted API contract',assertions:1,blobSHA:blob}])
 assert.equal(signed.checklist.find(x=>x.host_check==='package-verification')?.event_id,namedObservation.id)
}
 assert.equal(signed.checklist.length,3);assert.deepEqual(signed.evaluation,signedGrade);assert.equal(signed.view.state,'complete')
 assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),journalBefore)
 // A genuine signed receipt cannot be replaced by a modified ledger. Exact restoration only in disposable fixture.
 const ledgerPath=path.join(childRelay.paths.arms,bound.token,RelayArm.Files.ledger),ledger=yield* Effect.promise(()=>fs.readFile(ledgerPath))
 const edited=ledger.toString('utf8').replace('"verdict":"pass"','"verdict":"fail"');assert.notEqual(edited,ledger.toString('utf8'))
 yield* Effect.promise(()=>fs.writeFile(ledgerPath,edited))
 yield* Effect.gen(function*(){assert.equal((yield* recGrade()).status,409)}).pipe(Effect.ensuring(Effect.promise(()=>fs.writeFile(ledgerPath,ledger))))
 yield* board.settings('REC',{budget_usd:0,reason:'Retained grade cap'},'owner');assert.equal((yield* recGrade()).status,409);yield* board.settings('REC',{budget_usd:null,reason:'Restore retained grade cap'},'owner')
 const recordGrade=ctx.taskReviewStartMode==='grade'?()=>request('/issue/'+cap.issue.id+'/task/grade/start','POST',gradeInput):recGrade
 ctx.dropKind='task-grade-recorded';const lost=yield* recordGrade();assert.equal(lost.status,503,JSON.stringify(lost.body));const droppedGrade=ctx.dropped
 const actual=checkedHTTP(yield* recordGrade(),BoardSchema.NativeTaskGradeReconcileReceipt);assert.equal(actual.status,200,JSON.stringify(actual.body));assert.deepEqual(actual.body,droppedGrade)
 assert.equal(actual.body.kind,'task-grade-recorded');assert.equal(actual.body.status,'grade-recorded-not-accepted');assert.equal(actual.body.anchor,signed.anchor);assert.equal(actual.body.outcome,'complete');assert.equal(actual.body.reviewReceiptID,priorReview.receiptID);assert.equal(actual.body.reviewEventID,verified.body.eventID)
 assert.deepEqual((yield* recGrade()).body,actual.body)
 const finalJournal=yield* board.nativeJournal(parent.projectID,cap.issue.id)
 assert.deepEqual(finalJournal.entries.slice(0,journalBefore.entries.length),journalBefore.entries);assert.deepEqual(finalJournal.entries.slice(journalBefore.entries.length).map(e=>[e.kind,e.id]),[['task-grade-recorded',actual.body.eventID]])
 assert.deepEqual((yield* request('/issue/'+cap.issue.id+'/plan?through='+journalBefore.through)).body,currentRead.body)
 const current=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+finalJournal.through));assert.equal(current.status,200);assert.equal(current.body.tasks[0].taskMandateStatus,'grade-recorded');assert.ok(current.body.tasks[0].taskGradeResult);assert.equal(current.body.tasks[0].taskGradeResult.eventID,actual.body.eventID);assert.equal(current.body.tasks[0].taskGradeResult.proof.anchor,signed.anchor);assert.equal(current.body.tasks[0].taskAcceptance,undefined);assertTaskShape(current.body)
 assert.deepEqual(yield* childRelay.currentStep(bound.token,bound.binding,placement),signed.view)
 assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),inputsAfterSeed);assert.deepEqual((yield* sessions.list()).map(s=>s.id).sort(),sessionsAfterSeed);assert.deepEqual(yield* BoardMetricFacts.read(db,[taskSession,reviewerID]),factsAfterSeed)
 assert.deepEqual([seedPrepared,seedCommands,seedPackage,seedCold],[1,1,1,1]);assert.equal(ctx.taskLucyCalls,lucyAfterSeed);assert.equal(ctx.taskLucyAnalyzerCalls,analyzesAfterSeed);assert.equal(ctx.transportAttempts,attemptsAfterSeed)
if(taskAcceptancePositive){
 const acceptanceRoute='/issue/'+cap.issue.id+'/task/accept'
 const gradeRun=(yield* board.nativeState('REC',cap.issue.number))?.taskRuns?.[queue.taskID]
 assert.ok(gradeRun?.gradeResult&&gradeRun.phase==='grade-recorded')
 const acceptInput={projectID:snap.project.id,taskID:queue.taskID,gradeEventID:actual.body.eventID,expectedTaskRevision:gradeRun.revision}
 const accept=(body=acceptInput)=>request(acceptanceRoute,'POST',body)
 delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_ACCEPT
 const disabled=yield* accept();assert.equal(disabled.status,409);assert.ok(JSON.stringify(disabled.body).includes('Native Task acceptance is disabled'))
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_ACCEPT='1'
 const gradeRow=(yield* BoardNative.readJournalEntries(db,snap.project.id)).find(x=>x.id===actual.body.eventID)
 assert.ok(gradeRow?.event.occurredAt!==undefined)
 const expected=BoardNative.taskAcceptedCommit({tree:candidate.tree,baseSHA:candidate.baseSHA,gradeEventID:actual.body.eventID,occurredAt:gradeRow.event.occurredAt})
 const ref=BoardNative.taskAcceptedRef({boardProjectID:snap.project.id,issueID:cap.issue.id,taskID:queue.taskID,mandateID:queue.mandateID,gradeEventID:actual.body.eventID})
 const sourceGit=(args:readonly string[])=>cli.run(['--no-replace-objects',...args],{cwd:directory})
 const childGit=(args:readonly string[])=>cli.run(['--no-replace-objects',...args],{cwd:placement})
 const sourceHead=yield* sourceGit(['rev-parse','HEAD']),sourceStatus=yield* sourceGit(['status','--porcelain=v1','-z']),childHead=yield* childGit(['rev-parse','HEAD']),childStatus=yield* childGit(['status','--porcelain=v1','-z'])
 assert.equal(sourceHead.exitCode,0);assert.equal(sourceStatus.exitCode,0);assert.equal(childHead.exitCode,0);assert.equal(childStatus.exitCode,0)
 assert.equal((yield* sourceGit(['show-ref','--verify','--quiet',ref])).exitCode,1)
 assert.equal((yield* accept({...acceptInput,gradeEventID:verified.body.eventID})).status,409)
 assert.equal((yield* accept({...acceptInput,expectedTaskRevision:acceptInput.expectedTaskRevision+1})).status,409)
 assert.equal((yield* accept({...acceptInput,expectedTaskRevision:-1})).status,400)
 assert.equal((yield* request('/issue/'+other.issue.id+'/task/accept','POST',acceptInput)).status,409)
 yield* board.settings('REC',{budget_usd:0,reason:'Official Task acceptance cap'},'owner');assert.equal((yield* accept()).status,409);yield* board.settings('REC',{budget_usd:null,reason:'Restore official acceptance cap'},'owner')
 // Actual candidate drift cannot cause candidate substitution or create accepted ref.
 const actualFile=path.join(placement,'src/schema/contract.txt'),bytes=yield* Effect.promise(()=>fs.readFile(actualFile))
 yield* Effect.promise(()=>fs.writeFile(actualFile,Buffer.concat([bytes,Buffer.from('unexpected acceptance drift\n')])))
 yield* Effect.gen(function*(){assert.equal((yield* accept()).status,409);assert.equal((yield* sourceGit(['show-ref','--verify','--quiet',ref])).exitCode,1)}).pipe(Effect.ensuring(Effect.promise(()=>fs.writeFile(actualFile,bytes))))
 assert.equal((yield* sourceGit(['show-ref','--verify','--quiet',ref])).exitCode,1)
 assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),finalJournal)
 ctx.dropKind='task-accepted';const lostAcceptance=yield* accept();assert.equal(lostAcceptance.status,503,JSON.stringify(lostAcceptance.body));const droppedAcceptance=ctx.dropped
 const official=checkedHTTP(yield* accept(),BoardSchema.NativeTaskAcceptReceipt);assert.equal(official.status,200,JSON.stringify(official.body));assert.deepEqual(official.body,droppedAcceptance)
 assert.equal(official.body.kind,'task-accepted');assert.equal(official.body.status,'accepted');assert.equal(official.body.commitSHA,expected.commitSHA);assert.equal(official.body.acceptedRef,ref);assert.equal(official.body.gradeEventID,actual.body.eventID)
 assert.deepEqual((yield* accept()).body,official.body)
 const object=yield* sourceGit(['cat-file','commit',expected.commitSHA]);assert.equal(object.exitCode,0);assert.deepEqual(object.stdout,expected.bytes)
 assert.equal((yield* sourceGit(['symbolic-ref','-q',ref])).exitCode,1);assert.equal((yield* sourceGit(['rev-parse','--verify',ref])).text().trim(),expected.commitSHA)
 assert.deepEqual((yield* sourceGit(['rev-parse','HEAD'])).stdout,sourceHead.stdout);assert.deepEqual((yield* sourceGit(['status','--porcelain=v1','-z'])).stdout,sourceStatus.stdout)
 assert.deepEqual((yield* childGit(['rev-parse','HEAD'])).stdout,childHead.stdout);assert.deepEqual((yield* childGit(['status','--porcelain=v1','-z'])).stdout,childStatus.stdout)
 const acceptedJournal=yield* board.nativeJournal(parent.projectID,cap.issue.id)
 assert.deepEqual(acceptedJournal.entries.slice(0,finalJournal.entries.length),finalJournal.entries);assert.deepEqual(acceptedJournal.entries.slice(finalJournal.entries.length).map(e=>[e.kind,e.id]),[['task-accepted',official.body.eventID]])
 assert.deepEqual((yield* request('/issue/'+cap.issue.id+'/plan?through='+finalJournal.through)).body,current.body)
 const acceptedRead=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+acceptedJournal.through))
 assert.equal(acceptedRead.status,200);assert.equal(acceptedRead.body.tasks[0].taskMandateStatus,'accepted');assert.ok(acceptedRead.body.tasks[0].taskAcceptance);assert.equal(acceptedRead.body.tasks[0].taskAcceptance.eventID,official.body.eventID);assert.equal(acceptedRead.body.tasks[0].taskAcceptance.proof.commitSHA,expected.commitSHA);assertTaskShape(acceptedRead.body,true)
 assert.equal((yield* board.nativeState('REC',cap.issue.number))?.column,'backend')
 // Historical acceptance does not inspect mutable child bytes or reaccept. Source immutable direct ref is essential.
 yield* Effect.promise(()=>fs.writeFile(actualFile,Buffer.concat([bytes,Buffer.from('later child drift\n')])))
 yield* Effect.gen(function*(){assert.deepEqual((yield* accept()).body,official.body)}).pipe(Effect.ensuring(Effect.promise(()=>fs.writeFile(actualFile,bytes))))
 assert.equal((yield* sourceGit(['update-ref','--no-deref','-d',ref,expected.commitSHA])).exitCode,0)
 yield* Effect.gen(function*(){assert.equal((yield* accept()).status,409);assert.equal((yield* sourceGit(['show-ref','--verify','--quiet',ref])).exitCode,1)}).pipe(Effect.ensuring(Effect.gen(function*(){assert.equal((yield* sourceGit(['update-ref','--no-deref',ref,expected.commitSHA,'0'.repeat(expected.commitSHA.length)])).exitCode,0)})))
 assert.deepEqual((yield* accept()).body,official.body)
 assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),acceptedJournal)
 assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),inputsAfterSeed);assert.deepEqual((yield* sessions.list()).map(s=>s.id).sort(),sessionsAfterSeed);assert.deepEqual(yield* BoardMetricFacts.read(db,[taskSession,reviewerID]),factsAfterSeed)
 assert.deepEqual(yield* childRelay.currentStep(bound.token,bound.binding,placement),signed.view)
 assert.deepEqual([seedPrepared,seedCommands,seedPackage,seedCold],[1,1,1,1]);assert.equal(ctx.taskLucyCalls,lucyAfterSeed);assert.equal(ctx.taskLucyAnalyzerCalls,analyzesAfterSeed);assert.equal(ctx.transportAttempts,attemptsAfterSeed)
 if(ctx.taskReviewStartMode==='grade'){const {Omni}=yield* Effect.promise(()=>import('@orchestra/core/omni')),omni=Omni.snapshot();console.log('BOARD_PLANNING_START',JSON.stringify({mode:'task-grade',actualHTTP:true,liveGradeHold:liveGradeProbe?.reason,pristine:liveGradeProbe?.pristine,controlledGrade:true,controlledReview:true,receipt:actual.body,accepted:official.body,transportAttempts:ctx.transportAttempts,column:'backend',omni}));return}
if(singleTaskWP||process.env.BOARD_NATIVE_WP_INTEGRATION_PREPARE_NEGATIVE_FIXTURE==='1'){
 const integrationRoute='/issue/'+cap.issue.id+'/integration/prepare',acceptedRun=(yield* board.nativeState('REC',cap.issue.number))?.taskRuns?.[queue.taskID]
 assert.ok(acceptedRun?.acceptance&&acceptedRun.phase==='accepted')
 const wpInput={projectID:snap.project.id,taskID:queue.taskID,acceptanceEventID:official.body.eventID,expectedTaskRevision:acceptedRun.revision}
 const prepareWP=(body=wpInput)=>request(integrationRoute,'POST',body)
 const originalSessions=(yield* sessions.list()).map(s=>s.id).sort(),originalInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
 delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_WP_INTEGRATION_PREPARE
 const disabled=yield* prepareWP();assert.equal(disabled.status,409);assert.ok(JSON.stringify(disabled.body).includes('Native WP integration preparation is disabled'))
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_WP_INTEGRATION_PREPARE='1'
 assert.equal((yield* prepareWP({...wpInput,acceptanceEventID:actual.body.eventID})).status,409)
 assert.equal((yield* prepareWP({...wpInput,expectedTaskRevision:wpInput.expectedTaskRevision+1})).status,409)
 assert.equal((yield* prepareWP({...wpInput,expectedTaskRevision:-1})).status,400)
 assert.equal((yield* request('/issue/'+other.issue.id+'/integration/prepare','POST',wpInput)).status,409)
 yield* board.settings('REC',{budget_usd:0,reason:'WP integration cap'},'owner');assert.equal((yield* prepareWP()).status,409);yield* board.settings('REC',{budget_usd:null,reason:'Restore WP integration cap'},'owner')
 assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),acceptedJournal)
 assert.deepEqual((yield* sessions.list()).map(s=>s.id).sort(),originalSessions);assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),originalInputs)
 if(!singleTaskWP){
  const refused=yield* prepareWP();assert.equal(refused.status,409);assert.ok(JSON.stringify(refused.body).includes('All reviewed Tasks must be officially accepted'))
  assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),acceptedJournal);assert.deepEqual((yield* sessions.list()).map(s=>s.id).sort(),originalSessions);assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),originalInputs)
  assert.equal(ctx.transportAttempts,attemptsAfterSeed);console.log(JSON.stringify({actualHost:true,wpPreparationHeldMissingSibling:true,officialTaskAcceptance:official.body,dependentReady:true,dependentStarted:false}));return
 }
 if(ctx.taskReviewStartMode?.startsWith('wp-')){
  process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_WP_ASSESSMENT_RECONCILE='1';process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_WP_ASSESSMENT='1'
  const actionRead=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+acceptedJournal.through))
  assert.deepEqual(actionRead.body.wpAction,{kind:'prepare',taskID:wpInput.taskID,acceptanceEventID:wpInput.acceptanceEventID,expectedTaskRevision:wpInput.expectedTaskRevision})
  delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_WP_ASSESSMENT;delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_WP_ASSESSMENT_RECONCILE
 }
 ctx.dropKind='wp-integration-queued';const lostWP=yield* prepareWP();assert.equal(lostWP.status,503,JSON.stringify(lostWP.body));const droppedWP=ctx.dropped
 const prepared=checkedHTTP(yield* prepareWP(),BoardSchema.NativeWPIntegrationPrepareReceipt);assert.equal(prepared.status,200,JSON.stringify(prepared.body));assert.deepEqual(prepared.body,droppedWP);assert.equal(prepared.body.kind,'wp-integration-queued');assert.equal(prepared.body.status,'queued');assert.equal(prepared.body.wakeRequested,false);assert.equal(prepared.body.acceptanceEventID,official.body.eventID)
 assert.deepEqual((yield* prepareWP()).body,prepared.body)
 const integrationState=yield* board.nativeState('REC',cap.issue.number)
 assert.equal(integrationState?.column,'integration');assert.equal(integrationState?.integrationRef,undefined);assert.equal(integrationState?.closureRef,undefined);assert.ok(integrationState?.wpChain&&integrationState.wpChainGeneral?.queued)
 const chain=integrationState.wpChain,bind=integrationState.wpChainGeneral!
 assert.equal(chain.chainRef,prepared.body.chainRef);assert.equal(chain.proof.headSHA,official.body.commitSHA);assert.equal(chain.proof.acceptances.length,1);assert.equal(chain.proof.acceptances[0]!.acceptanceEventID,official.body.eventID);assert.deepEqual(chain.proof.changedPaths,['src/schema/contract.txt'])
 assert.equal(bind.action.sessionID,prepared.body.sessionID);assert.equal(bind.action.terminalGradeAnchor,signed.anchor)
 const generalID=SessionV2.ID.make(prepared.body.sessionID),general=yield* store.get(generalID);assert.ok(general)
 assert.equal(general.parentID,parent.id);assert.equal(general.agent,'general');assert.equal(general.projectID,parent.projectID);assert.equal(general.location.directory,parent.location.directory);assert.equal(general.model?.id,bind.action.model.id)
 const exactGeneral=yield* BoardPlanningSession.exactWPIntegration(db,generalID)
 assert.equal(exactGeneral.promptID,prepared.body.promptID);assert.equal(exactGeneral.bindEventID,prepared.body.bindEventID)
 const inputs=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,generalID)).all().pipe(Effect.orDie);assert.equal(inputs.length,1);assert.equal(inputs[0]!.id,prepared.body.promptID);assert.equal(inputs[0]!.admitted_seq,prepared.body.admittedSeq);assert.equal(inputs[0]!.wake_requested,false);assert.equal(inputs[0]!.promoted_seq,null);assert.equal(inputs[0]!.prompt_context,null)
 assert.equal((yield* sessions.context(generalID)).length,0)
 assert.deepEqual((yield* sessions.list()).map(s=>s.id).sort(),[...originalSessions,generalID].sort())
 const finalInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie);assert.equal(finalInputs.length,originalInputs.length+1);assert.deepEqual(finalInputs.filter(i=>i.id!==prepared.body.promptID),originalInputs)
 const integratedJournal=yield* board.nativeJournal(parent.projectID,cap.issue.id)
 assert.deepEqual(integratedJournal.entries.slice(0,acceptedJournal.entries.length),acceptedJournal.entries);assert.deepEqual(integratedJournal.entries.slice(acceptedJournal.entries.length).map(e=>[e.kind,e.id]),[['wp-chain-ready',prepared.body.chainEventID],['wp-chain-bind',prepared.body.bindEventID],['wp-chain-queued',prepared.body.eventID]])
 assert.deepEqual((yield* request('/issue/'+cap.issue.id+'/plan?through='+acceptedJournal.through)).body,acceptedRead.body)
 // Source-only accepted replay remains valid during integration even if current campaign/card lifecycle changed.
 assert.deepEqual((yield* accept()).body,official.body)
 assert.deepEqual(yield* childRelay.currentStep(bound.token,bound.binding,placement),signed.view)
 assert.deepEqual(yield* BoardMetricFacts.read(db,[taskSession,reviewerID]),factsAfterSeed);assert.equal(ctx.transportAttempts,attemptsAfterSeed);assert.equal(ctx.taskLucyCalls,lucyAfterSeed);assert.equal(ctx.taskLucyAnalyzerCalls,analyzesAfterSeed);assert.deepEqual([seedPrepared,seedCommands,seedPackage,seedCold],[1,1,1,1])
 assert.deepEqual((yield* sourceGit(['rev-parse','HEAD'])).stdout,sourceHead.stdout);assert.deepEqual((yield* sourceGit(['status','--porcelain=v1','-z'])).stdout,sourceStatus.stdout)
if(wpAssessmentPositive){
 const assessmentRoute='/issue/'+cap.issue.id+'/integration/reconcile',assessmentInput={projectID:snap.project.id,queueEventID:prepared.body.eventID,expectedRevision:integrationState.revision}
 const reconcileAssessment=(body=assessmentInput)=>request(assessmentRoute,'POST',body)
 delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_WP_ASSESSMENT_RECONCILE
 const disabled=yield* reconcileAssessment();assert.equal(disabled.status,409)
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_WP_ASSESSMENT_RECONCILE='1'
 const missing=yield* reconcileAssessment();assert.equal(missing.status,409,JSON.stringify(missing.body));assert.equal(ctx.generalCalls,0)
 assert.equal((yield* reconcileAssessment({...assessmentInput,queueEventID:prepared.body.bindEventID})).status,409)
 assert.equal((yield* reconcileAssessment({...assessmentInput,expectedRevision:assessmentInput.expectedRevision+1})).status,409)
 assert.equal((yield* reconcileAssessment({...assessmentInput,expectedRevision:-1})).status,400)
 yield* board.settings('REC',{budget_usd:0,reason:'General assessment cap'},'owner');assert.equal((yield* reconcileAssessment()).status,409);yield* board.settings('REC',{budget_usd:null,reason:'Restore assessment cap'},'owner')
 assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),integratedJournal);assert.equal(ctx.transportAttempts,attemptsAfterSeed)
 const report={candidateRef:chain.chainRef,verdict:'ready' as const,axioms:BoardNative.wpAxioms.map(name=>({name,status:'satisfied' as const,evidence:[chain.chainRef,...chain.proof.acceptances.map(a=>a.acceptanceEventID)],note:'Controlled assessment of declared evidence.'})),notes:['Controlled advisory; actual named package tests were not run.']}
 const generalReq={planRef:chain.proof.planRef,validationRef:chain.proof.validationRef,model:bind.action.model}
 if(ctx.taskReviewStartMode?.startsWith('wp-')){
  const {Omni}=yield* Effect.promise(()=>import('@orchestra/core/omni'))
  const start=(body=assessmentInput)=>request('/issue/'+cap.issue.id+'/integration/start','POST',body)
  assert.equal((yield* start()).status,409)
  process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_WP_ASSESSMENT='1'
  assert.equal((yield* start({...assessmentInput,queueEventID:prepared.body.bindEventID})).status,409)
  assert.equal((yield* start({...assessmentInput,expectedRevision:assessmentInput.expectedRevision+1})).status,409)
  assert.equal((yield* request('/issue/'+other.issue.id+'/integration/start','POST',assessmentInput)).status,409)
  yield* board.settings('REC',{budget_usd:0,reason:'General start cap'},'owner');assert.equal((yield* start()).status,409);yield* board.settings('REC',{budget_usd:null,reason:'Restore General cap'},'owner')
  assert.equal(ctx.generalCalls,0)
  const actionRead=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+integratedJournal.through))
  assert.deepEqual(actionRead.body.wpAction,{kind:'start',queueEventID:assessmentInput.queueEventID,expectedRevision:assessmentInput.expectedRevision,status:'queued'})
  ctx.generalSeed={model:bind.action.model,prompt:exactGeneral.body,reply:fenced('integration-report',report)}
  const beforeGuards=ctx.guardedTransports
  if(ctx.taskReviewStartMode==='wp-unknown'){
   const held=yield* start();assert.equal(held.status,409,JSON.stringify(held.body));assert.equal(ctx.generalCalls,1)
   assert.equal(ctx.guardedTransports,beforeGuards+1)
   assert.equal((yield* start()).status,409);assert.equal((yield* reconcileAssessment()).status,409)
   assert.equal(ctx.generalCalls,1);assert.equal(ctx.transportAttempts,attemptsAfterSeed+1)
   assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),integratedJournal)
   assert.equal((yield* board.nativeState('REC',cap.issue.number))?.column,'integration')
   const retained=yield* SessionInput.find(db,exactGeneral.promptID);assert.ok(retained?.promotedSeq!==undefined)
   console.log('BOARD_PLANNING_START',JSON.stringify({mode:'wp-unknown',actualHTTP:true,column:'integration',unknownNotRetried:true,controlledGrade:true,controlledGeneral:true,transportAttempts:ctx.transportAttempts,generalCalls:ctx.generalCalls,omni:Omni.snapshot(),hold:held.body}));return
  }
  ctx.dropKind='wp-assessment-recorded'
  const lost=yield* start();assert.equal(lost.status,503,JSON.stringify(lost.body))
  const assessment=checkedHTTP(yield* start(),BoardSchema.NativeWPAssessmentReconcileReceipt);assert.equal(assessment.status,200,JSON.stringify(assessment.body));assert.deepEqual(assessment.body,ctx.dropped)
  assert.deepEqual((yield* reconcileAssessment()).body,assessment.body)
  assert.equal(ctx.guardedTransports,beforeGuards+1);assert.equal(ctx.generalCalls,1);assert.equal(ctx.transportAttempts,attemptsAfterSeed+1)
  ctx.generalSeed=undefined
  const advisory=yield* board.nativeState('REC',cap.issue.number);assert.ok(advisory?.wpChainGeneral?.assessment);assert.equal(advisory.column,'integration');assert.equal(advisory.closureRef,undefined)
  const assessmentJournal=yield* board.nativeJournal(parent.projectID,cap.issue.id);assert.deepEqual(assessmentJournal.entries.slice(0,integratedJournal.entries.length),integratedJournal.entries)
  assert.deepEqual(assessmentJournal.entries.slice(integratedJournal.entries.length).map(e=>[e.kind,e.id]),[['wp-chain-assessment',assessment.body.eventID]])
  const closeInput={projectID:snap.project.id,assessmentEventID:assessment.body.eventID,expectedRevision:advisory.revision}
  const close=()=>request('/issue/'+cap.issue.id+'/integration/close','POST',closeInput)
  assert.equal((yield* close()).status,409);process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_WP_CLOSE='1'
  const closeRead=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+assessmentJournal.through))
  assert.deepEqual(closeRead.body.wpAction,{kind:'close',assessmentEventID:closeInput.assessmentEventID,expectedRevision:closeInput.expectedRevision})
  assert.equal(closeRead.body.wpAssessment?.report.verdict,'ready');assert.equal(closeRead.body.wpClosure,undefined)
  const closed=checkedHTTP(yield* close(),BoardSchema.NativeWPCloseReceipt);assert.equal(closed.status,200,JSON.stringify(closed.body));assert.equal(closed.body.commitSHA,official.body.commitSHA);assert.equal(closed.body.packageObservationID,namedObservation?.id)
  assert.deepEqual((yield* close()).body,closed.body);assert.deepEqual((yield* start()).body,assessment.body)
  const finished=yield* board.nativeState('REC',cap.issue.number);assert.equal(finished?.column,'finished');assert.equal(finished?.closureRef,closed.body.receiptRef);assert.equal(finished?.integrationRef,closed.body.receiptRef)
  const doneJournal=yield* board.nativeJournal(parent.projectID,cap.issue.id)
  const done=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+doneJournal.through));assert.equal(done.body.wpClosure?.eventID,closed.body.eventID);assert.equal(done.body.wpAction,undefined)
  assert.equal(ctx.generalCalls,1);assert.equal(ctx.transportAttempts,attemptsAfterSeed+1);assert.deepEqual([seedPrepared,seedCommands,seedPackage,seedCold],[1,1,1,1])
  console.log('BOARD_PLANNING_START',JSON.stringify({mode:'wp-start',actualHTTP:true,column:'finished',controlledGrade:true,controlledGeneral:true,actualPackageCommands:0,transportAttempts:ctx.transportAttempts,generalCalls:ctx.generalCalls,lostAcknowledgmentRecovered:true,receipt:assessment.body,closed:closed.body,omni:Omni.snapshot()}));return
 }
 let assessmentSealLost=0
 const lostAssessment={...board,nativeCommandWithHost:(req:Parameters<typeof board.nativeCommandWithHost>[0],actor:Parameters<typeof board.nativeCommandWithHost>[1],ports:Parameters<typeof board.nativeCommandWithHost>[2])=>req.action.kind==='wp-chain-assessment'?Effect.sync(()=>{assessmentSealLost++}).pipe(Effect.andThen(Effect.die('Controlled lost General assessment seal'))):board.nativeCommandWithHost(req,actor,ports)}
 ctx.generalSeed={model:bind.action.model,prompt:exactGeneral.body,reply:fenced('integration-report',report)}
 const interrupted=yield* Effect.exit(BoardNativeTaskMandate.runWPIntegration({...services,board:lostAssessment,execution:exec,relay:childRelay,publication,sessions,models:reviewerServices.models},generalReq).pipe(Effect.ensuring(Effect.sync(()=>{ctx.generalSeed=undefined}))))
 assert.ok(Exit.isFailure(interrupted));if(Exit.isFailure(interrupted))assert.ok(String(interrupted.cause).includes('Controlled lost General assessment seal'),String(interrupted.cause))
 assert.equal(assessmentSealLost,1);assert.equal(ctx.generalCalls,1);assert.equal(ctx.transportAttempts,attemptsAfterSeed+1);assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),integratedJournal)
 const generalAfter=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,generalID)).all().pipe(Effect.orDie);assert.equal(generalAfter.length,1);assert.ok(generalAfter[0]!.promoted_seq!==null)
 const beforeGeneralPlan=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+integratedJournal.through));assert.equal(beforeGeneralPlan.status,200);assert.equal(beforeGeneralPlan.body.wpAssessment,undefined)
 ctx.dropKind='wp-assessment-recorded';const lostAdvisory=yield* reconcileAssessment();assert.equal(lostAdvisory.status,503,JSON.stringify(lostAdvisory.body));const lostAdvisoryBody=ctx.dropped
 const assessment=checkedHTTP(yield* reconcileAssessment(),BoardSchema.NativeWPAssessmentReconcileReceipt);assert.equal(assessment.status,200,JSON.stringify(assessment.body));assert.deepEqual(assessment.body,lostAdvisoryBody);assert.equal(assessment.body.verdict,'ready');assert.equal(assessment.body.coverage,'declared-controls-only')
 assert.deepEqual((yield* reconcileAssessment()).body,assessment.body)
 const assessmentJournal=yield* board.nativeJournal(parent.projectID,cap.issue.id);assert.deepEqual(assessmentJournal.entries.slice(0,integratedJournal.entries.length),integratedJournal.entries);assert.deepEqual(assessmentJournal.entries.slice(integratedJournal.entries.length).map(e=>[e.kind,e.id]),[['wp-chain-assessment',assessment.body.eventID]])
 assert.deepEqual((yield* request('/issue/'+cap.issue.id+'/plan?through='+integratedJournal.through)).body,beforeGeneralPlan.body)
 const advisoryRead=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+assessmentJournal.through));assert.equal(advisoryRead.status,200);assert.ok(advisoryRead.body.wpAssessment);assert.deepEqual(advisoryRead.body.wpAssessment.report,report);assert.equal(advisoryRead.body.wpAssessment.eventID,assessment.body.eventID);assert.equal(advisoryRead.body.wpClosure,undefined);assert.equal((yield* board.nativeState('REC',cap.issue.number))?.column,'integration');assert.equal(ctx.generalCalls,1);assert.equal(ctx.transportAttempts,attemptsAfterSeed+1)
 if(wpClosePositive){
  const afterAssessment=yield* board.nativeState('REC',cap.issue.number);assert.ok(afterAssessment?.wpChainGeneral?.assessment)
  const closeRoute='/issue/'+cap.issue.id+'/integration/close',closeInput={projectID:snap.project.id,assessmentEventID:assessment.body.eventID,expectedRevision:afterAssessment.revision}
  const close=(body=closeInput)=>request(closeRoute,'POST',body)
  delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_WP_CLOSE
  assert.equal((yield* close()).status,409);process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_WP_CLOSE='1'
  assert.equal((yield* close({...closeInput,assessmentEventID:prepared.body.eventID})).status,409);assert.equal((yield* close({...closeInput,expectedRevision:closeInput.expectedRevision+1})).status,409);assert.equal((yield* close({...closeInput,expectedRevision:-1})).status,400)
  assert.equal((yield* request('/issue/'+other.issue.id+'/integration/close','POST',closeInput)).status,409)
  yield* board.settings('REC',{budget_usd:0,reason:'Official WP cap'},'owner');assert.equal((yield* close()).status,409);yield* board.settings('REC',{budget_usd:null,reason:'Restore official WP cap'},'owner')
  assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),assessmentJournal)
  const consumer=progressPositive?yield* board.nativeCapture(parent.projectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),title:'Consumer of accepted schema',body:'Use the officially closed schema contract. Plan only; do not execute.',epic:null}):undefined
  if(progressPositive){assert.ok(consumer?.issue);yield* board.issue({project:'REC',number:consumer.issue.number,depends_on:['REC-'+cap.issue.number],reason:'Fixture consumer depends on official schema closure'});yield* board.nativeScope(parent.projectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:'wp-acceptance-policy-set',issueID:consumer.issue.id,expectedRevision:-1,selection:{mode:'local-maestro-linear-named-v1',requiredCases}}});yield* board.nativeScope(parent.projectID,{projectID:snap.project.id,commandID:crypto.randomUUID(),action:{kind:'campaign-create',title:'Fixture successor mandate',authoritySessionID:parent.id,memberWPIDs:[consumer.issue.id],acquiredWPIDs:[consumer.issue.id],budgetUsd:null}});const beforeDependency=checkedHTTP(yield* request('/issue/'+consumer.issue.id+'/planning'),BoardSchema.NativePlanningOptions);assert.equal(beforeDependency.status,200);assert.equal(beforeDependency.body.availability,'unavailable');assert.ok(String(beforeDependency.body.reason).includes('dependency'));yield* board.pauseIssue('REC',consumer.issue.number);process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_PROGRESS_NO_WAKE='1'}
  const beforeProgressSessions=(yield* sessions.list()).map(s=>s.id).sort(),beforeProgressInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
  ctx.dropKind='wp-officially-closed';const lostClose=yield* close();assert.equal(lostClose.status,503,JSON.stringify(lostClose.body));const droppedClose=ctx.dropped
  const closed=checkedHTTP(yield* close(),BoardSchema.NativeWPCloseReceipt);assert.equal(closed.status,200,JSON.stringify(closed.body));assert.deepEqual(closed.body,droppedClose);assert.equal(closed.body.kind,'wp-officially-closed');assert.equal(closed.body.commitSHA,official.body.commitSHA);assert.equal(closed.body.packageObservationID,namedObservation?.id)
  assert.deepEqual((yield* close()).body,closed.body);const closedJournal=yield* board.nativeJournal(parent.projectID,cap.issue.id);assert.deepEqual(closedJournal.entries.slice(0,assessmentJournal.entries.length),assessmentJournal.entries);assert.deepEqual(closedJournal.entries.slice(assessmentJournal.entries.length).map(e=>[e.kind,e.id]),[['wp-chain-close',closed.body.eventID]])
  const closedState=yield* board.nativeState('REC',cap.issue.number);assert.equal(closedState?.column,'finished');assert.equal(closedState?.integrationRef,closed.body.receiptRef);assert.equal(closedState?.closureRef,closed.body.receiptRef)
  assert.deepEqual((yield* request('/issue/'+cap.issue.id+'/plan?through='+assessmentJournal.through)).body,advisoryRead.body)
  const closedRead=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+closedJournal.through));assert.equal(closedRead.status,200);assert.ok(closedRead.body.wpClosure);assert.equal(closedRead.body.wpClosure.eventID,closed.body.eventID);assert.equal(closedRead.body.wpClosure.proof.packageObservationID,namedObservation?.id)
  assert.deepEqual((yield* accept()).body,official.body);assert.deepEqual((yield* reconcileAssessment()).body,assessment.body)
  assert.deepEqual((yield* sourceGit(['rev-parse','HEAD'])).stdout,sourceHead.stdout);assert.deepEqual((yield* sourceGit(['status','--porcelain=v1','-z'])).stdout,sourceStatus.stdout)
  assert.deepEqual((yield* childGit(['rev-parse','HEAD'])).stdout,childHead.stdout);assert.deepEqual((yield* childGit(['status','--porcelain=v1','-z'])).stdout,childStatus.stdout)
  assert.equal(ctx.generalCalls,1);assert.equal(ctx.transportAttempts,attemptsAfterSeed+1);assert.deepEqual([seedPrepared,seedCommands,seedPackage,seedCold],[1,1,1,1])
  if(progressPositive){
   assert.ok(consumer?.issue);const dep=consumer.issue
   const pausedOptions=checkedHTTP(yield* request('/issue/'+dep.id+'/planning'),BoardSchema.NativePlanningOptions);assert.equal(pausedOptions.status,200);assert.equal(pausedOptions.body.availability,'unavailable')
   assert.equal(yield* board.nativeState('REC',dep.number),undefined)
   // Real unrelated committed Board event while the consumer is still held. No eligible dispatch.
   yield* board.pauseIssue('REC',other.issue.number);yield* Effect.sleep('150 millis')
   assert.deepEqual((yield* close()).body,closed.body);assert.equal(yield* board.nativeState('REC',dep.number),undefined);assert.deepEqual((yield* request('/issue/'+dep.id+'/planning')).body,pausedOptions.body)
   assert.deepEqual((yield* sessions.list()).map(s=>s.id).sort(),beforeProgressSessions);assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),beforeProgressInputs)
   yield* board.resumeIssue('REC',dep.number)
   // Bounded polling is fixture observation only. Product uses actual Changed events, not a timer.
   let nextOptions:boolean=false
   for(let i=0;i<300;i++){const o=yield* request('/issue/'+dep.id+'/planning');if(o.status===200){const opt=checkedHTTP(o,BoardSchema.NativePlanningOptions);if(opt.body.preparation?.planningStatus==='queued'&&opt.body.preparation?.authorityStatus==='queued'){nextOptions=true;break}}yield* Effect.sleep('100 millis')}
   assert.ok(nextOptions,'Actual committed resume event did not stage eligible consumer')
   const nextState=yield* board.nativeState('REC',dep.number);assert.equal(nextState?.column,'archie-plan');const nextJournal=yield* board.nativeJournal(parent.projectID,dep.id)
   const nowInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),newInputs=nowInputs.filter(x=>!beforeProgressInputs.some(y=>y.id===x.id));assert.equal(newInputs.length,2);assert.ok(newInputs.every(x=>x.wake_requested===false&&x.promoted_seq===null))
   const nowSessions=(yield* sessions.list()).map(s=>s.id).sort();assert.equal(nowSessions.length,beforeProgressSessions.length+1)
   yield* board.resumeIssue('REC',other.issue.number);yield* Effect.sleep('150 millis');assert.deepEqual((yield* close()).body,closed.body);assert.deepEqual(yield* board.nativeJournal(parent.projectID,dep.id),nextJournal)
   assert.deepEqual((yield* sessions.list()).map(s=>s.id).sort(),nowSessions);assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),nowInputs);assert.equal(ctx.transportAttempts,attemptsAfterSeed+1)
   console.log(JSON.stringify({actualHost:true,automaticNoWake:true,consumerIssueID:dep.id,officialWPClosure:closed.body,blockedUntilOwnerResume:true,newQueuedInputs:newInputs.length,newSessions:1,wakeRequested:false,providerCallsDuringProgression:0,duplicateProgression:false}));return
  }
  console.log(JSON.stringify({actualHost:true,singleTaskWP:true,officialTask:official.body,realIntegrationQueue:prepared.body,retainedGeneral:assessment.body,officialWPClosure:closed.body,controlledNamedPackageObservation:namedObservation?.id,actualPackageCommands:0,actualAuthoredCommands:0,generalPriorControlledTurns:1,reconciliationTransportCalls:0,wpFinished:true,lostAcknowledgmentsRecovered:true}));return
 }
 console.log(JSON.stringify({actualHost:true,retainedGeneral:assessment.body,wpFinished:false,generalPriorControlledTurns:1,reconciliationTransportCalls:0}));return
}
 console.log(JSON.stringify({actualHost:true,singleTaskWP:true,controlledNamedPackageObservation:namedObservation?.id,officialTask:official.body,realIntegrationQueue:prepared.body,actualPackageCommands:0,generalProviderCalls:0,wakeRequested:false,wpFinished:false,lostAcknowledgmentRecovered:true}))
 return
}
 console.log(JSON.stringify({actualHost:true,http:true,controlledSignedGradeFixtures:1,actualPackageCommands:0,actualAuthoredCommands:0,officialTaskAcceptance:official.body,parentWPFinished:false,dependentReady:true,dependentStarted:false,acceptanceTransportCalls:0,lostAcknowledgmentRecovered:true}))
 return
}
 console.log(JSON.stringify({actualHost:true,http:true,controlledSignedGradeFixtures:1,actualPackageCommands:0,actualAuthoredCommands:0,grade:actual.body,reconciliationTransportCalls:0,reconciliationAnalyzerCalls:0,dependentWaiting:true,noAcceptance:true}))
 return
}
 if(oldFlag===undefined)delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_RECONCILE;else process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_RECONCILE=oldFlag
 console.log(JSON.stringify({actualHost:true,http:true,controlledNativePriorReviewReceipt:priorReview.receiptID,controlledLucyTurns:ctx.taskLucyCalls,controlledAnalyzerFacts:ctx.taskLucyAnalyzerCalls,reviewRecorded:verified.body,reconciliationTransportCalls:ctx.transportAttempts-attemptsAfterSeed,reconciliationAnalyzerCalls:ctx.taskLucyAnalyzerCalls-analyzesAfterSeed,noGrade:true,dependentWaiting:true}))
 return
}
 if(previousReviewPrepareFlag===undefined)delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_PREPARE;else process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_PREPARE=previousReviewPrepareFlag
 console.log(JSON.stringify({actualHost:true,http:true,recorded:recorded.body,prepared:value,candidateTree:candidate.tree,independentReviewerPristine:true,newReviewProviderCalls:0,newReviewInputs:0,noGrade:true,dependentWaiting:true,lostReviewHTTPAckRecovered:true}))
 return
}
 console.log(JSON.stringify({actualHost:true,http:true,controlledTaskTransportCalls:ctx.taskCalls,reconciliationTransportCalls:ctx.transportAttempts-(2+expectedTaskCalls),recorded:recorded.body,taskAccepted:false,gradeObserved:false,dependentWaiting:true}))
 return
}
if(coldSeed){
 const sessionIDs=(yield* sessions.list()).map(s=>s.id).sort()
 const inputIDs=(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)).map(r=>r.id).sort()
 const registrationIDs=(yield* directories.listRegistrations(parent.projectID)).map(r=>r.registrationID).sort()
 const expected={receipt:queue,request:prepareInput,sessionIDs,inputIDs,registrationIDs,through:journal.through,childDirectory:taskChild.location.directory,registrationID:registration.registrationID,headSHA:recordedContext.headSHA,armToken:bound.token}
 yield* Effect.promise(()=>fs.writeFile(coldPath,JSON.stringify(expected),{flag:'wx',mode:0o600}))
 console.log(JSON.stringify({coldSeed:true,lostHTTPACK:true,queuedCheckpointDurable:true,successfulQueueResponseReceived:false,receipt:queue,transportAttempts:ctx.transportAttempts,taskProviderCalls:0}))
 return
}
  console.log(JSON.stringify({actualHost:true,http:true,controlledPriorReview:review.receiptID,seedCounts,queue:queue,controlledPlanningCalls:ctx.calls,transportAttempts:ctx.transportAttempts,taskProviderCalls:0,taskWakeRequested:false,lostAcknowledgmentsRecovered:4,physicalPlacement:taskChild.location.directory}))
  return
 }
 ctx.reviewSeed=true
 const review=yield* BoardNativeReview.request(reviewerServices,{eventID:settled.body.eventID,validationRecordID:plan.body.readiness.validationID,model:reviewModel,tier:'quick'}).pipe(Effect.ensuring(Effect.sync(()=>{ctx.reviewSeed=false})))
 assert.equal(review.disposition,'blocked');if(review.disposition!=='blocked')throw Error('Actual scanner blocker not retained')
 assert.ok(review.blockers.some(b=>b.ref?.includes('gitleaks')&&['check-unavailable','acquisition-error'].includes(b.kind)))
 assert.equal(review.actor.seat,'lucy');assert.ok(ctx.reviewCalls>0);assert.equal(ctx.calls,2)
 const reviewAttempts=ctx.transportAttempts,reviewInputRows=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),reviewFacts=yield* BoardMetricFacts.read(db,[parent.id,childID,review.actor.sessionID!]),reviewSeats=yield* sessions.list()
 yield* board.settings('REC',{budget_usd:0,reason:'Recorded review cap'},'owner')
 assert.equal((yield* post(reviewCheckpoint)).status,409)
 yield* board.settings('REC',{budget_usd:null,reason:'Restore review cap'},'owner')
 ctx.dropKind='plan-review-recorded';assert.equal((yield* post(reviewCheckpoint)).status,503);const droppedReview=ctx.dropped
 const recordedReview=checkedHTTP(yield* post(reviewCheckpoint),BoardSchema.NativePlanningReconcileReceipt);assert.equal(recordedReview.status,200,JSON.stringify(recordedReview.body));assert.deepEqual(recordedReview.body,droppedReview);assert.ok(recordedReview.body.kind==='plan-review-recorded'&&recordedReview.body.disposition==='blocked')
 assert.equal(recordedReview.body.kind,'plan-review-recorded');assert.equal(recordedReview.body.disposition,'blocked');assert.equal(recordedReview.body.sourceReplyID,review.sourceReplyID)
 yield* board.settings('REC',{budget_usd:0,reason:'Recorded review historical replay cap'},'owner')
 yield* Effect.promise(()=>fs.writeFile(dirty,'Historical review dirty source'))
 assert.deepEqual((yield* post(reviewCheckpoint)).body,recordedReview.body)
 yield* Effect.promise(()=>fs.rm(dirty));yield* board.settings('REC',{budget_usd:null,reason:'Restore review cap'},'owner')
 const held=yield* board.nativeState('REC',cap.issue.number);assert.equal(held?.column,'lucy-plan');assert.equal(held?.planReviewRef,undefined);assert.equal(held?.mandate,undefined);assert.equal(held?.decisionID,undefined)
 const heldProject=yield* board.nativeProject(parent.projectID);assert.equal(heldProject.kind,'bound');if(heldProject.kind!=='bound')throw Error('Actual project unavailable')
 const heldPlan=verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+heldProject.through));assert.equal(heldPlan.status,200,JSON.stringify(heldPlan.body));assert.equal(heldPlan.body.review.status,'blocked');assert.equal(heldPlan.body.review.receiptID,null);assert.equal(heldPlan.body.review.eventID,recordedReview.body.eventID)
 assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),reviewInputRows);assert.deepEqual(yield* BoardMetricFacts.read(db,[parent.id,childID,review.actor.sessionID!]),reviewFacts);assert.deepEqual(yield* sessions.list(),reviewSeats)
 assert.equal(ctx.transportAttempts,reviewAttempts)
 const prepareRoute='/issue/'+cap.issue.id+'/task/prepare',prepareInput={projectID:snap.project.id,taskID:heldPlan.body.tasks[0].id,planReviewEventID:recordedReview.body.eventID,expectedTaskRevision:-1}
 const previousTaskFlag=process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PREPARE
 delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PREPARE
 const disabledPrepare=yield* request(prepareRoute,'POST',prepareInput)
 assert.equal(disabledPrepare.status,409);assert.ok(JSON.stringify(disabledPrepare.body).includes('Native Task preparation is disabled.'))
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PREPARE='1'
 const blockedPrepare=yield* request(prepareRoute,'POST',prepareInput).pipe(Effect.ensuring(Effect.sync(()=>{if(previousTaskFlag===undefined)delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PREPARE;else process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PREPARE=previousTaskFlag})))
 assert.equal(blockedPrepare.status,409);assert.ok(JSON.stringify(blockedPrepare.body).includes('Exact current reviewed Task graph required'))
 assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),reviewInputRows);assert.deepEqual(yield* sessions.list(),reviewSeats);assert.equal(ctx.transportAttempts,reviewAttempts)
 console.log(JSON.stringify({actualHost:true,http:true,admission:admitted.body,plan:settled.body,review:recordedReview.body,controlledPlanningCalls:2,controlledReviewCalls:ctx.reviewCalls,transportAttempts:ctx.transportAttempts,reconciliationProviderCalls:0,taskPrepareDisabledStatus:disabledPrepare.status,taskPrepareBlockedStatus:blockedPrepare.status,lostAcknowledgmentsRecovered:3,readiness:heldPlan.body.readiness.checks.length,tasks:heldPlan.body.tasks.length,blockers:heldPlan.body.review.blockers}))

})
