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
import {BoardActivityTable,BoardProjectTable} from '@orchestra/core/board/sql'
import {Catalog} from '@orchestra/core/catalog'
import {Database} from '@orchestra/core/database/database'
import {EventV2} from '@orchestra/core/event'
import {makeGlobalNode} from '@orchestra/core/effect/app-node'
import {Location} from '@orchestra/core/location'
import {LocationServiceMap} from '@orchestra/core/location-service-map'
import {ProjectV2} from '@orchestra/core/project'
import {SessionInput,SessionStore,SessionSubagentModels,SessionV2} from '@orchestra/core/session'
import {SessionRunnerModel} from '@orchestra/core/session/runner/model'
import {SessionInputTable,SessionTable} from '@orchestra/core/session/sql'
import {Prompt} from '@orchestra/schema/prompt'
import {BoardNativeAdmission} from './board-native-admission'
import {BoardNativeInsights} from './board-native-insights'
import {BoardNativePlanRead} from './board-native-plan-read'
import {BoardNativePlanning} from './board-native-planning'
import {MaestroSeats} from './seats-service'
const refuse=(message:string)=>new Board.RefusedError({message})
const missing=()=>new Board.NotFoundError({message:'Work package is not in the selected project.'})
type Services=Omit<BoardNativePlanning.Services,'board'>&{board:Board.Interface;withLocation:<A,E>(ref:Location.Ref,use:Effect.Effect<A,E,Location.Service|AgentV2.Service|Catalog.Service>)=>Effect.Effect<A,E|unknown>}
export function make(s:Services):BoardPlanningHost.Interface {
 const scope=Effect.fn('BoardPlanningHost.scope')(function*(coreProjectID:string,issueID:string){
  const read=yield* s.board.nativeProject(coreProjectID)
  if(read.kind==='conflict')return yield* refuse('Selected Board association is ambiguous.')
  if(read.kind!=='bound')return yield* missing()
  const card=read.cards.find(c=>c.issue.id===issueID);if(!card)return yield* missing()
  const current=yield* s.board.nativeState(read.project.key,card.issue.number)
  const claim=read.campaigns.find(c=>c.activeWPIDs.includes(card.issue.id))
  if(current&&claim&&current.authoritySessionID!==claim.authoritySessionID)return yield* refuse('Current campaign authority differs from card')
  const unavailable=(reason:string)=>({read,card,current,claim,reason,capture:undefined})
  if(read.project.status!=='active'||read.project.githubRepo!==null||card.issue.paused||card.issue.holdBeforeMerge)return unavailable('Project or work package is held.')
  if(claim&&claim.budgetUsd!==null)return unavailable('Campaign resource accounting is not yet qualified for this cap.')
  if(read.project.budgetUsd!==null)return unavailable('Native budget accounting is not yet qualified for this capped project.')
  if(card.kind==='legacy'||(current&&(current.column!=='archie-plan'||current.template!=='standard'||current.decisionID||current.revision>2)))return unavailable('This work package is not in initial native planning.')
  const captures=(yield* s.db.select().from(BoardActivityTable).where(and(eq(BoardActivityTable.project_id,read.project.id),eq(BoardActivityTable.issue_id,card.issue.id),eq(BoardActivityTable.actor,'owner'),eq(BoardActivityTable.action,'issue.create'),isNull(BoardActivityTable.undone_by))).all().pipe(Effect.orDie)).filter(r=>{const m=r.after?.nativeIntent;return typeof m==='object'&&m!==null&&'commandID' in m&&typeof m.commandID==='string'})
  if(captures.length!==1)return unavailable('Exact captured native intention required.')
  const capture=captures[0]!
  if(capture.after?.title!==card.issue.title||capture.after?.body!==card.issue.body)return unavailable('Current work package differs from original captured intention.')
  if(current?.reservedSeats.archie&&current.reservedSeats.archie.captureActivityID!==capture.id)return unavailable('Original planning capture differs.')
  return {read,card,current,claim,capture,reason:null}
 })
 const progress=Effect.fn('BoardPlanningHost.progress')(function*(x:Effect.Success<ReturnType<typeof scope>>){
  const blank:S.NativePlanningPreparation={planningInputID:null,planningStatus:'not-prepared',authorityInputID:null,authorityStatus:'not-prepared',admissionOutcome:null}
  if(!x.current?.bindings.archie)return blank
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
  return {planningInputID:source?id:null,planningStatus,authorityInputID:a.inputID,authorityStatus:a.status,admissionOutcome:a.outcome} satisfies S.NativePlanningPreparation
 })
 const model=Effect.fn('BoardPlanningHost.model')(function*(parent:NonNullable<Effect.Success<ReturnType<SessionStore.Interface['get']>>>,frozen?:Model.Ref){
  const result=yield* s.withLocation(parent.location,Effect.gen(function*(){
   const loc=yield* Location.Service;if(loc.project.id!==parent.projectID)return yield* refuse('Maestro placement differs from selected project.')
   const roster=yield* Effect.serviceOption(MaestroSeats.Service)
   const agents=yield* AgentV2.Service;const agent=yield* agents.get(AgentV2.ID.make('archie'))
   const maestro=yield* agents.get(AgentV2.defaultID)
   if(!maestro?.native||(maestro.engine!==undefined&&maestro.engine!=='orchestra')||!parent.model)return yield* refuse('Native Maestro authority with a recorded model is required.')
   if(Option.isNone(roster)||!roster.value.has('archie')||!agent?.native||(agent.engine!==undefined&&agent.engine!=='orchestra'))return yield* refuse('Native planning seat is unavailable in this placement.')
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
  const x=yield* scope(coreProjectID,issueID)
  const base={coreProjectID,projectID:x.read.project.id,issueID}
  if(x.reason)return {...base,availability:'unavailable' as const,reason:x.reason,authorities:[],preparation:null}
  const rows=yield* s.db.select({id:SessionTable.id}).from(SessionTable).where(and(eq(SessionTable.project_id,ProjectV2.ID.make(coreProjectID)),eq(SessionTable.agent,'maestro'),isNull(SessionTable.parent_id),isNull(SessionTable.time_archived))).orderBy(asc(SessionTable.id)).all().pipe(Effect.orDie)
  const authorities:Array<S.NativePlanningOptions['authorities'][number]>=[]
  const initial=x.current?(yield* BoardNative.readJournalEntries(s.db,x.read.project.id)).find(r=>r.event.issueID===x.card.issue.id&&r.event.action.kind==='adopt'):undefined
  for(const row of rows){
   if(x.claim&&row.id!==x.claim.authoritySessionID)continue
   if(x.current&&row.id!==x.current.authoritySessionID)continue
   const parent=yield* s.store.get(row.id);if(!parent||parent.parentID||parent.agent!=='maestro'||parent.time.archived!==undefined||parent.projectID!==coreProjectID)continue
   if(initial&&(initial.event.actor.sessionID!==parent.id||!isDeepStrictEqual(initial.event.actor.model,parent.model)))continue
   const chosen=yield* model(parent,x.current?.reservedSeats.archie?.model).pipe(Effect.option)
   if(Option.isSome(chosen))authorities.push({sessionID:parent.id,title:parent.title,model:chosen.value})
  }
  return {...base,availability:authorities.length?'available' as const:'unavailable' as const,reason:authorities.length?null:'No active eligible Maestro authority and planning model in the selected project.',authorities,preparation:authorities.length?yield* progress(x).pipe(Effect.catchDefect(()=>Effect.fail(refuse('Prepared input verification failed.')))):null}
 })
 const stage=Effect.fn('BoardPlanningHost.stage')(function*(coreProjectID:string,issueID:string,input:S.NativeStageInput){
  if(!BoardPlanningHost.enabled())return yield* refuse('Native planning staging is disabled.')
  const x=yield* scope(coreProjectID,issueID);if(x.reason||!x.capture)return yield* refuse(x.reason??'Exact captured intention required.')
  if(input.projectID!==x.read.project.id)return yield* refuse('Selected Board association changed.')
  const parent=yield* s.store.get(SessionV2.ID.make(input.authoritySessionID))
  if(!parent||parent.parentID||parent.agent!=='maestro'||parent.time.archived!==undefined||parent.projectID!==coreProjectID||(x.current&&x.current.authoritySessionID!==parent.id)||(x.claim&&x.claim.authoritySessionID!==parent.id))return yield* refuse('Choose the exact active Maestro authority of this project.')
  const chosen=yield* model(parent,x.current?.reservedSeats.archie?.model)
  const y=yield* scope(coreProjectID,issueID);if(y.reason||y.read.project.id!==x.read.project.id||y.capture?.id!==x.capture.id||(y.current&&y.current.authoritySessionID!==parent.id)||y.claim?.campaignID!==x.claim?.campaignID)return yield* refuse('Planning scope changed.')
  const prepared=yield* BoardNativePlanning.stage(s,{boardProjectID:x.read.project.id,issueID:x.card.issue.id,captureActivityID:x.capture.id,authoritySessionID:parent.id,model:chosen,experimentalStage:true,expectedCampaignID:x.claim?.campaignID??null,...(!y.current?.reservedSeats.archie?(process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_EXECUTION_PLAN==="1"?{planningMethod:"tasks-v3" as const}:process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PLAN==="1"?{planningMethod:"tasks-v2" as const}:{}):{})}).pipe(Effect.mapError(e=>refuse(e.message)),Effect.catchDefect(()=>Effect.fail(refuse('Planning scope changed before input admission.'))))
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
 return {options,stage,readInsights:(coreProjectID,query)=>BoardNativeInsights.read(s,coreProjectID,query),readPlan:(coreProjectID,issueID,through)=>BoardNativePlanRead.read(s,coreProjectID,issueID,through)}
}
const layer=Layer.effect(BoardPlanningHost.Service,Effect.gen(function*(){
 const {db}=yield* Database.Service;const events=yield* EventV2.Service;const store=yield* SessionStore.Service;const sessions=yield* SessionV2.Service;const models=yield* SessionSubagentModels.Service;const board=yield* Board.Service;const locations=yield* LocationServiceMap.Service
 return BoardPlanningHost.Service.of(make({db,events,store,sessions,models,board,withLocation:(ref,use)=>use.pipe(Effect.provide(locations.get(ref)))}))
}))
export const node=makeGlobalNode({service:BoardPlanningHost.Service,layer,deps:[Database.node,EventV2.node,SessionStore.node,SessionV2.node,SessionSubagentModels.node,Board.node,LocationServiceMap.node]})
