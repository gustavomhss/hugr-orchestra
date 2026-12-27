export * as MaestroEvent from "./maestro-event"

import { Event } from "./event"
import { Schema } from "effect"
import { NonNegativeInt, optional, statics } from "./schema"
import { MaestroContext } from "./maestro-context"
import { Review } from "./maestro-review"
import { RelayArm } from "./relay-arm"
import { UpstreamAttribution } from "./upstream-attribution"
import { Model } from "./model"
import {BoardTaskPlacement} from "./board-task-placement"
import {NativeWPAcceptancePin} from "./board"

export { Review }

export namespace Approval {
  export const Presented = Event.define({
    type: "maestro.approval.presented",
    durable: { version: 1, aggregate: "sessionID" },
    schema: {
      id: Schema.String,
      sessionID: Schema.String,
      assistantMessageID: Schema.String,
      callID: Schema.String,
      planRevisionID: Schema.String,
      validationRecordID: Schema.String,
      projectID: Schema.String,
      memberID: Schema.String,
      revisionHash: Schema.String,
      validationHash: Schema.String,
      contextHash: Schema.String,
      policyHash: Schema.String,
      taskHash: Schema.String,
      intent: Schema.Struct({
        subagentType: Schema.String,
        prompt: Schema.String,
        model: Schema.optional(Schema.String),
        taskID: Schema.optional(Schema.String),
      }),
      methodVersion: Schema.String,
      plan: Schema.String,
      provenance: Schema.String,
      assumptions: Schema.Array(Schema.String),
      validationLedger: Schema.String,
      contextState: Schema.Literal("CURRENT"),
    },
  })
  export type Presented = typeof Presented.Type

  export const Decided = Event.define({
    type: "maestro.approval.decided",
    durable: { version: 1, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.String,
      projectID: Schema.String,
      memberID: Schema.String,
      presentationID: Schema.String,
      presentationMessageID: Schema.String,
      approvalMessageID: Schema.String,
      planRevisionID: Schema.String,
      validationRecordID: Schema.String,
      revisionHash: Schema.String,
      validationHash: Schema.String,
      contextHash: Schema.String,
      policyHash: Schema.String,
      taskHash: Schema.String,
      methodVersion: Schema.String,
      outcome: Schema.Literals(["APPROVED", "DECLINED"]),
      decisionTime: NonNegativeInt,
    },
  })
  export type Decided = typeof Decided.Type

  export const Consumed = Event.define({
    type: "maestro.approval.consumed",
    durable: { version: 1, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.String,
      presentationID: Schema.String,
      approvalMessageID: Schema.String,
      taskHash: Schema.String,
      callID: Schema.String,
    },
  })
  export type Consumed = typeof Consumed.Type

  export const Reserved = Event.define({
    type: "maestro.approval.reserved",
    durable: { version: 1, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.String,
      presentationID: Schema.String,
      approvalMessageID: Schema.String,
      projectID: Schema.String,
      memberID: Schema.String,
      planRevisionID: Schema.String,
      validationRecordID: Schema.String,
      revisionHash: Schema.String,
      validationHash: Schema.String,
      contextHash: Schema.String,
      policyHash: Schema.String,
      taskHash: Schema.String,
      callID: Schema.String,
      childSessionID: Schema.String,
      parentSessionID: Schema.String,
      agent: Schema.String,
    },
  })
  export type Reserved = typeof Reserved.Type

  export const ReservedV2 = Event.define({
    type: "maestro.approval.reserved",
    durable: { version: 2, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.String,
      presentationID: Schema.String,
      approvalMessageID: Schema.String,
      projectID: Schema.String,
      memberID: Schema.String,
      planRevisionID: Schema.String,
      validationRecordID: Schema.String,
      revisionHash: Schema.String,
      validationHash: Schema.String,
      contextHash: Schema.String,
      policyHash: Schema.String,
      taskHash: Schema.String,
      callID: Schema.String,
      childSessionID: Schema.String,
      parentSessionID: Schema.String,
      agent: Schema.String,
      permission: Schema.Array(
        Schema.Struct({
          permission: Schema.String,
          pattern: Schema.String,
          action: Schema.Literals(["allow", "deny", "ask"]),
        }),
      ),
    },
  })
  export type ReservedV2 = typeof ReservedV2.Type

