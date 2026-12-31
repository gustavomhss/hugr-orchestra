import { createHash } from "node:crypto"

import path from "node:path"

import { and, asc, desc, eq, inArray, isNull, isNotNull, lte, sql } from "drizzle-orm"

import { Clock, DateTime, Effect, Option, Schema } from "effect"

import { Board } from "@orchestra/schema/board"

import { Project as CoreProject } from "@orchestra/schema/project"

import {SessionEvent} from "@orchestra/schema/session-event"

import { MaestroEvent } from "@orchestra/schema/maestro-event"

import { Model } from "@orchestra/schema/model"

import type { Database } from "../database/database"

import { EventV2 } from "../event"

import { Prompt } from "../session/prompt"

import { SessionSchema } from "../session/schema"

import {SessionMessage} from "../session/message"

import {SessionExecutionAttemptTable,SessionExecutionToolTable,SessionExecutionStateTable} from "../session/recovery.sql"

import { SessionTable, SessionMessageTable, SessionInputTable } from "../session/sql"

import { BoardActivityTable, BoardAttemptTable, BoardIssueTable, BoardProjectTable, BoardDependencyTable, BoardQuestionTable, BoardDecisionTable } from "./sql"

import { equal, refused, parseWPAssessment, taskReviewReceiptID, taskReviewSessionID, seatForColumn, executionColumn, activeMandate, isTaskAction, ownerWPAcceptancePolicy, makeWPAcceptancePin, isOwnerWPPolicyRef, isPlanningSession, isWPIntegrationSession, wpIntegrationSessionID, boardPlanGateCheckIDs, wpAcceptanceValidationMatches, taskGraphFromWorkCard, taskWorkflowBinding, sameWPWorkflowCoverage } from "./native-contracts"

import type { WPChainProof, ProjectProjection, NativeState, WPAcceptancePin } from "./native-contracts"

import { taskCampaignAuthority, taskDelegatedAuthorizationID, readProjectJournalEntries, projectedProject, cardJournalEntries, planningDispatches, wpChainSkeleton, taskAcceptanceValid } from "./native-state"

import type { ProjectJournalEntry } from "./native-state"



export type TaskRoundHistory=readonly {readonly prompt:string;readonly receipt:typeof Board.NativeTaskTurnProof.Type}[]
type FirstTaskInput={sessionID:string;promptID:string;admittedSeq:number;prompt:string;model:Model.Ref;history?:TaskRoundHistory}
type TaskInputRow=typeof SessionInputTable.$inferSelect
type TaskMessageRow=typeof SessionMessageTable.$inferSelect
type TaskAttemptRow=typeof SessionExecutionAttemptTable.$inferSelect

const proveTaskAdmitted=Effect.fnUntraced(function*(db:Database.Interface['db'],x:FirstTaskInput,q:TaskInputRow,admissionCommit=false){
 const encoded=Schema.encodeSync(Prompt)(Prompt.make({text:x.prompt}))
 if(q.session_id!==x.sessionID||q.id!==x.promptID||q.admitted_seq!==x.admittedSeq||q.delivery!=='queue'||q.wake_requested||q.prompt_context!==null||!equal(q.prompt,encoded))return yield* refused('Exact admitted Task input missing')
 const a=yield* db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,x.sessionID),eq(EventV2.EventTable.seq,q.admitted_seq))).get().pipe(Effect.orDie)
 // EventV2 runs the input projector before the private admission commit hook,
 // and inserts the sealed event immediately after. Only that hook can inspect
 // the exact next unpromoted projection; all other reads require the event.
 if(!a&&admissionCommit&&q.promoted_seq===null&&q.admitted_seq===(yield* EventV2.latestSequence(db,x.sessionID))+1)return encoded
 if(!a||a.type!==EventV2.versionedType(SessionEvent.PromptAdmitted.type,SessionEvent.PromptAdmitted.durable!.version))return yield* refused('Exact durable Task input missing')
 const v=Schema.decodeUnknownSync(SessionEvent.PromptAdmitted.data)(a.data)
 if(v.sessionID!==x.sessionID||v.messageID!==x.promptID||v.delivery!=='queue'||v.promptContext!==undefined||!equal(Schema.encodeSync(Prompt)(v.prompt),encoded))return yield* refused('Exact durable Task input differs')
 return encoded
})
const proveTaskPromoted=Effect.fnUntraced(function*(db:Database.Interface['db'],x:FirstTaskInput,q:TaskInputRow,messages:readonly TaskMessageRow[]){
 const encoded=yield* proveTaskAdmitted(db,x,q)
 if(q.promoted_seq===null||q.promoted_seq<=q.admitted_seq)return yield* refused('Exact promoted Task input missing')
 const p=yield* db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,x.sessionID),eq(EventV2.EventTable.seq,q.promoted_seq))).get().pipe(Effect.orDie)
 if(!p||p.type!==EventV2.versionedType(SessionEvent.Prompted.type,SessionEvent.Prompted.durable!.version))return yield* refused('Exact durable Task input missing')
 const v=Schema.decodeUnknownSync(SessionEvent.Prompted.data)(p.data)
 if(v.sessionID!==x.sessionID||v.messageID!==x.promptID||v.delivery!=='queue'||v.promptContext!==undefined||!equal(Schema.encodeSync(Prompt)(v.prompt),encoded))return yield* refused('Exact durable Task input differs')
 if(!messages[0]||messages[0].type!=='user'||messages[0].id!==q.id||messages[0].seq!==q.promoted_seq)return yield* refused('Exact Task promoted projection missing')
 const user=Schema.decodeUnknownSync(SessionMessage.User)({...messages[0].data,id:messages[0].id,type:'user'})
 if(user.promptContext!==undefined||!equal(Schema.encodeSync(Prompt)(Prompt.fromUserMessage(user)),encoded))return yield* refused('Exact Task promoted projection differs')
 return DateTime.toEpochMillis(v.timestamp)
})
const taskPromotedInput=Effect.fnUntraced(function*(db:Database.Interface['db'],x:FirstTaskInput,all=false){
 const inputs=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,SessionSchema.ID.make(x.sessionID))).limit(2).all().pipe(Effect.orDie);const q=inputs[0]
 if(inputs.length!==1||!q)return yield* refused('Exact promoted Task input missing')
 const selection=db.select().from(SessionMessageTable).where(eq(SessionMessageTable.session_id,SessionSchema.ID.make(x.sessionID))).orderBy(asc(SessionMessageTable.seq))
 const messages=yield* (all?selection:selection.limit(3)).all().pipe(Effect.orDie)
 yield* proveTaskPromoted(db,x,q,messages)
 return {q,messages}
},Effect.catchDefect(()=>Effect.fail(refused('Task promoted input acquisition failed'))))

/** First native Task turn: exact queue, promoted projection, settled dispatch and provider accounting. */
const nativeNoToolsFirstTurnProof=Effect.fnUntraced(function*(db:Database.Interface['db'],x:FirstTaskInput,agent:'backend'|'general'){
 const {q,messages}=yield* taskPromotedInput(db,x)
 if(messages.length!==2||messages[1]!.type!=='assistant')return yield* refused('Exact Task first-turn transcript missing')
 const reply=Schema.decodeUnknownSync(SessionMessage.Assistant)({...messages[1]!.data,id:messages[1]!.id,type:'assistant'})
 if(reply.agent!==agent||!reply.time.completed||reply.finish!=='stop'||reply.error||reply.content.some(v=>v.type==='tool')||reply.model.providerID!==x.model.providerID||reply.model.id!==x.model.id||reply.model.variant!==x.model.variant)return yield* refused('Exact successful native first-turn reply missing')
 const attempts=yield* db.select().from(SessionExecutionAttemptTable).where(and(eq(SessionExecutionAttemptTable.session_id,SessionSchema.ID.make(x.sessionID)),isNotNull(SessionExecutionAttemptTable.dispatched_at))).limit(2).all().pipe(Effect.orDie),attempt=attempts[0]
 if(attempts.length!==1||!attempt||attempt.phase!=='settled'||attempt.reason!==null||attempt.terminal||attempt.step!==1||attempt.dispatched_at===null||attempt.finished_at===null)return yield* refused('Exact settled dispatch attempt missing')
 const steps=(type:string)=>db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,x.sessionID),eq(EventV2.EventTable.type,type),sql`json_extract(${EventV2.EventTable.data},'$.assistantMessageID') = ${reply.id}`)).limit(2).all().pipe(Effect.orDie)
 const starts=yield* steps(EventV2.versionedType(SessionEvent.Step.Started.type,SessionEvent.Step.Started.durable!.version)),ends=yield* steps(EventV2.versionedType(SessionEvent.Step.Ended.type,SessionEvent.Step.Ended.durable!.version)),failures=yield* steps(EventV2.versionedType(SessionEvent.Step.Failed.type,SessionEvent.Step.Failed.durable!.version))
 if(starts.length!==1||ends.length!==1||failures.length||starts[0]!.seq<=q.promoted_seq!||starts[0]!.seq>=ends[0]!.seq)return yield* refused('Exact Task provider accounting missing')
 const started=Schema.decodeUnknownSync(SessionEvent.Step.Started.data)(starts[0]!.data),ended=Schema.decodeUnknownSync(SessionEvent.Step.Ended.data)(ends[0]!.data)
 if(started.sessionID!==x.sessionID||started.assistantMessageID!==reply.id||started.agent!==agent||started.model.providerID!==x.model.providerID||started.model.id!==x.model.id||started.model.variant!==x.model.variant||ended.sessionID!==x.sessionID||ended.assistantMessageID!==reply.id||ended.finish!=='stop')return yield* refused('Exact Task accounting provenance differs')
 return {promptID:x.promptID,admittedSeq:q.admitted_seq,promotedSeq:q.promoted_seq!,replyID:reply.id,stepStartedEventID:starts[0]!.id,stepEndedEventID:ends[0]!.id,executionAttemptID:attempt.id}
},Effect.catchDefect(()=>Effect.fail(refused('Task first-turn evidence acquisition failed'))))

/** Initial private native tool qualification; product policy remains bound to the approved workflow. */
export const taskFirstTurnProof=(db:Database.Interface['db'],x:FirstTaskInput)=>nativeNoToolsFirstTurnProof(db,x,'backend')

