export * as BoardNativeTaskPreparation from './board-native-task-preparation'
import {Effect,Exit,Option} from 'effect'
import {ToolFailure} from '@orchestra/llm'
import {BoardNative} from '@orchestra/core/board/native'
import {BoardPlanningHost} from '@orchestra/core/board/planning-host'
import type {Location} from '@orchestra/core/location'
import {SessionMessage} from '@orchestra/schema/session-message'
import {BoardNativeProgression} from './board-native-progression'
import type {Board as S} from '@orchestra/schema/board'
import {SessionInput,SessionV2,type SessionSubagentModels} from '@orchestra/core/session'
import {isDeepStrictEqual as same} from 'node:util'
import {KeyedMutex} from '@orchestra/core/effect/keyed-mutex'
import type {Model} from '@orchestra/schema/model'
import {Relay} from '@orchestra/core/relay'
import {PermissionV2} from '@orchestra/core/permission'
import {AppProcess} from '@orchestra/core/process'
import {RelayWorkflowBinding} from '@orchestra/core/relay-workflow-binding'
import {BoardArmV2} from './workflow/board-arm'
import {WorkflowRelayV2} from './workflow/relay'
import {WorkflowRecordsV2} from './workflow/records'
import {BoardNativeTaskMandate} from './board-native-task-mandate'
import {BoardNativeReview} from './board-native-review'
import {BoardReviewSession} from '@orchestra/core/board/review-session'
import type {SessionExecution} from '@orchestra/core/session/execution'
import {GovernanceRecordsV2} from './governance/records'
type Reader=Pick<BoardNativeTaskMandate.Services,'db'|'store'|'events'|'board'>
const refuse=(message:string)=>new ToolFailure({message:'Task preparation HOLD: '+message})
type ReviewedScopeInput=Pick<S.NativeTaskPrepareInput,'projectID'|'taskID'>&{planReviewEventID?:string}
const reviewedScope=Effect.fn('BoardNativeTaskPreparation.reviewedScope')(function*(s:Reader,coreProjectID:string,issueID:string,input:ReviewedScopeInput){
  const selected=yield* s.board.nativeProject(coreProjectID).pipe(Effect.mapError(e=>refuse(e.message)))
  if(selected.kind!=='bound'||selected.project.id!==input.projectID||selected.project.status!=='active'||selected.project.githubRepo!==null||selected.project.budgetUsd!==null)return yield* refuse('Exact uncapped selected local project required')
  const card=selected.cards.find(c=>c.issue.id===issueID)
  if(!card||card.issue.paused||card.issue.holdBeforeMerge)return yield* refuse('Exact active selected work package required')
  const state=yield* s.board.nativeState(selected.project.key,card.issue.number).pipe(Effect.mapError(e=>refuse(e.message)))
  if(!state||state.column!=='backend'||state.decisionID||state.mandate||state.wpChain||!state.planRef||!state.planReviewRef||!state.taskGraph)return yield* refuse('Exact current reviewed Task graph required')
  const task=state.taskGraph.tasks.find(t=>t.id===input.taskID)
  if(!task)return yield* refuse('Canonical Task is outside selected reviewed graph')
  const plan=yield* GovernanceRecordsV2.readWorkflowRevision(s.db,state.planRef).pipe(Effect.mapError(e=>refuse(e.reason)))
  if(plan.revision!=='v4'||!plan.taskWorkflowBindings||!BoardNative.isPlanningSession(plan.upstreamAttribution.authorSessionID)||plan.sessionID!==state.authoritySessionID||plan.upstreamAttribution.projectID!==coreProjectID||plan.upstreamAttribution.dispatch.boardProjectID!==selected.project.id||plan.upstreamAttribution.dispatch.issueID!==card.issue.id)return yield* refuse('Exact reviewed tasks-v3 plan required')
  const history=yield* BoardNative.readProjectJournalEntries(s.db,selected.project.id),projection=BoardNative.projectedProject(history)
  if(!BoardNative.activeOwnerWPPolicyPin(projection,card.issue.id,plan.wpAcceptancePin))return yield* refuse('Active exact owner WP acceptance policy required')
  const claim=selected.campaigns.find(c=>c.activeWPIDs.includes(card.issue.id))
  const acquisition=claim?BoardNative.taskCampaignAuthority(history,card.issue.id,state.authoritySessionID,claim.campaignID):undefined
  if(!claim||claim.authoritySessionID!==state.authoritySessionID||claim.budgetUsd!==null||!acquisition)return yield* refuse('Exact acquired uncapped campaign authority required')
  const ready=BoardNative.cardJournalEntries(history).filter(r=>r.event.issueID===card.issue.id&&r.event.action.kind==='result'&&r.event.action.outcome==='plan-ready'&&r.event.action.candidateRef===plan.id)
  if(ready.length!==1)return yield* refuse('Exact plan-ready checkpoint required')
  const review=yield* BoardNativeReview.recordedPlanSource(s,{coreProjectID,boardProjectID:selected.project.id,issueID:card.issue.id,eventID:ready[0]!.id,revision:ready[0]!.event.revision})
  const accepted=yield* BoardNativeReview.readRecordedPlanOutcome(s,review)
  if(!accepted||accepted.disposition!=='pass'||(input.planReviewEventID!==undefined&&accepted.eventID!==input.planReviewEventID)||accepted.receiptID!==state.planReviewRef||review.validation.id!==state.taskGraph.validationRef)return yield* refuse('Exact recorded current plan approval required')
  const parent=yield* s.store.get(SessionV2.ID.make(state.authoritySessionID))
  if(!parent||parent.parentID||parent.agent!=='maestro'||parent.projectID!==coreProjectID||parent.time.archived!==undefined||parent.location.workspaceID!==undefined||!parent.model)return yield* refuse('Exact active native Maestro root required')
  const run=state.taskRuns?.[input.taskID]
 return {coreProjectID,projectID:selected.project.id,issueID:card.issue.id,key:selected.project.key,number:card.issue.number,parent,planRef:plan.id,validationRef:review.validation.id,reviewRef:accepted.receiptID,planReviewEventID:accepted.eventID,campaignID:claim.campaignID,acquisitionID:acquisition.id,taskID:task.id,definitionHash:task.definitionHash,state,run,history}
})
export const source=Effect.fn('BoardNativeTaskPreparation.source')(function*(s:Reader,coreProjectID:string,issueID:string,input:S.NativeTaskPrepareInput){
 const x=yield* reviewedScope(s,coreProjectID,issueID,input),run=x.run
 if(run?.repair)return yield* refuse('A Task correction can only use its exact native repair checkpoint')
 if(run&&run.phase!=='revoked'&&!['proposed','placement-reserved','placed','authorized','bound','queued'].includes(run.phase))return yield* refuse('Task already progressed; use its recorded history')
 const generation=run&&run.phase!=='revoked'?run.mandateRevision-1:run?.revision??-1
 if(generation!==input.expectedTaskRevision)return yield* refuse('Exact Task generation changed')
 if(run&&run.phase!=='revoked'&&(run.campaignID!==x.campaignID||run.planRef!==x.planRef||run.definitionHash!==x.definitionHash))return yield* refuse('Retained Task generation differs')
 return {...x,generation}
})
export const reconcileSource=Effect.fn('BoardNativeTaskPreparation.reconcileSource')(function*(s:Reader,coreProjectID:string,issueID:string,input:S.NativeTaskReconcileInput){
 const x=yield* reviewedScope(s,coreProjectID,issueID,input),r=x.run
 const q=BoardNative.cardJournalEntries(x.history).find(e=>e.id===input.queueEventID)
 if(!q||q.event.issueID!==x.issueID||q.event.projectID!==x.projectID||q.event.action.kind!=='task-queued'||q.event.action.taskID!==x.taskID||q.event.action.expectedTaskRevision+1!==input.expectedTaskRevision||q.event.action.planRef!==x.planRef||q.event.actor.kind!=='seat'||q.event.actor.seat!=='maestro'||q.event.actor.sessionID!==x.parent.id||!same(q.event.actor.model,x.parent.model))return yield* refuse('Exact original native Task queue checkpoint required')
 const a=q.event.action
 const at=BoardNative.projectedProject(x.history.filter(e=>e.seq<=q.seq)).cards.get(x.issueID)
 const prior=at?.taskRuns?.[x.taskID]
 if(!at||at.planRef!==x.planRef||at.planReviewRef!==x.reviewRef||at.authoritySessionID!==x.parent.id||!prior||prior.phase!=='queued'||prior.revision!==input.expectedTaskRevision||prior.mandateID!==a.mandateID||prior.sessionID!==a.sessionID||prior.promptID!==a.promptID||prior.admittedSeq!==a.admittedSeq||prior.workflowEventID!==a.workflowEventID)return yield* refuse('Exact historical Task queue scope differs')
 if(!r||!r.placement||!r.sessionID||!r.authorizationID||!r.reservationID||!['queued','turn-recorded','turn-held'].includes(r.phase)||r.mandateID!==prior.mandateID||r.mandateRevision!==prior.mandateRevision||r.campaignID!==x.campaignID||r.campaignID!==prior.campaignID||r.planRef!==x.planRef||r.definitionHash!==x.definitionHash||r.authorizationID!==prior.authorizationID||r.reservationID!==prior.reservationID||r.sessionID!==prior.sessionID||r.promptID!==prior.promptID||r.admittedSeq!==prior.admittedSeq||r.workflowEventID!==prior.workflowEventID||!same(r.model,prior.model)||!same(r.placement,prior.placement))return yield* refuse('Current exact queued Task generation changed')
 const revision=r.phase==='queued'?r.revision:r.phase==='turn-recorded'?r.turnRevision!-1:r.heldRevision!-1
 if(revision!==input.expectedTaskRevision||r.revision!==(r.phase==='queued'?revision:revision+1)||!same(r.repair,prior.repair)||r.authorizationID!==BoardNative.taskDelegatedAuthorizationID(r.mandateID,x.acquisitionID))return yield* refuse('Exact current Task queue revision or campaign authorization changed')
 return {...x,run:r,directory:r.placement.directory,request:{taskID:x.taskID,planRef:x.planRef,validationRef:x.validationRef,model:r.model,mandateID:r.mandateID,authorizationID:r.authorizationID}}
})

