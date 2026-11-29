export * as SessionRecovery from "./session-recovery"

import { Schema } from "effect"
import { SessionID } from "./session-id"
import { NonNegativeInt, PositiveInt, optional } from "./schema"

export const Outcome = Schema.Literals(["succeeded", "failed", "unknown"]).annotate({ identifier: "SessionRecovery.Outcome" })
export type Outcome = typeof Outcome.Type

export interface Tool extends Schema.Schema.Type<typeof Tool> {}
export const Tool = Schema.Struct({
  callID: Schema.String,
  name: Schema.String,
  executor: Schema.Literals(["orchestra", "host", "provider"]),
  outcome: Outcome,
  source: Schema.Literals(["runtime", "operator"]).pipe(optional),
  evidence: Schema.String.pipe(optional),
}).annotate({ identifier: "SessionRecovery.Tool" })

export interface Attempt extends Schema.Schema.Type<typeof Attempt> {}
export const Attempt = Schema.Struct({
  id: Schema.String,
  phase: Schema.Literals(["preparing", "dispatching", "settled", "held", "resolved"]),
  step: PositiveInt,
  terminal: Schema.Boolean,
  startedAt: NonNegativeInt,
  dispatchedAt: NonNegativeInt.pipe(optional),
  finishedAt: NonNegativeInt.pipe(optional),
  reason: Schema.String.pipe(optional),
  resolution: Schema.Literals(["stop", "summarize"]).pipe(optional),
  note: Schema.String.pipe(optional),
  tools: Schema.Array(Tool),
}).annotate({ identifier: "SessionRecovery.Attempt" })

export interface Status extends Schema.Schema.Type<typeof Status> {}
export const Status = Schema.Struct({
  sessionID: SessionID,
  state: Schema.Literals(["idle", "pending", "running", "held"]),
  wakePending: Schema.Boolean,
  continuation: Schema.Struct({ step: PositiveInt, terminal: Schema.Boolean }).pipe(optional),
  attempt: Attempt.pipe(optional),
  /** Last explicitly reviewed interruption; retained when a later summary or user turn becomes current. */
  review: Attempt.pipe(optional),
}).annotate({ identifier: "SessionRecovery.Status" })

const ReviewText = Schema.NonEmptyString.check(Schema.isMaxLength(4_000), Schema.isPattern(/\S/))
export interface ToolReceipt extends Schema.Schema.Type<typeof ToolReceipt> {}
export const ToolReceipt = Schema.Struct({
  callID: Schema.NonEmptyString.check(Schema.isMaxLength(512)),
  outcome: Outcome,
  evidence: ReviewText,
}).annotate({ identifier: "SessionRecovery.ToolReceipt" })

export interface Reconcile extends Schema.Schema.Type<typeof Reconcile> {}
export const Reconcile = Schema.Struct({
  attemptID: Schema.NonEmptyString.check(Schema.isMaxLength(128)),
  action: Schema.Literals(["stop", "summarize"]),
  note: ReviewText,
  tools: Schema.Array(ToolReceipt).check(Schema.isMaxLength(4_096)),
}).annotate({ identifier: "SessionRecovery.Reconcile" })