  export const ConsumedV2 = Event.define({
    type: "maestro.approval.consumed",
    durable: { version: 2, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.String,
      presentationID: Schema.String,
      approvalMessageID: Schema.String,
      taskHash: Schema.String,
      callID: Schema.String,
      childSessionID: Schema.String,
    },
  })
  export type ConsumedV2 = typeof ConsumedV2.Type
}

export namespace Admission {
  const KnownFact = Schema.Struct({
    text: Schema.String,
    source: Schema.Literals(["stakeholder", "orientation"]),
  })
  const Proposal = Schema.Struct({
    text: Schema.String,
    source: Schema.Literal("maestro"),
  })
  const Assessment = Schema.Struct({
    kind: Schema.Literals(["orient", "work"]),
    goal: Schema.optional(Schema.String),
    known: Schema.Array(KnownFact),
    proposals: Schema.Array(Proposal),
    unknowns: Schema.Array(Schema.String),
    uncertainty: Schema.String,
    activeWorkEffect: Schema.Literals(["none", "new-scope-or-revision"]),
    reason: Schema.String,
  })

  export const Decided = Event.define({
    type: "maestro.admission.decided",
    durable: { version: 1, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.String,
      messageID: Schema.String,
      methodVersion: Schema.String,
      outcome: Schema.Literals(["ORIENT", "CLARIFY", "READY_TO_DRAFT"]),
      reason: Schema.optional(
        Schema.Literals(["invalid-assessment", "missing-usable-goal", "material-blocker", "active-work-conflict"]),
      ),
      assessment: Schema.optional(Assessment),
    },
  })
  export type Decided = typeof Decided.Type

  export const BoardDecided=Event.define({type:'maestro.admission.board_decided',durable:{version:1,aggregate:'sessionID'},schema:{...Decided.data.fields,boardProjectID:Schema.NonEmptyString,issueID:Schema.NonEmptyString,captureActivityID:Schema.NonEmptyString,dispatchEventID:Schema.NonEmptyString,replyID:Schema.NonEmptyString,intentionHash:Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/))}})
  export type BoardDecided=typeof BoardDecided.Type
  export const BoardRequested=Event.define({type:'maestro.admission.board_requested',durable:{version:1,aggregate:'sessionID'},schema:{sessionID:Schema.NonEmptyString,messageID:Schema.NonEmptyString,dispatchEventID:Schema.NonEmptyString,boardProjectID:Schema.NonEmptyString,issueID:Schema.NonEmptyString,captureActivityID:Schema.NonEmptyString,intentionHash:Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),model:Model.Ref,prompt:Schema.NonEmptyString}})
  export type BoardRequested=typeof BoardRequested.Type

}

export namespace PlanRevision {
  // The upstream-owned RecordedV3 producer spreads these fields. Keep legacy durable versions byte-compatible.
  export const WorkflowFields = { workflowBinding: optional(RelayArm.WorkflowDefinition) }

  const Field = Schema.Struct({
    value: Schema.String,
    source: Schema.Literals(["stakeholder", "maestro", "orientation"]),
  })

  export const Recorded = Event.define({
    type: "maestro.plan_revision.recorded",
    durable: { version: 1, aggregate: "sessionID" },
    schema: {
      id: Schema.String,
      sessionID: Schema.String,
      admissionMessageID: Schema.String,
      methodVersion: Schema.String,
      revision: Schema.Literal("v1"),
      goal: Field,
      acceptance: Schema.Array(Field),
      scope: Schema.Array(Field),
      constraints: Schema.Array(Field),
      reviewRequirement: Field,
      contextRequirement: Schema.Literal("PENDING"),
      assumptions: Schema.Array(Field),
      risks: Schema.Array(Field),
      status: Schema.Literal("PROPOSED"),
      revisionHash: Schema.String,
      createdAt: NonNegativeInt,
    },
  })
  export type Recorded = typeof Recorded.Type

