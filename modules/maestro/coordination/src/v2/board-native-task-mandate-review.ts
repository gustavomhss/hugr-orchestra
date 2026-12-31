import { ToolFailure } from "@orchestra/llm"
import {isDeepStrictEqual as same} from "node:util"

import {Effect,Exit,Option,Schema,Stream} from "effect"

import {SessionMessage} from "@orchestra/schema/session-message"

import {EventV2} from "@orchestra/core/event"

import {AgentV2} from "@orchestra/core/agent"

import {SessionExecution} from "@orchestra/core/session/execution"

import {BoardReviewSession} from "@orchestra/core/board/review-session"

import {MaestroPlanningTools} from "./tools/planning"

import {MaestroReviewTools} from "./tools/review"

import {MaestroReviewRecords} from "./tools/review-records"

import {BoardNativeReviewBlocked} from "./board-native-review-blocked"

import {BoardNative} from "@orchestra/core/board/native"

import {SessionV2,SessionInput,type SessionSubagentModels} from "@orchestra/core/session"

import type {Model} from "@orchestra/schema/model"

import {Board as BoardSchema,type Writer} from "@orchestra/schema/board"

import {GovernanceRecordsV2} from "./governance/records"

import { frozenFromBody, taskCandidateBody } from "./board-native-task-mandate-candidate"

import type { CandidateServices } from "./board-native-task-mandate-candidate"

import { grant } from "./board-native-task-mandate-grant"

import type { ReservationInput } from "./board-native-task-mandate-grant"

import { refuse, noResult, boardRefused } from "./board-native-task-mandate-context"



