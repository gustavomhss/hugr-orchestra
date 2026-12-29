import { isDeepStrictEqual } from "node:util"

import { and, desc, eq, sql } from "drizzle-orm"

import { Effect, Option, Schema } from "effect"

import { EventV2 } from "@orchestra/core/event"

import { SessionMessage } from "@orchestra/core/session/message"

import { SessionSchema } from "@orchestra/core/session"

import { Board } from "@orchestra/schema/board"

import { BoardNative } from "@orchestra/core/board/native"

import { BoardProjectTable } from "@orchestra/core/board/sql"

import { ReviewSettings } from "@orchestra/core/review/settings"

import { BoardReviewSession } from "@orchestra/core/board/review-session"

import { TaskTool } from "@orchestra/core/tool/task"

import { NativeSession } from "@orchestra/core/board/native-session"

import type { Model } from "@orchestra/schema/model"

import { MaestroEvent } from "@orchestra/schema/maestro-event"

import { GovernanceRecordsV2 } from "../governance/records"

import type { MaestroChainTools } from "./chain"

import { ReviewRoundV2 } from "./review-round"

import { MaestroReviewOutput } from "./review-output"

import { reviewRejected, hash, actor } from "./review-records-primitives"

import type { TaskReviewData, TaskReviewArtifact } from "./review-records-primitives"



export const canonicalTaskReviewSettings=(settings:ReviewSettings.Settings):typeof MaestroEvent.Review.TaskReviewSettings.Type=>({tier:settings.tier??null,acceptedUnavailable:[...new Set(settings.acceptedUnavailable)].sort()})

export const taskReviewSettings=(row:{review_tier:string|null;review_accepted_unavailable:ReadonlyArray<string>|null})=>canonicalTaskReviewSettings(ReviewSettings.read({review:{tier:row.review_tier,acceptedUnavailable:row.review_accepted_unavailable}}))

export const requireCurrentTaskReviewSettings=Effect.fnUntraced(function*(db:MaestroChainTools.Services['db'],boardProjectID:string,coreProjectID:string,expected:typeof MaestroEvent.Review.TaskReviewSettings.Type){
 const row=yield* db.select().from(BoardProjectTable).where(eq(BoardProjectTable.id,Board.ProjectID.make(boardProjectID))).get().pipe(Effect.orDie)
 if(!row||row.repo_project_id!==coreProjectID||!isDeepStrictEqual(taskReviewSettings(row),expected))return yield* reviewRejected('task-review-settings-changed')
})

export const taskReviewID=(body:TaskReviewData)=>BoardNative.taskReviewReceiptID({sessionID:body.sessionID,validationRecordID:body.validationRecordID,workCardHash:body.workCardHash,reviewPolicyHash:body.reviewPolicyHash,...body.taskOrigin.task,artifactRef:body.taskOrigin.candidateRef,baseSHA:body.artifact.baseSHA,tree:body.artifact.headSHA,sha256:body.artifact.sha256,reviewerSessionID:body.taskOrigin.reviewerSessionID,model:body.taskOrigin.model,reviewSettings:body.taskOrigin.reviewSettings})

export const requireTaskReviewIdentity=Effect.fn('MaestroReviewRecords.requireTaskReviewIdentity')(function*(db:MaestroChainTools.Services['db'],sessionID:string,candidateEventID:string,receiptID:string){
 const rows=yield* db.select({id:EventV2.EventTable.id}).from(EventV2.EventTable).where(and(eq(EventV2.EventTable.aggregate_id,sessionID),eq(EventV2.EventTable.type,EventV2.versionedType(MaestroEvent.Review.TaskReceived.type,1)),sql`json_extract(${EventV2.EventTable.data}, '$.taskOrigin.task.candidateEventID')=${candidateEventID}`)).limit(2).all().pipe(Effect.orDie)
 if(rows.length>1||rows.some(row=>row.id!==receiptID))return yield* reviewRejected('task-review-policy-conflict')
})

export const readTaskReview=Effect.fn('MaestroReviewRecords.readTaskReview')(function*(db:MaestroChainTools.Services['db'],id:string){
 const row=yield* GovernanceRecordsV2.row(db,id)
 if(!row||row.type!==EventV2.versionedType(MaestroEvent.Review.TaskReceived.type,MaestroEvent.Review.TaskReceived.durable!.version))return undefined
 const data=Schema.decodeUnknownSync(MaestroEvent.Review.TaskReceived.data)(row.data)
 if(row.aggregate_id!==data.sessionID||data.stage!=='code'||!data.hostRound||!data.routingDigest||!data.catalogDigest||!data.items||ReviewRoundV2.read(data).status!=='ok'||taskReviewID(data)!==id||!isDeepStrictEqual(data.taskOrigin.reviewSettings,canonicalTaskReviewSettings(ReviewSettings.read({review:data.taskOrigin.reviewSettings}))))return undefined
 return {id,...data}
},Effect.catchDefect(()=>Effect.succeed(undefined)))

