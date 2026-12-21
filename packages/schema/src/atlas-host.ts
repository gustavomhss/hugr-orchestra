import { Schema } from "effect"
import { NonNegativeInt, optional } from "./schema"

const ID = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(4096))
export const AtlasHostPrepareInput = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("context"), scope: ID, member: ID, expectedManifestId: ID }),
  Schema.Struct({ kind: Schema.Literal("ownership"), scope: ID, expectedManifestId: ID }),
  Schema.Struct({
    kind: Schema.Literal("resume"), mode: Schema.Literals(["origin-bound", "current-memory"]),
    member: ID, taskId: ID, expectedManifestId: ID, eventId: optional(ID),
    attempt: optional(NonNegativeInt), previousSessionId: optional(ID),
  }),
]).annotate({ identifier: "Atlas.HostPrepareInput" })
export type AtlasHostPrepareInput = typeof AtlasHostPrepareInput.Type

export const AtlasHostOrigin = Schema.Struct({
  taskId: Schema.NullOr(Schema.String), member: Schema.NullOr(Schema.String),
  attempt: Schema.NullOr(NonNegativeInt), previousSessionId: Schema.NullOr(Schema.String),
  eventId: Schema.NullOr(Schema.String), contentHash: Schema.NullOr(Schema.String),
  contextRefs: Schema.Array(Schema.String),
})
export const AtlasHostPreview = Schema.Struct({
  preparedDigest: ID,
  kind: Schema.Literals(["context", "ownership", "resume"]),
  mode: Schema.NullOr(Schema.Literals(["origin-bound", "current-memory"])),
  target: ID,
  member: Schema.NullOr(Schema.String),
  manifestId: ID,
  memoryManifestId: Schema.NullOr(Schema.String),
  governanceManifestId: ID,
  origin: AtlasHostOrigin,
  prompt: Schema.String,
  files: Schema.Array(Schema.Struct({ path: ID, beforeDigest: Schema.NullOr(Schema.String), afterDigest: ID, content: Schema.String })),
  limitations: Schema.Array(Schema.String),
}).annotate({ identifier: "Atlas.HostPreview" })
export interface AtlasHostPreview extends Schema.Schema.Type<typeof AtlasHostPreview> {}
export const AtlasHostPrepareResult = Schema.Union([
  Schema.Struct({ state: Schema.Literal("prepared"), preview: AtlasHostPreview }),
  Schema.Struct({ state: Schema.Literal("blocked"), reason: ID, details: Schema.Array(Schema.String) }),
]).annotate({ identifier: "Atlas.HostPrepareResult" })
export type AtlasHostPrepareResult = typeof AtlasHostPrepareResult.Type

export const AtlasHostExecuteInput = Schema.Struct({
  operationId: ID, preparedDigest: ID,
  destination: Schema.Literals(["session", "worktree"]),
  start: Schema.Boolean,
  model: optional(Schema.Struct({ providerID: ID, id: ID })),
}).annotate({ identifier: "Atlas.HostExecuteInput" })
export interface AtlasHostExecuteInput extends Schema.Schema.Type<typeof AtlasHostExecuteInput> {}
export const AtlasHostReceipt = Schema.Struct({
  operationId: ID, preparedDigest: ID,
  kind: Schema.Literals(["context", "ownership", "resume"]),
  state: Schema.Literals(["delivered", "materialized", "blocked", "unknown"]),
  sessionId: Schema.NullOr(Schema.String),
  messageId: Schema.NullOr(Schema.String),
  started: Schema.Boolean,
  paths: Schema.Array(Schema.String),
  reason: Schema.NullOr(Schema.String),
  recordedAt: Schema.String,
}).annotate({ identifier: "Atlas.HostReceipt" })
export interface AtlasHostReceipt extends Schema.Schema.Type<typeof AtlasHostReceipt> {}
export const AtlasHostExecuteResult = Schema.Union([
  Schema.Struct({ state: Schema.Literal("ok"), receipt: AtlasHostReceipt, reconciled: Schema.Boolean }),
  Schema.Struct({ state: Schema.Literal("conflict"), reason: ID }),
  Schema.Struct({ state: Schema.Literal("blocked"), reason: ID, details: Schema.Array(Schema.String) }),
]).annotate({ identifier: "Atlas.HostExecuteResult" })
export type AtlasHostExecuteResult = typeof AtlasHostExecuteResult.Type
export const AtlasHostOperationResult = Schema.Union([
  Schema.Struct({ state: Schema.Literal("ok"), request: AtlasHostExecuteInput, preview: AtlasHostPreview, receipt: AtlasHostReceipt }),
  Schema.Struct({ state: Schema.Literal("missing"), operationId: ID }),
  Schema.Struct({ state: Schema.Literal("blocked"), reason: ID, details: Schema.Array(Schema.String) }),
]).annotate({ identifier: "Atlas.HostOperationResult" })
export type AtlasHostOperationResult = typeof AtlasHostOperationResult.Type
export const AtlasHostActivityResult = Schema.Struct({
  state: Schema.Literal("ok"), receipts: Schema.Array(AtlasHostReceipt),
}).annotate({ identifier: "Atlas.HostActivityResult" })
export interface AtlasHostActivityResult extends Schema.Schema.Type<typeof AtlasHostActivityResult> {}
