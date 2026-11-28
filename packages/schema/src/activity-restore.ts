export * as ActivityRestore from "./activity-restore"

import { Schema } from "effect"
import { ActivityApply } from "./activity-apply"
import { NonNegativeInt } from "./schema"

export const maxResults = ActivityApply.maxResults
export const Request = ActivityApply.Request
export type Request = typeof Request.Type
export const Confirm = ActivityApply.Confirm
export type Confirm = typeof Confirm.Type

const location = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(4096))
const binding = { ...Request.fields, source: location, destination: location }
export const Preview = Schema.Struct({
  ...binding,
  previewID: Confirm.fields.previewID,
  expiresAt: NonNegativeInt,
  action: Schema.Literal("restore-quarantine"),
})
export type Preview = typeof Preview.Type

export const Row = Schema.Struct({ ...binding, outcome: Schema.Literals(["Out", "Occupied", "Restored", "Unknown"]) })
export type Row = typeof Row.Type
export const Receipt = Schema.Struct({
  ...Request.fields,
  previewID: Confirm.fields.previewID,
  outcome: Schema.Literals(["Restored", "Unknown", "Refused"]),
})
export type Receipt = typeof Receipt.Type
export type Attempt = Receipt | "unconfirmed"
export const State = Schema.Struct({
  rows: Schema.Array(Row).check(Schema.isMaxLength(maxResults)),
  partial: Schema.Boolean,
})
export type State = typeof State.Type

const strict = { onExcessProperty: "error" } as const
export const decodeRequest = ActivityApply.decodeRequest
export const decodeConfirm = ActivityApply.decodeConfirm
export const decodePreview = Schema.decodeUnknownOption(Preview, strict)
export const decodeReceipt = Schema.decodeUnknownOption(Receipt, strict)
export const decodeState = Schema.decodeUnknownOption(State, strict)
