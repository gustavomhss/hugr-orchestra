export * as ActivityMove from "./activity-move"

import { Schema } from "effect"

const token = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_.:-]{1,160}$/))
const bytes = Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0))
const path = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(4096))

export const Ref = Schema.Struct({ id: token, generation: token })
export type Ref = typeof Ref.Type
export const Direction = Schema.Literals(["move", "restore"])
export type Direction = typeof Direction.Type
export const Item = Schema.Struct({
  ...Ref.fields,
  registrationID: token,
  hash: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  bytes,
  state: Schema.Literals(["Original", "Moved", "Restored", "Unknown"]),
})
export type Item = typeof Item.Type
export const Snapshot = Schema.Struct({ items: Schema.Array(Item).check(Schema.isMaxLength(180)), nextCursor: Schema.optionalKey(token) })
export type Snapshot = typeof Snapshot.Type
export const StateRequest = Schema.Struct({ cursor: Schema.optionalKey(token) })
export type StateRequest = typeof StateRequest.Type
export const PreviewRequest = Schema.Struct({ target: Ref, direction: Direction })
export type PreviewRequest = typeof PreviewRequest.Type
export const Preview = Schema.Struct({
  previewID: token,
  item: Item,
  direction: Direction,
  expiresAt: bytes,
  source: path,
  destination: path,
})
export type Preview = typeof Preview.Type
export const ConfirmRequest = Schema.Struct({ previewID: token })
export const Receipt = Schema.Struct({ item: Item, reclaimedBytes: Schema.Literal(0) })
export type Receipt = typeof Receipt.Type

export const decodePreviewRequest = Schema.decodeUnknownOption(PreviewRequest, { onExcessProperty: "error" })
export const decodeStateRequest = Schema.decodeUnknownOption(StateRequest, { onExcessProperty: "error" })
export const decodeConfirmRequest = Schema.decodeUnknownOption(ConfirmRequest, { onExcessProperty: "error" })
export const decodePreview = Schema.decodeUnknownOption(Preview, { onExcessProperty: "error" })
export const decodeSnapshot = Schema.decodeUnknownOption(Snapshot, { onExcessProperty: "error" })
export const decodeReceipt = Schema.decodeUnknownOption(Receipt, { onExcessProperty: "error" })
