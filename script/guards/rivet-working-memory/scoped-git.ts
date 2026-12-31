/** V2 read-only Git object and policy custody. No refs are selected by this
 * module. Hosted selection supplies authenticated immutable receipts separately. */
import { createHash } from "node:crypto"
import { existsSync, lstatSync, realpathSync, type BigIntStats } from "node:fs"
import path from "node:path"
import { protectedPath } from "./contract"

export const ledgerPath = "modules/atlas/docs/genesis-maintenance/updates.json"
export const scopedDir = "docs/specs/rivet/working-memory-decisions/"
export const legacyPath = "docs/specs/rivet/working-memory-change-decision.json"
export type Entry = Readonly<{ mode: string; type: string; oid: string }>
export type Tree = ReadonlyMap<string, Entry>
export type Image = Readonly<{ mode: "100644" | "100755"; oid: string }> | null
export type Payload = Readonly<{ path: string; before: Image; after: Image }>
export function requireScope(value: unknown, reason: string): asserts value {
  if (!value) throw new Error("Scoped Rivet refusal: " + reason)
}
export const sha256 = (value: Uint8Array | string) => createHash("sha256").update(value).digest("hex")
export const oid = (value: unknown): string => {
  requireScope(typeof value === "string" && /^[a-f0-9]{40}$/.test(value), "invalid immutable Git object ID")
  return value
}
export const digest = (value: unknown): string => {
  requireScope(typeof value === "string" && /^[a-f0-9]{64}$/.test(value), "invalid SHA256")
  return value
}
export function utf8(bytes: Uint8Array) {
  // ignoreBOM=true preserves a leading BOM rather than silently discarding
  // authenticated Git bytes. Canonical text records never allow it.
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)
  requireScope(!text.startsWith("\uFEFF"), "UTF-8 BOM is not canonical")
  const roundtrip = new TextEncoder().encode(text)
  requireScope(roundtrip.length === bytes.length && roundtrip.every((byte,i)=>byte===bytes[i]), "UTF-8 byte roundtrip differs")
  return text
}
export function canonical(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "string") return JSON.stringify(value)
  if (typeof value === "number") {
    requireScope(Number.isSafeInteger(value), "noncanonical number")
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]"
  requireScope(value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype, "invalid canonical JSON object")
  const record = value as Record<string, unknown>
  return "{" + Object.keys(record).sort().map(key => JSON.stringify(key) + ":" + canonical(record[key])).join(",") + "}"
}
export function exactKeys(value: unknown, keys: readonly string[]): Record<string, unknown> {
  requireScope(value && typeof value === "object" && !Array.isArray(value), "missing JSON record")
  const r = value as Record<string, unknown>
  requireScope(Object.keys(r).sort().join("\0") === [...keys].sort().join("\0"), "unexpected JSON fields")
  return r
}
export const equal = (a: Entry | undefined, b: Entry | undefined) =>
  !a ? !b : !!b && a.mode === b.mode && a.type === b.type && a.oid === b.oid
const windowsDevice = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9]|conin\$|conout\$)(?:\.|$)/iu
const aliasComponent = (part: string) => part.normalize("NFKC").toUpperCase().toLowerCase().split(":")[0]!.replace(/[. ]+$/u,"")
const aliasPath = (file:string) => file.split("/").map(aliasComponent).join("/")
export function validPath(file: string) {
  requireScope(/^[A-Za-z0-9_./@+\-]+$/.test(file) && !file.startsWith("/") &&
    !file.split("/").some(part => !part || part.length > 255 || part.endsWith(".") || aliasComponent(part) === ".git" || windowsDevice.test(part)),
  "unsupported portable scoped path: " + file)
}
/** Test components against every peer path, including Windows case-folded
 * directory aliases, DOS names/trailing-dot or stream aliases and ambiguous
 * 8.3 short names. We do not claim the entire unrelated tree is portable. */
