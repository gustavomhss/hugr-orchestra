export * as ActivityStopQuery from "./activity-stop-query"

import { Schema } from "effect"
import { NonNegativeInt } from "./schema"

const id = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(160))
const member = Schema.String.check(Schema.isPattern(/^[1-9][0-9]{0,9}:[1-9][0-9]{0,19}$/))
const entryFields = {
  recordID: id,
  treeID: id,
  generation: id,
  members: Schema.Array(member).check(Schema.isMinLength(1), Schema.isMaxLength(1024)),
  executable: Schema.String,
  owner: Schema.String,
  memberNames: Schema.Array(Schema.Struct({ id: member, name: Schema.String })).check(Schema.isMaxLength(1024)),
}
const entry = Schema.Struct(entryFields)
const keptEntry = Schema.Struct({ recordID: id, treeID: id, generation: id,
  members: Schema.Array(member).check(Schema.isMinLength(1), Schema.isMaxLength(1024)),
  reason: Schema.Literals(["filter-miss", "ineligible-state", "inspection-failed", "already-stopped"]),
  executable: Schema.String, owner: Schema.String,
  memberNames: Schema.Array(Schema.Struct({ id: member, name: Schema.String })).check(Schema.isMaxLength(1024)) })

export const PreviewRequest = Schema.Struct({ ownerID: id, instanceID: id, query: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(512)) })
export type PreviewRequest = typeof PreviewRequest.Type

export const Preview = Schema.Struct({
  ownerID: id,
  instanceID: id,
  query: Schema.String,
  selected: Schema.Array(entry).check(Schema.isMinLength(1), Schema.isMaxLength(1024)),
  kept: Schema.Array(keptEntry).check(Schema.isMaxLength(1024)),
  token: Schema.String.check(Schema.isPattern(/^[0-9a-f-]{36}$/)),
  expiresAt: NonNegativeInt,
})
export type Preview = typeof Preview.Type

export const Confirmation = Schema.Struct({
  token: Schema.String.check(Schema.isPattern(/^[0-9a-f-]{36}$/)),
  humanID: id,
  proof: Schema.Unknown,
  selected: Schema.Array(entry).check(Schema.isMinLength(1), Schema.isMaxLength(1024)),
  kept: Schema.Array(keptEntry).check(Schema.isMaxLength(1024)),
})
export type Confirmation = typeof Confirmation.Type

export const Result = Schema.Literals(["submitted", "refused", "outcome-unknown"])
export type Result = typeof Result.Type

export const decodePreviewRequest = Schema.decodeUnknownOption(PreviewRequest, { onExcessProperty: "error" })
export const decodePreview = Schema.decodeUnknownOption(Preview, { onExcessProperty: "error" })
export const decodeConfirmation = Schema.decodeUnknownOption(Confirmation, { onExcessProperty: "error" })
export const decodeResult = Schema.decodeUnknownOption(Result)
