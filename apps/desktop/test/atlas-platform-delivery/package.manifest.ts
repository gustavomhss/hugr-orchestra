import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import { lstat, readFile, readdir, readlink, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import type { Architecture, Format, Platform, SigningMode } from "./platforms"
import { appId, cellById } from "./platforms"

export type Entry =
  | { path: string; kind: "file"; mode: number; bytes: number; sha256: string }
  | { path: string; kind: "directory"; mode: number }
  | { path: string; kind: "symlink"; mode: number; target: string }

export type FileReceipt = { path: string; bytes: number; sha256: string }
export type CandidateIdentity = {
  source: string
  tree: string
  version: string
  channel: "beta"
  modelsSnapshotSha256: string
  runId: string
  runAttempt: string
  signingMode: SigningMode
}
export type Target = { platform: Platform; arch: Architecture; format: Format }
export type NativeCandidate = {
  schemaVersion: 1
  cellId: string
  candidate: CandidateIdentity
  target: Target
  appId: string
  package: FileReceipt
  expectedMain: { relativePath: string; bytes: number; sha256: string }
  resourcesRelativePath: string
  cli: { target: string; relativePath: string; bytes: number; sha256: string }
  payload: Entry[]
  provenance: FileReceipt
  qualification: "pending-independent-review"
}

export async function digest(file: string) {
  const hash = createHash("sha256")
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest("hex")
}

export async function fileReceipt(file: string): Promise<FileReceipt> {
  assert.ok((await lstat(file)).isFile(), `Expected an original regular file: ${file}`)
  return { path: file, bytes: (await stat(file)).size, sha256: await digest(file) }
}

export function inside(root: string, relative: string) {
  assert.ok(relative && !/[\\\r\n]/.test(relative), "Invalid manifest path")
  assert.ok(!path.isAbsolute(relative) && !relative.split("/").some((part) => part === ".." || part === ""), "Manifest path traversal")
  const result = path.resolve(root, relative)
  assert.ok(result.startsWith(path.resolve(root) + path.sep), "Manifest path escapes its payload")
  return result
}

export async function inventory(root: string, prefix = ""): Promise<Entry[]> {
  const entries = (await readdir(path.join(root, prefix), { withFileTypes: true }))
    .sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
  const rows: Entry[] = []
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    const file = inside(root, relative)
    const info = await lstat(file)
    const mode = info.mode & 0o7777
    if (info.isSymbolicLink()) {
      const target = await readlink(file)
      const resolved = path.resolve(path.dirname(file), target)
      assert.ok(!path.isAbsolute(target) && (resolved === path.resolve(root) || resolved.startsWith(path.resolve(root) + path.sep)), `Payload symlink escapes: ${relative}`)
      rows.push({ path: relative, kind: "symlink", mode, target })
      continue
    }
    if (info.isDirectory()) {
      rows.push({ path: relative, kind: "directory", mode }, ...await inventory(root, relative))
      continue
    }
    assert.ok(info.isFile(), `Unsupported payload entry: ${relative}`)
    rows.push({ path: relative, kind: "file", mode, bytes: info.size, sha256: await digest(file) })
  }
  return rows
}

export async function verifyFile(expected: FileReceipt) {
  const actual = await fileReceipt(expected.path)
  assert.equal(actual.bytes, expected.bytes, `File length changed: ${expected.path}`)
  assert.equal(actual.sha256, expected.sha256, `File bytes changed: ${expected.path}`)
}

export async function writeJSON(file: string, value: unknown) {
  await writeFile(file, JSON.stringify(value, null, 2) + "\n", { flag: "wx" })
  return fileReceipt(file)
}

export function validateCandidate(candidate: NativeCandidate) {
  assert.equal(candidate.schemaVersion, 1)
  const cell = cellById(candidate.cellId)
  assert.deepEqual(candidate.target, { platform: cell.platform, arch: cell.arch, format: cell.format })
  assert.equal(candidate.appId, appId)
  assert.equal(candidate.candidate.channel, "beta")
  assert.match(candidate.candidate.source, /^[a-f0-9]{40}$/)
  assert.match(candidate.candidate.tree, /^[a-f0-9]{40}$/)
  assert.match(candidate.candidate.modelsSnapshotSha256, /^[a-f0-9]{64}$/)
  assert.match(candidate.candidate.version, /^\d+\.\d+\.\d+$/)
  assert.match(candidate.candidate.runId, /^\d+$/)
  assert.match(candidate.candidate.runAttempt, /^\d+$/)
  assert.ok(["signed", "functional"].includes(candidate.candidate.signingMode))
  assert.equal(candidate.qualification, "pending-independent-review")
  assert.ok(candidate.payload.length > 0)
  assert.equal(new Set(candidate.payload.map((entry) => entry.path)).size, candidate.payload.length)
  assert.ok(!candidate.payload.some((entry) => entry.path.endsWith("app-update.yml")), "The beta candidate must not carry an update feed")
  for (const expected of [candidate.expectedMain, candidate.cli]) {
    const entry = candidate.payload.find((entry) => entry.path === expected.relativePath)
    assert.ok(entry?.kind === "file")
    assert.equal(entry.bytes, expected.bytes)
    assert.equal(entry.sha256, expected.sha256)
    if (cell.platform !== "win32") assert.ok(entry.mode & 0o111)
  }
  assert.ok(candidate.payload.some((entry) => entry.kind === "directory" && entry.path === candidate.resourcesRelativePath))
}

export async function readCandidate(file: string): Promise<NativeCandidate> {
  const value: NativeCandidate = JSON.parse(await readFile(file, "utf8"))
  validateCandidate(value)
  return value
}

export async function verifyInventory(root: string, expected: Entry[], format?: Format) {
  const actual = await inventory(root)
  const expectedPaths = new Set(expected.map((entry) => entry.path))
  for (const entry of expected) {
    const observed = actual.find((actual) => actual.path === entry.path)
    // electron-builder 26.15.2 after-install.tpl selects 0755 or 4755 for this one file after testing userns.
    // All file bytes and every other mode remain exact. The consumer separately retains the actual package script.
    if ((format === "deb" || format === "rpm") && entry.path === "chrome-sandbox") {
      assert.ok(entry.kind === "file" && observed?.kind === "file")
      assert.ok([0o755, 0o4755].includes(entry.mode) && [0o755, 0o4755].includes(observed.mode))
      assert.equal((await lstat(inside(root, entry.path))).uid, 0, "Native post-install chrome-sandbox must be root-owned")
      assert.deepEqual({ ...observed, mode: entry.mode }, entry, "Post-install sandbox bytes must remain exact")
      continue
    }
    assert.deepEqual(observed, entry, `Installed payload mismatch: ${entry.path}`)
  }
  const extra = actual.filter((entry) => !expectedPaths.has(entry.path))
  assert.ok(extra.length === 0 || format === "nsis" && extra.every((entry) => entry.kind === "file" && /^Uninstall[^/]*\.exe$/i.test(entry.path)), `Unexpected installed entries: ${extra.map((entry) => entry.path).join(", ")}`)
  return actual
}