export const wpIntegrationAssessmentProof=Effect.fnUntraced(function*(db:Database.Interface['db'],x:{sessionID:string;promptID:string;admittedSeq:number;prompt:string;model:Model.Ref;chainRef:string;chain:WPChainProof}){
 const turn=yield* nativeNoToolsFirstTurnProof(db,x,'general'),replyRow=yield* db.select().from(SessionMessageTable).where(and(eq(SessionMessageTable.session_id,SessionSchema.ID.make(x.sessionID)),eq(SessionMessageTable.id,SessionMessage.ID.make(turn.replyID)))).get().pipe(Effect.orDie);if(!replyRow||replyRow.type!=='assistant')return yield* refused('Exact General assessment reply missing');const reply=Schema.decodeUnknownSync(SessionMessage.Assistant)({...replyRow.data,id:replyRow.id,type:'assistant'}),texts=reply.content.filter(v=>v.type==='text');if(!texts.length)return yield* refused('General assessment has no text');
 const steps=yield* db.select().from(EventV2.EventTable).where(inArray(EventV2.EventTable.id,[EventV2.ID.make(turn.stepStartedEventID),EventV2.ID.make(turn.stepEndedEventID)])).all().pipe(Effect.orDie),start=steps.find(r=>r.id===turn.stepStartedEventID),end=steps.find(r=>r.id===turn.stepEndedEventID);if(!start||!end)return yield* refused('Exact General accounting missing');
 const ended=yield* db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,x.sessionID),eq(EventV2.EventTable.type,EventV2.versionedType(SessionEvent.Text.Ended.type,SessionEvent.Text.Ended.durable!.version)),sql`json_extract(${EventV2.EventTable.data},'$.assistantMessageID') = ${turn.replyID}`)).orderBy(asc(EventV2.EventTable.seq)).all().pipe(Effect.orDie);if(ended.length!==texts.length)return yield* refused('Exact General durable text count differs');for(const [i,row] of ended.entries()){const d=Schema.decodeUnknownSync(SessionEvent.Text.Ended.data)(row.data),part=texts[i]!;if(row.seq<=start.seq||row.seq>=end.seq||d.sessionID!==x.sessionID||d.assistantMessageID!==turn.replyID||d.textID!==part.id||d.text!==part.text)return yield* refused('Exact General durable text differs')}
 const tools=yield* db.select({id:SessionExecutionToolTable.call_id}).from(SessionExecutionToolTable).where(eq(SessionExecutionToolTable.attempt_id,turn.executionAttemptID)).limit(1).get().pipe(Effect.orDie);const toolEvents=yield* db.select({id:EventV2.EventTable.id}).from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,x.sessionID),inArray(EventV2.EventTable.type,[SessionEvent.Tool.Called,SessionEvent.Tool.Success,SessionEvent.Tool.Failed].map(d=>EventV2.versionedType(d.type,d.durable!.version))),sql`json_extract(${EventV2.EventTable.data},'$.assistantMessageID') = ${turn.replyID}`)).limit(1).get().pipe(Effect.orDie);if(tools||toolEvents)return yield* refused('General assessment has unauthorized tool activity');
 const parsed=yield* Effect.try({try:()=>parseWPAssessment(x.chainRef,x.chain,texts.map(t=>t.text).join('\n')),catch:()=>refused('General assessment report invalid or incomplete')});return {turn,...parsed}
},Effect.catchDefect(()=>Effect.fail(refused('General assessment native evidence unavailable'))))

export const taskQualifiedLocalTools=['read','write','edit'] as const

const proveTaskLocalTranscript=Effect.fnUntraced(function*(db:Database.Interface['db'],x:FirstTaskInput,q:TaskInputRow,messages:readonly TaskMessageRow[],attempts:readonly TaskAttemptRow[],complete:boolean,boundary?:{promotedAt:number;nextAdmittedSeq?:number}){
 const assistants=messages.slice(1)
 if(complete&&assistants.length<2||assistants.some(m=>m.type!=='assistant'))return yield* refused('Exact native Tool continuation transcript missing')
 if(boundary&&attempts.some(a=>a.dispatched_at===null||a.dispatched_at<boundary.promotedAt))return yield* refused('Task dispatch predates its generation')
 const previous=attempts.filter(a=>a.phase==='settled'),active=attempts.filter(a=>a.phase!=='settled')
 if(previous.length!==assistants.length||active.length>(complete?0:1)||active.some(a=>a.phase!=='dispatching'||a.step!==assistants.length+1||a.terminal)||previous.some((a,i)=>a.step!==i+1||a.terminal||a.reason!==null||a.finished_at===null||a.dispatched_at===null))return yield* refused('Native Tool continuation attempt differs')
 const prior:Array<typeof Board.NativeTaskLocalStep.Type>=[];let final:Omit<typeof Board.NativeTaskTurnProof.Type,'continuations'>|undefined,previousSeq=q.promoted_seq!
 for(const [i,m] of assistants.entries()){
  const reply=Schema.decodeUnknownSync(SessionMessage.Assistant)({...m.data,id:m.id,type:'assistant'}),attempt=previous[i]!,last=complete&&i===assistants.length-1
  if(reply.agent!=='backend'||reply.model.providerID!==x.model.providerID||reply.model.id!==x.model.id||reply.model.variant!==x.model.variant||!reply.time.completed||reply.error||reply.finish!==(last?'stop':'tool-calls'))return yield* refused('Incomplete or wrong native Tool continuation')
  const steps=(def:{type:string;durable?:{version:number}})=>db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,x.sessionID),eq(EventV2.EventTable.type,EventV2.versionedType(def.type,def.durable!.version)),sql`json_extract(${EventV2.EventTable.data},'$.assistantMessageID') = ${reply.id}`)).limit(2).all().pipe(Effect.orDie)
  const starts=yield* steps(SessionEvent.Step.Started),ends=yield* steps(SessionEvent.Step.Ended),failed=yield* steps(SessionEvent.Step.Failed)
  if(starts.length!==1||ends.length!==1||failed.length||starts[0]!.seq<=previousSeq||ends[0]!.seq<=starts[0]!.seq)return yield* refused('Native continuation accounting missing')
  const start=Schema.decodeUnknownSync(SessionEvent.Step.Started.data)(starts[0]!.data),end=Schema.decodeUnknownSync(SessionEvent.Step.Ended.data)(ends[0]!.data)
  if(boundary&&(attempt.dispatched_at!>DateTime.toEpochMillis(start.timestamp)||attempt.finished_at!<DateTime.toEpochMillis(end.timestamp)||boundary.nextAdmittedSeq!==undefined&&ends[0]!.seq>=boundary.nextAdmittedSeq))return yield* refused('Task continuation crosses its generation boundary')
  if(start.sessionID!==x.sessionID||start.assistantMessageID!==reply.id||start.agent!=='backend'||start.model.providerID!==x.model.providerID||start.model.id!==x.model.id||start.model.variant!==x.model.variant||end.sessionID!==x.sessionID||end.assistantMessageID!==reply.id||end.finish!==reply.finish)return yield* refused('Native continuation accounting identity differs');previousSeq=ends[0]!.seq
  for(const part of reply.content){
   if(part.type==='tool')continue
   const definition=part.type==='text'?SessionEvent.Text.Ended:SessionEvent.Reasoning.Ended,key=part.type==='text'?'$.textID':'$.reasoningID'
   const exact=yield* db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,x.sessionID),eq(EventV2.EventTable.type,EventV2.versionedType(definition.type,definition.durable!.version)),sql`json_extract(${EventV2.EventTable.data},'$.assistantMessageID') = ${reply.id}`,sql`json_extract(${EventV2.EventTable.data},${key}) = ${part.id}`)).limit(2).all().pipe(Effect.orDie)
   if(exact.length!==1||exact[0]!.seq<=starts[0]!.seq||exact[0]!.seq>=ends[0]!.seq)return yield* refused('Native continuation text evidence missing')
   const data=part.type==='text'?Schema.decodeUnknownSync(SessionEvent.Text.Ended.data)(exact[0]!.data):Schema.decodeUnknownSync(SessionEvent.Reasoning.Ended.data)(exact[0]!.data)
   if(data.sessionID!==x.sessionID||data.assistantMessageID!==reply.id||data.text!==part.text)return yield* refused('Native continuation text projection differs')
  }
  const parts=reply.content.filter(v=>v.type==='tool'),receipts=yield* db.select().from(SessionExecutionToolTable).where(eq(SessionExecutionToolTable.attempt_id,attempt.id)).all().pipe(Effect.orDie)
  if(parts.length!==receipts.length||new Set(parts.map(p=>p.id)).size!==parts.length)return yield* refused('Exact native Tool receipts missing')
  if(last){if(parts.length)return yield* refused('Final native Task reply cannot leave tool calls');final={promptID:x.promptID,admittedSeq:q.admitted_seq,promotedSeq:q.promoted_seq!,replyID:reply.id,stepStartedEventID:starts[0]!.id,stepEndedEventID:ends[0]!.id,executionAttemptID:attempt.id};continue}
  if(!parts.length)return yield* refused('Continuation requires genuine tool calls')
  const toolProofs:Array<(typeof Board.NativeTaskLocalStep.Type)['tools'][number]>=[]
  for(const part of parts){
   if(part.state.status!=='completed'&&part.state.status!=='error')return yield* refused('Native tool not settled')
   const receipt=receipts.find(r=>r.call_id===part.id),outcome=part.state.status==='completed'?'succeeded':'failed'
   if(!receipt||receipt.assistant_message_id!==reply.id||receipt.name!==part.name||receipt.executor!=='orchestra'||receipt.source!=='runtime'||receipt.outcome!==outcome||part.provider?.executed||outcome==='succeeded'&&!(taskQualifiedLocalTools as readonly string[]).includes(part.name))return yield* refused('Unqualified or unresolved native tool receipt')
   const events=(def:{type:string;durable?:{version:number}})=>db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,x.sessionID),eq(EventV2.EventTable.type,EventV2.versionedType(def.type,def.durable!.version)),sql`json_extract(${EventV2.EventTable.data},'$.assistantMessageID') = ${reply.id}`,sql`json_extract(${EventV2.EventTable.data},'$.callID') = ${part.id}`)).limit(2).all().pipe(Effect.orDie)
   const called=yield* events(SessionEvent.Tool.Called),ok=yield* events(SessionEvent.Tool.Success),bad=yield* events(SessionEvent.Tool.Failed),settled=outcome==='succeeded'?ok:bad
   if(called.length!==1||settled.length!==1||(outcome==='succeeded'?bad:ok).length||called[0]!.seq<=starts[0]!.seq||settled[0]!.seq<=called[0]!.seq||settled[0]!.seq>=ends[0]!.seq)return yield* refused('Native tool accounting differs')
   const call=Schema.decodeUnknownSync(SessionEvent.Tool.Called.data)(called[0]!.data),done=outcome==='succeeded'?Schema.decodeUnknownSync(SessionEvent.Tool.Success.data)(settled[0]!.data):Schema.decodeUnknownSync(SessionEvent.Tool.Failed.data)(settled[0]!.data)
   if(call.sessionID!==x.sessionID||call.assistantMessageID!==reply.id||call.callID!==part.id||call.tool!==part.name||call.provider.executed||!equal(call.input,part.state.input)||done.sessionID!==x.sessionID||done.assistantMessageID!==reply.id||done.callID!==part.id||done.provider.executed)return yield* refused('Native tool call identity differs')
   if(part.state.status==='completed'){
    const result=Schema.decodeUnknownSync(SessionEvent.Tool.Success.data)(settled[0]!.data)
    if(!equal(result.structured,part.state.structured)||!equal(result.content,part.state.content)||!equal(result.outputPaths??[],part.state.outputPaths??[])||!equal(result.result,part.state.result))return yield* refused('Native tool success projection differs')
   }else{
    const result=Schema.decodeUnknownSync(SessionEvent.Tool.Failed.data)(settled[0]!.data)
    const progressRow=yield* db.select().from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,x.sessionID),eq(EventV2.EventTable.type,EventV2.versionedType(SessionEvent.Tool.Progress.type,SessionEvent.Tool.Progress.durable!.version)),sql`json_extract(${EventV2.EventTable.data},'$.assistantMessageID') = ${reply.id}`,sql`json_extract(${EventV2.EventTable.data},'$.callID') = ${part.id}`,sql`${EventV2.EventTable.seq} > ${called[0]!.seq} AND ${EventV2.EventTable.seq} < ${settled[0]!.seq}`)).orderBy(desc(EventV2.EventTable.seq)).limit(1).get().pipe(Effect.orDie)
    const progress=progressRow?Schema.decodeUnknownSync(SessionEvent.Tool.Progress.data)(progressRow.data):undefined
    if(!equal(result.error,part.state.error)||!equal(result.result,part.state.result)||!equal(progress?.content??[],part.state.content)||!equal(progress?.structured??{},part.state.structured))return yield* refused('Native tool failure projection differs')
   }
   toolProofs.push({callID:part.id,name:part.name,calledEventID:called[0]!.id,settledEventID:settled[0]!.id,outcome})
  }
  prior.push({replyID:reply.id,stepStartedEventID:starts[0]!.id,stepEndedEventID:ends[0]!.id,executionAttemptID:attempt.id,tools:toolProofs})
 }
 if(complete&&!final)return yield* refused('Exact final native Task reply absent')
 return {prior,final}
},Effect.catchDefect(()=>Effect.fail(refused('Native Tool transcript acquisition failed'))))

