import { expect, test } from "bun:test"
import path from "node:path"
import { Effect, Schema } from "effect"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { ReviewLocalTools } from "@orchestra/core/review-toolkit/local-tools"
import { ToolSafetySandboxRuntime } from "@orchestra/core/tool-safety-sandbox-runtime"
import { ReviewResultV2 } from "../src/v2/governance/review-result"
import { ReviewFanoutSupportV2 } from "../src/v2/workflow/review-fanout-support"
import { ReviewEvidenceSchemaV2 } from "../src/v2/workflow/review-engagement-artifact-schema"
import { ReviewEngagementReportV2 } from "../src/v2/workflow/review-engagement-report"
import { ReviewComplianceEvidenceV2 } from "../src/v2/workflow/review-compliance-evidence"
import { fence, reply, run, stage, text, type Controls, type Ctx } from "./fixture/lucy-engagement"
import { decoded, manifest, readAll, request } from "./fixture/lucy-engagement-artifacts"
import { commit } from "./fixture/lucy-engagement-artifact-limits"

const config = "src/compliance.json"
const deny = '{"owner":""}\n'
const pass = '{"owner":"platform"}\n'
const stream: NonNullable<Controls["stream"]> = (log, modelRequest) => {
  const value = reply(log, modelRequest, { quote: true })
  if (stage(log.text) !== "finish") return text(value)
  const card = ReviewFanoutSupportV2.block(value, ReviewResultV2.TAG)
  if (!card || typeof card !== "object") throw new Error("fixture compliance report did not decode")
  return text(fence(ReviewResultV2.TAG, { ...card, humanDecisions: [] }))
}
const selection = [{ tool: "opa", path: config }]

function proof(host: Ctx, output: { readonly type: string; readonly text: string }) {
  return Effect.gen(function* () {
    const report = decoded(output)
    const raw = JSON.parse(output.text)
    const index = (yield* manifest(host, report.reportID)).value
    const receipt = Schema.decodeUnknownSync(ReviewEvidenceSchemaV2.ReceiptV2)(
      JSON.parse((yield* readAll(host, index, index.manifest)).bytes.toString("utf8")), { onExcessProperty: "error" })
    expect(receipt.reportID).toBe(report.reportID)
    expect(receipt.compliance).toEqual(raw.complianceChecks)
    expect(receipt.compliance).toHaveLength(1)
    const ref = receipt.compliance?.[0]
    if (!ref || !report.source) throw new Error("C03 compliance reference or source missing")
    const artifact = receipt.artifacts.find((item) => item.artifactID === ref.artifactID)
    if (!artifact) throw new Error("C03 compliance artifact missing")
    expect(artifact.kind).toBe("compliance-check")
    const source = Schema.decodeUnknownSync(ReviewEngagementReportV2.Source)(report.source)
    const evidence = ReviewComplianceEvidenceV2.read((yield* readAll(host, index, artifact)).bytes, source, ref)
    return { report, raw, ref, evidence }
  })
}

test("C03 public compliance preserves unavailable proof, C01 behavior, and captured-file authority", () => {
  expectSpawn(import.meta.path)
  return Effect.runPromise(run((root) => Effect.gen(function* () {
    const revision = yield* commit(root, { [config]: deny })
    yield* root.open((host) => Effect.gen(function* () {
      const cache = path.join(root.global.cache, "c03-unprepared")
      const invoke = (input: unknown) => host.invoke(input).pipe(Effect.provideService(ReviewLocalTools.Root, cache))
      const input = { ...request("c03-unprepared", "compliance"), revision, complianceChecks: selection }
      const original = yield* invoke(input)
      const actual = yield* proof(host, original)
      expect(actual.report.status).toBe("completed")
      expect(actual.report.source?.commit).toBe(revision)
      expect(actual.report.report?.profile).toBe("compliance")
      expect(actual.report.report).not.toHaveProperty("verdict")
      expect(actual.ref).toMatchObject({ tool: "opa", path: config, status: "not-run" })
      expect(actual.evidence).toMatchObject({ tool: "opa", path: config, outcome: { status: "not-run" },
        document: { base64: Buffer.from(deny).toString("base64") } })
      expect(actual.evidence.outcome.status === "not-run" && actual.evidence.outcome.reason)
        .toBe(process.platform === "linux" && process.arch === "x64" ? "host-tool-unavailable" : "host-runtime-unqualified")
      expect((yield* invoke(input)).text).toBe(original.text)
      const legacy = decoded(yield* invoke({ ...request("c03-c01", "compliance"), revision }))
      expect(legacy.status).toBe("completed")
      expect(legacy.report?.profile).toBe("compliance")
      expect(legacy.notExamined).toContainEqual({ item: "compliance:OPA", reason: "not-built" })
      const outside = yield* invoke({ ...request("c03-outside", "compliance"), revision,
        complianceChecks: [{ tool: "opa", path: "outside/private.ts" }] })
      expect(outside.type).toBe("error")
      expect(outside.text).toContain("engagement-compliance-input-outside-capture")
    }), { stream })
  })))
}, 180_000)

test.skipIf(process.env.ORCHESTRA_TEST_C03_NATIVE !== "true" || process.platform !== "linux" || process.arch !== "x64")(
  "C03 public compliance retains native denial and later pass on the selected new commit", () => {
    expectSpawn(import.meta.path)
    return Effect.runPromise(run((root) => Effect.gen(function* () {
      const before = yield* commit(root, { [config]: deny })
      yield* root.open((host) => Effect.gen(function* () {
        const cache = path.join(root.global.cache, "c03-native")
        const scoped = <A, E, R>(work: Effect.Effect<A, E, R>) => work.pipe(Effect.provideService(ReviewLocalTools.Root, cache))
        const sandbox = yield* ToolSafetySandboxRuntime.ready()
        if ("reason" in sandbox) throw new Error(`sandbox preparation failed: ${sandbox.reason}`)
        const ready = yield* scoped(ReviewLocalTools.prepare("opa"))
        if (!ready.ok) throw new Error(`OPA preparation failed: ${ready.reason}`)
        const first = yield* proof(host, yield* scoped(host.invoke({ ...request("c03-native-before", "compliance"),
          revision: before, complianceChecks: selection })))
        expect(first.ref.status).toBe("fail")
        expect(first.evidence.outcome).toMatchObject({ status: "fail", messages: ["owner is missing or empty"] })
        const after = yield* commit(root, { [config]: pass })
        const second = yield* proof(host, yield* scoped(host.invoke({ ...request("c03-native-after", "compliance"),
          revision: after, complianceChecks: selection, compliancePriorReportID: first.report.reportID })))
        expect(second.raw.compliancePriorReportID).toBe(first.report.reportID)
        expect(second.report.source?.commit).toBe(after)
        expect(second.ref.status).toBe("pass")
        expect(second.evidence.outcome).toMatchObject({ status: "pass", messages: [] })
        expect(second.evidence.document.base64).toBe(Buffer.from(pass).toString("base64"))
        expect(second.evidence.oid).not.toBe(first.evidence.oid)
      }), { stream })
    })))
  }, 600_000,
)
