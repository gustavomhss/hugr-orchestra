import { Board as BoardSchema } from "@orchestra/schema/board"
import { checkedHTTP, verifiedPlan } from "./board-native-reconcile-http"
import assert from "node:assert/strict"
import { Effect, Option } from "effect"
import type { prepare } from "./board-native-reconcile-setup"

type Prepared=NonNullable<Effect.Success<ReturnType<typeof prepare>>>
/** Actual normal HTTP execution; preparation/approval were qualified by the existing controlled fixture. */
export const proveTaskStart=(ctx:Prepared,queue:BoardSchema.NativeTaskPrepareReceipt)=>Effect.gen(function*(){
 const {db,board,sessions,parent,cap,other,request,SessionV2,SessionStore,Context,context,SessionInputTable,WorkflowRecordsV2,locations,Relay,fs,path,directory}=ctx
 const unknown=ctx.taskStartMode==='unknown',taskID=queue.taskID,childID=SessionV2.ID.make(queue.sessionID)
 const read=()=>Effect.gen(function*(){const current=yield* board.nativeProject(parent.projectID);assert.ok(current.kind==='bound');return verifiedPlan(yield* request('/issue/'+cap.issue.id+'/plan?through='+current.through)).body})
 const state=yield* board.nativeState('REC',cap.issue.number),initial=state?.taskRuns?.[taskID]
 assert.ok(initial?.phase==='queued'&&initial.placement&&initial.authorizationID)
 const child=yield* Context.get(context,SessionStore.Service).get(childID);assert.ok(child);assert.equal(child.agent,'backend');assert.equal(child.parentID,parent.id);assert.equal(child.location.directory,initial.placement.directory)
 const childLC=yield* locations.contextEffect(child.location),relay=Context.get(childLC,Relay.Service),bound=yield* WorkflowRecordsV2.readTask(db,childID);assert.ok(bound)
 assert.equal(Option.getOrUndefined(yield* relay.holder(bound.token)),childID)
 const startRoute='/issue/'+cap.issue.id+'/task/start',input={projectID:queue.projectID,taskID,queueEventID:queue.eventID,expectedTaskRevision:initial.revision}
 const start=(body=input)=>request(startRoute,'POST',body)
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_RECONCILE='1'
 delete process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_TASK
 assert.equal((yield* read()).tasks[0].taskStartCheckpoint,undefined);assert.equal((yield* start()).status,409)
 process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_TASK='1'
 const beforePlan=yield* read()
 assert.deepEqual(beforePlan.tasks[0].taskStartCheckpoint,{queueEventID:queue.eventID,expectedTaskRevision:initial.revision,status:'queued'})
 assert.equal(beforePlan.tasks[0].taskPrepareCheckpoint,undefined);assert.equal(beforePlan.tasks[1].taskPrepareCheckpoint,undefined);assert.equal(beforePlan.tasks[1].taskStartCheckpoint,undefined)
 const initialInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),initialSeats=yield* sessions.list()
 assert.equal((yield* start({...input,queueEventID:'evt_foreign_task_queue'})).status,409)
 assert.equal((yield* start({...input,expectedTaskRevision:initial.revision+1})).status,409)
 assert.equal((yield* start({...input,taskID:beforePlan.tasks[1].id as typeof taskID})).status,409)
 assert.equal((yield* request('/issue/'+other.issue.id+'/task/start','POST',input)).status,409)
 yield* board.settings('REC',{budget_usd:0,reason:'Exact Task start cap'},'owner')
 assert.equal((yield* start()).status,409)
 yield* board.settings('REC',{budget_usd:null,reason:'Restore exact Task resources'},'owner')
 // Foreign worktree bytes must not become authorized by a Start request.
 const foreign=path.join(child.location.directory,'src/schema/foreign-before-start.txt')
 yield* Effect.promise(()=>fs.writeFile(foreign,'foreign bytes'))
 assert.equal((yield* start()).status,409)
 yield* Effect.promise(()=>fs.rm(foreign))
 assert.equal(ctx.transportAttempts,2);assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),initialInputs);assert.deepEqual(yield* sessions.list(),initialSeats)
 ctx.taskSeed=true;ctx.dropKind=unknown?'task-turn-held':'task-turn-recorded'
 const pair=yield* Effect.all([start(),start()],{concurrency:2}).pipe(Effect.ensuring(Effect.sync(()=>{ctx.taskSeed=false})))
 const lost=pair.find(x=>x.status===503),ok=pair.find(x=>x.status===200);assert.ok(lost&&ok,JSON.stringify(pair))
 const result=checkedHTTP(ok,BoardSchema.NativeTaskReconcileReceipt)
 assert.deepEqual(result.body,ctx.dropped);assert.equal(result.body.queueEventID,queue.eventID);assert.equal(result.body.sessionID,childID);assert.equal(result.body.mandateID,queue.mandateID)
 const final=yield* board.nativeState('REC',cap.issue.number),run=final?.taskRuns?.[taskID];assert.equal(final?.column,'backend');assert.ok(run);assert.equal(run.phase,unknown?'turn-held':'turn-recorded');assert.equal(run.candidate,undefined);assert.equal(run.reviewResult,undefined);assert.equal(run.acceptance,undefined)
 if(unknown){assert.equal(result.body.kind,'task-turn-held');assert.equal(yield* Effect.promise(()=>fs.stat(path.join(child.location.directory,'src/schema/contract.txt')).then(()=>true,()=>false)),false)}
 else{assert.ok(result.body.kind==='task-turn-recorded');assert.equal(result.body.promptID,queue.promptID);assert.equal(yield* Effect.promise(()=>fs.readFile(path.join(child.location.directory,'src/schema/contract.txt'),'utf8')),'columns: id,name\n')}
 assert.equal(yield* Effect.promise(()=>fs.stat(path.join(child.location.directory,'src/export/forbidden.txt')).then(()=>true,()=>false)),false)
 assert.equal(yield* Effect.promise(()=>fs.stat(path.join(directory,'src/schema/contract.txt')).then(()=>true,()=>false)),false)
 const cursor=yield* relay.currentStep(bound.token,bound.binding,child.location.directory);assert.equal(cursor.state,'active');assert.equal(cursor.ledgerSeq,-1);assert.equal(cursor.attempt,0);assert.equal(cursor.pending,undefined)
 const finalPlan=yield* read();assert.equal(finalPlan.tasks[0].taskStartCheckpoint,undefined);assert.equal(finalPlan.tasks[0].taskMandateStatus,run.phase);assert.equal(finalPlan.tasks[1].taskPrepareCheckpoint,undefined)
 assert.equal((unknown?finalPlan.tasks[0].taskHeld:finalPlan.tasks[0].taskTurn)?.eventID,result.body.eventID)
 const sameInputs=yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),sameSeats=yield* sessions.list()
 assert.deepEqual((yield* start()).body,result.body);assert.deepEqual((yield* request('/issue/'+cap.issue.id+'/task/reconcile','POST',input)).body,result.body)
 assert.deepEqual(yield* db.select().from(SessionInputTable).all().pipe(Effect.orDie),sameInputs);assert.deepEqual(yield* sessions.list(),sameSeats)
 assert.equal(ctx.taskCalls,unknown?1:2);assert.equal(ctx.transportAttempts,2+ctx.taskCalls);assert.equal(ctx.guardedTransports,ctx.taskCalls)
 const {Omni}=yield* Effect.promise(()=>import('@orchestra/core/omni')),omni=Omni.snapshot();assert.ok(omni.spawns>0);assert.equal(omni.delegations,0)
 console.log('BOARD_PLANNING_START',JSON.stringify({mode:unknown?'task-unknown':'task-ready',actualHTTP:true,transportAttempts:ctx.transportAttempts,guardedTransports:ctx.guardedTransports,receipt:result.body,controlledPlanApproval:true,exactChildCustody:true,lostAcknowledgmentRecovered:true,duplicateTransport:false,column:final?.column,omni}))
})
