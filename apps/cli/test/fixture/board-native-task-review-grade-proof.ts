import { Board as BoardSchema } from "@orchestra/schema/board"
import { checkedHTTP, verifiedPlan } from "./board-native-reconcile-http"
import assert from "node:assert/strict"
import { Effect, Option } from "effect"
import { MaestroToolsV2 } from "@orchestra/maestro/test/native-board-reconcile"
import type { prepare } from "./board-native-reconcile-setup"

type Prepared=NonNullable<Effect.Success<ReturnType<typeof prepare>>>
const readPlan=(ctx:Prepared)=>Effect.gen(function*(){const current=yield* ctx.board.nativeProject(ctx.parent.projectID);assert.ok(current.kind==='bound');return verifiedPlan(yield* ctx.request('/issue/'+ctx.cap.issue.id+'/plan?through='+current.through)).body})
export const proveTaskReviewStart=(ctx:Prepared,queue:BoardSchema.NativeTaskPrepareReceipt,prepared:BoardSchema.NativeTaskReviewPrepareReceipt)=>Effect.gen(function*(){
 const {db,board,sessions,parent,cap,other,request,locations,SessionV2,SessionStore,Context,context,Tools,SkillV2,AbsolutePath,fs,path,SessionInputTable,GovernanceRecordsV2}=ctx
 const state=yield* board.nativeState('REC',cap.issue.number),run=state?.taskRuns?.[queue.taskID];assert.ok(run?.review&&run.candidate&&run.phase==='review-bound'&&run.reviewRevision===run.revision)
 const child=yield* Context.get(context,SessionStore.Service).get(SessionV2.ID.make(queue.sessionID)),reviewer=yield* Context.get(context,SessionStore.Service).get(SessionV2.ID.make(run.review.reviewerSessionID));assert.ok(child&&reviewer);assert.equal(reviewer.parentID,parent.id);assert.equal(reviewer.agent,'lucy');assert.deepEqual(reviewer.location,parent.location)
 const parentLocation=yield* locations.contextEffect(parent.location),reviewLocation=yield* locations.contextEffect(reviewer.location),runtime=Context.getOption(parentLocation,MaestroToolsV2.ReviewRuntime),actual=Context.getOption(reviewLocation,MaestroToolsV2.ReviewRuntime)
 assert.ok(Option.isSome(runtime)&&Option.isSome(actual));assert.strictEqual(actual.value,runtime.value);assert.strictEqual(Context.get(reviewLocation,Tools.Service),Context.get(parentLocation,Tools.Service))
 const skills=Context.get(reviewLocation,SkillV2.Service);yield* skills.transform(d=>d.source(SkillV2.DirectorySource.make({type:'directory',path:AbsolutePath.make(path.resolve(import.meta.dir,'../../../../modules/maestro/specialists/lucy/skills'))}),{first:true}))
 // Existing real policy API: choose the fixture's quick review tier, no analyzer or runtime replacement.
 yield* board.settings('REC',{review_tier:'quick',reason:'Explicit fixture native independent review tier'},'owner')
 const input={projectID:queue.projectID,taskID:queue.taskID,reviewBindEventID:prepared.eventID,expectedTaskRevision:run.revision},route='/issue/'+cap.issue.id+'/task/review/start'
 const start=(body=input)=>request(route,'POST',body)
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_RECONCILE='1';delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_TASK_REVIEW
 assert.equal((yield* start()).status,409);assert.equal((yield* readPlan(ctx)).tasks[0].taskReviewStartCheckpoint,undefined)
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_TASK_REVIEW='1'
 assert.deepEqual((yield* readPlan(ctx)).tasks[0].taskReviewStartCheckpoint,{reviewBindEventID:input.reviewBindEventID,expectedTaskRevision:input.expectedTaskRevision})
 const initialInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),initialSeats=yield* sessions.list(),before=ctx.transportAttempts
 assert.equal((yield* start({...input,reviewBindEventID:prepared.candidateEventID})).status,409);assert.equal((yield* start({...input,expectedTaskRevision:input.expectedTaskRevision+1})).status,409)
 assert.equal((yield* request('/issue/'+other.issue.id+'/task/review/start','POST',input)).status,409)
 yield* board.settings('REC',{budget_usd:0,reason:'Exact Task review cap'},'owner');assert.equal((yield* start()).status,409);yield* board.settings('REC',{budget_usd:null,reason:'Restore Task review resource guard'},'owner')
 const contract=path.join(child.location.directory,'src/schema/contract.txt'),content=yield* Effect.promise(()=>fs.readFile(contract))
 yield* Effect.promise(()=>fs.writeFile(contract,Buffer.concat([content,Buffer.from('foreign bytes\n')])))
 yield* Effect.gen(function*(){assert.equal((yield* start()).status,409)}).pipe(Effect.ensuring(Effect.promise(()=>fs.writeFile(contract,content))))
 assert.equal(ctx.transportAttempts,before);assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),initialInputs);assert.deepEqual(yield* sessions.list(),initialSeats)
 const plan=yield* readPlan(ctx),validation=yield* GovernanceRecordsV2.readValidation(db,plan.readiness.validationID),candidate=run.candidate.receipt;assert.ok(validation)
 ctx.taskLucySeed={model:run.review.model,validationID:validation.id,workCard:validation.workCard,artifact:{baseSHA:candidate.baseSHA,headSHA:candidate.tree,changedPaths:candidate.changedPaths,sha256:candidate.sha256,worktree:child.location.directory}}
 if(ctx.taskReviewStartMode==='review-unknown'){
  assert.equal((yield* start()).status,409);assert.equal(ctx.transportAttempts,before+1);assert.equal(ctx.taskLucyCalls,1)
  const rows=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie);assert.equal((yield* start()).status,409);assert.equal(ctx.transportAttempts,before+1);assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),rows)
  const held=yield* readPlan(ctx);assert.equal(held.tasks[0].taskMandateStatus,'review-bound');assert.equal(held.tasks[0].taskReviewResult,undefined);assert.equal(held.tasks[0].taskGradeStartCheckpoint,undefined);assert.equal(held.tasks[0].taskAcceptance,undefined)
  const {Omni}=yield* Effect.promise(()=>import('@orchestra/core/omni')),omni=Omni.snapshot();assert.ok(omni.spawns>0);assert.equal(omni.delegations,0)
  console.log('BOARD_PLANNING_START',JSON.stringify({mode:'task-review-unknown',actualHTTP:true,transportAttempts:ctx.transportAttempts,guardedTransports:ctx.guardedTransports,unknownNotRetried:true,runtimeAligned:true,column:'backend',omni}));return
 }
 ctx.dropKind='task-review-outcome'
 const pair=yield* Effect.all([start(),start()],{concurrency:2}).pipe(Effect.ensuring(Effect.sync(()=>{ctx.taskLucySeed=undefined})))
 const lost=pair.find(x=>x.status===503),ok=pair.find(x=>x.status===200);assert.ok(lost&&ok,JSON.stringify(pair))
 const accepted=checkedHTTP(ok,BoardSchema.NativeTaskReviewReconcileReceipt).body;assert.deepEqual(accepted,ctx.dropped);assert.equal(accepted.candidateEventID,prepared.candidateEventID);assert.equal(accepted.reviewerSessionID,reviewer.id)
 const final=yield* readPlan(ctx),task=final.tasks[0]
 assert.equal(task.taskReviewStartCheckpoint,undefined);assert.equal(task.taskAcceptance,undefined);assert.equal(task.taskGradeResult,undefined);assert.equal(final.tasks[1].taskPrepareCheckpoint,undefined)
 if(accepted.kind==='task-review-blocked'){assert.equal(task.taskMandateStatus,'review-bound');assert.ok(task.taskReviewBlocked?.receipt.blockers.length);assert.equal(task.taskReviewResult,undefined);assert.equal(ctx.taskLucyRecordReturned,0)}
 else{assert.equal(accepted.verdict,'APPROVE');assert.equal(task.taskMandateStatus,'review-recorded');assert.equal(task.taskReviewResult?.eventID,accepted.eventID);assert.equal(ctx.taskLucyRecordReturned,1)}
 const count=ctx.transportAttempts,rows=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie)
 assert.deepEqual((yield* start()).body,accepted);assert.equal(ctx.transportAttempts,count);assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),rows);assert.equal(ctx.guardedTransports,ctx.taskLucyCalls)
 const {Omni}=yield* Effect.promise(()=>import('@orchestra/core/omni')),omni=Omni.snapshot();assert.ok(omni.spawns>0);assert.equal(omni.delegations,0)
 console.log('BOARD_PLANNING_START',JSON.stringify({mode:'task-review',actualHTTP:true,transportAttempts:count,guardedTransports:ctx.guardedTransports,receipt:accepted,realHostBlockers:task.taskReviewBlocked?.receipt.blockers??[],controlledVerdict:accepted.kind==='task-review-recorded',runtimeAligned:true,lostAcknowledgmentRecovered:true,duplicateTransport:false,column:'backend',omni}))
})
export const probeTaskGradeStart=(ctx:Prepared,queue:BoardSchema.NativeTaskPrepareReceipt,input:BoardSchema.NativeTaskGradeReconcileInput)=>Effect.gen(function*(){
 const {board,parent,cap,other,request,db,sessions,SessionInputTable,SessionV2,SessionStore,Context,context,WorkflowRecordsV2,locations,Relay}=ctx
 const child=yield* Context.get(context,SessionStore.Service).get(SessionV2.ID.make(queue.sessionID));assert.ok(child)
 const loc=yield* locations.contextEffect(child.location),relay=Context.get(loc,Relay.Service),bound=yield* WorkflowRecordsV2.readTask(db,child.id);assert.ok(bound)
 const route='/issue/'+cap.issue.id+'/task/grade/start',start=(body=input)=>request(route,'POST',body)
 delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_TASK_GRADE
 assert.equal((yield* start()).status,409);assert.equal((yield* readPlan(ctx)).tasks[0].taskGradeStartCheckpoint,undefined)
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_TASK_GRADE='1'
 assert.deepEqual((yield* readPlan(ctx)).tasks[0].taskGradeStartCheckpoint,{reviewEventID:input.reviewEventID,expectedTaskRevision:input.expectedTaskRevision})
 assert.equal((yield* start({...input,expectedTaskRevision:input.expectedTaskRevision+1})).status,409);assert.equal((yield* start({...input,reviewEventID:'evt_foreign_review'})).status,409);assert.equal((yield* request('/issue/'+other.issue.id+'/task/grade/start','POST',input)).status,409)
 yield* board.settings('REC',{budget_usd:0,reason:'Exact Task grade cap'},'owner');assert.equal((yield* start()).status,409);yield* board.settings('REC',{budget_usd:null,reason:'Restore grade resource guard'},'owner')
 const before=yield* relay.currentStep(bound.token,bound.binding,child.location.directory),prior=yield* board.nativeJournal(parent.projectID,cap.issue.id),attempts=ctx.transportAttempts,rows=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),seats=yield* sessions.list()
 const response=yield* start()
 assert.equal(ctx.transportAttempts,attempts);assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),rows);assert.deepEqual(yield* sessions.list(),seats)
 if(response.status===200){
  const grade=checkedHTTP(response,BoardSchema.NativeTaskGradeReconcileReceipt).body
  assert.deepEqual((yield* start()).body,grade)
  const plan=yield* readPlan(ctx);assert.equal(plan.tasks[0].taskGradeResult?.eventID,grade.eventID);assert.equal(plan.tasks[0].taskAcceptance,undefined)
  let acceptance:BoardSchema.NativeTaskAcceptReceipt|undefined
  if(grade.outcome==='complete'){
   process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_ACCEPT='1';const checkpoint=(yield* readPlan(ctx)).tasks[0].taskAcceptCheckpoint;assert.ok(checkpoint)
   const accept=()=>request('/issue/'+cap.issue.id+'/task/accept','POST',{projectID:queue.projectID,taskID:queue.taskID,...checkpoint})
   acceptance=checkedHTTP(yield* accept(),BoardSchema.NativeTaskAcceptReceipt).body;assert.deepEqual((yield* accept()).body,acceptance)
  }
  const {Omni}=yield* Effect.promise(()=>import('@orchestra/core/omni')),omni=Omni.snapshot()
  console.log('BOARD_PLANNING_START',JSON.stringify({mode:'task-grade',actualHTTP:true,liveGrade:grade,controlledGrade:false,acceptance,transportAttempts:attempts,column:'backend',omni}));return {terminal:true as const}
 }
 assert.equal(response.status,409,JSON.stringify(response.body))
 const held=yield* readPlan(ctx),after=yield* relay.currentStep(bound.token,bound.binding,child.location.directory)
 assert.equal(held.tasks[0].taskMandateStatus,'review-recorded');assert.equal(held.tasks[0].taskGradeResult,undefined);assert.equal(held.tasks[0].taskAcceptCheckpoint,undefined);assert.equal(held.tasks[0].taskAcceptance,undefined);assert.deepEqual(yield* board.nativeJournal(parent.projectID,cap.issue.id),prior)
 const reason=JSON.stringify(response.body),pristine=after.ledgerSeq===-1&&after.attempt===0&&!after.pending&&after.state==='active'
 if(pristine)assert.deepEqual(after,before)
 if(!pristine){
  const {Omni}=yield* Effect.promise(()=>import('@orchestra/core/omni')),omni=Omni.snapshot();console.log('BOARD_PLANNING_START',JSON.stringify({mode:'task-grade',actualHTTP:true,liveGradeHold:reason,pristine:false,controlledGrade:false,transportAttempts:attempts,column:'backend',omni}));return {terminal:true as const}
 }
 return {terminal:false as const,reason,pristine}
})
