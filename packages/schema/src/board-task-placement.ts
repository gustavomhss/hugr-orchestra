export * as BoardTaskPlacement from "./board-task-placement"
import {Schema} from "effect"
import {AbsolutePath} from "./schema"

export const Request=Schema.Struct({sourceDirectory:AbsolutePath,directory:AbsolutePath,commonDirectory:AbsolutePath,baseSHA:Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/))})
export interface Request extends Schema.Schema.Type<typeof Request>{}
export const Receipt=Schema.Struct({...Request.fields,registrationID:Schema.NonEmptyString,requestEventID:Schema.NonEmptyString,workspaceID:Schema.NullOr(Schema.String)})
export interface Receipt extends Schema.Schema.Type<typeof Receipt>{}
export const Origin=Schema.Struct({...Receipt.fields,placementEventID:Schema.NonEmptyString,placementRevision:Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))})
export interface Origin extends Schema.Schema.Type<typeof Origin>{}