/** Independent Lucy lead, bound to the immutable Task candidate; no prompt or provider invocation here. */
export const prepareTaskReview=Effect.fn('BoardNativeTaskMandate.prepareTaskReview')(function*(s:CandidateServices&{sessions:Pick<SessionV2.Interface,'create'>;models:Pick<SessionSubagentModels.Interface,'assertChild'|'assert'>},input:ReservationInput&{reviewModel:Model.Ref}){
 const read=Effect.gen(function*(){
  const g=yield* grant(s,input,true),v=g.d.v,r=v.state.taskRuns?.[input.taskID]
  if(!r||!r.sessionID||!r.candidate||(r.phase!=='candidate-recorded'&&r.phase!=='review-bound'))return yield* refuse('Current frozen Task candidate required')
  const frozen=yield* frozenFromBody(s,yield* taskCandidateBody(s,input,g)),lead=SessionV2.ID.make(BoardNative.taskReviewSessionID(frozen.eventID,input.reviewModel))
  if(r.phase==='review-bound'&&(!r.review||r.review.candidateEventID!==frozen.eventID||r.review.reviewerSessionID!==lead||!same(r.review.model,input.reviewModel)))return yield* refuse('Task review binding already fixed')
  const task={taskID:input.taskID,mandateID:r.mandateID,definitionHash:r.definitionHash,candidateEventID:frozen.eventID}
  const action={kind:'task-review-bind' as const,taskID:input.taskID,expectedTaskRevision:r.phase==='review-bound'?r.reviewRevision!-1:r.revision,planRef:input.planRef,mandateID:r.mandateID,sessionID:SessionV2.ID.make(r.sessionID),candidateEventID:frozen.eventID,reviewerSessionID:lead,model:input.reviewModel}
  const scope={sessionID:lead,leadSessionID:lead,parentSessionID:v.parent.id,authoritySessionID:v.parent.id,projectID:v.parent.projectID,boardProjectID:v.project.id,issueID:v.issue.id,dispatchEventID:frozen.eventID,validationRecordID:v.validation.id,candidateRef:frozen.receipt.artifactRef,stage:'code' as const,model:input.reviewModel,task}
  return {g,v,r,frozen,lead,scope,action,commandID:BoardNative.taskRoundCommandID('task-review-bind',r)}
 })
 const first=yield* read
 yield* s.models.assertChild(first.v.parent.id,input.reviewModel).pipe(Effect.mapError(e=>refuse(String(e))))
 const guard=Effect.gen(function*(){const fresh=yield* read;if(!same(fresh.action,first.action)||!same(fresh.scope,first.scope)||!same(fresh.frozen,first.frozen))return yield* refuse('Task review scope changed');yield* s.models.assertChild(fresh.v.parent.id,input.reviewModel).pipe(Effect.mapError(e=>refuse(String(e))));return fresh})
 yield* BoardReviewSession.reserve(s.db,s.events,first.scope).pipe(Effect.mapError(e=>refuse(e.reason)))
 const child=yield* s.sessions.create({id:first.lead,parentID:first.v.parent.id,agent:AgentV2.ID.make('lucy'),model:input.reviewModel,location:first.v.parent.location},{inheritParentPlacement:true,beforeCommit:guard.pipe(Effect.asVoid,Effect.orDie)}).pipe(Effect.mapError(e=>refuse(String(e))))
 if(child.id!==first.lead||child.agent!=='lucy'||child.parentID!==first.v.parent.id||child.projectID!==first.v.parent.projectID||child.location.directory!==first.v.parent.location.directory||child.location.workspaceID!==first.v.parent.location.workspaceID||!same(child.model,input.reviewModel)||child.time.archived!==undefined)return yield* refuse('Cold Task reviewer identity changed')
 yield* s.models.assert(child.id,input.reviewModel).pipe(Effect.mapError(e=>refuse(String(e))))
 const current=yield* guard
 const state=yield* s.board.nativeCommandWithHost({project:current.v.project.key,number:current.v.issue.number,commandID:current.commandID,expectedRevision:current.v.state.revision,action:current.action},current.g.d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){const fresh=yield* guard;if(!same(req.action,fresh.action)||req.commandID!==fresh.commandID||!same(actor,fresh.g.d.writer))return yield* refuse('Task review binding changed');return fresh.action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
 if(state.taskRuns?.[input.taskID]?.phase!=='review-bound')return yield* refuse('Task review checkpoint missing')
 const rows=(yield* BoardNative.readJournalEntries(s.db,current.v.project.id)).filter(e=>e.event.issueID===current.v.issue.id&&e.event.commandID===current.commandID&&e.event.action.kind==='task-review-bind'&&same(e.event.action,current.action));if(rows.length!==1)return yield* refuse('Exact Task review binding missing')
 return {eventID:rows[0]!.id,reviewerSessionID:child.id,candidateEventID:current.frozen.eventID,model:input.reviewModel,status:'review-bound' as const}
})

// Carry the exact Task artifact through Lucy's existing governed fanout, never the WP's ambient worktree.
type TaskReviewServices=CandidateServices&{sessions:SessionV2.Interface;models:Pick<SessionSubagentModels.Interface,'assertChild'|'assert'>;review:Pick<ReturnType<typeof MaestroReviewTools.runtime>,'governed'>;reviewHost:{sessions:SessionV2.Interface;execution:SessionExecution.Interface}}

export const reviewTaskCandidate=Effect.fn('BoardNativeTaskMandate.reviewTaskCandidate')(function*(s:TaskReviewServices,input:ReservationInput&{reviewModel:Model.Ref},before?:Effect.Effect<void,ToolFailure>){
 if(before)yield* before
 const prepared=yield* prepareTaskReview(s,input)
 const load=Effect.gen(function*(){
  const c=yield* taskCandidateBody(s,input),{v,r,p,g}=c
  const frozen=yield* frozenFromBody(s,c)
  if(v.revision.revision!=='v4'||r.phase!=='review-bound'||!r.review||r.review.candidateEventID!==prepared.candidateEventID||r.review.reviewerSessionID!==prepared.reviewerSessionID||!same(r.review.model,input.reviewModel)||frozen.eventID!==prepared.candidateEventID)return yield* refuse('Frozen Task review binding changed')
  const bind=yield* GovernanceRecordsV2.row(s.db,prepared.eventID)
  if(!bind||bind.aggregate_id!=='board-native:'+v.project.id||bind.type!==EventV2.versionedType(BoardSchema.Event.NativeEvent.type,1))return yield* refuse('Exact Task review bind receipt missing')
  const b=Schema.decodeUnknownSync(BoardSchema.Event.NativeEvent.data)(bind.data)
  if(b.projectID!==v.project.id||b.issueID!==v.issue.id||b.from!=='backend'||b.to!=='backend'||b.actor.kind!=='seat'||b.actor.seat!=='maestro'||b.actor.sessionID!==v.parent.id||b.action.kind!=='task-review-bind'||b.action.taskID!==input.taskID||b.action.mandateID!==r.mandateID||b.action.planRef!==input.planRef||b.action.sessionID!==r.sessionID||b.action.candidateEventID!==frozen.eventID||b.action.reviewerSessionID!==prepared.reviewerSessionID||!same(b.action.model,input.reviewModel))return yield* refuse('Exact Task review bind receipt changed')
  const definition=yield* MaestroPlanningTools.readBoardDefinition(s,v.revision),task=definition.tasks?.find(t=>t.id===input.taskID)
  if(!task||definition.workCard!==v.validation.workCard)return yield* refuse('Exact reviewed Task contract absent')
  const reviewSettings=yield* MaestroReviewTools.taskReviewSettings(s.db,v.project.id,v.parent.projectID)
  yield* s.models.assert(prepared.reviewerSessionID,input.reviewModel).pipe(Effect.mapError(e=>refuse(String(e))))
  const artifact:MaestroReviewRecords.TaskReviewArtifact={scope:{taskID:input.taskID,mandateID:r.mandateID,definitionHash:r.definitionHash,candidateEventID:frozen.eventID},leadSessionID:prepared.reviewerSessionID,artifactRef:frozen.receipt.artifactRef,worktree:p.directory,baseSHA:frozen.receipt.baseSHA,headSHA:frozen.receipt.tree,sha256:frozen.receipt.sha256,changedPaths:frozen.receipt.changedPaths,writePaths:g.d.workflow.writePaths,taskContract:{title:task.title,goal:task.goal,workCard:task.workCard},reviewSettings}
  return {v,artifact,frozen}
 }).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(e.message)))
 const first=yield* load,{v,artifact}=first
 const guard=Effect.gen(function*(){
  if(before)yield* before
  const fresh=yield* load
  if(!same(fresh.artifact,artifact)||!same(fresh.frozen,first.frozen)||fresh.v.parent.id!==v.parent.id||fresh.v.validation.id!==v.validation.id||fresh.v.validation.workCardHash!==v.validation.workCardHash||fresh.v.validation.reviewPolicyHash!==v.validation.reviewPolicyHash)return yield* refuse('Exact Task review authority changed')
 })
 const authority={dispatchEventID:first.frozen.eventID,bindEventID:prepared.eventID,reviewerSessionID:prepared.reviewerSessionID,boardProjectID:v.project.id,issueID:v.issue.id,candidateRef:artifact.artifactRef,model:input.reviewModel}
 const origin:import('./tools/review').BoardReviewOrigin={identity:prepared.eventID,model:input.reviewModel,task:{boardProjectID:v.project.id,artifact,guard},bindLead:x=>Effect.gen(function*(){
  yield* guard
  if(x.lead!==prepared.reviewerSessionID||x.parentID!==v.parent.id||x.validationRecordID!==v.validation.id||x.stage!=='code'||!same(x.artifact,{baseSHA:artifact.baseSHA,headSHA:artifact.headSHA,sha256:artifact.sha256,changedPaths:artifact.changedPaths,worktree:artifact.worktree}))return yield* refuse('Task review origin differs from frozen artifact')
  return {authority,task:artifact,guard}
 })}
 const expected={sessionID:v.parent.id,projectID:v.parent.projectID,boardProjectID:v.project.id,issueID:v.issue.id,validationRecordID:v.validation.id,workCardHash:v.validation.workCardHash,reviewPolicyHash:v.validation.reviewPolicyHash,planRef:v.revision.id,bindEventID:prepared.eventID,reviewerSessionID:prepared.reviewerSessionID,model:input.reviewModel,artifact}
 const receiptID=BoardNative.taskReviewReceiptID({...expected,...artifact.scope,artifactRef:artifact.artifactRef,baseSHA:artifact.baseSHA,tree:artifact.headSHA,sha256:artifact.sha256,reviewSettings:artifact.reviewSettings})
 const verify=Effect.gen(function*(){yield* guard;const receipt=yield* MaestroReviewRecords.verifyTaskOrigin(s,receiptID,expected);yield* guard;return {status:'review-receipt-recorded-not-graded' as const,receiptID:receipt.id,verdict:receipt.verdict,reviewerSessionID:prepared.reviewerSessionID,candidateEventID:first.frozen.eventID}})
 yield* MaestroReviewRecords.requireTaskReviewIdentity(s.db,v.parent.id,first.frozen.eventID,receiptID)
 const raw=yield* GovernanceRecordsV2.row(s.db,receiptID)
 if(raw){if(!(yield* MaestroReviewRecords.readTaskReview(s.db,receiptID)))return yield* refuse('Existing Task review receipt is inconsistent; no redispatch');return yield* verify}
 const readBlocked=BoardNativeReviewBlocked.readRetained(s,{lead:prepared.reviewerSessionID,authoritySessionID:v.parent.id,dispatchEventID:first.frozen.eventID,validationRecordID:v.validation.id,boardProjectID:v.project.id,issueID:v.issue.id,candidateRef:artifact.artifactRef,stage:'code',model:input.reviewModel,task:artifact.scope})
 const retained=yield* readBlocked
 if(retained){yield* guard;return {status:'review-blocked' as const,reviewerSessionID:prepared.reviewerSessionID,candidateEventID:first.frozen.eventID,blocked:retained}}
 const output=yield* s.review.governed({validationRecordID:v.validation.id,workCard:v.validation.workCard,reviewMethodVersion:'review-v2',stage:'code'},v.parent.id,origin,s.reviewHost)
 yield* guard
 if(output.record.schema!=='maestro-review-result-v1'){
  const blocked=yield* readBlocked
  if(blocked)return {status:'review-blocked' as const,reviewerSessionID:prepared.reviewerSessionID,candidateEventID:first.frozen.eventID,blocked}
  return yield* refuse(output.text)
 }
 if(output.record.reviewReceiptID!==receiptID||output.record.childSessionID!==prepared.reviewerSessionID)return yield* refuse('Task review output differs from expected receipt')
 const verified=yield* verify
 if(verified.verdict!==output.record.verdict)return yield* refuse('Task review output verdict mismatch')
 return verified
})