/**
 * For a repair, all earlier prompt and native turn receipts are a closed prefix of
 * the same Session, not additional inputs eligible for promotion. Recovery step
 * counters restart at 1 after each new queued prompt; attempts are partitioned
 * by the exact retained receipt identifiers, never by an ambiguous step number.
 */
type TaskRoundScope={sessionID:string;promptID:string;prompt:string;model:Model.Ref;history:TaskRoundHistory;admittedSeq?:number}
const readTaskRoundCustody=Effect.fnUntraced(function*(db:Database.Interface['db'],x:TaskRoundScope,admissionCommit:boolean){
 if(!x.history.length||x.history.length>99)return yield* refused('Exact Task repair history required')
 const sid=SessionSchema.ID.make(x.sessionID)
 const inputs=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.session_id,sid)).orderBy(asc(SessionInputTable.admitted_seq)).limit(x.history.length+2).all().pipe(Effect.orDie)
 const messages=yield* db.select().from(SessionMessageTable).where(eq(SessionMessageTable.session_id,sid)).orderBy(asc(SessionMessageTable.seq)).all().pipe(Effect.orDie)
 const attempts=yield* db.select().from(SessionExecutionAttemptTable).where(and(eq(SessionExecutionAttemptTable.session_id,sid),isNotNull(SessionExecutionAttemptTable.dispatched_at))).all().pipe(Effect.orDie)
 if(inputs.length!==x.history.length&&inputs.length!==x.history.length+1||new Set([...x.history.map(h=>h.receipt.promptID),x.promptID]).size!==x.history.length+1)return yield* refused('Exact Task generation input history differs')
 const used=new Set<string>()
 let offset=0,priorSeq=-1
 for(const [i,h] of x.history.entries()){
  const r=h.receipt,q=inputs[i]
  if(!q||q.id!==r.promptID||q.admitted_seq!==r.admittedSeq||q.promoted_seq!==r.promotedSeq||q.admitted_seq<=priorSeq||!r.continuations?.length)return yield* refused('Exact prior Task round missing')
  const prev={sessionID:x.sessionID,promptID:r.promptID,prompt:h.prompt,admittedSeq:r.admittedSeq,model:x.model},count=r.continuations.length+2
  const roundMessages=messages.slice(offset,offset+count),promotedAt=yield* proveTaskPromoted(db,prev,q,roundMessages)
  const ids=[...r.continuations.map(c=>c.executionAttemptID),r.executionAttemptID]
  const roundAttempts=ids.map(id=>attempts.find(a=>a.id===id))
  if(new Set(ids).size!==ids.length||ids.some(id=>used.has(id))||roundAttempts.some(a=>!a))return yield* refused('Exact prior Task attempt identity differs')
  const proof=yield* proveTaskLocalTranscript(db,prev,q,roundMessages,roundAttempts.filter((a):a is TaskAttemptRow=>a!==undefined),true,{promotedAt,nextAdmittedSeq:inputs[i+1]?.admitted_seq})
  if(!proof.final||!equal({...proof.final,continuations:proof.prior},r))return yield* refused('Exact prior Task turn receipt changed')
  for(const id of ids)used.add(id)
  const end=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(r.stepEndedEventID))).get().pipe(Effect.orDie)
  if(!end||end.aggregate_id!==sid||end.seq<=q.promoted_seq!)return yield* refused('Exact prior Task terminal sequence missing')
  priorSeq=end.seq;offset+=count
 }
 const q=inputs[x.history.length],roundMessages=messages.slice(offset),roundAttempts=attempts.filter(a=>!used.has(a.id)).sort((a,b)=>a.step-b.step)
 if(!q){
  if(admissionCommit||x.admittedSeq!==undefined||roundMessages.length||roundAttempts.length)return yield* refused('Task repair has unaccounted execution before admission')
  return {q, messages:roundMessages, attempts:roundAttempts}
 }
 if(q.id!==x.promptID||q.admitted_seq<=priorSeq||x.admittedSeq!==undefined&&x.admittedSeq!==q.admitted_seq)return yield* refused('Exact active Task repair input differs')
 const active={...x,admittedSeq:q.admitted_seq}
 if(q.promoted_seq===null){
  yield* proveTaskAdmitted(db,active,q,admissionCommit)
  if(roundMessages.length||roundAttempts.length)return yield* refused('Unpromoted Task repair has unaccounted execution')
  return {q,messages:roundMessages,attempts:roundAttempts}
 }
 if(admissionCommit)return yield* refused('Task admission commit cannot inspect a promoted input')
 const promotedAt=yield* proveTaskPromoted(db,active,q,roundMessages)
 if(roundMessages.slice(1).some(m=>m.type!=='assistant'))return yield* refused('Unexpected additional Task repair message')
 if(roundAttempts.some(a=>a.dispatched_at===null||a.dispatched_at<promotedAt))return yield* refused('Task repair dispatch predates active promotion')
 return {q,messages:roundMessages,attempts:roundAttempts,promotedAt}
},Effect.catchDefect(()=>Effect.fail(refused('Task repair history acquisition failed'))))

export const taskRoundCustody=(db:Database.Interface['db'],x:TaskRoundScope)=>readTaskRoundCustody(db,x,false)
/** For the host's private PromptAdmitted beforeCommit callback only; not a durable queue proof. */
export const taskRoundAdmissionCommit=(db:Database.Interface['db'],x:TaskRoundScope)=>readTaskRoundCustody(db,x,true)

export const taskLocalTranscript=Effect.fnUntraced(function*(db:Database.Interface['db'],x:FirstTaskInput,complete:boolean){
 if(x.history?.length){
  const w=yield* taskRoundCustody(db,{...x,history:x.history})
  if(!w.q||w.promotedAt===undefined)return yield* refused('Exact active promoted Task repair input missing')
  return yield* proveTaskLocalTranscript(db,x,w.q,w.messages,w.attempts,complete,{promotedAt:w.promotedAt})
 }
 const {q,messages}=yield* taskPromotedInput(db,x,true)
 const attempts=yield* db.select().from(SessionExecutionAttemptTable).where(and(eq(SessionExecutionAttemptTable.session_id,SessionSchema.ID.make(x.sessionID)),isNotNull(SessionExecutionAttemptTable.dispatched_at))).orderBy(asc(SessionExecutionAttemptTable.step)).all().pipe(Effect.orDie)
 return yield* proveTaskLocalTranscript(db,x,q,messages,attempts,complete)
},Effect.catchDefect(()=>Effect.fail(refused('Native Tool transcript acquisition failed'))))

export const taskLocalTurnProof=Effect.fnUntraced(function*(db:Database.Interface['db'],x:FirstTaskInput){const p=yield* taskLocalTranscript(db,x,true);if(!p.final||!p.prior.length)return yield* refused('Exact native Tool turn missing');return {...p.final,continuations:p.prior} satisfies typeof Board.NativeTaskTurnProof.Type})

