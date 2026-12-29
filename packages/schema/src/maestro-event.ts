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

import { Task, Integration } from "./maestro-task-event"

export { Review, Task, Integration }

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
