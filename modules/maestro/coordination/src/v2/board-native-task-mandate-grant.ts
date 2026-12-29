import { ToolFailure } from "@orchestra/llm"
import {isDeepStrictEqual as same} from "node:util"

import {Effect,Exit,Option,Schema,Stream} from "effect"

import {MaestroEvent} from "@orchestra/schema/maestro-event"

import {EventV2} from "@orchestra/core/event"

import {TaskTool} from "@orchestra/core/tool/task"

import {AgentV2} from "@orchestra/core/agent"

import {SessionInputTable,SessionMessageTable} from "@orchestra/core/session/sql"

import {eq} from "drizzle-orm"

import {BoardDecisionTable,BoardDependencyTable,BoardIssueTable} from "@orchestra/core/board/sql"

import {LogicalTaskV2} from "./governance/logical-task"

import {BoardTaskWorkflowMandate} from "@orchestra/core/board/task-workflow-mandate"

import {WorkflowRecordsV2} from "./workflow/records"

import {GovernanceDispatchV2} from "./governance/dispatch"

import {WriteRootsV2} from "./governance/write-roots"

import {MaestroApprovalTools} from "./tools/approval"

import {Board} from "@orchestra/core/board/board"

import {BoardNative} from "@orchestra/core/board/native"

import {SessionV2,SessionInput,type SessionSubagentModels} from "@orchestra/core/session"

import {Board as BoardSchema,type Writer} from "@orchestra/schema/board"

import {GovernanceRecordsV2} from "./governance/records"

import { derive, refuse, noResult, boardRefused } from "./board-native-task-mandate-context"

import type { Services, Input } from "./board-native-task-mandate-context"

import { placementOrigin } from "./board-native-task-mandate-placement"



