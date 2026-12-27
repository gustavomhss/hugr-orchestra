import { Event } from "./event"
import { Schema } from "effect"
import { NonNegativeInt, optional } from "./schema"
import { RelayArm } from "./relay-arm"

export namespace Task {
  const PackageHash=Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));const PackageSHA=Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/));
  export const PackageObserved=Event.define({type:'maestro.task.package_observed',durable:{version:1,aggregate:'sessionID'},schema:{sessionID:Schema.NonEmptyString,projectID:Schema.NonEmptyString,boardProjectID:Schema.NonEmptyString,issueID:Schema.NonEmptyString,executionSessionID:Schema.NonEmptyString,taskID:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,definitionHash:PackageHash,planRevisionID:Schema.NonEmptyString,validationRecordID:Schema.NonEmptyString,reviewReceiptID:Schema.NonEmptyString,candidateEventID:Schema.NonEmptyString,candidateRef:Schema.NonEmptyString,baseSHA:PackageSHA,tree:PackageSHA,sha256:PackageHash,settlement:RelayArm.WorkflowSettlement,runner:Schema.Literal('bun-test-junit-unfiltered-v1'),reportHash:PackageHash,caseInventory:Schema.Array(Schema.Struct({file:Schema.NonEmptyString,name:Schema.NonEmptyString,assertions:NonNegativeInt,blobSHA:PackageSHA})).check(Schema.isMinLength(1),Schema.isMaxLength(4096))}})
  export const WorkflowBound = Event.define({
    type: "maestro.task.workflow_bound",
    durable: { version: 1, aggregate: "executionSessionID" },
    schema: {
      executionSessionID: RelayArm.WorkflowBinding.fields.executionSessionID,
      authorityMessageID: RelayArm.WorkflowSettlement.fields.assistantMessageID,
      authorityCallID: Schema.NonEmptyString,
      token: RelayArm.Token,
      binding: RelayArm.WorkflowBinding,
    },
  })
  export type WorkflowBound = typeof WorkflowBound.Type
  /** Board-origin binding uses actual Board dispatch and native reservation, never a fictional Task call. */
  export const WorkflowBoundV2=Event.define({
    type:WorkflowBound.type,durable:{version:2,aggregate:"executionSessionID"},schema:{
      executionSessionID:WorkflowBound.data.fields.executionSessionID,token:RelayArm.Token,binding:RelayArm.WorkflowBinding,
      origin:Schema.Struct({kind:Schema.Literal("board-native"),boardProjectID:Schema.NonEmptyString,issueID:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,authorizationID:Schema.NonEmptyString,validationRecordID:Schema.NonEmptyString,reservationID:Schema.NonEmptyString,bindEventID:Event.ID,promptID:WorkflowBound.data.fields.authorityMessageID})
    }
  })
  export type WorkflowBoundV2=typeof WorkflowBoundV2.Type
  export const WorkflowBoundV3=Event.define({type:WorkflowBound.type,durable:{version:3,aggregate:'executionSessionID'},schema:{
    executionSessionID:WorkflowBoundV2.data.fields.executionSessionID,token:RelayArm.Token,binding:RelayArm.WorkflowBinding,
    origin:Schema.Struct({...WorkflowBoundV2.data.fields.origin.fields,kind:Schema.Literal('board-native-task'),taskID:Schema.NonEmptyString,definitionHash:Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),taskMandateRevision:NonNegativeInt,campaignID:Schema.NullOr(Schema.String)})
  }})
  export type WorkflowBoundV3=typeof WorkflowBoundV3.Type
  export const WorkflowBindingRecord=Schema.Union([WorkflowBound.data,WorkflowBoundV2.data])
  export type WorkflowBindingRecord=typeof WorkflowBindingRecord.Type


  // One workflow settlement that held for a code review before the arm graded it, so it spent no ledger entry. The
  // authorized resume of the Task reads it to continue that step instead of replaying. Durable only, not public.
  export const WorkflowReviewHeld = Event.define({
    type: "maestro.task.workflow_review_held",
    durable: { version: 1, aggregate: "executionSessionID" },
    schema: {
      executionSessionID: RelayArm.WorkflowBinding.fields.executionSessionID,
      token: RelayArm.Token,
      assistantMessageID: RelayArm.WorkflowSettlement.fields.assistantMessageID,
      expected: RelayArm.WorkflowPosition,
    },
  })
  export type WorkflowReviewHeld = typeof WorkflowReviewHeld.Type

  /** A review hold is tied to the host-observed result before grading; a historical v1 hold cannot be upgraded. */
  export const WorkflowReviewHeldV2 = Event.define({
    type: WorkflowReviewHeld.type,
    durable: { version: 2, aggregate: "executionSessionID" },
    schema: {
      ...WorkflowReviewHeld.data.fields,
      candidate: Schema.Struct({
        kind: Schema.Literal("changed"),
        authoritySessionID: Schema.NonEmptyString,
        projectID: Schema.NonEmptyString,
        planRevisionID: Schema.NonEmptyString,
        taskID: Schema.NonEmptyString,
        validationRecordID: Schema.NonEmptyString,
        planReviewID: Schema.NonEmptyString,
        routedMemberID: Schema.NonEmptyString,
        workCardHash: Schema.NonEmptyString,
        reviewPolicyHash: Schema.NonEmptyString,
        rosterHash: Schema.NonEmptyString,
        grantHash: Schema.NonEmptyString,
        base: Schema.NonEmptyString,
        worktree: Schema.NonEmptyString,
        writePaths: Schema.Array(Schema.String),
        tree: Schema.NonEmptyString,
        sha256: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
        changedPaths: Schema.Array(Schema.String),
      }),
    },
  })
  export type WorkflowReviewHeldV2 = typeof WorkflowReviewHeldV2.Type

  // A code review that did not approve graded the held reply `assistantMessageID` on the authorized resume, leaving the
  // step at `expected`. The newest such record of a step names the review whose findings ride every later attempt of it
  // until a new review decides. Durable only, not public.
  export const WorkflowReviewFindings = Event.define({
    type: "maestro.task.workflow_review_findings",
    durable: { version: 1, aggregate: "executionSessionID" },
    schema: {
      executionSessionID: RelayArm.WorkflowBinding.fields.executionSessionID,
      token: RelayArm.Token,
      reviewID: Schema.NonEmptyString,
      assistantMessageID: RelayArm.WorkflowSettlement.fields.assistantMessageID,
      expected: RelayArm.WorkflowPosition,
    },
  })
  export type WorkflowReviewFindings = typeof WorkflowReviewFindings.Type
  // A workflow arm moved from an execution Session that never ran a provider turn (`from`, whose own WorkflowBound
  // record stays and which never takes the arm again) to the child that took it (`executionSessionID`). The authority
  // fields name the Task call that moved it. A move that stopped before its record (a crash) is recorded later by
  // another call, named in `recoveredBy` instead, since the moving call is no longer known. Durable only, not public.
  export const WorkflowRebound = Event.define({
    type: "maestro.task.workflow_rebound",
    durable: { version: 1, aggregate: "executionSessionID" },
    schema: {
      executionSessionID: RelayArm.WorkflowBinding.fields.executionSessionID,
      from: RelayArm.WorkflowBinding.fields.executionSessionID,
      token: RelayArm.Token,
      authorityMessageID: Schema.optional(RelayArm.WorkflowSettlement.fields.assistantMessageID),
      authorityCallID: Schema.optional(Schema.NonEmptyString),
      recoveredBy: Schema.optional(
        Schema.Struct({
          authorityMessageID: RelayArm.WorkflowSettlement.fields.assistantMessageID,
          authorityCallID: Schema.NonEmptyString,
        }),
      ),
    },
  })
  export type WorkflowRebound = typeof WorkflowRebound.Type

  // F2.11: the logical work item an execution Session carries. `taskId` is never a Session ID; the event ID is
  // derived from the execution Session, so one Session binds at most one logical task.
  export const Bound = Event.define({
    type: "maestro.task.bound",
    durable: { version: 1, aggregate: "executionSessionID" },
    schema: {
      taskId: Schema.NonEmptyString,
      projectID: Schema.NonEmptyString,
      memberID: Schema.NonEmptyString,
      executionSessionID: Schema.NonEmptyString,
      authoritySessionID: Schema.NonEmptyString,
      source: Schema.Literals(["host", "user", "dispatch", "governed"]),
    },
  })
  export type Bound = typeof Bound.Type

  // What a Task call added to the prompt it admits into its child (`promptID`), recorded before the prompt so every
  // exact retry admits the same text: the dispatch call that resumed the child (`resumeRef`, the earlier runtime's resume marker) and a
  // native Atlas seat's resume admission (the earlier runtime's admission part metadata). The event ID is derived from the child and the
  // prompt, so one prompt records at most one. Durable only, not public.
  export const ResumeAdmitted = Event.define({
    type: "maestro.task.resume_admitted",
    durable: { version: 1, aggregate: "executionSessionID" },
    schema: {
      executionSessionID: Schema.NonEmptyString,
      promptID: Schema.NonEmptyString,
      resumeRef: optional(Schema.NonEmptyString),
      atlasResume: optional(
        Schema.Struct({
          schema: Schema.Literal("atlas-resume-admission-v1"),
          key: Schema.Struct({
            projectID: Schema.String,
            memoryOwner: Schema.String,
            logicalResumeID: Schema.String,
            kind: Schema.Literals(["task", "pr"]),
            id: Schema.String,
          }),
          residency: Schema.Literal("admitted"),
          verdict: Schema.Struct({
            ok: Schema.Boolean,
            ref: optional(Schema.Unknown),
            refusal: optional(Schema.String),
          }),
          text: Schema.String,
        }),
      ),
    },
  })
  export type ResumeAdmitted = typeof ResumeAdmitted.Type
}