  export const RecordedV2 = Event.define({
    type: Recorded.type,
    durable: { version: 2, aggregate: "sessionID" },
    schema: {
      ...Recorded.data.fields,
      revision: Schema.Literal("v2"),
      grounding: MaestroContext.Grounding,
    },
  })
  export type RecordedV2 = typeof RecordedV2.Type

  const FieldV3 = Schema.Struct({
    value: Schema.String,
    source: Schema.Literals(["stakeholder", "maestro", "orientation", "upstream"]),
  })

  const RecordedV3Data = Schema.Struct({
    ...Recorded.data.fields,
    ...WorkflowFields,
    revision: Schema.Literal("v3"),
    goal: FieldV3,
    acceptance: Schema.Array(FieldV3),
    scope: Schema.Array(FieldV3),
    constraints: Schema.Array(FieldV3),
    reviewRequirement: FieldV3,
    assumptions: Schema.Array(FieldV3),
    risks: Schema.Array(FieldV3),
    // Let explicit undefined reach the named missing check; optional still omits it when encoding.
    upstreamAttribution: optional(Schema.UndefinedOr(UpstreamAttribution.Any)),
    grounding: optional(MaestroContext.Grounding),
  }).check(
    Schema.makeFilter((data) =>
      data.upstreamAttribution === undefined &&
      [
        data.goal,
        data.reviewRequirement,
        ...data.acceptance,
        ...data.scope,
        ...data.constraints,
        ...data.assumptions,
        ...data.risks,
      ].some((field) => field.source === "upstream")
        ? { path: ["upstreamAttribution"], issue: "UPSTREAM_ATTRIBUTION_MISSING" }
        : undefined,
    ),
  )

  // Event.define accepts fields only. Embed the checked data schema itself so envelope decoding shares its checks.
  export const RecordedV3 = Schema.Struct({ ...Recorded.fields, data: RecordedV3Data })
    .annotate({ identifier: Recorded.type })
    .pipe(
      statics(() => ({
        type: Recorded.type,
        durable: { version: 3, aggregate: "sessionID" },
        data: RecordedV3Data,
      })),
    ) satisfies Event.Definition<typeof Recorded.type, typeof RecordedV3Data>
  export type RecordedV3 = typeof RecordedV3.Type

  // Reserved Board-native planning authors use the opaque admissionMessageID field for the exact private BoardDecided event receipt; historical unreserved authors retain direct admission message IDs.
  export const RecordedV4 = Event.define({
    type: Recorded.type,
    durable: { version: 4, aggregate: "sessionID" },
    schema: {
      ...RecordedV3Data.fields,
      revision: Schema.Literal("v4"),
      upstreamAttribution: UpstreamAttribution.BoardNative,
      workflowBinding: RelayArm.WorkflowDefinition,
      taskWorkflowBindings:optional(Schema.Array(Schema.Struct({taskID:Schema.NonEmptyString,definition:RelayArm.WorkflowDefinition})).check(Schema.isMinLength(1),Schema.isMaxLength(256))),
      wpAcceptancePin:optional(NativeWPAcceptancePin),
    },
  })
  export type RecordedV4 = typeof RecordedV4.Type
}

export namespace Context {
  export const Recorded = Event.define({
    type: "maestro.context.recorded",
    durable: { version: 1, aggregate: "sessionID" },
    schema: {
      id: Schema.String,
      sessionID: Schema.String,
      planRevisionID: Schema.String,
      projectID: Schema.String,
      directory: Schema.String,
      mode: Schema.Literals(["GROUNDED", "UNGROUNDED"]),
      branch: Schema.String,
      headSHA: Schema.String,
      changedPaths: Schema.Array(Schema.String),
      currentEvidenceIdentityHash: Schema.String,
      contextHash: Schema.String,
      status: Schema.Literal("CURRENT"),
      createdAt: NonNegativeInt,
    },
  })
  export type Recorded = typeof Recorded.Type