export function assertPortableAgainst(file: string, ...trees: Tree[]) {
  validPath(file)
  const names = file.split("/")
  for (const t of trees) for (const peer of t.keys()) {
    if (peer===file) continue
    const parts=peer.split("/")
    for (let i=0;i<Math.min(names.length,parts.length);i++) {
      const wanted=names[i]!,actual=parts[i]!
      if (aliasComponent(wanted)!==aliasComponent(actual)) {
        // Short names may identify a sibling regardless of its long spelling;
        // refuse rather than attempting to infer Windows volume alias rules.
        requireScope(!/~[0-9]+(?:\.|$)/iu.test(actual), "ambiguous short-name alias beside "+file)
        break
      }
      requireScope(wanted===actual, "portable component alias conflict: "+file)
      requireScope(i<Math.min(names.length,parts.length)-1 || names.length===parts.length, "portable file/directory conflict: "+file)
    }
  }
}
export function regular(entry: Entry | undefined): Image {
  if (!entry) return null
  requireScope(entry.type === "blob" && (entry.mode === "100644" || entry.mode === "100755"), "unsupported Git object/mode")
  return { mode: entry.mode, oid: oid(entry.oid) }
}
export const entryOf = (image: Exclude<Image, null>): Entry => ({ ...image, type: "blob" })
export const blobOID = (data: Uint8Array) => createHash("sha1").update("blob " + data.length + "\0").update(data).digest("hex")
export function changed(a: Tree, b: Tree) {
  return [...new Set([...a.keys(), ...b.keys()])].filter(file => !equal(a.get(file), b.get(file))).sort()
}
export function payload(a: Tree, b: Tree, recordPath?: string): Payload[] {
  const changes = changed(a, b).filter(file => file !== ledgerPath && file !== recordPath)
  requireScope(changes.length > 0, "empty technical payload")
  const result = changes.map(file => {
    validPath(file)
    requireScope(file !== legacyPath && !file.startsWith(scopedDir), "historical decision modification")
    const before = regular(a.get(file)), after = regular(b.get(file))
    requireScope(!(before && after && before.mode !== after.mode), "mode changes require a new V1 qualification")
    return { path: file, before, after }
  })
  const removed = new Set(result.filter(row => !row.after).map(row => row.before?.oid))
  requireScope(!result.some(row => !row.before && removed.has(row.after?.oid)), "ambiguous move/rename")
  const names = new Set<string>()
  for (const row of result) {
    const key = row.path.toLowerCase()
    requireScope(!names.has(key), "ambiguous case-folded scope")
    names.add(key)
    assertPortableAgainst(row.path,a,b)
  }
  return result
}
/** Policy closure for this deterministic selector, not the native product
 * dependency closure. New policy inputs and unknown root controls change the
 * digest. Native qualification is NEVER reused by V2. Historical decisions
 * and the derived Genesis ledger are not executable policy. */
export function policyPath(file: string) {
  if (file === legacyPath || file === ledgerPath || file.startsWith(scopedDir)) return false
  const normalized=aliasPath(file)
  return protectedPath(file) || protectedPath(normalized) || !file.includes("/") ||
    [".github/", "script/", "packages/script/", "native/", "nix/", "patches/", "tooling/", ".husky/",
      "modules/atlas/harness/", "modules/atlas/scripts/", "modules/atlas/docs/genesis-maintenance/",
      "docs/specs/rivet/", ".orchestra/skills/guardrail-usage/", "packages/core/src/permission/", "packages/core/src/config/upgrade/permission.ts"].some(prefix => normalized.startsWith(prefix)) ||
    /(?:^|\/)(?:permissions?|authorization|authority)(?:[./-]|$)/iu.test(normalized) ||
    /(?:^|\/)(?:AGENTS\.md|CODEOWNERS|Cargo\.(?:toml|lock)|rust-toolchain(?:\.toml)?|flake\.(?:nix|lock)|\.cargo\/config(?:\.toml)?|\.tool-versions|Dockerfile|\.node-version|\.python-version)$/iu.test(normalized)
}
export function policyDigest(tree: Tree) {
  const required = [
    "AGENTS.md", "bun.lock", "package.json", ".github/workflows/guards.yml", ".github/workflows/atlas-freshness.yml",
    "script/guards/rules/protected-paths.toml", "script/guards/rivet-working-memory/run.ts",
    "script/guards/rivet-working-memory/contract.ts", "script/guards/rivet-working-memory/mutations.json",
    "modules/atlas/harness/gates/genesis_freshness.py",
  ]
  for (const file of required) requireScope(tree.get(file)?.mode === "100644" && tree.get(file)?.type === "blob", "missing ordinary policy file: " + file)
  return sha256(canonical([...tree].filter(([file]) => policyPath(file)).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([file, item]) => [file, item])))
}
/** A Windows Git/realpath spelling mismatch is never permission to fold
 * names or accept a different repository. Require the same actual directory
 * identity, with native integer precision and nonzero identity witnesses. */
