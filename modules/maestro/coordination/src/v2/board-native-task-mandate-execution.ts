import { SessionMessage } from "@orchestra/schema/session-message"
import {isDeepStrictEqual as same} from "node:util"

import {createHash} from "node:crypto"

import {Effect,Exit,Option,Schema,Stream} from "effect"

import {Relay} from "@orchestra/core/relay"

import {SessionExecution} from "@orchestra/core/session/execution"

import {RelayWorkflowBinding} from "@orchestra/core/relay-workflow-binding"

import {BoardTaskWorkflowMandate} from "@orchestra/core/board/task-workflow-mandate"

import {WorkflowRecordsV2} from "./workflow/records"

import {BoardNative} from "@orchestra/core/board/native"

import {SessionV2,SessionInput,type SessionSubagentModels} from "@orchestra/core/session"

import { refuse, noResult, boardRefused } from "./board-native-task-mandate-context"

import type { Services } from "./board-native-task-mandate-context"

import { grant, verifyRecordedReservation } from "./board-native-task-mandate-grant"

import type { ReservationInput } from "./board-native-task-mandate-grant"

import { placementOrigin } from "./board-native-task-mandate-placement"
import { verifyTaskRepairSeed } from "./board-native-task-mandate-candidate"



/** Admit one frozen Task prompt to its native queue without scheduling a wake. */
export const stageExecution=Effect.fn('BoardNativeTaskMandate.stageExecution')(function*(s:Services&{sessions:Pick<SessionV2.Interface,'prompt'>;relay:Pick<Relay.Interface,'holder'|'currentStep'>},input:ReservationInput){
 const g=yield* grant(s,input,true),run=g.d.v.state.taskRuns?.[input.taskID]
 if(!run||(run.phase!=='bound'&&run.phase!=='repair-prepared'&&run.phase!=='queued')||!run.sessionID||run.authorizationID!==g.auth.id||run.reservationID!==g.action.reservationID)return yield* refuse('Task native bound arm unavailable')
 const reservation=yield* verifyRecordedReservation(s,g),bound=yield* WorkflowRecordsV2.readTask(s.db,run.sessionID).pipe(Effect.mapError(e=>refuse(e.reason)))
 if(!bound||bound.origin.taskID!==input.taskID||bound.origin.mandateID!==run.mandateID||bound.origin.authorizationID!==g.auth.id||bound.origin.reservationID!==reservation.id)return yield* refuse('Exact Task arm origin unavailable')
 // Only a repair with exact prior reviewed bytes may stage into a dirty worktree.
 if(!run.repair)yield* placementOrigin(s,g.d)
 const beforeStage=run.repair?verifyTaskRepairSeed(s,input,run.repair.action.reviewEventID).pipe(Effect.mapError(e=>new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_REPAIR_SEED',detail:e.message}))):undefined
 const stage=yield* BoardTaskWorkflowMandate.authorizeStage(s.db,bound,s.relay,beforeStage).pipe(Effect.mapError(e=>refuse(e.reason)))
 if(stage.messageID!==BoardNative.taskRoundPromptID(bound.origin.promptID,run))return yield* refuse('Exact Task staging round changed')
 const admitted=yield* s.sessions.prompt({sessionID:bound.executionSessionID,id:stage.messageID,prompt:stage.prompt,delivery:'queue',resume:false},stage.options).pipe(Effect.mapError(e=>refuse(String(e))))
 const expected={sessionID:bound.executionSessionID,messageID:stage.messageID,prompt:stage.prompt,delivery:'queue' as const}
 yield* BoardTaskWorkflowMandate.checkStage(s.db,expected,stage.options).pipe(Effect.mapError(e=>refuse(e.reason)))
 if(!SessionInput.equivalent(admitted,expected)||admitted.promotedSeq!==undefined)return yield* refuse('Task staged input receipt differs')

 const live=yield* BoardTaskWorkflowMandate.current(s.db,bound).pipe(Effect.mapError(e=>refuse(e.reason)))
 const currentRun=live.run,expectedTaskRevision=currentRun.phase==='queued'?currentRun.revision-1:currentRun.revision
 const workflowEventID='evt_maestro_workflow_bound_'+createHash('sha256').update(bound.executionSessionID,'utf8').digest('hex')
 const action={kind:'task-queued' as const,taskID:input.taskID,expectedTaskRevision,planRef:input.planRef,mandateID:input.mandateID,sessionID:bound.executionSessionID,workflowEventID,promptID:admitted.id,admittedSeq:admitted.admittedSeq}
 const commandID=BoardNative.taskRoundCommandID('task-queued',run)
 if(BoardNative.taskRoundCommandID('task-queued',currentRun)!==commandID)return yield* refuse('Task staging round changed')
 const state=yield* s.board.nativeCommandWithHost({project:g.d.v.project.key,number:g.d.v.issue.number,commandID,expectedRevision:live.state.revision,action},g.d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){
  const exact=yield* BoardTaskWorkflowMandate.authorizeStage(s.db,bound,s.relay,beforeStage).pipe(Effect.mapError(e=>refuse(e.reason)))
  yield* BoardTaskWorkflowMandate.checkStage(s.db,expected,exact.options).pipe(Effect.mapError(e=>refuse(e.reason)))
  const actual=yield* SessionInput.find(s.db,admitted.id)
  if(!actual||actual.admittedSeq!==admitted.admittedSeq||actual.promotedSeq!==undefined||!same(req.action,action)||req.commandID!==commandID||!same(actor,g.d.writer))return yield* refuse('Exact Task queue checkpoint differs')
  return action
 }).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
 if(state.taskRuns?.[input.taskID]?.phase!=='queued')return yield* refuse('Task queue checkpoint missing')
 const rows=(yield* BoardNative.readJournalEntries(s.db,g.d.v.project.id)).filter(r=>r.event.issueID===g.d.v.issue.id&&r.event.commandID===commandID&&r.event.action.kind==='task-queued')
 if(rows.length!==1)return yield* refuse('Unique Task queue checkpoint missing')
 return {sessionID:bound.executionSessionID,token:bound.token,taskID:input.taskID,promptID:admitted.id,status:'queued' as const,admittedSeq:admitted.admittedSeq,eventID:rows[0]!.id}
})

/** Record a terminal interrupted dispatch as uncertainty, never acceptance or permission to retry. */
export const observeTurnHeld=Effect.fn('BoardNativeTaskMandate.observeTurnHeld')(function*(s:Services&{relay:Pick<Relay.Interface,'holder'|'currentStep'>},input:ReservationInput){
 const g=yield* grant(s,input,true),run=g.d.v.state.taskRuns?.[input.taskID]
 if(!run||(run.phase!=='queued'&&run.phase!=='turn-held')||!g.origin.placement||!run.sessionID||!run.promptID||run.admittedSeq===undefined||run.authorizationID!==g.auth.id)return yield* refuse('Exact current unresolved Task scope required')
 const reservation=yield* verifyRecordedReservation(s,g),id=SessionV2.ID.make(run.sessionID),bound=yield* BoardTaskWorkflowMandate.readTaskBound(s.db,id).pipe(Effect.mapError(e=>refuse(e.reason)))
 const proof=Effect.gen(function*(){
  const exact=yield* grant(s,input,!!run.repair),r=yield* verifyRecordedReservation(s,exact);if(!same(exact.origin,g.origin)||!same(r,reservation))return yield* refuse('Current Task scope changed')
  const w=yield* BoardTaskWorkflowMandate.current(s.db,bound).pipe(Effect.mapError(e=>refuse(e.reason)))
  if((w.run.phase!=='queued'&&w.run.phase!=='turn-held')||w.run.promptID!==run.promptID||BoardNative.taskRoundCommandID('task-queued',w.run)!==BoardNative.taskRoundCommandID('task-queued',run))return yield* refuse('Task turn no longer unresolved')
  const receipt=yield* BoardNative.taskTurnHeldProof(s.db,{sessionID:id,promptID:run.promptID!,admittedSeq:run.admittedSeq!,prompt:BoardNative.taskRunPrompt(run),model:run.model,history:run.repair?.history}).pipe(Effect.mapError(e=>refuse(e.message)))
  const holder=yield* s.relay.holder(bound.token).pipe(Effect.mapError(e=>refuse(String(e))));if(Option.getOrUndefined(holder)!==id)return yield* refuse('Exact Task arm holder changed')
  const view=yield* s.relay.currentStep(bound.token,bound.binding,g.origin.placement!.directory).pipe(Effect.mapError(e=>refuse(String(e))))
  if(view.state!=='active'||view.pending||view.human||!same({position:view.position,attempt:view.attempt,ledgerSeq:view.ledgerSeq},BoardNative.taskRoundPosition(run,view.position)))return yield* refuse('Unexpected Relay grade during unresolved Task')
  return {w,receipt,position:view.position}
 })
 const p=yield* proof,commandID=BoardNative.taskRoundCommandID('task-turn-held',run),action={kind:'task-turn-held' as const,taskID:input.taskID,expectedTaskRevision:p.w.run.phase==='turn-held'?p.w.run.heldRevision!-1:p.w.run.revision,planRef:input.planRef,mandateID:run.mandateID,sessionID:id,position:p.position,receipt:p.receipt}
 const state=yield* s.board.nativeCommandWithHost({project:g.d.v.project.key,number:g.d.v.issue.number,commandID,expectedRevision:p.w.state.revision,action},g.d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){const now=yield* proof;if(!same(now.receipt,action.receipt)||now.position!==action.position||!same(req.action,action)||req.commandID!==commandID||!same(actor,g.d.writer))return yield* refuse('Exact unresolved Task proof changed');return action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
 if(state.taskRuns?.[input.taskID]?.phase!=='turn-held')return yield* refuse('Unresolved Task checkpoint missing')
 const rows=(yield* BoardNative.readJournalEntries(s.db,g.d.v.project.id)).filter(r=>r.event.issueID===g.d.v.issue.id&&r.event.commandID===commandID&&r.event.action.kind==='task-turn-held'&&same(r.event.action,action));if(rows.length!==1)return yield* refuse('Exact unresolved Task checkpoint absent')
 return {sessionID:id,taskID:input.taskID,eventID:rows[0]!.id,receipt:p.receipt,status:'outcome-unconfirmed' as const}
})

/** Native Task first-turn evidence and seal, independent of dispatch. */
const taskTurnCheckpoint=Effect.fn('BoardNativeTaskMandate.taskTurnCheckpoint')(function*(s:Services&{relay:Pick<Relay.Interface,'holder'|'currentStep'>},input:ReservationInput,mode:BoardTaskWorkflowMandate.RunMode){
 const local=mode==='local-tools'
 const g=yield* grant(s,input,local),run=g.d.v.state.taskRuns?.[input.taskID]
 if(!run||(run.phase!=='queued'&&run.phase!=='turn-recorded'&&run.phase!=='turn-held')||!g.origin.placement||!run.sessionID||!run.promptID||run.admittedSeq===undefined||run.authorizationID!==g.auth.id)return yield* refuse('Exact queued isolated Task required')
 if(run.repair&&!local)return yield* refuse('Task repair requires scoped native local-tool execution')
 if(run.phase==='turn-held')return {kind:'held' as const}
 const reservation=yield* verifyRecordedReservation(s,g),id=SessionV2.ID.make(run.sessionID),bound=yield* BoardTaskWorkflowMandate.readTaskBound(s.db,id).pipe(Effect.mapError(e=>refuse(e.reason)))
 const guard=Effect.gen(function*(){const next=yield* grant(s,input,local),r=yield* verifyRecordedReservation(s,next);const nextRun=next.d.v.state.taskRuns?.[input.taskID];if(!nextRun||BoardNative.taskRoundCommandID('task-queued',nextRun)!==BoardNative.taskRoundCommandID('task-queued',run)||nextRun.promptID!==run.promptID||!same(next.origin,g.origin)||!same(r,reservation))return yield* refuse('Current Task qualification altered')}).pipe(Effect.mapError(e=>new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_RUN_PHYSICAL',detail:e.message})))
 // The durable current check already binds authority and plan. Re-read physical custody without repeating full Atlas qualification.
 const physical=Effect.gen(function*(){const actual=yield* placementOrigin(s,g.d,local);if(!same(actual,g.origin.placement))return yield* refuse('Current Task worktree custody changed')}).pipe(Effect.mapError(e=>new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_RUN_PHYSICAL',detail:e.message})))

 const result=Effect.gen(function*(){
  const w=yield* BoardTaskWorkflowMandate.current(s.db,bound).pipe(Effect.mapError(e=>refuse(e.reason)))
  const q=yield* SessionInput.find(s.db,SessionMessage.ID.make(run.promptID!));if(!q||q.sessionID!==id||q.promotedSeq===undefined)return undefined
  const proofInput={sessionID:id,promptID:run.promptID!,admittedSeq:run.admittedSeq!,prompt:BoardNative.taskRunPrompt(run),model:run.model,history:run.repair?.history}
  const receipt=local?yield* BoardNative.taskLocalTurnProof(s.db,proofInput).pipe(Effect.mapError(e=>refuse(e.message))):yield* BoardNative.taskFirstTurnProof(s.db,proofInput).pipe(Effect.mapError(e=>refuse(e.message)))
  if((w.run.phase!=='queued'&&w.run.phase!=='turn-recorded')||w.run.promptID!==run.promptID||BoardNative.taskRoundCommandID('task-queued',w.run)!==BoardNative.taskRoundCommandID('task-queued',run))return yield* refuse('Current Task turn scope changed')
  const holder=yield* s.relay.holder(bound.token).pipe(Effect.mapError(e=>refuse(String(e))));if(Option.getOrUndefined(holder)!==id)return yield* refuse('Native first-turn arm holder changed')
  const view=yield* s.relay.currentStep(bound.token,bound.binding,g.origin.placement!.directory).pipe(Effect.mapError(e=>refuse(String(e))))
  if(view.state!=='active'||view.pending||view.human||!same({position:view.position,attempt:view.attempt,ledgerSeq:view.ledgerSeq},BoardNative.taskRoundPosition(run,view.position)))return yield* refuse('Unexpected Relay grade during first-turn qualification')
  return {w,view,receipt}
 })
 const seal=(observed:NonNullable<Effect.Success<typeof result>>)=>Effect.gen(function*(){
  yield* guard.pipe(Effect.mapError(e=>refuse(e.reason)))
  const current=yield* BoardTaskWorkflowMandate.current(s.db,bound).pipe(Effect.mapError(e=>refuse(e.reason))),r=current.run
  if(r.phase!=='queued'&&r.phase!=='turn-recorded')return yield* refuse('Exact Task turn scope changed')
  const commandID=BoardNative.taskRoundCommandID('task-turn-recorded',r),action={kind:'task-turn-recorded' as const,taskID:input.taskID,expectedTaskRevision:r.phase==='turn-recorded'?r.turnRevision!-1:r.revision,planRef:input.planRef,mandateID:r.mandateID,sessionID:id,position:observed.view.position,receipt:observed.receipt}
  const state=yield* s.board.nativeCommandWithHost({project:g.d.v.project.key,number:g.d.v.issue.number,commandID,expectedRevision:current.state.revision,action},g.d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){yield* guard.pipe(Effect.mapError(e=>refuse(e.reason)));const fresh=yield* result;if(!fresh||!same(fresh.receipt,action.receipt)||fresh.view.position!==action.position||!same(req.action,action)||req.commandID!==commandID||!same(actor,g.d.writer))return yield* refuse('Exact recorded Task turn changed');return action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  if(state.taskRuns?.[input.taskID]?.phase!=='turn-recorded')return yield* refuse('Task turn checkpoint missing')
  const rows=(yield* BoardNative.readJournalEntries(s.db,g.d.v.project.id)).filter(r=>r.event.issueID===g.d.v.issue.id&&r.event.commandID===commandID&&r.event.action.kind==='task-turn-recorded'&&same(r.event.action,action));if(rows.length!==1)return yield* refuse('Exact Task turn journal checkpoint absent')
  return {sessionID:id,taskID:input.taskID,promptID:observed.receipt.promptID,replyID:observed.receipt.replyID,stepEventID:observed.receipt.stepEndedEventID,eventID:rows[0]!.id,status:'recorded-ungraded' as const}
 })
 const repairSeed=run.repair?verifyTaskRepairSeed(s,input,run.repair.action.reviewEventID):undefined
 const seed=repairSeed??grant(s,input).pipe(Effect.asVoid)
 return {kind:'ready' as const,id,bound,guard,physical,result,seal,seed,repairSeed}
})

/** Observe retained exact local-tool outcome; never run or wake a Task. */
export const recordLocalExecution=Effect.fn('BoardNativeTaskMandate.recordLocalExecution')(function*(s:Services&{relay:Pick<Relay.Interface,'holder'|'currentStep'>},input:ReservationInput){
 const c=yield* taskTurnCheckpoint(s,input,'local-tools');if(c.kind==='held')return yield* observeTurnHeld(s,input)
 const previous=yield* Effect.exit(c.result);if(Exit.isFailure(previous)){const interrupted=yield* Effect.exit(observeTurnHeld(s,input));if(Exit.isSuccess(interrupted))return interrupted.value;return yield* Effect.failCause(previous.cause)}
 if(!previous.value)return yield* refuse('No exact recorded Task outcome; no dispatch permitted')
 return yield* c.seal(previous.value)
})

/** Existing internal qualification dispatcher; unchanged execution semantics. */
export const runExecution=Effect.fn('BoardNativeTaskMandate.runExecution')(function*(s:Services&{execution:SessionExecution.Interface;relay:Pick<Relay.Interface,'holder'|'currentStep'>},input:ReservationInput,mode:BoardTaskWorkflowMandate.RunMode='qualification',before?:Effect.Effect<void,RelayWorkflowBinding.Held>){
 const local=mode==='local-tools',c=yield* taskTurnCheckpoint(s,input,mode)
 if(c.kind==='held'){yield* observeTurnHeld(s,input);return yield* refuse('Task outcome unresolved; no automatic redispatch')}
 const {id,bound,guard,physical,result,seal,seed,repairSeed}=c
 const previous=yield* Effect.exit(result);if(Exit.isFailure(previous)){const observed=yield* Effect.exit(observeTurnHeld(s,input));if(Exit.isSuccess(observed))return yield* refuse('Task outcome unresolved; no automatic redispatch');return yield* Effect.failCause(previous.cause)}if(previous.value)return yield* seal(previous.value)
 if(local)yield* seed // No arbitrary dirty bytes: pristine initial placement or exact reviewed repair seed.
 // Only an explicit start adds a live request guard to physical/tool and transport checks.
 const physicalGuard=before?before.pipe(Effect.andThen(physical)):physical,transportGuard=before?before.pipe(Effect.andThen(guard)):guard
 const ran=yield* Effect.exit(s.execution.exclusive(id,s.execution.withRunner(id,runner=>BoardTaskWorkflowMandate.withRun(s.db,bound,s.relay,physicalGuard,runner.run({sessionID:id,force:false}),mode,transportGuard,repairSeed?.pipe(Effect.mapError(e=>new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_REPAIR_SEED',detail:e.message}))))),{discardPending:true}).pipe(Effect.mapError(e=>refuse(String(e)))))
 if(Exit.isFailure(ran)){yield* Effect.exit(observeTurnHeld(s,input));return yield* Effect.failCause(ran.cause)}
 if(Option.isNone(ran.value))return yield* refuse('Task execution busy')
 yield* guard.pipe(Effect.mapError(e=>refuse(e.reason)))
 const reply=yield* Effect.exit(result);if(Exit.isFailure(reply)){yield* Effect.exit(observeTurnHeld(s,input));return yield* Effect.failCause(reply.cause)}if(!reply.value)return yield* refuse('Task first-turn outcome retained or unknown; no automatic redispatch');return yield* seal(reply.value)
})

/** Explicit internal native local-tool qualifier. No general execution endpoint is enabled. */
export const runLocalExecution=(s:Parameters<typeof runExecution>[0],input:ReservationInput,before?:Effect.Effect<void,RelayWorkflowBinding.Held>)=>runExecution(s,input,'local-tools',before)