  export const RecordedV2 = Event.define({
    type: Recorded.type,
    durable: { version: 2, aggregate: "sessionID" },
    schema: {
      ...Recorded.data.fields,
      mode: Schema.Literal("GROUNDED"),
      planRevisionHash: Schema.NonEmptyString,
      sourceIdentityHash: Schema.NonEmptyString,
      toolPlan: MaestroContext.ToolPlan,
      skills: Schema.Array(MaestroContext.LoadedSkill).check(Schema.isMinLength(1)),
    },
  })
  export type RecordedV2 = typeof RecordedV2.Type
}

export namespace Clarification {
  export const Decided = Event.define({
    type: "maestro.clarification.decided",
    durable: { version: 1, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.String,
      projectID: Schema.String,
      mode: Schema.Literal("maestro"),
      predecessorID: Schema.String,
      methodVersion: Schema.String,
      decision: Schema.String,
      question: Schema.String,
    },
  })
  export type Decided = typeof Decided.Type
}

export namespace Scope {
  export const Decided = Event.define({
    type: "maestro.scope.decided",
    durable: { version: 1, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.String,
      projectID: Schema.String,
      mode: Schema.Literal("maestro"),
      predecessorID: Schema.String,
      methodVersion: Schema.String,
      scopeID: Schema.String,
    },
  })
  export type Decided = typeof Decided.Type
}

export namespace Held {
  export const Entered = Event.define({
    type: "maestro.held.entered",
    durable: { version: 1, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.String,
      projectID: Schema.String,
      mode: Schema.Literal("maestro"),
      predecessorID: Schema.String,
      reason: Schema.String,
    },
  })
  export type Entered = typeof Entered.Type
}

export namespace Validation {
  export const Recorded = Event.define({
    type: "maestro.validation.recorded",
    durable: { version: 1, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.NonEmptyString,
      planRevisionID: Schema.optional(Schema.NonEmptyString),
      contextRecordID: Schema.optional(Schema.NonEmptyString),
      contextHash: Schema.optional(Schema.NonEmptyString),
      projectID: Schema.NonEmptyString,
      workCardID: Schema.NonEmptyString,
      workCard: Schema.NonEmptyString,
      workCardHash: Schema.NonEmptyString,
      routedMemberID: Schema.NonEmptyString,
      rosterHash: Schema.NonEmptyString,
      grantHash: Schema.NonEmptyString,
      reviewPolicyHash: Schema.NonEmptyString,
      actor: Schema.Struct({
        version: Schema.Literal("rfc8785-v1"),
        bytes: Schema.NonEmptyString,
        sha256: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
      }),
      validatorID: Schema.Literal("maestro"),
      validatorVersion: Schema.NonEmptyString,
      checks: Schema.Array(
        Schema.Struct({
          id: Schema.NonEmptyString,
          status: Schema.Literals(["PASS", "FAIL", "HOLD"]),
          detail: Schema.NonEmptyString,
        }),
      ).check(Schema.isMinLength(1)),
      outcome: Schema.Literals(["VALID", "INVALID", "HOLD"]),
    },
  })
  export type Recorded = typeof Recorded.Type

  export const RecordedV2 = Event.define({
    type: "maestro.validation.recorded",
    durable: { version: 2, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.NonEmptyString,
      planRevisionID: Schema.NonEmptyString,
      contextRecordID: Schema.NonEmptyString,
      contextHash: Schema.NonEmptyString,
      projectID: Schema.NonEmptyString,
      workCardID: Schema.NonEmptyString,
      workCard: Schema.NonEmptyString,
      workCardHash: Schema.NonEmptyString,
      routedMemberID: Schema.NonEmptyString,
      rosterHash: Schema.NonEmptyString,
      grantHash: Schema.NonEmptyString,
      reviewPolicyHash: Schema.NonEmptyString,
      actor: Schema.Struct({
        version: Schema.Literal("rfc8785-v1"),
        bytes: Schema.NonEmptyString,
        sha256: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
      }),
      validatorID: Schema.Literal("maestro"),
      validatorVersion: Schema.NonEmptyString,
      checks: Schema.Array(
        Schema.Struct({
          id: Schema.NonEmptyString,
          status: Schema.Literals(["PASS", "FAIL", "HOLD"]),
          detail: Schema.NonEmptyString,
        }),
      ).check(Schema.isMinLength(1)),
      outcome: Schema.Literals(["VALID", "INVALID", "HOLD"]),
    },
  })
  export type RecordedV2 = typeof RecordedV2.Type

