export * as BoardNativeTaskMandate from "./board-native-task-mandate"
import {isDeepStrictEqual as same} from "node:util"
import path from 'node:path'
import {Git} from '@orchestra/core/git'
import {Project} from '@orchestra/core/project'
import {ProjectCopy} from '@orchestra/core/project-copy'
import {ProjectDirectories} from '@orchestra/core/project/directories'
import {KeyedMutex} from '@orchestra/core/effect/keyed-mutex'
import {AbsolutePath} from '@orchestra/core/schema'
import {FSUtil} from '@orchestra/core/fs-util'
import {Flock} from '@orchestra/core/util/flock'
import {WorkflowReviewV2} from './workflow/review'
import {BoardTaskPlacement} from '@orchestra/schema/board-task-placement'
import {ProjectDirectoryTable} from '@orchestra/core/project/sql'
import {createHash} from "node:crypto"
import {Effect,Exit,Option,Schema,Stream} from "effect"
import {SessionMessage} from "@orchestra/schema/session-message"
import {MaestroEvent} from "@orchestra/schema/maestro-event"
import {EventV2} from "@orchestra/core/event"
import {TaskTool} from "@orchestra/core/tool/task"
import {Relay} from "@orchestra/core/relay"
import type {RelayArm} from '@orchestra/schema/relay-arm'
import type {PermissionV2} from '@orchestra/core/permission'
import {AppProcess} from '@orchestra/core/process'
import {ToolSafety} from '@orchestra/core/tool-safety'
import {WorkflowSettlementV2} from './workflow/settlement'
import {AgentV2} from "@orchestra/core/agent"
import {SessionInputTable,SessionMessageTable} from "@orchestra/core/session/sql"
import {eq} from "drizzle-orm"
import {SessionExecution} from "@orchestra/core/session/execution"
import {RelayWorkflowBinding} from "@orchestra/core/relay-workflow-binding"
import {RelayWorkflowEvaluator} from "@orchestra/core/relay-workflow-evaluator"
import {BoardDecisionTable,BoardDependencyTable,BoardIssueTable} from "@orchestra/core/board/sql"
import {LogicalTaskV2} from "./governance/logical-task"
import {BoardReviewSession} from "@orchestra/core/board/review-session"
import {BoardTaskWorkflowMandate} from "@orchestra/core/board/task-workflow-mandate"
import {WorkflowRecordsV2} from "./workflow/records"
import {GovernanceDispatchV2} from "./governance/dispatch"
import {WriteRootsV2} from "./governance/write-roots"
import {MaestroPlanningTools} from "./tools/planning"
import {MaestroReviewTools} from "./tools/review"
import {MaestroReviewRecords} from "./tools/review-records"
import {BoardNativePlanRead} from "./board-native-plan-read"
import type {BoardNativeIntegration} from "./board-native-integration"
import {BoardNativeReviewBlocked} from "./board-native-review-blocked"
import {MaestroApprovalTools} from "./tools/approval"
import {ToolFailure} from "@orchestra/llm"
import {Board} from "@orchestra/core/board/board"
import {BoardNative} from "@orchestra/core/board/native"
import {SessionV2,SessionInput,type SessionSubagentModels} from "@orchestra/core/session"
import type {Model} from "@orchestra/schema/model"
import {Board as BoardSchema,type Writer} from "@orchestra/schema/board"
import {BoardNativeMandate} from "./board-native-mandate"
import {GovernanceRecordsV2} from "./governance/records"

