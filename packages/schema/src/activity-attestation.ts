export * as ActivityAttestation from "./activity-attestation"

import { Schema } from "effect"

const token = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_.:-]{1,160}$/))
const generation = Schema.String.check(Schema.isPattern(/^[1-9][0-9]{0,99}$/))
const objectIdentity = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1024))
export const CommitSHA = Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/))
  .pipe(Schema.brand("ActivityAttestation.CommitSHA"))
export type CommitSHA = typeof CommitSHA.Type
const phrase = {
  landed: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1200)),
  regenerable: Schema.Literal("I confirm this named directory can be regenerated."),
  cost: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1200)),
}

export const costPhrase = (cost: string) => `I accept the cost: ${cost}`
export const landedPhrase = (commitSHAs: readonly string[], directory: string) =>
  `I confirm commits ${commitSHAs.join(", ")} have landed in ${directory}.`

export const Binding = Schema.Struct({ targetID: token, generation })
export type Binding = typeof Binding.Type

const TargetBinding = {
  target: Binding,
  objectIdentity,
}

export const LandedCommits = Schema.Struct({
  kind: Schema.Literal("landed-commits"),
  ...TargetBinding,
  directory: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(160)),
  commitSHAs: Schema.Array(CommitSHA)
    .check(Schema.isMinLength(1), Schema.isMaxLength(8)),
  phrase: phrase.landed,
}).check(Schema.makeFilter((request) => new Set(request.commitSHAs).size === request.commitSHAs.length &&
  request.phrase === landedPhrase(request.commitSHAs, request.directory)
  ? undefined
  : { path: ["phrase"], issue: "phrase must name each unique commit and this directory exactly" }))
export type LandedCommits = typeof LandedCommits.Type

// Pair metadata is descriptive only. A binding is obtained separately for an explicit claim.
export const CheckoutPair = Schema.Struct({
  pairID: token,
  primary: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1024)),
  second: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1024)),
})
export type CheckoutPair = typeof CheckoutPair.Type
export const CheckoutPairs = Schema.Struct({ pairs: Schema.Array(CheckoutPair).check(Schema.isMaxLength(64)), partial: Schema.Boolean })
export type CheckoutPairs = typeof CheckoutPairs.Type
export const CheckoutClaim = Schema.Struct({
  pairID: token,
  commitSHAs: Schema.Array(CommitSHA).check(Schema.isMinLength(1), Schema.isMaxLength(8)),
}).check(Schema.makeFilter((claim) => new Set(claim.commitSHAs).size === claim.commitSHAs.length ? undefined : "duplicate commits"))
export type CheckoutClaim = typeof CheckoutClaim.Type
export const CheckoutBinding = Schema.Struct({
  targetID: token,
  objectIdentity,
  directory: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(160)),
  commitSHAs: Schema.Array(CommitSHA).check(Schema.isMinLength(1), Schema.isMaxLength(8)),
  phrase: phrase.landed,
}).check(Schema.makeFilter((binding) => new Set(binding.commitSHAs).size === binding.commitSHAs.length &&
  binding.phrase === landedPhrase(binding.commitSHAs, binding.directory) ? undefined : "invalid landed claim"))
export type CheckoutBinding = typeof CheckoutBinding.Type
export const decodeCheckoutBinding = Schema.decodeUnknownOption(CheckoutBinding, { onExcessProperty: "error" })
export const decodeCheckoutPairs = Schema.decodeUnknownOption(CheckoutPairs, { onExcessProperty: "error" })
export const decodeCheckoutClaim = Schema.decodeUnknownOption(CheckoutClaim, { onExcessProperty: "error" })
export const decodeLandedCommits = Schema.decodeUnknownOption(LandedCommits, { onExcessProperty: "error" })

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

export const Preview = Schema.Struct({
  previewID: token,
  kind: Schema.Literals(["landed-commits", "regenerates-directory", "accept-cost"]),
  target: Binding,
  objectIdentity,
  statement: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(1200)),
  expiresAt: Schema.Number.check(Schema.isInt(), Schema.isGreaterThan(0)),
  request: Request,
}).annotate({ identifier: "ActivityAttestation.Preview" })
export type Preview = typeof Preview.Type
export const ApprovalRequest = Schema.Struct({ previewID: token, signature: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)) })
export type ApprovalRequest = typeof ApprovalRequest.Type
export const ConfirmRequest = Schema.Struct({ previewID: token })
export type ConfirmRequest = typeof ConfirmRequest.Type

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

const LandedCommitsReceipt = Schema.Struct({ ...LandedCommits.fields, receiptID: token, ...Approval.fields })
  .check(Schema.makeFilter((receipt) => new Set(receipt.commitSHAs).size === receipt.commitSHAs.length &&
    receipt.phrase === landedPhrase(receipt.commitSHAs, receipt.directory)
    ? undefined
    : { path: ["phrase"], issue: "phrase must name each unique commit and this directory exactly" }))

export const Receipt = Schema.Union([
  LandedCommitsReceipt,
  Schema.Struct({ ...RegeneratesDirectory.fields, receiptID: token, ...Approval.fields }),
  AcceptCostReceipt,
]).annotate({ identifier: "ActivityAttestation.Receipt" })
export type Receipt = typeof Receipt.Type

export const decodeRequest = Schema.decodeUnknownOption(Request, { onExcessProperty: "error" })
export const decodePreview = Schema.decodeUnknownOption(Preview, { onExcessProperty: "error" })
export const decodeApprovalRequest = Schema.decodeUnknownOption(ApprovalRequest, { onExcessProperty: "error" })
export const decodeConfirmRequest = Schema.decodeUnknownOption(ConfirmRequest, { onExcessProperty: "error" })
export const decodeReceipt = Schema.decodeUnknownOption(Receipt, { onExcessProperty: "error" })

export function sameRequest(left: Request, right: Request) {
  if (left.kind !== right.kind || left.target.targetID !== right.target.targetID || left.target.generation !== right.target.generation ||
    left.objectIdentity !== right.objectIdentity || left.phrase !== right.phrase) return false
  if (left.kind === "landed-commits" && right.kind === left.kind) return left.directory === right.directory &&
    left.commitSHAs.length === right.commitSHAs.length && left.commitSHAs.every((sha, index) => sha === right.commitSHAs[index])
  if (left.kind === "regenerates-directory" && right.kind === left.kind) return left.directory === right.directory
  return left.kind === "accept-cost" && right.kind === left.kind && left.cost === right.cost
}
