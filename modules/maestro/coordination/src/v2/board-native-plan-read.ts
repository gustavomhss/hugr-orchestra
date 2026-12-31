export * as BoardNativePlanRead from './board-native-plan-read'
import {isDeepStrictEqual as same} from 'node:util'
import {Effect,Option} from 'effect'
import type {Board as S} from '@orchestra/schema/board'
import {MaestroEvent} from '@orchestra/schema/maestro-event'
import {Board} from '@orchestra/core/board/board'
import {BoardNative} from '@orchestra/core/board/native'
import {BoardPlanningHost} from '@orchestra/core/board/planning-host'
import {BoardTaskWorkflowMandate} from '@orchestra/core/board/task-workflow-mandate'
import {EventV2} from '@orchestra/core/event'
import type {MaestroChainTools} from './tools/chain'
import {GovernanceRecordsV2} from './governance/records'
import {SessionInput,SessionV2} from '@orchestra/core/session'
import {SessionMessage} from '@orchestra/schema/session-message'
import {BoardNativeProgression} from './board-native-progression'
import {BoardNativeReviewBlocked} from './board-native-review-blocked'
import {BoardNativeReview} from './board-native-review'
import {BoardNativeValidation} from './board-native-validation'
import {MaestroPlanningTools} from './tools/planning'
import {MaestroReviewRecords} from './tools/review-records'
import {WorkflowRecordsV2} from './workflow/records'
import {validateWorkContract,workContractSections} from '../work-contract'
type Services=Pick<MaestroChainTools.Services,'db'|'store'|'events'>&{board:Pick<Board.Interface,'nativeProject'>}
const refuse=()=>new Board.RefusedError({message:'Recorded native plan evidence could not be verified.'})
export const read=Effect.fn('BoardNativePlanRead.read')(function*(s:Services,coreProjectID:string,issueID:string,through:number){
 const project=yield* s.board.nativeProject(coreProjectID)
 if(project.kind==='conflict')return yield* new Board.RefusedError({message:'Selected Board association is ambiguous.'})
 if(project.kind!=='bound')return yield* new Board.NotFoundError({message:'No Board for selected Orchestra project.'})
 const card=project.cards.find(c=>c.issue.id===issueID);if(!card)return yield* new Board.NotFoundError({message:'Work package is not in the selected project.'})
 const base={coreProjectID,projectID:project.project.id,issueID:card.issue.id,through}
 const projectHistory=yield* BoardNative.readProjectJournalEntries(s.db,project.project.id,through)
 const history=BoardNative.cardJournalEntries(projectHistory)
 if(projectHistory.at(-1)?.seq!==through)return yield* new Board.RefusedError({message:'Plan cursor outside available project prefix.'})
 const state=BoardNative.projectedProject(projectHistory).cards.get(card.issue.id)
 if(!state?.planRef)return {...base,kind:'not-planned' as const}
 const candidate=state.planRef
 const plan=yield* GovernanceRecordsV2.readWorkflowRevision(s.db,candidate).pipe(Effect.mapError(()=>refuse()))
 if(plan.revision!=='v4'||!BoardNative.isPlanningSession(plan.upstreamAttribution.authorSessionID))return {...base,kind:'unsupported' as const}
 const a=plan.upstreamAttribution
 if(plan.id!==candidate||plan.sessionID!==state.authoritySessionID||a.parentSessionID!==state.authoritySessionID||a.projectID!==coreProjectID||plan.workflowBinding.publication.projectID!==coreProjectID||a.dispatch.boardProjectID!==project.project.id||a.dispatch.issueID!==card.issue.id)return yield* refuse()
 const readyRows=history.filter(r=>r.event.issueID===card.issue.id&&r.event.action.kind==='result'&&r.event.action.outcome==='plan-ready'&&r.event.action.candidateRef===candidate)
 if(readyRows.length!==1)return yield* refuse();const ready=readyRows[0]!,e=ready.event,action=e.action
 const priorProjection=BoardNative.projectedProject(projectHistory.filter(r=>r.seq<ready.seq));if((plan.wpAcceptancePin&&BoardNative.isOwnerWPPolicyRef(plan.wpAcceptancePin.policy.policyRef)||priorProjection.wpPolicies.has(card.issue.id))&&!BoardNative.ownerWPPolicyPinMatches(priorProjection,card.issue.id,plan.wpAcceptancePin))return yield* refuse()
 const pre=BoardNative.projectedStates(history.filter(r=>r.seq<ready.seq)).get(card.issue.id)
 const dispatch=history.find(r=>r.id===a.dispatch.eventID)
 if(action.kind!=='result'||action.outcome!=='plan-ready'||action.receiptRef!==candidate||action.requiresMandate!==true||action.sessionID!==a.authorSessionID||e.from!=='archie-plan'||e.to!=='lucy-plan'||e.actor.kind!=='seat'||e.actor.seat!=='archie'||e.actor.sessionID!==a.authorSessionID||e.actor.messageID!==a.authorMessageID||!e.actor.model||!pre||pre.revision!==e.revision-1||pre.authoritySessionID!==plan.sessionID||pre.bindings.archie!==a.authorSessionID||!same(pre.bindingModels.archie,e.actor.model)||!dispatch||dispatch.event.issueID!==card.issue.id||dispatch.event.revision!==pre.revision||dispatch.seq>=ready.seq)return yield* refuse()
 const validationID='evt_maestro_validation_'+MaestroReviewRecords.hash([plan.sessionID,'board-wp-'+plan.revisionHash])
 const validation=yield* BoardNativeValidation.verifyHistorical(s,plan.id,validationID).pipe(Effect.mapError(()=>refuse()))
 const contract=validateWorkContract({kind:'work-package',body:validation.workCard});if(contract.status!=='VALID')return yield* refuse()
 const reviews=history.filter(r=>r.seq>ready.seq&&r.event.issueID===card.issue.id&&r.event.from==='lucy-plan'&&r.event.action.kind==='result'&&(r.event.action.outcome==='review-pass'||r.event.action.outcome==='review-fix')&&r.event.action.candidateRef===candidate)
 if(reviews.length>1)return yield* refuse()
 let review:Extract<S.NativePlanRead,{kind:'verified'}>['review']={status:'pending',eventID:null,receiptID:null,findings:[],blockers:[]}
 if(reviews.length===1){const rv=reviews[0]!,event=rv.event,act=event.action
  if(act.kind!=='result'||(act.outcome!=='review-pass'&&act.outcome!=='review-fix')||event.actor.kind!=='seat'||event.actor.seat!=='lucy'||!event.actor.sessionID||!event.actor.model||act.sessionID!==event.actor.sessionID)return yield* refuse()
  const approval=act.outcome==='review-pass';if(event.to!==(approval?'backend':'archie-plan')||(approval?state.planReviewRef!==act.receiptRef:state.planReviewRef!==undefined))return yield* refuse()
  const raw=yield* GovernanceRecordsV2.row(s.db,act.receiptRef);const recorded=yield* WorkflowRecordsV2.review(s.db,act.receiptRef);const context=yield* GovernanceRecordsV2.readContext(s.db,validation.contextRecordID)
  if(!raw||raw.type!==EventV2.versionedType(MaestroEvent.Review.ReceivedV2.type,2)||raw.aggregate_id!==plan.sessionID||!recorded||recorded.stage!=='plan'||recorded.verdict!==(approval?'APPROVE':'FIX_FIRST')||recorded.sessionID!==plan.sessionID||recorded.projectID!==coreProjectID||recorded.validationRecordID!==validation.id||recorded.workCardHash!==validation.workCardHash||recorded.rosterHash!==validation.rosterHash||recorded.grantHash!==validation.grantHash||recorded.reviewPolicyHash!==validation.reviewPolicyHash||recorded.routedMemberID!==validation.routedMemberID||!same(recorded.actor,MaestroReviewRecords.actor({id:plan.sessionID,projectID:coreProjectID},'lucy'))||!context||recorded.artifact.workCardHash!==validation.workCardHash||recorded.artifact.headSHA!==context.headSHA||recorded.artifact.baseSHA!==validation.reviewBaseSHA||(!approval&&act.feedback!==MaestroReviewRecords.planFeedback(recorded)))return yield* refuse()
  const origin=yield* MaestroReviewRecords.verifyBoardOrigin(s,act.receiptRef,{sessionID:plan.sessionID,boardProjectID:project.project.id,issueID:card.issue.id,stage:'plan',validationRecordID:validation.id,candidateRef:candidate,reviewerSessionID:event.actor.sessionID,model:event.actor.model}).pipe(Effect.mapError(()=>refuse()))
  const bind=history.find(r=>r.id===origin.bindEventID);if(origin.dispatchEventID!==ready.id||!bind||bind.seq<=ready.seq||bind.seq>=rv.seq||origin.assistantMessageID!==event.actor.messageID||origin.toolCallID!==event.actor.callID)return yield* refuse()
  review={status:approval?'recorded-approval':'changes-requested',eventID:rv.id,receiptID:act.receiptRef,blockers:[],findings:recorded.findings.map(f=>({path:f.path,line:f.line,message:f.message,severity:f.severity??null}))}
 }else{
  if(state.planReviewRef)return yield* refuse()
  const blocks=history.filter(r=>r.seq>ready.seq&&r.event.issueID===card.issue.id&&(r.event.commandID.startsWith('board-review-blocked-'+ready.id+'-')||r.event.commandID.startsWith('board-review-reject-'+ready.id+'-')))
  const last=blocks.at(-1)
  if(last?.event.commandID.startsWith('board-review-reject-'+ready.id+'-')){
    const x=yield* BoardNativeReview.recordedPlanSource(s,{coreProjectID,boardProjectID:project.project.id,issueID:card.issue.id,eventID:ready.id,revision:ready.event.revision,through:last.seq}).pipe(Effect.mapError(()=>refuse()))
    const proof=yield* BoardNativeReview.readRecordedPlanOutcome(s,x).pipe(Effect.mapError(()=>refuse()))
    if(!proof||proof.disposition!=='escalate'||proof.eventID!==last.id)return yield* refuse()
    const recorded=yield* WorkflowRecordsV2.review(s.db,proof.receiptID)
    if(!recorded)return yield* refuse()
    review={status:'rejected',eventID:last.id,receiptID:proof.receiptID,blockers:[],findings:recorded.findings.map(f=>({path:f.path,line:f.line,message:f.message,severity:f.severity??null}))}
  }else if(last){
    const b=last.event,prev=BoardNative.projectedStates(history.filter(r=>r.seq<last.seq)).get(card.issue.id)
    if(b.from!=='lucy-plan'||b.to!=='lucy-plan'||b.action.kind!=='message'||b.action.toSeat!=='maestro'||b.actor.kind!=='seat'||b.actor.seat!=='lucy'||!b.actor.sessionID||!b.actor.model||prev?.reviewCandidate!==candidate||prev.bindings.lucy!==b.actor.sessionID||!same(prev.bindingModels.lucy,b.actor.model))return yield* refuse()
    const proof=yield* BoardNativeReviewBlocked.readRetained(s,{lead:SessionV2.ID.make(b.actor.sessionID),authoritySessionID:plan.sessionID,dispatchEventID:ready.id,validationRecordID:validation.id,boardProjectID:project.project.id,issueID:card.issue.id,candidateRef:candidate,stage:'plan',model:b.actor.model}).pipe(Effect.mapError(()=>refuse()))
    if(!proof||!same(proof.actor,b.actor)||b.commandID!=='board-review-blocked-'+ready.id+'-'+proof.sourceReplyID||b.action.text!==BoardNativeReviewBlocked.message(proof))return yield* refuse()
    review={status:'blocked',eventID:last.id,receiptID:null,findings:[],blockers:proof.blockers.map(b=>({kind:b.kind,reason:b.reason,ref:b.ref??null}))}
  }
 }
 const authored=yield* MaestroPlanningTools.readBoardDefinition(s,plan).pipe(Effect.mapError(()=>refuse()))
 if(authored.workCard!==validation.workCard)return yield* refuse()
 const expected=authored.tasks?BoardNative.taskGraphFromWorkCard(project.project.id,card.issue.id,validation.id,validation.workCard):undefined
 if(action.taskGraph&&(!expected||!same(action.taskGraph,expected)||!same(state.taskGraph,action.taskGraph)))return yield* refuse()
 if(!action.taskGraph&&state.taskGraph)return yield* refuse()
 const claim=project.campaigns.find(c=>c.activeWPIDs.includes(card.issue.id))
 const taskActions=BoardPlanningHost.taskPrepareEnabled()&&project.through===through&&project.project.status==='active'&&project.project.githubRepo===null&&project.project.budgetUsd===null&&!card.issue.paused&&!card.issue.holdBeforeMerge&&card.native?.planRef===candidate&&state.column==='backend'&&!state.decisionID&&!state.mandate&&!state.wpChain&&!!state.taskGraph&&!!plan.taskWorkflowBindings&&review.status==='recorded-approval'&&!!review.eventID&&!!claim&&claim.authoritySessionID===state.authoritySessionID&&claim.budgetUsd===null&&!!BoardNative.taskCampaignAuthority(projectHistory,card.issue.id,state.authoritySessionID,claim.campaignID)&&BoardNative.activeOwnerWPPolicyPin(BoardNative.projectedProject(projectHistory),card.issue.id,plan.wpAcceptancePin)&&(yield* BoardNativeProgression.prerequisites(s.db,card.issue.id))
 const tasks:NonNullable<Extract<S.NativePlanRead,{kind:"verified"}>["tasks"]>[number][]|null=authored.tasks?[]:null
 for(const t of authored.tasks??[]){
  const {workCard:_,workflow:__,execution,...task}=t
  const publicTask={id:task.id,key:task.key,title:task.title,goal:task.goal,dependsOn:task.dependsOn,sections:task.sections}
  const executionWorkflow=execution?{documentID:execution.publication.documentID,versionID:execution.publication.activeVersionID,materializationDigest:execution.materialization.digest,writePaths:execution.writePaths}:undefined
  const run=action.taskGraph?state.taskRuns?.[task.id]:undefined
  let taskAdmission: {eventID:string;promptID:string;admittedSeq:number}|undefined,queuedRevision:number|undefined
  if(run?.promptID!==undefined&&run.admittedSeq!==undefined){
   const rows=history.filter(r=>r.event.issueID===card.issue.id&&r.event.action.kind==='task-queued'&&r.event.action.taskID===task.id&&r.event.action.mandateID===run.mandateID&&r.event.action.promptID===run.promptID&&r.event.action.admittedSeq===run.admittedSeq)
   if(rows.length!==1)return yield* refuse()
   taskAdmission={eventID:rows[0]!.id,promptID:run.promptID,admittedSeq:run.admittedSeq}
   const queued=rows[0]!.event.action;if(queued.kind!=='task-queued')return yield* refuse();queuedRevision=queued.expectedTaskRevision+1
  }
  let taskTurn:NonNullable<Extract<S.NativePlanRead,{kind:"verified"}>["tasks"]>[number]["taskTurn"]
  if(run?.turn){
   const rows=history.filter(r=>r.event.issueID===card.issue.id&&r.event.action.kind==='task-turn-recorded'&&r.event.action.taskID===task.id&&r.event.action.mandateID===run.mandateID&&r.event.action.position===run.turn!.position&&same(r.event.action.receipt,run.turn!.receipt))
   if(rows.length!==1)return yield* refuse()
   taskTurn={eventID:rows[0]!.id,position:run.turn.position,receipt:run.turn.receipt}
  }
  let taskHeld:NonNullable<Extract<S.NativePlanRead,{kind:"verified"}>["tasks"]>[number]["taskHeld"]
  if(run?.held){
   const rows=history.filter(r=>r.event.issueID===card.issue.id&&r.event.action.kind==='task-turn-held'&&r.event.action.taskID===task.id&&r.event.action.mandateID===run.mandateID&&r.event.action.position===run.held!.position&&same(r.event.action.receipt,run.held!.receipt))
   if(rows.length!==1)return yield* refuse()
   taskHeld={eventID:rows[0]!.id,position:run.held.position,receipt:run.held.receipt}
  }
  let taskCandidate:NonNullable<Extract<S.NativePlanRead,{kind:"verified"}>["tasks"]>[number]["taskCandidate"]
  if(run?.candidate){
   const rows=history.filter(r=>r.event.issueID===card.issue.id&&r.event.action.kind==='task-candidate-recorded'&&r.event.action.taskID===task.id&&r.event.action.mandateID===run.mandateID&&r.event.action.position===run.candidate!.position&&same(r.event.action.receipt,run.candidate!.receipt))
   if(rows.length!==1)return yield* refuse()
   taskCandidate={eventID:rows[0]!.id,position:run.candidate.position,receipt:run.candidate.receipt}
  }
  let taskReview:NonNullable<Extract<S.NativePlanRead,{kind:"verified"}>["tasks"]>[number]["taskReview"]
  if(run?.review){
   const rows=history.filter(r=>r.event.issueID===card.issue.id&&r.event.action.kind==='task-review-bind'&&r.event.action.taskID===task.id&&r.event.action.mandateID===run.mandateID&&r.event.action.candidateEventID===run.review!.candidateEventID&&r.event.action.reviewerSessionID===run.review!.reviewerSessionID&&same(r.event.action.model,run.review!.model))
   if(rows.length!==1)return yield* refuse()
   taskReview={eventID:rows[0]!.id,...run.review}
  }
let taskReviewBlocked:NonNullable<Extract<S.NativePlanRead,{kind:"verified"}>["tasks"]>[number]["taskReviewBlocked"]
if(run?.reviewBlocked){
 const x=run.reviewBlocked
 const rows=history.filter(r=>r.event.issueID===card.issue.id&&r.event.action.kind==='task-review-blocked'&&r.event.action.taskID===task.id&&r.event.action.mandateID===run.mandateID&&r.event.action.planRef===candidate&&r.event.action.sessionID===run.sessionID&&r.event.action.candidateEventID===x.candidateEventID&&r.event.action.reviewerSessionID===x.reviewerSessionID&&r.event.action.expectedTaskRevision+1===run.reviewBlockedRevision&&same(r.event.action.receipt,x.receipt))
 if(rows.length!==1||!taskReview||!taskCandidate||run.reviewResult||x.candidateEventID!==taskCandidate.eventID||x.reviewerSessionID!==taskReview.reviewerSessionID||rows[0]!.event.actor.kind!=='seat'||rows[0]!.event.actor.seat!=='maestro'||rows[0]!.event.actor.sessionID!==plan.sessionID)return yield* refuse()
 const actual=yield* BoardNative.taskReviewBlockedNativeProof(s.db,{authoritySessionID:plan.sessionID,projectID:coreProjectID,boardProjectID:project.project.id,issueID:card.issue.id,validationRecordID:validation.id,candidateEventID:taskCandidate.eventID,candidateRef:taskCandidate.receipt.artifactRef,taskID:task.id,mandateID:run.mandateID,definitionHash:run.definitionHash,reviewerSessionID:taskReview.reviewerSessionID,model:taskReview.model}).pipe(Effect.mapError(()=>refuse()))
 if(!same(actual,x.receipt))return yield* refuse()
 taskReviewBlocked={eventID:rows[0]!.id,...x}
}
  let taskReviewResult:NonNullable<Extract<S.NativePlanRead,{kind:"verified"}>["tasks"]>[number]["taskReviewResult"]
  if(run?.reviewResult){
   const x=run.reviewResult
   const rows=history.filter(r=>r.event.issueID===card.issue.id&&r.event.action.kind==='task-review-recorded'&&r.event.action.taskID===task.id&&r.event.action.mandateID===run.mandateID&&r.event.action.planRef===candidate&&r.event.action.sessionID===run.sessionID&&r.event.action.candidateEventID===run.review?.candidateEventID&&r.event.action.reviewerSessionID===run.review?.reviewerSessionID&&r.event.action.expectedTaskRevision+1===run.reviewResultRevision&&r.event.action.reviewReceiptID===x.reviewReceiptID&&r.event.action.verdict===x.verdict&&same(r.event.action.settlement,x.settlement)&&same(r.event.action.receipt,x.receipt))
   if(rows.length!==1||!taskReview||!taskCandidate||!run.placement||!execution||rows[0]!.event.actor.kind!=='seat'||rows[0]!.event.actor.seat!=='maestro'||rows[0]!.event.actor.sessionID!==plan.sessionID)return yield* refuse()
   const saved=yield* MaestroReviewRecords.readTaskReview(s.db,x.reviewReceiptID)
   if(!saved||saved.verdict!==x.verdict||saved.taskOrigin.task.definitionHash!==run.definitionHash)return yield* refuse()
   const c=taskCandidate.receipt
   yield* MaestroReviewRecords.verifyTaskOrigin(s,x.reviewReceiptID,{sessionID:plan.sessionID,projectID:coreProjectID,boardProjectID:project.project.id,issueID:card.issue.id,validationRecordID:validation.id,workCardHash:validation.workCardHash,reviewPolicyHash:validation.reviewPolicyHash,planRef:plan.id,bindEventID:taskReview.eventID,reviewerSessionID:taskReview.reviewerSessionID,model:taskReview.model,artifact:{scope:{taskID:task.id,mandateID:run.mandateID,definitionHash:run.definitionHash,candidateEventID:taskCandidate.eventID},leadSessionID:SessionV2.ID.make(taskReview.reviewerSessionID),reviewSettings:saved.taskOrigin.reviewSettings,artifactRef:c.artifactRef,worktree:run.placement.directory,baseSHA:c.baseSHA,headSHA:c.tree,sha256:c.sha256,changedPaths:c.changedPaths,writePaths:execution.writePaths,taskContract:{title:t.title,goal:t.goal,workCard:t.workCard}}}).pipe(Effect.mapError(()=>refuse()))
   const actual=yield* BoardNative.taskReviewNativeProof(s.db,x.reviewReceiptID).pipe(Effect.mapError(()=>refuse()))
   if(!same(actual,x.receipt))return yield* refuse()
   taskReviewResult={eventID:rows[0]!.id,reviewReceiptID:x.reviewReceiptID,verdict:x.verdict,receipt:x.receipt,...(x.verdict!=='APPROVE'?{findings:saved.findings.map(f=>({path:f.path,line:f.line,message:f.message,severity:f.severity??null}))}:{})}
  }
  let taskGradeResult:NonNullable<Extract<S.NativePlanRead,{kind:"verified"}>["tasks"]>[number]["taskGradeResult"]
  if(run?.gradeResult){
   const x=run.gradeResult
   const rows=history.filter(r=>r.event.issueID===card.issue.id&&r.event.action.kind==='task-grade-recorded'&&r.event.action.taskID===task.id&&r.event.action.mandateID===run.mandateID&&r.event.action.planRef===candidate&&r.event.action.sessionID===run.sessionID&&r.event.action.expectedTaskRevision+1===run.gradeResultRevision&&r.event.action.candidateEventID===x.candidateEventID&&r.event.action.reviewEventID===x.reviewEventID&&r.event.action.reviewReceiptID===x.reviewReceiptID&&same(r.event.action.settlement,x.settlement)&&same(r.event.action.proof,x.proof))
   if(rows.length!==1||!taskReviewResult||!taskCandidate||x.reviewEventID!==taskReviewResult.eventID||x.reviewReceiptID!==taskReviewResult.reviewReceiptID||x.candidateEventID!==taskCandidate.eventID||!run.reviewResult||!same(x.settlement,run.reviewResult.settlement)||rows[0]!.event.actor.kind!=='seat'||rows[0]!.event.actor.seat!=='maestro'||rows[0]!.event.actor.sessionID!==plan.sessionID||!BoardNative.taskGradeProofValid(x.proof,run,plan.sessionID,coreProjectID))return yield* refuse()
   const pkgID=x.proof.checklist.find(c=>c.host_check==='package-verification')?.event_id;
   if(pkgID?.startsWith('evt_board_package_')){if(!run.sessionID)return yield* refuse();const bound=yield* BoardTaskWorkflowMandate.readTaskBound(s.db,run.sessionID).pipe(Effect.mapError(()=>refuse()));if(bound.origin.boardProjectID!==project.project.id||bound.origin.issueID!==card.issue.id||bound.origin.taskID!==task.id||bound.origin.mandateID!==run.mandateID||bound.origin.definitionHash!==run.definitionHash||bound.origin.validationRecordID!==validation.id||bound.binding.planRevisionID!==plan.id||bound.binding.authoritySessionID!==plan.sessionID)return yield* refuse();yield* BoardNative.readPackageObservation(s.db,pkgID,BoardNative.packageObservationScope(bound,x.candidateEventID,taskCandidate.receipt,x.reviewReceiptID,x.settlement)).pipe(Effect.mapError(()=>refuse()))}
   taskGradeResult={eventID:rows[0]!.id,reviewEventID:x.reviewEventID,reviewReceiptID:x.reviewReceiptID,proof:x.proof}
  }
  let taskAcceptance:NonNullable<Extract<S.NativePlanRead,{kind:'verified'}>['tasks']>[number]['taskAcceptance']
  if(run?.acceptance){
   const x=run.acceptance,rows=history.filter(r=>r.event.issueID===card.issue.id&&r.event.action.kind==='task-accepted'&&r.event.action.taskID===task.id&&r.event.action.mandateID===run.mandateID&&r.event.action.planRef===candidate&&r.event.action.sessionID===run.sessionID&&r.event.action.expectedTaskRevision+1===run.acceptanceRevision&&same(r.event.action.proof,x))
   const grade=history.find(r=>r.id===x.gradeEventID)
   if(rows.length!==1||run.phase!=='accepted'||!taskGradeResult||!taskCandidate||!taskReviewResult||x.gradeEventID!==taskGradeResult.eventID||x.reviewReceiptID!==taskReviewResult.reviewReceiptID||x.candidateEventID!==taskCandidate.eventID||taskGradeResult.proof.evaluation.outcome!=='complete'||taskGradeResult.proof.evaluation.failing.length||x.gradeAnchor!==taskGradeResult.proof.anchor||x.baseSHA!==taskCandidate.receipt.baseSHA||x.tree!==taskCandidate.receipt.tree||x.sha256!==taskCandidate.receipt.sha256||x.candidateRef!==taskCandidate.receipt.artifactRef||!grade||grade.seq>=rows[0]!.seq||grade.event.occurredAt===undefined||rows[0]!.event.actor.kind!=='seat'||rows[0]!.event.actor.seat!=='maestro'||rows[0]!.event.actor.sessionID!==plan.sessionID)return yield* refuse()
   const expected=BoardNative.taskAcceptedCommit({tree:x.tree,baseSHA:x.baseSHA,gradeEventID:grade.id,occurredAt:grade.event.occurredAt})
   if(x.commitSHA!==expected.commitSHA||x.acceptedRef!==BoardNative.taskAcceptedRef({boardProjectID:project.project.id,issueID:card.issue.id,taskID:task.id,mandateID:run.mandateID,gradeEventID:grade.id}))return yield* refuse()
   taskAcceptance={eventID:rows[0]!.id,proof:x}
  }
  const taskDependencyBasis=run?.basis
  if(taskDependencyBasis){
   const basis=BoardNative.taskDependencyBasis(state,projectHistory,card.issue.id,task.id)
   if(!same(basis,taskDependencyBasis)||run?.placement&&run.placement.baseSHA!==basis?.commitSHA)return yield* refuse()
  }
  const actionable=taskActions&&task.dependsOn.every(id=>state.taskRuns?.[id]?.phase==='accepted')
  const taskPrepareCheckpoint=actionable&&(!run||['proposed','placement-reserved','placed','authorized','bound'].includes(run.phase))?{planReviewEventID:review.eventID!,expectedTaskRevision:run?run.mandateRevision-1:-1}:undefined
  let taskStartCheckpoint:NonNullable<Extract<S.NativePlanRead,{kind:'verified'}>['tasks']>[number]['taskStartCheckpoint']
  if(actionable&&BoardPlanningHost.startTaskEnabled()&&run?.phase==='queued'&&taskAdmission&&queuedRevision===run.revision&&run.sessionID){
   const input=yield* SessionInput.find(s.db,SessionMessage.ID.make(taskAdmission.promptID))
   if(input&&input.sessionID===run.sessionID&&input.admittedSeq===taskAdmission.admittedSeq&&input.delivery==='queue')taskStartCheckpoint={queueEventID:taskAdmission.eventID,expectedTaskRevision:queuedRevision,status:input.promotedSeq===undefined?'queued':'promoted'}
  }
  const taskReviewPrepareCheckpoint=actionable&&BoardPlanningHost.taskReviewPrepareEnabled()&&run&&(run.phase==='turn-recorded'||run.phase==='candidate-recorded')&&taskTurn?.receipt.continuations?.length&&run.turnRevision!==undefined?{turnEventID:taskTurn.eventID,expectedTaskRevision:run.turnRevision}:undefined
  const taskReviewStartCheckpoint=actionable&&BoardPlanningHost.startTaskReviewEnabled()&&run?.phase==='review-bound'&&!run.reviewBlocked&&!run.reviewResult&&taskReview&&run.reviewRevision===run.revision?{reviewBindEventID:taskReview.eventID,expectedTaskRevision:run.reviewRevision}:undefined
  let taskRepairPrepareCheckpoint:NonNullable<Extract<S.NativePlanRead,{kind:'verified'}>['tasks']>[number]['taskRepairPrepareCheckpoint']
  if(actionable&&BoardPlanningHost.taskRepairPrepareEnabled()&&run){
   if(run.phase==='review-recorded'&&taskReviewResult?.verdict==='FIX_FIRST'&&run.reviewResultRevision===run.revision)taskRepairPrepareCheckpoint={reviewEventID:taskReviewResult.eventID,expectedTaskRevision:run.reviewResultRevision}
   // A signed repair checkpoint can outlive an interrupted input admission.
   // Reoffer the exact previous review, never another retry or an implied wake.
   if(run.phase==='repair-prepared'){
    const repair=run.repair,priorAction=repair?.action
    if(!repair||!priorAction||repair.revision!==run.revision)return yield* refuse()
    const previous=history.find(e=>e.id===priorAction.reviewEventID&&e.event.issueID===card.issue.id&&e.event.action.kind==='task-review-recorded')
    if(!previous||previous.event.action.kind!=='task-review-recorded'||previous.event.action.verdict!=='FIX_FIRST'||previous.event.action.taskID!==task.id||previous.event.action.mandateID!==run.mandateID||previous.event.action.expectedTaskRevision+1!==priorAction.expectedTaskRevision||previous.event.action.candidateEventID!==priorAction.candidateEventID||previous.event.action.reviewReceiptID!==priorAction.reviewReceiptID||!same(previous.event.action.settlement,priorAction.settlement)||previous.event.actor.kind!=='seat'||previous.event.actor.seat!=='maestro'||previous.event.actor.sessionID!==plan.sessionID)return yield* refuse()
    const at=BoardNative.projectedProject(projectHistory.filter(e=>e.seq<=previous.seq)).cards.get(card.issue.id)?.taskRuns?.[task.id]
    if(!at||at.revision!==priorAction.expectedTaskRevision||!BoardNative.taskRepairProofValid(priorAction.proof,at,plan.sessionID,coreProjectID))return yield* refuse()
    const repairs=history.filter(e=>e.event.issueID===card.issue.id&&e.seq>previous.seq&&e.event.commandID===BoardNative.taskRoundCommandID('task-repair-prepared',at)&&same(e.event.action,priorAction)&&e.event.actor.kind==='seat'&&e.event.actor.seat==='maestro'&&e.event.actor.sessionID===plan.sessionID)
    const native=yield* BoardNative.taskReviewNativeProof(s.db,priorAction.reviewReceiptID).pipe(Effect.mapError(()=>refuse()))
    if(repairs.length!==1||!same(native,previous.event.action.receipt))return yield* refuse()
    taskRepairPrepareCheckpoint={reviewEventID:previous.id,expectedTaskRevision:priorAction.expectedTaskRevision}
   }
  }
  const taskGradeStartCheckpoint=actionable&&BoardPlanningHost.startTaskGradeEnabled()&&run?.phase==='review-recorded'&&taskReviewResult?.verdict==='APPROVE'&&run.reviewResultRevision===run.revision?{reviewEventID:taskReviewResult.eventID,expectedTaskRevision:run.reviewResultRevision}:undefined
  const taskAcceptCheckpoint=actionable&&BoardPlanningHost.taskAcceptEnabled()&&run?.phase==='grade-recorded'&&taskGradeResult?.proof.evaluation.outcome==='complete'&&!taskGradeResult.proof.evaluation.failing.length&&run.gradeResultRevision===run.revision?{gradeEventID:taskGradeResult.eventID,expectedTaskRevision:run.gradeResultRevision}:undefined
  tasks!.push({...publicTask,...(executionWorkflow?{executionWorkflow}:{}),...(run?{taskMandateStatus:run.phase}:{}),...(taskAdmission?{taskAdmission}:{}),...(taskPrepareCheckpoint?{taskPrepareCheckpoint}:{}),...(taskStartCheckpoint?{taskStartCheckpoint}:{}),...(taskReviewPrepareCheckpoint?{taskReviewPrepareCheckpoint}:{}),...(taskReviewStartCheckpoint?{taskReviewStartCheckpoint}:{}),...(taskRepairPrepareCheckpoint?{taskRepairPrepareCheckpoint}:{}),...(taskGradeStartCheckpoint?{taskGradeStartCheckpoint}:{}),...(taskAcceptCheckpoint?{taskAcceptCheckpoint}:{}),...(taskTurn?{taskTurn}:{}),...(taskHeld?{taskHeld}:{}),...(taskCandidate?{taskCandidate}:{}),...(taskReview?{taskReview}:{}),...(taskReviewBlocked?{taskReviewBlocked}:{}),...(taskReviewResult?{taskReviewResult}:{}),...(taskGradeResult?{taskGradeResult}:{}),...(taskAcceptance?{taskAcceptance}:{}),...(taskDependencyBasis?{taskDependencyBasis}:{}),definitionStatus:review.status==='recorded-approval'?'plan-approved' as const:review.status==='changes-requested'?'repair-requested' as const:'proposed' as const,executionReadiness:!action.taskGraph?'graph-unqualified' as const:review.status==='changes-requested'?'changes-required' as const:review.status!=='recorded-approval'?'awaiting-plan-review' as const:task.dependsOn.every(id=>state.taskRuns?.[id]?.phase==='accepted')?'dependencies-satisfied' as const:'waiting-for-closure' as const})
 }
 let wpAssessment:Extract<S.NativePlanRead,{kind:'verified'}>['wpAssessment'];const g=state.wpChainGeneral;
 if(g?.assessment){const a=g.assessment.action,c=state.wpChain,q=g.queued;if(!c||!q||c.proof.planRef!==plan.id||c.proof.validationRef!==validation.id||a.chainRef!==c.chainRef||a.sessionID!==g.action.sessionID||a.sessionID!==BoardNative.wpIntegrationSessionID(c.chainRef,g.action.model)||a.bindEventID!==q.action.bindEventID)return yield* refuse();const bind=history.find(r=>r.id===a.bindEventID&&r.event.issueID===card.issue.id&&r.event.revision===g.revision&&same(r.event.action,g.action)),queue=history.find(r=>r.id===a.queueEventID&&r.event.issueID===card.issue.id&&r.event.revision===q.revision&&same(r.event.action,q.action)),rows=history.filter(r=>r.event.issueID===card.issue.id&&r.event.revision===g.assessment!.revision&&same(r.event.action,a));if(!bind||!queue||rows.length!==1||bind.seq>=queue.seq||queue.seq>=rows[0]!.seq||rows[0]!.event.commandID!=='wp-chain-assessment-'+c.chainRef||rows[0]!.event.from!=='integration'||rows[0]!.event.to!=='integration'||rows[0]!.event.actor.kind!=='seat'||rows[0]!.event.actor.seat!=='general'||rows[0]!.event.actor.sessionID!==a.sessionID||rows[0]!.event.actor.messageID!==a.receipt.turn.replyID||rows[0]!.event.actor.callID!==null||!same(rows[0]!.event.actor.model,g.action.model))return yield* refuse();const proof=yield* BoardNative.wpIntegrationAssessmentProof(s.db,{sessionID:a.sessionID,promptID:q.action.promptID,admittedSeq:q.action.admittedSeq,prompt:BoardNative.wpChainPrompt(c.proof,g.action),model:g.action.model,chainRef:c.chainRef,chain:c.proof}).pipe(Effect.mapError(()=>refuse()));if(!same(proof,a.receipt))return yield* refuse();wpAssessment={eventID:rows[0]!.id,replyID:proof.turn.replyID,reportHash:proof.reportHash,report:proof.report,coverage:'declared-controls-only'} }
 let wpClosure:Extract<S.NativePlanRead,{kind:'verified'}>['wpClosure'];
 if(state.wpChainClosure){const close=state.wpChainClosure,a=close.action;if(plan.wpAcceptancePin&&(!same(plan.wpAcceptancePin.policy,a.proof.policy)||plan.wpAcceptancePin.policyHash!==a.proof.policyHash))return yield* refuse();const rows=history.filter(r=>r.event.issueID===card.issue.id&&r.event.revision===close.revision&&same(r.event.action,a));if(rows.length!==1||state.column!=='finished'||state.closureRef!==a.receiptRef||state.integrationRef!==a.receiptRef||!wpAssessment||wpAssessment.eventID!==a.proof.assessmentEventID)return yield* refuse();const row=rows[0]!,prefix=projectHistory.filter(r=>r.seq<row.seq),before=BoardNative.projectedProject(prefix).cards.get(card.issue.id);if(!before)return yield* refuse();const x=yield* Effect.try({try:()=>BoardNative.wpClosureOrigins(before,prefix,card.issue.id),catch:()=>refuse()});const bound=yield* BoardTaskWorkflowMandate.readTaskBound(s.db,x.leaf.sessionID!).pipe(Effect.mapError(()=>refuse()));if(bound.origin.boardProjectID!==project.project.id||bound.origin.issueID!==card.issue.id||bound.origin.taskID!==x.last.taskID||bound.origin.mandateID!==x.leaf.mandateID||bound.origin.definitionHash!==x.leaf.definitionHash||bound.origin.validationRecordID!==validation.id||bound.binding.planRevisionID!==plan.id||bound.binding.authoritySessionID!==plan.sessionID)return yield* refuse();const observation=yield* BoardNative.readPackageObservation(s.db,x.packageObservationID,BoardNative.packageObservationScope(bound,x.grade.candidateEventID,x.leaf.candidate!.receipt,x.grade.reviewReceiptID,x.grade.settlement)).pipe(Effect.mapError(()=>refuse()));const expected=yield* Effect.try({try:()=>BoardNative.wpClosureAction(before,prefix,card.issue.id,a.proof.policy,observation),catch:()=>refuse()});if(!same(expected,a))return yield* refuse();wpClosure={eventID:row.id,receiptRef:a.receiptRef,proof:a.proof};}
 let wpAction:Extract<S.NativePlanRead,{kind:'verified'}>['wpAction']
 if(BoardPlanningHost.startWPAssessmentEnabled()&&project.through===through){
  if(taskActions&&state.taskGraph&&tasks?.length&&tasks.every(t=>t.taskMandateStatus==='accepted'&&t.taskAcceptance)){
   const order=yield* Effect.option(Effect.try({try:()=>BoardNative.linearTaskOrder(state.taskGraph!),catch:()=>refuse()})),terminal=Option.isSome(order)?tasks.find(t=>t.id===order.value.at(-1)?.id):undefined
   const run=terminal?state.taskRuns?.[terminal.id]:undefined
   if(terminal?.taskAcceptance&&run?.acceptanceRevision===run?.revision&&run?.acceptanceRevision!==undefined)wpAction={kind:'prepare',taskID:terminal.id,acceptanceEventID:terminal.taskAcceptance.eventID,expectedTaskRevision:run.acceptanceRevision}
  }else if(state.column==='integration'&&state.wpChain){
   const live=yield* Effect.option(BoardNative.currentWPChain(s.db,{boardProjectID:project.project.id,issueID:card.issue.id,chainRef:state.wpChain.chainRef}))
   if(Option.isSome(live)&&same(live.value.state,state)){
    if(!g?.queued){
     const terminal=state.wpChain.proof.acceptances.at(-1),run=terminal?state.taskRuns?.[terminal.taskID]:undefined
     if(terminal&&run?.phase==='accepted'&&run.acceptanceRevision===run.revision)wpAction={kind:'prepare',taskID:terminal.taskID,acceptanceEventID:terminal.acceptanceEventID,expectedTaskRevision:run.revision}
    }else{
    const q=g.queued,queue=history.filter(r=>r.event.issueID===card.issue.id&&r.event.revision===q.revision&&same(r.event.action,q.action))
    if(!wpAssessment&&queue.length===1&&q.revision===state.revision){
     const input=yield* SessionInput.find(s.db,SessionMessage.ID.make(q.action.promptID))
     if(input&&input.sessionID===g.action.sessionID&&input.admittedSeq===q.action.admittedSeq&&input.delivery==='queue')wpAction={kind:'start',queueEventID:queue[0]!.id,expectedRevision:q.revision,status:input.promotedSeq===undefined?'queued':'promoted'}
    }else if(BoardPlanningHost.wpCloseEnabled()&&wpAssessment?.report.verdict==='ready'&&g.assessment)wpAction={kind:'close',assessmentEventID:wpAssessment.eventID,expectedRevision:g.assessment.revision}
    }
   }
  }
 }
 return {...base,kind:'verified' as const,planRef:plan.id,...(wpAction?{wpAction}:{}),planEventID:ready.id,...(BoardPlanningHost.startPlanReviewEnabled()&&project.through===through&&project.project.status==='active'&&project.project.githubRepo===null&&project.project.budgetUsd===null&&!project.campaigns.some(c=>c.activeWPIDs.includes(card.issue.id)&&c.budgetUsd!==null)&&state.column==='lucy-plan'&&!state.decisionID&&card.native?.planRef===candidate&&review.status==='pending'&&!card.issue.paused&&!card.issue.holdBeforeMerge?{reviewStartCheckpoint:{dispatchEventID:ready.id,expectedRevision:ready.event.revision}}:{}),revisionHash:plan.revisionHash,goal:plan.goal,acceptance:plan.acceptance,scope:plan.scope,constraints:plan.constraints,assumptions:plan.assumptions,risks:plan.risks,reviewRequirement:plan.reviewRequirement,sections:workContractSections.map(title=>({title,body:contract.sections[title]})),tasks,...(plan.wpAcceptancePin?{wpAcceptancePin:plan.wpAcceptancePin}:{}),...(wpAssessment?{wpAssessment}:{}),...(wpClosure?{wpClosure}:{}),readiness:{validationID:validation.id,workCardHash:validation.workCardHash,version:validation.validatorVersion,checks:validation.checks},review} satisfies S.NativePlanRead
},Effect.catchDefect(()=>Effect.fail(refuse())))
