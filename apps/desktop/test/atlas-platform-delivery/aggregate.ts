import assert from "node:assert/strict"
import { mkdir, readFile, readdir } from "node:fs/promises"
import path from "node:path"
import { cells, required, requireCI } from "./platforms"
import { fileReceipt, writeJSON } from "./package.manifest"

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
    const result: { cellId: string; source: string; tree: string; modelsSnapshotSha256: string; functional: string; trust: string; independentReview: string } | undefined = await readFile(file, "utf8").then((value) => JSON.parse(value), () => undefined)
    if (!result) return { cellId: cell.id, functional: "missing", trust: "not-observed", receipt: null }
    assert.equal(result.cellId, cell.id)
    assert.equal(result.source, required("ATLAS_DELIVERY_SOURCE"))
    assert.ok(tree && modelsSnapshotSha256, "A result cannot be accepted without the common frozen identity")
    assert.equal(result.tree, tree)
    assert.equal(result.modelsSnapshotSha256, modelsSnapshotSha256)
    assert.equal(result.independentReview, "pending", "CI must not authorize its own independent qualification")
    return { ...result, receipt: await fileReceipt(file) }
  }))
  const functional = results.length === 9 && results.every((result) => result.functional === "pass")
  const trust = results.every((result) => ["verified", "not-applicable"].includes(result.trust))
  const report = {
    schemaVersion: 1, source: required("ATLAS_DELIVERY_SOURCE"), tree,
    version: process.env.ORCHESTRA_VERSION || null, channel: "beta", signingMode: process.env.ATLAS_NATIVE_SIGNING_MODE || "not-planned",
    modelsSnapshotSha256, runId: required("GITHUB_RUN_ID"), runAttempt: required("GITHUB_RUN_ATTEMPT"),
    expectedCells: 9, results, jobs: JSON.parse(required("ATLAS_NATIVE_JOB_RESULTS")),
    functionalGates: functional ? "pass" : "incomplete-or-failed", platformTrustGates: trust ? "pass" : "incomplete-or-limited",
    independentQualification: "pending-independent-review", published: false,
  }
  await writeJSON(path.join(output, "NATIVE-MATRIX-RESULT.json"), report)
  console.log(JSON.stringify({ functionalGates: report.functionalGates, platformTrustGates: report.platformTrustGates, expectedCells: 9, independentQualification: report.independentQualification }))
  if (!functional || report.signingMode === "signed" && !trust) process.exitCode = 1
}

if (import.meta.main) await main()