/** Historical native Task Lucy finish. A projected receipt alone never proves execution or authorizes grade. */
export const taskReviewNativeProof=Effect.fnUntraced(function*(db:Database.Interface['db'],receiptID:string){
 const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v),'utf8').digest('hex')
 const row=(id:string)=>db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(id))).get().pipe(Effect.orDie)
 const versioned=(d:{type:string;durable?:{version:number}})=>EventV2.versionedType(d.type,d.durable!.version)
 const received=yield* row(receiptID)
 if(!received||received.type!==versioned(MaestroEvent.Review.TaskReceived))return yield* refused('Exact Task review receipt missing')
 const receipt=Schema.decodeUnknownSync(MaestroEvent.Review.TaskReceived.data)(received.data),o=receipt.taskOrigin,sid=SessionSchema.ID.make(o.reviewerSessionID),promptID=SessionMessage.ID.make(o.promptID)
 if(received.aggregate_id!==receipt.sessionID||receipt.stage!=='code'||receipt.reviewerID!=='lucy'||!receipt.hostRound||!receipt.routingDigest||!receipt.catalogDigest||!receipt.items||taskReviewReceiptID({sessionID:receipt.sessionID,validationRecordID:receipt.validationRecordID,workCardHash:receipt.workCardHash,reviewPolicyHash:receipt.reviewPolicyHash,...o.task,artifactRef:o.candidateRef,baseSHA:receipt.artifact.baseSHA,tree:receipt.artifact.headSHA,sha256:receipt.artifact.sha256,reviewerSessionID:o.reviewerSessionID,model:o.model,reviewSettings:o.reviewSettings})!==receiptID)return yield* refused('Exact Task review identity differs')
 const reservationID='evt_board_review_session_'+digest(sid),turnID='evt_board_review_turn_'+digest([sid,promptID]),rr=yield* row(reservationID),tr=yield* row(turnID)
 if(!rr||!tr||rr.aggregate_id!==sid||tr.aggregate_id!==sid||rr.type!==versioned(MaestroEvent.Review.BoardSessionReserved)||tr.type!==versioned(MaestroEvent.Review.BoardTurnAuthorized)||rr.seq>=tr.seq)return yield* refused('Exact Task Lucy authorization missing')
 const r=Schema.decodeUnknownSync(MaestroEvent.Review.BoardSessionReserved.data)(rr.data),t=Schema.decodeUnknownSync(MaestroEvent.Review.BoardTurnAuthorized.data)(tr.data)
 if(r.sessionID!==sid||r.leadSessionID!==sid||r.parentSessionID!==receipt.sessionID||r.authoritySessionID!==receipt.sessionID||r.projectID!==receipt.projectID||r.boardProjectID!==o.boardProjectID||r.issueID!==o.issueID||r.validationRecordID!==receipt.validationRecordID||r.dispatchEventID!==o.dispatchEventID||r.candidateRef!==o.candidateRef||r.stage!=='code'||!equal(r.task,o.task)||!equal(r.model,o.model)||t.reservationID!==reservationID||t.sessionID!==sid||t.promptID!==promptID||!t.finish||promptID!=='msg_lucy_review_'+createHash('sha256').update(sid+'\0'+t.turnKey,'utf8').digest('hex'))return yield* refused('Task review finish authorization differs')
 const q=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id,promptID)).get().pipe(Effect.orDie),encoded=Schema.encodeSync(Prompt)(t.prompt)
 if(!q||q.session_id!==sid||q.promoted_seq===null||q.promoted_seq<=q.admitted_seq||tr.seq>=q.admitted_seq||q.delivery!=='queue'||q.wake_requested||q.prompt_context!==null||!equal(q.prompt,encoded))return yield* refused('Exact Task Lucy promoted input absent')
 const rows=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.aggregate_id,sid)).orderBy(asc(EventV2.EventTable.seq)).all().pipe(Effect.orDie)
 const bySeq=new Map(rows.map(e=>[e.seq,e])),a=bySeq.get(q.admitted_seq),p=bySeq.get(q.promoted_seq)
 if(!a||a.type!==versioned(SessionEvent.PromptAdmitted)||!p||p.type!==versioned(SessionEvent.Prompted))return yield* refused('Task Lucy durable input missing')
 for(const ev of [Schema.decodeUnknownSync(SessionEvent.PromptAdmitted.data)(a.data),Schema.decodeUnknownSync(SessionEvent.Prompted.data)(p.data)])if(ev.sessionID!==sid||ev.messageID!==promptID||ev.delivery!=='queue'||ev.promptContext!==undefined||!equal(Schema.encodeSync(Prompt)(ev.prompt),encoded))return yield* refused('Task Lucy durable input differs')
 const messages=yield* db.select().from(SessionMessageTable).where(eq(SessionMessageTable.session_id,sid)).orderBy(asc(SessionMessageTable.seq)).all().pipe(Effect.orDie),pi=messages.findIndex(m=>m.id===promptID&&m.type==='user'&&m.seq===q.promoted_seq)
 if(pi<0)return yield* refused('Task Lucy prompted projection absent')
 const u=Schema.decodeUnknownSync(SessionMessage.User)({...messages[pi]!.data,id:promptID,type:'user'});if(u.promptContext!==undefined||!equal(Schema.encodeSync(Prompt)(Prompt.fromUserMessage(u)),encoded))return yield* refused('Task Lucy prompted projection differs')
 const after=messages.slice(pi+1),boundary=after.findIndex(m=>m.type==='user'),within=boundary<0?after:after.slice(0,boundary),callRow=within.find(m=>m.id===o.assistantMessageID&&m.type==='assistant'),last=within.at(-1)
 if(!callRow||!last||last.type!=='assistant'||last.id===callRow.id)return yield* refused('Task Lucy final reply missing')
 const assistant=Schema.decodeUnknownSync(SessionMessage.Assistant)({...callRow.data,id:callRow.id,type:'assistant'}),final=Schema.decodeUnknownSync(SessionMessage.Assistant)({...last.data,id:last.id,type:'assistant'})
 if([assistant,final].some(m=>m.agent!=='lucy'||!m.time.completed||m.error||!equal(m.model,o.model))||assistant.finish!=='tool-calls'||final.finish!=='stop'||final.content.some(v=>v.type==='tool'))return yield* refused('Task Lucy exact successful finish absent')
 const part=assistant.content.find(v=>v.type==='tool'&&v.id===o.toolCallID),structured={schema:'maestro-review-result-v1',reviewReceiptID:receiptID,childSessionID:sid,verdict:receipt.verdict,findings:receipt.findings,routingDigest:receipt.routingDigest,catalogDigest:receipt.catalogDigest,items:receipt.items}
 if(!part||part.type!=='tool'||part.name!=='maestro_record_review'||part.state.status!=='completed'||part.provider?.executed||!equal(part.state.structured,structured))return yield* refused('Task Lucy exact completed record tool absent')
 const matching=(d:{type:string;durable?:{version:number}},assistant?:string,call?:string)=>rows.filter(e=>e.type===versioned(d)&&(assistant===undefined||(e.data as {assistantMessageID?:string}).assistantMessageID===assistant)&&(call===undefined||(e.data as {callID?:string}).callID===call))
 const step=(m:SessionMessage.Assistant)=>Effect.gen(function*(){
  const start=matching(SessionEvent.Step.Started,m.id),end=matching(SessionEvent.Step.Ended,m.id)
  if(start.length!==1||end.length!==1||matching(SessionEvent.Step.Failed,m.id).length||start[0]!.seq<=q.promoted_seq!||end[0]!.seq<=start[0]!.seq)return yield* refused('Task Lucy provider accounting missing')
  const x=Schema.decodeUnknownSync(SessionEvent.Step.Started.data)(start[0]!.data),y=Schema.decodeUnknownSync(SessionEvent.Step.Ended.data)(end[0]!.data)
  if(x.sessionID!==sid||x.assistantMessageID!==m.id||x.agent!=='lucy'||!equal(x.model,o.model)||y.sessionID!==sid||y.assistantMessageID!==m.id||y.finish!==m.finish)return yield* refused('Task Lucy provider accounting differs')
  return {start:start[0]!,end:end[0]!}
 })
 const first=yield* step(assistant),finished=yield* step(final),called=matching(SessionEvent.Tool.Called,assistant.id,part.id),success=matching(SessionEvent.Tool.Success,assistant.id,part.id)
 if(called.length!==1||success.length!==1||matching(SessionEvent.Tool.Failed,assistant.id,part.id).length||called[0]!.seq<=first.start.seq||success[0]!.seq<=called[0]!.seq||success[0]!.seq>=first.end.seq||finished.start.seq<=first.end.seq)return yield* refused('Task Lucy native tool accounting differs')
 const call=Schema.decodeUnknownSync(SessionEvent.Tool.Called.data)(called[0]!.data),done=Schema.decodeUnknownSync(SessionEvent.Tool.Success.data)(success[0]!.data)
 if(call.sessionID!==sid||call.assistantMessageID!==assistant.id||call.callID!==part.id||call.tool!==part.name||call.provider.executed||!equal(call.input,part.state.input)||done.sessionID!==sid||done.assistantMessageID!==assistant.id||done.callID!==part.id||done.provider.executed||!equal(done.structured,structured)||!equal(done.content,part.state.content)||!equal(done.outputPaths??[],part.state.outputPaths??[])||!equal(done.result,part.state.result))return yield* refused('Task Lucy native tool receipt differs')
 for(const text of final.content){
  if(text.type==='tool')return yield* refused('Unexpected final Lucy tool')
  const def=text.type==='text'?SessionEvent.Text.Ended:SessionEvent.Reasoning.Ended,key=text.type==='text'?'textID':'reasoningID',m=matching(def,final.id).filter(e=>(e.data as Record<string,unknown>)[key]===text.id)
  if(m.length!==1||m[0]!.seq<=finished.start.seq||m[0]!.seq>=finished.end.seq)return yield* refused('Task Lucy final text evidence missing')
  const value=text.type==='text'?Schema.decodeUnknownSync(SessionEvent.Text.Ended.data)(m[0]!.data):Schema.decodeUnknownSync(SessionEvent.Reasoning.Ended.data)(m[0]!.data)
  if(value.sessionID!==sid||value.assistantMessageID!==final.id||value.text!==text.text)return yield* refused('Task Lucy final text differs')
 }
 const attempts=yield* db.select().from(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.session_id,sid)).all().pipe(Effect.orDie),dispatched=attempts.filter(v=>v.dispatched_at!==null),tools=yield* db.select().from(SessionExecutionToolTable).where(and(eq(SessionExecutionToolTable.assistant_message_id,assistant.id),eq(SessionExecutionToolTable.call_id,part.id))).all().pipe(Effect.orDie),tool=tools[0],attempt=tool?dispatched.find(v=>v.id===tool.attempt_id):undefined
 if(dispatched.length!==matching(SessionEvent.Step.Started).length||dispatched.length!==matching(SessionEvent.Step.Ended).length||matching(SessionEvent.Step.Failed).length||attempts.some(v=>v.phase==='held'||v.phase==='dispatching')||dispatched.some(v=>v.phase!=='settled'||v.reason!==null||v.terminal||v.finished_at===null)||tools.length!==1||!tool||!attempt||tool.name!==part.name||tool.executor!=='orchestra'||tool.source!=='runtime'||tool.outcome!=='succeeded')return yield* refused('Task Lucy actual settled provider/tool attempt missing')
 return {promptID,admittedSeq:q.admitted_seq,promotedSeq:q.promoted_seq!,assistantMessageID:assistant.id,toolCallID:part.id,stepStartedEventID:first.start.id,stepEndedEventID:first.end.id,calledEventID:called[0]!.id,successEventID:success[0]!.id,executionAttemptID:attempt.id,finalReplyID:final.id,finalStepStartedEventID:finished.start.id,finalStepEndedEventID:finished.end.id}
},Effect.catchDefect(()=>Effect.fail(refused('Task Lucy native finish acquisition failed'))))

