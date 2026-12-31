export * as MaestroBoardPlanningHost from './board-planning-host'
import {and,asc,eq,isNull} from 'drizzle-orm'
import {Effect,Layer,Option} from 'effect'
import type {Board as S} from '@orchestra/schema/board'
import type {Model} from '@orchestra/schema/model'
import {AgentV2} from '@orchestra/core/agent'
import {Board} from '@orchestra/core/board/board'
import {isDeepStrictEqual} from 'node:util'
import {BoardNative} from '@orchestra/core/board/native'
import {NativeSession} from '@orchestra/core/board/native-session'
import {BoardPlanningHost} from '@orchestra/core/board/planning-host'
import {BoardActivityTable,BoardProjectTable,BoardDecisionTable} from '@orchestra/core/board/sql'
import {ToolFailure} from '@orchestra/llm'
import {BoardNativeReview} from './board-native-review'
import {MaestroToolsV2} from './tools'
import {Catalog} from '@orchestra/core/catalog'
import {Config} from '@orchestra/core/config'
import {GitCli} from '@orchestra/core/git-cli'
import {FSUtil} from '@orchestra/core/fs-util'
import {SkillV2} from '@orchestra/core/skill'
import {Relay} from '@orchestra/core/relay'
import {TaskGovernance} from '@orchestra/core/tool/task-governance'
import {MaestroWorkflowHostV2} from './workflow/host'
import {WorkflowRelayV2} from './workflow/relay'
import {Database} from '@orchestra/core/database/database'
import {EventV2} from '@orchestra/core/event'
import {makeGlobalNode} from '@orchestra/core/effect/app-node'
import {Location} from '@orchestra/core/location'
import {LocationServiceMap} from '@orchestra/core/location-service-map'
import {ProjectV2} from '@orchestra/core/project'
import {SessionInput,SessionStore,SessionSubagentModels,SessionV2} from '@orchestra/core/session'
import {SessionExecution} from '@orchestra/core/session/execution'
import {KeyedMutex} from '@orchestra/core/effect/keyed-mutex'
import {RelayWorkflowBinding} from '@orchestra/core/relay-workflow-binding'
import {SessionRunnerModel} from '@orchestra/core/session/runner'
import {SessionInputTable,SessionTable} from '@orchestra/core/session/sql'
import {Prompt} from '@orchestra/schema/prompt'
import {BoardNativeAdmission} from './board-native-admission'
import {BoardNativeInsights} from './board-native-insights'
import {BoardNativePlanRead} from './board-native-plan-read'
import {BoardNativePlanning} from './board-native-planning'
import {MaestroSeats} from './seats-service'
import {BoardNativeProgression} from './board-native-progression'
import {BoardNativeTaskPreparation} from './board-native-task-preparation'
import {Git} from '@orchestra/core/git'
import {ProjectDirectories} from '@orchestra/core/project'
import {ProjectCopy} from '@orchestra/core/project-copy'
import {AbsolutePath} from '@orchestra/core/schema'
import {canonicalMemberId} from '../roster'
const refuse=(message:string)=>new Board.RefusedError({message})
const missing=()=>new Board.NotFoundError({message:'Work package is not in the selected project.'})
const configuredPlanningMethod=():BoardNative.PlanningMethod=>process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_EXECUTION_PLAN==='1'?'tasks-v3':process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PLAN==='1'?'tasks-v2':'legacy-v1'
type Parent=NonNullable<Effect.Success<ReturnType<SessionStore.Interface['get']>>>
type SettlementServices=Parameters<typeof BoardNativePlanning.settlePlanning>[0]
type Publication=Parameters<typeof BoardNativePlanning.settlePlanning>[1]
type Services=Omit<BoardNativePlanning.Services,'board'>&{board:Board.Interface;execution?:SessionExecution.Interface;withLocation:<A,E>(ref:Location.Ref,use:Effect.Effect<A,E,Location.Service|AgentV2.Service|Catalog.Service>)=>Effect.Effect<A,E|unknown>;withSettlement?:<A,E>(parent:Parent,use:(services:SettlementServices,publication:Publication)=>Effect.Effect<A,E>)=>Effect.Effect<A,E|unknown>;withTaskPreparation?:<A,E>(parent:Parent,use:(ports:BoardNativeTaskPreparation.Ports)=>Effect.Effect<A,E>)=>Effect.Effect<A,E|unknown>}
export function make(s:Services):BoardPlanningHost.Interface {
 const starts=KeyedMutex.makeUnsafe<string>()
 const scope=Effect.fn('BoardPlanningHost.scope')(function*(coreProjectID:string,issueID:string,allowRepair=false){
  const read=yield* s.board.nativeProject(coreProjectID)
  if(read.kind==='conflict')return yield* refuse('Selected Board association is ambiguous.')
  if(read.kind!=='bound')return yield* missing()
  const card=read.cards.find(c=>c.issue.id===issueID);if(!card)return yield* missing()
  const current=yield* s.board.nativeState(read.project.key,card.issue.number)
  const claim=read.campaigns.find(c=>c.activeWPIDs.includes(card.issue.id))
  if(current&&claim&&current.authoritySessionID!==claim.authoritySessionID)return yield* refuse('Current campaign authority differs from card')
  const unavailable=(reason:string)=>({read,card,current,claim,reason,capture:undefined,method:undefined,repair:undefined})
  if(read.project.status!=='active'||read.project.githubRepo!==null||card.issue.paused||card.issue.holdBeforeMerge)return unavailable('Project or work package is held.')
  if(claim&&claim.budgetUsd!==null)return unavailable('Campaign resource accounting is not yet qualified for this cap.')
  if(read.project.budgetUsd!==null)return unavailable('Native budget accounting is not yet qualified for this capped project.')
  if(!(yield* BoardNativeProgression.prerequisites(s.db,card.issue.id)))return unavailable('Required native dependency not officially closed.')
  if(card.kind==='legacy'||(current&&(current.column!=='archie-plan'||current.template!=='standard'||current.decisionID)))return unavailable('This work package is not in native planning.')
  const latest=current&&current.revision>2?(yield* BoardNative.readJournalEntries(s.db,read.project.id)).findLast(r=>r.event.issueID===card.issue.id):undefined
  const repair=allowRepair&&current&&latest&&latest.event.revision===current.revision&&latest.event.from==='lucy-plan'&&latest.event.to==='archie-plan'&&latest.event.action.kind==='result'&&latest.event.action.outcome==='review-fix'&&latest.event.action.candidateRef===current.planRef?latest.id:undefined
  const round=current?.admissionReframe?.rounds.at(-1)
  const currentRound=!!(round&&current&&!current.planRef&&latest?.event.revision===current.revision&&((latest.event.action.kind==='admission-clarified'&&latest.event.commandID===round.commandID)||(latest.event.action.kind==='reserve-seat'&&latest.event.action.sessionID===current.reservedSeats.archie?.sessionID)||(latest.event.action.kind==='bind'&&latest.event.action.seat==='archie'&&latest.event.action.sessionID===current.bindings.archie)))
  if(current&&current.revision>2&&!repair&&!currentRound)return unavailable('This work package is not in initial native planning or an exact retained review repair.')
  const captures=(yield* s.db.select().from(BoardActivityTable).where(and(eq(BoardActivityTable.project_id,read.project.id),eq(BoardActivityTable.issue_id,card.issue.id),eq(BoardActivityTable.actor,'owner'),eq(BoardActivityTable.action,'issue.create'),isNull(BoardActivityTable.undone_by))).all().pipe(Effect.orDie)).filter(r=>{const m=r.after?.nativeIntent;return typeof m==='object'&&m!==null&&'commandID' in m&&typeof m.commandID==='string'})
  if(captures.length!==1)return unavailable('Exact captured native intention required.')
  const capture=captures[0]!
  if(typeof capture.after?.title!=='string'||typeof capture.after?.body!=='string'||capture.after.title!==card.issue.title||capture.after.body!==card.issue.body)return unavailable('Current work package differs from original captured intention.')
  const reserved=current?.reservedSeats.archie??current?.admissionReframe?.base
  if(reserved&&reserved.captureActivityID!==capture.id)return unavailable('Original planning capture differs.')
  const method=reserved?BoardNative.planningMethod(capture.after.title,capture.after.body,reserved.prompt):configuredPlanningMethod()
  if(!method)return unavailable('Original planning method differs.')
  const projection=BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(s.db,read.project.id))
  if(method!=='tasks-v3'&&BoardNative.ownerWPAcceptancePolicy(projection,card.issue.id))return unavailable('Owner WP acceptance policy requires the tasks-v3 planning method.')
  return {read,card,current,claim,capture,method,repair,reason:null}
 })
 const progress=Effect.fn('BoardPlanningHost.progress')(function*(x:Effect.Success<ReturnType<typeof scope>>){
  const blank:S.NativePlanningPreparation={planningInputID:null,planningStatus:'not-prepared',authorityInputID:null,authorityStatus:'not-prepared',admissionOutcome:null}
  if(!x.current?.bindings.archie)return blank
  if(x.repair){
   const {route,admission}=yield* BoardNativePlanning.inspectRework(s,x.repair).pipe(Effect.mapError(e=>refuse(e.message)))
   const id=NativeSession.promptID(route.intent),source=yield* SessionInput.find(s.db,id)
   if(source){if(!SessionInput.equivalent(source,{sessionID:route.intent.binding.id,prompt:Prompt.make({text:route.intent.body}),delivery:'queue'}))return yield* refuse('Prepared repair input differs.');const raw=yield* s.db.select().from(SessionInputTable).where(eq(SessionInputTable.id,id)).get().pipe(Effect.orDie);if(!raw||raw.wake_requested)return yield* refuse('Repair input unexpectedly scheduled.')}
   return {planningInputID:source?id:null,planningStatus:source?(source.promotedSeq===undefined?'queued':'promoted'):'not-prepared',authorityInputID:admission.record.messageID,authorityStatus:'promoted',admissionOutcome:'READY_TO_DRAFT',...(BoardPlanningHost.startPlanningEnabled()&&s.execution?{startCheckpoint:{dispatchEventID:x.repair,expectedRevision:x.current.revision}}:{})} satisfies S.NativePlanningPreparation
  }
  const entries=yield* BoardNative.readJournalEntries(s.db,x.read.project.id)
  const bind=entries.filter(r=>r.event.issueID===x.card.issue.id&&r.event.action.kind==='bind'&&r.event.action.seat==='archie'&&r.event.action.sessionID===x.current!.bindings.archie)
  if(bind.length!==1)return yield* refuse('Exact original planning bind missing.')
  const eventID=bind[0]!.id
  const route=yield* NativeSession.committedDelivery(s.db,s.board,s.store,eventID).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Planning preparation no longer current.'))))
  yield* route.guard
  const id=NativeSession.promptID(route.intent),source=yield* SessionInput.find(s.db,id)
  let planningStatus:S.NativePlanningPreparation['planningStatus']='not-prepared'
  if(source){if(!SessionInput.equivalent(source,{sessionID:route.intent.binding.id,prompt:Prompt.make({text:route.intent.body}),delivery:'queue'}))return yield* refuse('Prepared planning input differs.');const raw=yield* s.db.select().from(SessionInputTable).where(eq(SessionInputTable.id,id)).get().pipe(Effect.orDie);if(!raw||raw.wake_requested)return yield* refuse('Planning input unexpectedly scheduled.');planningStatus=source.promotedSeq===undefined?'queued':'promoted'}
  const a=yield* BoardNativeAdmission.inspectPreparation(s,eventID).pipe(Effect.mapError(e=>refuse(e.message)),Effect.catchDefect(()=>Effect.fail(refuse('Admission preparation no longer current.'))))
  return {planningInputID:source?id:null,planningStatus,authorityInputID:a.inputID,authorityStatus:a.status,admissionOutcome:a.outcome,...("clarification" in a&&a.clarification?{admissionClarification:a.clarification,...(BoardPlanningHost.startPlanningEnabled()&&planningStatus==='queued'&&a.status==='promoted'&&(x.current.admissionReframe?.rounds.length??0)<16?{clarifyCheckpoint:{priorDispatchEventID:eventID,priorReceiptID:a.clarification.receiptID,expectedRevision:x.current.revision}}:{})}:{}),...(BoardPlanningHost.startPlanningEnabled()&&s.execution&&source&&a.inputID&&(a.status==='queued'||a.status==='promoted')?{startCheckpoint:{dispatchEventID:eventID,expectedRevision:x.current.revision}}:{})} satisfies S.NativePlanningPreparation
 })
 const model=Effect.fn('BoardPlanningHost.model')(function*(parent:NonNullable<Effect.Success<ReturnType<SessionStore.Interface['get']>>>,frozen?:Model.Ref,seat:'archie'|'backend'|'lucy'|'general'='archie'){
  const result=yield* s.withLocation(parent.location,Effect.gen(function*(){
   const loc=yield* Location.Service;if(loc.project.id!==parent.projectID)return yield* refuse('Maestro placement differs from selected project.')
   const roster=yield* Effect.serviceOption(MaestroSeats.Service)
   const agents=yield* AgentV2.Service;const agent=yield* agents.get(AgentV2.ID.make(seat))
   const maestro=yield* agents.get(AgentV2.defaultID)
   if(!maestro?.native||(maestro.engine!==undefined&&maestro.engine!=='orchestra')||!parent.model)return yield* refuse('Native Maestro authority with a recorded model is required.')
   if(!agent||(agent.engine!==undefined&&agent.engine!=='orchestra')||(seat==='general'?agent.mode!=='subagent':!agent.native||Option.isNone(roster)||!roster.value.has(seat)))return yield* refuse('Native selected seat is unavailable in this placement.')
   const chosen=frozen??agent.model??parent.model
   const catalog=yield* Catalog.Service;const available=yield* catalog.model.available()
   const availableRef=(ref:Model.Ref)=>{const hit=available.find(m=>m.providerID===ref.providerID&&m.id===ref.id);return !!hit&&SessionRunnerModel.supported(hit)&&(ref.variant===undefined||hit.variants.some(v=>v.id===ref.variant))}
   if(!availableRef(parent.model)||!availableRef(chosen))return yield* refuse('Recorded Maestro or planning model or variant is unavailable.')
   yield* s.models.assertChild(parent.id,chosen).pipe(Effect.mapError(()=>refuse('Planning model is outside the authority policy.')))
   return chosen
  })).pipe(Effect.mapError(error=>error instanceof Board.RefusedError?error:refuse('Maestro placement unavailable.')),Effect.catchDefect(()=>Effect.fail(refuse('Maestro placement unavailable.'))))
  return result
 })
 const options=Effect.fn('BoardPlanningHost.options')(function*(coreProjectID:string,issueID:string){
  if(!BoardPlanningHost.enabled())return BoardPlanningHost.disabled(coreProjectID,issueID)
  const x=yield* scope(coreProjectID,issueID,true)
  const base={coreProjectID,projectID:x.read.project.id,issueID}
  if(x.reason)return {...base,availability:'unavailable' as const,reason:x.reason,authorities:[],preparation:null}
  if(x.repair&&(!BoardPlanningHost.startPlanningEnabled()||!s.execution))return {...base,availability:'unavailable' as const,reason:'Native plan repair is disabled.',authorities:[],preparation:null}
  const rows=yield* s.db.select({id:SessionTable.id}).from(SessionTable).where(and(eq(SessionTable.project_id,ProjectV2.ID.make(coreProjectID)),eq(SessionTable.agent,'maestro'),isNull(SessionTable.parent_id),isNull(SessionTable.time_archived))).orderBy(asc(SessionTable.id)).all().pipe(Effect.orDie)
  const authorities:Array<S.NativePlanningOptions['authorities'][number]>=[]
  const initial=x.current?(yield* BoardNative.readJournalEntries(s.db,x.read.project.id)).find(r=>r.event.issueID===x.card.issue.id&&r.event.action.kind==='adopt'):undefined
  for(const row of rows){
   if(x.claim&&row.id!==x.claim.authoritySessionID)continue
   if(x.current&&row.id!==x.current.authoritySessionID)continue
   const parent=yield* s.store.get(row.id);if(!parent||parent.parentID||parent.agent!=='maestro'||parent.time.archived!==undefined||parent.projectID!==coreProjectID)continue
   if(initial&&(initial.event.actor.sessionID!==parent.id||!isDeepStrictEqual(initial.event.actor.model,parent.model)))continue
   const chosen=yield* model(parent,x.current?.reservedSeats.archie?.model??x.current?.admissionReframe?.base.model).pipe(Effect.option)
   if(Option.isSome(chosen))authorities.push({sessionID:parent.id,title:parent.title,model:chosen.value})
  }
  return {...base,availability:authorities.length?'available' as const:'unavailable' as const,reason:authorities.length?null:'No active eligible Maestro authority and planning model in the selected project.',authorities,preparation:authorities.length?yield* progress(x).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Prepared input verification failed.')))):null}
 })
 const stage=Effect.fn('BoardPlanningHost.stage')(function*(coreProjectID:string,issueID:string,input:S.NativeStageInput){
  if(!BoardPlanningHost.enabled())return yield* refuse('Native planning staging is disabled.')
  const x=yield* scope(coreProjectID,issueID);if(x.reason||!x.capture||!x.method)return yield* refuse(x.reason??'Exact captured intention required.')
  if(input.projectID!==x.read.project.id)return yield* refuse('Selected Board association changed.')
  const parent=yield* s.store.get(SessionV2.ID.make(input.authoritySessionID))
  if(!parent||parent.parentID||parent.agent!=='maestro'||parent.time.archived!==undefined||parent.projectID!==coreProjectID||(x.current&&x.current.authoritySessionID!==parent.id)||(x.claim&&x.claim.authoritySessionID!==parent.id))return yield* refuse('Choose the exact active Maestro authority of this project.')
  const chosen=yield* model(parent,x.current?.reservedSeats.archie?.model??x.current?.admissionReframe?.base.model)
  const y=yield* scope(coreProjectID,issueID);if(y.reason||!y.method||y.method!==x.method||y.read.project.id!==x.read.project.id||y.capture?.id!==x.capture.id||(y.current&&y.current.authoritySessionID!==parent.id)||y.claim?.campaignID!==x.claim?.campaignID)return yield* refuse(y.reason??'Planning scope changed.')
  const prepared=yield* BoardNativePlanning.stage(s,{boardProjectID:x.read.project.id,issueID:x.card.issue.id,captureActivityID:x.capture.id,authoritySessionID:parent.id,model:chosen,experimentalStage:true,expectedCampaignID:x.claim?.campaignID??null,planningMethod:y.method}).pipe(Effect.mapError(e=>refuse(e.message)),Effect.catchDefect(()=>Effect.fail(refuse('Planning scope changed before input admission.'))))
  const inputID=NativeSession.promptID(prepared.route.intent)
  const admitted=yield* s.db.select().from(SessionInputTable).where(eq(SessionInputTable.id,inputID)).get().pipe(Effect.orDie)
  if(!admitted||admitted.session_id!==prepared.child.id||admitted.wake_requested)return yield* refuse('Exact staged input receipt missing or unexpectedly scheduled.')
  const frame=yield* BoardNativeAdmission.stageAuthority(s,prepared.route.intent.eventID,{before:Effect.gen(function*(){
    const project=yield* s.db.select().from(BoardProjectTable).where(eq(BoardProjectTable.id,x.read.project.id)).get().pipe(Effect.orDie)
    if(!project||project.repo_project_id!==coreProjectID||project.budget_usd!==null||project.status!=='active'||project.github_repo!==null)return yield* Effect.die('Experimental admission preparation changed')
    const matches=yield* s.db.select({id:BoardProjectTable.id}).from(BoardProjectTable).where(eq(BoardProjectTable.repo_project_id,project.repo_project_id)).limit(2).all().pipe(Effect.orDie)
    if(matches.length!==1||matches[0]!.id!==project.id)return yield* Effect.die('Experimental admission project association changed')
    const p=BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(s.db,project.id)),claim=p.claims.get(x.card.issue.id)
    if((claim??null)!==(x.claim?.campaignID??null))return yield* Effect.die('Experimental admission campaign changed')
    if(claim){const c=p.campaigns.get(claim);if(!c||c.authoritySessionID!==parent.id||c.budgetUsd!==null)return yield* Effect.die('Campaign resource or authority changed')}

  }).pipe(Effect.asVoid)}).pipe(Effect.mapError(e=>refuse(e.message)),Effect.catchDefect(()=>Effect.fail(refuse('Admission preparation interrupted; confirm the same authority.'))))
  const assessment=yield* BoardNativeAdmission.inspectPreparation(s,prepared.route.intent.eventID).pipe(Effect.mapError(e=>refuse(e.message)),Effect.catchDefect(()=>Effect.fail(refuse('Admission preparation verification failed.'))))
  if(assessment.inputID!==frame.messageID||(assessment.status!=='queued'&&assessment.status!=='promoted'))return yield* refuse('Exact authority preparation receipt missing.')
  return {coreProjectID,projectID:x.read.project.id,issueID:x.card.issue.id,authoritySessionID:parent.id,sessionID:prepared.child.id,dispatchEventID:prepared.route.intent.eventID,inputID,status:admitted.promoted_seq===null?'queued' as const:'promoted' as const,authorityInputID:assessment.inputID,authorityStatus:assessment.status,admissionOutcome:assessment.outcome}
 })
 const clarify=Effect.fn('BoardPlanningHost.clarify')(function*(coreProjectID:string,issueID:string,input:S.NativeAdmissionClarifyInput){
  if(!BoardPlanningHost.startPlanningEnabled())return yield* refuse('Native admission clarification is disabled.')
  return yield* starts.withLock(JSON.stringify([coreProjectID,issueID]))(Effect.gen(function*(){
   const selected=yield* s.board.nativeProject(coreProjectID)
   if(selected.kind!=='bound'||selected.project.id!==input.projectID)return yield* refuse('Exact selected Board association required.')
   const card=selected.cards.find(c=>c.issue.id===issueID);if(!card)return yield* missing()
   if(!input.clarification.trim()||input.clarification!==input.clarification.trim()||input.clarification.length>4096||!Number.isSafeInteger(input.expectedRevision+1))return yield* refuse('Exact owner clarification required.')
   const commandID=BoardNative.clarificationCommandID(selected.project.id,issueID,input.expectedRevision,input.priorReceiptID)
   const owner:S.Writer={kind:'owner',seat:null,sessionID:null,messageID:null,callID:null,model:null}
   const history=yield* BoardNative.readJournalEntries(s.db,selected.project.id)
   const oldBind=history.find(r=>r.id===input.priorDispatchEventID&&r.event.issueID===card.issue.id)
   if(!oldBind||oldBind.event.action.kind!=='bind'||oldBind.event.action.seat!=='archie')return yield* refuse('Exact prior planning bind required.')
   const action={kind:'admission-clarified',priorDispatchEventID:input.priorDispatchEventID,priorReceiptID:input.priorReceiptID,priorSessionID:oldBind.event.action.sessionID,clarification:input.clarification} as const
   const receipt=(r:typeof history[number]):S.NativeAdmissionClarifyReceipt=>({kind:'admission-clarified',coreProjectID,projectID:selected.project.id,issueID:card.issue.id,eventID:r.id,priorReceiptID:input.priorReceiptID,revision:r.event.revision})
   const prior=history.find(r=>r.event.commandID===commandID)
   if(prior){
    if(prior.event.issueID!==card.issue.id||prior.event.revision!==input.expectedRevision+1||!isDeepStrictEqual(prior.event.actor,owner)||!isDeepStrictEqual(prior.event.action,action))return yield* refuse('Conflicting clarification command.')
    return receipt(prior)
   }
   const x=yield* scope(coreProjectID,issueID)
   if(x.reason||!x.current||x.current.revision!==input.expectedRevision||x.current.planRef||!x.capture||!x.method)return yield* refuse(x.reason??'Exact current CLARIFY checkpoint required.')
   const checkpoint=(yield* progress(x)).clarifyCheckpoint
   if(!checkpoint||checkpoint.priorDispatchEventID!==input.priorDispatchEventID||checkpoint.priorReceiptID!==input.priorReceiptID||checkpoint.expectedRevision!==input.expectedRevision)return yield* refuse('Exact current unstarted CLARIFY checkpoint required.')
   const parent=yield* s.store.get(SessionV2.ID.make(x.current.authoritySessionID));if(!parent||!x.current.reservedSeats.archie)return yield* refuse('Exact retained Maestro and planning reservation required.')
   const frozen=x.current.reservedSeats.archie.model
   if(!isDeepStrictEqual(yield* model(parent,frozen),frozen))return yield* refuse('Exact frozen planning model differs.')
   const state=yield* s.board.nativeCommandWithHost({project:selected.project.key,number:card.issue.number,expectedRevision:input.expectedRevision,commandID,action},owner,{
    verify:()=>Effect.fail(refuse('Clarification cannot settle results.')),
    verifyAdmissionClarification:()=>Effect.gen(function*(){
     if(!BoardPlanningHost.startPlanningEnabled())return yield* refuse('Native admission clarification is disabled.')
     const verified=yield* BoardNativeAdmission.readRecorded(s,input.priorDispatchEventID).pipe(Effect.mapError(e=>refuse(e.message)))
     if(!verified||verified.id!==input.priorReceiptID||verified.record.outcome!=='CLARIFY')return yield* refuse('Exact recorded CLARIFY receipt required.')
    })
   })
   const committed=(yield* BoardNative.readJournalEntries(s.db,selected.project.id)).find(r=>r.event.commandID===commandID)
   if(!committed||committed.event.issueID!==card.issue.id||committed.event.revision!==input.expectedRevision+1||state.column!=='archie-plan'||state.revision!==committed.event.revision||state.bindings.archie||!isDeepStrictEqual(committed.event.action,action))return yield* refuse('Exact clarification receipt missing.')
   return receipt(committed)
  })).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Admission clarification held; refresh the exact checkpoint.'))))
 })
 const reconcile=Effect.fn('BoardPlanningHost.reconcile')(function*(coreProjectID:string,issueID:string,input:S.NativePlanningReconcileInput){
  if(!BoardPlanningHost.reconcileEnabled())return yield* refuse('Native planning reconciliation is disabled.')
  const selected=yield* s.board.nativeProject(coreProjectID)
  if(selected.kind==='conflict')return yield* refuse('Selected Board association is ambiguous.')
  if(selected.kind!=='bound')return yield* missing()
  const card=selected.cards.find(c=>c.issue.id===issueID);if(!card)return yield* missing()
  if(input.projectID!==selected.project.id)return yield* refuse('Selected Board association changed.')
  if(input.checkpoint==='plan-review'){
    const deny=(message:string)=>new ToolFailure({message})
    const scope={coreProjectID,boardProjectID:selected.project.id,issueID:card.issue.id,eventID:input.dispatchEventID,revision:input.expectedRevision}
    const x=yield* BoardNativeReview.recordedPlanSource(s,scope).pipe(Effect.mapError(e=>refuse(e.message)))
    const receipt=(r:NonNullable<Effect.Success<ReturnType<typeof BoardNativeReview.readRecordedPlanOutcome>>>):S.NativePlanningReconcileReceipt=>{
      const base={coreProjectID,projectID:selected.project.id,issueID:card.issue.id,dispatchEventID:input.dispatchEventID,revision:input.expectedRevision,kind:'plan-review-recorded' as const,planRef:x.plan.id,eventID:r.eventID}
      return r.disposition==='blocked'?{...base,disposition:'blocked',sourceReplyID:r.sourceReplyID}:{...base,disposition:r.disposition==='escalate'?'rejected':r.disposition,receiptID:r.receiptID}
    }
    const prior=yield* BoardNativeReview.readRecordedPlanOutcome(s,x).pipe(Effect.mapError(e=>refuse(e.message)))
    if(prior)return receipt(prior)
    if(x.departure)return yield* refuse('Review candidate already left its round.')
    yield* BoardNativeReview.readUnsettledPlanOutcome(s,x).pipe(Effect.mapError(e=>refuse(e.message)))
    const before=Effect.gen(function*(){
      const p=yield* s.board.nativeProject(coreProjectID).pipe(Effect.mapError(e=>deny(e.message)))
      if(p.kind!=='bound'||p.project.id!==selected.project.id||p.project.status!=='active'||p.project.githubRepo!==null||p.project.budgetUsd!==null)return yield* deny('Selected review project or resource changed')
      const c=p.cards.find(c=>c.issue.id===card.issue.id)
      if(!c||c.issue.paused||c.issue.holdBeforeMerge)return yield* deny('Selected review card held')
      const claim=p.campaigns.find(c=>c.activeWPIDs.includes(card.issue.id))
      if(claim&&(claim.authoritySessionID!==x.parent.id||claim.budgetUsd!==null))return yield* deny('Selected review campaign authority or resource changed')
      const current=yield* s.board.nativeState(p.project.key,c.issue.number).pipe(Effect.mapError(e=>deny(e.message)))
      if(!current||current.column!=='lucy-plan'||current.decisionID||current.authoritySessionID!==x.parent.id||current.planRef!==x.plan.id||current.reviewCandidate!==x.plan.id||current.bindings.lucy!==x.leadID||!isDeepStrictEqual(current.bindingModels.lucy,x.model))return yield* deny('Exact selected current review differs')
      const projection=BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(s.db,p.project.id))
      if(!BoardNative.ownerWPPolicyPinMatches(projection,c.issue.id,x.plan.wpAcceptancePin))return yield* deny('Exact current owner WP acceptance policy pin required')
      const reservation=current.reservedSeats.archie,cap=reservation?yield* s.db.select().from(BoardActivityTable).where(eq(BoardActivityTable.id,reservation.captureActivityID)).get().pipe(Effect.orDie):undefined
      if(!cap||cap.project_id!==p.project.id||cap.issue_id!==c.issue.id||cap.actor!=='owner'||cap.action!=='issue.create'||cap.undone_by!==null||cap.after?.title!==c.issue.title||cap.after?.body!==c.issue.body)return yield* deny('Captured review intention changed')
      for(const id of [current.resolvedDecisionID,current.policyDecisionID]){
        if(!id)continue
        const d=yield* s.db.select().from(BoardDecisionTable).where(eq(BoardDecisionTable.id,id)).get().pipe(Effect.orDie)
        if(!d||d.issue_id!==c.issue.id||d.project_id!==p.project.id||d.overturned_by_id!==null||d.answered_by!=='owner')return yield* deny('Review decision superseded')
      }
    }).pipe(Effect.asVoid)
    yield* before.pipe(Effect.mapError(e=>refuse(e.message)))
    const parent=yield* s.store.get(x.parent.id)
    if(!parent||parent.time.archived!==undefined||!s.withSettlement)return yield* refuse('Current native review evidence location unavailable.')
    const result=yield* s.withSettlement(parent,(services)=>BoardNativeReview.settleRecordedPlan(services,x,before)).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native recorded review held.')))
    return receipt(result)
  }
  const d=yield* NativeSession.historicalDelivery(s.db,s.store,input.dispatchEventID).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Exact retained planning dispatch required.'))),Effect.mapError(()=>refuse('Exact retained planning dispatch required.')))
  const b=d.intent.binding
  if(d.scope.projectID!==selected.project.id||d.scope.issueID!==card.issue.id||d.scope.revision!==input.expectedRevision||b.agent!=='archie'||!BoardNative.isPlanningSession(b.id)||b.projectID!==coreProjectID||d.scope.authoritySessionID!==b.parentID)return yield* refuse('Exact selected planning dispatch differs.')
  const reject=(e:{message:string})=>refuse(e.message)
  const origin=yield* BoardNativeAdmission.originForDispatch(s,input.dispatchEventID).pipe(Effect.mapError(reject))
  const base={coreProjectID,projectID:selected.project.id,issueID:card.issue.id,dispatchEventID:input.dispatchEventID,revision:input.expectedRevision}
  const before=Effect.gen(function*(){
    const now=yield* s.board.nativeProject(coreProjectID).pipe(Effect.orDie);if(now.kind!=='bound'||now.project.id!==selected.project.id||now.project.status!=='active'||now.project.githubRepo!==null||now.project.budgetUsd!==null)return yield* Effect.die('Selected planning resource or association changed')
    const c=now.cards.find(c=>c.issue.id===card.issue.id);if(!c||c.issue.paused||c.issue.holdBeforeMerge)return yield* Effect.die('Selected planning card held')
    const claim=now.campaigns.find(c=>c.activeWPIDs.includes(card.issue.id));if(claim&&(claim.authoritySessionID!==b.parentID||claim.budgetUsd!==null))return yield* Effect.die('Selected planning campaign authority or resource changed')
    const current=yield* s.board.nativeState(now.project.key,c.issue.number).pipe(Effect.orDie);const reserved=current?.reservedSeats.archie;if(!current||current.column!=='archie-plan'||current.revision!==input.expectedRevision||current.authoritySessionID!==b.parentID||current.bindings.archie!==b.id||!reserved)return yield* Effect.die('Exact current planning dispatch required')
    const cap=yield* s.db.select().from(BoardActivityTable).where(eq(BoardActivityTable.id,reserved.captureActivityID)).get().pipe(Effect.orDie);if(!cap||cap.project_id!==now.project.id||cap.issue_id!==c.issue.id||cap.actor!=='owner'||cap.action!=='issue.create'||cap.undone_by!==null||cap.after?.title!==c.issue.title||cap.after?.body!==c.issue.body)return yield* Effect.die('Captured planning intention changed')
  }).pipe(Effect.asVoid)
  if(input.checkpoint==='admission'){
    if(origin!==input.dispatchEventID)return yield* refuse('Admission requires original planning bind.')
    const r=yield* BoardNativeAdmission.readRecorded(s,origin).pipe(Effect.mapError(reject))
    const result=r??(yield* BoardNativeAdmission.settle(s,origin,before).pipe(Effect.mapError(reject)))
    return {...base,kind:'admission-recorded' as const,receiptID:result.id,outcome:result.record.outcome}
  }
  const prior=yield* BoardNativePlanning.readSettledPlanning(s,input.dispatchEventID).pipe(Effect.mapError(reject))
  if(prior)return {...base,kind:'plan-ready' as const,planRef:prior.planRef,eventID:prior.eventID}
  if(!d.reply)return yield* refuse('Exact completed reserved planning reply required.')
  yield* BoardNativeAdmission.verifyForDispatch(s,input.dispatchEventID).pipe(Effect.mapError(reject))
  yield* before
  const parent=yield* s.store.get(b.parentID);if(!parent||parent.projectID!==coreProjectID||parent.parentID||parent.agent!=='maestro'||parent.time.archived!==undefined||!s.withSettlement)return yield* refuse('Current native planning publication unavailable.')
  const r=yield* s.withSettlement(parent,(services,publication)=>BoardNativePlanning.settlePlanning(services,publication,input.dispatchEventID,before)).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native plan settlement held.')))
  return {...base,kind:'plan-ready' as const,planRef:r.planRef,eventID:r.eventID}
 })
 // Only an explicit owner POST may enter this bounded provider path. Never called by no-wake progression.
 const startPlanning=Effect.fn('BoardPlanningHost.startPlanning')(function*(coreProjectID:string,issueID:string,input:S.NativePlanningStartInput){
  if(!BoardPlanningHost.startPlanningEnabled()||!s.execution)return yield* refuse('Native planning start is disabled or execution unavailable.')
  const execution=s.execution
  return yield* starts.withLock(JSON.stringify([coreProjectID,issueID]))(Effect.gen(function*(){
   if(!BoardPlanningHost.startPlanningEnabled())return yield* refuse('Native planning start is disabled.')
   const checkpoint=(kind:'admission'|'plan')=>({...input,checkpoint:kind})
   const retained=(kind:'admission'|'plan')=>reconcile(coreProjectID,issueID,checkpoint(kind)).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Recorded planning checkpoint held.'))),Effect.option)
   // Lost response after completed plan must return the same exact native receipt, with no transport.
   const completed=yield* retained('plan')
   if(Option.isSome(completed))return completed.value
   const x=yield* scope(coreProjectID,issueID,true)
   if(x.reason||!x.capture||!x.method||x.read.project.id!==input.projectID||!x.current||x.current.revision!==input.expectedRevision||!x.current.reservedSeats.archie||!x.current.bindings.archie)return yield* refuse(x.reason??'Exact prepared planning checkpoint required.')
   const prepared=yield* progress(x)
   if(!prepared.startCheckpoint||prepared.startCheckpoint.dispatchEventID!==input.dispatchEventID||prepared.startCheckpoint.expectedRevision!==input.expectedRevision)return yield* refuse('Exact prepared planning dispatch differs.')
   const parent=yield* s.store.get(SessionV2.ID.make(x.current.authoritySessionID))
   if(!parent||parent.parentID||parent.agent!=='maestro'||parent.time.archived!==undefined||parent.projectID!==coreProjectID)return yield* refuse('Exact active Maestro authority required.')
   const frozen=x.current.reservedSeats.archie.model,chosen=yield* model(parent,frozen)
   if(!isDeepStrictEqual(chosen,frozen))return yield* refuse('Prepared planning model differs.')
   const transport=Effect.gen(function*(){
    // Evaluated by the native runner before every provider turn, not only by the HTTP handler.
    if(!BoardPlanningHost.startPlanningEnabled())return yield* refuse('Native planning start disabled.')
    const live=yield* scope(coreProjectID,issueID,true)
    if(live.reason||live.repair!==x.repair||live.read.project.id!==input.projectID||!live.current||live.current.revision!==input.expectedRevision||live.current.authoritySessionID!==parent.id||live.current.bindings.archie!==x.current!.bindings.archie||!isDeepStrictEqual(live.current.reservedSeats.archie,x.current!.reservedSeats.archie)||live.capture?.id!==x.capture!.id||live.method!==x.method||live.claim?.campaignID!==x.claim?.campaignID)return yield* refuse(live.reason??'Planning start authority changed.')
    const currentParent=yield* s.store.get(parent.id)
    if(!currentParent||currentParent.time.archived!==undefined||currentParent.parentID||currentParent.agent!=='maestro'||currentParent.projectID!==coreProjectID||!isDeepStrictEqual(currentParent.location,parent.location)||!isDeepStrictEqual(currentParent.model,parent.model))return yield* refuse('Maestro model or placement changed.')
   }).pipe(Effect.asVoid,Effect.mapError(e=>new RelayWorkflowBinding.Held({reason:'BOARD_PLANNING_START_HELD',detail:e.message})),Effect.catchDefect(()=>Effect.fail(new RelayWorkflowBinding.Held({reason:'BOARD_PLANNING_START_HELD'}))))
   yield* transport.pipe(Effect.mapError(e=>refuse(e.detail??e.reason)))
   // The existing Lucy FIX_FIRST event is the only eligible retained repair.
   // No new owner admission, planning seat, authority or provider retry.
   if(x.repair){
    if(prepared.planningStatus==='promoted')return yield* refuse('Archie repair outcome is unknown; no automatic retry.')
    yield* BoardNativePlanning.resumeRework({...s,execution},x.repair,transport).pipe(Effect.mapError(e=>refuse(e.message)))
    return yield* reconcile(coreProjectID,issueID,checkpoint('plan'))
   }
   // Recover exact prior admission where possible. Never re-run a promoted/unknown frame.
   let admission=yield* retained('admission')
   if(Option.isNone(admission)){
    if(prepared.authorityStatus!=='queued')return yield* refuse('Maestro admission outcome is unknown; no automatic retry.')
    yield* BoardNativeAdmission.runAuthority({...s,execution},input.dispatchEventID,transport).pipe(Effect.mapError(e=>refuse(e.message)))
    admission=Option.some(yield* reconcile(coreProjectID,issueID,checkpoint('admission')))
   }
   if(Option.isNone(admission)||admission.value.kind!=='admission-recorded')return yield* refuse('Exact native admission receipt missing.')
   if(admission.value.outcome!=='READY_TO_DRAFT')return admission.value
   yield* transport.pipe(Effect.mapError(e=>refuse(e.detail??e.reason)))
   const recovered=yield* retained('plan');if(Option.isSome(recovered))return recovered.value
   const current=yield* scope(coreProjectID,issueID),pending=yield* progress(current)
   if(pending.planningStatus!=='queued')return yield* refuse('Archie planning outcome is unknown; no automatic retry.')
   yield* BoardNativePlanning.run({...s,execution},{boardProjectID:x.read.project.id,issueID:x.card.issue.id,captureActivityID:x.capture.id,authoritySessionID:parent.id,model:chosen,experimentalStage:true,expectedCampaignID:x.claim?.campaignID??null,planningMethod:x.method},transport).pipe(Effect.mapError(e=>refuse(e.message)))
   return yield* reconcile(coreProjectID,issueID,checkpoint('plan'))
  })).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Native planning start held; refresh the exact checkpoint.'))))
 })
 // Explicit independent plan review; no automatic review, verdict inference or Task dispatch.
 const startPlanReview=Effect.fn('BoardPlanningHost.startPlanReview')(function*(coreProjectID:string,issueID:string,input:S.NativePlanReviewStartInput){
  if(!BoardPlanningHost.startPlanReviewEnabled()||!s.execution||!s.withSettlement)return yield* refuse('Native plan review start is disabled or execution unavailable.')
  const execution=s.execution,withSettlement=s.withSettlement
  return yield* starts.withLock(JSON.stringify([coreProjectID,issueID]))(Effect.gen(function*(){
   if(!BoardPlanningHost.startPlanReviewEnabled())return yield* refuse('Native plan review start is disabled.')
   const selected=yield* s.board.nativeProject(coreProjectID)
   if(selected.kind!=='bound'||selected.project.id!==input.projectID)return yield* refuse('Exact selected review project required.')
   const card=selected.cards.find(c=>c.issue.id===issueID);if(!card)return yield* missing()
   const source={coreProjectID,boardProjectID:selected.project.id,issueID:card.issue.id,eventID:input.dispatchEventID,revision:input.expectedRevision}
   const x=yield* BoardNativeReview.planDispatchSource(s,source).pipe(Effect.mapError(e=>refuse(e.message)))
   if(x.plan.id!==input.planRef)return yield* refuse('Exact retained review plan differs.')
   const checkpoint={projectID:input.projectID,dispatchEventID:input.dispatchEventID,expectedRevision:input.expectedRevision,checkpoint:'plan-review' as const}
   const prior=yield* reconcile(coreProjectID,issueID,checkpoint).pipe(Effect.option)
   if(Option.isSome(prior))return prior.value
   if(x.departure||x.parent.time.archived!==undefined)return yield* refuse('Review candidate already left its round.')
   const initial=yield* s.board.nativeState(selected.project.key,card.issue.number)
   if(!initial||initial.column!=='lucy-plan'||initial.planRef!==x.plan.id||initial.authoritySessionID!==x.parent.id)return yield* refuse('Exact current review candidate required.')
   const bound=initial.reviewCandidate===x.plan.id?yield* BoardNativeReview.recordedPlanSource(s,source).pipe(Effect.mapError(e=>refuse(e.message))):undefined
   if(!bound&&initial.revision!==input.expectedRevision)return yield* refuse('Initial review checkpoint changed.')
   const chosen=yield* model(x.parent,bound?.model,'lucy')
   if(bound&&!isDeepStrictEqual(chosen,bound.model))return yield* refuse('Prepared reviewer model differs.')
   const initialClaim=selected.campaigns.find(c=>c.activeWPIDs.includes(card.issue.id))
   const deny=(message:string)=>new ToolFailure({message})
   const before=Effect.gen(function*(){
    if(!BoardPlanningHost.startPlanReviewEnabled())return yield* deny('Native plan review start disabled.')
    const p=yield* s.board.nativeProject(coreProjectID).pipe(Effect.mapError(e=>deny(e.message)))
    if(p.kind!=='bound'||p.project.id!==input.projectID||p.project.status!=='active'||p.project.githubRepo!==null||p.project.budgetUsd!==null)return yield* deny('Selected review project or resource changed.')
    const c=p.cards.find(c=>c.issue.id===card.issue.id)
    if(!c||c.issue.paused||c.issue.holdBeforeMerge)return yield* deny('Selected review card held.')
    const claim=p.campaigns.find(c=>c.activeWPIDs.includes(card.issue.id))
    if(claim?.campaignID!==initialClaim?.campaignID||(claim&&(claim.authoritySessionID!==x.parent.id||claim.budgetUsd!==null)))return yield* deny('Review campaign authority or resource changed.')
    if(!(yield* BoardNativeProgression.prerequisites(s.db,c.issue.id)))return yield* deny('Required native dependency not officially closed.')
    const current=yield* s.board.nativeState(p.project.key,c.issue.number).pipe(Effect.mapError(e=>deny(e.message)))
    if(!current||current.column!=='lucy-plan'||current.decisionID||current.authoritySessionID!==x.parent.id||current.planRef!==x.plan.id)return yield* deny('Review candidate no longer current.')
    if(current.reviewCandidate===x.plan.id){
     if(!current.bindings.lucy||!isDeepStrictEqual(current.bindingModels.lucy,chosen)||(bound&&current.bindings.lucy!==bound.leadID))return yield* deny('Cold reviewer binding differs.')
    }else if(bound||current.revision!==input.expectedRevision)return yield* deny('Initial review dispatch changed.')
    const projection=BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(s.db,p.project.id))
    if(!BoardNative.ownerWPPolicyPinMatches(projection,c.issue.id,x.plan.wpAcceptancePin))return yield* deny('Exact current owner WP acceptance policy pin required.')
    const reservation=current.reservedSeats.archie,cap=reservation?yield* s.db.select().from(BoardActivityTable).where(eq(BoardActivityTable.id,reservation.captureActivityID)).get().pipe(Effect.orDie):undefined
    if(!cap||cap.project_id!==p.project.id||cap.issue_id!==c.issue.id||cap.actor!=='owner'||cap.action!=='issue.create'||cap.undone_by!==null||cap.after?.title!==c.issue.title||cap.after?.body!==c.issue.body)return yield* deny('Captured review intention changed.')
    for(const id of [current.resolvedDecisionID,current.policyDecisionID]){if(!id)continue;const d=yield* s.db.select().from(BoardDecisionTable).where(eq(BoardDecisionTable.id,id)).get().pipe(Effect.orDie);if(!d||d.issue_id!==c.issue.id||d.project_id!==p.project.id||d.overturned_by_id!==null||d.answered_by!=='owner')return yield* deny('Review decision superseded.')}
    const parent=yield* s.store.get(x.parent.id)
    if(!parent||parent.time.archived!==undefined||parent.parentID||parent.agent!=='maestro'||parent.projectID!==coreProjectID||!isDeepStrictEqual(parent.model,x.parent.model)||!isDeepStrictEqual(parent.location,x.parent.location))return yield* deny('Maestro authority or placement changed.')
   }).pipe(Effect.asVoid,Effect.catchDefect(()=>Effect.fail(deny('Review start authority held.'))))
   yield* before.pipe(Effect.mapError(e=>refuse(e.message)))
   yield* withSettlement(x.parent,services=>Effect.gen(function*(){
    // withSettlement resolves the persisted parent.location. This is the same Location-scoped
    // runtime that owns the registered finish tool, not a newly constructed reference.
    const review=yield* Effect.serviceOption(MaestroToolsV2.ReviewRuntime)
    if(Option.isNone(review))return yield* deny('Actual Lucy review runtime unavailable.')
    yield* BoardNativeReview.request({db:services.db,events:services.events,store:services.store,atlas:services.atlas,board:services.board,review:review.value,sessions:s.sessions,models:s.models,host:{sessions:s.sessions,execution}},{eventID:x.source.id,validationRecordID:x.validation.id,model:chosen},before)
   })).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native independent plan review held.')))
   return yield* reconcile(coreProjectID,issueID,checkpoint)
  })).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Native plan review held; refresh the exact checkpoint.'))))
 })
 const prepareTask=Effect.fn('BoardPlanningHost.prepareTask')(function*(coreProjectID:string,issueID:string,input:S.NativeTaskPrepareInput){
  if(!BoardPlanningHost.taskPrepareEnabled())return yield* refuse('Native Task preparation is disabled.')
  const x=yield* BoardNativeTaskPreparation.source(s,coreProjectID,issueID,input).pipe(Effect.mapError(e=>refuse(e.message)))
  if(!s.withTaskPreparation)return yield* refuse('Actual Task preparation Location unavailable.')
  const chosen=yield* model(x.parent,x.run&&x.run.phase!=='revoked'?x.run.model:undefined,'backend')
  return yield* s.withTaskPreparation(x.parent,ports=>BoardNativeTaskPreparation.prepare(ports,coreProjectID,issueID,input,chosen)).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native Task preparation held.')))
 })
 const startTask=Effect.fn('BoardPlanningHost.startTask')(function*(coreProjectID:string,issueID:string,input:S.NativeTaskReconcileInput){
  if(!BoardPlanningHost.startTaskEnabled()||!s.execution||!s.withTaskPreparation)return yield* refuse('Native Task start is disabled or execution unavailable.')
  const execution=s.execution,x=yield* BoardNativeTaskPreparation.reconcileSource(s,coreProjectID,issueID,input).pipe(Effect.mapError(e=>refuse(e.message)))
  return yield* s.withTaskPreparation(x.parent,ports=>BoardNativeTaskPreparation.startTask(ports,execution,coreProjectID,issueID,input,(parent,frozen)=>model(parent,frozen,'backend'))).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native Task start held.')),Effect.catchDefect(()=>Effect.fail(refuse('Native Task start held; refresh the exact queue checkpoint.'))))
 })
 const reconcileTask=Effect.fn('BoardPlanningHost.reconcileTask')(function*(coreProjectID:string,issueID:string,input:S.NativeTaskReconcileInput){
 if(!BoardPlanningHost.taskReconcileEnabled())return yield* refuse('Native Task reconciliation is disabled.')
 const x=yield* BoardNativeTaskPreparation.reconcileSource(s,coreProjectID,issueID,input).pipe(Effect.mapError(e=>refuse(e.message)))
 if(!s.withTaskPreparation)return yield* refuse('Actual Task reconciliation Location unavailable.')
 return yield* s.withTaskPreparation(x.parent,ports=>BoardNativeTaskPreparation.reconcileTask(ports,coreProjectID,issueID,input)).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native Task reconciliation held.')))
})
 const prepareTaskReview=Effect.fn('BoardPlanningHost.prepareTaskReview')(function*(coreProjectID:string,issueID:string,input:S.NativeTaskReviewPrepareInput){
 if(!BoardPlanningHost.taskReviewPrepareEnabled())return yield* refuse('Native Task review preparation is disabled.')
 const x=yield* BoardNativeTaskPreparation.reviewPreparationSource(s,coreProjectID,issueID,input).pipe(Effect.mapError(e=>refuse(e.message)))
 if(!s.withTaskPreparation)return yield* refuse('Actual Task review preparation Location unavailable.')
 return yield* s.withTaskPreparation(x.parent,ports=>BoardNativeTaskPreparation.prepareReview(ports,coreProjectID,issueID,input,frozen=>model(x.parent,frozen,'lucy'))).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native Task review preparation held.')))
})
 const startTaskReview=Effect.fn('BoardPlanningHost.startTaskReview')(function*(coreProjectID:string,issueID:string,input:S.NativeTaskReviewReconcileInput){
  if(!BoardPlanningHost.startTaskReviewEnabled()||!s.execution||!s.withTaskPreparation)return yield* refuse('Native Task review start is disabled or execution unavailable.')
  const execution=s.execution,x=yield* BoardNativeTaskPreparation.reviewReconcileSource(s,coreProjectID,issueID,input).pipe(Effect.mapError(e=>refuse(e.message)))
  return yield* s.withTaskPreparation(x.parent,ports=>Effect.gen(function*(){
   // Resolve the already installed independent reviewer in the persisted parent Location.
   const review=yield* Effect.serviceOption(MaestroToolsV2.ReviewRuntime)
   const runtime=Option.isSome(review)?{review:review.value,sessions:s.sessions,models:s.models,reviewHost:{sessions:s.sessions,execution}}:undefined
   return yield* BoardNativeTaskPreparation.startReview(ports,runtime,coreProjectID,issueID,input,(parent,frozen)=>model(parent,frozen,'lucy'))
  })).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native Task review held.')),Effect.catchDefect(()=>Effect.fail(refuse('Native Task review held; refresh the exact review checkpoint.'))))
 })
 const reconcileTaskReview=Effect.fn('BoardPlanningHost.reconcileTaskReview')(function*(coreProjectID:string,issueID:string,input:S.NativeTaskReviewReconcileInput){
 if(!BoardPlanningHost.taskReviewReconcileEnabled())return yield* refuse('Native Task review reconciliation is disabled.')
 const x=yield* BoardNativeTaskPreparation.reviewReconcileSource(s,coreProjectID,issueID,input).pipe(Effect.mapError(e=>refuse(e.message)))
 if(!s.withTaskPreparation)return yield* refuse('Actual Task review reconciliation Location unavailable.')
 return yield* s.withTaskPreparation(x.parent,ports=>BoardNativeTaskPreparation.reconcileReview(ports,coreProjectID,issueID,input)).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native Task review reconciliation held.')))
})
 const prepareTaskRepair=Effect.fn('BoardPlanningHost.prepareTaskRepair')(function*(coreProjectID:string,issueID:string,input:S.NativeTaskRepairPrepareInput){
  if(!BoardPlanningHost.taskRepairPrepareEnabled()||!s.withTaskPreparation)return yield* refuse('Native Task repair preparation is disabled or execution unavailable.')
  const x=yield* BoardNativeTaskPreparation.repairSource(s,coreProjectID,issueID,input).pipe(Effect.mapError(e=>refuse(e.message)))
  return yield* s.withTaskPreparation(x.parent,ports=>BoardNativeTaskPreparation.prepareRepair(ports,coreProjectID,issueID,input)).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native Task correction held.')),Effect.catchDefect(()=>Effect.fail(refuse('Native Task correction held; refresh the exact FIX_FIRST checkpoint.'))))
 })
 const startTaskGrade=Effect.fn('BoardPlanningHost.startTaskGrade')(function*(coreProjectID:string,issueID:string,input:S.NativeTaskGradeReconcileInput){
  if(!BoardPlanningHost.startTaskGradeEnabled()||!s.withTaskPreparation)return yield* refuse('Native Task grade start is disabled or execution unavailable.')
  const x=yield* BoardNativeTaskPreparation.gradeReconcileSource(s,coreProjectID,issueID,input).pipe(Effect.mapError(e=>refuse(e.message)))
  return yield* s.withTaskPreparation(x.parent,ports=>BoardNativeTaskPreparation.startGrade(ports,coreProjectID,issueID,input)).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native Task grade held.')),Effect.catchDefect(()=>Effect.fail(refuse('Native Task grade held; refresh the exact signed grade checkpoint.'))))
 })
 const reconcileTaskGrade=Effect.fn('BoardPlanningHost.reconcileTaskGrade')(function*(coreProjectID:string,issueID:string,input:S.NativeTaskGradeReconcileInput){
 if(!BoardPlanningHost.taskGradeReconcileEnabled())return yield* refuse('Native Task grade reconciliation is disabled.')
 const x=yield* BoardNativeTaskPreparation.gradeReconcileSource(s,coreProjectID,issueID,input).pipe(Effect.mapError(e=>refuse(e.message)))
 if(!s.withTaskPreparation)return yield* refuse('Actual Task grade reconciliation Location unavailable.')
 return yield* s.withTaskPreparation(x.parent,ports=>BoardNativeTaskPreparation.reconcileGrade(ports,coreProjectID,issueID,input)).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native Task grade reconciliation held.')))
})
 const acceptTask=Effect.fn('BoardPlanningHost.acceptTask')(function*(coreProjectID:string,issueID:string,input:S.NativeTaskAcceptInput){
 if(!BoardPlanningHost.taskAcceptEnabled())return yield* refuse('Native Task acceptance is disabled.')
 const x=yield* BoardNativeTaskPreparation.acceptanceSource(s,coreProjectID,issueID,input).pipe(Effect.mapError(e=>refuse(e.message)))
 if(!s.withTaskPreparation)return yield* refuse('Actual Task acceptance Location unavailable.')
 return yield* s.withTaskPreparation(x.parent,ports=>BoardNativeTaskPreparation.acceptTask(ports,coreProjectID,issueID,input)).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native Task acceptance held.')))
})
 const prepareWPIntegration=Effect.fn('BoardPlanningHost.prepareWPIntegration')(function*(coreProjectID:string,issueID:string,input:S.NativeWPIntegrationPrepareInput){
 if(!BoardPlanningHost.wpIntegrationPrepareEnabled())return yield* refuse('Native WP integration preparation is disabled.')
 const x=yield* BoardNativeTaskPreparation.wpIntegrationSource(s,coreProjectID,issueID,input).pipe(Effect.mapError(e=>refuse(e.message)))
 if(!s.withTaskPreparation)return yield* refuse('Actual WP integration preparation Location unavailable.')
 return yield* s.withTaskPreparation(x.parent,ports=>BoardNativeTaskPreparation.prepareWPIntegration(ports,coreProjectID,issueID,input,frozen=>model(x.parent,frozen,'general'))).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native WP integration preparation held.')))
})
 const startWPAssessment=Effect.fn('BoardPlanningHost.startWPAssessment')(function*(coreProjectID:string,issueID:string,input:S.NativeWPAssessmentReconcileInput){
  if(!BoardPlanningHost.startWPAssessmentEnabled()||!s.execution||!s.withTaskPreparation)return yield* refuse('Native WP assessment start is disabled or execution unavailable.')
  const x=yield* BoardNativeTaskPreparation.wpAssessmentSource(s,coreProjectID,issueID,input).pipe(Effect.mapError(e=>refuse(e.message))),execution=s.execution
  return yield* s.withTaskPreparation(x.parent,ports=>BoardNativeTaskPreparation.startWPAssessment(ports,execution,coreProjectID,issueID,input,(parent,frozen)=>model(parent,frozen,'general'))).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native WP assessment held.')),Effect.catchDefect(()=>Effect.fail(refuse('Native WP assessment held; refresh the exact General checkpoint.'))))
 })
 const reconcileWPAssessment=Effect.fn('BoardPlanningHost.reconcileWPAssessment')(function*(coreProjectID:string,issueID:string,input:S.NativeWPAssessmentReconcileInput){
 if(!BoardPlanningHost.wpAssessmentReconcileEnabled())return yield* refuse('Native WP assessment reconciliation is disabled.')
 const x=yield* BoardNativeTaskPreparation.wpAssessmentSource(s,coreProjectID,issueID,input).pipe(Effect.mapError(e=>refuse(e.message)))
 if(!s.withTaskPreparation)return yield* refuse('Actual WP assessment reconciliation Location unavailable.')
 return yield* s.withTaskPreparation(x.parent,ports=>BoardNativeTaskPreparation.reconcileWPAssessment(ports,coreProjectID,issueID,input)).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native WP assessment reconciliation held.')))
})
 const closeWP=Effect.fn('BoardPlanningHost.closeWP')(function*(coreProjectID:string,issueID:string,input:S.NativeWPCloseInput){
 if(!BoardPlanningHost.wpCloseEnabled())return yield* refuse('Native WP closure is disabled.')
 const x=yield* BoardNativeTaskPreparation.wpCloseSource(s,coreProjectID,issueID,input).pipe(Effect.mapError(e=>refuse(e.message)))
 if(!s.withTaskPreparation)return yield* refuse('Actual WP closure Location unavailable.')
 return yield* s.withTaskPreparation(x.parent,ports=>BoardNativeTaskPreparation.closeWP(ports,coreProjectID,issueID,input)).pipe(Effect.mapError(e=>e instanceof Board.RefusedError?e:refuse(e instanceof Error?e.message:typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Native WP closure held.')))
})
 return {options,stage,clarify,startPlanning,startPlanReview,startTask,startTaskReview,prepareTaskRepair,startTaskGrade,startWPAssessment,reconcileWPAssessment:(coreProjectID,issueID,input)=>reconcileWPAssessment(coreProjectID,issueID,input).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Native WP assessment reconciliation held; retry the same General queue checkpoint.')))),closeWP:(coreProjectID,issueID,input)=>closeWP(coreProjectID,issueID,input).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Native WP closure held; retry the same General assessment checkpoint.')))),prepareWPIntegration:(coreProjectID,issueID,input)=>prepareWPIntegration(coreProjectID,issueID,input).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Native WP integration preparation held; retry the same Task acceptance checkpoint.')))),acceptTask:(coreProjectID,issueID,input)=>acceptTask(coreProjectID,issueID,input).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Native Task acceptance held; retry the same grade checkpoint.')))),reconcileTaskGrade:(coreProjectID,issueID,input)=>reconcileTaskGrade(coreProjectID,issueID,input).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Native Task grade reconciliation held; retry the same checkpoint.')))),reconcileTaskReview:(coreProjectID,issueID,input)=>reconcileTaskReview(coreProjectID,issueID,input).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Native Task review reconciliation held; retry the same checkpoint.')))),prepareTaskReview:(coreProjectID,issueID,input)=>prepareTaskReview(coreProjectID,issueID,input).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Native Task review preparation held; retry the same checkpoint.')))),reconcileTask:(coreProjectID,issueID,input)=>reconcileTask(coreProjectID,issueID,input).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Native Task reconciliation held; retry the same checkpoint.')))),prepareTask:(coreProjectID,issueID,input)=>prepareTask(coreProjectID,issueID,input).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Native Task preparation held; retry the same generation.')))),reconcile:(coreProjectID,issueID,input)=>reconcile(coreProjectID,issueID,input).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Recorded planning reconciliation held; retry the same checkpoint.')))),readInsights:(coreProjectID,query)=>BoardNativeInsights.read(s,coreProjectID,query),readPlan:(coreProjectID,issueID,through)=>BoardNativePlanRead.read(s,coreProjectID,issueID,through)}
}
const layer=Layer.effect(BoardPlanningHost.Service,Effect.gen(function*(){
 const {db}=yield* Database.Service;const events=yield* EventV2.Service;const store=yield* SessionStore.Service;const sessions=yield* SessionV2.Service;const models=yield* SessionSubagentModels.Service;const board=yield* Board.Service;const locations=yield* LocationServiceMap.Service
 const git=yield* GitCli.Service,fs=yield* FSUtil.Service,workflow=yield* MaestroWorkflowHostV2.Service
 const nativeGit=yield* Git.Service,directories=yield* ProjectDirectories.Service,projects=yield* ProjectV2.Service
 const execution=yield* Effect.serviceOption(SessionExecution.Service)
 const host=BoardPlanningHost.Service.of(make({db,events,store,sessions,models,board,...(Option.isSome(execution)?{execution:execution.value}:{}),withLocation:(ref,use)=>use.pipe(Effect.provide(locations.get(ref))),withSettlement:(parent,use)=>Effect.gen(function*(){
  const location=yield* Location.Service;if(location.project.id!==parent.projectID||location.directory!==parent.location.directory)return yield* refuse('Exact Maestro publication location required.')
  const seats=yield* Effect.serviceOption(MaestroSeats.Service);if(Option.isNone(seats)||!seats.value.has('archie'))return yield* refuse('Native planning seat unavailable.')
  const atlas={git,fs,config:yield* Config.Service,skills:yield* SkillV2.Service}
  const relay=yield* Relay.Service,governance=yield* TaskGovernance.Service
  return yield* use({db,events,store,board,atlas,governance,workflow},placement=>WorkflowRelayV2.publication(relay,placement,{store,seats:seats.value,atlas}))
 }).pipe(Effect.provide(locations.get(parent.location))),withTaskPreparation:(parent,use)=>Effect.gen(function*(){
  const location=yield* Location.Service
  if(location.project.id!==parent.projectID||location.directory!==parent.location.directory)return yield* refuse('Exact parent Task Location required.')
  const seats=yield* Effect.serviceOption(MaestroSeats.Service)
  if(Option.isNone(seats)||!seats.value.has('backend'))return yield* refuse('Native backend seat unavailable.')
  const atlas={git,fs,config:yield* Config.Service,skills:yield* SkillV2.Service}
  const relay=yield* Relay.Service,copies=yield* ProjectCopy.Service
  return yield* use({db,events,store,board,sessions,models,atlas,location,canonical:canonicalMemberId,...(Option.isSome(execution)?{execution:{exclusive:execution.value.exclusive}}:{}),placementPorts:{copies,directories,git:nativeGit,projects},publication:placement=>WorkflowRelayV2.publication(relay,placement,{store,seats:seats.value,atlas}),withChild:(directory,useChild,stored)=>Effect.gen(function*(){
    const loc=yield* Location.Service
    if(loc.directory!==directory||loc.project.id!==parent.projectID||loc.project.directory!==directory||stored&&(stored.directory!==directory||loc.workspaceID!==stored.workspaceID))return yield* refuse('Exact isolated Task child Location required.')
    return yield* useChild(yield* Relay.Service)
  }).pipe(Effect.provide(locations.get(stored??Location.Ref.make({directory:AbsolutePath.make(directory)}))))})
 }).pipe(Effect.provide(locations.get(parent.location)))}))
 yield* BoardNativeProgression.install({db,events,board},host)
 return host
}))
export const node=makeGlobalNode({service:BoardPlanningHost.Service,layer,deps:[Database.node,EventV2.node,SessionStore.node,SessionV2.node,SessionSubagentModels.node,Board.node,LocationServiceMap.node,GitCli.node,FSUtil.node,MaestroWorkflowHostV2.node,Git.node,ProjectDirectories.node,ProjectV2.node]})