// Record the independently proved verdict in the Board only. No backend grade or Task acceptance.
const readTaskReviewScope=Effect.fn('BoardNativeTaskMandate.readTaskReviewScope')(function*(s:CandidateServices,input:ReservationInput,mode:'pristine'|'settlement'='pristine'){
  const c=yield* taskCandidateBody(s,input,undefined,mode),{v,r,p,g}=c,frozen=yield* frozenFromBody(s,c)
  const replay=r.phase==='review-recorded'||r.phase==='grade-recorded'
  if(!r.sessionID||!r.review||!r.turn||!r.candidate||(r.phase!=='review-bound'&&!replay)||r.review.candidateEventID!==frozen.eventID)return yield* refuse('Exact bound Task review required')
  const binds=(yield* BoardNative.readJournalEntries(s.db,v.project.id)).filter(e=>e.event.issueID===v.issue.id&&e.event.commandID===BoardNative.taskRoundCommandID('task-review-bind',r)&&e.event.action.kind==='task-review-bind'&&e.event.action.taskID===input.taskID&&e.event.action.mandateID===r.mandateID&&e.event.action.sessionID===r.sessionID&&e.event.action.candidateEventID===frozen.eventID&&e.event.action.reviewerSessionID===r.review!.reviewerSessionID&&same(e.event.action.model,r.review!.model))
  if(binds.length!==1)return yield* refuse('Exact Task review bind checkpoint missing')
  if(v.revision.revision!=='v4')return yield* refuse('Exact approved Task plan required')
  const definition=yield* MaestroPlanningTools.readBoardDefinition(s,v.revision),task=definition.tasks?.find(x=>x.id===input.taskID)
  if(!task||definition.workCard!==v.validation.workCard)return yield* refuse('Exact approved Task contract missing')
  const reviewer=SessionV2.ID.make(r.review.reviewerSessionID),artifact:MaestroReviewRecords.TaskReviewArtifact={scope:{taskID:input.taskID,mandateID:r.mandateID,definitionHash:r.definitionHash,candidateEventID:frozen.eventID},leadSessionID:reviewer,artifactRef:frozen.receipt.artifactRef,worktree:p.directory,baseSHA:frozen.receipt.baseSHA,headSHA:frozen.receipt.tree,sha256:frozen.receipt.sha256,changedPaths:frozen.receipt.changedPaths,writePaths:g.d.workflow.writePaths,taskContract:{title:task.title,goal:task.goal,workCard:task.workCard},reviewSettings:yield* MaestroReviewTools.taskReviewSettings(s.db,v.project.id,v.parent.projectID)}
  const expected={sessionID:v.parent.id,projectID:v.parent.projectID,boardProjectID:v.project.id,issueID:v.issue.id,validationRecordID:v.validation.id,workCardHash:v.validation.workCardHash,reviewPolicyHash:v.validation.reviewPolicyHash,planRef:v.revision.id,bindEventID:binds[0]!.id,reviewerSessionID:reviewer,model:r.review.model,artifact}
 const receiptID=BoardNative.taskReviewReceiptID({...expected,...artifact.scope,artifactRef:artifact.artifactRef,baseSHA:artifact.baseSHA,tree:artifact.headSHA,sha256:artifact.sha256,reviewSettings:artifact.reviewSettings})
 return {c,v,r:{...r,sessionID:r.sessionID,review:r.review,turn:r.turn,candidate:r.candidate},frozen,reviewer,artifact,expected,replay,receiptID}
})