export type TaskBlockedReviewScope={authoritySessionID:string;projectID:string;boardProjectID:string;issueID:string;validationRecordID:string;candidateEventID:string;candidateRef:string;taskID:string;mandateID:string;definitionHash:string;reviewerSessionID:string;model:Model.Ref}

export const taskReviewBlockedNativeProof=Effect.fnUntraced(function*(db:Database.Interface['db'],x:TaskBlockedReviewScope){
 const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v),'utf8').digest('hex')
 const row=(id:string)=>db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(id))).get().pipe(Effect.orDie)
 const versioned=(d:{type:string;durable?:{version:number}})=>EventV2.versionedType(d.type,d.durable!.version)
 const sid=SessionSchema.ID.make(x.reviewerSessionID),promptID=SessionMessage.ID.make('msg_lucy_review_'+createHash('sha256').update(sid+'\0finish','utf8').digest('hex'))
 const receipt=yield* db.select({id:EventV2.EventTable.id}).from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,x.authoritySessionID),eq(EventV2.EventTable.type,versioned(MaestroEvent.Review.TaskReceived)),sql`json_extract(${EventV2.EventTable.data},'$.taskOrigin.task.candidateEventID')=${x.candidateEventID}`)).limit(1).get().pipe(Effect.orDie)
 if(receipt)return yield* refused('Blocked Task review conflicts with native verdict receipt')
 const reservationID='evt_board_review_session_'+hash(sid),turnID='evt_board_review_turn_'+hash([sid,promptID]),rr=yield* row(reservationID),tr=yield* row(turnID)
 if(!rr||!tr||rr.aggregate_id!==sid||tr.aggregate_id!==sid||rr.type!==versioned(MaestroEvent.Review.BoardSessionReserved)||tr.type!==versioned(MaestroEvent.Review.BoardTurnAuthorized)||rr.seq>=tr.seq)return yield* refused('Exact blocked Task Lucy finish authority missing')
 const r=Schema.decodeUnknownSync(MaestroEvent.Review.BoardSessionReserved.data)(rr.data),t=Schema.decodeUnknownSync(MaestroEvent.Review.BoardTurnAuthorized.data)(tr.data)
 if(!equal(r,{sessionID:sid,leadSessionID:sid,parentSessionID:x.authoritySessionID,authoritySessionID:x.authoritySessionID,projectID:x.projectID,boardProjectID:x.boardProjectID,issueID:x.issueID,dispatchEventID:x.candidateEventID,validationRecordID:x.validationRecordID,candidateRef:x.candidateRef,stage:'code',model:x.model,task:{taskID:x.taskID,mandateID:x.mandateID,definitionHash:x.definitionHash,candidateEventID:x.candidateEventID}})||sid!==taskReviewSessionID(x.candidateEventID,x.model)||t.reservationID!==reservationID||t.sessionID!==sid||t.promptID!==promptID||!t.finish||t.turnKey!=='finish')return yield* refused('Exact blocked Task Lucy finish scope differs')
 const q=yield* db.select().from(SessionInputTable).where(eq(SessionInputTable.id,promptID)).get().pipe(Effect.orDie),encoded=Schema.encodeSync(Prompt)(t.prompt)
 if(!q||q.session_id!==sid||q.promoted_seq===null||q.promoted_seq<=q.admitted_seq||tr.seq>=q.admitted_seq||q.delivery!=='queue'||q.wake_requested||q.prompt_context!==null||!equal(q.prompt,encoded))return yield* refused('Exact blocked Task Lucy input absent')
 const rows=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.aggregate_id,sid)).orderBy(asc(EventV2.EventTable.seq)).all().pipe(Effect.orDie)
 const bySeq=new Map(rows.map(e=>[e.seq,e])),a=bySeq.get(q.admitted_seq),p=bySeq.get(q.promoted_seq)
 if(!a||a.type!==versioned(SessionEvent.PromptAdmitted)||!p||p.type!==versioned(SessionEvent.Prompted))return yield* refused('Blocked Task Lucy durable input missing')
 for(const ev of [Schema.decodeUnknownSync(SessionEvent.PromptAdmitted.data)(a.data),Schema.decodeUnknownSync(SessionEvent.Prompted.data)(p.data)])if(ev.sessionID!==sid||ev.messageID!==promptID||ev.delivery!=='queue'||ev.promptContext!==undefined||!equal(Schema.encodeSync(Prompt)(ev.prompt),encoded))return yield* refused('Blocked Task Lucy durable input differs')
 const messages=yield* db.select().from(SessionMessageTable).where(eq(SessionMessageTable.session_id,sid)).orderBy(asc(SessionMessageTable.seq)).all().pipe(Effect.orDie)
 const pi=messages.findIndex(m=>m.id===promptID&&m.type==='user'&&m.seq===q.promoted_seq)
 if(pi<0||messages.length!==pi+2||messages[pi+1]!.type!=='assistant')return yield* refused('Exact final blocked Task Lucy no-tool reply required')
 const u=Schema.decodeUnknownSync(SessionMessage.User)({...messages[pi]!.data,id:promptID,type:'user'})
 if(u.promptContext!==undefined||!equal(Schema.encodeSync(Prompt)(Prompt.fromUserMessage(u)),encoded))return yield* refused('Blocked Task Lucy promoted projection differs')
 const final=Schema.decodeUnknownSync(SessionMessage.Assistant)({...messages[pi+1]!.data,id:messages[pi+1]!.id,type:'assistant'})
 if(final.agent!=='lucy'||!equal(final.model,x.model)||!final.time.completed||final.error||final.finish!=='stop'||!final.content.some(v=>v.type==='text')||final.content.some(v=>v.type==='tool'))return yield* refused('Exact completed blocked Task Lucy reply absent')
 const matching=(def:{type:string;durable?:{version:number}},assistant?:string)=>rows.filter(e=>e.type===versioned(def)&&(assistant===undefined||(e.data as {assistantMessageID?:string}).assistantMessageID===assistant))
 const starts=matching(SessionEvent.Step.Started,final.id),ends=matching(SessionEvent.Step.Ended,final.id)
 if(starts.length!==1||ends.length!==1||matching(SessionEvent.Step.Failed,final.id).length||starts[0]!.seq<=q.promoted_seq||ends[0]!.seq<=starts[0]!.seq||matching(SessionEvent.Tool.Called,final.id).length||matching(SessionEvent.Tool.Success,final.id).length||matching(SessionEvent.Tool.Failed,final.id).length)return yield* refused('Blocked Task Lucy native accounting differs')
 const started=Schema.decodeUnknownSync(SessionEvent.Step.Started.data)(starts[0]!.data),ended=Schema.decodeUnknownSync(SessionEvent.Step.Ended.data)(ends[0]!.data)
 if(started.sessionID!==sid||started.assistantMessageID!==final.id||started.agent!=='lucy'||!equal(started.model,x.model)||ended.sessionID!==sid||ended.assistantMessageID!==final.id||ended.finish!=='stop')return yield* refused('Blocked Task Lucy native accounting identity differs')
 const actualText=matching(SessionEvent.Text.Ended,final.id),actualReasoning=matching(SessionEvent.Reasoning.Ended,final.id)
 if(actualText.length!==final.content.filter(v=>v.type==='text').length||actualReasoning.length!==final.content.filter(v=>v.type==='reasoning').length)return yield* refused('Blocked Task Lucy native text count differs')
 for(const part of final.content){
  if(part.type==='tool')return yield* refused('Unexpected blocked Task Lucy tool')
  const text=part.type==='text',key=text?'textID':'reasoningID',m=(text?actualText:actualReasoning).filter(e=>(e.data as Record<string,unknown>)[key]===part.id)
  if(m.length!==1||m[0]!.seq<=starts[0]!.seq||m[0]!.seq>=ends[0]!.seq)return yield* refused('Blocked Task Lucy native text evidence missing')
  const value=text?Schema.decodeUnknownSync(SessionEvent.Text.Ended.data)(m[0]!.data):Schema.decodeUnknownSync(SessionEvent.Reasoning.Ended.data)(m[0]!.data)
  if(value.sessionID!==sid||value.assistantMessageID!==final.id||value.text!==part.text)return yield* refused('Blocked Task Lucy native text differs')
 }
 const state=yield* db.select().from(SessionExecutionStateTable).where(eq(SessionExecutionStateTable.session_id,sid)).get().pipe(Effect.orDie)
 const attempts=yield* db.select().from(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.session_id,sid)).all().pipe(Effect.orDie)
 const dispatched=attempts.filter(v=>v.dispatched_at!==null),last=dispatched.find(v=>v.id===state?.attempt_id)
 if(!state||state.next_step!==null||state.next_terminal||!last||last.phase!=='settled'||last.reason!==null||last.terminal||last.dispatched_at===null||last.finished_at===null||dispatched.length!==matching(SessionEvent.Step.Started).length||dispatched.length!==matching(SessionEvent.Step.Ended).length||matching(SessionEvent.Step.Failed).length||attempts.some(v=>v.phase!=='settled'||v.reason!==null||v.finished_at===null)||dispatched.some(v=>v.terminal||v.id!==last.id&&(v.finished_at??Infinity)>last.started_at)||last.dispatched_at>DateTime.toEpochMillis(started.timestamp)||last.finished_at<DateTime.toEpochMillis(ended.timestamp))return yield* refused('Exact blocked Task Lucy settled dispatch proof differs')
 const tool=yield* db.select({id:SessionExecutionToolTable.call_id}).from(SessionExecutionToolTable).where(eq(SessionExecutionToolTable.attempt_id,last.id)).limit(1).get().pipe(Effect.orDie)
 if(tool)return yield* refused('Blocked Task Lucy finish contains native tool activity')
 // Host prompt is durably authorized; only its exact nonempty blocker facts may be recorded as blocked, never verdict.
 const marker='Host check facts (embed these checks and blockers verbatim; host authority, not model text):\n',brief=t.prompt.text,n=brief.indexOf(marker)
 if(n<0||brief.indexOf(marker,n+marker.length)>=0)return yield* refused('Exact blocked Task host facts absent')
 const facts=JSON.parse(brief.slice(n+marker.length).split('\n')[0]!),reply=final.content.flatMap(v=>v.type==='text'?[v.text]:[]).join('\n')
 if(reply.split('~~~review-result').length>1)return yield* refused('Unexpected blocked review alternate fence')
 if(reply.split('```review-result').length!==2)return yield* refused('Exact single blocked review card required')
 const block=/```review-result[ \t]*\r?\n([\s\S]*?)\r?\n```/.exec(reply)?.[1]
 if(!block)return yield* refused('Malformed blocked review card')
 const card=JSON.parse(block)
 if(!facts||typeof facts!=='object'||!Array.isArray(facts.checks)||!Array.isArray(facts.blockers)||!facts.blockers.length||!card||typeof card!=='object'||card.outcome!=='blocked'||Object.hasOwn(card,'verdict')||!equal(card.checks,facts.checks)||!equal(card.blockers,facts.blockers))return yield* refused('Blocked Task review differs from actual host facts or contains verdict')
 const proof=Schema.decodeUnknownSync(Board.NativeTaskReviewBlockedProof)({promptID,admittedSeq:q.admitted_seq,promotedSeq:q.promoted_seq,replyID:final.id,stepStartedEventID:starts[0]!.id,stepEndedEventID:ends[0]!.id,executionAttemptID:last.id,factsHash:hash({checks:facts.checks,blockers:facts.blockers}),replyHash:hash(final.content.map(v=>v.type==='tool'?null:{type:v.type,id:v.id,text:v.text})),blockers:facts.blockers})
 if(!equal(proof.blockers,facts.blockers))return yield* refused('Blocked Task host blocker schema differs')
 return proof
},Effect.catchDefect(()=>Effect.fail(refused('Blocked Task Lucy native finish acquisition failed'))))

