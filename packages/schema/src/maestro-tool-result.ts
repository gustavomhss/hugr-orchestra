export * as MaestroToolResult from "./maestro-tool-result"

import { Schema } from "effect"
import { MaestroEvent } from "./maestro-event"
import { NonNegativeInt, optional } from "./schema"

// Confirmed historical tool outputs. These records describe what a call recorded; they do not grant
// authority or establish the current validity of a plan, context, review, or approval.
export interface PlanContent extends Schema.Schema.Type<typeof PlanContent> {}
export const PlanContent = Schema.Struct({
  goal: Schema.String,
  acceptance: Schema.Array(Schema.String),
  scope: Schema.Array(Schema.String),
  constraints: Schema.Array(Schema.String),
  assumptions: Schema.Array(Schema.String),
  risks: Schema.Array(Schema.String),
}).annotate({ identifier: "MaestroToolResult.PlanContent" })

export interface Catalog extends Schema.Schema.Type<typeof Catalog> {}
export const Catalog = Schema.Struct({
  schema: Schema.Literal("maestro-catalog-result-v1"),
  catalogVersion: Schema.NonEmptyString,
  snapshot: Schema.NonEmptyString,
  projectID: Schema.NonEmptyString,
}).annotate({ identifier: "MaestroToolResult.Catalog" })

export interface Plan extends Schema.Schema.Type<typeof Plan> {}
export const Plan = Schema.Struct({
  schema: Schema.Literal("maestro-plan-result-v1"),
  planRevisionID: Schema.NonEmptyString,
  revisionHash: Schema.NonEmptyString,
  plan: PlanContent,
}).annotate({ identifier: "MaestroToolResult.Plan" })

export interface Context extends Schema.Schema.Type<typeof Context> {}
export const Context = Schema.Struct({
  schema: Schema.Literal("maestro-context-result-v1"),
  contextRecordID: Schema.NonEmptyString,
  contextHash: Schema.NonEmptyString,
  mode: Schema.Literals(["GROUNDED", "UNGROUNDED"]),
  skillCount: NonNegativeInt,
}).annotate({ identifier: "MaestroToolResult.Context" })

export interface Validation extends Schema.Schema.Type<typeof Validation> {}
export const Validation = Schema.Struct({
  schema: Schema.Literal("maestro-validation-result-v1"),
  validationRecordID: Schema.NonEmptyString,
  outcome: Schema.Literals(["VALID", "INVALID", "HOLD"]),
}).annotate({ identifier: "MaestroToolResult.Validation" })

export interface Presentation extends Schema.Schema.Type<typeof Presentation> {}
export const Presentation = Schema.Struct({
  schema: Schema.Literal("maestro-presentation-result-v1"),
  presentationID: Schema.NonEmptyString,
  planRevisionID: Schema.NonEmptyString,
}).annotate({ identifier: "MaestroToolResult.Presentation" })

export interface Authorization extends Schema.Schema.Type<typeof Authorization> {}
export const Authorization = Schema.Struct({
  schema: Schema.Literal("maestro-authorization-result-v1"),
  authorizationID: Schema.NonEmptyString,
}).annotate({ identifier: "MaestroToolResult.Authorization" })

const review = MaestroEvent.Review.ReceivedV2.data.fields
export interface Review extends Schema.Schema.Type<typeof Review> {}
export const Review = Schema.Struct({
  schema: Schema.Literal("maestro-review-result-v1"),
  reviewReceiptID: Schema.NonEmptyString,
  childSessionID: optional(Schema.NonEmptyString),
  verdict: review.verdict,
  findings: review.findings,
  routingDigest: review.routingDigest,
  catalogDigest: review.catalogDigest,
  items: review.items,
}).annotate({ identifier: "MaestroToolResult.Review" })

// Independent report and non-receipt results retain display text in the message, without inventing a verdict.
export interface ReviewText extends Schema.Schema.Type<typeof ReviewText> {}
export const ReviewText = Schema.Struct({
  schema: Schema.Literal("maestro-review-text-v1"),
}).annotate({ identifier: "MaestroToolResult.ReviewText" })

export const ReviewOutput = Schema.Union([Review, ReviewText]).annotate({
  identifier: "MaestroToolResult.ReviewOutput",
})