export const reviewPreparationSource=Effect.fn('BoardNativeTaskPreparation.reviewPreparationSource')(function*(s:Reader,coreProjectID:string,issueID:string,input:S.NativeTaskReviewPrepareInput){
 const x=yield* reviewedScope(s,coreProjectID,issueID,input),r=x.run
 const t=BoardNative.cardJournalEntries(x.history).find(e=>e.id===input.turnEventID)
 if(!t||t.event.issueID!==x.issueID||t.event.projectID!==x.projectID||t.event.action.kind!=='task-turn-recorded'||t.event.action.taskID!==x.taskID||t.event.action.expectedTaskRevision+1!==input.expectedTaskRevision||t.event.action.planRef!==x.planRef||!t.event.action.receipt.continuations?.length||t.event.actor.kind!=='seat'||t.event.actor.seat!=='maestro'||t.event.actor.sessionID!==x.parent.id||!same(t.event.actor.model,x.parent.model))return yield* refuse('Exact original recorded native local Task turn required')
 const a=t.event.action,at=BoardNative.projectedProject(x.history.filter(e=>e.seq<=t.seq)).cards.get(x.issueID),prior=at?.taskRuns?.[x.taskID]
 if(!at||at.planRef!==x.planRef||at.planReviewRef!==x.reviewRef||at.authoritySessionID!==x.parent.id||!prior||prior.phase!=='turn-recorded'||prior.revision!==input.expectedTaskRevision||prior.turnRevision!==prior.revision||prior.mandateID!==a.mandateID||prior.sessionID!==a.sessionID||!same(prior.turn,{position:a.position,receipt:a.receipt}))return yield* refuse('Exact historical recorded Task turn scope differs')
 if(!r||!r.placement||!r.sessionID||!r.authorizationID||!r.reservationID||!['turn-recorded','candidate-recorded','review-bound'].includes(r.phase)||r.turnRevision!==prior.turnRevision||!same(r.turn,prior.turn)||r.mandateID!==prior.mandateID||r.mandateRevision!==prior.mandateRevision||r.campaignID!==x.campaignID||r.campaignID!==prior.campaignID||r.planRef!==x.planRef||r.definitionHash!==x.definitionHash||r.authorizationID!==prior.authorizationID||r.reservationID!==prior.reservationID||r.sessionID!==prior.sessionID||r.promptID!==prior.promptID||r.admittedSeq!==prior.admittedSeq||r.workflowEventID!==prior.workflowEventID||!same(r.model,prior.model)||!same(r.placement,prior.placement)||!same(r.basis,prior.basis))return yield* refuse('Current exact Task turn generation changed')
 const expected=input.expectedTaskRevision
 if(r.revision!==expected+(r.phase==='turn-recorded'?0:r.phase==='candidate-recorded'?1:2)||!same(r.repair,prior.repair)||(r.phase!=='turn-recorded'&&(!r.candidate||r.candidateRevision!==expected+1))||(r.phase==='review-bound'&&(!r.review||r.reviewRevision!==expected+2))||r.authorizationID!==BoardNative.taskDelegatedAuthorizationID(r.mandateID,x.acquisitionID))return yield* refuse('Exact current Task review preparation revision or campaign changed')
 return {...x,run:{...r,sessionID:r.sessionID},directory:r.placement.directory,request:{taskID:x.taskID,planRef:x.planRef,validationRef:x.validationRef,model:r.model,mandateID:r.mandateID,authorizationID:r.authorizationID}}
})

export const reviewReconcileSource=Effect.fn('BoardNativeTaskPreparation.reviewReconcileSource')(function*(s:Reader,coreProjectID:string,issueID:string,input:S.NativeTaskReviewReconcileInput){
 const x=yield* reviewedScope(s,coreProjectID,issueID,input),r=x.run
 const b=BoardNative.cardJournalEntries(x.history).find(e=>e.id===input.reviewBindEventID)
 if(!b||b.event.projectID!==x.projectID||b.event.issueID!==x.issueID||b.event.action.kind!=='task-review-bind'||b.event.action.taskID!==x.taskID||b.event.action.expectedTaskRevision+1!==input.expectedTaskRevision||b.event.action.planRef!==x.planRef||b.event.actor.kind!=='seat'||b.event.actor.seat!=='maestro'||b.event.actor.sessionID!==x.parent.id||!same(b.event.actor.model,x.parent.model))return yield* refuse('Exact original native Task review binding required')
 const a=b.event.action,at=BoardNative.projectedProject(x.history.filter(e=>e.seq<=b.seq)).cards.get(x.issueID),prior=at?.taskRuns?.[x.taskID]
 if(!at||at.planRef!==x.planRef||at.planReviewRef!==x.reviewRef||at.authoritySessionID!==x.parent.id||!prior||prior.phase!=='review-bound'||prior.revision!==input.expectedTaskRevision||prior.reviewRevision!==prior.revision||prior.mandateID!==a.mandateID||prior.sessionID!==a.sessionID||!same(prior.review,{candidateEventID:a.candidateEventID,reviewerSessionID:a.reviewerSessionID,model:a.model}))return yield* refuse('Exact historical Task review binding differs')
 if(!r||!r.placement||!r.sessionID||!r.authorizationID||!r.reservationID||!r.review||!r.candidate||!r.turn||!['review-bound','review-recorded'].includes(r.phase)||r.reviewRevision!==prior.reviewRevision||!same(r.review,prior.review)||!same(r.candidate,prior.candidate)||r.candidateRevision!==prior.candidateRevision||!same(r.turn,prior.turn)||r.turnRevision!==prior.turnRevision||r.mandateID!==prior.mandateID||r.mandateRevision!==prior.mandateRevision||r.campaignID!==x.campaignID||r.campaignID!==prior.campaignID||r.planRef!==x.planRef||r.definitionHash!==x.definitionHash||r.authorizationID!==prior.authorizationID||r.reservationID!==prior.reservationID||r.sessionID!==prior.sessionID||r.promptID!==prior.promptID||r.admittedSeq!==prior.admittedSeq||r.workflowEventID!==prior.workflowEventID||!same(r.model,prior.model)||!same(r.placement,prior.placement)||!same(r.basis,prior.basis))return yield* refuse('Current exact Task reviewer generation changed')
 const expected=input.expectedTaskRevision
 const advanced=r.phase==='review-recorded'||!!r.reviewBlocked
if(r.revision!==expected+(advanced?1:0)||!same(r.repair,prior.repair)||(r.phase==='review-recorded'&&(!r.reviewResult||r.reviewResultRevision!==expected+1||r.reviewBlocked))||(r.reviewBlocked&&(r.phase!=='review-bound'||r.reviewBlockedRevision!==expected+1||r.reviewResult))||r.authorizationID!==BoardNative.taskDelegatedAuthorizationID(r.mandateID,x.acquisitionID))return yield* refuse('Exact current Task review revision or campaign changed')
 return {...x,run:{...r,review:r.review,sessionID:r.sessionID},directory:r.placement.directory,request:{taskID:x.taskID,planRef:x.planRef,validationRef:x.validationRef,model:r.model,mandateID:r.mandateID,authorizationID:r.authorizationID}}
})