/** A terminal native interrupted dispatch is an observed uncertainty, never a successful outcome. */
export const taskTurnHeldProof=Effect.fnUntraced(function*(db:Database.Interface['db'],x:FirstTaskInput){
 const w=x.history?.length?yield* taskRoundCustody(db,{...x,history:x.history}):undefined
 if(w&&(!w.q||w.promotedAt===undefined))return yield* refused('Exact active promoted Task repair input missing')
 const {q,messages}=w?.q?{q:w.q,messages:w.messages}:yield* taskPromotedInput(db,x)
 const attempts=w?.attempts??(yield* db.select().from(SessionExecutionAttemptTable).where(and(eq(SessionExecutionAttemptTable.session_id,SessionSchema.ID.make(x.sessionID)),isNotNull(SessionExecutionAttemptTable.dispatched_at))).limit(2).all().pipe(Effect.orDie))
 const completed=w?attempts.length-1:0,a=attempts[completed]
 if(completed<0||!w&&attempts.length!==1||!a||(a.phase!=='settled'&&a.phase!=='held')||a.terminal||a.step!==completed+1||a.dispatched_at===null||a.finished_at===null||!(a.reason==='failed'||a.reason==='interrupted'||a.reason==='provider-outcome-unknown'||a.reason==='tool-outcome-unknown'))return yield* refused('No exact interrupted Task dispatch evidence')
 if(messages.length<completed+1||messages.length>completed+2||messages.slice(1).some(m=>m.type!=='assistant'))return yield* refused('Unexpected Task interrupted transcript')
 // A repair may stop after settled local continuations. They are still exact
 // prior effects of this round, not a license to resend its promoted input.
 if(w&&completed>0){
  const before=attempts.slice(0,completed)
  yield* proveTaskLocalTranscript(db,x,q,messages.slice(0,completed+1),before,false,{promotedAt:w.promotedAt!})
  if(before.some(p=>p.finished_at===null||p.finished_at>a.dispatched_at!))return yield* refused('Interrupted Task repair overlaps settled continuation')
 }
 const interrupted=messages[completed+1]
 if(interrupted){const reply=Schema.decodeUnknownSync(SessionMessage.Assistant)({...interrupted.data,id:interrupted.id,type:'assistant'});if(reply.agent!=='backend'||reply.model.providerID!==x.model.providerID||reply.model.id!==x.model.id||reply.model.variant!==x.model.variant)return yield* refused('Interrupted Task transcript differs')}
 return {promptID:x.promptID,admittedSeq:q.admitted_seq,promotedSeq:q.promoted_seq!,executionAttemptID:a.id,attemptPhase:a.phase,nativeReason:a.reason} satisfies typeof Board.NativeTaskTurnHeldProof.Type
},Effect.catchDefect(()=>Effect.fail(refused('Interrupted Task evidence acquisition failed'))))

/** Shared Task authorization source proof, preserving direct compatibility and real owner campaign delegation. */
export const readTaskGrantSource=Effect.fnUntraced(function*(db:Database.Interface['db'],x:{authorizationID:string;authoritySessionID:string;origin:Schema.Schema.Type<typeof MaestroEvent.Dispatch.ReservedV4.data.fields.boardOrigin>;history:readonly ProjectJournalEntry[];prompt:string;model:Model.Ref}){
 const hash=(s:string)=>createHash('sha256').update(s,'utf8').digest('hex'),o=x.origin
 const row=yield* db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(x.authorizationID))).get().pipe(Effect.orDie)
 if(!row||row.aggregate_id!==x.authoritySessionID)return yield* refused('Exact Task authorization missing')
 if(row.type===EventV2.versionedType(MaestroEvent.Authorization.GrantedV2.type,2)){
  const a=Schema.decodeUnknownSync(MaestroEvent.Authorization.GrantedV2.data)(row.data)
  const acquisition=o.campaignID?taskCampaignAuthority(x.history,o.issueID,x.authoritySessionID,o.campaignID):undefined
  if(!acquisition||!equal(a.boardOrigin,o)||a.authority.kind!=='campaign-acquisition'||a.authority.campaignID!==o.campaignID||a.authority.scopeEventID!==acquisition.id||x.authorizationID!==taskDelegatedAuthorizationID(o.mandateID,acquisition.id)||a.sessionID!==x.authoritySessionID||a.validationRecordID!==o.validationRef||a.taskIntentHash!==hash('backend\0'+x.prompt+'\0'+x.model.providerID+'/'+x.model.id))return yield* refused('Delegated campaign Task authority is stale or outside acquired scope')
  return {...a,kind:'campaign-delegation' as const}
 }
 if(row.type!==EventV2.versionedType(MaestroEvent.Authorization.Granted.type,1))return yield* refused('Unsupported Task authorization source')
 const a=Schema.decodeUnknownSync(MaestroEvent.Authorization.Granted.data)(row.data)
 if(x.authorizationID!=='evt_maestro_authorization_'+hash(x.authoritySessionID+'\0'+o.validationRef+'\0'+a.approvalMessageID)||a.sessionID!==x.authoritySessionID||a.validationRecordID!==o.validationRef||a.taskIntentHash!==hash('backend\0'+x.prompt+'\0'+x.model.providerID+'/'+x.model.id))return yield* refused('Task compatibility authorization identity differs')
 const M=SessionMessageTable;const latest=yield* db.select({id:M.id,type:M.type}).from(M).where(and(eq(M.session_id,SessionSchema.ID.make(x.authoritySessionID)),inArray(M.type,['user','synthetic']))).orderBy(desc(M.seq)).limit(1).get().pipe(Effect.orDie)
 if(!latest||latest.type!=='user'||latest.id!==a.approvalMessageID||latest.id.startsWith('msg_board_frame_'))return yield* refused('Task direct approval is no longer current')
 const E=EventV2.EventTable,decisions=yield* db.select().from(E).where(and(eq(E.aggregate_id,x.authoritySessionID),eq(E.type,EventV2.versionedType(MaestroEvent.Approval.Decided.type,1)),sql`json_extract(${E.data},'$.approvalMessageID') = ${a.approvalMessageID}`)).limit(2).all().pipe(Effect.orDie)
 if(decisions.length!==1)return yield* refused('Exact current Task approval decision missing')
 const decision=Schema.decodeUnknownSync(MaestroEvent.Approval.Decided.data)(decisions[0]!.data),presentations=yield* db.select().from(E).where(and(eq(E.aggregate_id,x.authoritySessionID),eq(E.type,EventV2.versionedType(MaestroEvent.Approval.Presented.type,1)),sql`json_extract(${E.data},'$.id') = ${decision.presentationID}`)).limit(2).all().pipe(Effect.orDie)
 if(decision.outcome!=='APPROVED'||decision.sessionID!==x.authoritySessionID||decision.projectID!==a.projectID||decision.planRevisionID!==o.planRevisionID||decision.validationRecordID!==o.validationRef||presentations.length!==1)return yield* refused('Task approval decision differs')
 const presented=Schema.decodeUnknownSync(MaestroEvent.Approval.Presented.data)(presentations[0]!.data)
 if(presented.id!==decision.presentationID||presented.sessionID!==x.authoritySessionID||presented.projectID!==a.projectID||presented.planRevisionID!==o.planRevisionID||presented.validationRecordID!==o.validationRef||presented.taskHash!==decision.taskHash||presented.intent.subagentType!=='backend'||presented.intent.prompt!==x.prompt||presented.intent.model!==x.model.providerID+'/'+x.model.id)return yield* refused('Task approval presentation differs')
 return {...a,kind:'direct-approval' as const}
})

