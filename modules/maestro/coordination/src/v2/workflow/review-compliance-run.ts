export * as ReviewComplianceRunV2 from "./review-compliance-run"

import { createHash } from "node:crypto"
import { Effect } from "effect"
import { FSUtil } from "@orchestra/core/fs-util"
import type { GitCli } from "@orchestra/core/git-cli"
import { AppProcess } from "@orchestra/core/process"
import { ReviewAxeRuntime } from "@orchestra/core/review-toolkit/axe-runtime"
import { ReviewKyvernoEval } from "@orchestra/core/review-toolkit/kyverno-eval"
import { ReviewOpaEval } from "@orchestra/core/review-toolkit/opa-eval"
import { ReviewOrtEval } from "@orchestra/core/review-toolkit/ort-eval"
import { Tool } from "@orchestra/core/tool/tool"
import { ReviewComplianceEvidenceV2 } from "./review-compliance-evidence"
import type { ReviewEngagementArtifactsV2 } from "./review-engagement-artifacts"
import type { ReviewEngagementEvidenceV2 } from "./review-engagement-evidence"
import type { ReviewEngagementPolicyV2 } from "./review-engagement-policy"
import { ReviewEngagementSourceV2 } from "./review-engagement-source"
import type { ReviewEngagementStoreV2 } from "../tools/review-engagement-store"

type Selection = NonNullable<ReviewEngagementPolicyV2.Input["complianceChecks"]>
type Proof = ReviewComplianceEvidenceV2.Proof
const maxBytes = 1024 * 1024
const issue = (reason: string) => new Tool.Failure({ message: `engagement-compliance-${reason}`, metadata: { reason: `engagement-compliance-${reason}` } })
const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex")
const approved = (policy: string) => {
  const data = Buffer.from(policy)
  return { data, sha256: sha256(data) }
}

export const prior = Effect.fn("ReviewComplianceRunV2.prior")(function* (
  repository: ReviewEngagementArtifactsV2.Repository,
  view: ReviewEngagementStoreV2.Terminal,
  selection: Selection,
) {
  const held = yield* repository.priorData(view)
  const source = view.terminal.value.source
  const refs = view.terminal.value.complianceChecks
  if (!source || !refs?.length || refs.length !== selection.length) return yield* issue("prior-unavailable")
  return yield* Effect.forEach(selection, (check) => Effect.gen(function* () {
    const reference = refs.find((entry) => entry.tool === check.tool && entry.path === check.path)
    const artifact = held.receipt.artifacts.find((entry) => entry.artifactID === reference?.artifactID)
    if (!reference || !artifact || !["pass", "fail"].includes(reference.status)) return yield* issue("prior-check-unavailable")
    const bytes = yield* repository.storage.read(artifact.sha256, artifact.bytes, artifact.mime)
    return yield* Effect.try({
      try: () => ReviewComplianceEvidenceV2.read(bytes, source, reference),
      catch: () => issue("prior-proof-invalid"),
    })
  }))
})

/** Only captured files enter the runner. Policy and invocation are fixed by the host. */
export const run = Effect.fn("ReviewComplianceRunV2.run")(function* (context: {
  readonly selection: Selection
  readonly git: GitCli.Interface
  readonly worktree: string
  readonly source: ReviewEngagementEvidenceV2.Prepared
  readonly collector: ReviewEngagementArtifactsV2.Collector
  readonly processes: AppProcess.Interface
  readonly fs: FSUtil.Interface
  readonly prior?: readonly Proof[]
}) {
  const checked = yield* Effect.forEach(context.selection, (check) => Effect.gen(function* () {
    const file = context.source.files.find((entry) => entry.path === check.path)
    if (!file || file.size > maxBytes) return yield* issue("input-outside-capture")
    const document = yield* ReviewEngagementSourceV2.blob(context.git, context.worktree, file)
    const result = yield* Effect.gen(function* () {
      switch (check.tool) {
        case "opa": return yield* ReviewOpaEval.run({ policy: approved(ReviewOpaEval.HOST_POLICY), document })
        case "kyverno": return yield* ReviewKyvernoEval.run({ policy: approved(ReviewKyvernoEval.POLICY), document })
        case "ort": return yield* ReviewOrtEval.run({ document })
        case "axe-core": return yield* ReviewAxeRuntime.run({ document })
      }
    }).pipe(Effect.provideService(AppProcess.Service, context.processes), Effect.provideService(FSUtil.Service, context.fs))
    const documentSha256 = sha256(document)
    let outcome: Proof["outcome"]
    if (result.status === "not-run") outcome = { status: "not-run", reason: result.reason }
    else {
      const raw = { stdout: Buffer.from(result.raw.stdout.data).toString("base64"),
        stderr: Buffer.from(result.raw.stderr.data).toString("base64"), exitCode: result.raw.exitCode }
      if (result.status === "acquisition-error") outcome = { status: result.status, reason: result.reason, raw }
      else {
        if (result.input.documentSha256 !== documentSha256) return yield* issue("document-binding-invalid")
        const before = context.prior?.find((entry) => entry.tool === check.tool && entry.path === check.path)?.outcome
        if (before && (before.status !== "pass" && before.status !== "fail" ||
          before.policySha256 !== result.input.policySha256 || before.runtime.integrity !== result.runtime.integrity ||
          before.runtime.version !== result.runtime.version || before.runtime.target !== result.runtime.target)) {
          return yield* issue("prior-runtime-or-policy-changed")
        }
        outcome = { status: result.status, messages: result.messages, policySha256: result.input.policySha256, raw,
          runtime: { version: result.runtime.version, target: result.runtime.target, integrity: result.runtime.integrity } }
      }
    }
    return yield* context.collector.compliance({ schema: "review-compliance-proof-v1", tool: check.tool,
      sourceSha256: context.source.sha256, path: file.path, oid: file.oid,
      document: { sha256: documentSha256, base64: document.toString("base64") }, outcome })
  }), { concurrency: 2 })
  return checked.sort((left, right) => left.proofID < right.proofID ? -1 : 1)
})