// The requested event is a specific current independent FIX_FIRST, not permission
// to retry an arbitrary Task or to mint another mandate. Retained preparation
// only reconciles the matching generation; advancing another round makes it stale.
export const repairSource=Effect.fn('BoardNativeTaskPreparation.repairSource')(function*(s:Reader,coreProjectID:string,issueID:string,input:S.NativeTaskRepairPrepareInput){
 const x=yield* reviewedScope(s,coreProjectID,issueID,input),r=x.run,rows=BoardNative.cardJournalEntries(x.history)
 const b=rows.find(e=>e.id===input.reviewEventID)
 if(!b||b.event.projectID!==x.projectID||b.event.issueID!==x.issueID||b.event.action.kind!=='task-review-recorded'||b.event.action.verdict!=='FIX_FIRST'||b.event.action.taskID!==x.taskID||b.event.action.expectedTaskRevision+1!==input.expectedTaskRevision||b.event.action.planRef!==x.planRef||b.event.actor.kind!=='seat'||b.event.actor.seat!=='maestro'||b.event.actor.sessionID!==x.parent.id||!same(b.event.actor.model,x.parent.model))return yield* refuse('Exact original native FIX_FIRST Task review required')
 const a=b.event.action,at=BoardNative.projectedProject(x.history.filter(e=>e.seq<=b.seq)).cards.get(x.issueID),prior=at?.taskRuns?.[x.taskID]
 if(!at||at.planRef!==x.planRef||at.planReviewRef!==x.reviewRef||at.authoritySessionID!==x.parent.id||!prior||prior.phase!=='review-recorded'||prior.revision!==input.expectedTaskRevision||prior.reviewResultRevision!==prior.revision||prior.mandateID!==a.mandateID||prior.sessionID!==a.sessionID||prior.reviewBlocked||!prior.review||!prior.candidate||!prior.turn?.receipt.continuations?.length||prior.review.candidateEventID!==a.candidateEventID||prior.review.reviewerSessionID!==a.reviewerSessionID||!same(prior.reviewResult,{reviewReceiptID:a.reviewReceiptID,verdict:a.verdict,settlement:a.settlement,receipt:a.receipt}))return yield* refuse('Exact historical FIX_FIRST Task checkpoint differs')
 if(!r||!r.placement||!r.sessionID||!r.authorizationID||!r.reservationID||r.mandateID!==prior.mandateID||r.mandateRevision!==prior.mandateRevision||r.campaignID!==x.campaignID||r.campaignID!==prior.campaignID||r.planRef!==x.planRef||r.definitionHash!==x.definitionHash||r.definitionHash!==prior.definitionHash||r.authorizationID!==prior.authorizationID||r.sessionID!==prior.sessionID||r.reservationID!==prior.reservationID||!same(r.model,prior.model)||!same(r.placement,prior.placement)||!same(r.basis,prior.basis)||r.authorizationID!==BoardNative.taskDelegatedAuthorizationID(r.mandateID,x.acquisitionID))return yield* refuse('Current exact Task correction scope differs')
 const retained=r.repair?.action.reviewEventID===b.id?r.repair:undefined
 if(retained){
  const q=retained.action
  const events=rows.filter(e=>e.seq>b.seq&&e.event.issueID===x.issueID&&e.event.commandID===BoardNative.taskRoundCommandID('task-repair-prepared',prior)&&same(e.event.action,q)&&e.event.actor.kind==='seat'&&e.event.actor.seat==='maestro'&&e.event.actor.sessionID===x.parent.id)
  if(events.length!==1||q.expectedTaskRevision!==input.expectedTaskRevision||q.candidateEventID!==a.candidateEventID||q.reviewReceiptID!==a.reviewReceiptID||!same(q.settlement,a.settlement)||retained.revision!==input.expectedTaskRevision+1||(r.phase!=='repair-prepared'&&r.phase!=='queued')||r.revision!==retained.revision+(r.phase==='queued'?1:0)||!same(retained.history.slice(0,-1),prior.repair?.history??[])||!same(retained.history.at(-1),{prompt:BoardNative.taskRunPrompt(prior),receipt:prior.turn.receipt}))return yield* refuse('Retained Task repair generation differs or has already progressed')
 }else if(!same(r,prior))return yield* refuse('Exact current FIX_FIRST Task generation changed')
 return {...x,run:{...r,sessionID:r.sessionID},directory:r.placement.directory,request:{taskID:x.taskID,planRef:x.planRef,validationRef:x.validationRef,model:r.model,mandateID:r.mandateID,authorizationID:r.authorizationID,reviewReceiptID:a.reviewReceiptID,reviewEventID:b.id,expectedTaskRevision:input.expectedTaskRevision}}
})
export const gradeReconcileSource=Effect.fn('BoardNativeTaskPreparation.gradeReconcileSource')(function*(s:Reader,coreProjectID:string,issueID:string,input:S.NativeTaskGradeReconcileInput){
 const x=yield* reviewedScope(s,coreProjectID,issueID,input),r=x.run
 const b=BoardNative.cardJournalEntries(x.history).find(e=>e.id===input.reviewEventID)
 if(!b||b.event.projectID!==x.projectID||b.event.issueID!==x.issueID||b.event.action.kind!=='task-review-recorded'||b.event.action.verdict!=='APPROVE'||b.event.action.taskID!==x.taskID||b.event.action.expectedTaskRevision+1!==input.expectedTaskRevision||b.event.action.planRef!==x.planRef||b.event.actor.kind!=='seat'||b.event.actor.seat!=='maestro'||b.event.actor.sessionID!==x.parent.id||!same(b.event.actor.model,x.parent.model))return yield* refuse('Exact original approved native Task review required')
 const a=b.event.action,at=BoardNative.projectedProject(x.history.filter(e=>e.seq<=b.seq)).cards.get(x.issueID),prior=at?.taskRuns?.[x.taskID]
 if(!at||at.planRef!==x.planRef||at.planReviewRef!==x.reviewRef||at.authoritySessionID!==x.parent.id||!prior||prior.phase!=='review-recorded'||prior.revision!==input.expectedTaskRevision||prior.reviewResultRevision!==prior.revision||prior.mandateID!==a.mandateID||prior.sessionID!==a.sessionID||prior.reviewBlocked||!prior.review||prior.review.candidateEventID!==a.candidateEventID||prior.review.reviewerSessionID!==a.reviewerSessionID||!same(prior.reviewResult,{reviewReceiptID:a.reviewReceiptID,verdict:a.verdict,settlement:a.settlement,receipt:a.receipt}))return yield* refuse('Exact historical approved Task review differs')
 if(!r||!r.placement||!r.sessionID||!r.authorizationID||!r.reservationID||!r.review||!r.candidate||!r.turn||!r.reviewResult||r.reviewBlocked||!['review-recorded','grade-recorded'].includes(r.phase)||r.reviewResultRevision!==prior.reviewResultRevision||!same(r.reviewResult,prior.reviewResult)||r.reviewRevision!==prior.reviewRevision||!same(r.review,prior.review)||!same(r.candidate,prior.candidate)||r.candidateRevision!==prior.candidateRevision||!same(r.turn,prior.turn)||r.turnRevision!==prior.turnRevision||r.mandateID!==prior.mandateID||r.mandateRevision!==prior.mandateRevision||r.campaignID!==x.campaignID||r.campaignID!==prior.campaignID||r.planRef!==x.planRef||r.definitionHash!==x.definitionHash||r.authorizationID!==prior.authorizationID||r.reservationID!==prior.reservationID||r.sessionID!==prior.sessionID||r.promptID!==prior.promptID||r.admittedSeq!==prior.admittedSeq||r.workflowEventID!==prior.workflowEventID||!same(r.model,prior.model)||!same(r.placement,prior.placement)||!same(r.basis,prior.basis))return yield* refuse('Current exact Task signed grade generation changed')
 const expected=input.expectedTaskRevision
 if(r.revision!==expected+(r.phase==='grade-recorded'?1:0)||!same(r.repair,prior.repair)||(r.phase==='grade-recorded'&&(!r.gradeResult||r.gradeResultRevision!==expected+1||r.gradeResult.reviewEventID!==b.id||r.gradeResult.reviewReceiptID!==a.reviewReceiptID||r.gradeResult.candidateEventID!==a.candidateEventID||!same(r.gradeResult.settlement,a.settlement)))||r.authorizationID!==BoardNative.taskDelegatedAuthorizationID(r.mandateID,x.acquisitionID))return yield* refuse('Exact current Task grade revision or campaign changed')
 return {...x,run:{...r,reviewResult:r.reviewResult,sessionID:r.sessionID},directory:r.placement.directory,request:{taskID:x.taskID,planRef:x.planRef,validationRef:x.validationRef,model:r.model,mandateID:r.mandateID,authorizationID:r.authorizationID,reviewReceiptID:a.reviewReceiptID}}
})

export const acceptanceSource=Effect.fn('BoardNativeTaskPreparation.acceptanceSource')(function*(s:Reader,coreProjectID:string,issueID:string,input:S.NativeTaskAcceptInput){
 const selected=yield* s.board.nativeProject(coreProjectID).pipe(Effect.mapError(e=>refuse(e.message)))
 if(selected.kind!=='bound'||selected.project.id!==input.projectID||!selected.cards.some(c=>c.issue.id===issueID))return yield* refuse('Exact selected Task acceptance scope required')
 const history=yield* BoardNative.readProjectJournalEntries(s.db,selected.project.id),rows=BoardNative.cardJournalEntries(history)
 const grades=rows.filter(e=>e.id===input.gradeEventID),g=grades[0]
 if(grades.length!==1||!g||g.event.projectID!==selected.project.id||g.event.issueID!==issueID||g.event.action.kind!=='task-grade-recorded'||g.event.action.taskID!==input.taskID||g.event.action.expectedTaskRevision+1!==input.expectedTaskRevision||g.event.action.proof.evaluation.outcome!=='complete'||g.event.action.proof.evaluation.failing.length||g.event.actor.kind!=='seat'||g.event.actor.seat!=='maestro'||g.event.occurredAt===undefined)return yield* refuse('Exact original terminal signed Task grade required')
 const a=g.event.action,at=BoardNative.projectedProject(history.filter(e=>e.seq<=g.seq)).cards.get(g.event.issueID),r=at?.taskRuns?.[input.taskID]
 if(!at||at.column!=='backend'||at.planRef!==a.planRef||at.authoritySessionID!==g.event.actor.sessionID||!at.taskGraph||!at.taskGraph.tasks.some(t=>t.id===input.taskID&&t.definitionHash===r?.definitionHash)||!r||r.phase!=='grade-recorded'||r.revision!==input.expectedTaskRevision||r.gradeResultRevision!==r.revision||r.mandateID!==a.mandateID||r.planRef!==a.planRef||r.sessionID!==a.sessionID||!r.authorizationID||!r.reservationID||!r.placement||!r.review||r.reviewBlocked||r.reviewResult?.verdict!=='APPROVE'||!same(r.gradeResult,{candidateEventID:a.candidateEventID,reviewEventID:a.reviewEventID,reviewReceiptID:a.reviewReceiptID,settlement:a.settlement,proof:a.proof}))return yield* refuse('Exact historical terminal Task grade differs')
 const plan=yield* GovernanceRecordsV2.readWorkflowRevision(s.db,a.planRef).pipe(Effect.mapError(e=>refuse(e.reason)))
 if(plan.revision!=='v4'||!plan.taskWorkflowBindings||!plan.wpAcceptancePin||!BoardNative.isOwnerWPPolicyRef(plan.wpAcceptancePin.policy.policyRef)||plan.sessionID!==at.authoritySessionID||plan.upstreamAttribution.projectID!==coreProjectID||plan.upstreamAttribution.dispatch.boardProjectID!==selected.project.id||plan.upstreamAttribution.dispatch.issueID!==issueID)return yield* refuse('Exact reviewed owner-authorized Task plan required')
 const parent=yield* s.store.get(SessionV2.ID.make(plan.sessionID))
 if(!parent||parent.parentID||parent.agent!=='maestro'||parent.projectID!==coreProjectID||parent.location.workspaceID!==undefined)return yield* refuse('Exact native Maestro root custody required')
 const request={taskID:input.taskID,planRef:a.planRef,validationRef:at.taskGraph.validationRef,model:r.model,mandateID:r.mandateID,authorizationID:r.authorizationID,reviewReceiptID:a.reviewReceiptID,gradeEventID:g.id}
 const accepted=rows.filter(e=>e.event.issueID===issueID&&e.event.commandID==='task-accepted-'+r.mandateID)
 if(accepted.length){
  const e=accepted[0]!
  if(accepted.length!==1||e.seq<=g.seq||e.event.action.kind!=='task-accepted'||e.event.action.taskID!==input.taskID||e.event.action.expectedTaskRevision!==input.expectedTaskRevision||e.event.action.mandateID!==r.mandateID||e.event.action.proof.gradeEventID!==g.id||e.event.action.proof.reviewReceiptID!==a.reviewReceiptID||e.event.actor.kind!=='seat'||e.event.actor.seat!=='maestro'||e.event.actor.sessionID!==parent.id)return yield* refuse('Conflicting historical Task acceptance')
  return {coreProjectID,projectID:selected.project.id,issueID:g.event.issueID,parent,request,directory:r.placement.directory,historical:true as const}
 }
 const x=yield* reviewedScope(s,coreProjectID,issueID,input)
 if(x.planRef!==request.planRef||x.validationRef!==request.validationRef||x.parent.id!==parent.id||!same(x.parent.model,g.event.actor.model)||!x.run||!same(x.run,r)||r.authorizationID!==BoardNative.taskDelegatedAuthorizationID(r.mandateID,x.acquisitionID))return yield* refuse('Current exact signed Task grade generation or authority changed')
 return {coreProjectID,projectID:selected.project.id,issueID:g.event.issueID,parent,request,directory:r.placement.directory,historical:false as const}
})