export function publicScopes(p:ProjectProjection){return {campaigns:[...p.campaigns.values()].map(c=>({campaignID:c.campaignID,title:c.title,authoritySessionID:c.authoritySessionID,memberWPIDs:c.memberWPIDs,acquiredWPIDs:c.acquiredWPIDs,activeWPIDs:c.acquiredWPIDs.filter(id=>p.claims.get(id)===c.campaignID),budgetUsd:c.budgetUsd,createdSeq:c.createdSeq})),sprints:[...p.sprints.values()].map(x=>({sprintID:x.sprintID,title:x.title,memberWPIDs:x.memberWPIDs,revision:x.revision}))}}

// The compact mandate badge describes legacy WP authority only. A retained
// Task graph uses its own verified Task receipts; this read flag is not a gate.
export function publicState(s:NativeState):Board.NativeReadState {if(s.column==='finished'&&!s.closureRef)throw new Error('Native closure receipt is missing');return {column:s.column,revision:s.revision,seat:seatForColumn(s.column)??null,decisionID:s.decisionID??null,planRef:s.planRef??null,candidateRef:s.candidateRef??null,planReviewRef:s.planReviewRef??null,backendRef:s.backendRef??null,reviewedRef:s.reviewedRef??null,integrationRef:s.integrationRef??null,closureRef:s.closureRef??null,mandateWaiting:!s.taskGraph&&executionColumn(s)&&!(s.column==='integration'&&s.wpChain)&&!activeMandate(s)}}

export function publicJournalEntry(row:{readonly id:string;readonly seq:number;readonly event:Board.NativeEventData}):Board.NativeJournalEntry{const e=row.event,a=e.action;return {id:row.id,seq:row.seq,revision:e.revision,occurredAt:e.occurredAt??null,actor:{kind:e.actor.kind,seat:e.actor.seat},kind:a.kind,taskID:isTaskAction(a)?a.taskID:null,from:e.from,to:e.to,outcome:a.kind==='result'?a.outcome:null,text:a.kind==='admission-clarified'?a.clarification:a.kind==='message'||a.kind==='decision-request'||a.kind==='decision-resolve'?a.text:(a.kind==='mandate-revoke'||a.kind==='task-revoke')?a.reason:a.kind==='result'?a.feedback??null:null,toSeat:a.kind==='message'?a.toSeat:null,receiptRef:a.kind==='admission-clarified'?a.priorReceiptID:a.kind==='wp-chain-close'?a.receiptRef:a.kind==='wp-chain-assessment'?a.receipt.turn.replyID:a.kind==='wp-chain-bind'?a.sessionID:a.kind==='wp-chain-queued'?a.promptID:a.kind==='wp-chain-ready'?a.proof.headSHA:a.kind==='task-accepted'?a.proof.commitSHA:(a.kind==='task-grade-recorded'||a.kind==='task-repair-prepared')?a.proof.anchor:a.kind==='task-review-blocked'?a.receipt.replyID:a.kind==='task-review-recorded'?a.reviewReceiptID:a.kind==='task-review-bind'?a.reviewerSessionID:a.kind==='task-candidate-recorded'?a.receipt.turnEventID:a.kind==='task-turn-held'?a.receipt.executionAttemptID:a.kind==='task-turn-recorded'?a.receipt.stepEndedEventID:a.kind==='task-placed'?a.placement.registrationID:a.kind==='task-authorize'?a.reservationID:a.kind==='task-queued'?a.promptID:a.kind==='result'||a.kind==='close'?a.receiptRef:null,candidateRef:a.kind==='wp-chain-ready'||a.kind==='wp-chain-bind'||a.kind==='wp-chain-queued'||a.kind==='wp-chain-assessment'||a.kind==='wp-chain-close'?a.chainRef:a.kind==='task-candidate-recorded'?a.receipt.tree:a.kind==='task-repair-prepared'?a.candidateEventID:a.kind==='result'||a.kind==='close'?a.candidateRef??null:null,questionID:a.kind==='decision-request'||a.kind==='decision-resolve'?a.questionID:null,decisionID:a.kind==='decision-resolve'?a.decisionID:null,...(a.kind==='wp-chain-assessment'?{assessmentVerdict:a.receipt.report.verdict}:{})}}

export const readStateAt = Effect.fnUntraced(function* (
  db: Database.Interface["db"],
  projectID: Board.ProjectID,
  issueID: Board.IssueID,
  seq: number,
) {
  const projectHistory=yield* readProjectJournalEntries(db,projectID,seq)
  if(projectHistory.length!==seq+1)return yield* Effect.die("Incomplete native journal prefix")
  const tail=projectHistory.at(-1)
  return {state:projectedProject(projectHistory).cards.get(issueID),event:tail?.kind==="card"?tail.event:undefined}

})

export function ownerWPPolicyPinMatches(p:ProjectProjection,issueID:Board.IssueID,pin:WPAcceptancePin|undefined){const value=ownerWPAcceptancePolicy(p,issueID);return equal(pin,value?makeWPAcceptancePin(value):undefined)}

export const activeOwnerWPPolicyPin=(p:ProjectProjection,issueID:Board.IssueID,pin:WPAcceptancePin|undefined)=>!!pin&&isOwnerWPPolicyRef(pin.policy.policyRef)&&ownerWPPolicyPinMatches(p,issueID,pin)

export type OwnerWPPolicyScope={coreProjectID:string;boardProjectID:string;issueID:string;authoritySessionID:string;dispatchEventID:string}

export const readOwnerWPPolicy=Effect.fnUntraced(function*(db:Database.Interface['db'],scope:OwnerWPPolicyScope){
 const projects=yield* db.select().from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id,CoreProject.ID.make(scope.coreProjectID))).limit(2).all().pipe(Effect.orDie),project=projects[0];if(!project||projects.length!==1||project.id!==scope.boardProjectID||project.status!=='active'||project.github_repo!==null||scope.coreProjectID===CoreProject.ID.global)return yield* refused('Exact selected WP policy project required')
 const issue=yield* db.select().from(BoardIssueTable).where(and(eq(BoardIssueTable.project_id,project.id),eq(BoardIssueTable.id,Board.IssueID.make(scope.issueID)))).get().pipe(Effect.orDie)
 const parent=yield* db.select().from(SessionTable).where(eq(SessionTable.id,SessionSchema.ID.make(scope.authoritySessionID))).get().pipe(Effect.orDie)
 if(!issue||!parent||parent.project_id!==project.repo_project_id||parent.parent_id!==null||parent.agent!=='maestro'||parent.time_archived!==null)return yield* refused('Exact WP policy Maestro scope required')
 const history=yield* readProjectJournalEntries(db,project.id),p=projectedProject(history),state=p.cards.get(issue.id),cards=cardJournalEntries(history),row=cards.find(r=>r.id===scope.dispatchEventID&&r.event.issueID===issue.id),adopt=cards.find(r=>r.event.issueID===issue.id&&r.event.action.kind==='adopt');
 if(!state||state.authoritySessionID!==parent.id||!adopt||adopt.event.actor.sessionID!==parent.id||!equal(adopt.event.actor.model,parent.model)||!row)return yield* refused('Exact WP policy authority/dispatch required')
 const prefix=history.filter(r=>r.seq<=row.seq),at=projectedProject(prefix).cards.get(issue.id),archie=at?.bindings.archie;
 if(!at||at.authoritySessionID!==parent.id||!archie||!isPlanningSession(archie)||!planningDispatches(cardJournalEntries(prefix),issue.id,archie).some(d=>d.eventID===row.id))return yield* refused('Exact WP policy planning origin required')
 return ownerWPAcceptancePolicy(p,issue.id)
},Effect.catchDefect(()=>Effect.fail(refused('WP policy acquisition failed'))))

export const wpIntegrationChildPin=Effect.fnUntraced(function*(db:Database.Interface['db'],chainRef:string,parent:Pick<typeof SessionTable.$inferSelect,'id'|'project_id'|'directory'|'workspace_id'>){
 const rows=yield* db.select().from(SessionTable).where(and(eq(SessionTable.parent_id,parent.id),sql`substr(${SessionTable.id},1,length('ses_board_wp_integrate_')) = 'ses_board_wp_integrate_'`)).all().pipe(Effect.orDie)
 const matching:{row:typeof SessionTable.$inferSelect;model:Model.Ref}[]=[]
 for(const row of rows){
  if(!isWPIntegrationSession(row.id))return yield* refused('General protected session identity malformed')
  const model=Schema.decodeUnknownOption(Model.Ref)(row.model)
  if(Option.isNone(model))return yield* refused('General protected session model malformed')
  if(wpIntegrationSessionID(chainRef,model.value)!==row.id)continue
  if(row.project_id!==parent.project_id||row.directory!==parent.directory||row.workspace_id!==parent.workspace_id||row.agent!=='general'||row.time_archived!==null||row.revert!==null)return yield* refused('Exact prior General child custody changed')
  matching.push({row,model:model.value})
 }
 if(matching.length>1)return yield* refused('Exactly one General child per WP integration chain required')
 return matching[0]
})

export const verifyWPIntegrationModel=Effect.fnUntraced(function*(db:Database.Interface['db'],chainRef:string,parent:Pick<typeof SessionTable.$inferSelect,'id'|'project_id'|'directory'|'workspace_id'|'subagent_models'>,model:Model.Ref){
 const {SessionSubagentModels}=yield* Effect.promise(()=>import('../session/subagent-models'))
 const policy=yield* Effect.try({try:()=>SessionSubagentModels.fromStorage(parent.id,parent.subagent_models),catch:()=>refused('General model policy invalid')})
 if(!SessionSubagentModels.permits(policy?[policy]:[],model))return yield* refused('General model ceiling changed')
 const pin=yield* wpIntegrationChildPin(db,chainRef,parent)
 if(pin&&(!equal(pin.model,model)||pin.row.id!==wpIntegrationSessionID(chainRef,model)))return yield* refused('Exact existing General integration model is pinned')
 return pin
})

