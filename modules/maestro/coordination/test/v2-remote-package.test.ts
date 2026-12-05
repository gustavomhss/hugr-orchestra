import { describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { WorkflowSettlementV2 } from "../src/v2/workflow/settlement"
import { createHash } from "node:crypto"
import { WorkflowRemotePackage } from "../src/v2/workflow/remote-package"

const oid = "a".repeat(40)
const digest = "b".repeat(64)
const cases = [{ file: "packages/tui/test/util/error.test.ts", name: "regression" }]
const request: WorkflowRemotePackage.Request = {
  schema: "sol-native-package-request-v1", requestID: digest, repository: "gustavomhss/hugr-orchestra", repositoryID: 1405035578,
  workflowSource: oid, workflowRef: "sol-mac-native", workflowPath: ".github/workflows/sol-native-package-mac.yml",
  snapshotCommit: oid, candidateTree: oid, baseHead: oid, sourceBlobs: { "packages/tui/src/util/error.ts": oid },
  writePaths: ["packages/tui/src/util/error.ts"], expectedCases: cases,
  identity: { executionSessionID: "session", assistantMessageID: "message", tokenSHA256: digest,
    expected: { position: "candidate", attempt: 0, ledgerSeq: 0 }, reviewID: "review", hostedChecksDigest: digest, holdChallenge: "c".repeat(32) },
}
function packet() {
  const bytes = Buffer.from("report")
  const reportSHA256 = createHash("sha256").update(bytes).digest("hex")
  return {
    schema: "sol-native-package-result-v1", requestID: digest, actionsRunID: "10", actionsJobID: "20", actionsRunAttempt: "1",
    job: { id: 20, run_id: 10, run_attempt: 1, status: "in_progress", runner_group_name: "GitHub Actions", runner_name: "runner", labels: ["ubuntu-latest"] },
    run: { id: 10, run_attempt: 1, head_sha: oid, head_branch: request.workflowRef, event: "workflow_dispatch", path: request.workflowPath, status: "in_progress", repository: { id: request.repositoryID, full_name: request.repository } },
    artifact: { id: 1, name: `native-package-${digest}`, expired: false, digest: `sha256:${digest}`, archiveSHA256: digest, workflow_run: { id: 10, head_sha: oid } },
    proof: { schema: "sol-native-package-worker-v1", requestID: digest, repository: request.repository, repositoryID: request.repositoryID,
      workflowSource: oid, snapshotCommit: oid, snapshotTree: oid, candidateTree: oid, baseHead: oid,
      sourceBlobs: request.sourceBlobs, writePaths: request.writePaths, runnerWorktree: "/work/repo", runnerCwd: "/work/repo/packages/tui",
      testFiles: cases.map((item) => item.file), platform: "linux", githubActions: true, ci: true, runnerOS: "Linux", runnerName: "runner",
      runID: "10", runAttempt: "1", leaseExpiresAt: Date.now() + 180000, reportSHA256, testCases: cases,
      outcome: { status: "pass", exitCode: 0 }, omniEnabled: true, authorizedCommand: "bun test" },
    reportB64: bytes.toString("base64"), reportSHA256,
  }
}
describe("remote package identity", () => {
  test("accepts the matching packet and rejects forged job, source, lease and report", () => {
    expect(() => WorkflowRemotePackage.validatePacket(request, packet())).not.toThrow()
    const job = packet(); job.job.id = 21
    const source = packet(); source.proof.candidateTree = "f".repeat(40)
    const lease = packet(); lease.proof.leaseExpiresAt = Date.now()
    const report = packet(); report.reportB64 = Buffer.from("forged").toString("base64")
    for (const invalid of [job, source, lease, report]) expect(() => WorkflowRemotePackage.validatePacket(request, invalid)).toThrow()
  })
  test("rejects duplicate and missing test cases", () => {
    const duplicate = packet(); duplicate.proof.testCases = [...cases, ...cases]
    const missing = packet(); missing.proof.testCases = []
    expect(() => WorkflowRemotePackage.validatePacket(request, duplicate)).toThrow()
    expect(() => WorkflowRemotePackage.validatePacket(request, missing)).toThrow()
  })
})


test("the existing JUnit parser rejects contradictory report totals", async () => {
  const report = `<testsuites tests="1" assertions="1" failures="0" skipped="0"><testsuite file="error.test.ts" tests="1" assertions="1" failures="0" skipped="0"><testcase file="error.test.ts" name="regression" assertions="1"/></testsuite></testsuites>`
  expect((await Effect.runPromise(WorkflowSettlementV2.readPackageReport(report))).status).toBe("ready")
  expect((await Effect.runPromise(WorkflowSettlementV2.readPackageReport(report.replace('tests="1"', 'tests="2"')))).status).toBe("invalid")
})