export const wpIntegrationSource=Effect.fn('BoardNativeTaskPreparation.wpIntegrationSource')(function*(s:Reader,coreProjectID:string,issueID:string,input:S.NativeWPIntegrationPrepareInput){
 const selected=yield* s.board.nativeProject(coreProjectID).pipe(Effect.mapError(e=>refuse(e.message)))
 if(selected.kind!=='bound'||selected.project.id!==input.projectID)return yield* refuse('Exact selected WP integration required')
 const card=selected.cards.find(c=>c.issue.id===issueID)
 if(!card)return yield* refuse('Exact selected WP unavailable')
 const history=yield* BoardNative.readProjectJournalEntries(s.db,selected.project.id),rows=BoardNative.cardJournalEntries(history),matches=rows.filter(e=>e.id===input.acceptanceEventID),row=matches[0]
 if(matches.length!==1||!row||row.event.projectID!==selected.project.id||row.event.issueID!==issueID||row.event.action.kind!=='task-accepted'||row.event.action.taskID!==input.taskID||row.event.action.expectedTaskRevision+1!==input.expectedTaskRevision||row.event.actor.kind!=='seat'||row.event.actor.seat!=='maestro')return yield* refuse('Exact final official Task acceptance checkpoint required')
 const a=row.event.action,at=BoardNative.projectedProject(history.filter(e=>e.seq<=row.seq)).cards.get(row.event.issueID),graph=at?.taskGraph,run=at?.taskRuns?.[input.taskID]
 if(!at||at.column!=='backend'||at.planRef!==a.planRef||!graph||!run||run.phase!=='accepted'||run.revision!==input.expectedTaskRevision||run.acceptanceRevision!==run.revision||run.mandateID!==a.mandateID||!same(run.acceptance,a.proof)||!graph.tasks.length||graph.tasks.some(t=>at.taskRuns?.[t.id]?.phase!=='accepted'))return yield* refuse('All reviewed Tasks must be officially accepted')
 const order=yield* Effect.try({try:()=>BoardNative.linearTaskOrder(graph),catch:()=>refuse('Exact reviewed executable linear Task chain required')})
 if(order.at(-1)?.id!==input.taskID)return yield* refuse('Exact terminal Task of reviewed linear chain required')
 const accepted=yield* acceptanceSource(s,coreProjectID,issueID,{projectID:input.projectID,taskID:input.taskID,gradeEventID:a.proof.gradeEventID,expectedTaskRevision:a.expectedTaskRevision})
 if(!accepted.historical||accepted.request.planRef!==a.planRef||accepted.request.validationRef!==graph.validationRef||accepted.request.mandateID!==a.mandateID||accepted.parent.id!==row.event.actor.sessionID)return yield* refuse('Exact historical terminal Task closure scope differs')
 const current=yield* s.board.nativeState(selected.project.key,card.issue.number).pipe(Effect.mapError(e=>refuse(e.message)))
 if(!current||current.planRef!==at.planRef||current.planReviewRef!==at.planReviewRef||current.authoritySessionID!==at.authoritySessionID||!same(current.taskGraph,graph)||!same(current.taskRuns,at.taskRuns))return yield* refuse('Current accepted WP Task chain changed')
 if(current.column==='backend'){
  const x=yield* reviewedScope(s,coreProjectID,issueID,input)
  if(x.parent.id!==accepted.parent.id||x.planRef!==accepted.request.planRef||x.validationRef!==accepted.request.validationRef||x.run?.phase!=='accepted'||!same(x.run,run))return yield* refuse('Current reviewed WP integration authority changed')
 }else if(current.column==='integration'&&current.wpChain&&!current.wpChainGeneral?.assessment){
  const chain=yield* BoardNative.currentWPChain(s.db,{boardProjectID:selected.project.id,issueID:card.issue.id,chainRef:current.wpChain.chainRef}).pipe(Effect.mapError(e=>refuse(e.message)))
  if(chain.chain.proof.acceptances.at(-1)?.acceptanceEventID!==row.id||chain.chain.proof.planRef!==accepted.request.planRef||chain.parent.id!==accepted.parent.id)return yield* refuse('Exact retained WP integration chain differs')
 }else return yield* refuse('WP already progressed beyond no-wake integration preparation')
 return {...accepted,taskID:input.taskID,acceptanceEventID:row.id,expectedTaskRevision:input.expectedTaskRevision}
})

export const wpAssessmentSource=Effect.fn('BoardNativeTaskPreparation.wpAssessmentSource')(function*(s:Reader,coreProjectID:string,issueID:string,input:S.NativeWPAssessmentReconcileInput){
 const selected=yield* s.board.nativeProject(coreProjectID).pipe(Effect.mapError(e=>refuse(e.message)))
 if(selected.kind!=='bound'||selected.project.id!==input.projectID||!selected.cards.some(c=>c.issue.id===issueID))return yield* refuse('Exact selected WP assessment scope required')
 const history=yield* BoardNative.readProjectJournalEntries(s.db,selected.project.id),rows=BoardNative.cardJournalEntries(history),matches=rows.filter(e=>e.id===input.queueEventID),q=matches[0]
 if(matches.length!==1||!q||q.event.projectID!==selected.project.id||q.event.issueID!==issueID||q.event.action.kind!=='wp-chain-queued'||q.event.revision!==input.expectedRevision||q.event.actor.kind!=='seat'||q.event.actor.seat!=='maestro')return yield* refuse('Exact original native General queue checkpoint required')
 const a=q.event.action,at=BoardNative.projectedProject(history.filter(e=>e.seq<=q.seq)).cards.get(q.event.issueID),chain=at?.wpChain,g=at?.wpChainGeneral
 if(!at||at.column!=='integration'||at.revision!==input.expectedRevision||at.authoritySessionID!==q.event.actor.sessionID||!chain||chain.chainRef!==a.chainRef||!g||!g.queued||g.queued.revision!==q.event.revision||!same(g.queued.action,a)||g.action.sessionID!==a.sessionID||g.action.chainRef!==chain.chainRef||g.assessment)return yield* refuse('Exact historical native General queue differs')
 const bind=rows.find(e=>e.id===a.bindEventID&&e.seq<q.seq)
 if(!bind||bind.event.issueID!==issueID||bind.event.action.kind!=='wp-chain-bind'||!same(bind.event.action,g.action)||bind.event.actor.kind!=='seat'||bind.event.actor.seat!=='maestro'||bind.event.actor.sessionID!==at.authoritySessionID)return yield* refuse('Exact historical General binding required')
 const plan=yield* GovernanceRecordsV2.readWorkflowRevision(s.db,chain.proof.planRef).pipe(Effect.mapError(e=>refuse(e.reason)))
 if(plan.revision!=='v4'||!plan.taskWorkflowBindings||!plan.wpAcceptancePin||!BoardNative.isOwnerWPPolicyRef(plan.wpAcceptancePin.policy.policyRef)||plan.sessionID!==at.authoritySessionID||plan.upstreamAttribution.projectID!==coreProjectID||plan.upstreamAttribution.dispatch.boardProjectID!==selected.project.id||plan.upstreamAttribution.dispatch.issueID!==issueID||at.planRef!==plan.id||at.taskGraph?.validationRef!==chain.proof.validationRef)return yield* refuse('Exact historical reviewed WP scope differs')
 const parent=yield* s.store.get(SessionV2.ID.make(plan.sessionID))
 if(!parent||parent.parentID||parent.agent!=='maestro'||parent.projectID!==coreProjectID||parent.location.workspaceID!==undefined)return yield* refuse('Exact native Maestro WP custody required')
 const request={planRef:plan.id,validationRef:chain.proof.validationRef,model:g.action.model}
 const historical=rows.filter(e=>e.event.issueID===issueID&&e.event.commandID==='wp-chain-assessment-'+chain.chainRef)
 if(historical.length){
  const e=historical[0]!
  if(historical.length!==1||e.seq<=q.seq||e.event.action.kind!=='wp-chain-assessment'||e.event.action.queueEventID!==q.id||e.event.action.bindEventID!==a.bindEventID||e.event.action.sessionID!==a.sessionID||e.event.action.chainRef!==chain.chainRef||e.event.actor.kind!=='seat'||e.event.actor.seat!=='general'||e.event.actor.sessionID!==a.sessionID||!same(e.event.actor.model,g.action.model))return yield* refuse('Conflicting historical General assessment')
  return {coreProjectID,projectID:selected.project.id,issueID:q.event.issueID,parent,request,chainRef:chain.chainRef,sessionID:a.sessionID,historical:true as const}
 }
 const live=yield* BoardNative.currentWPChain(s.db,{boardProjectID:selected.project.id,issueID:q.event.issueID,chainRef:chain.chainRef}).pipe(Effect.mapError(e=>refuse(e.message)))
 if(live.state.revision!==input.expectedRevision||!same(live.state.wpChainGeneral,g)||!same(live.chain,chain)||live.parent.id!==parent.id||!live.leaf.placement)return yield* refuse('Current exact General queue or authority changed')
 return {coreProjectID,projectID:selected.project.id,issueID:q.event.issueID,parent,request,chainRef:chain.chainRef,sessionID:a.sessionID,directory:live.leaf.placement.directory,historical:false as const}
})
export const wpCloseSource=Effect.fn('BoardNativeTaskPreparation.wpCloseSource')(function*(s:Reader,coreProjectID:string,issueID:string,input:S.NativeWPCloseInput){
 const selected=yield* s.board.nativeProject(coreProjectID).pipe(Effect.mapError(e=>refuse(e.message)))
 if(selected.kind!=='bound'||selected.project.id!==input.projectID||!selected.cards.some(c=>c.issue.id===issueID))return yield* refuse('Exact selected WP closure scope required')
 const history=yield* BoardNative.readProjectJournalEntries(s.db,selected.project.id),rows=BoardNative.cardJournalEntries(history),matches=rows.filter(e=>e.id===input.assessmentEventID),r=matches[0]
 if(matches.length!==1||!r||r.event.projectID!==selected.project.id||r.event.issueID!==issueID||r.event.action.kind!=='wp-chain-assessment'||r.event.action.receipt.report.verdict!=='ready'||r.event.revision!==input.expectedRevision||r.event.actor.kind!=='seat'||r.event.actor.seat!=='general'||r.event.actor.sessionID!==r.event.action.sessionID||r.event.actor.messageID!==r.event.action.receipt.turn.replyID)return yield* refuse('Exact original ready General assessment required')
 const a=r.event.action,at=BoardNative.projectedProject(history.filter(e=>e.seq<=r.seq)).cards.get(r.event.issueID),g=at?.wpChainGeneral,q=g?.queued
 if(!at||at.column!=='integration'||at.revision!==input.expectedRevision||at.wpChain?.chainRef!==a.chainRef||!g||!q||!g.assessment||g.assessment.revision!==r.event.revision||!same(g.assessment.action,a)||!same(g.action.model,r.event.actor.model)||g.action.sessionID!==a.sessionID)return yield* refuse('Exact historical General assessment scope differs')
 const queued=rows.find(e=>e.id===a.queueEventID&&e.seq<r.seq)
 if(!queued||queued.event.issueID!==issueID||queued.event.action.kind!=='wp-chain-queued'||!same(queued.event.action,q.action))return yield* refuse('Exact original General assessment queue required')
 const x=yield* wpAssessmentSource(s,coreProjectID,issueID,{projectID:input.projectID,queueEventID:queued.id,expectedRevision:queued.event.revision})
 if(!x.historical||x.chainRef!==a.chainRef||x.sessionID!==a.sessionID)return yield* refuse('Exact recorded General assessment scope unavailable')
 const closed=rows.filter(e=>e.event.issueID===issueID&&e.event.action.kind==='wp-chain-close')
 if(closed.length){
  const e=closed[0]!
  if(closed.length!==1||e.seq<=r.seq||e.event.action.kind!=='wp-chain-close'||e.event.action.chainRef!==a.chainRef||e.event.action.proof.assessmentEventID!==r.id||e.event.action.proof.assessmentReplyID!==a.receipt.turn.replyID||e.event.actor.kind!=='seat'||e.event.actor.seat!=='maestro'||e.event.actor.sessionID!==x.parent.id)return yield* refuse('Conflicting historical WP closure')
  return {...x,historical:true as const}
 }
 const live=yield* BoardNative.currentWPChain(s.db,{boardProjectID:selected.project.id,issueID:r.event.issueID,chainRef:a.chainRef}).pipe(Effect.mapError(e=>refuse(e.message)))
 if(!same(live.state.wpChainGeneral,g)||!same(live.chain,at.wpChain)||live.parent.id!==x.parent.id||!live.leaf.placement)return yield* refuse('Current exact General assessment or WP authority changed')
 // Current unrelated message may increment WP revision, but actual closeWPChain/wpClosureOrigins independently refuses subsequent General steering/decisions. Do not require current WP revision equals original assessment revision; it is the pinned source revision, current commit CAS remains exact.
 return {...x,directory:live.leaf.placement.directory,historical:false as const}
})