export const propose=Effect.fn("BoardNativeTaskMandate.propose")(function*(s:Services,input:Input&{expectedTaskRevision?:number}){
  const v=yield* derive(s,input)
  if(input.expectedTaskRevision!==undefined&&v.frozen.action.expectedTaskRevision!==input.expectedTaskRevision)return yield* refuse("Exact Task generation changed")
  if(v.replayed)return {id:v.frozen.id,action:v.frozen.action,state:v.v.state,replayed:true}
  const state=yield* s.board.nativeCommandWithHost({project:v.v.project.key,number:v.v.issue.number,commandID:v.frozen.id,expectedRevision:v.v.state.revision,action:v.frozen.action},v.writer,{verify:noResult,verifyTask:(req,actor)=>derive(s,input).pipe(Effect.flatMap(now=>(input.expectedTaskRevision===undefined||now.frozen.action.expectedTaskRevision===input.expectedTaskRevision)&&same(now.writer,actor)&&req.commandID===now.frozen.id&&same(req.action,now.frozen.action)?Effect.succeed(now.frozen.action):Effect.fail(refuse("Exact current Task mandate differs"))),Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  return {id:v.frozen.id,action:v.frozen.action,state,replayed:false}
})

/** Revocation is stop/control, not an execution decision. No Git or review reacquisition while held. */
export const revoke=Effect.fn("BoardNativeTaskMandate.revoke")(function*(s:Pick<Services,"board"|"store">,input:{project:string;number:number;taskID:string;mandateID:string;reason:string}){
  const state=yield* s.board.nativeState(input.project,input.number).pipe(Effect.mapError(e=>refuse(e.message)))
  const run=state?.taskRuns?.[input.taskID]
  if(!state||!run||run.phase==="accepted"||run.mandateID!==input.mandateID||!input.reason.trim())return yield* refuse("Current exact Task mandate required")
  const parent=yield* s.store.get(SessionV2.ID.make(state.authoritySessionID))
  if(!parent||parent.agent!=="maestro"||parent.parentID||!parent.model)return yield* refuse("Current authority unavailable")
  const actor:Writer={kind:"seat",seat:"maestro",sessionID:parent.id,messageID:null,callID:null,model:parent.model}
  const expectedTaskRevision=run.phase==="revoked"?run.revision-1:run.revision
  const action={kind:"task-revoke" as const,taskID:input.taskID,expectedTaskRevision,planRef:run.planRef,mandateID:run.mandateID,reason:input.reason}
  const id="task-revoke-"+GovernanceRecordsV2.hash([run.mandateID,expectedTaskRevision,input.reason])
  return yield* s.board.nativeCommandWithHost({project:input.project,number:input.number,commandID:id,expectedRevision:state.revision,action},actor,{verify:noResult,verifyTask:()=>Effect.fail(new Board.RefusedError({message:"Revocation cannot grant work"}))}).pipe(Effect.mapError(e=>refuse(e.message)))
})

/** Explicit presentation compatibility path, trusted host and exact Task only. */
export const verifyPresentation=Effect.fn('BoardNativeTaskMandate.verifyPresentation')(function*(s:Services,input:Input&{intent:{subagentType:string;prompt:string;model?:string;taskID?:string}}){
 const d=yield* derive(s,input).pipe(Effect.mapError(e=>e instanceof ToolFailure?e:refuse(e.message))),run=d.v.state.taskRuns?.[input.taskID]
 if(!run||run.phase!==(d.v.revision.taskWorkflowBindings?'placed':'proposed')||run.mandateID!==d.frozen.id||!same(input.intent,d.frozen.intent))return yield* refuse('Presentation must bind exact current Task proposal')
 yield* placementOrigin(s,d)
})

export type ReservationInput=Input&{mandateID:string;authorizationID:string}

export const grant=Effect.fn('BoardNativeTaskMandate.grant')(function*(s:Services,input:ReservationInput,allowOutput=false){
 const d=yield* derive(s,input),v=d.v,run=v.state.taskRuns?.[input.taskID]
 if(!run||run.phase==='revoked'||run.mandateID!==input.mandateID||d.frozen.id!==run.mandateID||(run.authorizationID!==undefined&&run.authorizationID!==input.authorizationID))return yield* refuse('Current exact Task mandate absent')
 const placement=yield* placementOrigin(s,d,allowOutput)
 const targetLocation=placement?{directory:placement.directory,project:{id:v.parent.projectID,directory:placement.directory},vcs:{type:'git' as const,store:placement.commonDirectory}}:s.location
 if(placement)yield* WriteRootsV2.verifySubset(s.atlas.fs,targetLocation,v.revision.workflowBinding.writePaths,d.workflow.writePaths)
 const auth=yield* GovernanceRecordsV2.readTaskAuthorization(s.db,input.authorizationID,s.canonical)
 if(!auth||auth.sessionID!==v.parent.id||auth.projectID!==v.parent.projectID||auth.validationRecordID!==v.validation.id||auth.workCardHash!==v.validation.workCardHash||auth.routedMemberID!=='backend'||auth.rosterHash!==v.validation.rosterHash||auth.grantHash!==v.validation.grantHash||auth.reviewPolicyHash!==v.validation.reviewPolicyHash||auth.reviewerID!=='lucy'||!same(auth.actor,v.validation.actor)||auth.taskIntentHash!==GovernanceDispatchV2.taskIntentHash(d.frozen.intent))return yield* refuse('Exact Task authorization grant differs')
 const base=TaskTool.inheritedPermissions(yield* s.store.permissions(v.parent.id),TaskTool.primaryTools(yield* s.atlas.config.entries()))
 const permissions=yield* WriteRootsV2.bind(s.atlas.fs,targetLocation,d.workflow.writePaths,base)
 const permission=permissions.map(rule=>({permission:rule.action,pattern:rule.resource,action:rule.effect}))
 const origin={boardProjectID:v.project.id,issueID:v.issue.id,planRevisionID:v.revision.id,mandateID:run.mandateID,taskID:input.taskID,definitionHash:run.definitionHash,validationRef:v.validation.id,reviewRef:v.review.id,taskMandateRevision:run.mandateRevision,campaignID:run.campaignID,...(placement?{placement}:{})}
 if(auth.kind==='direct-approval'){
  const approval=yield* MaestroApprovalTools.recordApproval(s,v.parent.id)
  if(approval.status!=='APPROVED'||approval.decision.approvalMessageID!==auth.approvalMessageID||approval.decision.planRevisionID!==input.planRef||approval.decision.validationRecordID!==v.validation.id)return yield* refuse('Explicit compatibility approval no longer current')
 }else{
  const history=yield* BoardNative.readProjectJournalEntries(s.db,v.project.id)
  if(!run.campaignID||!same(auth.boardOrigin,origin)||auth.authority.scopeEventID!==BoardNative.taskCampaignAuthority(history,v.issue.id,v.parent.id,run.campaignID)?.id)return yield* refuse('Exact delegated Task authority no longer current')
 }

 const action={kind:'task-authorize' as const,taskID:input.taskID,expectedTaskRevision:(run.phase==='proposed'||run.phase==='placed')?run.revision:run.authorizationRevision!-1,planRef:input.planRef,mandateID:run.mandateID,authorizationID:auth.id,sessionID:GovernanceDispatchV2.childSessionID(auth.id),reservationID:GovernanceDispatchV2.reservationID(auth.id)}
 return {d,auth,origin,permission,action,targetLocation}
})

export const verifyRecordedReservation=Effect.fn('BoardNativeTaskMandate.verifyRecordedReservation')(function*(s:Services,g:Effect.Success<ReturnType<typeof grant>>){
 const row=yield* GovernanceRecordsV2.row(s.db,g.action.reservationID)
 if(!row||row.aggregate_id!==g.d.v.parent.id||row.type!==EventV2.versionedType(MaestroEvent.Dispatch.ReservedV4.type,4))return yield* refuse('Exact durable Task reservation missing')
 const data=Schema.decodeUnknownSync(MaestroEvent.Dispatch.ReservedV4.data)(row.data)
 const wanted={sessionID:g.d.v.parent.id,authorizationID:g.auth.id,childSessionID:g.action.sessionID,projectID:g.d.v.parent.projectID,routedMemberID:'backend',taskIntentHash:g.auth.taskIntentHash,permission:g.permission,boardOrigin:g.origin}
 if(!same(data,wanted))return yield* refuse('Exact Task reservation differs')
 return {id:row.id,...data}
})

export const reserve=Effect.fn('BoardNativeTaskMandate.reserve')(function*(s:Services,input:ReservationInput){
 const g=yield* grant(s,input)
 const reserved=yield* GovernanceDispatchV2.reserveBoardTask(s,{sessionID:g.d.v.parent.id,authorizationID:g.auth.id,permission:g.permission,requireCurrent:true,boardOrigin:g.origin})
 const proof=yield* verifyRecordedReservation(s,g)
 if(!same(proof,reserved))return yield* refuse('Native Task reservation mismatch')
 const state=yield* s.board.nativeCommandWithHost({project:g.d.v.project.key,number:g.d.v.issue.number,commandID:'task-authorize-'+g.action.mandateID,expectedRevision:g.d.v.state.revision,action:g.action},g.d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){
  const now=yield* grant(s,input);yield* verifyRecordedReservation(s,now)
  if(!same(actor,now.d.writer)||!same(req.action,now.action)||req.commandID!=='task-authorize-'+now.action.mandateID)return yield* refuse('Current Task authorization changed')
  return now.action
 }).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
 return {state,reservation:proof,action:g.action}
})

/** Bind the exact reserved native Session. No prompt or execution is admitted. */
export const prepareExecution=Effect.fn('BoardNativeTaskMandate.prepareExecution')(function*(s:Services&{sessions:Pick<SessionV2.Interface,'create'|'setPermission'>;models:Pick<SessionSubagentModels.Interface,'assertChild'|'assert'>},input:ReservationInput){
 const g=yield* grant(s,input),v=g.d.v,run=v.state.taskRuns?.[input.taskID]
 if(!run||(run.phase!=='authorized'&&run.phase!=='bound')||run.authorizationID!==g.auth.id||run.sessionID!==g.action.sessionID||run.reservationID!==g.action.reservationID)return yield* refuse('Task has no current exact committed reservation')
 const reservation=yield* verifyRecordedReservation(s,g),id=SessionV2.ID.make(reservation.childSessionID)
 const childLocation=g.origin.placement?{directory:g.origin.placement.directory,workspaceID:undefined}:v.parent.location
 const existing=yield* WorkflowRecordsV2.readTask(s.db,id).pipe(Effect.mapError(e=>refuse(e.reason)))
 const guard=Effect.gen(function*(){
  const view=yield* s.board.nativeProject(v.parent.projectID).pipe(Effect.orDie)
  if(view.kind!=='bound'||view.project.id!==v.project.id||view.project.status!=='active'||view.project.githubRepo!==null||view.project.budgetUsd!==null)return yield* Effect.die('Task placement or project resource changed')
  const card=view.cards.find(c=>c.issue.id===v.issue.id),claim=view.campaigns.find(c=>c.activeWPIDs.includes(v.issue.id))
  if(!card||card.issue.paused||card.issue.holdBeforeMerge||(claim?.campaignID??null)!==run.campaignID||(claim&&(claim.authoritySessionID!==v.parent.id||claim.budgetUsd!==null)))return yield* Effect.die('Task hold/campaign changed')
  const projection=BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(s.db,v.project.id))
  if(v.revision.taskWorkflowBindings?!BoardNative.activeOwnerWPPolicyPin(projection,v.issue.id,v.revision.wpAcceptancePin):!!BoardNative.ownerWPAcceptancePolicy(projection,v.issue.id))return yield* Effect.die('Task owner WP acceptance policy changed')
  const current=yield* s.board.nativeState(v.project.key,v.issue.number).pipe(Effect.orDie),r=current?.taskRuns?.[input.taskID]
  if(!current||current.column!=='backend'||current.decisionID||current.planRef!==input.planRef||current.planReviewRef!==v.review.id||current.taskGraph?.validationRef!==v.validation.id||current.authoritySessionID!==v.parent.id||!r||(r.phase!=='authorized'&&r.phase!=='bound')||r.mandateID!==run.mandateID||r.authorizationID!==g.auth.id||r.reservationID!==reservation.id||r.sessionID!==id||!same(r.model,run.model)||!same(r.placement,run.placement)||r.placementRevision!==run.placementRevision)return yield* Effect.die('Task reservation no longer current')
  if(g.origin.placement)yield* BoardNative.verifyTaskPlacementRegistration(s.db,v.parent.projectID,g.origin.placement).pipe(Effect.orDie)
  const next=yield* s.store.get(v.parent.id)
  if(!next||next.parentID||next.time.archived!==undefined||!same(next.location,v.parent.location)||!same(next.model,v.parent.model))return yield* Effect.die('Task authority no longer current')
 })
 const pristine=Effect.gen(function*(){
  const p=yield* s.db.select({id:SessionInputTable.id}).from(SessionInputTable).where(eq(SessionInputTable.session_id,id)).limit(1).get().pipe(Effect.orDie)
  const m=yield* s.db.select({id:SessionMessageTable.id}).from(SessionMessageTable).where(eq(SessionMessageTable.session_id,id)).limit(1).get().pipe(Effect.orDie)
  if(p||m)return yield* refuse('Reserved Task Session is not pristine')
 })
 yield* guard;yield* pristine
 const child=yield* s.sessions.create({id,parentID:v.parent.id,agent:AgentV2.ID.make('backend'),model:run.model,location:childLocation},{inheritParentPlacement:!g.origin.placement,beforeCommit:guard}).pipe(Effect.mapError(e=>refuse(String(e))))
 if(child.id!==id||child.parentID!==v.parent.id||child.projectID!==v.parent.projectID||child.agent!=='backend'||child.time.archived!==undefined||!same(child.model,run.model)||(child.location.directory!==childLocation.directory||child.location.workspaceID!==childLocation.workspaceID))return yield* refuse('Task child identity differs')
 const desired=reservation.permission.map(r=>({action:r.permission,resource:r.pattern,effect:r.action}))
 if(!same(yield* s.store.permissions(id),desired)){
  if(run.phase==='bound'||existing)return yield* refuse('Bound Task permission drift')
  yield* s.sessions.setPermission({sessionID:id,permission:reservation.permission}).pipe(Effect.mapError(e=>refuse(String(e))))
 }
 if(!same(yield* s.store.permissions(id),desired))return yield* refuse('Exact reserved Task permission snapshot missing')
 yield* s.models.assert(id,run.model).pipe(Effect.mapError(e=>refuse(String(e))))
 const logical=yield* LogicalTaskV2.ensure(s,{executionSessionID:id,authoritySessionID:v.parent.id,projectID:v.parent.projectID,memberID:'backend',...LogicalTaskV2.origin(id,false)})
 yield* guard;yield* pristine
 if(run.phase==='authorized'){
  const action={kind:'task-bind' as const,taskID:input.taskID,expectedTaskRevision:run.revision,planRef:input.planRef,mandateID:run.mandateID,sessionID:id,model:run.model}
  yield* s.board.nativeCommandWithHost({project:v.project.key,number:v.issue.number,commandID:'task-bind-'+run.mandateID,expectedRevision:v.state.revision,action},g.d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){
   yield* guard;yield* pristine;const now=yield* grant(s,input);yield* verifyRecordedReservation(s,now)
   if(!same(req.action,action)||!same(actor,now.d.writer))return yield* refuse('Task bind request differs');return action
  }).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
 }
 const rows=(yield* BoardNative.readJournalEntries(s.db,v.project.id)).filter(r=>r.event.issueID===v.issue.id&&r.event.commandID==='task-bind-'+run.mandateID&&r.event.action.kind==='task-bind')
 if(rows.length!==1)return yield* refuse('Exact committed Task bind missing');const event=rows[0]!
 const identity=BoardTaskWorkflowMandate.identity({taskID:input.taskID,mandateID:run.mandateID,authorizationID:g.auth.id,sessionID:id,bindEventID:event.id})
 const bound=Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowBoundV3.data)({executionSessionID:id,token:identity.token,binding:{definition:g.d.workflow,planRevisionID:v.revision.id,executionSessionID:id,authoritySessionID:v.parent.id,logicalTaskID:logical.taskId},origin:{kind:'board-native-task',boardProjectID:v.project.id,issueID:v.issue.id,mandateID:run.mandateID,authorizationID:g.auth.id,validationRecordID:v.validation.id,reservationID:reservation.id,bindEventID:event.id,promptID:identity.promptID,taskID:input.taskID,definitionHash:run.definitionHash,taskMandateRevision:run.mandateRevision,campaignID:run.campaignID}})
 yield* BoardTaskWorkflowMandate.pristine(s.db,bound).pipe(Effect.mapError(e=>refuse(e.reason)))
 if(existing&&!same(existing,bound))return yield* refuse('Task arm binding differs')
 return {child,bound,reservation}
})

