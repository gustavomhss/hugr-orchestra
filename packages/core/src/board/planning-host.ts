export * as BoardPlanningHost from './planning-host'
import {Context,Effect} from 'effect'
import type {Board as Schema} from '@orchestra/schema/board'
import {Board} from './board'
export interface Interface {
 readInsights:(coreProjectID:string,query:Schema.NativeInsightsQuery)=>Effect.Effect<Schema.NativeInsightsRead,Board.Error>
 readPlan:(coreProjectID:string,issueID:string,through:number)=>Effect.Effect<Schema.NativePlanRead,Board.Error>
 options:(coreProjectID:string, issueID:string)=>Effect.Effect<Schema.NativePlanningOptions,Board.Error>
 clarify:(coreProjectID:string,issueID:string,input:Schema.NativeAdmissionClarifyInput)=>Effect.Effect<Schema.NativeAdmissionClarifyReceipt,Board.Error>
 stage:(coreProjectID:string,issueID:string,input:Schema.NativeStageInput)=>Effect.Effect<Schema.NativeStageReceipt,Board.Error>
 startPlanReview:(coreProjectID:string,issueID:string,input:Schema.NativePlanReviewStartInput)=>Effect.Effect<Schema.NativePlanningReconcileReceipt,Board.Error>
 startPlanning:(coreProjectID:string,issueID:string,input:Schema.NativePlanningStartInput)=>Effect.Effect<Schema.NativePlanningReconcileReceipt,Board.Error>
 reconcile:(coreProjectID:string,issueID:string,input:Schema.NativePlanningReconcileInput)=>Effect.Effect<Schema.NativePlanningReconcileReceipt,Board.Error>
 prepareTask:(coreProjectID:string,issueID:string,input:Schema.NativeTaskPrepareInput)=>Effect.Effect<Schema.NativeTaskPrepareReceipt,Board.Error>
 startTask:(coreProjectID:string,issueID:string,input:Schema.NativeTaskReconcileInput)=>Effect.Effect<Schema.NativeTaskReconcileReceipt,Board.Error>
 reconcileTask:(coreProjectID:string,issueID:string,input:Schema.NativeTaskReconcileInput)=>Effect.Effect<Schema.NativeTaskReconcileReceipt,Board.Error>
 prepareTaskReview:(coreProjectID:string,issueID:string,input:Schema.NativeTaskReviewPrepareInput)=>Effect.Effect<Schema.NativeTaskReviewPrepareReceipt,Board.Error>
 startTaskReview:(coreProjectID:string,issueID:string,input:Schema.NativeTaskReviewReconcileInput)=>Effect.Effect<Schema.NativeTaskReviewReconcileReceipt,Board.Error>
 reconcileTaskReview:(coreProjectID:string,issueID:string,input:Schema.NativeTaskReviewReconcileInput)=>Effect.Effect<Schema.NativeTaskReviewReconcileReceipt,Board.Error>
 prepareTaskRepair:(coreProjectID:string,issueID:string,input:Schema.NativeTaskRepairPrepareInput)=>Effect.Effect<Schema.NativeTaskRepairPrepareReceipt,Board.Error>
 startTaskGrade:(coreProjectID:string,issueID:string,input:Schema.NativeTaskGradeReconcileInput)=>Effect.Effect<Schema.NativeTaskGradeReconcileReceipt,Board.Error>
 reconcileTaskGrade:(coreProjectID:string,issueID:string,input:Schema.NativeTaskGradeReconcileInput)=>Effect.Effect<Schema.NativeTaskGradeReconcileReceipt,Board.Error>
 acceptTask:(coreProjectID:string,issueID:string,input:Schema.NativeTaskAcceptInput)=>Effect.Effect<Schema.NativeTaskAcceptReceipt,Board.Error>
 prepareWPIntegration:(coreProjectID:string,issueID:string,input:Schema.NativeWPIntegrationPrepareInput)=>Effect.Effect<Schema.NativeWPIntegrationPrepareReceipt,Board.Error>
 startWPAssessment:(coreProjectID:string,issueID:string,input:Schema.NativeWPAssessmentReconcileInput)=>Effect.Effect<Schema.NativeWPAssessmentReconcileReceipt,Board.Error>
 reconcileWPAssessment:(coreProjectID:string,issueID:string,input:Schema.NativeWPAssessmentReconcileInput)=>Effect.Effect<Schema.NativeWPAssessmentReconcileReceipt,Board.Error>
 closeWP:(coreProjectID:string,issueID:string,input:Schema.NativeWPCloseInput)=>Effect.Effect<Schema.NativeWPCloseReceipt,Board.Error>
}
export class Service extends Context.Service<Service,Interface>()('@orchestra/BoardPlanningHost'){}
export const enabled=()=>process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE==='1'
export const reconcileEnabled=()=>enabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE==='1'
export const startPlanningEnabled=()=>reconcileEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_PLANNING==='1'
export const startPlanReviewEnabled=()=>reconcileEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_PLAN_REVIEW==='1'
export const taskPrepareEnabled=()=>reconcileEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PREPARE==='1'
export const taskReconcileEnabled=()=>taskPrepareEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_RECONCILE==='1'
export const startTaskEnabled=()=>taskReconcileEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_TASK==='1'
export const taskReviewPrepareEnabled=()=>taskReconcileEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_PREPARE==='1'
export const taskReviewReconcileEnabled=()=>taskReviewPrepareEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_REVIEW_RECONCILE==='1'
export const startTaskReviewEnabled=()=>taskReviewReconcileEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_TASK_REVIEW==='1'
export const taskGradeReconcileEnabled=()=>taskReviewReconcileEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_GRADE_RECONCILE==='1'
export const startTaskGradeEnabled=()=>taskGradeReconcileEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_TASK_GRADE==='1'
// Repair needs the same installed grade and Task execution opt-ins; staging never wakes the model.
export const taskRepairPrepareEnabled=()=>startTaskGradeEnabled()&&startTaskEnabled()
export const taskAcceptEnabled=()=>taskGradeReconcileEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_ACCEPT==='1'
export const wpIntegrationPrepareEnabled=()=>taskAcceptEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_WP_INTEGRATION_PREPARE==='1'
export const wpAssessmentReconcileEnabled=()=>wpIntegrationPrepareEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_WP_ASSESSMENT_RECONCILE==='1'
export const startWPAssessmentEnabled=()=>wpAssessmentReconcileEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_START_WP_ASSESSMENT==='1'
export const wpCloseEnabled=()=>wpAssessmentReconcileEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_WP_CLOSE==='1'
export const noWakeProgressEnabled=()=>wpCloseEnabled()&&process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_PROGRESS_NO_WAKE==='1'
export const disabled=(coreProjectID:string,issueID:string):Schema.NativePlanningOptions=>({coreProjectID,projectID:null,issueID,availability:'disabled',reason:null,authorities:[],preparation:null})
