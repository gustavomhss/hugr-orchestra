export * as ActivityAttestation from "./activity-attestation"

import { Schema } from "effect"

const token = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_.:-]{1,160}$/))
const generation = Schema.String.check(Schema.isPattern(/^[1-9][0-9]{0,99}$/))
const objectIdentity = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1024))
const phrase = {
  landed: Schema.Literal("I confirm these commits have landed."),
  regenerable: Schema.Literal("I confirm this named directory can be regenerated."),
  cost: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1200)),
}

export const costPhrase = (cost: string) => `I accept the cost: ${cost}`

export const Binding = Schema.Struct({ targetID: token, generation })
export type Binding = typeof Binding.Type

const TargetBinding = {
  target: Binding,
  objectIdentity,
}

export const LandedCommits = Schema.Struct({
  kind: Schema.Literal("landed-commits"),
  ...TargetBinding,
  commitSHAs: Schema.Array(Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/)))
    .check(Schema.isMinLength(1), Schema.isMaxLength(256)),
  phrase: phrase.landed,
})
export type LandedCommits = typeof LandedCommits.Type

export const RegeneratesDirectory = Schema.Struct({
  kind: Schema.Literal("regenerates-directory"),
  ...TargetBinding,
  directory: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1024)),
  phrase: phrase.regenerable,
})
export type RegeneratesDirectory = typeof RegeneratesDirectory.Type

export const AcceptCost = Schema.Struct({
  kind: Schema.Literal("accept-cost"),
  ...TargetBinding,
  cost: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1024)),
  phrase: phrase.cost,
}).check(Schema.makeFilter((request) => request.phrase === costPhrase(request.cost)
  ? undefined
  : { path: ["phrase"], issue: "phrase must include this exact cost statement" }))
export type AcceptCost = typeof AcceptCost.Type

export const Request = Schema.Union([LandedCommits, RegeneratesDirectory, AcceptCost])
export type Request = typeof Request.Type

const Approval = Schema.Struct({
  actorID: token,
  actorKind: Schema.Literal("human"),
  approvalID: token,
  approvedAt: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  authorizationDigest: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
})
export type Approval = typeof Approval.Type

const AcceptCostReceipt = Schema.Struct({ ...AcceptCost.fields, receiptID: token, ...Approval.fields })
  .check(Schema.makeFilter((receipt) => receipt.phrase === costPhrase(receipt.cost)
    ? undefined
    : { path: ["phrase"], issue: "phrase must include this exact cost statement" }))

export const Receipt = Schema.Union([
  Schema.Struct({ ...LandedCommits.fields, receiptID: token, ...Approval.fields }),
  Schema.Struct({ ...RegeneratesDirectory.fields, receiptID: token, ...Approval.fields }),
  AcceptCostReceipt,
]).annotate({ identifier: "ActivityAttestation.Receipt" })
export type Receipt = typeof Receipt.Type

export const decodeRequest = Schema.decodeUnknownOption(Request, { onExcessProperty: "error" })
export const decodeReceipt = Schema.decodeUnknownOption(Receipt, { onExcessProperty: "error" })