export type Ports=BoardNativeTaskMandate.Services&{
  execution?:Pick<SessionExecution.Interface,'exclusive'>
  sessions:Pick<SessionV2.Interface,'create'|'setPermission'|'prompt'>
  models:Pick<SessionSubagentModels.Interface,'assertChild'|'assert'>
  publication:(placement:Parameters<typeof WorkflowRelayV2.publication>[1])=>ReturnType<typeof WorkflowRelayV2.publication>
  withChild:<A,E>(directory:string,use:(relay:Pick<Relay.Interface,'create'|'holder'|'currentStep'|'settledReceipt'>&Partial<Pick<Relay.Interface,'transition'>>)=>Effect.Effect<A,E>,stored?:Location.Ref)=>Effect.Effect<A,E|unknown>
}
const preparationLocks=KeyedMutex.makeUnsafe<string>()
const held=(e:{readonly message:string})=>new RelayWorkflowBinding.Held({reason:'BOARD_TASK_PREPARATION_HELD',detail:e.message})
export const prepare=(s:Ports,coreProjectID:string,issueID:string,input:S.NativeTaskPrepareInput,model:Model.Ref)=>preparationLocks.withLock(JSON.stringify([coreProjectID,input.projectID,issueID]))(Effect.gen(function*(){
  const x=yield* source(s,coreProjectID,issueID,input)
  if(s.location.project.id!==x.parent.projectID||s.location.directory!==x.parent.location.directory)return yield* refuse('Current parent preparation Location changed')
  if(x.run&&x.run.phase!=='revoked'&&!same(x.run.model,model))return yield* refuse('Retained Task model changed')
  const base={planRef:x.planRef,validationRef:x.validationRef,taskID:x.taskID,model}
  const proposal=yield* BoardNativeTaskMandate.propose(s,{...base,expectedTaskRevision:input.expectedTaskRevision})
  const mandateID=proposal.id,authorizationID=BoardNative.taskDelegatedAuthorizationID(mandateID,x.acquisitionID),request={...base,mandateID,authorizationID}
  const current=Effect.gen(function*(){
    const state=yield* s.board.nativeState(x.key,x.number).pipe(Effect.mapError(e=>refuse(e.message))),run=state?.taskRuns?.[x.taskID]
    if(!state||state.column!=='backend'||state.planRef!==x.planRef||state.planReviewRef!==x.reviewRef||state.taskGraph?.validationRef!==x.validationRef||state.authoritySessionID!==x.parent.id||state.decisionID||!run||run.mandateID!==mandateID||run.mandateRevision!==input.expectedTaskRevision+1||run.campaignID!==x.campaignID||!same(run.model,model)||run.phase==='revoked'||(run.authorizationID!==undefined&&run.authorizationID!==authorizationID))return yield* refuse('Exact current Task generation or delegated authorization changed')
    return run
  })
  let run=yield* current
  if(run.phase==='proposed'||run.phase==='placement-reserved'){
    yield* BoardNativeTaskMandate.place(s,{...base,mandateID})
    run=yield* current
  }
  if(run.phase==='placed'){
    const grant=yield* BoardNativeTaskMandate.delegateAuthorization(s,{...base,mandateID})
    if(grant.id!==authorizationID)return yield* refuse('Delegated grant differs')
    yield* BoardNativeTaskMandate.reserve(s,request)
    run=yield* current
  }
  if(!['authorized','bound','queued'].includes(run.phase)||!run.sessionID||!run.placement||run.authorizationID!==authorizationID||!run.reservationID)return yield* refuse('Exact placed and authorized Task required')
  const existing=yield* WorkflowRecordsV2.readTask(s.db,run.sessionID).pipe(Effect.mapError(e=>refuse(e.reason)))
  const pending=existing?yield* SessionInput.find(s.db,existing.origin.promptID):undefined
  const directory=run.placement.directory
  const stage=yield* s.withChild(directory,relay=>Effect.gen(function*(){
    if(run.phase==='queued'){
      if(!existing||!pending)return yield* refuse('Existing exact Task queue evidence missing')
    }else if(!pending){
      const prepared=yield* BoardNativeTaskMandate.prepareExecution(s,request)
      if(prepared.child.location.directory!==directory||prepared.child.id!==run.sessionID)return yield* refuse('Exact Task child placement differs')
      const port=yield* s.publication(x.parent).pipe(Effect.mapError(e=>refuse(e.reason)))
      yield* BoardArmV2.admitTask({db:s.db,events:s.events,relay,directory,authorize:BoardNativeTaskMandate.verifyArmAuthorization(s,request,prepared.bound).pipe(Effect.mapError(held)),materialized:RelayWorkflowBinding.revalidate(port,prepared.bound.binding.definition),checks:new Set(WorkflowRelayV2.GLOBAL_ACCEPTANCE)},prepared.bound).pipe(Effect.mapError(e=>refuse(e.reason)))
    }else if(run.phase!=='bound'||!existing)return yield* refuse('Partial Task admission differs')
    return yield* BoardNativeTaskMandate.stageExecution({...s,relay},request)
  })).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
  return {kind:'task-queue-recorded' as const,coreProjectID,projectID:x.projectID,issueID:x.issueID,taskID:x.taskID,planRef:x.planRef,planReviewEventID:input.planReviewEventID,campaignID:x.campaignID,expectedTaskRevision:input.expectedTaskRevision,mandateID,sessionID:stage.sessionID,promptID:stage.promptID,admittedSeq:stage.admittedSeq,eventID:stage.eventID,status:'queued' as const,wakeRequested:false as const} satisfies S.NativeTaskPrepareReceipt
}))

type ReconcilePorts=BoardNativeTaskMandate.Services & Pick<Ports,'withChild'>
export const reconcileTask=(s:ReconcilePorts,coreProjectID:string,issueID:string,input:S.NativeTaskReconcileInput)=>preparationLocks.withLock(JSON.stringify([coreProjectID,input.projectID,issueID]))(Effect.gen(function*(){
 const x=yield* reconcileSource(s,coreProjectID,issueID,input)
 if(s.location.project.id!==x.parent.projectID||s.location.directory!==x.parent.location.directory)return yield* refuse('Current parent Task reconciliation Location changed')
 const observed=yield* s.withChild(x.directory,relay=>BoardNativeTaskMandate.recordLocalExecution({...s,relay},x.request)).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
 return yield* taskOutcomeReceipt(x,input,observed)
}))
const taskOutcomeReceipt=Effect.fnUntraced(function*(x:Effect.Success<ReturnType<typeof reconcileSource>>,input:S.NativeTaskReconcileInput,observed:Effect.Success<ReturnType<typeof BoardNativeTaskMandate.recordLocalExecution>>){
 if(observed.sessionID!==x.run.sessionID||observed.taskID!==x.taskID)return yield* refuse('Native recorded Task outcome identity differs')
 const base={coreProjectID:x.coreProjectID,projectID:x.projectID,issueID:x.issueID,taskID:x.taskID,queueEventID:input.queueEventID,expectedTaskRevision:input.expectedTaskRevision,mandateID:x.run.mandateID,sessionID:observed.sessionID,eventID:observed.eventID}
 return (observed.status==='recorded-ungraded'?{...base,kind:'task-turn-recorded' as const,status:observed.status,promptID:observed.promptID,replyID:observed.replyID,stepEventID:observed.stepEventID}:{...base,kind:'task-turn-held' as const,status:observed.status}) satisfies S.NativeTaskReconcileReceipt
})
const storedTaskChild=Effect.fnUntraced(function*(s:Pick<ReconcilePorts,'store'>,x:{parent:Effect.Success<ReturnType<typeof reconcileSource>>['parent'];run:{sessionID?:string;model:Model.Ref};directory:string}){
 if(!x.run.sessionID)return yield* refuse('Exact persisted backend Task child unavailable')
 const child=yield* s.store.get(SessionV2.ID.make(x.run.sessionID))
 if(!child||child.parentID!==x.parent.id||child.agent!=='backend'||child.projectID!==x.parent.projectID||child.time.archived!==undefined||child.location.workspaceID!==undefined||child.location.directory!==x.directory||!same(child.model,x.run.model))return yield* refuse('Exact persisted native Task child required')
 return child
})
/** One explicit start of the exact queued local-tool Task. Same lock as preparation/reconciliation. */
export const startTask=(s:ReconcilePorts,execution:SessionExecution.Interface,coreProjectID:string,issueID:string,input:S.NativeTaskReconcileInput,validateModel:(parent:Effect.Success<ReturnType<typeof reconcileSource>>['parent'],frozen:Model.Ref)=>Effect.Effect<Model.Ref,unknown>)=>preparationLocks.withLock(JSON.stringify([coreProjectID,input.projectID,issueID]))(Effect.gen(function*(){
 if(!BoardPlanningHost.startTaskEnabled())return yield* refuse('Native Task start is disabled.')
 const x=yield* reconcileSource(s,coreProjectID,issueID,input)
 if(s.location.project.id!==x.parent.projectID||s.location.directory!==x.parent.location.directory||!x.run.sessionID||!x.run.promptID)return yield* refuse('Exact parent/child Task location required')
 const child=yield* storedTaskChild(s,x)
 const before=Effect.gen(function*(){
  if(!BoardPlanningHost.startTaskEnabled())return yield* refuse('Native Task start disabled.')
  if(!(yield* BoardNativeProgression.prerequisites(s.db,x.issueID)))return yield* refuse('Required native WP dependency not officially closed.')
  const current=yield* s.store.get(child.id)
  if(!current||current.time.archived!==undefined||current.parentID!==x.parent.id||current.agent!=='backend'||current.projectID!==x.parent.projectID||!same(current.location,child.location)||!same(current.model,child.model))return yield* refuse('Native Task child model or persisted placement changed')
 }).pipe(Effect.asVoid,Effect.mapError(e=>held(e)),Effect.catchDefect(()=>Effect.fail(new RelayWorkflowBinding.Held({reason:'BOARD_TASK_START_HELD'}))))
 return yield* s.withChild(x.directory,relay=>Effect.gen(function*(){
  const op={...s,relay}
  const prior=yield* Effect.exit(BoardNativeTaskMandate.recordLocalExecution(op,x.request));if(Exit.isSuccess(prior))return yield* taskOutcomeReceipt(x,input,prior.value)
  const queued=yield* SessionInput.find(s.db,SessionMessage.ID.make(x.run.promptID!))
  if(x.run.phase!=='queued'||!queued||queued.sessionID!==child.id||queued.admittedSeq!==x.run.admittedSeq||queued.promotedSeq!==undefined)return yield* refuse('Task outcome unresolved; no automatic redispatch')
  const chosen=yield* validateModel(x.parent,x.run.model).pipe(Effect.mapError(e=>refuse(String(e))))
  if(!same(chosen,x.run.model))return yield* refuse('Exact prepared Task model unavailable')
  yield* before.pipe(Effect.mapError(e=>refuse(e.detail??e.reason)))
  const run=yield* Effect.exit(BoardNativeTaskMandate.runLocalExecution({...op,execution},x.request,before))
  if(Exit.isSuccess(run))return yield* taskOutcomeReceipt(x,input,run.value)
  // Preserve an actual durable held receipt if available, never infer one from a transport error.
  const observed=yield* Effect.exit(BoardNativeTaskMandate.recordLocalExecution(op,x.request))
  if(Exit.isSuccess(observed))return yield* taskOutcomeReceipt(x,input,observed.value)
  return yield* Effect.failCause(run.cause)
 }),child.location).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
}))

