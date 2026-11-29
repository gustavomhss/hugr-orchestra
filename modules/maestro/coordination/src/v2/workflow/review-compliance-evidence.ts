export * as ReviewComplianceEvidenceV2 from "./review-compliance-evidence"

import { createHash } from "node:crypto"
import { Schema } from "effect"
import { ReviewOpaEval } from "@orchestra/core/review-toolkit/opa-eval"
import { ReviewKyvernoEval } from "@orchestra/core/review-toolkit/kyverno-eval"
import { ReviewAxeRuntime } from "@orchestra/core/review-toolkit/axe-runtime"
import { ReviewOrtEval } from "@orchestra/core/review-toolkit/ort-eval"
import type { ReviewEngagementReportV2 } from "./review-engagement-report"
import { canonical, digest } from "./review-engagement-json"

const Digest = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/))
const GitOID = Schema.String.check(Schema.isPattern(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/))
const Raw = Schema.Struct({ stdout: Schema.String, stderr: Schema.String, exitCode: Schema.NullOr(Schema.Int) })
export const ToolID = Schema.Literals(["opa", "kyverno", "ort", "axe-core"])
export type ToolID = typeof ToolID.Type
export const Reference = Schema.Struct({ tool: ToolID, path: Schema.NonEmptyString,
  status: Schema.Literals(["not-run", "acquisition-error", "pass", "fail"]), artifactID: Digest, proofID: Digest })
export type Reference = typeof Reference.Type
export const Proof = Schema.Struct({ schema: Schema.Literal("review-compliance-proof-v1"), tool: ToolID,
  sourceSha256: Digest, path: Schema.NonEmptyString, oid: GitOID,
  document: Schema.Struct({ sha256: Digest, base64: Schema.String }),
  outcome: Schema.Union([
    Schema.Struct({ status: Schema.Literal("not-run"), reason: Schema.NonEmptyString }),
    Schema.Struct({ status: Schema.Literal("acquisition-error"), reason: Schema.NonEmptyString, raw: Schema.optional(Raw) }),
    Schema.Struct({ status: Schema.Literals(["pass", "fail"]), messages: Schema.Array(Schema.String), policySha256: Digest,
      runtime: Schema.Struct({ version: Schema.NonEmptyString, target: Schema.NonEmptyString, integrity: Schema.NonEmptyString }), raw: Raw }),
  ]),
})
export type Proof = typeof Proof.Type
export const uri = (proofID: string) => `review-compliance-check:${proofID}`

export function read(bytes: Uint8Array, source: ReviewEngagementReportV2.Source, reference: Reference): Proof {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  const proof = Schema.decodeUnknownSync(Schema.fromJsonString(Proof))(text, { onExcessProperty: "error" })
  const require = (condition: unknown, message: string) => { if (!condition) throw new Error(`engagement-evidence-corrupt: ${message}`) }
  require(text === canonical(proof) && digest(proof) === reference.proofID &&
    proof.sourceSha256 === source.sha256 && proof.tool === reference.tool && proof.path === reference.path &&
    proof.outcome.status === reference.status, "compliance identity differs")
  const file = source.files.filter((entry) => entry.path === proof.path)
  const document = Buffer.from(proof.document.base64, "base64")
  require(document.toString("base64") === proof.document.base64 && file.length === 1 && file[0].oid === proof.oid &&
    file[0].size === document.byteLength && createHash("sha256").update(document).digest("hex") === proof.document.sha256 &&
    createHash(proof.oid.length === 40 ? "sha1" : "sha256").update(`blob ${document.byteLength}\0`).update(document).digest("hex") === proof.oid,
  "compliance document differs")
  if ("raw" in proof.outcome && proof.outcome.raw) {
    const raw = proof.outcome.raw
    const stdout = Buffer.from(raw.stdout, "base64")
    const stderr = Buffer.from(raw.stderr, "base64")
    require(stdout.toString("base64") === raw.stdout && stderr.toString("base64") === raw.stderr, "compliance output encoding differs")
    if (proof.outcome.status === "pass" || proof.outcome.status === "fail") {
      const captured = { exitCode: raw.exitCode, durationMs: 0, timedOut: false, overflow: false, memoryExceeded: false,
        stdout: { data: stdout, bytes: stdout.length, truncated: false }, stderr: { data: stderr, bytes: stderr.length, truncated: false } }
      const pinned = {
        opa: { runtime: ReviewOpaEval.RUNTIME, policySha256: createHash("sha256").update(ReviewOpaEval.HOST_POLICY).digest("hex") },
        kyverno: { runtime: ReviewKyvernoEval.RUNTIME, policySha256: createHash("sha256").update(ReviewKyvernoEval.POLICY).digest("hex") },
        ort: { runtime: ReviewOrtEval.RUNTIME, policySha256: ReviewOrtEval.POLICY_SHA256 },
        "axe-core": { runtime: ReviewAxeRuntime.RUNTIME, policySha256: ReviewAxeRuntime.POLICY_SHA256 },
      }[proof.tool]
      const runtime = pinned.runtime
      require(proof.outcome.runtime.version === runtime.version && proof.outcome.runtime.target === runtime.target &&
        proof.outcome.runtime.integrity === runtime.integrity && proof.outcome.policySha256 === pinned.policySha256,
      "compliance policy or runtime differs")
      if (proof.tool === "opa") Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)))(
        new TextDecoder("utf-8", { fatal: true }).decode(document))
      const observed = proof.tool === "opa" ? ReviewOpaEval.settle(captured)
        : proof.tool === "kyverno" ? ReviewKyvernoEval.replay(document, captured)
        : proof.tool === "ort" ? ReviewOrtEval.replay(document, captured) : ReviewAxeRuntime.replay(document, captured)
      require((observed.status === "pass" || observed.status === "fail") && observed.status === proof.outcome.status &&
        canonical("messages" in observed ? observed.messages : []) === canonical(proof.outcome.messages),
      "compliance result differs from output")
    }
  }
  return proof
}
