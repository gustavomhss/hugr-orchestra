import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { digest, fileReceipt, inside, inventory, readCandidate, verifyFile, verifyInventory } from "./package.manifest"
import type { CandidateIdentity, Entry, FileReceipt, NativeCandidate, Target } from "./package.manifest"
import { appId, cellById } from "./platforms"

export type InstalledReceipt = {
  schemaVersion: 1
  cellId: string
  candidate: CandidateIdentity
  target: Target
  package: FileReceipt
  appId: string
  installed: { root: string | null; inventoryFile: string; inventoryBytes: number; inventorySha256: string }
  launch: { kind: "direct" | "appimage"; executable: string; args: string[] }
  expectedMain: NativeCandidate["expectedMain"]
  resourcesRelativePath: string
  cli: NativeCandidate["cli"]
  installation: { kind: string; exitCode: number; receiptFile: string; receiptSha256: string }
  trust: { mode: string; qualification: "verified" | "unsigned" | "failed" | "not-applicable"; receiptFile: string; receiptSha256: string }
  provenance: { buildReceiptFile: string; bytes: number; sha256: string }
  manifest: FileReceipt
}

export async function readInstalledReceipt(file: string): Promise<InstalledReceipt> {
  assert.ok(path.isAbsolute(file), "Installation receipt must have an absolute path")
  const receipt: InstalledReceipt = JSON.parse(await readFile(file, "utf8"))
  assert.equal(receipt.schemaVersion, 1)
  const cell = cellById(receipt.cellId)
  assert.deepEqual(receipt.target, { platform: cell.platform, arch: cell.arch, format: cell.format })
  assert.equal(receipt.appId, appId)
  assert.equal(receipt.installation.exitCode, 0, "Native installation did not succeed")
  assert.equal(receipt.launch.kind, cell.format === "AppImage" ? "appimage" : "direct")
  assert.ok(path.isAbsolute(receipt.launch.executable))
  assert.ok(Array.isArray(receipt.launch.args) && receipt.launch.args.every((arg) => typeof arg === "string"))
  assert.ok(!receipt.launch.args.some((arg) => /no-sandbox|disable.*sandbox/i.test(arg)))
  assert.equal(receipt.installed.root === null, receipt.launch.kind === "appimage")
  if (receipt.installed.root) assert.ok(path.isAbsolute(receipt.installed.root))
  return receipt
}

export async function verifyInstalled(receipt: InstalledReceipt): Promise<void> {
  await verifyFile(receipt.package)
  await verifyFile(receipt.manifest)
  const manifest = await readCandidate(receipt.manifest.path)
  assert.equal(receipt.cellId, manifest.cellId)
  assert.deepEqual(receipt.candidate, manifest.candidate)
  assert.deepEqual(receipt.target, manifest.target)
  assert.deepEqual(receipt.expectedMain, manifest.expectedMain)
  assert.deepEqual(receipt.cli, manifest.cli)
  assert.equal(receipt.resourcesRelativePath, manifest.resourcesRelativePath)
  assert.equal(receipt.package.bytes, manifest.package.bytes)
  assert.equal(receipt.package.sha256, manifest.package.sha256)
  assert.equal(receipt.provenance.bytes, manifest.provenance.bytes)
  assert.equal(receipt.provenance.sha256, manifest.provenance.sha256)
  await verifyFile({ path: receipt.installed.inventoryFile, bytes: receipt.installed.inventoryBytes, sha256: receipt.installed.inventorySha256 })
  await verifyFile({ path: receipt.provenance.buildReceiptFile, bytes: receipt.provenance.bytes, sha256: receipt.provenance.sha256 })
  for (const ref of [receipt.installation, receipt.trust]) assert.equal(await digest(ref.receiptFile), ref.receiptSha256)
  const frozen: Entry[] = JSON.parse(await readFile(receipt.installed.inventoryFile, "utf8"))
  if (receipt.installed.root) {
    assert.deepEqual(await inventory(receipt.installed.root), frozen, "Installed bytes changed between generations")
    await verifyPayload(receipt, receipt.installed.root)
    return
  }
  assert.equal(receipt.launch.executable, receipt.package.path, "AppImage must run the delivered outer executable")
  assert.deepEqual(frozen, manifest.payload, "AppImage expected payload changed")
}

export async function verifyPayload(receipt: InstalledReceipt, root: string): Promise<{ root: string; executable: string; resources: string; cli: string }> {
  const manifest = await readCandidate(receipt.manifest.path)
  await verifyInventory(root, manifest.payload, receipt.target.format)
  const executable = inside(root, receipt.expectedMain.relativePath)
  const cli = inside(root, receipt.cli.relativePath)
  await verifyFile({ path: executable, bytes: receipt.expectedMain.bytes, sha256: receipt.expectedMain.sha256 })
  await verifyFile({ path: cli, bytes: receipt.cli.bytes, sha256: receipt.cli.sha256 })
  assert.equal((await fileReceipt(executable)).sha256, receipt.expectedMain.sha256)
  return { root, executable, resources: inside(root, receipt.resourcesRelativePath), cli }
}
