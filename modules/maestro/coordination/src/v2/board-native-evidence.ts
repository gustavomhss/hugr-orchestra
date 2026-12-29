export * as BoardNativeEvidence from "./board-native-evidence"

import { isDeepStrictEqual } from "node:util"
import { and, eq } from "drizzle-orm"
import { Effect, Schema } from "effect"
import { ToolFailure } from "@orchestra/llm"
import type { Board } from "@orchestra/core/board/board"
import { BoardProjectTable, BoardIssueTable } from "@orchestra/core/board/sql"
import { BoardWorkflowMandate } from "@orchestra/core/board/workflow-mandate"
import { NativeSession } from "@orchestra/core/board/native-session"
import { BoardNative } from "@orchestra/core/board/native"
import { BoardNativeTaskPlan } from "./board-native-task-plan"
import { BoardNativeValidation } from "./board-native-validation"
import { EventV2 } from "@orchestra/core/event"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import type { Writer, NativeAction, NativeTaskGraph } from "@orchestra/schema/board"
import type { TaskGovernance } from "@orchestra/core/tool/task-governance"
import type { MaestroChainTools } from "./tools/chain"
import { GovernanceRecordsV2 } from "./governance/records"
import { GovernanceEvidenceV2 } from "./governance/evidence"
import { WorkflowAdmissionV2 } from "./governance/workflow-admission"
import { WorkflowRecordsV2 } from "./workflow/records"
import { MaestroReviewRecords } from "./tools/review-records"
import { ReviewArtifactsV2 } from "./tools/review-artifacts"
import { BoardNativeIntegration } from "./board-native-integration"
import { BoardNativeSettlement } from "./board-native-settlement"
import type { MaestroWorkflowHostV2 } from "./workflow/host"

export type Services = MaestroChainTools.Services & {
  board: Pick<Board.Interface, "nativeState">
  governance: TaskGovernance.Interface
  workflow: Pick<MaestroWorkflowHostV2.Interface, "observeHeld" | "verifyResolvedHeld" | "verifyIntegratedCandidate">
  localArtifactPolicy?:BoardNativeIntegration.Services["localArtifactPolicy"]
}
type Result = Extract<NativeAction, { kind: "result" }>
const deny = (message: string) => new ToolFailure({ message: "Board evidence HOLD: " + message })