export const prepareReview=(s:Ports,coreProjectID:string,issueID:string,input:S.NativeTaskReviewPrepareInput,chooseReviewModel:(frozen?:Model.Ref)=>Effect.Effect<Model.Ref,unknown>)=>preparationLocks.withLock(JSON.stringify([coreProjectID,input.projectID,issueID]))(Effect.gen(function*(){
 const x=yield* reviewPreparationSource(s,coreProjectID,issueID,input)
 if(s.location.project.id!==x.parent.projectID||s.location.directory!==x.parent.location.directory)return yield* refuse('Current parent Task review Location changed')
 const child=yield* storedTaskChild(s,x)
 const prepared=yield* s.withChild(x.directory,relay=>Effect.gen(function*(){
  const op={...s,relay}
  let frozen:Effect.Success<ReturnType<typeof BoardNativeTaskMandate.verifyFrozenTaskCandidate>>
  if(x.run.phase==='turn-recorded'){
   if(!s.execution)return yield* refuse('Actual native Task execution custody unavailable')
   frozen=yield* BoardNativeTaskMandate.freezeTaskCandidate({...op,execution:s.execution},x.request)
  }else frozen=yield* BoardNativeTaskMandate.verifyFrozenTaskCandidate(op,x.request)
  const current=yield* reviewPreparationSource(s,coreProjectID,issueID,input)
  if(current.run.mandateID!==x.run.mandateID||current.run.sessionID!==x.run.sessionID||current.run.phase==='turn-recorded'||current.directory!==x.directory)return yield* refuse('Current exact frozen Task generation changed')
  const prior=yield* BoardReviewSession.taskLeadReservation(s.db,{boardProjectID:x.projectID,issueID:x.issueID,taskID:x.taskID,mandateID:x.run.mandateID,candidateEventID:frozen.eventID}).pipe(Effect.mapError(e=>refuse(e.reason)))
  if(prior&&(prior.data.parentSessionID!==x.parent.id||prior.data.authoritySessionID!==x.parent.id||prior.data.projectID!==coreProjectID||prior.data.validationRecordID!==x.validationRef||prior.data.candidateRef!==frozen.receipt.artifactRef||prior.data.task?.definitionHash!==x.definitionHash))return yield* refuse('Exact prior Task reviewer reservation scope differs')
  if(current.run.phase==='review-bound'&&(!prior||!current.run.review||current.run.review.candidateEventID!==frozen.eventID||current.run.review.reviewerSessionID!==prior.data.sessionID||!same(current.run.review.model,prior.data.model)))return yield* refuse('Exact retained reviewer pin missing')
  const reviewModel=yield* chooseReviewModel(prior?.data.model).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
  if(prior&&!same(prior.data.model,reviewModel))return yield* refuse('Retained Task reviewer model changed')
  const bound=yield* BoardNativeTaskMandate.prepareTaskReview(op,{...current.request,reviewModel})
  if(bound.candidateEventID!==frozen.eventID||bound.reviewerSessionID!==BoardNative.taskReviewSessionID(frozen.eventID,reviewModel))return yield* refuse('Exact Task review binding differs')
  return {frozen,bound}
 }),child.location).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
 return {kind:'task-review-prepared' as const,status:'review-bound' as const,coreProjectID,projectID:x.projectID,issueID:x.issueID,taskID:x.taskID,turnEventID:input.turnEventID,expectedTaskRevision:input.expectedTaskRevision,mandateID:x.run.mandateID,sessionID:x.run.sessionID,candidateEventID:prepared.frozen.eventID,eventID:prepared.bound.eventID,reviewerSessionID:prepared.bound.reviewerSessionID} satisfies S.NativeTaskReviewPrepareReceipt
}))

export const reconcileReview=(s:ReconcilePorts,coreProjectID:string,issueID:string,input:S.NativeTaskReviewReconcileInput)=>preparationLocks.withLock(JSON.stringify([coreProjectID,input.projectID,issueID]))(Effect.gen(function*(){
 const x=yield* reviewReconcileSource(s,coreProjectID,issueID,input)
 if(s.location.project.id!==x.parent.projectID||s.location.directory!==x.parent.location.directory)return yield* refuse('Current parent Task review reconciliation Location changed')
 const result=yield* s.withChild(x.directory,relay=>BoardNativeTaskMandate.recordRetainedTaskReview({...s,relay},x.request)).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
 return taskReviewReceipt(x,input,result)
}))
const taskReviewReceipt=(x:Effect.Success<ReturnType<typeof reviewReconcileSource>>,input:S.NativeTaskReviewReconcileInput,result:Effect.Success<ReturnType<typeof BoardNativeTaskMandate.recordRetainedTaskReview>>)=>{
 const base={coreProjectID:x.coreProjectID,projectID:x.projectID,issueID:x.issueID,taskID:x.taskID,reviewBindEventID:input.reviewBindEventID,expectedTaskRevision:input.expectedTaskRevision,mandateID:x.run.mandateID,sessionID:x.run.sessionID,reviewerSessionID:x.run.review.reviewerSessionID,candidateEventID:x.run.review.candidateEventID,eventID:result.eventID}
 return (result.status==='review-blocked'?{...base,kind:'task-review-blocked' as const,status:result.status,sourceReplyID:result.sourceReplyID}:{...base,kind:'task-review-recorded' as const,status:result.status,receiptID:result.receiptID,verdict:result.verdict}) satisfies S.NativeTaskReviewReconcileReceipt
}
type ReviewStartRuntime=Pick<Parameters<typeof BoardNativeTaskMandate.reviewTaskCandidate>[0],'sessions'|'models'|'review'|'reviewHost'>
export const startReview=(s:ReconcilePorts,runtime:ReviewStartRuntime|undefined,coreProjectID:string,issueID:string,input:S.NativeTaskReviewReconcileInput,validateModel:(parent:Effect.Success<ReturnType<typeof reviewReconcileSource>>['parent'],frozen:Model.Ref)=>Effect.Effect<Model.Ref,unknown>)=>preparationLocks.withLock(JSON.stringify([coreProjectID,input.projectID,issueID]))(Effect.gen(function*(){
 if(!BoardPlanningHost.startTaskReviewEnabled())return yield* refuse('Native Task review start disabled')
 const x=yield* reviewReconcileSource(s,coreProjectID,issueID,input)
 if(s.location.project.id!==x.parent.projectID||s.location.directory!==x.parent.location.directory)return yield* refuse('Current parent Task review Location changed')
 const child=yield* storedTaskChild(s,x)
 const reviewer=yield* s.store.get(SessionV2.ID.make(x.run.review.reviewerSessionID))
 if(!reviewer||reviewer.parentID!==x.parent.id||reviewer.agent!=='lucy'||reviewer.projectID!==x.parent.projectID||reviewer.time.archived!==undefined||!same(reviewer.location,x.parent.location)||!same(reviewer.model,x.run.review.model))return yield* refuse('Exact persisted independent Task reviewer required')
 const before=Effect.gen(function*(){
  if(!BoardPlanningHost.startTaskReviewEnabled())return yield* refuse('Native Task review start disabled')
  if(!(yield* BoardNativeProgression.prerequisites(s.db,x.issueID)))return yield* refuse('Required native WP dependency not officially closed')
  const live=yield* storedTaskChild(s,x),lead=yield* s.store.get(reviewer.id)
  if(!same(live.location,child.location)||!lead||lead.time.archived!==undefined||lead.parentID!==x.parent.id||lead.agent!=='lucy'||lead.projectID!==x.parent.projectID||!same(lead.location,reviewer.location)||!same(lead.model,reviewer.model))return yield* refuse('Task child or independent reviewer placement changed')
 }).pipe(Effect.asVoid,Effect.catchDefect(()=>Effect.fail(refuse('Task review authority held'))))
 return yield* s.withChild(x.directory,relay=>Effect.gen(function*(){
  const op={...s,relay}
  const prior=yield* Effect.exit(BoardNativeTaskMandate.recordRetainedTaskReview(op,x.request));if(Exit.isSuccess(prior))return taskReviewReceipt(x,input,prior.value)
  if(!runtime||x.run.phase!=='review-bound'||x.run.reviewBlocked||x.run.reviewResult)return yield* refuse('Exact unblocked Task review runtime required')
  const chosen=yield* validateModel(x.parent,x.run.review.model).pipe(Effect.mapError(e=>refuse(String(e))));if(!same(chosen,x.run.review.model))return yield* refuse('Exact prepared Task reviewer model unavailable')
  yield* before
  const result=yield* Effect.exit(BoardNativeTaskMandate.reviewTaskCandidate({...op,...runtime},{...x.request,reviewModel:chosen},before))
  const retained=yield* Effect.exit(BoardNativeTaskMandate.recordRetainedTaskReview(op,x.request))
  if(Exit.isSuccess(retained))return taskReviewReceipt(x,input,retained.value)
  if(Exit.isFailure(result))return yield* Effect.failCause(result.cause)
  return yield* Effect.failCause(retained.cause)
 }),child.location).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
}))