export function samePhysicalRoot(a: BigIntStats, b: BigIntStats) {
  return a.isDirectory() && b.isDirectory() && !a.isSymbolicLink() && !b.isSymbolicLink() &&
    typeof a.dev === "bigint" && typeof b.dev === "bigint" && a.dev !== 0n && b.dev !== 0n &&
    typeof a.ino === "bigint" && typeof b.ino === "bigint" && a.ino !== 0n && b.ino !== 0n &&
    typeof a.birthtimeNs === "bigint" && typeof b.birthtimeNs === "bigint" && a.birthtimeNs !== 0n && b.birthtimeNs !== 0n &&
    a.dev === b.dev && a.ino === b.ino && a.birthtimeNs === b.birthtimeNs
}
export class ScopedGit {
  readonly cwd: string
  readonly binary: string
  constructor(cwd: string, binary: string) {
    requireScope(path.isAbsolute(cwd) && path.isAbsolute(binary) && existsSync(binary), "absolute trusted Git and checkout required")
    this.cwd = realpathSync(cwd)
    this.binary = realpathSync(binary)
    // Preserve the exact POSIX check. On Windows only, capture the requested
    // directory before Git; differently spelled realpaths must demonstrate the
    // same physical directory both after Git and at the final reobservation.
    const before = process.platform === "win32" ? lstatSync(this.cwd, { bigint: true }) : undefined
    const reported = utf8(this.read("rev-parse", "--show-toplevel")).trim()
    requireScope(path.isAbsolute(reported), "unexpected repository root")
    const canonical = realpathSync(reported)
    const same = canonical === this.cwd || (before !== undefined &&
      samePhysicalRoot(before, lstatSync(canonical, { bigint: true })) &&
      samePhysicalRoot(before, lstatSync(this.cwd, { bigint: true })))
    requireScope(same, "unexpected repository root")
    this.checkNoGrafts()
  }
  read(...args: string[]) {
    // Do not accept GIT_DIR/index/object overrides or replacement objects.
    const env = { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", SystemRoot: process.env.SystemRoot ?? "",
      GIT_NO_REPLACE_OBJECTS: "1", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
      GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1" }
    const result = Bun.spawnSync([this.binary, "-c", "core.fsmonitor=false", "-c", "core.ignoreStat=false", ...args], { cwd: this.cwd, env })
    requireScope(result.exitCode === 0, "Git receipt failed: " + args[0])
    return result.stdout
  }
  private checkNoGrafts() {
    const file=utf8(this.read("rev-parse","--path-format=absolute","--git-path","info/grafts")).trim()
    requireScope(path.isAbsolute(file) && !existsSync(file), "Git grafts are unsupported")
  }
  private header(commit: string) {
    this.checkNoGrafts()
    const bytes=this.read("cat-file","commit",oid(commit))
    requireScope(createHash("sha1").update("commit "+bytes.length+"\0").update(bytes).digest("hex")===commit, "raw commit object identity mismatch")
    const end=Buffer.from(bytes).indexOf("\n\n")
    requireScope(end>0 && end<=64*1024,"missing or oversized raw commit header")
    const lines=utf8(bytes.subarray(0,end)).split("\n")
    const first=/^tree ([a-f0-9]{40})$/.exec(lines[0]!)
    requireScope(first,"invalid raw commit tree header")
    const parents:string[]=[]
    let i=1
    for (;i<lines.length&&lines[i]!.startsWith("parent ");i++) {
      const p=/^parent ([a-f0-9]{40})$/.exec(lines[i]!)
      requireScope(p&&parents.length<256&&!parents.includes(p[1]!),"ambiguous or oversized raw commit parent list")
      parents.push(p[1]!)
    }
    requireScope(lines.slice(i).every(line=>!line.startsWith("parent ")&&!line.startsWith("tree ")),"ambiguous raw commit header")
    return {tree:first[1]!,parents}
  }
  parents(commit: string) { return this.header(commit).parents }
  tree(commit: string): Tree {
    const raw = utf8(this.read("ls-tree", "--full-tree", "-r", "-z", this.header(commit).tree))
    requireScope(raw.endsWith("\0"), "unterminated Git tree")
    const entries = new Map<string, Entry>()
    for (const row of raw.slice(0, -1).split("\0")) {
      const match = /^([0-7]{6}) (blob|commit) ([a-f0-9]{40})\t(.+)$/su.exec(row)
      requireScope(match && !entries.has(match[4]), "ambiguous Git tree entry")
      entries.set(match[4], { mode: match[1], type: match[2], oid: match[3] })
    }
    return entries
  }
  blob(item: Entry | undefined) {
    requireScope(item?.mode === "100644" && item.type === "blob", "expected ordinary text blob")
    const bytes = this.read("cat-file", "blob", oid(item.oid))
    requireScope(blobOID(bytes) === item.oid, "Git blob bytes mismatch")
    return utf8(bytes)
  }
  checkAncestor(a: string, b: string) {
    const anchor=oid(a), queue=[oid(b)], seen=new Set<string>()
    // Walk authenticated raw headers, not %P or merge-base, both of which
    // can be influenced by graft/shallow metadata. Refuse deep/unknown ancestry.
    for (let i=0;i<queue.length;i++) {
      const current=queue[i]!
      if (seen.has(current)) continue
      requireScope(seen.size<256,"raw ancestry exceeds bounded scope")
      seen.add(current)
      const header=this.header(current)
      if (current===anchor) return
      for (const parent of header.parents) if (!seen.has(parent)) queue.push(parent)
    }
    throw new Error("Scoped Rivet refusal: approval anchor not raw ancestor of live base")
  }
  /** Verify a forward-only base corridor, including all newly reachable side
   * parents. knownPast contains only the anchor and raw ancestors established
   * by earlier successful advances in this same preview. A side branch from
   * an older, unproven fork point is an explicit HOLD, not inferred safe. */
  checkIndependentAdvance(older: string, newer: string, forbidden: ReadonlySet<string>,
    knownPast: ReadonlySet<string>, limit: number) {
    oid(older); oid(newer)
    requireScope(older!==newer && knownPast.has(older) && !knownPast.has(newer),
      "carrier base must advance strictly")
    const headers=new Map<string,string[]>()
    const parents=(commit:string)=>{
      requireScope(!forbidden.has(commit), "approved head entered independent base ancestry")
      const prior=headers.get(commit)
      if(prior) return prior
      requireScope(!knownPast.has(commit) && headers.size<limit, "raw base ancestry exceeds bounded scope")
      const next=this.parents(commit)
      requireScope(next.length>0, "independent base side ancestry has no proven boundary")
      headers.set(commit,next)
      return next
    }
    // Require the previous base on the actual first-parent lineage rather
    // than accepting a fork that merely merged it as a second parent.
    const firstParent=new Set<string>()
    for(let cursor=newer;cursor!==older;) {
      requireScope(!knownPast.has(cursor) && !firstParent.has(cursor), "carrier base is not a first-parent advance")
      firstParent.add(cursor)
      cursor=parents(cursor)[0]!
    }
    const queue=[newer], seen=new Set<string>()
    for(let i=0;i<queue.length;i++) {
      const current=queue[i]!
      requireScope(!forbidden.has(current), "approved head entered independent base ancestry")
      if(knownPast.has(current)||seen.has(current)) continue
      seen.add(current)
      queue.push(...parents(current))
    }
    return [...headers.keys()]
  }
  checkCheckout(candidate: string) {
    requireScope(utf8(this.read("rev-parse", "HEAD")).trim() === oid(candidate), "checkout differs from hosted virtual")
    const flags = utf8(this.read("ls-files", "-v", "-z")).split("\0").filter(Boolean)
    requireScope(flags.length > 0 && flags.every(row => row.startsWith("H ")), "untrusted index flags")
    requireScope(!utf8(this.read("status", "--porcelain", "--untracked-files=no")).trim(), "tracked checkout changed")
  }
}