  export const RecordedV3 = Event.define({
    type: "maestro.validation.recorded",
    durable: { version: 3, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.NonEmptyString,
      planRevisionID: Schema.NonEmptyString,
      contextRecordID: Schema.NonEmptyString,
      contextHash: Schema.NonEmptyString,
      reviewBaseSHA: Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/)),
      projectID: Schema.NonEmptyString,
      workCardID: Schema.NonEmptyString,
      workCard: Schema.NonEmptyString,
      workCardHash: Schema.NonEmptyString,
      routedMemberID: Schema.NonEmptyString,
      rosterHash: Schema.NonEmptyString,
      grantHash: Schema.NonEmptyString,
      reviewPolicyHash: Schema.NonEmptyString,
      actor: Schema.Struct({
        version: Schema.Literal("rfc8785-v1"),
        bytes: Schema.NonEmptyString,
        sha256: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
      }),
      validatorID: Schema.Literal("maestro"),
      validatorVersion: Schema.NonEmptyString,
      checks: Schema.Array(
        Schema.Struct({
          id: Schema.NonEmptyString,
          status: Schema.Literals(["PASS", "FAIL", "HOLD"]),
          detail: Schema.NonEmptyString,
        }),
      ).check(Schema.isMinLength(1)),
      outcome: Schema.Literals(["VALID", "INVALID", "HOLD"]),
    },
  })
  export type RecordedV3 = typeof RecordedV3.Type
}

const BoardTaskOrigin=Schema.Struct({
  boardProjectID:Schema.NonEmptyString,issueID:Schema.NonEmptyString,planRevisionID:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,
  taskID:Schema.NonEmptyString,definitionHash:Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),validationRef:Schema.NonEmptyString,reviewRef:Schema.NonEmptyString,taskMandateRevision:NonNegativeInt,campaignID:Schema.NullOr(Schema.String),placement:optional(BoardTaskPlacement.Origin),
})
export namespace Authorization {
  export const Granted = Event.define({
    type: "maestro.authorization.granted",
    durable: { version: 1, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.NonEmptyString,
      projectID: Schema.NonEmptyString,
      approvalMessageID: Schema.NonEmptyString,
      validationRecordID: Schema.NonEmptyString,
      workCardHash: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
      routedMemberID: Schema.NonEmptyString,
      rosterHash: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
      grantHash: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
      reviewPolicyHash: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
      actor: Schema.Struct({
        version: Schema.Literal("rfc8785-v1"),
        bytes: Schema.NonEmptyString,
        sha256: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
      }),
      reviewerID: Schema.Literal("lucy"),
      taskIntentHash: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
      methodVersion: Schema.NonEmptyString,
    },
  })
  export type Granted = typeof Granted.Type
  const {approvalMessageID:_,...commonGrantFields}=Granted.data.fields
  export const GrantedV2=Event.define({type:Granted.type,durable:{version:2,aggregate:'sessionID'},schema:{
    ...commonGrantFields,methodVersion:Schema.Literal('board-task-delegation-v1'),boardOrigin:BoardTaskOrigin,
    authority:Schema.Struct({kind:Schema.Literal('campaign-acquisition'),scopeEventID:Schema.NonEmptyString,campaignID:Schema.NonEmptyString})
  }})
  export type GrantedV2=typeof GrantedV2.Type
}

export namespace Dispatch {
  export const Reserved = Event.define({
    type: "maestro.dispatch.reserved",
    durable: { version: 1, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.NonEmptyString,
      authorizationID: Schema.NonEmptyString,
      childSessionID: Schema.NonEmptyString,
      projectID: Schema.NonEmptyString,
      routedMemberID: Schema.NonEmptyString,
      taskIntentHash: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
    },
  })
  export type Reserved = typeof Reserved.Type

