import { createHash } from "node:crypto"
import { createReadStream } from "node:fs"
import { lstat, readFile, readdir, readlink } from "node:fs/promises"
import path from "node:path"

export type Entry =
  | { path: string; kind: "file"; mode: number; bytes: number; sha256: string }
  | { path: string; kind: "directory"; mode: number }
  | { path: string; kind: "symlink"; mode: number; target: string }

export async function digest(file: string) {
  const hash = createHash("sha256")
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest("hex")
}

export async function inventory(root: string, prefix = ""): Promise<Entry[]> {
  const entries = await readdir(path.join(root, prefix), { withFileTypes: true })
  const sorted = entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
  const rows: Entry[] = []
  for (const entry of sorted) {
    if (/[\r\n\\]/.test(entry.name)) throw new Error("CANDIDATE_UNSAFE_FILENAME")
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    // Its exact bytes are pinned separately by the archive receipt, without a self-referential digest.
    if (relative === "CANDIDATE.json") continue
    const file = path.join(root, relative)
    const stat = await lstat(file)
    const mode = stat.mode & 0o7777
    if (stat.isSymbolicLink()) {
      const target = await readlink(file)
      const resolved = path.resolve(path.dirname(file), target)
      if (path.isAbsolute(target) || !resolved.startsWith(path.resolve(root) + path.sep))
        throw new Error(`CANDIDATE_SYMLINK_ESCAPES: ${relative}`)
      rows.push({ path: relative, kind: "symlink", mode, target })
      continue
    }
    if (stat.isDirectory()) {
      rows.push({ path: relative, kind: "directory", mode }, ...await inventory(root, relative))
      continue
    }
    if (!stat.isFile()) throw new Error(`CANDIDATE_SPECIAL_FILE: ${relative}`)
    rows.push({ path: relative, kind: "file", mode, bytes: stat.size, sha256: await digest(file) })
  }
  return rows
}

export type Candidate = {
  schemaVersion: 1
  candidateId: string
  source: string
  tree: string
  run: string
  attempt: string
  version: string
  channel: "beta"
  platform: "linux"
  arch: "x64"
  executable: string
  modelsSnapshotSha256: string
  qualification: "pending-independent-review"
  files: Entry[]
}

export async function verifyDirectory(root: string, manifest: string) {
  if (await readFile(path.join(root, "CANDIDATE.json"), "utf8") !== manifest)
    throw new Error("CANDIDATE_MANIFEST_BYTES_CHANGED")
  const expected = JSON.parse(manifest) as Candidate
  if (expected.schemaVersion !== 1 || expected.channel !== "beta" || expected.platform !== "linux" || expected.arch !== "x64" ||
    !/^[a-f0-9]{40}$/.test(expected.source) || expected.qualification !== "pending-independent-review")
    throw new Error("CANDIDATE_IDENTITY_INVALID")
  const actual = await inventory(root)
  if (JSON.stringify(actual) !== JSON.stringify(expected.files)) throw new Error("CANDIDATE_INVENTORY_MISMATCH")
  const executable = actual.find((entry) => entry.path === expected.executable)
  if (executable?.kind !== "file" || !(executable.mode & 0o111)) throw new Error("CANDIDATE_EXECUTABLE_INVALID")
  if (actual.some((entry) => entry.path.endsWith("/app-update.yml"))) throw new Error("CANDIDATE_HAS_UPDATE_FEED")
  return expected
}
