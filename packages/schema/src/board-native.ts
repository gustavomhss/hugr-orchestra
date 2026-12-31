import { Schema } from "effect"
import { define, inventory } from "./event"
import { NonNegativeInt, optional, PositiveInt } from "./schema"
import { Writer } from "./board-execution"
import { Model } from "./model"
import { BoardTaskPlacement } from "./board-task-placement"
import { RelayArm } from "./relay-arm"
import { ProjectID, IssueID, ActivityID, QuestionID, DecisionID, Project, Epic, Issue, Question } from "./board-records"

// Carries no board content: the app refetches what it shows.
const Changed = define({
  type: "board.changed",
  schema: {
    project: Schema.String,
    issue: Schema.String.pipe(optional),
    activity: Schema.String,
  },
})
export const NativeColumn = Schema.Literals([
  "archie-plan", "jimmy-discovery", "lucy-plan", "backend", "lucy-code", "integration", "finished",
])
export type NativeColumn = typeof NativeColumn.Type

export const NativeOutcome = Schema.Literals([
  "discovery-request", "plan-ready", "discovery-ready", "review-fix", "review-pass", "backend-ready", "integration-ready",
])
export type NativeOutcome = typeof NativeOutcome.Type

export const NativeTaskID=Schema.String.check(Schema.isPattern(/^btk_[a-f0-9]{64}$/))
export const NativeTaskGraph=Schema.Struct({
  validationRef:Schema.NonEmptyString,
  workCardHash:Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  tasks:Schema.Array(Schema.Struct({id:NativeTaskID,definitionHash:Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),dependsOn:Schema.Array(NativeTaskID),executionBindingHash:Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)).pipe(optional)})).check(Schema.isMinLength(1),Schema.isMaxLength(256)),
})
export interface NativeTaskGraph extends Schema.Schema.Type<typeof NativeTaskGraph>{}
export const NativeTaskDependencyBasis=Schema.Struct({taskID:NativeTaskID,acceptanceEventID:Schema.NonEmptyString,commitSHA:Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)),tree:Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)),acceptedRef:Schema.NonEmptyString})
export const NativeTaskMandate=Schema.Struct({kind:Schema.Literal('task-mandate'),taskID:NativeTaskID,expectedTaskRevision:Schema.Int,planRef:Schema.NonEmptyString,validationRef:Schema.NonEmptyString,reviewRef:Schema.NonEmptyString,definitionHash:Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),campaignID:Schema.NullOr(Schema.String),model:Model.Ref,prompt:Schema.NonEmptyString,basis:NativeTaskDependencyBasis.pipe(optional)})
export const NativeTaskRevoke=Schema.Struct({kind:Schema.Literal('task-revoke'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,reason:Schema.NonEmptyString})
export const NativeTaskAuthorize=Schema.Struct({kind:Schema.Literal('task-authorize'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,authorizationID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,reservationID:Schema.NonEmptyString})
export const NativeTaskBind=Schema.Struct({kind:Schema.Literal('task-bind'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,model:Model.Ref})
export const NativeTaskQueued=Schema.Struct({kind:Schema.Literal('task-queued'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,workflowEventID:Schema.NonEmptyString,promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt})
export const NativeTaskPlaceRequest=Schema.Struct({kind:Schema.Literal('task-place-request'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,placement:BoardTaskPlacement.Request})
export const NativeTaskPlaced=Schema.Struct({kind:Schema.Literal('task-placed'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,placement:BoardTaskPlacement.Receipt})
export const NativeTaskLocalStep=Schema.Struct({replyID:Schema.NonEmptyString,stepStartedEventID:Schema.NonEmptyString,stepEndedEventID:Schema.NonEmptyString,executionAttemptID:Schema.NonEmptyString,tools:Schema.Array(Schema.Struct({callID:Schema.NonEmptyString,name:Schema.NonEmptyString,calledEventID:Schema.NonEmptyString,settledEventID:Schema.NonEmptyString,outcome:Schema.Literals(['succeeded','failed'])})).check(Schema.isMinLength(1))})
export const NativeTaskTurnProof=Schema.Struct({promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt,promotedSeq:NonNegativeInt,replyID:Schema.NonEmptyString,stepStartedEventID:Schema.NonEmptyString,stepEndedEventID:Schema.NonEmptyString,executionAttemptID:Schema.NonEmptyString,continuations:Schema.Array(NativeTaskLocalStep).check(Schema.isMinLength(1)).pipe(optional)})
export const NativeTaskTurnRecorded=Schema.Struct({kind:Schema.Literal('task-turn-recorded'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,position:Schema.NonEmptyString,receipt:NativeTaskTurnProof})
export const NativeTaskTurnHeldProof=Schema.Struct({promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt,promotedSeq:NonNegativeInt,executionAttemptID:Schema.NonEmptyString,attemptPhase:Schema.Literals(['settled','held']),nativeReason:Schema.Literals(['failed','interrupted','provider-outcome-unknown','tool-outcome-unknown'])})
export const NativeTaskTurnHeld=Schema.Struct({kind:Schema.Literal('task-turn-held'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,position:Schema.NonEmptyString,receipt:NativeTaskTurnHeldProof})
export const NativeTaskCandidateProof=Schema.Struct({turnEventID:Schema.NonEmptyString,placementEventID:Schema.NonEmptyString,baseSHA:Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)),tree:Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)),sha256:Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),changedPaths:Schema.Array(Schema.NonEmptyString).check(Schema.isMinLength(1)),artifactRef:Schema.NonEmptyString})
export const NativeTaskCandidateRecorded=Schema.Struct({kind:Schema.Literal('task-candidate-recorded'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,position:Schema.NonEmptyString,receipt:NativeTaskCandidateProof})
export const NativeTaskReviewBind=Schema.Struct({kind:Schema.Literal('task-review-bind'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,reviewerSessionID:Schema.NonEmptyString,model:Model.Ref})
export const NativeTaskReviewNativeProof=Schema.Struct({promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt,promotedSeq:NonNegativeInt,assistantMessageID:Schema.NonEmptyString,toolCallID:Schema.NonEmptyString,stepStartedEventID:Schema.NonEmptyString,stepEndedEventID:Schema.NonEmptyString,calledEventID:Schema.NonEmptyString,successEventID:Schema.NonEmptyString,executionAttemptID:Schema.NonEmptyString,finalReplyID:Schema.NonEmptyString,finalStepStartedEventID:Schema.NonEmptyString,finalStepEndedEventID:Schema.NonEmptyString})
export const NativeTaskReviewRecorded=Schema.Struct({kind:Schema.Literal('task-review-recorded'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,reviewerSessionID:Schema.NonEmptyString,reviewReceiptID:Schema.NonEmptyString,verdict:Schema.Literals(['APPROVE','FIX_FIRST','REJECT']),settlement:RelayArm.WorkflowSettlement,receipt:NativeTaskReviewNativeProof})
const TaskLedgerHash=Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
const NativeTaskReviewBlocker=Schema.Struct({kind:Schema.NonEmptyString,reason:Schema.NonEmptyString,code:Schema.String.pipe(optional),ref:Schema.String.pipe(optional)})
export const NativeTaskReviewBlockedProof=Schema.Struct({promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt,promotedSeq:NonNegativeInt,replyID:Schema.NonEmptyString,stepStartedEventID:Schema.NonEmptyString,stepEndedEventID:Schema.NonEmptyString,executionAttemptID:Schema.NonEmptyString,factsHash:TaskLedgerHash,replyHash:TaskLedgerHash,blockers:Schema.Array(NativeTaskReviewBlocker).check(Schema.isMinLength(1))})
export const NativeTaskReviewBlocked=Schema.Struct({kind:Schema.Literal('task-review-blocked'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,reviewerSessionID:Schema.NonEmptyString,receipt:NativeTaskReviewBlockedProof})
export const NativeTaskGradeCheck=Schema.Struct({seq:NonNegativeInt,h:TaskLedgerHash,item:Schema.NonEmptyString,verdict:Schema.Literals(['pass','fail']),graded_by:Schema.Literal('deterministic'),oracle:TaskLedgerHash,host_check:Schema.Literals(['package-verification','cold-review']).pipe(optional),event_id:Schema.NonEmptyString.pipe(optional),revision:Schema.String.pipe(optional)})
export const NativeTaskGradeProof=Schema.Struct({anchor:TaskLedgerHash,evaluation:RelayArm.Evaluation,checklist:Schema.Array(NativeTaskGradeCheck).check(Schema.isMinLength(2))})
/** FIX_FIRST spends a real retry on the existing arm. This proof never authorizes Task acceptance. */
export const NativeTaskRepairPrepared=Schema.Struct({kind:Schema.Literal('task-repair-prepared'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,reviewEventID:Schema.NonEmptyString,reviewReceiptID:Schema.NonEmptyString,settlement:RelayArm.WorkflowSettlement,proof:NativeTaskGradeProof,cursor:RelayArm.WorkflowPosition,prompt:Schema.NonEmptyString})
export const NativeTaskGradeRecorded=Schema.Struct({kind:Schema.Literal('task-grade-recorded'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,reviewEventID:Schema.NonEmptyString,reviewReceiptID:Schema.NonEmptyString,settlement:RelayArm.WorkflowSettlement,proof:NativeTaskGradeProof})
export const NativeTaskAcceptanceProof=Schema.Struct({gradeEventID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,reviewReceiptID:Schema.NonEmptyString,baseSHA:NativeTaskCandidateProof.fields.baseSHA,tree:NativeTaskCandidateProof.fields.tree,sha256:NativeTaskCandidateProof.fields.sha256,candidateRef:Schema.NonEmptyString,commitSHA:NativeTaskCandidateProof.fields.baseSHA,acceptedRef:Schema.NonEmptyString,gradeAnchor:TaskLedgerHash,policy:Schema.Literal('local-immutable-task-v1')})
export const NativeTaskAccepted=Schema.Struct({kind:Schema.Literal('task-accepted'),taskID:NativeTaskID,expectedTaskRevision:NonNegativeInt,planRef:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,proof:NativeTaskAcceptanceProof})
export const NativeWPChainEntry=Schema.Struct({taskID:NativeTaskID,acceptanceEventID:Schema.NonEmptyString,gradeEventID:Schema.NonEmptyString,commitSHA:NativeTaskCandidateProof.fields.baseSHA,tree:NativeTaskCandidateProof.fields.tree,acceptedRef:Schema.NonEmptyString})
export const NativeWPChainProof=Schema.Struct({planRef:Schema.NonEmptyString,validationRef:Schema.NonEmptyString,planReviewRef:Schema.NonEmptyString,campaignID:Schema.NullOr(Schema.String),baseSHA:NativeTaskCandidateProof.fields.baseSHA,headSHA:NativeTaskCandidateProof.fields.baseSHA,tree:NativeTaskCandidateProof.fields.tree,sha256:TaskLedgerHash,changedPaths:Schema.Array(Schema.NonEmptyString).check(Schema.isMinLength(1)),sourceDirectory:Schema.NonEmptyString,commonDirectory:Schema.NonEmptyString,acceptances:Schema.Array(NativeWPChainEntry).check(Schema.isMinLength(1),Schema.isMaxLength(256)),policy:Schema.Literal('general-after-reviewed-deltas-v1')})
export const NativeWPChainReady=Schema.Struct({kind:Schema.Literal('wp-chain-ready'),chainRef:Schema.NonEmptyString,proof:NativeWPChainProof})
export const NativeWPChainBind=Schema.Struct({kind:Schema.Literal('wp-chain-bind'),chainEventID:Schema.NonEmptyString,chainRef:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,model:Model.Ref,workCard:Schema.NonEmptyString,deltaText:Schema.NonEmptyString,terminalGradeAnchor:TaskLedgerHash})
export const NativeWPChainQueued=Schema.Struct({kind:Schema.Literal('wp-chain-queued'),chainRef:Schema.NonEmptyString,bindEventID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt})
export const NativeWPAssessmentReport=Schema.Struct({candidateRef:Schema.NonEmptyString,verdict:Schema.Literals(['ready','blocked']),axioms:Schema.Array(Schema.Struct({name:Schema.Literals(['Completeness Criteria','Success Criteria','Invariants','Quality Standards','Definition of Done']),status:Schema.Literals(['satisfied','blocked']),evidence:Schema.Array(Schema.NonEmptyString).check(Schema.isMaxLength(512)),note:Schema.NonEmptyString})).check(Schema.isMinLength(5),Schema.isMaxLength(5)),notes:Schema.Array(Schema.String).check(Schema.isMaxLength(64))})
export const NativeWPAssessmentProof=Schema.Struct({turn:NativeTaskTurnProof,reportHash:TaskLedgerHash,report:NativeWPAssessmentReport})
export const NativeWPChainAssessment=Schema.Struct({kind:Schema.Literal('wp-chain-assessment'),chainRef:Schema.NonEmptyString,bindEventID:Schema.NonEmptyString,queueEventID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,receipt:NativeWPAssessmentProof})
export const NativeWPRequiredCase=Schema.Struct({file:Schema.NonEmptyString,name:Schema.NonEmptyString,minAssertions:PositiveInt.check(Schema.isLessThanOrEqualTo(4096))})
const WPRequiredCases=Schema.Array(NativeWPRequiredCase).check(Schema.isMinLength(1),Schema.isMaxLength(4096))
export const NativeWPCoveragePolicy=Schema.Struct({kind:Schema.Literal('named-package-cases-v1'),policyRef:Schema.NonEmptyString,requiredCases:WPRequiredCases})
export const NativeWPAcceptanceSelection=Schema.Struct({mode:Schema.Literal('local-maestro-linear-named-v1'),requiredCases:WPRequiredCases})
export const NativeWPAcceptanceScope=Schema.Struct({issueID:IssueID,revision:NonNegativeInt,eventID:Schema.String,selection:Schema.NullOr(NativeWPAcceptanceSelection)})
export const NativeWPAcceptancePin=Schema.Struct({policy:NativeWPCoveragePolicy,policyHash:TaskLedgerHash})
export const NativeWPClosureProof=Schema.Struct({chainEventID:Schema.NonEmptyString,assessmentEventID:Schema.NonEmptyString,assessmentReplyID:Schema.NonEmptyString,assessmentHash:TaskLedgerHash,gradeEventID:Schema.NonEmptyString,gradeAnchor:TaskLedgerHash,packageObservationID:Schema.NonEmptyString,packageReportHash:TaskLedgerHash,commitSHA:NativeTaskCandidateProof.fields.baseSHA,tree:NativeTaskCandidateProof.fields.tree,acceptedRef:Schema.NonEmptyString,policy:NativeWPCoveragePolicy,policyHash:TaskLedgerHash})
export const NativeWPChainClose=Schema.Struct({kind:Schema.Literal('wp-chain-close'),chainRef:Schema.NonEmptyString,receiptRef:Schema.NonEmptyString,proof:NativeWPClosureProof})
export const NativeAdmissionClarified = Schema.Struct({kind:Schema.Literal("admission-clarified"),priorDispatchEventID:Schema.NonEmptyString,priorReceiptID:Schema.NonEmptyString,priorSessionID:Schema.NonEmptyString,clarification:Schema.Trim.check(Schema.isNonEmpty(), Schema.isMaxLength(4096))})
export const NativeAction = Schema.Union([
  NativeAdmissionClarified,
  NativeTaskMandate,NativeTaskRevoke,NativeTaskAuthorize,NativeTaskBind,NativeTaskQueued,NativeTaskPlaceRequest,NativeTaskPlaced,NativeTaskTurnRecorded,NativeTaskTurnHeld,NativeTaskCandidateRecorded,NativeTaskReviewBind,NativeTaskReviewBlocked,NativeTaskReviewRecorded,NativeTaskRepairPrepared,NativeTaskGradeRecorded,NativeTaskAccepted,NativeWPChainReady,NativeWPChainBind,NativeWPChainQueued,NativeWPChainAssessment,NativeWPChainClose,
  Schema.Struct({ kind: Schema.Literal("adopt"), template: Schema.Literals(["standard","report-test-only"]).pipe(optional), policyDecisionID: DecisionID.pipe(optional) }),
  Schema.Struct({ kind: Schema.Literal("bind"), seat: Schema.String, sessionID: Schema.String, model: Model.Ref }),
  Schema.Struct({kind:Schema.Literal('reserve-seat'),seat:Schema.Literal('archie'),sessionID:Schema.String,model:Model.Ref,captureActivityID:ActivityID,prompt:Schema.NonEmptyString}),
  Schema.Struct({kind:Schema.Literal("mandate"),planRef:Schema.NonEmptyString,validationRef:Schema.NonEmptyString,reviewRef:Schema.NonEmptyString,model:Model.Ref,prompt:Schema.NonEmptyString}),
  Schema.Struct({kind:Schema.Literal("mandate-authorize"),mandateID:Schema.NonEmptyString,authorizationID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString}),
  Schema.Struct({kind:Schema.Literal("mandate-revoke"),mandateID:Schema.NonEmptyString,reason:Schema.NonEmptyString}),

  Schema.Struct({ kind: Schema.Literal("message"), toSeat: Schema.String, text: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("result"),
    outcome: NativeOutcome,
    sessionID: Schema.String,
    receiptRef: Schema.String,
    candidateRef: Schema.String.pipe(optional),
    requiresMandate:Schema.Boolean.pipe(optional),
    feedback:Schema.NonEmptyString.pipe(optional),
    taskGraph:NativeTaskGraph.pipe(optional),
  }),
  Schema.Struct({ kind: Schema.Literal("decision-request"), questionID: QuestionID, text: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("decision-resolve"), questionID: QuestionID, decisionID: DecisionID, text: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("close"), candidateRef: Schema.String, receiptRef: Schema.String }),
])
export type NativeAction = typeof NativeAction.Type

const NativeEvent = define({
  type: "board.native.changed",
  durable: { version: 1, aggregate: "aggregateID" },
  schema: {
    aggregateID: Schema.String,
    projectID: ProjectID,
    issueID: IssueID,
    commandID: Schema.String,
    revision: Schema.Int,
    actor: Writer,
    action: NativeAction,
    occurredAt: NonNegativeInt.pipe(optional),
    from: Schema.NullOr(NativeColumn),
    to: NativeColumn,
  },
})
export type NativeEventData = typeof NativeEvent.data.Type
export const CampaignID=Schema.String.pipe(Schema.brand('Board.CampaignID'));export type CampaignID=typeof CampaignID.Type
export const SprintID=Schema.String.pipe(Schema.brand('Board.SprintID'));export type SprintID=typeof SprintID.Type
export const NativeScopeAction=Schema.Union([
 Schema.Struct({kind:Schema.Literal('campaign-create'),campaignID:CampaignID,title:Schema.NonEmptyString,authoritySessionID:Schema.NonEmptyString,memberWPIDs:Schema.Array(IssueID),acquiredWPIDs:Schema.Array(IssueID),budgetUsd:Schema.NullOr(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)))}),
 Schema.Struct({kind:Schema.Literal('sprint-set'),sprintID:SprintID,title:Schema.NonEmptyString,memberWPIDs:Schema.Array(IssueID),revision:NonNegativeInt}),
 Schema.Struct({kind:Schema.Literal('wp-acceptance-policy-set'),issueID:IssueID,revision:NonNegativeInt,selection:Schema.NullOr(NativeWPAcceptanceSelection)})
]);export type NativeScopeAction=typeof NativeScopeAction.Type
const NativeScopeEvent=define({type:'board.native.scope.changed',durable:{version:1,aggregate:'aggregateID'},schema:{aggregateID:Schema.String,projectID:ProjectID,commandID:Schema.String,actor:Writer,action:NativeScopeAction,occurredAt:NonNegativeInt.pipe(optional)}})
export type NativeScopeEventData=typeof NativeScopeEvent.data.Type
export const Event = { Changed, NativeEvent, NativeScopeEvent, Definitions: inventory(Changed), DurableOnlyDefinitions: inventory(NativeEvent,NativeScopeEvent) }

export const NativeReadState = Schema.Struct({ column:NativeColumn, revision:NonNegativeInt, seat:Schema.NullOr(Schema.String), decisionID:Schema.NullOr(Schema.String), planRef:Schema.NullOr(Schema.String), candidateRef:Schema.NullOr(Schema.String), planReviewRef:Schema.NullOr(Schema.String), backendRef:Schema.NullOr(Schema.String), reviewedRef:Schema.NullOr(Schema.String), integrationRef:Schema.NullOr(Schema.String), closureRef:Schema.NullOr(Schema.String), mandateWaiting:Schema.Boolean }).annotate({identifier:'Board.NativeReadState'})
export interface NativeReadState extends Schema.Schema.Type<typeof NativeReadState> {}
export const NativeCardRead = Schema.Struct({issue:Issue,kind:Schema.Literals(['entry','native','legacy']),native:Schema.NullOr(NativeReadState)}).annotate({identifier:'Board.NativeCardRead'})
export interface NativeCardRead extends Schema.Schema.Type<typeof NativeCardRead> {}
export const NativeCampaignScope=Schema.Struct({campaignID:CampaignID,title:Schema.String,authoritySessionID:Schema.String,memberWPIDs:Schema.Array(IssueID),acquiredWPIDs:Schema.Array(IssueID),activeWPIDs:Schema.Array(IssueID),budgetUsd:Schema.NullOr(Schema.Finite),createdSeq:NonNegativeInt})
export const NativeSprintScope=Schema.Struct({sprintID:SprintID,title:Schema.String,memberWPIDs:Schema.Array(IssueID),revision:NonNegativeInt})
export const NativeScopeOptions=Schema.Struct({coreProjectID:Schema.String,projectID:Schema.NullOr(ProjectID),through:Schema.NullOr(NonNegativeInt),availability:Schema.Literals(['disabled','unavailable','available']),reason:Schema.NullOr(Schema.String),authorities:Schema.Array(Schema.Struct({sessionID:Schema.String,title:Schema.String})),candidates:Schema.Array(Schema.Struct({issueID:IssueID,claimable:Schema.Boolean,reason:Schema.NullOr(Schema.String),claimCampaignID:Schema.NullOr(CampaignID),wpPolicy:Schema.Struct({canSet:Schema.Boolean,canRevoke:Schema.Boolean,reason:Schema.NullOr(Schema.String)}).pipe(optional)})),wpPolicies:Schema.Array(NativeWPAcceptanceScope).pipe(optional)}).annotate({identifier:'Board.NativeScopeOptions'})
export interface NativeScopeOptions extends Schema.Schema.Type<typeof NativeScopeOptions>{}
export const NativeScopeWriteInput=Schema.Struct({projectID:ProjectID,commandID:Schema.String.check(Schema.isPattern(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)),action:Schema.Union([Schema.Struct({kind:Schema.Literal('campaign-create'),title:Schema.Trim.check(Schema.isNonEmpty()),authoritySessionID:Schema.NonEmptyString,memberWPIDs:Schema.Array(IssueID),acquiredWPIDs:Schema.Array(IssueID),budgetUsd:Schema.NullOr(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)))}),Schema.Struct({kind:Schema.Literal('sprint-set'),sprintID:Schema.NullOr(SprintID),expectedRevision:Schema.Int,title:Schema.Trim.check(Schema.isNonEmpty()),memberWPIDs:Schema.Array(IssueID)}),Schema.Struct({kind:Schema.Literal('wp-acceptance-policy-set'),issueID:IssueID,expectedRevision:Schema.Int,selection:Schema.NullOr(NativeWPAcceptanceSelection)})])}).annotate({identifier:'Board.NativeScopeWriteInput'})
export interface NativeScopeWriteInput extends Schema.Schema.Type<typeof NativeScopeWriteInput>{}
export const NativeScopeReceipt=Schema.Struct({coreProjectID:Schema.String,projectID:ProjectID,scopeID:Schema.String,kind:Schema.Literals(['campaign','sprint','wp-acceptance-policy']),eventID:Schema.String,through:NonNegativeInt,policyRevision:NonNegativeInt.pipe(optional)}).annotate({identifier:'Board.NativeScopeReceipt'})
export interface NativeScopeReceipt extends Schema.Schema.Type<typeof NativeScopeReceipt>{}
export const NativeProjectRead = Schema.Union([Schema.Struct({kind:Schema.Literals(['missing','conflict']),coreProjectID:Schema.String}),Schema.Struct({kind:Schema.Literal('bound'),coreProjectID:Schema.String,project:Project,epics:Schema.Array(Epic),cards:Schema.Array(NativeCardRead),questions:Schema.Array(Question),campaigns:Schema.Array(NativeCampaignScope),sprints:Schema.Array(NativeSprintScope),through:Schema.NullOr(NonNegativeInt)})]).annotate({identifier:'Board.NativeProjectRead'})
export type NativeProjectRead = typeof NativeProjectRead.Type
export const NativeJournalEntry = Schema.Struct({id:Schema.String,seq:NonNegativeInt,revision:NonNegativeInt,occurredAt:Schema.NullOr(NonNegativeInt),actor:Schema.Struct({kind:Schema.Literals(['owner','seat','github']),seat:Schema.NullOr(Schema.String)}),kind:Schema.Literals(['adopt','bind','reserve-seat','mandate','mandate-authorize','mandate-revoke','task-mandate','task-place-request','task-placed','task-authorize','task-bind','task-queued','task-turn-recorded','task-turn-held','task-candidate-recorded','task-review-bind','task-review-blocked','task-review-recorded','task-repair-prepared','task-grade-recorded','task-accepted','wp-chain-ready','wp-chain-bind','wp-chain-queued','wp-chain-assessment','wp-chain-close','task-revoke','message','result','decision-request','decision-resolve','admission-clarified','close']),taskID:Schema.NullOr(NativeTaskID),from:Schema.NullOr(NativeColumn),to:NativeColumn,outcome:Schema.NullOr(NativeOutcome),assessmentVerdict:Schema.Literals(['ready','blocked']).pipe(optional),text:Schema.NullOr(Schema.String),toSeat:Schema.NullOr(Schema.String),receiptRef:Schema.NullOr(Schema.String),candidateRef:Schema.NullOr(Schema.String),questionID:Schema.NullOr(Schema.String),decisionID:Schema.NullOr(Schema.String)}).annotate({identifier:'Board.NativeJournalEntry'})
export interface NativeJournalEntry extends Schema.Schema.Type<typeof NativeJournalEntry> {}
export const NativeJournalPage = Schema.Struct({coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,through:Schema.NullOr(NonNegativeInt),next:Schema.NullOr(NonNegativeInt),entries:Schema.Array(NativeJournalEntry)}).annotate({identifier:'Board.NativeJournalPage'})
export interface NativeJournalPage extends Schema.Schema.Type<typeof NativeJournalPage> {}

export const NativeDecisionAnswerInput = Schema.Struct({
  projectID: ProjectID,
  questionID: QuestionID,
  expectedRevision: NonNegativeInt,
  option: Schema.NonEmptyString,
  text: Schema.optional(Schema.String),
}).annotate({ identifier: "Board.NativeDecisionAnswerInput" })
export interface NativeDecisionAnswerInput extends Schema.Schema.Type<typeof NativeDecisionAnswerInput> {}
export const NativeDecisionAnswerReceipt = Schema.Struct({
  kind: Schema.Literal("decision-resolved"),
  coreProjectID: Schema.String,
  projectID: ProjectID,
  issueID: IssueID,
  questionID: QuestionID,
  decisionID: DecisionID,
  eventID: Schema.NonEmptyString,
  revision: NonNegativeInt,
  through: NonNegativeInt,
}).annotate({ identifier: "Board.NativeDecisionAnswerReceipt" })
export interface NativeDecisionAnswerReceipt extends Schema.Schema.Type<typeof NativeDecisionAnswerReceipt> {}

export interface NativeCaptureInput extends Schema.Schema.Type<typeof NativeCaptureInput>{}
export const NativeCaptureInput=Schema.Struct({projectID:ProjectID,commandID:Schema.String.check(Schema.isPattern(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)),title:Schema.Trim.check(Schema.isNonEmpty()),body:Schema.String,epic:Schema.NullOr(PositiveInt)}).annotate({identifier:'Board.NativeCaptureInput'})

export const NativeAdmissionOutcome=Schema.Literals(['ORIENT','READY_TO_DRAFT','CLARIFY'])
export const NativeAdmissionClarification=Schema.Struct({receiptID:Schema.NonEmptyString,reason:Schema.Literals(['invalid-assessment','missing-usable-goal','material-blocker','active-work-conflict']),explanation:Schema.NonEmptyString,unknowns:Schema.Array(Schema.NonEmptyString)}).annotate({identifier:'Board.NativeAdmissionClarification'})
export interface NativeAdmissionClarification extends Schema.Schema.Type<typeof NativeAdmissionClarification>{}
export const NativeAdmissionClarifyInput=Schema.Struct({projectID:ProjectID,expectedRevision:NonNegativeInt,priorDispatchEventID:Schema.NonEmptyString,priorReceiptID:Schema.NonEmptyString,clarification:NativeAdmissionClarified.fields.clarification}).annotate({identifier:'Board.NativeAdmissionClarifyInput'})
export interface NativeAdmissionClarifyInput extends Schema.Schema.Type<typeof NativeAdmissionClarifyInput>{}
export const NativeAdmissionClarifyReceipt=Schema.Struct({kind:Schema.Literal('admission-clarified'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,eventID:Schema.NonEmptyString,priorReceiptID:Schema.NonEmptyString,revision:NonNegativeInt}).annotate({identifier:'Board.NativeAdmissionClarifyReceipt'})
export interface NativeAdmissionClarifyReceipt extends Schema.Schema.Type<typeof NativeAdmissionClarifyReceipt>{}
export const NativePlanningPreparation=Schema.Struct({planningInputID:Schema.NullOr(Schema.String),planningStatus:Schema.Literals(['not-prepared','queued','promoted']),authorityInputID:Schema.NullOr(Schema.String),authorityStatus:Schema.Literals(['not-prepared','request-recorded','queued','promoted']),admissionOutcome:Schema.NullOr(NativeAdmissionOutcome),admissionClarification:NativeAdmissionClarification.pipe(optional),clarifyCheckpoint:Schema.optional(Schema.Struct({priorDispatchEventID:Schema.NonEmptyString,priorReceiptID:Schema.NonEmptyString,expectedRevision:NonNegativeInt})),startCheckpoint:Schema.optional(Schema.Struct({dispatchEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt}))}).annotate({identifier:'Board.NativePlanningPreparation'})
export interface NativePlanningPreparation extends Schema.Schema.Type<typeof NativePlanningPreparation>{}
export const NativePlanningOptions=Schema.Struct({coreProjectID:Schema.String,projectID:Schema.NullOr(ProjectID),issueID:Schema.String,availability:Schema.Literals(['disabled','unavailable','available']),reason:Schema.NullOr(Schema.String),authorities:Schema.Array(Schema.Struct({sessionID:Schema.String,title:Schema.String,model:Model.Ref})),preparation:Schema.NullOr(NativePlanningPreparation)}).annotate({identifier:'Board.NativePlanningOptions'})
export interface NativePlanningOptions extends Schema.Schema.Type<typeof NativePlanningOptions>{}
export const NativeStageInput=Schema.Struct({projectID:ProjectID,authoritySessionID:Schema.String}).annotate({identifier:'Board.NativeStageInput'})
export interface NativeStageInput extends Schema.Schema.Type<typeof NativeStageInput>{}
export const NativeStageReceipt=Schema.Struct({coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,authoritySessionID:Schema.String,sessionID:Schema.String,dispatchEventID:Schema.String,inputID:Schema.String,status:Schema.Literals(['queued','promoted']),authorityInputID:Schema.String,authorityStatus:Schema.Literals(['queued','promoted']),admissionOutcome:Schema.NullOr(NativeAdmissionOutcome)}).annotate({identifier:'Board.NativeStageReceipt'})
export interface NativeStageReceipt extends Schema.Schema.Type<typeof NativeStageReceipt>{}
export const NativePlanningStartInput=Schema.Struct({projectID:ProjectID,dispatchEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt}).annotate({identifier:'Board.NativePlanningStartInput'})
export interface NativePlanningStartInput extends Schema.Schema.Type<typeof NativePlanningStartInput>{}
export const NativePlanReviewStartInput=Schema.Struct({projectID:ProjectID,dispatchEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt,planRef:Schema.NonEmptyString}).annotate({identifier:'Board.NativePlanReviewStartInput'})
export interface NativePlanReviewStartInput extends Schema.Schema.Type<typeof NativePlanReviewStartInput>{}
export const NativePlanningReconcileInput=Schema.Struct({projectID:ProjectID,dispatchEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt,checkpoint:Schema.Literals(['admission','plan','plan-review'])}).annotate({identifier:'Board.NativePlanningReconcileInput'})
export interface NativePlanningReconcileInput extends Schema.Schema.Type<typeof NativePlanningReconcileInput>{}
const ReconcileScope={coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,dispatchEventID:Schema.NonEmptyString,revision:NonNegativeInt}
export const NativePlanningReconcileReceipt=Schema.Union([Schema.Struct({...ReconcileScope,kind:Schema.Literal('admission-recorded'),receiptID:Schema.NonEmptyString,outcome:NativeAdmissionOutcome}),Schema.Struct({...ReconcileScope,kind:Schema.Literal('plan-ready'),planRef:Schema.NonEmptyString,eventID:Schema.NonEmptyString}),Schema.Struct({...ReconcileScope,kind:Schema.Literal('plan-review-recorded'),planRef:Schema.NonEmptyString,eventID:Schema.NonEmptyString,disposition:Schema.Literals(['pass','repair','rejected']),receiptID:Schema.NonEmptyString}),Schema.Struct({...ReconcileScope,kind:Schema.Literal('plan-review-recorded'),planRef:Schema.NonEmptyString,eventID:Schema.NonEmptyString,disposition:Schema.Literal('blocked'),sourceReplyID:Schema.NonEmptyString})]).annotate({identifier:'Board.NativePlanningReconcileReceipt'})
export type NativePlanningReconcileReceipt=Schema.Schema.Type<typeof NativePlanningReconcileReceipt>
const TaskPrepareGeneration=Schema.Int.check(Schema.isGreaterThanOrEqualTo(-1))
export const NativeTaskPrepareInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,planReviewEventID:Schema.NonEmptyString,expectedTaskRevision:TaskPrepareGeneration}).annotate({identifier:'Board.NativeTaskPrepareInput'})
export interface NativeTaskPrepareInput extends Schema.Schema.Type<typeof NativeTaskPrepareInput>{}
export const NativeTaskPrepareReceipt=Schema.Struct({kind:Schema.Literal('task-queue-recorded'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,planRef:Schema.NonEmptyString,planReviewEventID:Schema.NonEmptyString,campaignID:CampaignID,expectedTaskRevision:TaskPrepareGeneration,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt,eventID:Schema.NonEmptyString,status:Schema.Literal('queued'),wakeRequested:Schema.Literal(false)}).annotate({identifier:'Board.NativeTaskPrepareReceipt'})
export interface NativeTaskPrepareReceipt extends Schema.Schema.Type<typeof NativeTaskPrepareReceipt>{}
export const NativeTaskReconcileInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,queueEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).annotate({identifier:'Board.NativeTaskReconcileInput'})
export interface NativeTaskReconcileInput extends Schema.Schema.Type<typeof NativeTaskReconcileInput>{}
const TaskReconcileScope={coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,queueEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,eventID:Schema.NonEmptyString}
export const NativeTaskReconcileReceipt=Schema.Union([
 Schema.Struct({...TaskReconcileScope,kind:Schema.Literal('task-turn-recorded'),status:Schema.Literal('recorded-ungraded'),promptID:Schema.NonEmptyString,replyID:Schema.NonEmptyString,stepEventID:Schema.NonEmptyString}),
 Schema.Struct({...TaskReconcileScope,kind:Schema.Literal('task-turn-held'),status:Schema.Literal('outcome-unconfirmed')})
]).annotate({identifier:'Board.NativeTaskReconcileReceipt'})
export type NativeTaskReconcileReceipt=Schema.Schema.Type<typeof NativeTaskReconcileReceipt>
export const NativeTaskReviewPrepareInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,turnEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).annotate({identifier:'Board.NativeTaskReviewPrepareInput'})
export interface NativeTaskReviewPrepareInput extends Schema.Schema.Type<typeof NativeTaskReviewPrepareInput>{}
export const NativeTaskReviewPrepareReceipt=Schema.Struct({kind:Schema.Literal('task-review-prepared'),status:Schema.Literal('review-bound'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,turnEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,eventID:Schema.NonEmptyString,reviewerSessionID:Schema.NonEmptyString}).annotate({identifier:'Board.NativeTaskReviewPrepareReceipt'})
export interface NativeTaskReviewPrepareReceipt extends Schema.Schema.Type<typeof NativeTaskReviewPrepareReceipt>{}
export const NativeTaskReviewReconcileInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,reviewBindEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).annotate({identifier:'Board.NativeTaskReviewReconcileInput'})
export interface NativeTaskReviewReconcileInput extends Schema.Schema.Type<typeof NativeTaskReviewReconcileInput>{}
const TaskReviewReconcileScope={coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,reviewBindEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,reviewerSessionID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,eventID:Schema.NonEmptyString}
export const NativeTaskReviewReconcileReceipt=Schema.Union([
 Schema.Struct({...TaskReviewReconcileScope,kind:Schema.Literal('task-review-recorded'),status:Schema.Literal('review-recorded-ungraded'),receiptID:Schema.NonEmptyString,verdict:Schema.Literals(['APPROVE','FIX_FIRST','REJECT'])}),
 Schema.Struct({...TaskReviewReconcileScope,kind:Schema.Literal('task-review-blocked'),status:Schema.Literal('review-blocked'),sourceReplyID:Schema.NonEmptyString})
]).annotate({identifier:'Board.NativeTaskReviewReconcileReceipt'})
export type NativeTaskReviewReconcileReceipt=Schema.Schema.Type<typeof NativeTaskReviewReconcileReceipt>
export const NativeTaskGradeReconcileInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,reviewEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).annotate({identifier:'Board.NativeTaskGradeReconcileInput'})
export interface NativeTaskGradeReconcileInput extends Schema.Schema.Type<typeof NativeTaskGradeReconcileInput>{}
export const NativeTaskRepairPrepareInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,reviewEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).annotate({identifier:'Board.NativeTaskRepairPrepareInput'})
export interface NativeTaskRepairPrepareInput extends Schema.Schema.Type<typeof NativeTaskRepairPrepareInput>{}
export const NativeTaskRepairPrepareReceipt=Schema.Struct({kind:Schema.Literal('task-repair-queued'),status:Schema.Literal('queued'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,reviewEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,eventID:Schema.NonEmptyString,promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt,wakeRequested:Schema.Literal(false)}).annotate({identifier:'Board.NativeTaskRepairPrepareReceipt'})
export interface NativeTaskRepairPrepareReceipt extends Schema.Schema.Type<typeof NativeTaskRepairPrepareReceipt>{}
export const NativeTaskGradeReconcileReceipt=Schema.Struct({kind:Schema.Literal('task-grade-recorded'),status:Schema.Literal('grade-recorded-not-accepted'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,reviewEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt,mandateID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,reviewReceiptID:Schema.NonEmptyString,eventID:Schema.NonEmptyString,anchor:TaskLedgerHash,outcome:Schema.Literals(['complete','gate-fail'])}).annotate({identifier:'Board.NativeTaskGradeReconcileReceipt'})
export interface NativeTaskGradeReconcileReceipt extends Schema.Schema.Type<typeof NativeTaskGradeReconcileReceipt>{}
export const NativeTaskAcceptInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,gradeEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).annotate({identifier:'Board.NativeTaskAcceptInput'})
export interface NativeTaskAcceptInput extends Schema.Schema.Type<typeof NativeTaskAcceptInput>{}
export const NativeTaskAcceptReceipt=Schema.Struct({kind:Schema.Literal('task-accepted'),status:Schema.Literal('accepted'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,gradeEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt,mandateID:Schema.NonEmptyString,eventID:Schema.NonEmptyString,commitSHA:NativeTaskAcceptanceProof.fields.commitSHA,acceptedRef:Schema.NonEmptyString}).annotate({identifier:'Board.NativeTaskAcceptReceipt'})
export interface NativeTaskAcceptReceipt extends Schema.Schema.Type<typeof NativeTaskAcceptReceipt>{}
export const NativeWPIntegrationPrepareInput=Schema.Struct({projectID:ProjectID,taskID:NativeTaskID,acceptanceEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).annotate({identifier:'Board.NativeWPIntegrationPrepareInput'})
export interface NativeWPIntegrationPrepareInput extends Schema.Schema.Type<typeof NativeWPIntegrationPrepareInput>{}
export const NativeWPIntegrationPrepareReceipt=Schema.Struct({kind:Schema.Literal('wp-integration-queued'),status:Schema.Literal('queued'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,taskID:NativeTaskID,acceptanceEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt,chainEventID:Schema.NonEmptyString,chainRef:Schema.NonEmptyString,bindEventID:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,promptID:Schema.NonEmptyString,admittedSeq:NonNegativeInt,eventID:Schema.NonEmptyString,wakeRequested:Schema.Literal(false)}).annotate({identifier:'Board.NativeWPIntegrationPrepareReceipt'})
export interface NativeWPIntegrationPrepareReceipt extends Schema.Schema.Type<typeof NativeWPIntegrationPrepareReceipt>{}
export const NativeWPAssessmentReconcileInput=Schema.Struct({projectID:ProjectID,queueEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt}).annotate({identifier:'Board.NativeWPAssessmentReconcileInput'})
export interface NativeWPAssessmentReconcileInput extends Schema.Schema.Type<typeof NativeWPAssessmentReconcileInput>{}
export const NativeWPAssessmentReconcileReceipt=Schema.Struct({kind:Schema.Literal('wp-assessment-recorded'),status:Schema.Literal('assessment-recorded-not-accepted'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,queueEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt,chainRef:Schema.NonEmptyString,sessionID:Schema.NonEmptyString,eventID:Schema.NonEmptyString,replyID:Schema.NonEmptyString,reportHash:TaskLedgerHash,verdict:Schema.Literals(['ready','blocked']),coverage:Schema.Literal('declared-controls-only')}).annotate({identifier:'Board.NativeWPAssessmentReconcileReceipt'})
export interface NativeWPAssessmentReconcileReceipt extends Schema.Schema.Type<typeof NativeWPAssessmentReconcileReceipt>{}
export const NativeWPCloseInput=Schema.Struct({projectID:ProjectID,assessmentEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt}).annotate({identifier:'Board.NativeWPCloseInput'})
export interface NativeWPCloseInput extends Schema.Schema.Type<typeof NativeWPCloseInput>{}
export const NativeWPCloseReceipt=Schema.Struct({kind:Schema.Literal('wp-officially-closed'),status:Schema.Literal('officially-closed'),coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,assessmentEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt,chainRef:Schema.NonEmptyString,eventID:Schema.NonEmptyString,receiptRef:Schema.NonEmptyString,commitSHA:NativeTaskAcceptanceProof.fields.commitSHA,packageObservationID:Schema.NonEmptyString,policyHash:TaskLedgerHash}).annotate({identifier:'Board.NativeWPCloseReceipt'})
export interface NativeWPCloseReceipt extends Schema.Schema.Type<typeof NativeWPCloseReceipt>{}






const PlanField=Schema.Struct({value:Schema.String,source:Schema.Literals(['stakeholder','maestro','orientation','upstream'])})
const PlanSection=Schema.Struct({title:Schema.Literals(['Definition of Done','Invariants','Quality Standards','Completeness Criteria','Success Criteria']),body:Schema.String})
const PlanProjectionScope={coreProjectID:Schema.String,projectID:ProjectID,issueID:IssueID,through:NonNegativeInt}
const NativeReviewFinding=Schema.Struct({path:Schema.String,line:PositiveInt,message:Schema.String,severity:Schema.NullOr(Schema.Literals(['P0','P1','P2','P3']))})
const NativeTaskDefinition=Schema.Struct({id:Schema.String,key:Schema.String,title:Schema.String,goal:Schema.String,dependsOn:Schema.Array(Schema.String),sections:Schema.Array(PlanSection),definitionStatus:Schema.Literals(['proposed','plan-approved','repair-requested']),executionReadiness:Schema.Literals(['graph-unqualified','awaiting-plan-review','changes-required','dependencies-satisfied','waiting-for-closure']).pipe(optional),taskMandateStatus:Schema.Literals(['proposed','placement-reserved','placed','authorized','bound','queued','turn-recorded','turn-held','candidate-recorded','review-bound','review-recorded','repair-prepared','grade-recorded','accepted','revoked']).pipe(optional),taskAdmission:Schema.Struct({eventID:Schema.String,promptID:Schema.String,admittedSeq:NonNegativeInt}).pipe(optional),taskPrepareCheckpoint:Schema.Struct({planReviewEventID:Schema.NonEmptyString,expectedTaskRevision:TaskPrepareGeneration}).pipe(optional),taskStartCheckpoint:Schema.Struct({queueEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt,status:Schema.Literals(['queued','promoted'])}).pipe(optional),taskReviewPrepareCheckpoint:Schema.Struct({turnEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).pipe(optional),taskReviewStartCheckpoint:Schema.Struct({reviewBindEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).pipe(optional),taskRepairPrepareCheckpoint:Schema.Struct({reviewEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).pipe(optional),taskGradeStartCheckpoint:Schema.Struct({reviewEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).pipe(optional),taskAcceptCheckpoint:Schema.Struct({gradeEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}).pipe(optional),taskTurn:Schema.Struct({eventID:Schema.String,position:Schema.String,receipt:NativeTaskTurnProof}).pipe(optional),taskHeld:Schema.Struct({eventID:Schema.String,position:Schema.String,receipt:NativeTaskTurnHeldProof}).pipe(optional),taskCandidate:Schema.Struct({eventID:Schema.String,position:Schema.String,receipt:NativeTaskCandidateProof}).pipe(optional),taskReview:Schema.Struct({eventID:Schema.String,candidateEventID:Schema.String,reviewerSessionID:Schema.String,model:Model.Ref}).pipe(optional),taskReviewBlocked:Schema.Struct({eventID:Schema.String,candidateEventID:Schema.String,reviewerSessionID:Schema.String,receipt:NativeTaskReviewBlockedProof}).pipe(optional),taskReviewResult:Schema.Struct({eventID:Schema.String,reviewReceiptID:Schema.String,verdict:Schema.Literals(["APPROVE","FIX_FIRST","REJECT"]),receipt:NativeTaskReviewNativeProof,findings:Schema.Array(NativeReviewFinding).pipe(optional)}).pipe(optional),taskGradeResult:Schema.Struct({eventID:Schema.String,reviewEventID:Schema.String,reviewReceiptID:Schema.String,proof:NativeTaskGradeProof}).pipe(optional),taskAcceptance:Schema.Struct({eventID:Schema.String,proof:NativeTaskAcceptanceProof}).pipe(optional),taskDependencyBasis:NativeTaskDependencyBasis.pipe(optional),executionWorkflow:Schema.Struct({documentID:Schema.String,versionID:Schema.String,materializationDigest:Schema.String,writePaths:Schema.Array(Schema.String)}).pipe(optional)})
export const NativePlanRead=Schema.Union([
 Schema.Struct({coreProjectID:Schema.String,projectID:Schema.NullOr(ProjectID),issueID:Schema.String,through:NonNegativeInt,kind:Schema.Literal('unsupported')}),
 Schema.Struct({...PlanProjectionScope,kind:Schema.Literal('not-planned')}),
 Schema.Struct({...PlanProjectionScope,kind:Schema.Literal('verified'),planRef:Schema.String,planEventID:Schema.String,reviewStartCheckpoint:Schema.Struct({dispatchEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt}).pipe(optional),wpAction:Schema.Union([Schema.Struct({kind:Schema.Literal('prepare'),taskID:NativeTaskID,acceptanceEventID:Schema.NonEmptyString,expectedTaskRevision:NonNegativeInt}),Schema.Struct({kind:Schema.Literal('start'),queueEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt,status:Schema.Literals(['queued','promoted'])}),Schema.Struct({kind:Schema.Literal('close'),assessmentEventID:Schema.NonEmptyString,expectedRevision:NonNegativeInt})]).pipe(optional),revisionHash:Schema.String,goal:PlanField,acceptance:Schema.Array(PlanField),scope:Schema.Array(PlanField),constraints:Schema.Array(PlanField),assumptions:Schema.Array(PlanField),risks:Schema.Array(PlanField),reviewRequirement:PlanField,sections:Schema.Array(PlanSection),tasks:Schema.NullOr(Schema.Array(NativeTaskDefinition)),wpAcceptancePin:NativeWPAcceptancePin.pipe(optional),wpAssessment:Schema.Struct({eventID:Schema.String,replyID:Schema.String,reportHash:TaskLedgerHash,report:NativeWPAssessmentReport,coverage:Schema.Literal('declared-controls-only')}).pipe(optional),wpClosure:Schema.Struct({eventID:Schema.String,receiptRef:Schema.String,proof:NativeWPClosureProof}).pipe(optional),readiness:Schema.Struct({validationID:Schema.String,workCardHash:Schema.String,version:Schema.String,checks:Schema.Array(Schema.Struct({id:Schema.String,status:Schema.Literals(['PASS','FAIL','HOLD']),detail:Schema.String}))}),review:Schema.Struct({status:Schema.Literals(['pending','blocked','rejected','changes-requested','recorded-approval']),eventID:Schema.NullOr(Schema.String),receiptID:Schema.NullOr(Schema.String),blockers:Schema.Array(Schema.Struct({kind:Schema.String,reason:Schema.String,ref:Schema.NullOr(Schema.String)})),findings:Schema.Array(NativeReviewFinding)})})
]).annotate({identifier:'Board.NativePlanRead'})
export type NativePlanRead=typeof NativePlanRead.Type

const NativeMetricPeriod = Schema.Literals(["day","week","month","quarter","semester","year","custom"])
const NativeMetricScope = Schema.Literals(["project","epic","campaign","sprint","wp","unassigned"])
export const NativeInsightsQuery = Schema.Struct({
  period: NativeMetricPeriod, timezone: Schema.NonEmptyString,
  fromDate: Schema.String.pipe(optional), toDate: Schema.String.pipe(optional),
  scope: NativeMetricScope, scopeID: Schema.String.pipe(optional),
}).annotate({identifier:"Board.NativeInsightsQuery"})
export interface NativeInsightsQuery extends Schema.Schema.Type<typeof NativeInsightsQuery> {}
export const NativeMetricTotals = Schema.Struct({
  started:NonNegativeInt, settled:NonNegativeInt, errors:NonNegativeInt, toolCalls:NonNegativeInt,
  toolErrors:NonNegativeInt, unmatchedToolErrors:NonNegativeInt, incomplete:NonNegativeInt,
  knownUsage:NonNegativeInt, knownCost:NonNegativeInt, unknownUsage:NonNegativeInt, unknownCost:NonNegativeInt,
  usd:Schema.NullOr(Schema.Finite), durationMs:Schema.NullOr(NonNegativeInt),
  tokens:Schema.NullOr(Schema.Struct({input:NonNegativeInt,output:NonNegativeInt,reasoning:NonNegativeInt,cacheRead:NonNegativeInt,cacheWrite:NonNegativeInt})),
  partial:Schema.Boolean,
}).annotate({identifier:"Board.NativeMetricTotals"})
export interface NativeMetricTotals extends Schema.Schema.Type<typeof NativeMetricTotals> {}
export const NativeInsightsRead = Schema.Union([
  Schema.Struct({kind:Schema.Literal("unsupported"),coreProjectID:Schema.String}),
  Schema.Struct({
    kind:Schema.Literal("bound"),coreProjectID:Schema.String,projectID:ProjectID,through:Schema.NullOr(NonNegativeInt),
    period:NativeMetricPeriod,timezone:Schema.String,from:Schema.Int,to:Schema.Int,asOf:NonNegativeInt,
    scope:NativeMetricScope,scopeID:Schema.NullOr(Schema.String),membership:Schema.Literals(["current-membership","campaign-acquired"]),
    title:Schema.String,memberCount:NonNegativeInt,attributedWPCount:NonNegativeInt,legacyWPCount:NonNegativeInt,sharedWPCount:NonNegativeInt,
    totals:NativeMetricTotals,unallocatedRootActivity:Schema.NullOr(NativeMetricTotals),
    byModel:Schema.Array(Schema.Struct({seat:Schema.String,provider:Schema.String,model:Schema.String,variant:Schema.NullOr(Schema.String),metrics:NativeMetricTotals})),
    byWP:Schema.Array(Schema.Struct({issueID:IssueID,ref:Schema.String,title:Schema.String,metrics:NativeMetricTotals})),
    delivery:Schema.Struct({acceptedWP:NonNegativeInt,reviewFixes:NonNegativeInt,undatedAcceptances:NonNegativeInt,undatedReviewFixes:NonNegativeInt}),
    coverage:Schema.Struct({invalidMetadata:NonNegativeInt,unavailableAttribution:NonNegativeInt,ambiguousFacts:NonNegativeInt,
      taskExecution:Schema.Literal("unqualified"),relayRetries:Schema.Literal("unqualified"),infrastructureCosts:Schema.Literal("unqualified"),budgetEnforcement:Schema.Literal("unqualified")}),
  }),
]).annotate({identifier:"Board.NativeInsightsRead"})
export type NativeInsightsRead = typeof NativeInsightsRead.Type
