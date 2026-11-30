// Run on the isolated Linux Actions checkout after capturing a fresh native atlas_context unit result.
// Prefer verify-sol-atlas-landing.ts, which resolves the qualified candidate and exact landing blobs itself.
// This lower-level verifier requires independently resolved raw helper blobs from those two commits.
// Provide { body, receipt } from that tool call, with the displayed JSON body parsed and its
// structured atlasContext receipt preserved. A PASS here addresses only the post-landing Atlas gate.
//
// bun modules/maestro/coordination/test/fixture/verify-sol-atlas-closure.ts PROJECT_ID LANDED_COMMIT BASE_BLOB LANDED_BLOB QUALIFIED_HELPER_BLOB LANDED_HELPER_BLOB < native-atlas-read.json

import { Option, Schema } from "effect"

export const anchor = "packages/tui/src/util/error.ts"
export const helper = "packages/tui/src/util/record.ts"
export const testAnchor = "packages/tui/test/util/error.test.ts"

const GitOID = Schema.String.check(Schema.isPattern(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/))
const Digest = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
const Coverage = Schema.Struct({
  state: Schema.Literal("complete"),
  scope: Schema.Literal("verified-own-unit"),
  graphCoverage: Schema.Literal("COMPLETE"),
  freshness: Schema.Literal("FRESH"),
  currentBlobsChecked: Schema.Literal(true),
  truncated: Schema.Literal(false),
})
const NativeReceipt = Schema.Struct({
  projectID: Schema.NonEmptyString,
  unit: Schema.Literal(anchor),
  sourceIdentity: Digest,
  receiptHash: Digest,
  contentHash: Digest,
  coverage: Coverage,
})
const NativeRead = Schema.Struct({
  body: Schema.Struct({
    ...NativeReceipt.fields,
    sourceRevision: GitOID,
    receipt: Schema.Struct({
      unit: Schema.Literal(anchor),
      sourceRevision: GitOID,
      sourceBlobs: Schema.Record(Schema.String, GitOID),
      graphCoverage: Schema.Literal("COMPLETE"),
      contentHash: Digest,
    }),
  }),
  receipt: NativeReceipt,
})
const Expected = Schema.Struct({
  projectID: Schema.NonEmptyString,
  landedRevision: GitOID,
  baselineBlob: GitOID,
  landedBlob: GitOID,
  qualifiedHelperBlob: GitOID,
  landedHelperBlob: GitOID,
})

const decodeExpected = Schema.decodeUnknownOption(Expected)
const decodeRead = Schema.decodeUnknownOption(NativeRead)

export function verifyAtlasClosure(expected: Schema.Schema.Type<typeof Expected>, native: unknown) {
  if (Option.isNone(decodeExpected(expected))) return hold("invalid-landing-evidence")
  if (expected.baselineBlob === expected.landedBlob) return hold("source-blob-unchanged")
  if (expected.qualifiedHelperBlob !== expected.landedHelperBlob) return hold("helper-blob-is-not-qualified-blob")
  const decoded = decodeRead(native)
  if (Option.isNone(decoded)) return hold("native-unit-evidence-incomplete")
  const body = decoded.value.body
  const receipt = decoded.value.receipt
  if (body.sourceRevision !== expected.landedRevision || body.receipt.sourceRevision !== expected.landedRevision)
    return hold("source-revision-is-not-exact-landing")
  if (body.receipt.sourceBlobs[anchor] !== expected.landedBlob) return hold("source-blob-is-not-landed-blob")
  if (body.receipt.sourceBlobs[helper] !== expected.qualifiedHelperBlob)
    return hold("helper-blob-is-not-qualified-blob")
  if (
    body.projectID !== expected.projectID ||
    receipt.projectID !== expected.projectID ||
    body.sourceIdentity !== receipt.sourceIdentity ||
    body.receiptHash !== receipt.receiptHash ||
    body.contentHash !== receipt.contentHash ||
    body.contentHash !== body.receipt.contentHash
  )
    return hold("native-read-receipt-mismatch")
  return {
    status: "PASS" as const,
    unit: anchor,
    sourceIdentity: body.sourceIdentity,
    sourceRevision: body.sourceRevision,
    sourceBlob: body.receipt.sourceBlobs[anchor],
    helperBlob: body.receipt.sourceBlobs[helper],
    receiptHash: body.receiptHash,
  }
}

export function hold(
  reason:
    | "invalid-landing-evidence"
    | "source-blob-unchanged"
    | "native-unit-evidence-incomplete"
    | "source-revision-is-not-exact-landing"
    | "source-blob-is-not-landed-blob"
    | "native-read-receipt-mismatch"
    | "landing-commit-unavailable"
    | "landing-blob-unavailable"
    | "source-blob-is-not-qualified-blob"
    | "test-blob-is-not-qualified-blob"
    | "helper-blob-is-not-qualified-blob",
) {
  return { status: "HOLD" as const, reason }
}

if (import.meta.main) {
  const [
    ,
    ,
    projectID = "",
    landedRevision = "",
    baselineBlob = "",
    landedBlob = "",
    qualifiedHelperBlob = "",
    landedHelperBlob = "",
  ] = Bun.argv
  const read = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(await Bun.stdin.text())
  const result = verifyAtlasClosure(
    { projectID, landedRevision, baselineBlob, landedBlob, qualifiedHelperBlob, landedHelperBlob },
    Option.getOrUndefined(read),
  )
  console.log(JSON.stringify(result))
  if (result.status === "HOLD") process.exitCode = 1
}