export const readTaskReviewCheckpoint=Effect.fn('BoardNativeTaskMandate.readTaskReviewCheckpoint')(function*(s:CandidateServices,input:ReservationInput&{reviewReceiptID:string},mode:'pristine'|'settlement'='pristine'){
 const {c,v,r,frozen,reviewer,expected,replay,receiptID}=yield* readTaskReviewScope(s,input,mode)
 if(r.reviewBlocked)return yield* refuse('Task review already recorded as blocked; no verdict for this generation')
 if(input.reviewReceiptID!==receiptID)return yield* refuse('Exact deterministic Task review receipt identity required')
  yield* MaestroReviewRecords.requireTaskReviewIdentity(s.db,v.parent.id,frozen.eventID,input.reviewReceiptID)
  const review=yield* MaestroReviewRecords.verifyTaskOrigin(s,input.reviewReceiptID,expected),proof=yield* BoardNative.taskReviewNativeProof(s.db,input.reviewReceiptID).pipe(Effect.mapError(e=>refuse(e.message)))
  const result={reviewReceiptID:review.id,verdict:review.verdict,settlement:{assistantMessageID:SessionMessage.ID.make(r.turn.receipt.replyID),expected:BoardNative.taskRoundPosition(r,r.candidate.position)},receipt:proof}
  if(replay&&!same(r.reviewResult,result))return yield* refuse('Recorded Task review result differs')
  const action={kind:'task-review-recorded' as const,taskID:input.taskID,expectedTaskRevision:replay?r.reviewResultRevision!-1:r.revision,planRef:input.planRef,mandateID:r.mandateID,sessionID:SessionV2.ID.make(r.sessionID),candidateEventID:frozen.eventID,reviewerSessionID:reviewer,...result}
  return {c,v,frozen,action,review,commandID:BoardNative.taskRoundCommandID('task-review-recorded',r)}
})

