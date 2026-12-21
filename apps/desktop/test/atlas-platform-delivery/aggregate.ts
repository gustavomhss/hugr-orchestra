import assert from "node:assert/strict"
import { mkdir, readFile, readdir } from "node:fs/promises"
import path from "node:path"
import { cells, required, requireCI } from "./platforms"
import { fileReceipt, writeJSON } from "./package.manifest"
import type { CellResult, FrozenIdentity } from "./signing"
import { evaluateSigningPolicy, readSigningPolicy, validateResultIdentity } from "./signing"

async function main() {
  requireCI()
  const downloaded = required("ATLAS_NATIVE_RESULTS")
  const output = required("ATLAS_DELIVERY_EVIDENCE")
  await mkdir(output, { recursive: true })
  const artifacts = await readdir(downloaded).catch(() => [])
  const modelsSnapshotSha256 = process.env.MODELS_DEV_API_SHA256 || null
  const tree = process.env.ATLAS_NATIVE_TREE || null
  const results = await Promise.all(cells.map(async (cell) => {
    const matches = artifacts.filter((name) => name === `atlas-native-evidence-${cell.id}-${required("GITHUB_RUN_ID")}-${required("GITHUB_RUN_ATTEMPT")}`)
    assert.ok(matches.length <= 1)
    if (!matches[0]) return { cellId: cell.id, functional: "missing", trust: "not-observed", receipt: null }
    const file = path.join(downloaded, matches[0], "CELL-RESULT.json")
    const result: CellResult | undefined = await readFile(file, "utf8").then((value) => JSON.parse(value), () => undefined)
    if (!result) return { cellId: cell.id, functional: "missing", trust: "not-observed", receipt: null }
    assert.ok(tree && modelsSnapshotSha256, "A result cannot be accepted without the common frozen identity")
    const identity: FrozenIdentity = { source: required("ATLAS_DELIVERY_SOURCE"), tree,
      version: required("ORCHESTRA_VERSION"), channel: "beta", modelsSnapshotSha256,
      runId: required("GITHUB_RUN_ID"), runAttempt: required("GITHUB_RUN_ATTEMPT") }
    validateResultIdentity(result, identity, cell.id)
    return { ...result, receipt: await fileReceipt(file) }
  }))
  const signingMode = readSigningPolicy(required("ATLAS_NATIVE_SIGNING_MODE"))
  const gates = evaluateSigningPolicy(signingMode, results)
  const report = {
    schemaVersion: 1, source: required("ATLAS_DELIVERY_SOURCE"), tree,
    version: process.env.ORCHESTRA_VERSION || null, channel: "beta", signingMode,
    modelsSnapshotSha256, runId: required("GITHUB_RUN_ID"), runAttempt: required("GITHUB_RUN_ATTEMPT"),
    expectedCells: 9, results, jobs: JSON.parse(required("ATLAS_NATIVE_JOB_RESULTS")),
    ...gates,
    independentQualification: "pending-independent-review", published: false,
  }
  await writeJSON(path.join(output, "NATIVE-MATRIX-RESULT.json"), report)
  console.log(JSON.stringify({ functionalGates: report.functionalGates, signingPolicyGates: report.signingPolicyGates,
    platformTrustGates: report.platformTrustGates, expectedCells: 9, independentQualification: report.independentQualification }))
  if (report.functionalGates !== "pass" || report.signingPolicyGates !== "pass") process.exitCode = 1
}

if (import.meta.main) await main()