export const currentWPChain=Effect.fnUntraced(function*(db:Database.Interface['db'],scope:{boardProjectID:string;issueID:string;chainRef:string},allowIntegrationReceipt=false){
 const project=yield* db.select().from(BoardProjectTable).where(eq(BoardProjectTable.id,Board.ProjectID.make(scope.boardProjectID))).get().pipe(Effect.orDie),issue=yield* db.select().from(BoardIssueTable).where(and(eq(BoardIssueTable.id,Board.IssueID.make(scope.issueID)),eq(BoardIssueTable.project_id,Board.ProjectID.make(scope.boardProjectID)))).get().pipe(Effect.orDie);
 if(!project||!issue||project.status!=='active'||project.github_repo!==null||!project.repo_project_id||project.budget_usd!==null||issue.paused||issue.hold_before_merge||['intake','queue','shipped','cut'].includes(issue.stage))return yield* refused('WP integration project or resource gate unavailable');
 const associations=yield* db.select({id:BoardProjectTable.id}).from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id,project.repo_project_id)).limit(2).all().pipe(Effect.orDie);if(associations.length!==1||associations[0]!.id!==project.id)return yield* refused('WP integration association changed');
 const history=yield* readProjectJournalEntries(db,project.id),projection=projectedProject(history),state=projection.cards.get(issue.id),chain=state?.wpChain;if(!state||state.column!=='integration'||!chain||chain.chainRef!==scope.chainRef||state.candidateRef!==scope.chainRef||state.decisionID||(!allowIntegrationReceipt&&state.integrationRef)||state.mandate)return yield* refused('Exact current WP integration chain required');const p=chain.proof,campaignID=projection.claims.get(issue.id),campaign=campaignID?projection.campaigns.get(campaignID):undefined;
 if((campaignID??null)!==p.campaignID||(campaign&&(campaign.authoritySessionID!==state.authoritySessionID||campaign.budgetUsd!==null)))return yield* refused('WP integration campaign gate changed');
 const parent=yield* db.select().from(SessionTable).where(eq(SessionTable.id,SessionSchema.ID.make(state.authoritySessionID))).get().pipe(Effect.orDie),adoption=cardJournalEntries(history).find(r=>r.event.issueID===issue.id&&r.event.action.kind==='adopt');if(!parent||parent.parent_id!==null||parent.agent!=='maestro'||parent.time_archived!==null||parent.workspace_id!==null||parent.project_id!==project.repo_project_id||!parent.model||!adoption||adoption.event.actor.sessionID!==parent.id||!equal(adoption.event.actor.model,parent.model))return yield* refused('WP integration Maestro authority changed');
 const general=state.wpChainGeneral
if(general){
 const pin=yield* verifyWPIntegrationModel(db,chain.chainRef,parent,general.action.model)
 if(!pin||pin.row.id!==general.action.sessionID)return yield* refused('Exact bound General integration model pin missing')
}
 const question=yield* db.select().from(BoardQuestionTable).where(and(eq(BoardQuestionTable.project_id,project.id),eq(BoardQuestionTable.issue_id,issue.id),eq(BoardQuestionTable.status,'open'),eq(BoardQuestionTable.blocking,true))).get().pipe(Effect.orDie);if(question)return yield* refused('WP integration decision pending');for(const id of [state.resolvedDecisionID,state.policyDecisionID]){if(!id)continue;const d=yield* db.select().from(BoardDecisionTable).where(eq(BoardDecisionTable.id,id)).get().pipe(Effect.orDie);if(!d||d.project_id!==project.id||d.issue_id!==issue.id||d.overturned_by_id!==null||d.answered_by!=='owner')return yield* refused('WP integration decision superseded')}
 const deps=yield* db.select().from(BoardDependencyTable).where(eq(BoardDependencyTable.issue_id,issue.id)).all().pipe(Effect.orDie);for(const dep of deps){const upstream=yield* db.select().from(BoardIssueTable).where(eq(BoardIssueTable.id,dep.depends_on_id)).get().pipe(Effect.orDie);if(!upstream)return yield* refused('Required WP dependency missing');const ready=upstream.project_id===project.id?projection.cards.get(upstream.id):projectedProject(yield* readProjectJournalEntries(db,upstream.project_id)).cards.get(upstream.id);if(ready?.column!=='finished')return yield* refused('Required WP dependency not officially closed')}
 const chainRows=cardJournalEntries(history).filter(r=>r.event.issueID===issue.id&&r.event.action.kind==='wp-chain-ready'&&r.event.action.chainRef===chain.chainRef&&equal(r.event.action.proof,p));if(chainRows.length!==1||chainRows[0]!.event.revision!==chain.revision)return yield* refused('Exact WP chain checkpoint missing');const chainRow=chainRows[0]!;
 const row=(id:string)=>db.select().from(EventV2.EventTable).where(eq(EventV2.EventTable.id,EventV2.ID.make(id))).get().pipe(Effect.orDie),pr=yield* row(p.planRef),vr=yield* row(p.validationRef),rr=yield* row(p.planReviewRef);
 if(!pr||pr.aggregate_id!==parent.id||pr.type!==EventV2.versionedType(MaestroEvent.PlanRevision.RecordedV4.type,4)||!vr||vr.aggregate_id!==parent.id||vr.type!==EventV2.versionedType(MaestroEvent.Validation.RecordedV3.type,3)||!rr||rr.aggregate_id!==parent.id||rr.type!==EventV2.versionedType(MaestroEvent.Review.ReceivedV2.type,2))return yield* refused('Exact WP plan and approval missing');
 const plan=Schema.decodeUnknownSync(MaestroEvent.PlanRevision.RecordedV4.data)(pr.data),validation=Schema.decodeUnknownSync(MaestroEvent.Validation.RecordedV3.data)(vr.data),review=Schema.decodeUnknownSync(MaestroEvent.Review.ReceivedV2.data)(rr.data),d=plan.upstreamAttribution.dispatch;
 if(plan.id!==p.planRef||plan.sessionID!==parent.id||d.boardProjectID!==project.id||d.issueID!==issue.id||!plan.taskWorkflowBindings||plan.workflowBinding.publication.projectID!==parent.project_id||validation.sessionID!==parent.id||validation.projectID!==parent.project_id||validation.planRevisionID!==plan.id||validation.outcome!=='VALID'||validation.validatorVersion!=='board-plan-gate-v1'||validation.checks.map(c=>c.id).join(',')!==boardPlanGateCheckIDs('tasks-v3',plan.wpAcceptancePin)||!wpAcceptanceValidationMatches(plan,validation)||validation.checks.some(c=>c.status!=='PASS')||review.sessionID!==parent.id||review.projectID!==parent.project_id||review.stage!=='plan'||review.verdict!=='APPROVE'||review.reviewerID!=='lucy'||review.validationRecordID!==p.validationRef||review.workCardHash!==validation.workCardHash||review.artifact.workCardHash!==validation.workCardHash||review.rosterHash!==validation.rosterHash||review.grantHash!==validation.grantHash||review.reviewPolicyHash!==validation.reviewPolicyHash)return yield* refused('WP qualification changed')
 if(plan.taskWorkflowBindings&&!activeOwnerWPPolicyPin(projection,issue.id,plan.wpAcceptancePin))return yield* refused('Exact active owner WP acceptance policy revision required');
 const originID='evt_maestro_board_review_origin_'+createHash('sha256').update(JSON.stringify(p.planReviewRef),'utf8').digest('hex'),or=yield* row(originID);if(!or||or.aggregate_id!==parent.id||or.type!==EventV2.versionedType(MaestroEvent.Review.BoardOriginRecorded.type,1))return yield* refused('WP review origin missing');const origin=Schema.decodeUnknownSync(MaestroEvent.Review.BoardOriginRecorded.data)(or.data);if(origin.sessionID!==parent.id||origin.boardProjectID!==project.id||origin.issueID!==issue.id||origin.reviewReceiptID!==p.planReviewRef||origin.validationRecordID!==p.validationRef||origin.stage!=='plan'||origin.candidateRef!==plan.id)return yield* refused('WP review origin differs');
 const graph=taskGraphFromWorkCard(project.id,issue.id,p.validationRef,validation.workCard);if(!graph||!equal(graph,state.taskGraph)||graph.workCardHash!==validation.workCardHash)return yield* refused('Exact WP contract changed');
 const cr=yield* row(validation.contextRecordID);if(!cr||cr.aggregate_id!==parent.id||cr.type!==EventV2.versionedType(MaestroEvent.Context.RecordedV2.type,2))return yield* refused('WP context missing');const context=Schema.decodeUnknownSync(MaestroEvent.Context.RecordedV2.data)(cr.data);if(context.id!==validation.contextRecordID||context.mode!=='GROUNDED'||context.sessionID!==parent.id||context.projectID!==parent.project_id||context.directory!==parent.directory||context.planRevisionID!==plan.id||context.planRevisionHash!==plan.revisionHash||context.contextHash!==validation.contextHash||context.sourceIdentityHash!==plan.grounding?.sourceIdentityHash||context.changedPaths.length||context.headSHA!==p.baseSHA)return yield* refused('WP context changed');
 const relative=path.relative(p.sourceDirectory,context.directory);if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))return yield* refused('WP context source custody differs');
 const x=wpChainSkeleton(state,history,issue.id,campaignID??null,p.baseSHA,p.sourceDirectory,p.commonDirectory),{changedPaths,sha256,...skeleton}=p;if(!equal(x.skeleton,skeleton))return yield* refused('Exact WP chain changed');const leaf=state.taskRuns?.[p.acceptances.at(-1)!.taskID],leafDefinition=taskWorkflowBinding(plan,graph,p.acceptances.at(-1)!.taskID);
 if(!leaf||leaf.phase!=='accepted'||!leaf.sessionID||!leaf.placement||!leaf.gradeResult||!leaf.acceptance||leaf.acceptance.commitSHA!==p.headSHA||leaf.acceptance.tree!==p.tree||!taskAcceptanceValid(leaf.acceptance,leaf,parent.id,parent.project_id)||!sameWPWorkflowCoverage(plan.workflowBinding,leafDefinition))return yield* refused('Whole-WP deterministic controls differ from final Task');
 const artifactScope={proof:p,artifacts:x.artifacts,writePaths:plan.workflowBinding.writePaths};return {project,issue,parent,history,state,chain,chainRow,plan,validation,context,leaf,leafDefinition,artifactScope}
},Effect.catchDefect(()=>Effect.fail(refused('WP chain current acquisition failed'))))
