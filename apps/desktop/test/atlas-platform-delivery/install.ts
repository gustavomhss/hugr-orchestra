import assert from "node:assert/strict"
import { appendFile, copyFile, realpath } from "node:fs/promises"
import { machine, release, type, version } from "node:os"
import path from "node:path"
import { fileReceipt, inside, readCandidate, verifyFile, verifyInventory, writeJSON } from "./package.manifest"
import { verifyInstalled } from "./install.receipt"
import type { InstalledReceipt } from "./install.receipt"
import { installMac } from "./install.macos"
import { installWindows } from "./install.windows"
import { installLinux } from "./install.linux"
import { assessTrust } from "./install.trust"
import { required, requireCI } from "./platforms"

async function main() {
  requireCI()
  const directory = await realpath(required("ATLAS_NATIVE_PACKAGE"))
  const evidence = await realpath(required("ATLAS_DELIVERY_EVIDENCE"))
  const candidate = await readCandidate(path.join(directory, "NATIVE-CANDIDATE.json"))
  assert.equal(candidate.cellId, required("ATLAS_NATIVE_CELL"))
  assert.equal(candidate.candidate.source, required("ATLAS_DELIVERY_SOURCE"))
  assert.equal(candidate.candidate.source, process.env.GITHUB_SHA)
  assert.equal(candidate.candidate.tree, required("ATLAS_NATIVE_TREE"))
  assert.equal(candidate.candidate.runId, required("GITHUB_RUN_ID"))
  assert.equal(candidate.candidate.runAttempt, required("GITHUB_RUN_ATTEMPT"))
  assert.equal(candidate.candidate.modelsSnapshotSha256, required("MODELS_DEV_API_SHA256"))
  assert.equal(candidate.target.platform, process.platform)
  assert.equal(candidate.target.arch, process.arch)
  const packagePath = inside(directory, candidate.package.path)
  await verifyFile({ ...candidate.package, path: packagePath })
  await verifyFile({ ...candidate.provenance, path: inside(directory, candidate.provenance.path) })
  for (const name of ["NATIVE-CANDIDATE.json", "BUILD-RECEIPT.json", "SHA256SUMS"])
    await copyFile(path.join(directory, name), path.join(evidence, name))
  const installed = candidate.target.platform === "darwin" ? await installMac(candidate, packagePath, evidence)
    : candidate.target.platform === "win32" ? await installWindows(candidate, packagePath, evidence)
    : await installLinux(candidate, packagePath, evidence)
  const entries = installed.root ? await verifyInventory(installed.root, candidate.payload, candidate.target.format) : candidate.payload
  const frozen = await writeJSON(path.join(evidence, "installed-inventory.json"), entries)
  const installation = await writeJSON(path.join(evidence, "installation-details.json"), {
    schemaVersion: 1, cellId: candidate.cellId, source: candidate.candidate.source, tree: candidate.candidate.tree,
    kind: installed.kind, exitCode: 0, installedRoot: installed.root, executable: installed.executable,
    modeTransformations: entries.flatMap((entry) => {
      const original = candidate.payload.find((original) => original.path === entry.path)
      return original && original.mode !== entry.mode ? [{ path: entry.path, before: original.mode, after: entry.mode,
        rule: "electron-builder 26.15.2 linux/after-install.tpl chrome-sandbox userns selection" }] : []
    }),
    package: await fileReceipt(installed.packagePath), original: await fileReceipt(packagePath), details: installed.details,
    user: { uid: process.getuid?.() ?? null, platform: process.platform, arch: process.arch },
    os: { type: type(), release: release(), version: version(), machine: machine() }, completedAt: new Date().toISOString(),
  })
  const trust = await assessTrust({ platform: candidate.target.platform, mode: candidate.candidate.signingMode, packagePath,
    installedRoot: installed.root, executable: installed.executable, evidence })
  const manifest = await fileReceipt(path.join(evidence, "NATIVE-CANDIDATE.json"))
  const build = await fileReceipt(path.join(evidence, "BUILD-RECEIPT.json"))
  const receipt: InstalledReceipt = {
    schemaVersion: 1, cellId: candidate.cellId, candidate: candidate.candidate, target: candidate.target, appId: candidate.appId,
    package: await fileReceipt(installed.packagePath), installed: { root: installed.root, inventoryFile: frozen.path, inventoryBytes: frozen.bytes, inventorySha256: frozen.sha256 },
    launch: { kind: installed.root ? "direct" : "appimage", executable: installed.executable, args: [] },
    expectedMain: candidate.expectedMain, resourcesRelativePath: candidate.resourcesRelativePath, cli: candidate.cli,
    installation: { kind: installed.kind, exitCode: 0, receiptFile: installation.path, receiptSha256: installation.sha256 }, trust,
    provenance: { buildReceiptFile: build.path, bytes: build.bytes, sha256: build.sha256 }, manifest,
  }
  await verifyInstalled(receipt)
  const receiptFile = path.join(evidence, "INSTALL-RECEIPT.json")
  await writeJSON(receiptFile, receipt)
  await appendFile(required("GITHUB_ENV"), `ATLAS_DELIVERY_INSTALL_RECEIPT=${receiptFile}\n`)
  console.log(JSON.stringify({ cellId: candidate.cellId, installed: true, trust: trust.qualification, receipt: receiptFile, qualification: "pending-independent-review" }))
}

if (import.meta.main) await main()