  export const ReservedV2 = Event.define({
    type: "maestro.dispatch.reserved",
    durable: { version: 2, aggregate: "sessionID" },
    schema: {
      sessionID: Schema.NonEmptyString,
      authorizationID: Schema.NonEmptyString,
      childSessionID: Schema.NonEmptyString,
      projectID: Schema.NonEmptyString,
      routedMemberID: Schema.NonEmptyString,
      taskIntentHash: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
      permission: Schema.Array(
        Schema.Struct({
          permission: Schema.String,
          pattern: Schema.String,
          action: Schema.Literals(["allow", "deny", "ask"]),
        }),
      ),
    },
  })
  export type ReservedV2 = typeof ReservedV2.Type
  export const ReservedV3 = Event.define({
    type: ReservedV2.type,
    durable:{version:3,aggregate:"sessionID"},
    schema:{...ReservedV2.data.fields,boardOrigin:Schema.Struct({
      boardProjectID:Schema.NonEmptyString,issueID:Schema.NonEmptyString,planRevisionID:Schema.NonEmptyString,mandateID:Schema.NonEmptyString,
    })}
  })
  export type ReservedV3 = typeof ReservedV3.Type
  export const ReservedV4=Event.define({
    type:ReservedV2.type,durable:{version:4,aggregate:'sessionID'},
    schema:{...ReservedV2.data.fields,boardOrigin:BoardTaskOrigin}
  })
  export type ReservedV4=typeof ReservedV4.Type
}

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

export namespace WorkResult {
  // Shared transitional contract: host verification and Maestro acceptance remain independent facts.
  export const Decided = Event.define({
    type: "maestro.work_result.decided",
    durable: { version: 1, aggregate: "authoritySessionID" },
    schema: {
      projectID: Schema.NonEmptyString,
      memberID: Schema.Literal("backend"),
      taskId: Schema.NonEmptyString,
      authoritySessionID: Schema.NonEmptyString,
      executionSessionID: Schema.NonEmptyString,
      resultRef: Schema.Struct({
        parentSessionID: Schema.NonEmptyString,
        messageID: Schema.NonEmptyString,
        partID: Schema.NonEmptyString,
        callID: Schema.NonEmptyString,
      }),
      workResultHash: Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
      decision: Schema.Literals(["accepted", "rejected"]),
      verificationState: Schema.Literals(["not-host-verified", "host-verified", "host-failed", "host-incomplete"]),
      terminalReason: Schema.Literals(["ended", "blocked", "failed", "interrupted"]),
      reason: optional(Schema.String),
    },
  })
  export type Decided = typeof Decided.Type
}

export const Definitions = Event.inventory(
  Approval.Presented,
  Approval.Decided,
  Approval.Consumed,
  Approval.Reserved,
  Approval.ReservedV2,
  Approval.ConsumedV2,
  Admission.Decided,
  PlanRevision.Recorded,
  PlanRevision.RecordedV2,
  PlanRevision.RecordedV3,
  Context.Recorded,
  Context.RecordedV2,
  Clarification.Decided,
  Scope.Decided,
  Held.Entered,
  Validation.Recorded,
  Validation.RecordedV2,
  Validation.RecordedV3,
  Review.Received,
  Review.ReceivedV2,
  Authorization.Granted,
  Dispatch.Reserved,
  Dispatch.ReservedV2,
  Task.Bound,
  Task.WorkflowBound,
  WorkResult.Decided,
)

/** A host-verified local immutable artifact, not a remote merge or production release. */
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

/** Maestro events stored and replayed by the host but never part of the public event surface. */
export const DurableOnlyDefinitions = Event.inventory(
  Admission.BoardRequested,
  Admission.BoardDecided,
  Integration.Recorded,
  PlanRevision.RecordedV4,
  Dispatch.ReservedV3,
  Dispatch.ReservedV4,
  Authorization.GrantedV2,
  Task.WorkflowBoundV2,
  Task.WorkflowBoundV3,
  Task.PackageObserved,
  Review.BoardOriginRecorded,
  Review.TaskReceived,
  Review.BoardSessionReserved,
  Review.BoardTurnAuthorized,
  Task.WorkflowReviewHeld,
  Task.WorkflowReviewHeldV2,
  Task.WorkflowRebound,
  Task.WorkflowReviewFindings,
  Task.ResumeAdmitted,
)