export const verifyArmAuthorization=Effect.fn('BoardNativeTaskMandate.verifyArmAuthorization')(function*(s:Services,input:ReservationInput,bound:BoardTaskWorkflowMandate.Bound){
 const g=yield* grant(s,input),reservation=yield* verifyRecordedReservation(s,g)
 yield* BoardTaskWorkflowMandate.pristine(s.db,bound).pipe(Effect.mapError(e=>refuse(e.reason)))
 const run=g.d.v.state.taskRuns?.[input.taskID]
 if(!run||run.phase!=='bound'||bound.origin.taskID!==input.taskID||run.mandateID!==bound.origin.mandateID||bound.origin.reservationID!==reservation.id||bound.binding.planRevisionID!==input.planRef||!same(bound.binding.definition,g.d.workflow))return yield* refuse('Current Task arm authorization differs')
})

/** Delegated Task grant from an actual owner campaign acquisition. No synthetic approval message. */
export const delegateAuthorization=Effect.fn('BoardNativeTaskMandate.delegateAuthorization')(function*(s:Services,input:Input&{mandateID:string}){
 const d=yield* derive(s,input),v=d.v,run=v.state.taskRuns?.[input.taskID]
 if(!run||run.phase==='revoked'||run.mandateID!==input.mandateID||run.campaignID===null||d.frozen.id!==run.mandateID)return yield* refuse('An explicitly acquired campaign Task is required for delegated authority')
 const history=yield* BoardNative.readProjectJournalEntries(s.db,v.project.id)
 const placement=yield* placementOrigin(s,d)
 const acquisition=BoardNative.taskCampaignAuthority(history,v.issue.id,v.parent.id,run.campaignID)
 if(!acquisition)return yield* refuse('No current explicit owner campaign acquisition')
 const origin={boardProjectID:v.project.id,issueID:v.issue.id,planRevisionID:v.revision.id,mandateID:run.mandateID,taskID:input.taskID,definitionHash:run.definitionHash,validationRef:v.validation.id,reviewRef:v.review.id,taskMandateRevision:run.mandateRevision,campaignID:run.campaignID,...(placement?{placement}:{})}
 const id=BoardNative.taskDelegatedAuthorizationID(run.mandateID,acquisition.id)
 if(run.authorizationID&&run.authorizationID!==id)return yield* refuse('Current Task already reserved under a different authorization')
 const wanted=Schema.decodeUnknownSync(MaestroEvent.Authorization.GrantedV2.data)({sessionID:v.parent.id,projectID:v.parent.projectID,validationRecordID:v.validation.id,workCardHash:v.validation.workCardHash,routedMemberID:'backend',rosterHash:v.validation.rosterHash,grantHash:v.validation.grantHash,reviewPolicyHash:v.validation.reviewPolicyHash,actor:v.validation.actor,reviewerID:'lucy',taskIntentHash:GovernanceDispatchV2.taskIntentHash(d.frozen.intent),methodVersion:'board-task-delegation-v1',boardOrigin:origin,authority:{kind:'campaign-acquisition',scopeEventID:acquisition.id,campaignID:run.campaignID}})
 return yield* s.events.transact(Effect.gen(function*(){
  const view=yield* s.board.nativeProject(v.parent.projectID).pipe(Effect.mapError(e=>refuse(e.message)))
  if(view.kind!=='bound'||view.project.id!==v.project.id||view.project.status!=='active'||view.project.githubRepo!==null||view.project.budgetUsd!==null)return yield* refuse('Project resource scope changed')
  const card=view.cards.find(c=>c.issue.id===v.issue.id)
  if(!card||card.issue.paused||card.issue.holdBeforeMerge||view.questions.some(q=>q.issue===card.issue.number&&q.status==='open'&&q.blocking))return yield* refuse('Current Task is held')
  const now=yield* BoardNative.readProjectJournalEntries(s.db,v.project.id),p=BoardNative.projectedProject(now),state=p.cards.get(v.issue.id),current=state?.taskRuns?.[input.taskID]
  if(v.revision.taskWorkflowBindings?!BoardNative.activeOwnerWPPolicyPin(p,v.issue.id,v.revision.wpAcceptancePin):!!BoardNative.ownerWPAcceptancePolicy(p,v.issue.id))return yield* refuse('Exact active owner WP acceptance policy revision required')
  if(!state||state.column!=='backend'||state.authoritySessionID!==v.parent.id||state.planRef!==origin.planRevisionID||state.planReviewRef!==origin.reviewRef||state.taskGraph?.validationRef!==origin.validationRef||state.decisionID||!current||current.phase==='revoked'||current.mandateID!==origin.mandateID||current.mandateRevision!==origin.taskMandateRevision||current.definitionHash!==origin.definitionHash||current.prompt!==run.prompt||!same(current.model,run.model)||current.campaignID!==origin.campaignID||(current.authorizationID&&current.authorizationID!==id)||BoardNative.taskCampaignAuthority(now,v.issue.id,v.parent.id,run.campaignID!)?.id!==acquisition.id)return yield* refuse('Delegated Task scope changed')
  const basis=yield* Effect.try({try:()=>BoardNative.taskDependencyBasis(state,now,v.issue.id,input.taskID),catch:()=>refuse('Required Task predecessor closure changed')})
  if(!same(basis,current.basis)||!same(basis,d.frozen.action.basis)||basis&&placement?.baseSHA!==basis.commitSHA)return yield* refuse('Delegated Task predecessor basis differs')
  if(!same(BoardNative.taskPlacementOrigin(now,v.issue.id,input.taskID,current),placement))return yield* refuse('Delegated Task placement changed')
  if(placement)yield* BoardNative.verifyTaskPlacementRegistration(s.db,v.parent.projectID,placement).pipe(Effect.mapError(e=>refuse(e.message)))
  const parent=yield* s.store.get(v.parent.id)
  if(!parent||parent.parentID||parent.time.archived!==undefined||parent.agent!=='maestro'||!same(parent.model,v.parent.model)||!same(parent.location,v.parent.location))return yield* refuse('Delegated authority changed')
  yield* s.models.assertChild(parent.id,input.model).pipe(Effect.mapError(e=>refuse(String(e))))
  if(state.resolvedDecisionID){const decision=yield* s.db.select().from(BoardDecisionTable).where(eq(BoardDecisionTable.id,state.resolvedDecisionID)).get().pipe(Effect.orDie);if(!decision||decision.overturned_by_id!==null)return yield* refuse('Decision superseded')}
  const deps=yield* s.db.select().from(BoardDependencyTable).where(eq(BoardDependencyTable.issue_id,v.issue.id)).all().pipe(Effect.orDie)
  for(const dep of deps){const wp=yield* s.db.select().from(BoardIssueTable).where(eq(BoardIssueTable.id,dep.depends_on_id)).get().pipe(Effect.orDie);if(!wp||BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(s.db,wp.project_id)).cards.get(wp.id)?.column!=='finished')return yield* refuse('Required WP dependency not officially closed')}
  const prior=yield* GovernanceRecordsV2.row(s.db,id)
  if(prior){if(prior.aggregate_id!==parent.id||prior.type!==EventV2.versionedType(MaestroEvent.Authorization.GrantedV2.type,2)||!same(prior.data,wanted))return yield* refuse('Delegated authorization collision');return {id:prior.id,...wanted}}
  if(current.phase!=='proposed'&&current.phase!=='placed')return yield* refuse('New delegated grant requires an unreserved Task')
  const written=yield* s.events.publish(MaestroEvent.Authorization.GrantedV2,wanted,{id:EventV2.ID.make(id)});return {id:written.id,...written.data}
 }))
})
