export * as BoardNativeTaskPlan from './board-native-task-plan'
import {eq} from 'drizzle-orm'
import {Effect,Schema} from 'effect'
import {ToolFailure} from '@orchestra/llm'
import {Board} from '@orchestra/schema/board'
import {BoardNative} from '@orchestra/core/board/native'
import {BoardActivityTable} from '@orchestra/core/board/sql'
import {EventV2} from '@orchestra/core/event'
import type {MaestroChainTools} from './tools/chain'
import {GovernanceRecordsV2} from './governance/records'
import {validateWorkContract,workContractSections} from '../work-contract'
const key=Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9_-]{0,63}$/))
export const Input=Schema.Struct({key,title:Schema.Trim.check(Schema.isNonEmpty()),goal:Schema.Trim.check(Schema.isNonEmpty()),workCard:Schema.NonEmptyString,dependsOn:Schema.Array(key)})
export const Inputs=Schema.Array(Input).check(Schema.isMinLength(1),Schema.isMaxLength(256))
export type Input=typeof Input.Type
export const reservedHeading='## Task decomposition (host-bound)'
const refuse=(message:string)=>new ToolFailure({message:'Board Task contract HOLD: '+message})
export const methodAt=Effect.fn('BoardNativeTaskPlan.methodAt')(function*(s:Pick<MaestroChainTools.Services,'db'>,dispatchEventID:string,projectID:Board.ProjectID,issueID:Board.IssueID,authorSessionID:string){
 const row=yield* GovernanceRecordsV2.row(s.db,dispatchEventID);if(!row||row.type!==EventV2.versionedType(Board.Event.NativeEvent.type,1)||row.aggregate_id!=='board-native:'+projectID)return yield* refuse('Exact planning dispatch missing')
 const e=Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(row.data);if(e.projectID!==projectID||e.issueID!==issueID)return yield* refuse('Planning dispatch scope differs')
 const state=(yield* BoardNative.readStateAt(s.db,projectID,issueID,row.seq)).state,r=state?.reservedSeats.archie;if(!r||r.sessionID!==authorSessionID||state?.bindings.archie!==authorSessionID)return yield* refuse('Retained planning reservation missing')
 const cap=yield* s.db.select().from(BoardActivityTable).where(eq(BoardActivityTable.id,r.captureActivityID)).get().pipe(Effect.orDie);const m=cap?.after?.nativeIntent
 if(!cap||cap.project_id!==projectID||cap.issue_id!==issueID||cap.actor!=='owner'||cap.action!=='issue.create'||cap.undone_by!==null||typeof cap.after?.title!=='string'||typeof cap.after?.body!=='string'||typeof m!=='object'||m===null||!('commandID' in m)||typeof m.commandID!=='string')return yield* refuse('Exact captured intention missing')
 const method=BoardNative.planningMethod(cap.after.title,cap.after.body,r.prompt);if(!method)return yield* refuse('Unknown retained planning template');return method
},Effect.catchDefect(()=>Effect.fail(refuse('Planning method acquisition failed'))))
export const taskID=BoardNative.taskID
export const normalize=Effect.fn('BoardNativeTaskPlan.normalize')(function*(method:BoardNative.PlanningMethod,projectID:string,issueID:string,tasks:readonly Input[]|undefined){
 if(method==='legacy-v1'){if(tasks!==undefined)return yield* refuse('This retained legacy template has no native Task contract');return null}
 if(!tasks?.length||tasks.length>256)return yield* refuse('Authored tasks-v2 list required')
 const checked=yield* Schema.decodeUnknownEffect(Inputs)(tasks,{onExcessProperty:'error'}).pipe(Effect.mapError(()=>refuse('Malformed Task list')));tasks=checked
 const byKey=new Map(tasks.map(t=>[t.key,t]));if(byKey.size!==tasks.length)return yield* refuse('Duplicate sibling Task key')
 const indegree=new Map<string,number>(),dependents=new Map<string,string[]>(),defs=[]
 for(const t of tasks){if(t.workCard.includes(reservedHeading))return yield* refuse('Task contract uses reserved host decomposition heading');const contract=validateWorkContract({kind:'task',body:t.workCard});if(contract.status!=='VALID')return yield* refuse('Every Task requires all five axioms')
  if(new Set(t.dependsOn).size!==t.dependsOn.length||t.dependsOn.some(d=>d===t.key||!byKey.has(d)))return yield* refuse('Task dependency missing, duplicated or self-referential')
  indegree.set(t.key,t.dependsOn.length);for(const d of t.dependsOn){const group=dependents.get(d)??[];group.push(t.key);dependents.set(d,group)}
  defs.push({id:taskID(projectID,issueID,t.key),key:t.key,title:t.title,goal:t.goal,dependsOn:t.dependsOn.map(d=>taskID(projectID,issueID,d)),workCard:t.workCard,sections:workContractSections.map(title=>({title,body:contract.sections[title]}))})
 }
 const ready=[...indegree].filter(([,n])=>n===0).map(([k])=>k);let visited=0;while(ready.length){const k=ready.pop()!;visited++;for(const d of dependents.get(k)??[]){const n=indegree.get(d)!-1;indegree.set(d,n);if(n===0)ready.push(d)}}if(visited!==tasks.length)return yield* refuse('Sibling Task dependency cycle')
 return defs
})
export type Definition=NonNullable<Effect.Success<ReturnType<typeof normalize>>>[number]
export const composite=(workCard:string,tasks:readonly Definition[]|null)=>tasks===null?workCard:workCard+'\n\n## Task decomposition (host-bound)\n```json\n'+JSON.stringify(tasks.map(({id,key,title,goal,dependsOn,workCard})=>({id,key,title,goal,dependsOn,workCard})),null,2)+'\n```\n'

export const commitment=Effect.fn('BoardNativeTaskPlan.commitment')(function*(s:Pick<MaestroChainTools.Services,'db'>,input:{dispatchEventID:string;projectID:Board.ProjectID;issueID:Board.IssueID;authorSessionID:string;validation:{id:string;workCard:string;workCardHash:string}}){
 const method=yield* methodAt(s,input.dispatchEventID,input.projectID,input.issueID,input.authorSessionID)
 if(method==='legacy-v1')return undefined
 const graph=yield* Effect.try({try:()=>BoardNative.taskGraphFromWorkCard(input.projectID,input.issueID,input.validation.id,input.validation.workCard),catch:()=>refuse('Exact committed graph acquisition failed')})
 if(!graph||graph.workCardHash!==input.validation.workCardHash)return yield* refuse('Exact validation Task graph missing')
 return graph
})