export const recordTaskReview=Effect.fn('BoardNativeTaskMandate.recordTaskReview')(function*(s:CandidateServices,input:ReservationInput&{reviewReceiptID:string}){
 const current=yield* grant(s,input,true),run=current.d.v.state.taskRuns?.[input.taskID]
 const mode=run?.reviewResult?'settlement' as const:'pristine' as const,read=readTaskReviewCheckpoint(s,input,mode)
 const first=yield* read
 if(mode==='pristine'){
  const state=yield* s.board.nativeCommandWithHost({project:first.v.project.key,number:first.v.issue.number,commandID:first.commandID,expectedRevision:first.v.state.revision,action:first.action},first.c.g.d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){const now=yield* read;if(!same(now.action,first.action)||!same(now.frozen,first.frozen)||!same(req.action,now.action)||req.commandID!==now.commandID||!same(actor,now.c.g.d.writer))return yield* refuse('Task reviewed result changed');return now.action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  if(state.taskRuns?.[input.taskID]?.phase!=='review-recorded')return yield* refuse('Task review result checkpoint absent')
 }
 const rows=(yield* BoardNative.readJournalEntries(s.db,first.v.project.id)).filter(e=>e.event.issueID===first.v.issue.id&&e.event.commandID===first.commandID&&e.event.action.kind==='task-review-recorded'&&same(e.event.action,first.action));if(rows.length!==1)return yield* refuse('Exact Task review result checkpoint missing')
 return {eventID:rows[0]!.id,receiptID:first.action.reviewReceiptID,verdict:first.action.verdict,status:'review-recorded-ungraded' as const}
})

const recordBlockedTaskReview=Effect.fn('BoardNativeTaskMandate.recordBlockedTaskReview')(function*(s:CandidateServices,input:ReservationInput){
 const read=Effect.gen(function*(){
  const scope=yield* readTaskReviewScope(s,input,'pristine'),{c,v,r,frozen,reviewer,artifact,expected}=scope
  if(r.phase!=='review-bound'||r.reviewResult)return yield* refuse('Exact bound Task review required for blocked observation')
  yield* MaestroReviewRecords.requireTaskReviewIdentity(s.db,v.parent.id,frozen.eventID,scope.receiptID)
  if(yield* GovernanceRecordsV2.row(s.db,scope.receiptID))return yield* refuse('Blocked Task review conflicts with native verdict')
  const blocked=yield* BoardNativeReviewBlocked.readRetained(s,{lead:reviewer,authoritySessionID:v.parent.id,dispatchEventID:frozen.eventID,validationRecordID:v.validation.id,boardProjectID:v.project.id,issueID:v.issue.id,candidateRef:artifact.artifactRef,stage:'code',model:expected.model,task:artifact.scope})
  if(!blocked)return yield* refuse('No exact retained native Task review verdict or blocked finish; no review dispatch permitted')
  const proof=yield* BoardNative.taskReviewBlockedNativeProof(s.db,{authoritySessionID:v.parent.id,projectID:v.parent.projectID,boardProjectID:v.project.id,issueID:v.issue.id,validationRecordID:v.validation.id,candidateEventID:frozen.eventID,candidateRef:artifact.artifactRef,taskID:input.taskID,mandateID:r.mandateID,definitionHash:r.definitionHash,reviewerSessionID:reviewer,model:expected.model}).pipe(Effect.mapError(e=>refuse(e.message)))
  if(proof.promptID!==blocked.promptID||proof.replyID!==blocked.sourceReplyID||!same(proof.blockers,blocked.blockers))return yield* refuse('Blocked Task native finish and host blocker facts differ')
  const result={candidateEventID:frozen.eventID,reviewerSessionID:reviewer,receipt:proof}
  if(r.reviewBlocked&&!same(r.reviewBlocked,result))return yield* refuse('Recorded blocked Task review differs')
  const action={kind:'task-review-blocked' as const,taskID:input.taskID,expectedTaskRevision:r.reviewBlocked?r.reviewBlockedRevision!-1:r.revision,planRef:input.planRef,mandateID:r.mandateID,sessionID:SessionV2.ID.make(r.sessionID),...result}
  return {c,v,r,frozen,action,commandID:BoardNative.taskRoundCommandID('task-review-blocked',r)}
 })
 const first=yield* read
 if(!first.r.reviewBlocked){
  const state=yield* s.board.nativeCommandWithHost({project:first.v.project.key,number:first.v.issue.number,commandID:first.commandID,expectedRevision:first.v.state.revision,action:first.action},first.c.g.d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){const now=yield* read;if(!same(now.action,first.action)||!same(now.frozen,first.frozen)||!same(req.action,now.action)||req.commandID!==now.commandID||!same(actor,now.c.g.d.writer))return yield* refuse('Task blocked review proof changed');return now.action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  if(!state.taskRuns?.[input.taskID]?.reviewBlocked)return yield* refuse('Task blocked review checkpoint absent')
 }
 const rows=(yield* BoardNative.readJournalEntries(s.db,first.v.project.id)).filter(e=>e.event.issueID===first.v.issue.id&&e.event.commandID===first.commandID&&e.event.action.kind==='task-review-blocked'&&same(e.event.action,first.action));if(rows.length!==1)return yield* refuse('Exact Task blocked review checkpoint missing')
 return {eventID:rows[0]!.id,sourceReplyID:first.action.receipt.replyID,status:'review-blocked' as const}
})

/** Reconcile only genuine, already recorded native Lucy verdict or blocked finish. No analyzer or runner port. */
export const recordRetainedTaskReview=Effect.fn('BoardNativeTaskMandate.recordRetainedTaskReview')(function*(s:CandidateServices,input:ReservationInput){
 const current=yield* grant(s,input,true),run=current.d.v.state.taskRuns?.[input.taskID]
 const scope=yield* readTaskReviewScope(s,input,run?.reviewResult?'settlement':'pristine')
 yield* MaestroReviewRecords.requireTaskReviewIdentity(s.db,scope.v.parent.id,scope.frozen.eventID,scope.receiptID)
 const row=yield* GovernanceRecordsV2.row(s.db,scope.receiptID)
 if(!row)return yield* recordBlockedTaskReview(s,input)
if(scope.r.reviewBlocked)return yield* refuse('Task review already recorded as blocked; no verdict for this generation')
 if(!(yield* MaestroReviewRecords.readTaskReview(s.db,scope.receiptID)))return yield* refuse('Existing Task review receipt inconsistent; no review dispatch permitted')
 return yield* recordTaskReview(s,{...input,reviewReceiptID:scope.receiptID})
})