/** Re-derive result from native evidence. No LLM, retry, or journal mutation. Unsupported outcomes hold. */
export const verify = Effect.fn("BoardNativeEvidence.verify")(function* (
  services: Services, input: Parameters<Board.Interface["nativeCommand"]>[0], writer: Writer,
) {
  const a = input.action
  if (a.kind !== "result" || writer.kind !== "seat" || !writer.sessionID || !writer.messageID || !writer.model || a.sessionID !== writer.sessionID || !a.candidateRef)
    return yield* deny("Exact result writer and candidate required")
  const project = yield* services.db.select().from(BoardProjectTable).where(eq(BoardProjectTable.key, input.project)).get().pipe(Effect.orDie)
  if (!project) return yield* deny("Missing project")
  const issue = yield* services.db.select().from(BoardIssueTable).where(and(eq(BoardIssueTable.project_id,project.id),eq(BoardIssueTable.number,input.number))).get().pipe(Effect.orDie)
  const s = yield* services.board.nativeState(input.project,input.number).pipe(Effect.mapError(e=>deny(e.message)))
  if (!issue || !s || s.revision!==input.expectedRevision || s.bindings[writer.seat??""]!==writer.sessionID || !isDeepStrictEqual(s.bindingModels[writer.seat??""],writer.model))
    return yield* deny("Stale result writer")
  if (a.outcome==="plan-ready" && s.column==="archie-plan") {
    if (a.receiptRef!==a.candidateRef || a.requiresMandate!==true) return yield* deny("Native plan and mandate required")
    const r=yield* GovernanceRecordsV2.readWorkflowRevision(services.db,a.candidateRef).pipe(Effect.mapError(e=>deny(e.reason)))
    if (r.revision!=="v4" || r.sessionID!==s.authoritySessionID || r.upstreamAttribution.authorSessionID!==writer.sessionID || r.upstreamAttribution.authorMessageID!==writer.messageID || r.upstreamAttribution.dispatch.boardProjectID!==project.id || r.upstreamAttribution.dispatch.issueID!==issue.id)
      return yield* deny("Upstream plan receipt mismatch")
    yield* WorkflowAdmissionV2.upstream(services,r)
    let taskGraph:NativeTaskGraph|undefined
    if(BoardNative.isPlanningSession(r.upstreamAttribution.authorSessionID)){
      const validation=yield* BoardNativeValidation.verify(services,r.id,"evt_maestro_validation_"+MaestroReviewRecords.hash([r.sessionID,"board-wp-"+r.revisionHash]),true)
      taskGraph=yield* BoardNativeTaskPlan.commitment(services,{dispatchEventID:r.upstreamAttribution.dispatch.eventID,projectID:project.id,issueID:issue.id,authorSessionID:writer.sessionID,validation})
    }
    const route=yield* NativeSession.committedDelivery(services.db,services.board,services.store,r.upstreamAttribution.dispatch.eventID)
    if(route.intent.binding.id!==writer.sessionID || route.intent.binding.parentID!==s.authoritySessionID || !isDeepStrictEqual(route.intent.binding.model,writer.model))return yield* deny("Current Archie dispatch differs")
    return {kind:"result",outcome:"plan-ready",sessionID:r.upstreamAttribution.authorSessionID,receiptRef:r.id,candidateRef:r.id,requiresMandate:true,...(taskGraph?{taskGraph}:{})} satisfies Result
  }
  if (a.outcome==="backend-ready" && s.column==="backend") {
    const bound=yield* WorkflowRecordsV2.read(services.db,writer.sessionID).pipe(Effect.mapError(e=>deny(e.reason)))
    if(!bound||!("origin" in bound))return yield* deny("Native backend binding required")
    const w=yield* BoardWorkflowMandate.current(services.db,bound).pipe(Effect.mapError(e=>deny(e.reason)))
    const dispatches=yield* BoardWorkflowMandate.dispatches(services.db,bound,w).pipe(Effect.mapError(e=>deny(e.reason)))
    const latest=dispatches.at(-1)
    if(!latest)return yield* deny("Missing backend dispatch")
    const actual=yield* BoardNativeSettlement.backendHeld(services,latest.eventID,writer)
    if(!isDeepStrictEqual(actual.action,a))return yield* deny("Held candidate proof differs")
    return actual.action
  }
  if ((a.outcome==="review-pass"||a.outcome==="review-fix")&&(s.column==="lucy-plan"||s.column==="lucy-code")) {
    const stage=s.column==="lucy-plan"?"plan":"code",candidate=stage==="plan"?s.planRef:s.candidateRef
    if(!candidate||a.candidateRef!==candidate||s.reviewCandidate!==candidate||!s.planRef)return yield* deny("Review candidate mismatch")
    const review=yield* WorkflowRecordsV2.review(services.db,a.receiptRef)
    if(!review||review.stage!==stage||review.sessionID!==s.authoritySessionID||review.verdict!==(a.outcome==="review-pass"?"APPROVE":"FIX_FIRST"))return yield* deny("Exact native verdict required")
    const validation=yield* GovernanceRecordsV2.readValidation(services.db,review.validationRecordID)
    if(!validation||validation.outcome!=="VALID"||validation.planRevisionID!==s.planRef||validation.sessionID!==s.authoritySessionID||validation.projectID!==review.projectID||validation.workCardHash!==review.workCardHash)return yield* deny("Validation mismatch")
    const nativePlan=yield* GovernanceRecordsV2.readWorkflowRevision(services.db,s.planRef).pipe(Effect.mapError(e=>deny(e.reason)))
    const reserved=nativePlan.revision==="v4"&&BoardNative.isPlanningSession(nativePlan.upstreamAttribution.authorSessionID)
    const reviewerSessionID=writer.sessionID,reviewerModel=writer.model
    const readReviewIdentity=Effect.gen(function*(){
      if(review.rosterHash!==validation.rosterHash||review.grantHash!==validation.grantHash||review.reviewPolicyHash!==validation.reviewPolicyHash||review.routedMemberID!==validation.routedMemberID||review.artifact.workCardHash!==validation.workCardHash||!isDeepStrictEqual(review.actor,MaestroReviewRecords.actor({id:s.authoritySessionID,projectID:validation.projectID},"lucy")))return yield* deny("Review validation identity differs")
      const origin=yield* MaestroReviewRecords.verifyBoardOrigin(services,a.receiptRef,{sessionID:s.authoritySessionID,boardProjectID:project.id,issueID:issue.id,stage,validationRecordID:validation.id,candidateRef:candidate,reviewerSessionID,model:reviewerModel},stage==="code"?s.backendRef:undefined)
      if(origin.assistantMessageID!==writer.messageID||origin.toolCallID!==writer.callID)return yield* deny("Review writer mismatch")
      const canonical = {kind:"result",outcome:review.verdict==="APPROVE"?"review-pass":"review-fix",sessionID:origin.reviewerSessionID,receiptRef:origin.reviewReceiptID,candidateRef:candidate,...(stage==="plan"&&review.verdict==="FIX_FIRST"&&nativePlan.revision==="v4"&&BoardNative.isPlanningSession(nativePlan.upstreamAttribution.authorSessionID)?{feedback:MaestroReviewRecords.planFeedback(review)}:{})} satisfies Result
      return {canonical,origin}
    })
    if(stage==="plan"){
      const readPlanReview=Effect.gen(function*(){
        const {canonical}=yield* readReviewIdentity
        const latest=yield* MaestroReviewRecords.findReview(services,s.authoritySessionID,validation.id,validation.workCardHash)
        if(!latest||latest.id!==a.receiptRef)return yield* deny("Plan review has been superseded")
        const ctx=validation.contextRecordID?yield* GovernanceRecordsV2.readContext(services.db,validation.contextRecordID):undefined
        if(!ctx||ctx.planRevisionID!==s.planRef||ctx.contextHash!==validation.contextHash||ctx.headSHA!==review.artifact.headSHA||!("reviewBaseSHA" in validation)||validation.reviewBaseSHA!==review.artifact.baseSHA)return yield* deny("Plan context changed after review")
        return {context:ctx,canonical}
      })
      const proof=reserved
        ?yield* BoardNativeValidation.verifyForPlanReview(services,nativePlan,validation,readPlanReview)
        :yield* readPlanReview
      const ctx=proof.context
      if(!reserved&&!(yield* GovernanceEvidenceV2.contextIsCurrent(services,ctx)))return yield* deny("Plan context changed after review")
      const root=yield* services.atlas.git.run(["rev-parse","--show-toplevel"],{cwd:ctx.directory})
      if(root.exitCode!==0||root.truncated||root.text().trim()!==review.artifact.worktree)return yield* deny("Plan worktree differs")
      const artifact=yield* ReviewArtifactsV2.planArtifact(services.atlas.git,review.artifact.worktree,review.artifact.baseSHA,review.artifact.headSHA)
      if(artifact.sha256!==review.artifact.sha256||!isDeepStrictEqual(artifact.changedPaths,review.artifact.changedPaths))return yield* deny("Plan artifact changed")
      return proof.canonical
    }
    if(reserved)yield* BoardNativeValidation.verify(services,nativePlan.id,validation.id,false)
    const {canonical,origin}=yield* readReviewIdentity
    if(!s.backendRef||!s.bindings.backend)return yield* deny("Missing held backend")
    const hold=yield* GovernanceRecordsV2.row(services.db,s.backendRef)
    if(!hold||hold.type!==EventV2.versionedType(MaestroEvent.Task.WorkflowReviewHeldV2.type,2))return yield* deny("Held receipt unavailable")
    const h=Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowReviewHeldV2.data)(hold.data)
    if(h.executionSessionID!==s.bindings.backend||`${h.candidate.validationRecordID}:${h.candidate.tree}:${h.candidate.sha256}`!==candidate)return yield* deny("Held candidate mismatch")
    const proof=yield* services.workflow.verifyResolvedHeld({executionSessionID:h.executionSessionID,settlement:{assistantMessageID:h.assistantMessageID,expected:h.expected},expectedBoard:{holdID:s.backendRef,codeReviewID:a.receiptRef,dispatchEventID:origin.dispatchEventID,bindEventID:origin.bindEventID,candidateRef:candidate}}).pipe(Effect.mapError(e=>deny(e.reason)))
    if(proof.holdID!==s.backendRef||proof.codeReviewID!==a.receiptRef||!isDeepStrictEqual(proof.candidate,h.candidate)||proof.disposition!==(a.outcome==="review-pass"?"complete":"repair"))return yield* deny("Signed same-arm disposition differs")
    return canonical
  }
  if(a.outcome==="integration-ready"&&s.column==="integration")return yield* BoardNativeIntegration.verifyReady(services,input,writer)
  return yield* deny("No qualified native evidence adapter for this outcome")
}, effect=>effect.pipe(Effect.mapError(e=>e instanceof ToolFailure?e:deny(String(e))),Effect.catchDefect(()=>Effect.fail(deny("Evidence acquisition failed")))))
