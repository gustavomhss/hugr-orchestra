import assert from "node:assert/strict"
import { copyFile, readFile } from "node:fs/promises"
import path from "node:path"
import { fileReceipt, writeJSON } from "./package.manifest"
import { readInstalledReceipt } from "./install.receipt"
import { cellById, required, requireCI } from "./platforms"

async function main() {
  requireCI()
  const evidence = required("ATLAS_DELIVERY_EVIDENCE")
  const stage = process.argv[2]
  if (stage === "driver") {
    const original = required("ATLAS_NATIVE_DRIVER")
    const retained = path.join(evidence, path.basename(original))
    await copyFile(original, retained)
    const source = await fileReceipt(original)
    const copy = await fileReceipt(retained)
    assert.equal(copy.sha256, source.sha256)
    await writeJSON(path.join(evidence, "driver-bundle.json"), { original: source, retained: copy, target: "node",
      bundler: { runtime: "Bun", version: process.versions.bun, nodeCompatibility: process.version },
      executionProof: "driver-runtime.json is written by the actual Node 24.15 process" })
    return
  }
  assert.equal(stage, "result")
  const cell = cellById(required("ATLAS_NATIVE_CELL"))
  const installation = await readInstalledReceipt(path.join(evidence, "INSTALL-RECEIPT.json")).catch(() => undefined)
  const journey: { completed?: boolean; source?: string; step?: string; failure?: string; cleanupFailures?: unknown[] } | undefined = await readFile(path.join(evidence, "journey.json"), "utf8").then((value) => JSON.parse(value), () => undefined)
  const functional = Boolean(installation && journey?.completed === true && journey.source === required("ATLAS_DELIVERY_SOURCE") && journey.cleanupFailures?.length === 0)
  const trust = installation?.trust.qualification ?? "not-observed"
  const result = {
    schemaVersion: 1, cellId: cell.id, source: required("ATLAS_DELIVERY_SOURCE"), tree: required("ATLAS_NATIVE_TREE"),
    modelsSnapshotSha256: required("MODELS_DEV_API_SHA256"), runId: required("GITHUB_RUN_ID"), runAttempt: required("GITHUB_RUN_ATTEMPT"),
    target: { platform: cell.platform, arch: cell.arch, format: cell.format }, candidate: installation?.candidate ?? null,
    functional: functional ? "pass" : "fail", trust, independentReview: "pending",
    installation: installation ? await fileReceipt(path.join(evidence, "INSTALL-RECEIPT.json")) : null,
    journey: journey ? await fileReceipt(path.join(evidence, "journey.json")) : null,
    failure: functional ? null : journey?.failure ?? (installation ? "See original journey/setup logs" : "Native install receipt was not produced"),
    observedStep: journey?.step ?? null, automaticJourneyRetries: 0,
    dependencySetupRetryPolicy: cell.platform === "win32" ? "Existing setup-bun may attempt installation up to five times; original setup logs retain each outcome" : "Existing setup-bun policy; no automatic journey retry",
    boundary: cell.format === "rpm" ? "Fedora container, native x64 on Ubuntu host kernel, restricted seccomp profile" : "fresh native GitHub-hosted VM for this format",
  }
  await writeJSON(path.join(evidence, "CELL-RESULT.json"), result)
  console.log(JSON.stringify(result))
  if (!functional || installation?.candidate.signingMode === "signed" && !["verified", "not-applicable"].includes(trust)) process.exitCode = 1
}

if (import.meta.main) await main()
