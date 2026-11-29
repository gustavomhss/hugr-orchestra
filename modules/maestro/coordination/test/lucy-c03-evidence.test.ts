import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { ReviewComplianceEvidenceV2 } from "../src/v2/workflow/review-compliance-evidence"
import { ReviewEngagementReportV2 } from "../src/v2/workflow/review-engagement-report"

const hash = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex")
const document = Buffer.from('{"owner":"team"}\n')
const oid = createHash("sha1").update(`blob ${document.length}\0`).update(document).digest("hex")
const manifest = { commit: "1".repeat(40), files: [{ path: "config.json", oid, mode: "100644" as const, size: document.length }], notExamined: [] }
const source = { revision: "HEAD", ...manifest, sha256: hash(JSON.stringify(manifest)) }
const proof: ReviewComplianceEvidenceV2.Proof = { schema: "review-compliance-proof-v1", tool: "opa", sourceSha256: source.sha256,
  path: "config.json", oid, document: { sha256: hash(document), base64: document.toString("base64") },
  outcome: { status: "not-run", reason: "host-runtime-unqualified" } }
const encode = (value: ReviewComplianceEvidenceV2.Proof) => Buffer.from(ReviewEngagementReportV2.canonical(value))
const reference = (value: ReviewComplianceEvidenceV2.Proof): ReviewComplianceEvidenceV2.Reference => ({
  tool: value.tool, path: value.path, status: value.outcome.status, artifactID: "2".repeat(64), proofID: ReviewEngagementReportV2.digest(value),
})

test("compliance proof binds the captured source and refuses tampering", () => {
  expect(ReviewComplianceEvidenceV2.read(encode(proof), source, reference(proof))).toEqual(proof)
  expect(() => ReviewComplianceEvidenceV2.read(encode(proof), source, { ...reference(proof), status: "pass" })).toThrow()
  expect(() => ReviewComplianceEvidenceV2.read(encode(proof), source, { ...reference(proof), proofID: "0".repeat(64) })).toThrow()
  const altered = { ...proof, document: { ...proof.document, base64: Buffer.from("other").toString("base64") } }
  expect(() => ReviewComplianceEvidenceV2.read(encode(altered), source, reference(altered))).toThrow()
  expect(() => ReviewComplianceEvidenceV2.read(Buffer.from(JSON.stringify(proof, null, 2)), source, reference(proof))).toThrow()
})

test("unqualified engines and fabricated output never become completed checks", () => {
  const forged: ReviewComplianceEvidenceV2.Proof = { ...proof, tool: "axe-core", outcome: { status: "pass", messages: [], policySha256: "3".repeat(64),
    runtime: { version: "1", target: "linux-x64", integrity: "fake" }, raw: { stdout: "e30=", stderr: "", exitCode: 0 } } }
  expect(() => ReviewComplianceEvidenceV2.read(encode(forged), source, reference(forged))).toThrow()
})

test("OPA output must match the pinned query, runtime and retained result", async () => {
  const { ReviewOpaEval } = await import("@orchestra/core/review-toolkit/opa-eval")
  const raw = Buffer.from(JSON.stringify({ result: [{ expressions: [{ text: ReviewOpaEval.QUERY, value: [] }] }] })).toString("base64")
  const accepted: ReviewComplianceEvidenceV2.Proof = { ...proof, outcome: { status: "pass", messages: [],
    policySha256: hash(ReviewOpaEval.HOST_POLICY), runtime: ReviewOpaEval.RUNTIME, raw: { stdout: raw, stderr: "", exitCode: 0 } } }
  // The durable schema has no process-local runtime id.
  const clean = { ...accepted, outcome: { ...accepted.outcome, runtime: { version: ReviewOpaEval.RUNTIME.version,
    target: ReviewOpaEval.RUNTIME.target, integrity: ReviewOpaEval.RUNTIME.integrity } } } as ReviewComplianceEvidenceV2.Proof
  expect(ReviewComplianceEvidenceV2.read(encode(clean), source, reference(clean))).toEqual(clean)
  const forged = { ...clean, outcome: { ...clean.outcome, status: "fail" as const } } as ReviewComplianceEvidenceV2.Proof
  expect(() => ReviewComplianceEvidenceV2.read(encode(forged), source, reference(forged))).toThrow()
})