export const boardOriginID=(id:string)=>EventV2.ID.make(`evt_maestro_board_review_origin_${hash(id)}`)

export const boardOrigin=Effect.fn("MaestroReviewRecords.boardOrigin")(function*(db:MaestroChainTools.Services["db"],receiptID:string){
  const row=yield* GovernanceRecordsV2.row(db,boardOriginID(receiptID))
  if(!row||row.type!==EventV2.versionedType(MaestroEvent.Review.BoardOriginRecorded.type,1))return undefined
  const origin=Schema.decodeUnknownSync(MaestroEvent.Review.BoardOriginRecorded.data)(row.data)
  if(origin.reviewReceiptID!==receiptID||origin.sessionID!==row.aggregate_id)return undefined
  return origin
})

/** The exact native receipt, committed Board transition/bind and its actual completed native Lucy tool reply. */
export const verifyBoardOrigin=Effect.fn("MaestroReviewRecords.verifyBoardOrigin")(function*(
  services:Pick<MaestroChainTools.Services,"db"|"store">,receiptID:string,expected:{sessionID:string;boardProjectID:string;issueID:string;stage:"plan"|"code";validationRecordID:string;candidateRef:string;reviewerSessionID:string;model:Model.Ref},backendHoldID?:string
){
  const origin=yield* boardOrigin(services.db,receiptID)
  if(!origin||Object.entries(expected).some(([k,v])=>!isDeepStrictEqual(origin[k as keyof typeof origin],v)))return yield* reviewRejected("board-review-origin-mismatch")
  const dispatch=yield* GovernanceRecordsV2.row(services.db,origin.dispatchEventID)
  const binding=yield* GovernanceRecordsV2.row(services.db,origin.bindEventID)
  const aggregate=`board-native:${origin.boardProjectID}`
  if(!dispatch||!binding||dispatch.type!==EventV2.versionedType(Board.Event.NativeEvent.type,1)||binding.type!==dispatch.type||dispatch.aggregate_id!==aggregate||binding.aggregate_id!==aggregate||binding.seq<=dispatch.seq)return yield* reviewRejected("board-review-dispatch-mismatch")
  const d=Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(dispatch.data),b=Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(binding.data)
  const column=origin.stage==="plan"?"lucy-plan":"lucy-code"
  if(d.projectID!==origin.boardProjectID||b.projectID!==origin.boardProjectID||d.issueID!==origin.issueID||b.issueID!==origin.issueID||d.action.kind!=="result"||d.action.outcome!==(origin.stage==="plan"?"plan-ready":"backend-ready")||d.action.candidateRef!==origin.candidateRef||d.to!==column||b.to!==column||b.from!==column||b.actor.kind!=="seat"||b.actor.seat!=="maestro"||b.actor.sessionID!==origin.sessionID||(backendHoldID!==undefined&&d.action.receiptRef!==backendHoldID)||b.action.kind!=="bind"||b.action.seat!=="lucy"||b.action.sessionID!==origin.reviewerSessionID||!isDeepStrictEqual(b.action.model,origin.model))return yield* reviewRejected("board-review-dispatch-mismatch")
  const at=yield* NativeSession.readStateAt(services.db,d.projectID,d.issueID,binding.seq)
  if(!at.state||at.state.reviewCandidate!==origin.candidateRef||at.state.bindings.lucy!==origin.reviewerSessionID)return yield* reviewRejected("board-review-checkpoint-mismatch")
  yield* verifyReviewFinish(services,receiptID,origin)
  return origin
},Effect.catchDefect(()=>Effect.fail(reviewRejected("board-review-origin-acquisition"))))