type GradeReconcilePorts=ReconcilePorts&Pick<Ports,'execution'|'publication'>
export const reconcileGrade=(s:GradeReconcilePorts,coreProjectID:string,issueID:string,input:S.NativeTaskGradeReconcileInput)=>preparationLocks.withLock(JSON.stringify([coreProjectID,input.projectID,issueID]))(Effect.gen(function*(){
 const x=yield* gradeReconcileSource(s,coreProjectID,issueID,input)
 if(s.location.project.id!==x.parent.projectID||s.location.directory!==x.parent.location.directory||!s.execution)return yield* refuse('Current parent Task grade custody unavailable')
 const execution=s.execution
 const publication=yield* s.publication(x.parent).pipe(Effect.mapError(e=>refuse(e.reason)))
 const result=yield* s.withChild(x.directory,relay=>{
  const readRelay={holder:relay.holder,currentStep:relay.currentStep,settledReceipt:relay.settledReceipt}
  return BoardNativeTaskMandate.recordTaskGrade({...s,execution,relay:readRelay,publication},x.request)
 }).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
 return yield* taskGradeReceipt(x,input,result)
}))
const taskGradeReceipt=Effect.fnUntraced(function*(x:Effect.Success<ReturnType<typeof gradeReconcileSource>>,input:S.NativeTaskGradeReconcileInput,result:Effect.Success<ReturnType<typeof BoardNativeTaskMandate.recordTaskGrade>>){
 const outcome=result.proof.evaluation.outcome
 if(outcome!=='complete'&&outcome!=='gate-fail')return yield* refuse('Exact signed grade outcome unavailable')
 return {kind:'task-grade-recorded' as const,status:result.status,coreProjectID:x.coreProjectID,projectID:x.projectID,issueID:x.issueID,taskID:x.taskID,reviewEventID:input.reviewEventID,expectedTaskRevision:input.expectedTaskRevision,mandateID:x.run.mandateID,sessionID:x.run.sessionID,reviewReceiptID:x.request.reviewReceiptID,eventID:result.eventID,anchor:result.proof.anchor,outcome} satisfies S.NativeTaskGradeReconcileReceipt
})
export const startGrade=(s:GradeReconcilePorts,coreProjectID:string,issueID:string,input:S.NativeTaskGradeReconcileInput)=>preparationLocks.withLock(JSON.stringify([coreProjectID,input.projectID,issueID]))(Effect.gen(function*(){
 if(!BoardPlanningHost.startTaskGradeEnabled())return yield* refuse('Native Task grade start disabled')
 const x=yield* gradeReconcileSource(s,coreProjectID,issueID,input)
 if(s.location.project.id!==x.parent.projectID||s.location.directory!==x.parent.location.directory||!s.execution)return yield* refuse('Current parent Task grade custody unavailable')
 const execution=s.execution,publication=yield* s.publication(x.parent).pipe(Effect.mapError(e=>refuse(e.reason))),child=yield* storedTaskChild(s,x)
 const before=Effect.gen(function*(){
  if(!BoardPlanningHost.startTaskGradeEnabled())return yield* refuse('Native Task grade start disabled')
  if(!(yield* BoardNativeProgression.prerequisites(s.db,x.issueID)))return yield* refuse('Required native WP dependency not officially closed')
  const live=yield* storedTaskChild(s,x);if(!same(live.location,child.location))return yield* refuse('Native Task grade child placement changed')
 }).pipe(Effect.asVoid,Effect.mapError(held),Effect.catchDefect(()=>Effect.fail(new RelayWorkflowBinding.Held({reason:'BOARD_TASK_GRADE_START_HELD'}))))
 return yield* s.withChild(x.directory,relay=>Effect.gen(function*(){
  const readRelay={holder:relay.holder,currentStep:relay.currentStep,settledReceipt:relay.settledReceipt},op={...s,execution,relay:readRelay,publication}
  const prior=yield* Effect.exit(BoardNativeTaskMandate.recordTaskGrade(op,x.request));if(Exit.isSuccess(prior))return yield* taskGradeReceipt(x,input,prior.value)
  // These must be the actual installed child Location ports. A missing sandbox/permission remains HOLD.
  const permission=yield* Effect.serviceOption(PermissionV2.Service),processes=yield* Effect.serviceOption(AppProcess.Service)
  if(x.run.phase!=='review-recorded'||!relay.transition||Option.isNone(permission)||Option.isNone(processes))return yield* refuse('Actual native grade runtime unavailable')
  yield* before.pipe(Effect.mapError(e=>refuse(e.detail??e.reason)))
  const evaluated=yield* Effect.exit(BoardNativeTaskMandate.gradeTaskReview({...op,relay:{...readRelay,transition:relay.transition},permission:permission.value,processes:processes.value},x.request,before))
  const signed=yield* Effect.exit(BoardNativeTaskMandate.recordTaskGrade(op,x.request))
  if(Exit.isSuccess(signed))return yield* taskGradeReceipt(x,input,signed.value)
  if(Exit.isFailure(evaluated))return yield* Effect.failCause(evaluated.cause)
  return yield* Effect.failCause(signed.cause)
 }),child.location).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
}))

/** Record the signed negative grade and queue exactly one repair, without a provider turn. */
export const prepareRepair=(s:Ports,coreProjectID:string,issueID:string,input:S.NativeTaskRepairPrepareInput)=>preparationLocks.withLock(JSON.stringify([coreProjectID,input.projectID,issueID]))(Effect.gen(function*(){
 if(!BoardPlanningHost.taskRepairPrepareEnabled())return yield* refuse('Native Task correction preparation disabled')
 const x=yield* repairSource(s,coreProjectID,issueID,input)
 if(s.location.project.id!==x.parent.projectID||s.location.directory!==x.parent.location.directory||!s.execution)return yield* refuse('Current parent Task repair custody unavailable')
 const execution=s.execution,child=yield* storedTaskChild(s,x),publication=yield* s.publication(x.parent).pipe(Effect.mapError(e=>refuse(e.reason)))
 const before=Effect.gen(function*(){
  if(!BoardPlanningHost.taskRepairPrepareEnabled())return yield* refuse('Native Task correction preparation disabled')
  if(!(yield* BoardNativeProgression.prerequisites(s.db,x.issueID)))return yield* refuse('Required native WP dependency not officially closed')
  const live=yield* storedTaskChild(s,x)
  if(!same(live.location,child.location)||live.id!==child.id)return yield* refuse('Exact Task correction placement changed')
 }).pipe(Effect.asVoid,Effect.mapError(held),Effect.catchDefect(()=>Effect.fail(new RelayWorkflowBinding.Held({reason:'BOARD_TASK_REPAIR_PREPARE_HELD'}))))
 const queued=yield* s.withChild(x.directory,relay=>Effect.gen(function*(){
  const op={...s,execution,publication,relay}
  if(x.run.phase==='review-recorded'){
   const permission=yield* Effect.serviceOption(PermissionV2.Service),processes=yield* Effect.serviceOption(AppProcess.Service)
   if(!relay.transition||Option.isNone(permission)||Option.isNone(processes))return yield* refuse('Actual native repair grading runtime unavailable')
   yield* before.pipe(Effect.mapError(e=>refuse(e.detail??e.reason)))
   yield* BoardNativeTaskMandate.prepareTaskRepair({...op,relay:{...relay,transition:relay.transition},permission:permission.value,processes:processes.value},x.request,before)
  }
  yield* before.pipe(Effect.mapError(e=>refuse(e.detail??e.reason)))
  const current=yield* repairSource(s,coreProjectID,issueID,input),run=current.run
  if(run.repair?.action.reviewEventID!==input.reviewEventID)return yield* refuse('Exact signed native Task correction checkpoint required')
  if(run.phase==='queued'){
   // ACK replay after committed queue; never repeat negative grade, stage or wake.
   const rows=BoardNative.cardJournalEntries(current.history).filter(e=>e.event.issueID===x.issueID&&e.event.commandID===BoardNative.taskRoundCommandID('task-queued',run)&&e.event.action.kind==='task-queued'&&e.event.action.taskID===x.taskID&&e.event.action.mandateID===run.mandateID&&e.event.action.expectedTaskRevision+1===run.revision&&e.event.action.promptID===run.promptID&&e.event.action.admittedSeq===run.admittedSeq&&e.event.action.sessionID===run.sessionID&&e.event.actor.kind==='seat'&&e.event.actor.seat==='maestro'&&e.event.actor.sessionID===x.parent.id)
   if(rows.length!==1||!run.promptID||run.admittedSeq===undefined)return yield* refuse('Unique exact retained repair queue required')
   const q=yield* SessionInput.find(s.db,SessionMessage.ID.make(run.promptID))
   if(!q||q.sessionID!==run.sessionID||q.admittedSeq!==run.admittedSeq||q.delivery!=='queue')return yield* refuse('Retained repair input differs')
   return {sessionID:run.sessionID,promptID:run.promptID,admittedSeq:run.admittedSeq,eventID:rows[0]!.id}
  }
  if(run.phase!=='repair-prepared')return yield* refuse('Exact prepared repair required')
  return yield* BoardNativeTaskMandate.stageExecution({...s,relay},current.request)
 }),child.location).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
 if(queued.sessionID!==x.run.sessionID)return yield* refuse('Task correction queue identity differs')
 return {kind:'task-repair-queued' as const,status:'queued' as const,coreProjectID,projectID:x.projectID,issueID:x.issueID,taskID:x.taskID,reviewEventID:input.reviewEventID,expectedTaskRevision:input.expectedTaskRevision,mandateID:x.run.mandateID,sessionID:queued.sessionID,promptID:queued.promptID,admittedSeq:queued.admittedSeq,eventID:queued.eventID,wakeRequested:false as const} satisfies S.NativeTaskRepairPrepareReceipt
}))

