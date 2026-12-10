export * as ModelExecution from "./model-execution"

import { Schema } from "effect"
import { Model } from "./model"
import { Agent } from "./agent"
import { Provider } from "./provider"
import { Session } from "./session"
import { optional } from "./schema"

export const Reason = Schema.Literals([
  "model-missing",
  "model-disabled",
  "connection-unavailable",
  "model-denied",
  "unsupported-api",
  "invalid-options",
  "variant-unavailable",
  "host-unregistered",
  "host-unavailable",
  "host-model-unsupported",
  "host-options-unsupported",
]).annotate({ identifier: "ModelExecution.Reason" })
export type Reason = typeof Reason.Type

const Ready = Schema.Struct({ status: Schema.Literal("ready") })
const NonReady = Schema.Struct({ status: Schema.Literals(["unsupported", "unavailable"]), reason: Reason })
export const Decision = Schema.Union([Ready, NonReady]).annotate({ identifier: "ModelExecution.Decision" })
export type Decision = typeof Decision.Type

export const Input = Schema.Struct({
  context: Schema.Union([
    Schema.Struct({ type: Schema.Literal("session"), sessionID: Session.ID, agentID: Schema.String.pipe(optional) }),
    Schema.Struct({
      type: Schema.Literal("draft"),
      agentID: Schema.String.pipe(optional),
      parentID: Session.ID.pipe(optional),
    }),
  ]),
  model: Model.Ref.pipe(optional),
  command: Schema.String.pipe(optional),
}).annotate({ identifier: "ModelExecution.Input" })
export interface Input extends Schema.Schema.Type<typeof Input> {}

export const Entry = Schema.Union([
  Schema.Struct({ ...Ready.fields, model: Model.Info, engine: Schema.String }),
  Schema.Struct({ ...NonReady.fields, model: Model.Info, engine: Schema.String }),
]).annotate({ identifier: "ModelExecution.Entry" })
export type Entry = typeof Entry.Type

export const Selection = Schema.Union([
  Schema.Struct({ ...Ready.fields, ref: Model.Ref, engine: Schema.String }),
  Schema.Struct({ ...NonReady.fields, ref: Model.Ref, engine: Schema.String }),
]).annotate({ identifier: "ModelExecution.Selection" })
export type Selection = typeof Selection.Type

export const Response = Schema.Struct({ models: Schema.Array(Entry), selection: Selection.pipe(optional) }).annotate({
  identifier: "ModelExecution.Response",
})
export interface Response extends Schema.Schema.Type<typeof Response> {}

/** Safe observations from the registered execution host, not a model readiness or entitlement claim. */
export const HostAccountObservation = Schema.Struct({
  installation: Schema.Literals(["installed", "uninstalled", "unknown"]),
  authentication: Schema.Literals(["signed-in", "signed-out", "unknown", "not-applicable"]),
}).annotate({ identifier: "ExecutionHost.AccountObservation" })
export type HostAccountObservation = typeof HostAccountObservation.Type

export const HostLoginSupport = Schema.Literals(["supported", "unsupported", "unknown"])
export type HostLoginSupport = typeof HostLoginSupport.Type

export const HostStatus = Schema.Union([
  Schema.Struct({ id: Agent.EngineID, registration: Schema.Literal("unregistered") }),
  Schema.Struct({
    id: Agent.EngineID,
    registration: Schema.Literal("registered"),
    providerID: Provider.ID.pipe(optional),
    qualification: Schema.Literals(["qualified", "unqualified"]),
    account: HostAccountObservation,
    login: HostLoginSupport,
  }),
]).annotate({ identifier: "ExecutionHost.Status" })
export type HostStatus = typeof HostStatus.Type

/** Null is a legacy registry without enumeration; an empty array means there are no registered hosts. */
export const HostStatusList = Schema.NullOr(Schema.Array(HostStatus)).annotate({ identifier: "ExecutionHost.StatusList" })

/** Opaque native-attempt correlation. It identifies no account, token, or credential. */
export const HostLoginAttemptID = Schema.String.check(
  Schema.isPattern(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
).annotate({ identifier: "ExecutionHost.LoginAttemptID" })
export type HostLoginAttemptID = typeof HostLoginAttemptID.Type

export const HostLoginAttemptStatus = Schema.Literals(["pending", "completed", "failed", "cancelled", "expired"])
export type HostLoginAttemptStatus = typeof HostLoginAttemptStatus.Type

/** Official adapter-owned authorization; no provider tokens or credential source are returned.
 * Browser-only producers now supply an attempt ID; older readers and browser-code remain compatible.
 */
export const HostLoginStart = Schema.Struct({
  kind: Schema.Literals(["browser-code", "browser-only"]),
  url: Schema.String,
  attemptID: HostLoginAttemptID.pipe(optional),
}).annotate({ identifier: "ExecutionHost.LoginStart" })
export type HostLoginStart = typeof HostLoginStart.Type