const verifyReviewFinish=Effect.fn('MaestroReviewRecords.verifyReviewFinish')(function*(services:Pick<MaestroChainTools.Services,'db'|'store'>,receiptID:string,origin:typeof MaestroEvent.Review.BoardOriginRecorded.data.Type,task?:typeof MaestroEvent.Review.BoardTaskScope.Type,expectedToolRecord?:unknown){
  const child=yield* services.store.get(SessionSchema.ID.make(origin.reviewerSessionID)),parent=yield* services.store.get(SessionSchema.ID.make(origin.sessionID))
  if(!child||!parent||child.agent!=="lucy"||child.parentID!==parent.id||child.projectID!==parent.projectID||!isDeepStrictEqual(child.model,origin.model))return yield* reviewRejected("board-review-session-mismatch")
  const recordedTurn=yield* BoardReviewSession.recordedTurn(services.db,origin.reviewerSessionID,origin.promptID).pipe(Effect.mapError(()=>reviewRejected("board-review-turn-mismatch")))
  const r=recordedTurn.reservation
  if(r.authoritySessionID!==origin.sessionID||r.sessionID!==origin.reviewerSessionID||r.leadSessionID!==origin.reviewerSessionID||r.boardProjectID!==origin.boardProjectID||r.issueID!==origin.issueID||r.dispatchEventID!==origin.dispatchEventID||r.validationRecordID!==origin.validationRecordID||r.stage!==origin.stage||r.candidateRef!==origin.candidateRef||!isDeepStrictEqual(r.model,origin.model)||!isDeepStrictEqual(r.task,task))return yield* reviewRejected("board-review-turn-mismatch")
  const messages=(yield* services.store.entries(child.id).pipe(Effect.mapError(()=>reviewRejected("board-review-turn-unreadable")))).map(entry=>entry.message),promptIndex=messages.findIndex(msg=>msg.type==="user"&&msg.id===origin.promptID)
  if(promptIndex<0)return yield* reviewRejected("board-review-turn-mismatch")
  const later=messages.slice(promptIndex+1),boundary=later.findIndex(msg=>msg.type==="user"),within=boundary<0?later:later.slice(0,boundary)
  const final=TaskTool.completedReply(messages,SessionMessage.ID.make(origin.promptID))
  if(!within.some(msg=>msg.id===origin.assistantMessageID)||!final||final.agent!=="lucy"||!isDeepStrictEqual(final.model,origin.model)||final.finish!=="stop"||final.error||(task&&final.id===origin.assistantMessageID))return yield* reviewRejected("board-review-turn-incomplete")
  const entry=yield* services.store.message(SessionMessage.ID.make(origin.assistantMessageID))
  if(!entry||entry.sessionID!==child.id||entry.message.type!=="assistant"||entry.message.agent!=="lucy"||!entry.message.time.completed||entry.message.error||!isDeepStrictEqual(entry.message.model,origin.model)||!entry.message.content.some(part=>part.type==="tool"&&part.id===origin.toolCallID&&part.name==="maestro_record_review"&&part.state.status==="completed"&&part.state.structured?.reviewReceiptID===receiptID&&(!task||isDeepStrictEqual(part.state.structured,expectedToolRecord))))return yield* reviewRejected("board-review-tool-reply-mismatch")
  return origin
},Effect.catchDefect(()=>Effect.fail(reviewRejected('board-review-finish-acquisition'))))