export const acceptTask=(s:GradeReconcilePorts,coreProjectID:string,issueID:string,input:S.NativeTaskAcceptInput)=>preparationLocks.withLock(JSON.stringify([coreProjectID,input.projectID,issueID]))(Effect.gen(function*(){
 const x=yield* acceptanceSource(s,coreProjectID,issueID,input)
 if(s.location.project.id!==x.parent.projectID||s.location.directory!==x.parent.location.directory)return yield* refuse('Current parent Task acceptance Location changed')
 const receipt=(r:{eventID:string;taskID:string;commitSHA:string;acceptedRef:string;status:'accepted'})=>({kind:'task-accepted' as const,status:r.status,coreProjectID,projectID:x.projectID,issueID:x.issueID,taskID:x.request.taskID,gradeEventID:x.request.gradeEventID,expectedTaskRevision:input.expectedTaskRevision,mandateID:x.request.mandateID,eventID:r.eventID,commitSHA:r.commitSHA,acceptedRef:r.acceptedRef}) satisfies S.NativeTaskAcceptReceipt
 if(x.historical){
  const prior=yield* BoardNativeTaskMandate.readAcceptedTask(s,x.request)
  if(!prior||prior.taskID!==x.request.taskID)return yield* refuse('Historical official Task acceptance proof missing')
  return receipt(prior)
 }
 if(!s.execution)return yield* refuse('Actual native Task acceptance custody unavailable')
 const execution=s.execution,publication=yield* s.publication(x.parent).pipe(Effect.mapError(e=>refuse(e.reason)))
 const result=yield* s.withChild(x.directory,relay=>BoardNativeTaskMandate.acceptTask({...s,execution,relay:{holder:relay.holder,currentStep:relay.currentStep,settledReceipt:relay.settledReceipt},publication},x.request)).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
 if(result.taskID!==x.request.taskID)return yield* refuse('Exact official Task acceptance differs')
 return receipt(result)
}))

export const prepareWPIntegration=(s:Ports,coreProjectID:string,issueID:string,input:S.NativeWPIntegrationPrepareInput,chooseGeneralModel:(frozen?:Model.Ref)=>Effect.Effect<Model.Ref,unknown>)=>preparationLocks.withLock(JSON.stringify([coreProjectID,input.projectID,issueID]))(Effect.gen(function*(){
 const x=yield* wpIntegrationSource(s,coreProjectID,issueID,input)
 if(s.location.project.id!==x.parent.projectID||s.location.directory!==x.parent.location.directory)return yield* refuse('Current parent WP integration Location changed')
 const accepted=yield* BoardNativeTaskMandate.readAcceptedTask(s,x.request)
 if(!accepted||accepted.eventID!==x.acceptanceEventID)return yield* refuse('Exact terminal official Task acceptance proof unavailable')
 const wp={planRef:x.request.planRef,validationRef:x.request.validationRef}
 const chain=yield* BoardNativeTaskMandate.composeWPChain(s,wp)
 if(chain.proof.acceptances.at(-1)?.acceptanceEventID!==x.acceptanceEventID||chain.proof.acceptances.at(-1)?.taskID!==x.taskID)return yield* refuse('Exact terminal WP chain receipt differs')
 const live=yield* BoardNative.currentWPChain(s.db,{boardProjectID:x.projectID,issueID:x.issueID,chainRef:chain.chainRef}).pipe(Effect.mapError(e=>refuse(e.message)))
 const pin=yield* BoardNative.wpIntegrationChildPin(s.db,chain.chainRef,live.parent).pipe(Effect.mapError(e=>refuse(e.message)))
 const original=live.state.wpChainGeneral?.action.model??pin?.model
 if(live.state.wpChainGeneral&&(!pin||!same(pin.model,original)||pin.row.id!==live.state.wpChainGeneral.action.sessionID))return yield* refuse('Exact original General integration child missing')
 const chosen=yield* chooseGeneralModel(original).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
 if(original&&!same(original,chosen))return yield* refuse('Retained General integration model changed')
 const publication=yield* s.publication(x.parent).pipe(Effect.mapError(e=>refuse(e.reason)))
 if(!live.leaf.placement)return yield* refuse('Exact terminal Task placement missing')
 const queued=yield* s.withChild(live.leaf.placement.directory,relay=>BoardNativeTaskMandate.stageWPIntegration({...s,relay:{settledReceipt:relay.settledReceipt},publication},{...wp,model:chosen})).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
 if(queued.chainRef!==chain.chainRef||queued.sessionID!==BoardNative.wpIntegrationSessionID(chain.chainRef,chosen))return yield* refuse('Exact General queue receipt differs')
 return {kind:'wp-integration-queued' as const,status:queued.status,coreProjectID,projectID:x.projectID,issueID:x.issueID,taskID:x.taskID,acceptanceEventID:x.acceptanceEventID,expectedTaskRevision:x.expectedTaskRevision,chainEventID:chain.eventID,chainRef:chain.chainRef,bindEventID:queued.bindEventID,sessionID:queued.sessionID,promptID:queued.promptID,admittedSeq:queued.admittedSeq,eventID:queued.eventID,wakeRequested:false as const} satisfies S.NativeWPIntegrationPrepareReceipt
}))

export const reconcileWPAssessment=(s:Ports,coreProjectID:string,issueID:string,input:S.NativeWPAssessmentReconcileInput)=>preparationLocks.withLock(JSON.stringify([coreProjectID,input.projectID,issueID]))(Effect.gen(function*(){
 const x=yield* wpAssessmentSource(s,coreProjectID,issueID,input)
 if(s.location.project.id!==x.parent.projectID||s.location.directory!==x.parent.location.directory)return yield* refuse('Current parent WP assessment Location changed')
 const result=x.historical?yield* BoardNativeTaskMandate.readWPAssessment(s,x.request):yield* Effect.gen(function*(){
  const publication=yield* s.publication(x.parent).pipe(Effect.mapError(e=>refuse(e.reason)))
  return yield* s.withChild(x.directory,relay=>BoardNativeTaskMandate.recordRetainedWPAssessment({...s,relay:{settledReceipt:relay.settledReceipt},publication},x.request)).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
 })
 return yield* wpAssessmentReceipt(x,input,result)
}))
const wpAssessmentReceipt=Effect.fnUntraced(function*(x:Effect.Success<ReturnType<typeof wpAssessmentSource>>,input:S.NativeWPAssessmentReconcileInput,result:Effect.Success<ReturnType<typeof BoardNativeTaskMandate.readWPAssessment>>){
 if(!result||result.chainRef!==x.chainRef||result.sessionID!==x.sessionID)return yield* refuse('Exact retained General assessment missing')
 return {kind:'wp-assessment-recorded' as const,status:result.status,coreProjectID:x.coreProjectID,projectID:x.projectID,issueID:x.issueID,queueEventID:input.queueEventID,expectedRevision:input.expectedRevision,chainRef:x.chainRef,sessionID:result.sessionID,eventID:result.eventID,replyID:result.replyID,reportHash:result.reportHash,verdict:result.report.verdict,coverage:'declared-controls-only' as const} satisfies S.NativeWPAssessmentReconcileReceipt
})
export const startWPAssessment=(s:Ports,execution:SessionExecution.Interface,coreProjectID:string,issueID:string,input:S.NativeWPAssessmentReconcileInput,validateModel:(parent:Effect.Success<ReturnType<typeof wpAssessmentSource>>['parent'],frozen:Model.Ref)=>Effect.Effect<Model.Ref,unknown>)=>preparationLocks.withLock(JSON.stringify([coreProjectID,input.projectID,issueID]))(Effect.gen(function*(){
 if(!BoardPlanningHost.startWPAssessmentEnabled())return yield* refuse('Native WP assessment start disabled')
 const x=yield* wpAssessmentSource(s,coreProjectID,issueID,input)
 if(s.location.project.id!==x.parent.projectID||s.location.directory!==x.parent.location.directory)return yield* refuse('Current parent WP assessment Location changed')
 if(x.historical)return yield* wpAssessmentReceipt(x,input,yield* BoardNativeTaskMandate.readWPAssessment(s,x.request))
 const publication=yield* s.publication(x.parent).pipe(Effect.mapError(e=>refuse(e.reason)))
 return yield* s.withChild(x.directory,relay=>Effect.gen(function*(){
  const op={...s,relay:{settledReceipt:relay.settledReceipt},publication}
  const prior=yield* Effect.exit(BoardNativeTaskMandate.recordRetainedWPAssessment(op,x.request))
  if(Exit.isSuccess(prior))return yield* wpAssessmentReceipt(x,input,prior.value)
  const general=yield* s.store.get(SessionV2.ID.make(x.sessionID))
  if(!general||general.agent!=='general'||general.parentID!==x.parent.id||general.projectID!==x.parent.projectID||general.time.archived!==undefined||!same(general.location,x.parent.location)||!same(general.model,x.request.model))return yield* refuse('Exact persisted General assessment child required')
  const chosen=yield* validateModel(x.parent,x.request.model).pipe(Effect.mapError(e=>refuse(String(e))))
  if(!same(chosen,x.request.model))return yield* refuse('Exact prepared General model unavailable')
  const before=Effect.gen(function*(){
   if(!BoardPlanningHost.startWPAssessmentEnabled())return yield* refuse('Native WP assessment start disabled')
   const live=yield* s.store.get(general.id)
   if(!live||live.time.archived!==undefined||live.agent!=='general'||live.parentID!==x.parent.id||live.projectID!==x.parent.projectID||!same(live.location,general.location)||!same(live.model,general.model))return yield* refuse('General assessment custody changed')
  }).pipe(Effect.asVoid,Effect.catchDefect(()=>Effect.fail(refuse('General assessment custody held'))))
  yield* before
  const evaluated=yield* BoardNativeTaskMandate.runWPIntegration({...op,execution},x.request,before)
  return yield* wpAssessmentReceipt(x,input,evaluated)
 })).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
}))
export const closeWP=(s:Ports,coreProjectID:string,issueID:string,input:S.NativeWPCloseInput)=>preparationLocks.withLock(JSON.stringify([coreProjectID,input.projectID,issueID]))(Effect.gen(function*(){
 const x=yield* wpCloseSource(s,coreProjectID,issueID,input)
 if(s.location.project.id!==x.parent.projectID||s.location.directory!==x.parent.location.directory)return yield* refuse('Current parent WP closure Location changed')
 let result:Effect.Success<ReturnType<typeof BoardNativeTaskMandate.readWPClosure>>
 if(x.historical)result=yield* BoardNativeTaskMandate.readWPClosure(s,x.request)
 else{
  const publication=yield* s.publication(x.parent).pipe(Effect.mapError(e=>refuse(e.reason)))
  result=yield* s.withChild(x.directory,relay=>BoardNativeTaskMandate.closeWPChain({...s,relay:{settledReceipt:relay.settledReceipt},publication},x.request)).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(String(e))))
 }
 if(!result||result.chainRef!==x.chainRef||result.proof.assessmentEventID!==input.assessmentEventID)return yield* refuse('Exact official WP closure receipt unavailable')
 return {kind:'wp-officially-closed' as const,status:result.status,coreProjectID,projectID:x.projectID,issueID:x.issueID,assessmentEventID:input.assessmentEventID,expectedRevision:input.expectedRevision,chainRef:result.chainRef,eventID:result.eventID,receiptRef:result.receiptRef,commitSHA:result.proof.commitSHA,packageObservationID:result.proof.packageObservationID,policyHash:result.proof.policyHash} satisfies S.NativeWPCloseReceipt
}))
