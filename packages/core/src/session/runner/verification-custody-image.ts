// Narrow owner-provided immutable image. No host tree or supplied Git config is read.
import { createHash } from "node:crypto"
import { deflateSync } from "node:zlib"
import { types } from "node:util"
import * as Contract from "./verification-p1b-contract"
import type { VerificationReadPort as ReadPort } from "./verification-read-port"

export const sha256 = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex")
const sha1 = (value: Uint8Array) => createHash("sha1").update(value).digest()
export const maxImageBytes = 2 * 1024 * 1024
const maxFiles = 128
type File = { readonly path: string; readonly bytes: Buffer }
export type Materialization = {
  readonly image: Contract.SealedImage
  readonly files: readonly (readonly [string, string])[]
  readonly directories: readonly string[]
}
const fields = (input: unknown, keys: readonly string[]): Record<string, unknown> => {
  if (!input || typeof input !== "object" || types.isProxy(input) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(input))) throw new Error("image shape")
  const ds = Object.getOwnPropertyDescriptors(input)
  if (Reflect.ownKeys(ds).length !== keys.length || keys.some((key) => !Object.hasOwn(ds, key) || !Object.hasOwn(ds[key]!, "value")))
    throw new Error("image field")
  return Object.fromEntries(keys.map((key) => [key, ds[key]!.value]))
}
const binary = (value: unknown) => {
  if (typeof value !== "string" || value.length > maxImageBytes * 2) throw new Error("image bytes")
  const bytes = Buffer.from(value, "base64")
  if (bytes.toString("base64") !== value) throw new Error("noncanonical base64")
  return bytes
}
const textual = (bytes: Buffer) => {
  const str = bytes.toString("utf8")
  if (!Buffer.from(str).equals(bytes) || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(str)) throw new Error("nontext image")
  return str
}
function snapshot(input: unknown): File[] {
  if (!Array.isArray(input) || types.isProxy(input) || Object.getPrototypeOf(input) !== Array.prototype) throw new Error("image list")
  const ds = Object.getOwnPropertyDescriptors(input) as Record<string, PropertyDescriptor>
  const length = ds.length?.value
  if (!Number.isInteger(length) || length < 1 || length > maxFiles || Reflect.ownKeys(ds).length !== length + 1) throw new Error("image size")
  const out: File[] = []
  let bytes = 0
  for (let i = 0; i < length; i++) {
    if (!Object.hasOwn(ds[i] ?? {}, "value")) throw new Error("image entry")
    const f = fields(ds[i]!.value, ["path", "mode", "bytesBase64"])
    const p = f.path
    // No names that could invoke Git metadata, attributes, excludes, links or ambiguous path interpretation.
    if (typeof p !== "string" || p.length > 180 || !p.split("/").every((s) => /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(s) && !s.endsWith(".")) ||
        f.mode !== "100644" || (i > 0 && out[i - 1]!.path >= p) ||
        out.some((previous) => p.startsWith(previous.path + "/") || p.toLowerCase() === previous.path.toLowerCase() ||
          p.toLowerCase().startsWith(previous.path.toLowerCase() + "/"))) throw new Error("image path")
    const file = binary(f.bytesBase64)
    textual(file)
    bytes += file.length
    if (bytes > maxImageBytes) throw new Error("image size")
    out.push({ path: p, bytes: file })
  }
  return out
}
type ObjType = "blob" | "tree" | "commit"
const gitObject = (objects: Map<string, Buffer>, type: ObjType, contents: Buffer) => {
  const raw = Buffer.concat([Buffer.from(type + " " + contents.length + "\0"), contents])
  const oid = sha1(raw).toString("hex")
  objects.set(oid, deflateSync(raw))
  return oid
}
type Node = Map<string, string | Node>
const tree = (objects: Map<string, Buffer>, entries: readonly File[]) => {
  const root: Node = new Map()
  for (const file of entries) {
    const parts = file.path.split("/")
    let dir = root
    for (const part of parts.slice(0, -1)) {
      if (!dir.has(part)) dir.set(part, new Map())
      const next = dir.get(part)
      if (!(next instanceof Map)) throw new Error("image collision")
      dir = next
    }
    dir.set(parts[parts.length - 1]!, gitObject(objects, "blob", file.bytes))
  }
  const encode = (dir: Node): string => {
    const entries = [...dir].map(([name, node]) => {
      const folder = node instanceof Map
      return { key: name + (folder ? "/" : ""), body: Buffer.concat([Buffer.from((folder ? "40000" : "100644") + " " + name + "\0"),
        Buffer.from(typeof node === "string" ? node : encode(node), "hex")]) }
    }).sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
    return gitObject(objects, "tree", Buffer.concat(entries.map((entry) => entry.body)))
  }
  return encode(root)
}
const indexBytes = (objects: Map<string, Buffer>, entries: readonly File[]) => {
  const header = Buffer.alloc(12)
  header.write("DIRC")
  header.writeUInt32BE(2, 4)
  header.writeUInt32BE(entries.length, 8)
  const raw = Buffer.concat([header, ...entries.map((file) => {
    const p = Buffer.from(file.path)
    const entry = Buffer.alloc((62 + p.length + 8) & ~7)
    // Zero timestamps force Git to examine content, not a host stat cache.
    entry.writeUInt32BE(0o100644, 24)
    entry.writeUInt32BE(file.bytes.length, 36)
    Buffer.from(gitObject(objects, "blob", file.bytes), "hex").copy(entry, 40)
    entry.writeUInt16BE(p.length, 60)
    p.copy(entry, 62)
    return entry
  })])
  return Buffer.concat([raw, sha1(raw)])
}
const samePaths = (a: readonly File[], b: readonly File[]) =>
  a.length === b.length && a.every((file, i) => file.path === b[i]?.path)