export const verifyTaskOrigin=Effect.fn('MaestroReviewRecords.verifyTaskOrigin')(function*(services:Pick<MaestroChainTools.Services,'db'|'store'>,receiptID:string,expected:{sessionID:string;projectID:string;boardProjectID:string;issueID:string;validationRecordID:string;workCardHash:string;reviewPolicyHash:string;planRef:string;bindEventID:string;reviewerSessionID:string;model:Model.Ref;artifact:TaskReviewArtifact}){
 const receipt=yield* readTaskReview(services.db,receiptID)
 if(!receipt||!receipt.hostRound||!receipt.routingDigest||!receipt.catalogDigest||!receipt.items||receipt.sessionID!==expected.sessionID||receipt.projectID!==expected.projectID||receipt.validationRecordID!==expected.validationRecordID||receipt.workCardHash!==expected.workCardHash||receipt.reviewPolicyHash!==expected.reviewPolicyHash||receipt.stage!=='code')return yield* reviewRejected('task-review-origin-mismatch')
 const validation=yield* GovernanceRecordsV2.readValidation(services.db,expected.validationRecordID)
 if(!validation||validation.sessionID!==expected.sessionID||validation.projectID!==expected.projectID||validation.planRevisionID!==expected.planRef||validation.outcome!=='VALID'||validation.workCardHash!==expected.workCardHash||validation.reviewPolicyHash!==expected.reviewPolicyHash||receipt.rosterHash!==validation.rosterHash||receipt.grantHash!==validation.grantHash||receipt.routedMemberID!==validation.routedMemberID||receipt.reviewerID!=='lucy'||!isDeepStrictEqual(receipt.actor,actor({id:receipt.sessionID,projectID:receipt.projectID},'lucy')))return yield* reviewRejected('task-review-validation-identity')
 const o=receipt.taskOrigin,t=expected.artifact
 if(!isDeepStrictEqual(o.reviewSettings,t.reviewSettings))return yield* reviewRejected('task-review-settings-mismatch')
 if(o.boardProjectID!==expected.boardProjectID||o.issueID!==expected.issueID||o.dispatchEventID!==t.scope.candidateEventID||o.bindEventID!==expected.bindEventID||o.reviewerSessionID!==expected.reviewerSessionID||o.reviewerSessionID!==t.leadSessionID||!isDeepStrictEqual(o.model,expected.model)||o.candidateRef!==t.artifactRef||!isDeepStrictEqual(o.task,t.scope)||!isDeepStrictEqual(receipt.artifact,{workCardHash:expected.workCardHash,worktree:t.worktree,baseSHA:t.baseSHA,headSHA:t.headSHA,sha256:t.sha256,changedPaths:t.changedPaths}))return yield* reviewRejected('task-review-origin-mismatch')
 const candidate=yield* GovernanceRecordsV2.row(services.db,o.dispatchEventID),binding=yield* GovernanceRecordsV2.row(services.db,o.bindEventID),aggregate='board-native:'+expected.boardProjectID
 if(!candidate||!binding||candidate.aggregate_id!==aggregate||binding.aggregate_id!==aggregate||candidate.type!==EventV2.versionedType(Board.Event.NativeEvent.type,1)||binding.type!==candidate.type||binding.seq<=candidate.seq)return yield* reviewRejected('task-review-dispatch-mismatch')
 const c=Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(candidate.data),b=Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(binding.data)
 if(c.projectID!==expected.boardProjectID||b.projectID!==expected.boardProjectID||c.issueID!==expected.issueID||b.issueID!==expected.issueID||c.from!=='backend'||c.to!=='backend'||b.from!=='backend'||b.to!=='backend'||c.action.kind!=='task-candidate-recorded'||b.action.kind!=='task-review-bind'||c.action.taskID!==t.scope.taskID||b.action.taskID!==t.scope.taskID||c.action.mandateID!==t.scope.mandateID||b.action.mandateID!==t.scope.mandateID||c.action.planRef!==expected.planRef||b.action.planRef!==expected.planRef||c.action.sessionID!==b.action.sessionID||c.action.receipt.artifactRef!==t.artifactRef||c.action.receipt.baseSHA!==t.baseSHA||c.action.receipt.tree!==t.headSHA||c.action.receipt.sha256!==t.sha256||!isDeepStrictEqual(c.action.receipt.changedPaths,t.changedPaths)||b.action.candidateEventID!==o.dispatchEventID||b.action.reviewerSessionID!==o.reviewerSessionID||!isDeepStrictEqual(b.action.model,o.model)||b.actor.kind!=='seat'||b.actor.seat!=='maestro'||b.actor.sessionID!==expected.sessionID)return yield* reviewRejected('task-review-dispatch-mismatch')
 const at=yield* NativeSession.readStateAt(services.db,c.projectID,c.issueID,binding.seq),run=at.state?.taskRuns?.[t.scope.taskID]
 if(!at.state||at.state.authoritySessionID!==expected.sessionID||at.state.planRef!==expected.planRef||!run||run.phase!=='review-bound'||run.mandateID!==t.scope.mandateID||run.definitionHash!==t.scope.definitionHash||!isDeepStrictEqual(run.review,{candidateEventID:o.dispatchEventID,reviewerSessionID:o.reviewerSessionID,model:o.model})||!isDeepStrictEqual(run.candidate,{position:c.action.position,receipt:c.action.receipt}))return yield* reviewRejected('task-review-checkpoint-mismatch')
 const {task:_,reviewSettings:__,...origin}=o
 yield* verifyReviewFinish(services,receiptID,{...origin,sessionID:receipt.sessionID,reviewReceiptID:receiptID,validationRecordID:receipt.validationRecordID,stage:'code'},t.scope,MaestroReviewOutput.recorded(receipt,'',o.reviewerSessionID).record)
 return receipt
},Effect.catchDefect(()=>Effect.fail(reviewRejected('task-review-origin-acquisition'))))
