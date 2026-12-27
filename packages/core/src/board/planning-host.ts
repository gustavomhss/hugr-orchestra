export * as BoardPlanningHost from './planning-host'
import {Context,Effect} from 'effect'
import type {Board as Schema} from '@orchestra/schema/board'
import {Board} from './board'
export interface Interface {
 readInsights:(coreProjectID:string,query:Schema.NativeInsightsQuery)=>Effect.Effect<Schema.NativeInsightsRead,Board.Error>
 readPlan:(coreProjectID:string,issueID:string,through:number)=>Effect.Effect<Schema.NativePlanRead,Board.Error>
 options:(coreProjectID:string, issueID:string)=>Effect.Effect<Schema.NativePlanningOptions,Board.Error>
 stage:(coreProjectID:string,issueID:string,input:Schema.NativeStageInput)=>Effect.Effect<Schema.NativeStageReceipt,Board.Error>
}
export class Service extends Context.Service<Service,Interface>()('@orchestra/BoardPlanningHost'){}
export const enabled=()=>process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE==='1'
export const disabled=(coreProjectID:string,issueID:string):Schema.NativePlanningOptions=>({coreProjectID,projectID:null,issueID,availability:'disabled',reason:null,authorities:[],preparation:null})