export function materialize(input: unknown): Materialization | undefined {
  try {
    const obj = fields(input, ["protocol", "baseCommitBodyBase64", "base", "index", "worktree"])
    if (obj.protocol !== Contract.imageProtocol) return
    const base = snapshot(obj.base), index = snapshot(obj.index), working = snapshot(obj.worktree)
    if (!samePaths(base, index) || !samePaths(base, working)) return
    const body = binary(obj.baseCommitBodyBase64)
    if (body.length > 8192) return
    const commit = textual(body)
    const objects = new Map<string, Buffer>()
    const baseTree = tree(objects, base)
    // Detached commit, including the exact owner-supplied commit body. No Git config or history is accepted.
    if (!commit.startsWith("tree " + baseTree + "\n") ||
        !/^tree [a-f0-9]{40}\n(?:parent [a-f0-9]{40}\n)*author [^\n]+\ncommitter [^\n]+\n\n[\s\S]*$/.test(commit)) return
    const head = gitObject(objects, "commit", body)
    const indexTree = tree(objects, index), candidateTree = tree(objects, working)
    const indexFile = indexBytes(objects, index)
    const changes: ReadPort.BlobProof[] = []
    const records: string[][] = []
    for (const [i, w] of working.entries()) {
      const old = base[i]!, staged = index[i]!
      if (old.bytes.equals(w.bytes)) {
        // Git status and diff HEAD must describe the same path set.
        if (!old.bytes.equals(staged.bytes)) return
        continue
      }
      if (!w.path.endsWith(".json")) return
      const oldObject = gitObject(objects, "blob", old.bytes), newObject = gitObject(objects, "blob", w.bytes)
      changes.push(Object.freeze({ path: w.path, oldMode: "100644", newMode: "100644", oldObject, newObject }))
      records.push([w.path, "100644", sha256(w.bytes)])
    }
    if (!changes.length) return
    const fingerprint = Object.freeze({ head, indexTree, candidateTree, changedPaths: Object.freeze(changes.map((p) => p.path)),
      pathsSha256: sha256(JSON.stringify(records)) })
    const files = new Map<string, Buffer>(working.map((f) => [f.path, f.bytes]))
    files.set(".git/HEAD", Buffer.from(head + "\n"))
    files.set(".git/config", Buffer.from("[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n\tbare = false\n\tlogallrefupdates = false\n"))
    files.set(".git/index", indexFile)
    files.set(".git/refs/heads/candidate-base", Buffer.from(head + "\n"))
    for (const [oid, bytes] of objects) files.set(".git/objects/" + oid.slice(0, 2) + "/" + oid.slice(2), bytes)
    // Canonical manifest contains all materialized bytes, including metadata. No caller storage paths.
    const serialized = Object.freeze([...files].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([path, bytes]) => Object.freeze([path, bytes.toString("base64")] as const)))
    if (Buffer.byteLength(JSON.stringify(serialized)) > 4 * maxImageBytes) return
    const directories = new Set<string>()
    for (const [path] of serialized) {
      const segments = path.split("/")
      for (let end = 1; end < segments.length; end++) directories.add(segments.slice(0, end).join("/"))
    }
    const image = Object.freeze({ protocol: Contract.imageProtocol, imageDigest: sha256(JSON.stringify(serialized)), fingerprint,
      changes: Object.freeze(changes) })
    return Object.freeze({ image, files: serialized, directories: Object.freeze([...directories].sort()) })
  } catch {
    return undefined
  }
}