export namespace Integration {
  export const Recorded = Event.define({
    type: "maestro.integration.recorded",
    durable: {version:1,aggregate:"sessionID"},
    schema:{
      sessionID:Schema.NonEmptyString,
      projectID:Schema.NonEmptyString,
      boardProjectID:Schema.NonEmptyString,
      issueID:Schema.NonEmptyString,
      mandateID:Schema.NonEmptyString,
      planRevisionID:Schema.NonEmptyString,
      validationRecordID:Schema.NonEmptyString,
      backendSessionID:Schema.NonEmptyString,
      integratorSessionID:Schema.NonEmptyString,
      dispatchEventID:Schema.NonEmptyString,
      promptID:Schema.NonEmptyString,
      replyID:Schema.NonEmptyString,
      reportHash:Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
      holdID:Schema.NonEmptyString,
      codeReviewID:Schema.NonEmptyString,
      candidateRef:Schema.NonEmptyString,
      base:Schema.NonEmptyString,
      tree:Schema.NonEmptyString,
      sha256:Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
      worktree:Schema.NonEmptyString,
      artifactRef:Schema.NonEmptyString,
      ledgerAnchor:Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
      ledgerSeq:NonNegativeInt,
      acceptance:Schema.Literal("local-immutable-tree-v1"),
      closureAuthority:Schema.Literals(["maestro","owner"]),
    },
  })
  export type Recorded=typeof Recorded.Type
}
