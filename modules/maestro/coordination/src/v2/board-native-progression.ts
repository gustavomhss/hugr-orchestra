export * as BoardNativeProgression from './board-native-progression'
import {Effect,Stream,Cause} from 'effect'
import {and,eq,isNotNull} from 'drizzle-orm'
import {Board as S} from '@orchestra/schema/board'
import {Board} from '@orchestra/core/board/board'
import {BoardNative} from '@orchestra/core/board/native'
import {BoardPlanningHost} from '@orchestra/core/board/planning-host'
import {BoardProjectTable,BoardIssueTable,BoardDependencyTable} from '@orchestra/core/board/sql'
import {EventV2} from '@orchestra/core/event'
import {KeyedMutex} from '@orchestra/core/effect/keyed-mutex'
import type {Database} from '@orchestra/core/database/database'
type Services={db:Database.Interface['db'];board:Pick<Board.Interface,'nativeProject'>;events:EventV2.Interface}
const locks=KeyedMutex.makeUnsafe<string>()
// Existing core command transactions independently enforce these exact native WP prerequisites.
export const prerequisites=Effect.fnUntraced(function*(db:Database.Interface['db'],issueID:S.IssueID){
 const deps=yield* db.select().from(BoardDependencyTable).where(eq(BoardDependencyTable.issue_id,issueID)).all().pipe(Effect.orDie)
 for(const d of deps){
  const parent=yield* db.select().from(BoardIssueTable).where(eq(BoardIssueTable.id,d.depends_on_id)).get().pipe(Effect.orDie)
  if(!parent)return false
  const projection=BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(db,parent.project_id))
  if(projection.cards.get(parent.id)?.column!=='finished')return false
 }
 return true
})
export const progressProject=(s:Services,host:BoardPlanningHost.Interface,coreProjectID:string)=>locks.withLock(coreProjectID)(Effect.gen(function*(){
 if(!BoardPlanningHost.noWakeProgressEnabled())return
 const selected=yield* s.board.nativeProject(coreProjectID).pipe(Effect.option)
 if(selected._tag==='None'||selected.value.kind!=='bound')return
 const read=selected.value
 if(read.project.status!=='active'||read.project.githubRepo!==null||read.project.budgetUsd!==null)return
 const history=yield* BoardNative.readProjectJournalEntries(s.db,read.project.id),p=BoardNative.projectedProject(history),rows=BoardNative.cardJournalEntries(history)
 for(const card of read.cards){
  if(!BoardPlanningHost.noWakeProgressEnabled())return
  const issue=card.issue,claim=read.campaigns.find(c=>c.activeWPIDs.includes(issue.id)),state=p.cards.get(issue.id)
  if(!claim||claim.budgetUsd!==null||issue.paused||issue.holdBeforeMerge||card.kind==='legacy'||state?.decisionID||state?.column==='finished'||!BoardNative.ownerWPAcceptancePolicy(p,issue.id)||!(yield* prerequisites(s.db,issue.id)))continue
  if(state&&state.authoritySessionID!==claim.authoritySessionID)continue
  const base={projectID:read.project.id}
  if(!state||(state.column==='archie-plan'&&state.revision<=2)){
   // Conservative staging-only qualification: one newly admitted WP per Maestro. Existing current WP allowed exact lost-ACK repair.
   if(!state&&[...p.cards.values()].some(c=>c.authoritySessionID===claim.authoritySessionID&&c.column!=='finished'))continue
   const options=yield* host.options(coreProjectID,issue.id).pipe(Effect.option)
   if(options._tag==='None'||options.value.availability!=='available')continue
   const prep=options.value.preparation
   if(state&&prep&&prep.planningStatus!=='not-prepared'&&prep.authorityStatus!=='not-prepared'&&prep.authorityStatus!=='request-recorded')continue
   const staged=yield* host.stage(coreProjectID,issue.id,{...base,authoritySessionID:claim.authoritySessionID}).pipe(Effect.option)
   if(staged._tag==='Some')return // next actual Changed wakes fresh snapshot
   continue
  }
  if(!state.taskGraph||!state.planRef||!state.planReviewRef)continue
  const ordering=yield* Effect.try({try:()=>BoardNative.linearTaskOrder(state.taskGraph!),catch:()=>undefined}).pipe(Effect.option)
  if(ordering._tag==='None')continue
  const order=ordering.value,own=rows.filter(e=>e.event.issueID===issue.id)
  if(state.column==='backend'){
   const next=order.find(t=>state.taskRuns?.[t.id]?.phase!=='accepted')
   if(next){
    const r=state.taskRuns?.[next.id],task={...base,taskID:next.id}
    if(!r||['proposed','placement-reserved','placed','authorized','bound'].includes(r.phase)){
     if(!next.dependsOn.every(d=>state.taskRuns?.[d]?.phase==='accepted'))continue
     const approval=own.find(e=>e.event.action.kind==='result'&&e.event.action.outcome==='review-pass'&&e.event.action.candidateRef===state.planRef&&e.event.action.receiptRef===state.planReviewRef)
     if(approval){const x=yield* host.prepareTask(coreProjectID,issue.id,{...task,planReviewEventID:approval.id,expectedTaskRevision:r?r.mandateRevision-1:-1}).pipe(Effect.option);if(x._tag==='Some')return}
    }else if((r.phase==='turn-recorded'||r.phase==='candidate-recorded')&&r.turn?.receipt.continuations?.length&&r.turnRevision!==undefined){
     const t=own.find(e=>e.event.action.kind==='task-turn-recorded'&&e.event.action.taskID===next.id&&e.event.action.mandateID===r.mandateID&&e.event.action.expectedTaskRevision+1===r.turnRevision&&e.event.action.receipt.replyID===r.turn!.receipt.replyID)
     if(t){const x=yield* host.prepareTaskReview(coreProjectID,issue.id,{...task,turnEventID:t.id,expectedTaskRevision:r.turnRevision}).pipe(Effect.option);if(x._tag==='Some')return}
    }
    // Existing queued/held/review/grade/revoked work not dispatched, retried or accepted by staging-only signal.
    continue
   }
  }
  if((state.column==='backend'||state.column==='integration')&&!state.wpChainGeneral?.queued&&order.every(t=>state.taskRuns?.[t.id]?.phase==='accepted')){
   const last=order.at(-1)!,run=state.taskRuns![last.id]!,a=own.find(e=>e.event.action.kind==='task-accepted'&&e.event.action.taskID===last.id&&e.event.action.mandateID===run.mandateID)
   if(a&&run.acceptanceRevision!==undefined){const x=yield* host.prepareWPIntegration(coreProjectID,issue.id,{...base,taskID:last.id,acceptanceEventID:a.id,expectedTaskRevision:run.acceptanceRevision}).pipe(Effect.option);if(x._tag==='Some')return}
  }
 }
}))
export const install=(s:Services,host:BoardPlanningHost.Interface)=>Effect.gen(function*(){
 const contain=(work:Effect.Effect<void,unknown>)=>work.pipe(Effect.catchCauseIf(c=>!Cause.hasInterrupts(c),()=>Effect.void))
 const byBoard=Effect.fnUntraced(function*(ids:readonly string[]){
  for(const id of new Set(ids)){
   const p=yield* s.db.select({core:BoardProjectTable.repo_project_id}).from(BoardProjectTable).where(eq(BoardProjectTable.id,S.ProjectID.make(id))).get().pipe(Effect.orDie)
   if(p?.core)yield* contain(progressProject(s,host,p.core))
  }
 })
 yield* s.events.subscribe(S.Event.Changed).pipe(Stream.runForEach(e=>contain(Effect.gen(function*(){
  if(!BoardPlanningHost.noWakeProgressEnabled())return
  const issue=e.data.issue
  const affected=issue?yield* s.db.select({project:BoardIssueTable.project_id}).from(BoardDependencyTable).innerJoin(BoardIssueTable,eq(BoardIssueTable.id,BoardDependencyTable.issue_id)).where(eq(BoardDependencyTable.depends_on_id,S.IssueID.make(issue))).all().pipe(Effect.orDie):[]
  yield* byBoard([e.data.project,...affected.map(x=>x.project)])
 }))),Effect.forkScoped({startImmediately:true}))
 if(BoardPlanningHost.noWakeProgressEnabled())yield* contain(Effect.gen(function*(){
  const projects=yield* s.db.select({id:BoardProjectTable.id}).from(BoardProjectTable).where(and(eq(BoardProjectTable.status,'active'),isNotNull(BoardProjectTable.repo_project_id))).all().pipe(Effect.orDie)
  yield* byBoard(projects.map(r=>r.id))
 })).pipe(Effect.forkScoped)
})