export type Services=Omit<BoardNativeMandate.Services,"board">&{board:Board.Interface;models:Pick<SessionSubagentModels.Interface,"assertChild">;placementPorts?:{copies:ProjectCopy.Interface;directories:ProjectDirectories.Interface;git:Git.Interface;projects:Pick<Project.Interface,'resolve'>}}
export type Input={planRef:string;validationRef:string;taskID:string;model:Model.Ref}
const refuse=(message:string)=>new ToolFailure({message:"Task mandate HOLD: "+message})
const boardRefused=(e:ToolFailure)=>new Board.RefusedError({message:e.message})
const noResult=()=>Effect.fail(new Board.RefusedError({message:"Task proposal cannot settle a WP result"}))
const derive=Effect.fn("BoardNativeTaskMandate.derive")(function*(s:Services,input:Input){
  const v=yield* BoardNativeMandate.loadTaskPlan(s,input.planRef,input.validationRef)
  const graph=v.state.taskGraph,def=graph?.tasks.find(t=>t.id===input.taskID),old=v.state.taskRuns?.[input.taskID]
  if(old?.phase==="accepted")return yield* refuse("Officially accepted Task is immutable")
  if(!graph||!def||def.dependsOn.length||!v.parent.model||!input.model.id||!input.model.providerID)return yield* refuse("Exact reviewed root Task and model required")
  yield* s.models.assertChild(v.parent.id,input.model).pipe(Effect.mapError(e=>refuse(String(e))))
  const project=yield* s.board.nativeProject(v.parent.projectID).pipe(Effect.mapError(e=>refuse(e.message)))
  if(project.kind!=="bound"||project.project.id!==v.project.id||project.project.budgetUsd!==null)return yield* refuse("Selected resource authorization is unavailable")
  const claim=project.campaigns.find(c=>c.activeWPIDs.includes(v.issue.id))
  if(claim&&(claim.budgetUsd!==null||claim.authoritySessionID!==v.parent.id))return yield* refuse("Current campaign authority or resource limit is unavailable")
  if(Object.entries(v.state.taskRuns??{}).some(([id,r])=>id!==input.taskID&&r.phase!=="revoked"&&r.phase!=="accepted"))return yield* refuse("Initial WP lease occupied by another Task")
  const workflow=yield* Effect.try({try:()=>BoardNative.taskWorkflowBinding(v.revision,graph,input.taskID),catch:()=>refuse("Exact Task workflow binding required")})
  if(v.revision.taskWorkflowBindings)yield* WriteRootsV2.verifySubset(s.atlas.fs,s.location,v.revision.workflowBinding.writePaths,workflow.writePaths)
  const expectedTaskRevision=old&&old.phase!=="revoked"?old.mandateRevision-1:old?.revision??-1
  const frozen=BoardNative.taskMandateIntent({projectID:v.project.id,issueID:v.issue.id,taskID:input.taskID,expectedTaskRevision,campaignID:claim?.campaignID??null,graph,reviewRef:v.review.id,plan:v.revision,workCard:v.validation.workCard,model:input.model})
  if(old&&old.phase!=="revoked"&&(old.mandateID!==frozen.id||old.prompt!==frozen.action.prompt||!same(old.model,input.model)))return yield* refuse("Revoke prior Task mandate before changing it")
  const writer:Writer={kind:"seat",seat:"maestro",sessionID:v.parent.id,messageID:null,callID:null,model:v.parent.model}
  return {v,frozen,writer,workflow,replayed:!!old&&old.phase!=="revoked"}
})
const placementLocks=KeyedMutex.makeUnsafe<string>()
const physicalError=(e:unknown)=>refuse('Task worktree custody unavailable: '+String(e))
const readPlacement=Effect.fn('BoardNativeTaskMandate.readPlacement')(function*(s:Services,d:Effect.Success<ReturnType<typeof derive>>){
 const v=d.v,ports=s.placementPorts,c=yield* GovernanceRecordsV2.readContext(s.db,v.validation.contextRecordID)
 if(!ports||!v.revision.taskWorkflowBindings||!v.revision.grounding||!c||c.mode!=='GROUNDED'||c.changedPaths.length||c.sourceIdentityHash!==v.revision.grounding.sourceIdentityHash||c.directory!==v.parent.location.directory||!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(c.headSHA)||v.parent.location.workspaceID!==undefined)return yield* refuse('Exact clean grounded Task source and host worktree ports required')
 const fs=s.atlas.fs,source=yield* ports.git.repo.discover(AbsolutePath.make(c.directory))
 if(!source||(yield* fs.realPath(source.worktree).pipe(Effect.mapError(physicalError)))!==source.worktree||(yield* fs.realPath(source.commonDirectory).pipe(Effect.mapError(physicalError)))!==source.commonDirectory||(yield* ports.git.history.head(source))!==c.headSHA)return yield* refuse('Grounded source commit changed')
 const resolved=yield* ports.projects.resolve(source.worktree)
 if(resolved.id!==v.parent.projectID||resolved.directory!==source.worktree||resolved.vcs?.type!=='git'||resolved.vcs.store!==source.commonDirectory)return yield* refuse('Task source project identity changed')
 const status=yield* s.atlas.git.run(['status','--porcelain=v1','--untracked-files=all','-z'],{cwd:source.worktree})
 if(status.exitCode!==0||status.truncated||status.text()!=='')return yield* refuse('Initial Task source must be clean')
 const request=Schema.decodeUnknownSync(BoardTaskPlacement.Request)({sourceDirectory:source.worktree,commonDirectory:source.commonDirectory,directory:BoardNative.taskPlacementDirectory(source.worktree,d.frozen.id),baseSHA:c.headSHA})
 return {request,source,ports}
})
const physicalTarget=Effect.fn('BoardNativeTaskMandate.physicalTarget')(function*(s:Services,x:Effect.Success<ReturnType<typeof readPlacement>>,writePaths?:readonly string[]){
 const fs=s.atlas.fs,p=x.request,git=x.ports.git,target=yield* git.repo.discover(p.directory)
 if(!target||target.worktree!==p.directory||target.commonDirectory!==p.commonDirectory||(yield* fs.realPath(p.directory).pipe(Effect.mapError(physicalError)))!==p.directory||(yield* git.history.head(target))!==p.baseSHA||(yield* git.history.branch(target))!==undefined)return yield* refuse('Task target is not the exact detached worktree')
 const listed=yield* git.worktree.list(x.source).pipe(Effect.mapError(physicalError));if(!listed.some(t=>t.kind==='linked'&&t.directory===p.directory))return yield* refuse('Task worktree linkage absent')
 const status=yield* s.atlas.git.run(['status','--porcelain=v1','--untracked-files=all','--no-renames','-z'],{cwd:p.directory})
 if(status.exitCode!==0||status.truncated)return yield* refuse('Task status unavailable')
 if(status.text()!==''){
  if(!writePaths)return yield* refuse('Task worktree is not pristine; no reset or deletion')
  for(const row of status.text().split('\0').filter(Boolean)){
   const file=row.slice(3)
   if(row[2]!==' '||!file||path.isAbsolute(file)||path.win32.isAbsolute(file)||file.split(/[\\/]/).includes('..')||!writePaths.some(root=>FSUtil.contains(path.resolve(p.directory,root),path.resolve(p.directory,file))))return yield* refuse('Task worktree changed outside approved write scope')
  }
 }
})
const managedParent=Effect.fn('BoardNativeTaskMandate.managedParent')(function*(s:Services,x:Effect.Success<ReturnType<typeof readPlacement>>,create:boolean){
 const fs=s.atlas.fs,p=x.request,parent=path.dirname(p.directory),entries=yield* fs.readDirectoryEntries(p.sourceDirectory).pipe(Effect.mapError(physicalError)),entry=entries.find(e=>e.name==='.worktrees')
 if(!entry&&!create)return false
 if(entry&&entry.type!=='directory')return yield* refuse('Managed worktree parent is not a directory')
 if(!entry)yield* fs.makeDirectory(parent,{recursive:true}).pipe(Effect.mapError(physicalError))
 if((yield* fs.realPath(parent).pipe(Effect.mapError(physicalError)))!==parent)return yield* refuse('Managed worktree parent is not canonical')
 const existing=yield* fs.readDirectoryEntries(parent).pipe(Effect.mapError(physicalError)),ignore=existing.find(e=>e.name==='.gitignore'),ignorePath=path.join(parent,'.gitignore')
 if(ignore&&(ignore.type!=='file'||(yield* fs.readFileStringSafe(ignorePath).pipe(Effect.mapError(physicalError)))!=='*\n'))return yield* refuse('Managed worktree ignore differs; no overwrite')
 if(!ignore&&create)yield* fs.writePhysical(ignorePath,'*\n',{exclusive:true}).pipe(Effect.mapError(physicalError))
 const candidate=existing.find(e=>e.name===path.basename(p.directory));if(candidate&&candidate.type!=='directory')return yield* refuse('Task destination is not a directory')
 return !!candidate
})
const placementOrigin=Effect.fn('BoardNativeTaskMandate.placementOrigin')(function*(s:Services,d:Effect.Success<ReturnType<typeof derive>>,allowOutput=false){
 const v=d.v,run=v.state.taskRuns?.[d.frozen.action.taskID]
 if(!v.revision.taskWorkflowBindings)return undefined
 if(!run||run.phase==='revoked'||!run.placement)return yield* refuse('Exact isolated Task worktree checkpoint required')
 const history=yield* BoardNative.readProjectJournalEntries(s.db,v.project.id),origin=yield* Effect.try({try:()=>BoardNative.taskPlacementOrigin(history,v.issue.id,d.frozen.action.taskID,run),catch:physicalError})
 if(!origin)return yield* refuse('Exact placement receipt missing')
 const x=yield* readPlacement(s,d)
 if(!same(x.request,{sourceDirectory:origin.sourceDirectory,directory:origin.directory,commonDirectory:origin.commonDirectory,baseSHA:origin.baseSHA})||!(yield* managedParent(s,x,false)))return yield* refuse('Task worktree placement changed')
 yield* physicalTarget(s,x,allowOutput?d.workflow.writePaths:undefined)
 const resolved=yield* x.ports.projects.resolve(origin.directory)
 if(resolved.id!==v.parent.projectID||resolved.directory!==origin.directory||resolved.vcs?.type!=='git'||resolved.vcs.store!==origin.commonDirectory)return yield* refuse('Task target project identity changed')
 yield* BoardNative.verifyTaskPlacementRegistration(s.db,v.parent.projectID,origin).pipe(Effect.mapError(e=>refuse(e.message)))
 return origin
})
/** Commit intent before creating any worktree. Retry only exact managed pristine target. */
export const place=Effect.fn('BoardNativeTaskMandate.place')(function*(s:Services,input:Input&{mandateID:string}){
 const first=yield* derive(s,input)
 if(first.frozen.id!==input.mandateID)return yield* refuse('Current Task mandate required for placement')
 const initial=yield* readPlacement(s,first)
 return yield* placementLocks.withLock(initial.request.directory)(Effect.gen(function*(){
  let d=yield* derive(s,input),v=d.v,run=v.state.taskRuns?.[input.taskID],x=yield* readPlacement(s,d)
  if(!run||run.mandateID!==input.mandateID||!same(x.request,initial.request)||run.phase==='revoked')return yield* refuse('Current exact placement intent changed')
  if(run.placement){const origin=yield* placementOrigin(s,d);if(!origin)return yield* refuse('Placement receipt missing');return {state:v.state,placement:origin}}
  if(run.phase==='proposed'){
   if(yield* managedParent(s,x,false))return yield* refuse('Task destination existed before request; cannot adopt')
   const existing=yield* s.db.select().from(ProjectDirectoryTable).where(eq(ProjectDirectoryTable.directory,x.request.directory)).limit(1).get().pipe(Effect.orDie);if(existing)return yield* refuse('Task destination registration already exists')
   const action={kind:'task-place-request' as const,taskID:input.taskID,expectedTaskRevision:run.revision,planRef:input.planRef,mandateID:input.mandateID,placement:x.request}
   yield* s.board.nativeCommandWithHost({project:v.project.key,number:v.issue.number,commandID:'task-place-request-'+run.mandateID,expectedRevision:v.state.revision,action},d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){const now=yield* derive(s,input),p=yield* readPlacement(s,now);if(!same(req.action,action)||!same(actor,now.writer)||!same(p.request,action.placement)||(yield* managedParent(s,p,false)))return yield* refuse('Task placement intent changed');return action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  }
  d=yield* derive(s,input);v=d.v;run=v.state.taskRuns?.[input.taskID];x=yield* readPlacement(s,d)
  if(!run||run.phase!=='placement-reserved'||run.mandateID!==input.mandateID||!same(run.placementRequest,x.request))return yield* refuse('Committed placement request absent')
  const requests=(yield* BoardNative.readJournalEntries(s.db,v.project.id)).filter(r=>r.event.issueID===v.issue.id&&r.event.commandID==='task-place-request-'+input.mandateID&&r.event.action.kind==='task-place-request'&&same(r.event.action.placement,x.request));if(requests.length!==1)return yield* refuse('Unique exact placement request missing')
  const already=yield* managedParent(s,x,true);if(already)yield* physicalTarget(s,x)
  const copy=yield* x.ports.copies.create({strategy:ProjectCopy.StrategyID.make('git_worktree'),sourceDirectory:x.request.sourceDirectory,directory:AbsolutePath.make(path.dirname(x.request.directory)),name:path.basename(x.request.directory),projectID:v.parent.projectID},{exactName:true,pinnedCommit:x.request.baseSHA,reconcile:already}).pipe(Effect.mapError(physicalError))
  if(copy.directory!==x.request.directory)return yield* refuse('ProjectCopy destination differs')
  yield* physicalTarget(s,x)
  const registration=yield* x.ports.directories.getRegistration({projectID:v.parent.projectID,directory:x.request.directory});if(!registration||registration.strategy!=='git_worktree')return yield* refuse('Task worktree registration absent')
  const placement={...x.request,registrationID:registration.registrationID,requestEventID:requests[0]!.id,workspaceID:null}
  const action={kind:'task-placed' as const,taskID:input.taskID,expectedTaskRevision:run.revision,planRef:input.planRef,mandateID:input.mandateID,placement}
  const state=yield* s.board.nativeCommandWithHost({project:v.project.key,number:v.issue.number,commandID:'task-placed-'+run.mandateID,expectedRevision:v.state.revision,action},d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){const now=yield* derive(s,input),p=yield* readPlacement(s,now);if(!same(req.action,action)||!same(actor,now.writer)||!same(p.request,x.request))return yield* refuse('Task placement changed');yield* physicalTarget(s,p);return action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  const now=yield* derive(s,input),origin=yield* placementOrigin(s,now);if(!origin)return yield* refuse('Placement receipt missing');return {state,placement:origin}
 }))
})
export const propose=Effect.fn("BoardNativeTaskMandate.propose")(function*(s:Services,input:Input){
  const v=yield* derive(s,input)
  if(v.replayed)return {id:v.frozen.id,action:v.frozen.action,state:v.v.state,replayed:true}
  const state=yield* s.board.nativeCommandWithHost({project:v.v.project.key,number:v.v.issue.number,commandID:v.frozen.id,expectedRevision:v.v.state.revision,action:v.frozen.action},v.writer,{verify:noResult,verifyTask:(req,actor)=>derive(s,input).pipe(Effect.flatMap(now=>same(now.writer,actor)&&req.commandID===now.frozen.id&&same(req.action,now.frozen.action)?Effect.succeed(now.frozen.action):Effect.fail(refuse("Exact current Task mandate differs"))),Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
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
 const d=yield* derive(s,input),run=d.v.state.taskRuns?.[input.taskID]
 if(!run||run.phase!==(d.v.revision.taskWorkflowBindings?'placed':'proposed')||run.mandateID!==d.frozen.id||!same(input.intent,d.frozen.intent))return yield* refuse('Presentation must bind exact current Task proposal')
 yield* placementOrigin(s,d)
})
type ReservationInput=Input&{mandateID:string;authorizationID:string}
const grant=Effect.fn('BoardNativeTaskMandate.grant')(function*(s:Services,input:ReservationInput,allowOutput=false){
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
const verifyRecordedReservation=Effect.fn('BoardNativeTaskMandate.verifyRecordedReservation')(function*(s:Services,g:Effect.Success<ReturnType<typeof grant>>){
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
  if(!state||state.column!=='backend'||state.authoritySessionID!==v.parent.id||state.planRef!==origin.planRevisionID||state.planReviewRef!==origin.reviewRef||state.taskGraph?.validationRef!==origin.validationRef||state.decisionID||!current||current.phase==='revoked'||current.mandateID!==origin.mandateID||current.mandateRevision!==origin.taskMandateRevision||current.definitionHash!==origin.definitionHash||current.prompt!==run.prompt||!same(current.model,run.model)||current.campaignID!==origin.campaignID||(current.authorizationID&&current.authorizationID!==id)||BoardNative.taskCampaignAuthority(now,v.issue.id,v.parent.id,run.campaignID!)?.id!==acquisition.id)return yield* refuse('Delegated Task scope changed')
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

/** Admit one frozen Task prompt to its native queue without scheduling a wake. */
export const stageExecution=Effect.fn('BoardNativeTaskMandate.stageExecution')(function*(s:Services&{sessions:Pick<SessionV2.Interface,'prompt'>;relay:Pick<Relay.Interface,'holder'|'currentStep'>},input:ReservationInput){
 const g=yield* grant(s,input),run=g.d.v.state.taskRuns?.[input.taskID]
 if(!run||(run.phase!=='bound'&&run.phase!=='queued')||!run.sessionID||run.authorizationID!==g.auth.id||run.reservationID!==g.action.reservationID)return yield* refuse('Task native bound arm unavailable')
 const reservation=yield* verifyRecordedReservation(s,g),bound=yield* WorkflowRecordsV2.readTask(s.db,run.sessionID).pipe(Effect.mapError(e=>refuse(e.reason)))
 if(!bound||bound.origin.taskID!==input.taskID||bound.origin.mandateID!==run.mandateID||bound.origin.authorizationID!==g.auth.id||bound.origin.reservationID!==reservation.id)return yield* refuse('Exact Task arm origin unavailable')
 const stage=yield* BoardTaskWorkflowMandate.authorizeStage(s.db,bound,s.relay).pipe(Effect.mapError(e=>refuse(e.reason)))
 const admitted=yield* s.sessions.prompt({sessionID:bound.executionSessionID,id:bound.origin.promptID,prompt:{text:run.prompt},delivery:'queue',resume:false},stage.options).pipe(Effect.mapError(e=>refuse(String(e))))
 const expected={sessionID:bound.executionSessionID,messageID:bound.origin.promptID,prompt:stage.prompt,delivery:'queue' as const}
 yield* BoardTaskWorkflowMandate.checkStage(s.db,expected,stage.options).pipe(Effect.mapError(e=>refuse(e.reason)))
 if(!SessionInput.equivalent(admitted,expected)||admitted.promotedSeq!==undefined)return yield* refuse('Task staged input receipt differs')

 const live=yield* BoardTaskWorkflowMandate.current(s.db,bound).pipe(Effect.mapError(e=>refuse(e.reason)))
 const currentRun=live.run,expectedTaskRevision=currentRun.phase==='queued'?currentRun.revision-1:currentRun.revision
 const workflowEventID='evt_maestro_workflow_bound_'+createHash('sha256').update(bound.executionSessionID,'utf8').digest('hex')
 const action={kind:'task-queued' as const,taskID:input.taskID,expectedTaskRevision,planRef:input.planRef,mandateID:input.mandateID,sessionID:bound.executionSessionID,workflowEventID,promptID:admitted.id,admittedSeq:admitted.admittedSeq}
 const commandID='task-queued-'+input.mandateID
 const state=yield* s.board.nativeCommandWithHost({project:g.d.v.project.key,number:g.d.v.issue.number,commandID,expectedRevision:live.state.revision,action},g.d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){
  const exact=yield* BoardTaskWorkflowMandate.authorizeStage(s.db,bound,s.relay).pipe(Effect.mapError(e=>refuse(e.reason)))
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
 const g=yield* grant(s,input),run=g.d.v.state.taskRuns?.[input.taskID]
 if(!run||(run.phase!=='queued'&&run.phase!=='turn-held')||!g.origin.placement||!run.sessionID||!run.promptID||run.admittedSeq===undefined||run.authorizationID!==g.auth.id)return yield* refuse('Exact current unresolved Task scope required')
 const reservation=yield* verifyRecordedReservation(s,g),id=SessionV2.ID.make(run.sessionID),bound=yield* BoardTaskWorkflowMandate.readTaskBound(s.db,id).pipe(Effect.mapError(e=>refuse(e.reason)))
 const proof=Effect.gen(function*(){
  const exact=yield* grant(s,input),r=yield* verifyRecordedReservation(s,exact);if(!same(exact.origin,g.origin)||!same(r,reservation))return yield* refuse('Current Task scope changed')
  const w=yield* BoardTaskWorkflowMandate.current(s.db,bound).pipe(Effect.mapError(e=>refuse(e.reason)))
  if(w.run.phase!=='queued'&&w.run.phase!=='turn-held')return yield* refuse('Task turn no longer unresolved')
  const receipt=yield* BoardNative.taskTurnHeldProof(s.db,{sessionID:id,promptID:run.promptID!,admittedSeq:run.admittedSeq!,prompt:run.prompt,model:run.model}).pipe(Effect.mapError(e=>refuse(e.message)))
  const holder=yield* s.relay.holder(bound.token).pipe(Effect.mapError(e=>refuse(String(e))));if(Option.getOrUndefined(holder)!==id)return yield* refuse('Exact Task arm holder changed')
  const view=yield* s.relay.currentStep(bound.token,bound.binding,g.origin.placement!.directory).pipe(Effect.mapError(e=>refuse(String(e))))
  if(view.state!=='active'||view.pending||view.human||view.ledgerSeq!==-1||view.attempt!==0)return yield* refuse('Unexpected Relay grade during unresolved Task')
  return {w,receipt,position:view.position}
 })
 const p=yield* proof,commandID='task-turn-held-'+run.mandateID,action={kind:'task-turn-held' as const,taskID:input.taskID,expectedTaskRevision:p.w.run.phase==='turn-held'?p.w.run.heldRevision!-1:p.w.run.revision,planRef:input.planRef,mandateID:run.mandateID,sessionID:id,position:p.position,receipt:p.receipt}
 const state=yield* s.board.nativeCommandWithHost({project:g.d.v.project.key,number:g.d.v.issue.number,commandID,expectedRevision:p.w.state.revision,action},g.d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){const now=yield* proof;if(!same(now.receipt,action.receipt)||now.position!==action.position||!same(req.action,action)||req.commandID!==commandID||!same(actor,g.d.writer))return yield* refuse('Exact unresolved Task proof changed');return action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
 if(state.taskRuns?.[input.taskID]?.phase!=='turn-held')return yield* refuse('Unresolved Task checkpoint missing')
 const rows=(yield* BoardNative.readJournalEntries(s.db,g.d.v.project.id)).filter(r=>r.event.issueID===g.d.v.issue.id&&r.event.commandID===commandID&&r.event.action.kind==='task-turn-held'&&same(r.event.action,action));if(rows.length!==1)return yield* refuse('Exact unresolved Task checkpoint absent')
 return {sessionID:id,taskID:input.taskID,eventID:rows[0]!.id,receipt:p.receipt,status:'outcome-unconfirmed' as const}
})

/** Local first-turn qualification. No tool execution, Relay grading, acceptance, or continuation. */
export const runExecution=Effect.fn('BoardNativeTaskMandate.runExecution')(function*(s:Services&{execution:SessionExecution.Interface;relay:Pick<Relay.Interface,'holder'|'currentStep'>},input:ReservationInput,mode:BoardTaskWorkflowMandate.RunMode='qualification'){
 const local=mode==='local-tools'
 const g=yield* grant(s,input,local),run=g.d.v.state.taskRuns?.[input.taskID]
 if(!run||(run.phase!=='queued'&&run.phase!=='turn-recorded'&&run.phase!=='turn-held')||!g.origin.placement||!run.sessionID||!run.promptID||run.admittedSeq===undefined||run.authorizationID!==g.auth.id)return yield* refuse('Exact queued isolated Task required')
 if(run.phase==='turn-held'){yield* observeTurnHeld(s,input);return yield* refuse('Task outcome unresolved; no automatic redispatch')}
 const reservation=yield* verifyRecordedReservation(s,g),id=SessionV2.ID.make(run.sessionID),bound=yield* BoardTaskWorkflowMandate.readTaskBound(s.db,id).pipe(Effect.mapError(e=>refuse(e.reason)))
 const guard=Effect.gen(function*(){const next=yield* grant(s,input,local),r=yield* verifyRecordedReservation(s,next);if(!same(next.origin,g.origin)||!same(r,reservation))return yield* refuse('Current Task qualification altered')}).pipe(Effect.mapError(e=>new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_RUN_PHYSICAL',detail:e.message})))
 // The durable current check already binds authority and plan. Re-read physical custody without repeating full Atlas qualification.
 const physical=Effect.gen(function*(){const actual=yield* placementOrigin(s,g.d,local);if(!same(actual,g.origin.placement))return yield* refuse('Current Task worktree custody changed')}).pipe(Effect.mapError(e=>new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_RUN_PHYSICAL',detail:e.message})))

 const result=Effect.gen(function*(){
  const w=yield* BoardTaskWorkflowMandate.current(s.db,bound).pipe(Effect.mapError(e=>refuse(e.reason)))
  const q=yield* SessionInput.find(s.db,run.promptID!);if(!q||q.sessionID!==id||q.promotedSeq===undefined)return undefined
  const receipt=yield* (local?BoardNative.taskLocalTurnProof:BoardNative.taskFirstTurnProof)(s.db,{sessionID:id,promptID:run.promptID!,admittedSeq:run.admittedSeq!,prompt:run.prompt,model:run.model}).pipe(Effect.mapError(e=>refuse(e.message)))
  if(w.run.phase!=='queued'&&w.run.phase!=='turn-recorded')return yield* refuse('Current Task turn scope changed')
  const holder=yield* s.relay.holder(bound.token).pipe(Effect.mapError(e=>refuse(String(e))));if(Option.getOrUndefined(holder)!==id)return yield* refuse('Native first-turn arm holder changed')
  const view=yield* s.relay.currentStep(bound.token,bound.binding,g.origin.placement!.directory).pipe(Effect.mapError(e=>refuse(String(e))))
  if(view.state!=='active'||view.pending||view.human||view.ledgerSeq!==-1||view.attempt!==0)return yield* refuse('Unexpected Relay grade during first-turn qualification')
  return {w,view,receipt}
 })
 const seal=(observed:NonNullable<Effect.Success<typeof result>>)=>Effect.gen(function*(){
  yield* guard.pipe(Effect.mapError(e=>refuse(e.reason)))
  const current=yield* BoardTaskWorkflowMandate.current(s.db,bound).pipe(Effect.mapError(e=>refuse(e.reason))),r=current.run
  if(r.phase!=='queued'&&r.phase!=='turn-recorded')return yield* refuse('Exact Task turn scope changed')
  const commandID='task-turn-recorded-'+r.mandateID,action={kind:'task-turn-recorded' as const,taskID:input.taskID,expectedTaskRevision:r.phase==='turn-recorded'?r.turnRevision!-1:r.revision,planRef:input.planRef,mandateID:r.mandateID,sessionID:id,position:observed.view.position,receipt:observed.receipt}
  const state=yield* s.board.nativeCommandWithHost({project:g.d.v.project.key,number:g.d.v.issue.number,commandID,expectedRevision:current.state.revision,action},g.d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){yield* guard.pipe(Effect.mapError(e=>refuse(e.reason)));const fresh=yield* result;if(!fresh||!same(fresh.receipt,action.receipt)||fresh.view.position!==action.position||!same(req.action,action)||req.commandID!==commandID||!same(actor,g.d.writer))return yield* refuse('Exact recorded Task turn changed');return action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  if(state.taskRuns?.[input.taskID]?.phase!=='turn-recorded')return yield* refuse('Task turn checkpoint missing')
  const rows=(yield* BoardNative.readJournalEntries(s.db,g.d.v.project.id)).filter(r=>r.event.issueID===g.d.v.issue.id&&r.event.commandID===commandID&&r.event.action.kind==='task-turn-recorded'&&same(r.event.action,action));if(rows.length!==1)return yield* refuse('Exact Task turn journal checkpoint absent')
  return {sessionID:id,taskID:input.taskID,promptID:observed.receipt.promptID,replyID:observed.receipt.replyID,stepEventID:observed.receipt.stepEndedEventID,eventID:rows[0]!.id,status:'recorded-ungraded' as const}
 })
 const previous=yield* Effect.exit(result);if(Exit.isFailure(previous)){const observed=yield* Effect.exit(observeTurnHeld(s,input));if(Exit.isSuccess(observed))return yield* refuse('Task outcome unresolved; no automatic redispatch');return yield* Effect.failCause(previous.cause)}if(previous.value)return yield* seal(previous.value)
 if(local)yield* grant(s,input) // Never adopt foreign dirty bytes at first admission.
 const ran=yield* Effect.exit(s.execution.exclusive(id,s.execution.withRunner(id,runner=>BoardTaskWorkflowMandate.withRun(s.db,bound,s.relay,physical,runner.run({sessionID:id,force:false}),mode,guard)),{discardPending:true}).pipe(Effect.mapError(e=>refuse(String(e)))))
 if(Exit.isFailure(ran)){yield* Effect.exit(observeTurnHeld(s,input));return yield* Effect.failCause(ran.cause)}
 if(Option.isNone(ran.value))return yield* refuse('Task execution busy')
 yield* guard.pipe(Effect.mapError(e=>refuse(e.reason)))
 const reply=yield* Effect.exit(result);if(Exit.isFailure(reply)){yield* Effect.exit(observeTurnHeld(s,input));return yield* Effect.failCause(reply.cause)}if(!reply.value)return yield* refuse('Task first-turn outcome retained or unknown; no automatic redispatch');return yield* seal(reply.value)
})

/** Explicit internal native local-tool qualifier. No general execution endpoint is enabled. */
export const runLocalExecution=(s:Parameters<typeof runExecution>[0],input:ReservationInput)=>runExecution(s,input,'local-tools')
/** Read-only candidate observation from the real isolated Task tree and exact recorded continuation. */
type CandidateServices=Services&{relay:Pick<Relay.Interface,'holder'|'currentStep'>}
const inspectCandidateWithGrant=Effect.fn('BoardNativeTaskMandate.inspectCandidateWithGrant')(function*(s:CandidateServices,input:ReservationInput,g:Effect.Success<ReturnType<typeof grant>>,mode:'pristine'|'settlement'='pristine'){
 const run=g.d.v.state.taskRuns?.[input.taskID],placement=g.origin.placement
 if(!run||(run.phase!=='turn-recorded'&&run.phase!=='candidate-recorded'&&run.phase!=='review-bound'&&run.phase!=='review-recorded'&&!(mode==='settlement'&&run.phase==='grade-recorded'))||!run.turn?.receipt.continuations||!placement||!run.sessionID||!run.promptID||run.admittedSeq===undefined)return yield* refuse('Exact local Task turn candidate required')
 const id=SessionV2.ID.make(run.sessionID),bound=yield* BoardTaskWorkflowMandate.readTaskBound(s.db,id).pipe(Effect.mapError(e=>refuse(e.reason)))
 yield* BoardTaskWorkflowMandate.current(s.db,bound).pipe(Effect.mapError(e=>refuse(e.reason)))
 const received=yield* BoardNative.taskLocalTurnProof(s.db,{sessionID:id,promptID:run.promptID,admittedSeq:run.admittedSeq,prompt:run.prompt,model:run.model}).pipe(Effect.mapError(e=>refuse(e.message)))
 if(!same(received,run.turn.receipt))return yield* refuse('Task candidate turn proof changed')
 const rows=(yield* BoardNative.readJournalEntries(s.db,g.d.v.project.id)).filter(r=>r.event.issueID===g.d.v.issue.id&&r.event.commandID==='task-turn-recorded-'+run.mandateID&&r.event.action.kind==='task-turn-recorded'&&same(r.event.action.receipt,run.turn!.receipt))
 if(rows.length!==1)return yield* refuse('Task candidate checkpoint missing')
 const holder=yield* s.relay.holder(bound.token).pipe(Effect.mapError(e=>refuse(String(e))));if(Option.getOrUndefined(holder)!==id)return yield* refuse('Task candidate holder changed')
 const view=yield* s.relay.currentStep(bound.token,bound.binding,placement.directory).pipe(Effect.mapError(e=>refuse(String(e))))
 if(mode==='pristine'&&(view.state!=='active'||view.pending||view.human||view.ledgerSeq!==-1||view.attempt!==0||view.position!==run.turn.position)||mode==='settlement'&&((run.phase!=='review-recorded'&&run.phase!=='grade-recorded')||!run.reviewResult||!run.candidate))return yield* refuse('Task candidate Relay cursor changed')
 const candidate=yield* WorkflowReviewV2.result(s.atlas.git,{worktree:placement.directory,base:placement.baseSHA,writePaths:g.d.workflow.writePaths,maxOutputBytes:2*1024*1024,strictWritePaths:true})
 if(candidate.status!=='ready')return yield* refuse('Task candidate '+candidate.status)
 return {taskID:input.taskID,mandateID:run.mandateID,definitionHash:run.definitionHash,planRef:run.planRef,validationRef:g.d.v.validation.id,reviewRef:g.d.v.review.id,turnEventID:rows[0]!.id,position:mode==='settlement'?run.turn.position:view.position,baseSHA:placement.baseSHA,tree:candidate.tree,sha256:candidate.sha256,changedPaths:candidate.changedPaths.slice().sort(),worktree:placement.directory}
})

export const inspectTaskCandidate=Effect.fn('BoardNativeTaskMandate.inspectTaskCandidate')(function*(s:CandidateServices,input:ReservationInput){return yield* inspectCandidateWithGrant(s,input,yield* grant(s,input,true))})
type CandidateProof=typeof import('@orchestra/schema/board').NativeTaskCandidateProof.Type
const taskCandidateBody=Effect.fn('BoardNativeTaskMandate.taskCandidateBody')(function*(s:CandidateServices,input:ReservationInput,known?:Effect.Success<ReturnType<typeof grant>>,mode:'pristine'|'settlement'='pristine'){
 const g=known??(yield* grant(s,input,true)),v=g.d.v,r=v.state.taskRuns?.[input.taskID],p=g.origin.placement
 if(!p||!r||!r.sessionID||(r.phase!=='turn-recorded'&&r.phase!=='candidate-recorded'&&r.phase!=='review-bound'&&r.phase!=='review-recorded'&&!(mode==='settlement'&&r.phase==='grade-recorded')))return yield* refuse('Exact Task candidate scope required')
 const c=yield* inspectCandidateWithGrant(s,input,g,mode)
 const receipt:CandidateProof={turnEventID:c.turnEventID,placementEventID:p.placementEventID,baseSHA:c.baseSHA,tree:c.tree,sha256:c.sha256,changedPaths:c.changedPaths.slice().sort(),artifactRef:BoardNative.taskCandidateRef({boardProjectID:v.project.id,issueID:v.issue.id,taskID:input.taskID,mandateID:r.mandateID,turnEventID:c.turnEventID})}
 if(r.candidate&&(!same(r.candidate.receipt,receipt)||r.candidate.position!==c.position))return yield* refuse('Recorded Task candidate changed; preserve original artifact')
 const action={kind:'task-candidate-recorded' as const,taskID:input.taskID,expectedTaskRevision:r.candidate? r.candidateRevision!-1:r.revision,planRef:input.planRef,mandateID:r.mandateID,sessionID:SessionV2.ID.make(r.sessionID),position:c.position,receipt}
 return {g,v,p,r,action,commandID:'task-candidate-recorded-'+r.mandateID}
})
const requireTaskDirectRef=Effect.fn('BoardNativeTaskMandate.requireTaskDirectRef')(function*(s:CandidateServices,worktree:string,ref:string){
 const symbolic=yield* s.atlas.git.run(['symbolic-ref','-q',ref],{cwd:worktree})
 if(symbolic.exitCode!==1||symbolic.truncated)return yield* refuse('Task artifact ref must not be symbolic')
})
const verifyTaskCandidateRef=Effect.fn('BoardNativeTaskMandate.verifyTaskCandidateRef')(function*(s:CandidateServices,worktree:string,r:CandidateProof){
 yield* requireTaskDirectRef(s,worktree,r.artifactRef)
 const git=s.atlas.git,ref=yield* git.run(['--no-replace-objects','rev-parse','--verify',r.artifactRef],{cwd:worktree}),kind=yield* git.run(['--no-replace-objects','cat-file','-t',r.tree],{cwd:worktree})
 if(ref.exitCode||ref.truncated||ref.text().trim()!==r.tree||kind.exitCode||kind.truncated||kind.text().trim()!=='tree')return yield* refuse('Exact immutable Task candidate ref differs')
})
export const freezeTaskCandidate=Effect.fn('BoardNativeTaskMandate.freezeTaskCandidate')(function*(s:CandidateServices&{execution:SessionExecution.Interface},input:ReservationInput){
 const initial=yield* taskCandidateBody(s,input),id=initial.action.sessionID
 if(initial.r.phase!=='turn-recorded'&&initial.r.phase!=='candidate-recorded')return yield* refuse('Frozen Task candidate already assigned to review')
 const acquired=yield* s.execution.exclusive(id,Effect.scoped(Flock.exclusive('board-task-artifact:'+initial.p.commonDirectory+':'+initial.action.receipt.artifactRef).pipe(Effect.mapError(()=>refuse('Task artifact lock unavailable')),Effect.andThen(Effect.gen(function*(){
  const now=yield* taskCandidateBody(s,input),a=now.action,r=a.receipt
  if((now.r.phase!=='turn-recorded'&&now.r.phase!=='candidate-recorded')||!same(a,initial.action)||!same(now.p,initial.p))return yield* refuse('Task candidate changed before freeze')
  const git=s.atlas.git,cwd=now.p.directory
  yield* requireTaskDirectRef(s,cwd,r.artifactRef)
  const exists=yield* git.run(['show-ref','--verify','--quiet',r.artifactRef],{cwd})
  if(exists.truncated)return yield* refuse('Task artifact reference unavailable')
  if(exists.exitCode===1){
   if(now.r.phase!=='turn-recorded')return yield* refuse('Recorded Task candidate reference disappeared; no reconstruction')
   yield* git.run(['update-ref','--no-deref',r.artifactRef,r.tree,'0'.repeat(r.tree.length)],{cwd})
  }else if(exists.exitCode!==0)return yield* refuse('Task artifact reference unavailable')
  yield* verifyTaskCandidateRef(s,cwd,r)
  const checked=yield* taskCandidateBody(s,input)
  if((checked.r.phase!=='turn-recorded'&&checked.r.phase!=='candidate-recorded')||!same(checked.action,a)||!same(checked.p,now.p))return yield* refuse('Task candidate drift after freeze')
  const state=yield* s.board.nativeCommandWithHost({project:checked.v.project.key,number:checked.v.issue.number,commandID:checked.commandID,expectedRevision:checked.v.state.revision,action:a},checked.g.d.writer,{verify:noResult,verifyTask:(req,actor)=>Effect.gen(function*(){
   const fresh=yield* taskCandidateBody(s,input)
   if(!same(fresh.action,a)||!same(fresh.p,checked.p)||!same(req.action,a)||req.commandID!==checked.commandID||!same(actor,fresh.g.d.writer))return yield* refuse('Exact Task candidate scope changed')
   yield* verifyTaskCandidateRef(s,fresh.p.directory,r);return a
  }).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  if(state.taskRuns?.[input.taskID]?.phase!=='candidate-recorded')return yield* refuse('Task candidate checkpoint missing')
  yield* verifyTaskCandidateRef(s,cwd,r)
  const rows=(yield* BoardNative.readJournalEntries(s.db,checked.v.project.id)).filter(e=>e.event.issueID===checked.v.issue.id&&e.event.commandID===checked.commandID&&e.event.action.kind==='task-candidate-recorded'&&same(e.event.action,a))
  if(rows.length!==1)return yield* refuse('Exact Task candidate checkpoint absent')
  return {eventID:rows[0]!.id,taskID:input.taskID,position:a.position,receipt:r,status:'candidate-recorded' as const}
 })))),{discardPending:false}).pipe(Effect.mapError(e=>refuse(String(e))))
 if(Option.isNone(acquired))return yield* refuse('Task execution busy')
 return acquired.value
})
const frozenFromBody=Effect.fn('BoardNativeTaskMandate.frozenFromBody')(function*(s:CandidateServices,c:Effect.Success<ReturnType<typeof taskCandidateBody>>){
 if(c.r.phase!=='candidate-recorded'&&c.r.phase!=='review-bound'&&c.r.phase!=='review-recorded'&&c.r.phase!=='grade-recorded')return yield* refuse('Task candidate not recorded')
 yield* verifyTaskCandidateRef(s,c.p.directory,c.action.receipt)
 const rows=(yield* BoardNative.readJournalEntries(s.db,c.v.project.id)).filter(e=>e.event.issueID===c.v.issue.id&&e.event.commandID===c.commandID&&e.event.action.kind==='task-candidate-recorded'&&same(e.event.action,c.action))
 if(rows.length!==1)return yield* refuse('Exact Task candidate checkpoint absent')
 return {eventID:rows[0]!.id,taskID:c.action.taskID,position:c.action.position,receipt:c.action.receipt,status:'candidate-recorded' as const}
})

export const verifyFrozenTaskCandidate=Effect.fn('BoardNativeTaskMandate.verifyFrozenTaskCandidate')(function*(s:CandidateServices,input:ReservationInput){return yield* frozenFromBody(s,yield* taskCandidateBody(s,input))})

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
  return {g,v,r,frozen,lead,scope,action,commandID:'task-review-bind-'+r.mandateID}
 })
 const first=yield* read
 yield* s.models.assertChild(first.v.parent.id,input.reviewModel).pipe(Effect.mapError(e=>refuse(String(e))))
 const guard=Effect.gen(function*(){const fresh=yield* read;if(!same(fresh.action,first.action)||!same(fresh.scope,first.scope)||!same(fresh.frozen,first.frozen))return yield* refuse('Task review scope changed');return fresh})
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
export const reviewTaskCandidate=Effect.fn('BoardNativeTaskMandate.reviewTaskCandidate')(function*(s:TaskReviewServices,input:ReservationInput&{reviewModel:Model.Ref}){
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
 })
 const first=yield* load,{v,artifact}=first
 const guard=Effect.gen(function*(){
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
const readTaskReviewCheckpoint=Effect.fn('BoardNativeTaskMandate.readTaskReviewCheckpoint')(function*(s:CandidateServices,input:ReservationInput&{reviewReceiptID:string},mode:'pristine'|'settlement'='pristine'){
  const c=yield* taskCandidateBody(s,input,undefined,mode),{v,r,p,g}=c,frozen=yield* frozenFromBody(s,c)
  const replay=r.phase==='review-recorded'||r.phase==='grade-recorded'
  if(!r.sessionID||!r.review||!r.turn||!r.candidate||(r.phase!=='review-bound'&&!replay)||r.review.candidateEventID!==frozen.eventID)return yield* refuse('Exact bound Task review required')
  const binds=(yield* BoardNative.readJournalEntries(s.db,v.project.id)).filter(e=>e.event.issueID===v.issue.id&&e.event.commandID==='task-review-bind-'+r.mandateID&&e.event.action.kind==='task-review-bind'&&e.event.action.taskID===input.taskID&&e.event.action.mandateID===r.mandateID&&e.event.action.sessionID===r.sessionID&&e.event.action.candidateEventID===frozen.eventID&&e.event.action.reviewerSessionID===r.review!.reviewerSessionID&&same(e.event.action.model,r.review!.model))
  if(binds.length!==1)return yield* refuse('Exact Task review bind checkpoint missing')
  if(v.revision.revision!=='v4')return yield* refuse('Exact approved Task plan required')
  const definition=yield* MaestroPlanningTools.readBoardDefinition(s,v.revision),task=definition.tasks?.find(x=>x.id===input.taskID)
  if(!task||definition.workCard!==v.validation.workCard)return yield* refuse('Exact approved Task contract missing')
  const reviewer=SessionV2.ID.make(r.review.reviewerSessionID),artifact:MaestroReviewRecords.TaskReviewArtifact={scope:{taskID:input.taskID,mandateID:r.mandateID,definitionHash:r.definitionHash,candidateEventID:frozen.eventID},leadSessionID:reviewer,artifactRef:frozen.receipt.artifactRef,worktree:p.directory,baseSHA:frozen.receipt.baseSHA,headSHA:frozen.receipt.tree,sha256:frozen.receipt.sha256,changedPaths:frozen.receipt.changedPaths,writePaths:g.d.workflow.writePaths,taskContract:{title:task.title,goal:task.goal,workCard:task.workCard},reviewSettings:yield* MaestroReviewTools.taskReviewSettings(s.db,v.project.id,v.parent.projectID)}
  const expected={sessionID:v.parent.id,projectID:v.parent.projectID,boardProjectID:v.project.id,issueID:v.issue.id,validationRecordID:v.validation.id,workCardHash:v.validation.workCardHash,reviewPolicyHash:v.validation.reviewPolicyHash,planRef:v.revision.id,bindEventID:binds[0]!.id,reviewerSessionID:reviewer,model:r.review.model,artifact}
  yield* MaestroReviewRecords.requireTaskReviewIdentity(s.db,v.parent.id,frozen.eventID,input.reviewReceiptID)
  const review=yield* MaestroReviewRecords.verifyTaskOrigin(s,input.reviewReceiptID,expected),proof=yield* BoardNative.taskReviewNativeProof(s.db,input.reviewReceiptID).pipe(Effect.mapError(e=>refuse(e.message)))
  const result={reviewReceiptID:review.id,verdict:review.verdict,settlement:{assistantMessageID:SessionMessage.ID.make(r.turn.receipt.replyID),expected:{position:r.candidate.position,attempt:0,ledgerSeq:-1}},receipt:proof}
  if(replay&&!same(r.reviewResult,result))return yield* refuse('Recorded Task review result differs')
  const action={kind:'task-review-recorded' as const,taskID:input.taskID,expectedTaskRevision:replay?r.reviewResultRevision!-1:r.revision,planRef:input.planRef,mandateID:r.mandateID,sessionID:SessionV2.ID.make(r.sessionID),candidateEventID:frozen.eventID,reviewerSessionID:reviewer,...result}
  return {c,v,frozen,action,commandID:'task-review-recorded-'+r.mandateID}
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


// Internal one-step signed grade qualifier. A grade is not official Task acceptance.
type TaskGradeServices=CandidateServices&{execution:SessionExecution.Interface;relay:Pick<Relay.Interface,'holder'|'currentStep'|'transition'|'settledReceipt'>;publication:RelayWorkflowBinding.PublicationPort;permission:Pick<PermissionV2.Interface,'evaluate'>;processes:AppProcess.Interface}
const gradeHeld=(e:unknown)=>e instanceof RelayWorkflowBinding.Held?e:new RelayWorkflowBinding.Held({reason:'WORKFLOW_BOARD_TASK_GRADE_HELD',detail:e instanceof Error?e.message:String(e)})
const gradeProofFromSigned=(signed:Effect.Success<ReturnType<NonNullable<Relay.Interface['settledReceipt']>>>)=>Schema.decodeUnknownSync(BoardSchema.NativeTaskGradeProof)({anchor:signed.anchor,evaluation:signed.evaluation,checklist:signed.checklist.map(x=>({seq:x.seq,h:x.h,item:x.item,verdict:x.verdict,graded_by:x.graded_by,oracle:x.oracle,...(x.host_check!==undefined?{host_check:x.host_check}:{}),...(x.event_id!==undefined?{event_id:x.event_id}:{}),...(x.revision!==undefined?{revision:x.revision}:{})}))})
const resolveTaskGrade=Effect.fn('BoardNativeTaskMandate.resolveTaskGrade')(function*(s:TaskGradeServices,input:ReservationInput&{reviewReceiptID:string},mode:'grade'|'verify'='grade'){
 const read=Effect.gen(function*(){
  const checked=yield* readTaskReviewCheckpoint(s,input,'settlement'),{c,v,action,frozen}=checked,r=c.r
  if((r.phase!=='review-recorded'&&r.phase!=='grade-recorded')||!r.reviewResult||action.verdict!=='APPROVE')return yield* refuse('An approved recorded Task review is required; no grade for REJECT or unqualified rework')
  // Only frozen tracked input is qualified here; ignored dependencies require a separately verified grant.
  const ignored=yield* WorkflowReviewV2.literalGit(s.atlas.git).run(['ls-files','--others','--ignored','--exclude-standard','-z'],{cwd:c.p.directory})
  if(ignored.exitCode!==0||ignored.truncated||ignored.stdout.length)return yield* refuse('Unreviewed ignored Task inputs require a verified dependency grant')
  const rows=(yield* BoardNative.readJournalEntries(s.db,v.project.id)).filter(e=>e.event.issueID===v.issue.id&&e.event.commandID===checked.commandID&&e.event.action.kind==='task-review-recorded'&&same(e.event.action,action))
  if(rows.length!==1)return yield* refuse('Exact Task review checkpoint absent')
  const bound=yield* BoardTaskWorkflowMandate.readTaskBound(s.db,action.sessionID).pipe(Effect.mapError(e=>refuse(e.reason)))
  const plan=yield* RelayWorkflowBinding.revalidate(s.publication,bound.binding.definition).pipe(Effect.mapError(e=>refuse(e.reason)))
  // Bound task parameters are data, never permission to alter the native launcher/toolchain or credential environment.
  if(Object.keys(bound.binding.definition.parameters).some(k=>/^(?:PATH|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|TMPDIR|TMP|TEMP|(?:XDG|CARGO|RUSTUP|BUN|NODE|LD|DYLD|GIT|PYTHON|RUBY|PERL|NPM|PIP|UV|GO)[_A-Z0-9]*|BASH_ENV|ENV|SHELLOPTS|BASHOPTS)$/i.test(k)))return yield* refuse('Task grade parameters may not grant operational environment')
  const wp=plan.sprint.work_packages[0],controls=wp?.checklist??[],pkg=controls.filter(x=>x.host_check==='package-verification'),cold=controls.filter(x=>x.host_check==='cold-review')
  if(plan.sprint.work_packages.length!==1||!wp||(wp.kind!==undefined&&wp.kind!=='execute')||pkg.length!==1||cold.length!==1||new Set(controls.map(x=>x.id)).size!==controls.length||controls.some(x=>x.host_check?x.host_check!=='cold-review'&&x.host_check!=='package-verification':typeof x.cmd!=='string'||!x.cmd.trim()||x.cmd.includes('\0')||!!x.judge||!!x.diff||!!x.context||!!x.paths?.length)||!same(plan.definition,bound.binding.definition))return yield* refuse('Only exact one-step deterministic native terminal Task grade is qualified')
  return {checked,bound,wp:wp.id,pkg:pkg[0]!.id,cold:cold[0]!.id,controls,reviewEventID:rows[0]!.id}
 })
 const first=yield* read,id=first.bound.executionSessionID,p=first.checked.c.p,settlement=first.checked.action.settlement,token=first.bound.token,binding=first.bound.binding
 const readSigned=s.relay.settledReceipt
 if(!readSigned)return yield* refuse('Native signed settlement reader unavailable')
 const acquired=yield* s.execution.exclusive(id,Effect.scoped(Flock.exclusive('board-task-artifact:'+p.commonDirectory+':'+first.checked.frozen.receipt.artifactRef).pipe(Effect.mapError(()=>refuse('Task artifact lock unavailable')),Effect.andThen(Effect.gen(function*(){
  const guard=Effect.gen(function*(){const now=yield* read;if(!same(now.checked.action,first.checked.action)||!same(now.checked.frozen,first.checked.frozen)||!same(now.checked.c.p,p)||!same(now.bound,first.bound)||now.wp!==first.wp||now.pkg!==first.pkg||now.cold!==first.cold||!same(now.controls,first.controls)||now.reviewEventID!==first.reviewEventID)return yield* refuse('Task review/grade authority changed');return now}).pipe(Effect.mapError(gradeHeld))
  yield* guard
  const view=yield* s.relay.currentStep(token,binding,p.directory).pipe(Effect.mapError(gradeHeld))
  if(view.wp!==first.wp||view.position!==settlement.expected.position||view.human||(view.pending&&(!same(view.pending.binding,binding)||!same(view.pending.settlement,settlement))))return yield* refuse('Exact Task grade cursor differs')
  let prepared:WorkflowSettlementV2.Outcome|undefined,evaluated:RelayArm.Evaluation|undefined
  const host={projectID:first.checked.v.parent.projectID,sessionID:first.checked.v.parent.id}
  const profile:ToolSafety.Profile={requireSandbox:true,writeRoots:[],sandbox:{enabled:true,scratch:true,unconfinedFallback:false,allowedDomains:[],readRoots:[p.directory],denyPaths:[p.commonDirectory],readyPinned:true}}
  const commandPermit=(program:string)=>Effect.gen(function*(){
   for(const sessionID of [first.checked.v.parent.id,id]){
    if((yield* s.permission.evaluate({sessionID,action:'bash',resources:[program],metadata:{completionCheck:true}}))!=='allow')return yield* new RelayWorkflowBinding.Held({reason:'WORKFLOW_TASK_COMMAND_PERMISSION_UNAVAILABLE'})
   }
  }).pipe(Effect.mapError(gradeHeld))
  const nativePermit=(x:{program:string;cwd:string;env:Readonly<Record<string,string>>})=>Effect.gen(function*(){
   if(x.cwd!==p.directory||!same(x.env,binding.definition.parameters)||!first.controls.some(c=>!c.host_check&&c.cmd===x.program))return yield* new RelayWorkflowBinding.Held({reason:'WORKFLOW_TASK_COMMAND_SCOPE_MISMATCH'})
   yield* guard;yield* commandPermit(x.program)
  })

  if(mode==='grade'&&first.checked.c.r.phase==='review-recorded'&&(view.pending||(view.state==='active'&&view.attempt===settlement.expected.attempt&&view.ledgerSeq===settlement.expected.ledgerSeq))){
   evaluated=yield* BoardTaskWorkflowMandate.withGrade(s.db,first.bound,settlement,guard.pipe(Effect.asVoid),s.relay.transition({token,binding,settlement,agentID:id,revalidate:()=>guard.pipe(Effect.asVoid),prepare:()=>Effect.gen(function*(){
    yield* guard
    for(const control of first.controls)if(!control.host_check)yield* commandPermit(control.cmd!)
    const authorize=(command:string)=>Effect.gen(function*(){const request={sessionID:first.checked.v.parent.id,action:'bash',resources:[command],metadata:{completionCheck:true}};if((yield* s.permission.evaluate(request))!=='allow')return yield* new RelayWorkflowBinding.Held({reason:'WORKFLOW_TASK_PACKAGE_PERMISSION_UNAVAILABLE'})})
    const verified=yield* WorkflowSettlementV2.verification(p.directory,authorize,{profile,projectID:host.projectID}).pipe(Effect.provideService(FSUtil.Service,s.atlas.fs),Effect.provideService(AppProcess.Service,s.processes),Effect.mapError(gradeHeld))
    if(verified.outcome.status!=='pass'&&verified.outcome.status!=='fail')return yield* new RelayWorkflowBinding.Held({reason:'WORKFLOW_TASK_PACKAGE_EVIDENCE_UNAVAILABLE',detail:verified.reason??verified.outcome.status})
    yield* guard;prepared=verified.outcome
   }),hostChecks:new Map([
    ['package-verification',WorkflowSettlementV2.adapt(guard.pipe(Effect.andThen(Effect.suspend(()=>prepared?Effect.succeed(prepared):Effect.fail(new RelayWorkflowBinding.Held({reason:'WORKFLOW_TASK_PACKAGE_EVIDENCE_MISSING'}))))),host)],
    ['cold-review',WorkflowSettlementV2.adapt(guard.pipe(Effect.as({status:'pass' as const,exitCode:0})),host,input.reviewReceiptID)]
   ])}).pipe(Effect.provideService(Relay.NativeGatePermit,nativePermit),Effect.provideService(ToolSafety.RuntimeProfile,profile),Effect.provideService(ToolSafety.NativeContext,{directory:p.directory,projectID:host.projectID}),Effect.mapError(gradeHeld)))
  }
  yield* guard
  const signed=yield* readSigned({token,binding,settlement,worktree:p.directory}).pipe(Effect.mapError(gradeHeld)),e=signed.evaluation
  if(evaluated&&!same(evaluated,e))return yield* refuse('Native signed grade differs')
  if(e.wp!==first.wp||!e.capture?.complete||e.capture.results.length!==2)return yield* refuse('Native mandatory host capture absent')
  yield* WorkflowSettlementV2.requireReviewCapture(e,[first.cold],{codeReviewID:input.reviewReceiptID,verdict:'APPROVE',candidate:{projectID:host.projectID,authoritySessionID:host.sessionID,base:p.baseSHA}})
  const packageResults=e.capture.results.filter(x=>x.name===first.pkg),pr=packageResults[0]
  if(packageResults.length!==1||!pr||!['pass','fail'].includes(pr.status)||pr.provenance.source!=='host-check'||pr.provenance.projectID!==host.projectID||pr.provenance.sessionID!==host.sessionID||pr.provenance.revision!==p.baseSHA||pr.provenance.revisionKind!=='git'||!pr.provenance.eventID)return yield* refuse('Native package verification evidence differs')
  if(signed.checklist.length!==first.controls.length)return yield* refuse('Native checklist evidence incomplete')
  for(const control of first.controls){
   const rows=signed.checklist.filter(x=>x.item===control.id),row=rows[0],oracle=createHash('sha256').update(control.host_check?'host_check:'+control.host_check:control.cmd!,'utf8').digest('hex')
   if(rows.length!==1||!row||row.graded_by!=='deterministic'||row.oracle!==oracle||row.verdict!==(e.failing.includes(control.id)?'fail':'pass'))return yield* refuse('Native deterministic checklist evidence differs')
   if(control.host_check){
    const capture=e.capture.results.find(x=>x.name===control.id)
    if(!capture||row.host_check!==control.host_check||row.event_id!==capture.provenance.eventID||row.revision!==capture.provenance.revision)return yield* refuse('Native host checklist evidence differs')
   }else if(row.host_check!==undefined||row.event_id!==undefined)return yield* refuse('Native command checklist provenance differs')
  }
  const gradeProof=gradeProofFromSigned(signed)
  if(!BoardNative.taskGradeProofValid(gradeProof,first.checked.c.r,host.sessionID,host.projectID))return yield* refuse('Exact signed Task grade proof shape differs')
  if(first.checked.c.r.phase==='grade-recorded'&&!same(first.checked.c.r.gradeResult?.proof,gradeProof))return yield* refuse('Recorded Task grade proof differs')
  if(e.outcome==='complete'&&!e.failing.length&&pr.status==='pass'&&signed.view.state==='complete')return {status:'signed-terminal-grade-not-accepted' as const,evaluation:e,anchor:signed.anchor,reviewEventID:first.reviewEventID,reviewReceiptID:input.reviewReceiptID,proof:gradeProof,witness:signed}
  if(e.outcome==='gate-fail'&&e.failing.length&&signed.view.state==='active'&&signed.view.attempt===settlement.expected.attempt+1)return {status:'signed-grade-failed-not-accepted' as const,evaluation:e,anchor:signed.anchor,reviewEventID:first.reviewEventID,reviewReceiptID:input.reviewReceiptID,proof:gradeProof,witness:signed}
  return yield* refuse('No qualified signed terminal Task grade')
 })))),{discardPending:false}).pipe(Effect.mapError(e=>refuse(String(e))))
 if(Option.isNone(acquired))return yield* refuse('Task execution busy')
 const {witness,...result}=acquired.value;return {result,checked:first.checked,witness}
})

export const gradeTaskReview=(s:TaskGradeServices,input:ReservationInput&{reviewReceiptID:string})=>resolveTaskGrade(s,input,'grade').pipe(Effect.map(x=>x.result))

// This checkpoint consumes only a read-only verified existing signed grade; never performs a grade.
export const recordTaskGrade=Effect.fn('BoardNativeTaskMandate.recordTaskGrade')(function*(s:TaskGradeServices,input:ReservationInput&{reviewReceiptID:string}){
 const read=Effect.gen(function*(){
  const x=yield* resolveTaskGrade(s,input,'verify'),{checked,result}=x,{c,v,frozen}=checked,r=c.r
  if(r.phase!=='review-recorded'&&r.phase!=='grade-recorded')return yield* refuse('Exact Task grade phase required')
  const action={kind:'task-grade-recorded' as const,taskID:input.taskID,expectedTaskRevision:r.phase==='grade-recorded'?r.gradeResultRevision!-1:r.revision,planRef:input.planRef,mandateID:r.mandateID,sessionID:SessionV2.ID.make(r.sessionID!),candidateEventID:frozen.eventID,reviewEventID:result.reviewEventID,reviewReceiptID:input.reviewReceiptID,settlement:checked.action.settlement,proof:result.proof}
  if(r.gradeResult&&(r.gradeResult.candidateEventID!==action.candidateEventID||r.gradeResult.reviewEventID!==action.reviewEventID||r.gradeResult.reviewReceiptID!==action.reviewReceiptID||!same(r.gradeResult.settlement,action.settlement)||!same(r.gradeResult.proof,action.proof)))return yield* refuse('Recorded Task grade differs')
  return {c,v,action,witness:x.witness,commandID:'task-grade-recorded-'+r.mandateID}
 })
 const first=yield* read
 if(first.c.r.phase!=='grade-recorded'){
  const state=yield* s.board.nativeCommandWithHost({project:first.v.project.key,number:first.v.issue.number,commandID:first.commandID,expectedRevision:first.v.state.revision,action:first.action},first.c.g.d.writer,{verify:noResult,taskGradeWitness:first.witness,verifyTask:(req,actor)=>Effect.gen(function*(){const now=yield* read;if(!same(now.action,first.action)||!same(req.action,now.action)||req.commandID!==now.commandID||!same(actor,now.c.g.d.writer))return yield* refuse('Task signed grade changed');return now.action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  if(state.taskRuns?.[input.taskID]?.phase!=='grade-recorded')return yield* refuse('Task signed grade checkpoint absent')
 }
 const rows=(yield* BoardNative.readJournalEntries(s.db,first.v.project.id)).filter(e=>e.event.issueID===first.v.issue.id&&e.event.commandID===first.commandID&&e.event.action.kind==='task-grade-recorded'&&same(e.event.action,first.action));if(rows.length!==1)return yield* refuse('Exact Task signed grade checkpoint missing')
 return {eventID:rows[0]!.id,proof:first.action.proof,status:'grade-recorded-not-accepted' as const}
})

// A Task acceptance produces one canonical immutable Git object/ref, then the Maestro records official closure.
const acceptedObject=Effect.fnUntraced(function*(s:CandidateServices,cwd:string,x:Parameters<typeof BoardNative.taskAcceptedCommit>[0],create:boolean){
 const expected=yield* Effect.try({try:()=>BoardNative.taskAcceptedCommit(x),catch:()=>refuse('Invalid deterministic Task accepted commit identity')}),git=WorkflowReviewV2.literalGit(s.atlas.git)
 if(create){const wrote=yield* git.run(['hash-object','-t','commit','-w','--stdin'],{cwd,stdin:Stream.make(expected.bytes)});if(wrote.exitCode||wrote.truncated||wrote.text().trim()!==expected.commitSHA)return yield* refuse('Deterministic Task commit write differs')}
 const raw=yield* git.run(['cat-file','commit',expected.commitSHA],{cwd}),tree=yield* git.run(['cat-file','-t',x.tree],{cwd}),base=yield* git.run(['cat-file','-t',x.baseSHA],{cwd})
 if(raw.exitCode||raw.truncated||!raw.stdout.equals(expected.bytes)||tree.exitCode||tree.truncated||tree.text().trim()!=='tree'||base.exitCode||base.truncated||base.text().trim()!=='commit')return yield* refuse('Exact accepted Task commit or objects unavailable')
 return expected.commitSHA
})
const verifyAcceptedRef=Effect.fnUntraced(function*(s:CandidateServices,cwd:string,ref:string,sha:string){
 const git=WorkflowReviewV2.literalGit(s.atlas.git),symbolic=yield* git.run(['symbolic-ref','-q',ref],{cwd}),value=yield* git.run(['rev-parse','--verify',ref],{cwd})
 if(symbolic.exitCode!==1||symbolic.truncated||value.exitCode||value.truncated||value.text().trim()!==sha)return yield* refuse('Exact direct accepted Task ref unavailable')
})
type AcceptanceInput=ReservationInput&{reviewReceiptID:string;gradeEventID:string}
type TaskAcceptanceServices=TaskGradeServices&{localArtifactPolicy?:BoardNativeIntegration.Services['localArtifactPolicy']}
const readAcceptedTask=Effect.fn('BoardNativeTaskMandate.readAcceptedTask')(function*(s:CandidateServices,input:AcceptanceInput){
 const plan=yield* GovernanceRecordsV2.readWorkflowRevision(s.db,input.planRef).pipe(Effect.mapError(e=>refuse(e.reason)))
 if(plan.revision!=='v4')return yield* refuse('Exact Board Task plan required')
 const origin=plan.upstreamAttribution.dispatch,coreProjectID=plan.upstreamAttribution.projectID,project=yield* s.board.nativeProject(coreProjectID).pipe(Effect.mapError(e=>refuse(e.message)))
 if(project.kind!=='bound'||project.project.id!==origin.boardProjectID||!project.cards.some(c=>c.issue.id===origin.issueID))return yield* refuse('Selected Task Board scope unavailable')
 const history=yield* BoardNative.readProjectJournalEntries(s.db,project.project.id),rows=BoardNative.cardJournalEntries(history).filter(r=>r.event.issueID===origin.issueID&&r.event.commandID==='task-accepted-'+input.mandateID)
 if(!rows.length)return undefined
 const row=rows[0]!,a=row.event.action
 if(rows.length!==1||a.kind!=='task-accepted'||a.taskID!==input.taskID||a.planRef!==input.planRef||a.mandateID!==input.mandateID||a.proof.gradeEventID!==input.gradeEventID||a.proof.reviewReceiptID!==input.reviewReceiptID||row.event.actor.kind!=='seat'||row.event.actor.seat!=='maestro'||row.event.actor.sessionID!==plan.sessionID)return yield* refuse('Exact historical Task acceptance scope differs')
 const before=BoardNative.projectedProject(history.filter(x=>x.seq<row.seq)).cards.get(BoardSchema.IssueID.make(origin.issueID)),at=BoardNative.projectedProject(history.filter(x=>x.seq<=row.seq)).cards.get(BoardSchema.IssueID.make(origin.issueID)),prior=before?.taskRuns?.[input.taskID],r=at?.taskRuns?.[input.taskID]
 if(!prior||prior.phase!=='grade-recorded'||prior.revision!==a.expectedTaskRevision||!r||r.phase!=='accepted'||r.acceptanceRevision!==r.revision||!same(r.acceptance,a.proof)||r.authorizationID!==input.authorizationID||r.mandateID!==input.mandateID||r.sessionID!==a.sessionID||!same(r.model,input.model)||!r.placement||!r.gradeResult||r.gradeResult.proof.evaluation.outcome!=='complete')return yield* refuse('Exact historical Task acceptance checkpoint differs')
 const grade=BoardNative.cardJournalEntries(history).find(x=>x.id===input.gradeEventID&&x.seq<row.seq)
 if(!grade||grade.event.issueID!==origin.issueID||grade.event.action.kind!=='task-grade-recorded'||grade.event.action.taskID!==input.taskID||grade.event.action.mandateID!==input.mandateID||grade.event.action.reviewReceiptID!==input.reviewReceiptID||!same(grade.event.action.proof,r.gradeResult.proof)||grade.event.occurredAt===undefined)return yield* refuse('Exact historical signed grade checkpoint differs')
 const pinned=yield* BoardNativePlanRead.read(s,coreProjectID,origin.issueID,row.seq).pipe(Effect.mapError(e=>refuse(e.message)))
 if(pinned.kind!=='verified'||pinned.planRef!==input.planRef||pinned.readiness.validationID!==input.validationRef||!pinned.tasks?.some(t=>t.id===input.taskID&&t.taskMandateStatus==='accepted'&&t.taskAcceptance?.eventID===row.id&&same(t.taskAcceptance.proof,a.proof)))return yield* refuse('Historical Task acceptance evidence unavailable')
 const p=r.placement,ports=s.placementPorts
 if(!ports)return yield* refuse('Accepted Task source custody unavailable')
 const source=yield* ports.git.repo.discover(AbsolutePath.make(p.sourceDirectory))
 if(!source||source.worktree!==p.sourceDirectory||source.commonDirectory!==p.commonDirectory||(yield* s.atlas.fs.realPath(source.worktree))!==source.worktree||(yield* s.atlas.fs.realPath(source.commonDirectory))!==source.commonDirectory)return yield* refuse('Accepted Task source repository differs')
 const resolved=yield* ports.projects.resolve(source.worktree)
 if(resolved.id!==coreProjectID||resolved.directory!==source.worktree||resolved.vcs?.type!=='git'||resolved.vcs.store!==source.commonDirectory)return yield* refuse('Accepted Task project custody differs')
 const sha=yield* acceptedObject(s,source.worktree,{tree:a.proof.tree,baseSHA:a.proof.baseSHA,gradeEventID:grade.id,occurredAt:grade.event.occurredAt},false)
 if(sha!==a.proof.commitSHA||a.proof.acceptedRef!==BoardNative.taskAcceptedRef({boardProjectID:project.project.id,issueID:origin.issueID,taskID:input.taskID,mandateID:input.mandateID,gradeEventID:grade.id}))return yield* refuse('Historical accepted Task commit identity differs')
 yield* verifyAcceptedRef(s,source.worktree,a.proof.acceptedRef,sha)
 return {eventID:row.id,taskID:input.taskID,commitSHA:sha,acceptedRef:a.proof.acceptedRef,status:'accepted' as const}
})
export const acceptTask=Effect.fn('BoardNativeTaskMandate.acceptTask')(function*(s:TaskAcceptanceServices,input:AcceptanceInput){
 const replay=yield* readAcceptedTask(s,input)
 if(replay)return replay
 const read=Effect.gen(function*(){
  const checked=yield* readTaskReviewCheckpoint(s,input,'settlement'),{v,c,frozen}=checked,r=c.r
  if(r.phase!=='grade-recorded'||!r.gradeResult||r.gradeResult.proof.evaluation.outcome!=='complete'||r.gradeResult.proof.evaluation.failing.length||!s.relay.settledReceipt||!s.localArtifactPolicy)return yield* refuse('Exact terminal signed Task grade and explicit local acceptance policy required')
  const grades=(yield* BoardNative.readJournalEntries(s.db,v.project.id)).filter(e=>e.event.issueID===v.issue.id&&e.event.commandID==='task-grade-recorded-'+r.mandateID&&e.event.action.kind==='task-grade-recorded'&&e.event.action.taskID===input.taskID&&e.event.action.mandateID===r.mandateID&&e.event.action.reviewReceiptID===input.reviewReceiptID&&e.event.action.planRef===input.planRef&&e.event.action.sessionID===r.sessionID&&e.event.action.expectedTaskRevision+1===r.gradeResultRevision&&same({candidateEventID:e.event.action.candidateEventID,reviewEventID:e.event.action.reviewEventID,reviewReceiptID:e.event.action.reviewReceiptID,settlement:e.event.action.settlement,proof:e.event.action.proof},r.gradeResult)&&e.event.actor.kind==='seat'&&e.event.actor.seat==='maestro'&&e.event.actor.sessionID===v.parent.id)
  const grade=grades[0]
  if(grades.length!==1||!grade||grade.id!==input.gradeEventID||grade.event.occurredAt===undefined)return yield* refuse('Exact Task grade event required')
  const bound=yield* BoardTaskWorkflowMandate.readTaskBound(s.db,checked.action.sessionID).pipe(Effect.mapError(e=>refuse(e.reason)))
  yield* RelayWorkflowBinding.revalidate(s.publication,bound.binding.definition).pipe(Effect.mapError(e=>refuse(e.reason)))
  const signed=yield* s.relay.settledReceipt({token:bound.token,binding:bound.binding,settlement:r.gradeResult.settlement,worktree:c.p.directory,anchor:r.gradeResult.proof.anchor}).pipe(Effect.mapError(gradeHeld)),proof=gradeProofFromSigned(signed)
  if(signed.view.state!=='complete'||!same(proof,r.gradeResult.proof)||!RelayWorkflowEvaluator.receiptMatches(signed,{token:bound.token,binding:bound.binding,settlement:r.gradeResult.settlement,worktree:c.p.directory,proof:r.gradeResult.proof})||!BoardNative.taskGradeProofValid(proof,r,v.parent.id,v.parent.projectID))return yield* refuse('Exact terminal signed Task grade differs')
  const policy=yield* s.localArtifactPolicy({boardProjectID:v.project.id,issueID:v.issue.id,candidateRef:frozen.receipt.artifactRef})
  if(policy.closureAuthority!=='maestro')return yield* refuse('Local Task acceptance is not authorized for Maestro')
  const ref=BoardNative.taskAcceptedRef({boardProjectID:v.project.id,issueID:v.issue.id,taskID:input.taskID,mandateID:r.mandateID,gradeEventID:grade.id})
  const bytes={tree:frozen.receipt.tree,baseSHA:frozen.receipt.baseSHA,gradeEventID:grade.id,occurredAt:grade.event.occurredAt}
  const commit=BoardNative.taskAcceptedCommit(bytes)
  const action={kind:'task-accepted' as const,taskID:input.taskID,expectedTaskRevision:r.revision,planRef:input.planRef,mandateID:r.mandateID,sessionID:checked.action.sessionID,proof:{gradeEventID:grade.id,candidateEventID:frozen.eventID,reviewReceiptID:input.reviewReceiptID,baseSHA:frozen.receipt.baseSHA,tree:frozen.receipt.tree,sha256:frozen.receipt.sha256,candidateRef:frozen.receipt.artifactRef,commitSHA:commit.commitSHA,acceptedRef:ref,gradeAnchor:proof.anchor,policy:'local-immutable-task-v1' as const}}
  return {checked,c,v,frozen,grade,bytes,action,signed}
 })
 const first=yield* read,id=first.action.sessionID,p=first.c.p
 const acquired=yield* s.execution.exclusive(id,Effect.scoped(Flock.exclusive('board-task-artifact:'+p.commonDirectory+':'+first.frozen.receipt.artifactRef).pipe(Effect.mapError(()=>refuse('Task artifact lock unavailable')),Effect.andThen(Effect.gen(function*(){
  const prior=yield* readAcceptedTask(s,input);if(prior)return prior
  const guard=Effect.gen(function*(){const x=yield* read;if(!same(x.action,first.action)||!same(x.c.p,p)||!same(x.frozen,first.frozen)||!same(x.bytes,first.bytes))return yield* refuse('Task acceptance authority changed');return x})
  const now=yield* guard,git=WorkflowReviewV2.literalGit(s.atlas.git),ref=now.action.proof.acceptedRef,cwd=p.directory
  const symbolic=yield* git.run(['symbolic-ref','-q',ref],{cwd}),exists=yield* git.run(['show-ref','--verify','--quiet',ref],{cwd})
  if(symbolic.exitCode!==1||symbolic.truncated||exists.truncated||![0,1].includes(exists.exitCode))return yield* refuse('Task accepted ref unavailable')
  const sha=yield* acceptedObject(s,cwd,now.bytes,exists.exitCode===1)
  if(sha!==now.action.proof.commitSHA)return yield* refuse('Accepted commit differs')
  if(exists.exitCode===1){const write=yield* git.run(['update-ref','--no-deref',ref,sha,'0'.repeat(sha.length)],{cwd});if(write.exitCode||write.truncated)return yield* refuse('Task accepted ref compare-and-swap refused')}
  yield* verifyAcceptedRef(s,cwd,ref,sha)
  const checked=yield* guard,artifactWitness=yield* BoardNative.verifyTaskAcceptedArtifact(s.atlas.git,{worktree:p.directory,commonDirectory:p.commonDirectory,proof:checked.action.proof,occurredAt:checked.bytes.occurredAt}).pipe(Effect.mapError(e=>refuse(e.message)))
  const state=yield* s.board.nativeCommandWithHost({project:checked.v.project.key,number:checked.v.issue.number,commandID:'task-accepted-'+input.mandateID,expectedRevision:checked.v.state.revision,action:checked.action},checked.c.g.d.writer,{verify:noResult,taskGradeWitness:checked.signed,taskAcceptanceWitness:artifactWitness,verifyTask:(req,actor)=>Effect.gen(function*(){const fresh=yield* guard;if(!same(req.action,fresh.action)||req.commandID!=='task-accepted-'+input.mandateID||!same(actor,fresh.c.g.d.writer))return yield* refuse('Task acceptance scope changed');yield* acceptedObject(s,cwd,fresh.bytes,false);yield* verifyAcceptedRef(s,cwd,ref,sha);return fresh.action}).pipe(Effect.mapError(boardRefused))}).pipe(Effect.mapError(e=>refuse(e.message)))
  if(state.taskRuns?.[input.taskID]?.phase!=='accepted')return yield* refuse('Task official acceptance checkpoint absent')
  const saved=yield* readAcceptedTask(s,input);if(!saved)return yield* refuse('Exact Task acceptance journal absent')
  return saved
 })))),{discardPending:false}).pipe(Effect.mapError(e=>refuse(String(e))))
 if(Option.isNone(acquired))return yield* refuse('Task execution busy')
 return acquired.value
})
