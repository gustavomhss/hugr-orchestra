// @atlas/adapter-io — the existing append-only committed session context log.
// A digest identifies bytes, never permission or a session. Readers must
// name the originating seat AND session; the host proves retrieval authority.

import { createHash, randomUUID } from "node:crypto"
import { closeSync, constants, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync,
  readSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs"
import { dirname, isAbsolute, relative, resolve, sep } from "node:path"
import { eventId, id } from "@atlas/kernel"
import type { Event } from "@atlas/kernel"
import { scrub } from "@atlas/persist"
import { blobPath, contextLogPath } from "./layout.js"

const MAX_REFERENCES = 64
const MAX_BYTES = 2 * 1024 * 1024
const MAX_CHUNK_BYTES = 128 * 1024
const MAX_METADATA_BYTES = 256 * 1024
const HASH = /^[0-9a-f]{64}(?![\s\S])/
const identity = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 256 && !/[\u0000-\u001f\u007f]/.test(value)
const text = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 4096 &&
  Buffer.byteLength(value, "utf8") <= 4096 && Buffer.from(value, "utf8").toString("utf8") === value
const count = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0
const sha256 = (value: string): string => createHash("sha256").update(value, "utf8").digest("hex")
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

export interface ContextReference {
  readonly id: string
  readonly title: string
  readonly first: string
  readonly last: string
  readonly bytes: number
}
export type ContextEvent =
  | { readonly kind: "open"; readonly seat: string; readonly at: string }
  | { readonly kind: "reference"; readonly reference: ContextReference; readonly at: string }
  | { readonly kind: "mask-add"; readonly call: string; readonly reference: string; readonly at: string }
  | { readonly kind: "mask-remove"; readonly call: string; readonly at: string }
export interface ContextArchive {
  readonly references: readonly (ContextReference & { readonly markdown: string })[]
  readonly masks: readonly (readonly [call: string, reference: string])[]
}
export interface ContextFileProof {
  readonly path: string
  readonly bytes: number
  readonly gitSHA1: string
  readonly gitSHA256: string
}
export interface ContextRead {
  readonly seat?: string
  readonly references: readonly ContextReference[]
  readonly masks: readonly (readonly [call: string, reference: string])[]
  readonly rejected: number
}

/** Same credential scrub pass, not a freshness, ownership or privacy grant. */
export function scrubText(value: string): string {
  return new TextDecoder().decode(scrub(new TextEncoder().encode(value)))
}

function keys(value: unknown, expected: readonly string[]): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === expected.length && expected.every((name) => Object.hasOwn(value, name))
}
function reference(value: unknown): value is ContextReference {
  return keys(value, ["id", "title", "first", "last", "bytes"]) && typeof value.id === "string" && HASH.test(value.id) &&
    text(value.title) && identity(value.first) && identity(value.last) && count(value.bytes) && value.bytes <= MAX_CHUNK_BYTES
}
function metadata(value: ContextReference): ContextReference {
  return { id: value.id, title: value.title, first: value.first, last: value.last, bytes: value.bytes }
}
function sameReference(a: ContextReference, b: ContextReference): boolean {
  return a.id === b.id && a.title === b.title && a.first === b.first && a.last === b.last && a.bytes === b.bytes
}
function timestamp(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
}
function validEvent(value: unknown): value is ContextEvent {
  if (value === null || typeof value !== "object") return false
  const o = value as Record<string, unknown>
  if (!timestamp(o.at)) return false
  if (o.kind === "open") return keys(o, ["kind", "seat", "at"]) && identity(o.seat)
  if (o.kind === "reference") return keys(o, ["kind", "reference", "at"]) && reference(o.reference)
  if (o.kind === "mask-add") return keys(o, ["kind", "call", "reference", "at"]) &&
    identity(o.call) && typeof o.reference === "string" && HASH.test(o.reference)
  return o.kind === "mask-remove" && keys(o, ["kind", "call", "at"]) && identity(o.call)
}

/** Bound all file reads, refuse any symlink component and verify a pinned
 * regular fd/readback. Only a genuinely absent component means missing. */
function pathStat(root: string, target: string, file: boolean) {
  const base = resolve(root), path = resolve(target)
  if (realpathSync(base) !== base || !lstatSync(base).isDirectory()) throw new Error("unsafe context root")
  const child = relative(base, path)
  if (!child || isAbsolute(child) || child === ".." || child.startsWith(".." + sep)) throw new Error("unsafe context path")
  let current = base
  const parts = child.split(sep)
  for (const [offset, part] of parts.entries()) {
    current = resolve(current, part)
    let stat
    try { stat = lstatSync(current) } catch (error) {
      if ((error as { code?: unknown }).code === "ENOENT") return undefined
      throw error
    }
    const last = offset === parts.length - 1
    if (stat.isSymbolicLink() || (last && file ? !stat.isFile() : !stat.isDirectory()))
      throw new Error("unsafe context path")
    if (last) return stat
  }
  return undefined
}
function readBounded(root: string, path: string, maximum: number): string | undefined {
  const before = pathStat(root, path, true)
  if (!before) return undefined
  if (before.size > maximum) throw new Error("context byte limit")
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const same = (stat: NonNullable<typeof before>) => stat.isFile() && stat.ino === before.ino && stat.dev === before.dev &&
      stat.size === before.size && stat.mtimeMs === before.mtimeMs && stat.ctimeMs === before.ctimeMs
    if (!same(fstatSync(fd))) throw new Error("context file changed")
    const bytes = Buffer.alloc(before.size + 1)
    let length = 0
    while (length < bytes.length) {
      const size = readSync(fd, bytes, length, bytes.length - length, null)
      if (size === 0) break
      length += size
    }
    const after = pathStat(root, path, true)
    if (length !== before.size || !after || !same(after) || !same(fstatSync(fd))) throw new Error("context file changed")
    return decoder.decode(bytes.subarray(0, length))
  } finally { closeSync(fd) }
}

function decodeLog(raw: string | undefined, seat: string, session: string): ContextRead {
  if (raw === undefined) return { references: [], masks: [], rejected: 0 }
  let rejected = raw.length === 0 || !raw.endsWith("\n") ? 1 : 0
  const seen = new Set<string>()
  const events: Array<{ event: ContextEvent; hash: string }> = []
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue
    try {
      const value: unknown = JSON.parse(line)
      if (!keys(value, ["id", "seq", "nodeKey", "contentHash", "fresh", "supersedes", "payload"]) ||
        typeof value.id !== "string" || seen.has(value.id) || value.seq !== 0 || value.nodeKey !== session ||
        value.fresh !== true || !Array.isArray(value.supersedes) || value.supersedes.length !== 0 ||
        !keys(value.payload, ["session", "event"]) || value.payload.session !== session ||
        !validEvent(value.payload.event)) { rejected++; continue }
      const canonical: Omit<Event, "id"> = { seq: 0, nodeKey: session as NonNullable<Event["nodeKey"]>,
        contentHash: id(value.payload), fresh: true, supersedes: [], payload: value.payload }
      if (value.contentHash !== canonical.contentHash || value.id !== eventId(canonical)) { rejected++; continue }
      seen.add(value.id)
      events.push({ event: value.payload.event, hash: String(canonical.contentHash) })
    } catch { rejected++ }
  }
  events.sort((a, b) => a.event.at < b.event.at ? -1 : a.event.at > b.event.at ? 1 :
    a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0)
  const opened = events.filter(({ event }) => event.kind === "open")
  if (opened.length !== 1 || opened[0]?.event.kind !== "open" || opened[0].event.seat !== seat ||
    events.some(({ event }) => event.at < opened[0]!.event.at)) rejected++
  const references = new Map<string, ContextReference>()
  const masks = new Map<string, string>()
  for (const { event } of events) {
    if (event.kind === "reference") {
      if (references.has(event.reference.id)) rejected++
      else references.set(event.reference.id, event.reference)
    }
    if (event.kind === "mask-add") masks.set(event.call, event.reference)
    if (event.kind === "mask-remove" && !masks.delete(event.call)) rejected++
  }
  if (references.size > MAX_REFERENCES || masks.size > MAX_REFERENCES ||
    [...references.values()].reduce((sum, ref) => sum + ref.bytes, 0) > MAX_BYTES ||
    events.some(({ event }) => event.kind === "mask-add" && !references.has(event.reference))) rejected++
  if (rejected) return { references: [], masks: [], rejected }
  return { seat, references: [...references.values()], masks: [...masks], rejected }
}

function verifiedBody(ref: ContextReference, markdown: unknown): markdown is string {
  return typeof markdown === "string" && markdown.length <= MAX_CHUNK_BYTES &&
    Buffer.byteLength(markdown, "utf8") === ref.bytes && Buffer.from(markdown, "utf8").toString("utf8") === markdown &&
    sha256(markdown) === ref.id && scrubText(markdown) === markdown
}

/** Git hashes the object prefix plus exact UTF-8 file bytes, not the
 * archive's raw content hash. Only deterministic repo-relative paths travel. */
function fileProof(root: string, file: string, body: string): ContextFileProof {
  const path = relative(resolve(root), resolve(file)).split(sep).join("/")
  if (!path.startsWith(".atlas/") || path.split("/").some((part) => !part || part === "." || part === ".."))
    throw new Error("invalid context proof path")
  const bytes = Buffer.from(body, "utf8")
  const prefix = `blob ${bytes.length}\0`
  return { path, bytes: bytes.length,
    gitSHA1: createHash("sha1").update(prefix).update(bytes).digest("hex"),
    gitSHA256: createHash("sha256").update(prefix).update(bytes).digest("hex") }
}

function eventLine(session: string, event: ContextEvent): string {
  const payload = { session, event }
  const line: Omit<Event, "id"> = {
    seq: 0, nodeKey: session as NonNullable<Event["nodeKey"]>, contentHash: id(payload), fresh: true, supersedes: [], payload,
  }
  return JSON.stringify({ ...line, id: eventId(line) }) + "\n"
}

/**
 * Existing low-level metadata-only (commit:false) export is retained. A
 * host-private record commit calls commit:true only after authority checks.
 * Validate every incumbent and prospective record before writing anything;
 * stage bodies and the full candidate append log, publish bodies first,
 * then atomically replace the exact append-only log in exclusive scratch.
 * Any I/O failure is fatal to the caller's record commit; no recovery grant.
 */
export function exportContext(
  repoPath: string, seat: string, session: string, archive: ContextArchive,
  opts: { readonly commit: true; readonly at: string },
): { readonly appended: number; readonly files: readonly ContextFileProof[] }
export function exportContext(
  repoPath: string, seat: string, session: string, archive: ContextArchive,
  opts: { readonly commit: boolean; readonly at: string },
): { readonly appended: number; readonly files?: readonly ContextFileProof[] }
export function exportContext(
  repoPath: string, seat: string, session: string, archive: ContextArchive,
  opts: { readonly commit: boolean; readonly at: string },
): { readonly appended: number; readonly files?: readonly ContextFileProof[] } {
  if (opts.commit && (process.platform === "win32" || !constants.O_NOFOLLOW))
    throw new Error("private context publication is unavailable on this platform")
  if (!identity(seat) || !identity(session) || !timestamp(opts.at) ||
    archive.references.length > MAX_REFERENCES || archive.masks.length > MAX_REFERENCES)
    throw new Error("invalid context archive metadata")
  const path = contextLogPath(repoPath, seat, session)
  const raw = readBounded(repoPath, path, MAX_METADATA_BYTES)
  const current = decodeLog(raw, seat, session)
  if (current.rejected) throw new Error("context incumbent log rejected")
  const known = new Map(current.references.map((ref) => [ref.id, ref]))
  const incoming = new Map<string, ContextReference & { readonly markdown: string }>()
  for (const ref of archive.references) {
    const item = metadata(ref)
    if (!keys(ref, ["id", "title", "first", "last", "bytes", "markdown"]) ||
      !reference(item) || incoming.has(ref.id) || !verifiedBody(item, ref.markdown))
      throw new Error("context chunk does not match its hash or metadata")
    const previous = known.get(ref.id)
    if (previous && !sameReference(previous, item)) throw new Error("context reference conflict")
    incoming.set(ref.id, ref)
    known.set(ref.id, item)
  }
  if (known.size > MAX_REFERENCES || [...known.values()].reduce((sum, ref) => sum + ref.bytes, 0) > MAX_BYTES)
    throw new Error("context archive bound")
  const next = new Map<string, string>()
  for (const pair of archive.masks) {
    if (!Array.isArray(pair) || pair.length !== 2 || !identity(pair[0]) ||
      typeof pair[1] !== "string" || !known.has(pair[1]) || next.has(pair[0])) throw new Error("invalid context mask")
    next.set(pair[0], pair[1])
  }
  const masks = new Map(current.masks)
  const events: ContextEvent[] = [
    ...(current.seat === undefined ? [{ kind: "open" as const, seat, at: opts.at }] : []),
    ...[...incoming.values()].filter((ref) => !current.references.some((old) => old.id === ref.id))
      .map((ref) => ({ kind: "reference" as const, reference: metadata(ref), at: opts.at })),
    ...[...next].filter(([call, ref]) => masks.get(call) !== ref)
      .map(([call, reference]) => ({ kind: "mask-add" as const, call, reference, at: opts.at })),
    ...[...masks.keys()].filter((call) => !next.has(call)).map((call) => ({ kind: "mask-remove" as const, call, at: opts.at })),
  ]
  const updated = (raw ?? "") + events.map((event) => eventLine(session, event)).join("")
  if (Buffer.byteLength(updated) > MAX_METADATA_BYTES) throw new Error("context metadata bound")
  const candidate = decodeLog(updated, seat, session)
  if (candidate.rejected || candidate.seat !== seat || candidate.masks.length !== next.size ||
    candidate.masks.some(([call, ref]) => next.get(call) !== ref)) throw new Error("context append conflict")
  const writes: Array<{ path: string; markdown: string }> = []
  for (const ref of known.values()) {
    const blob = blobPath(repoPath, ref.id)
    const existing = readBounded(repoPath, blob, MAX_CHUNK_BYTES)
    if (existing !== undefined && !verifiedBody(ref, existing)) throw new Error("context incumbent blob rejected")
    if (opts.commit && existing === undefined) {
      const body = incoming.get(ref.id)?.markdown
      if (body === undefined) throw new Error("context incumbent blob unavailable")
      writes.push({ path: blob, markdown: body })
    }
  }
  const staged: string[] = []
  const stage = (file: string, data: string, maximum: number) => {
    const directory = dirname(file)
    if (!pathStat(repoPath, directory, false)) mkdirSync(directory, { recursive: true, mode: 0o700 })
    if (!pathStat(repoPath, directory, false)) throw new Error("context staging unavailable")
    const temporary = resolve(directory, ".context-stage-" + randomUUID())
    const fd = openSync(temporary, "wx", 0o600)
    staged.push(temporary)
    try { writeFileSync(fd, data, "utf8"); fsyncSync(fd) } finally { closeSync(fd) }
    if (readBounded(repoPath, temporary, maximum) !== data) throw new Error("context staged bytes changed")
    return temporary
  }
  try {
    const blobs = writes.map((write) => ({ ...write, staged: stage(write.path, write.markdown, MAX_CHUNK_BYTES) }))
    const log = events.length ? stage(path, updated, MAX_METADATA_BYTES) : undefined
    if (readBounded(repoPath, path, MAX_METADATA_BYTES) !== raw) throw new Error("context log changed")
    for (const blob of blobs) {
      // No clobber of a content-addressed incumbent; an unexpected race
      // fails closed rather than replacing a body.
      if (readBounded(repoPath, blob.path, MAX_CHUNK_BYTES) !== undefined) throw new Error("context blob changed")
      linkSync(blob.staged, blob.path)
      if (readBounded(repoPath, blob.path, MAX_CHUNK_BYTES) !== blob.markdown) throw new Error("context blob publication drift")
    }
    if (log !== undefined) {
      if (readBounded(repoPath, path, MAX_METADATA_BYTES) !== raw) throw new Error("context log changed")
      renameSync(log, path)
      if (readBounded(repoPath, path, MAX_METADATA_BYTES) !== updated) throw new Error("context log publication drift")
    }
    if (!opts.commit) return { appended: events.length }
    const files = contextFileProofs(repoPath, seat, session, [...known.keys()])
    const expectedLog = fileProof(repoPath, path, updated)
    const logProof = files?.[0]
    if (!files || files.length !== known.size + 1 || !logProof || logProof.gitSHA1 !== expectedLog.gitSHA1 ||
      logProof.gitSHA256 !== expectedLog.gitSHA256 || logProof.bytes !== expectedLog.bytes)
      throw new Error("context publication proof unavailable")
    return { appended: events.length, files }
  } finally {
    for (const temporary of staged) {
      try { unlinkSync(temporary) } catch (error) { if ((error as { code?: unknown }).code !== "ENOENT") throw error }
    }
  }
}

export function readContext(repoPath: string, seat: string, session: string): ContextRead {
  try {
    if (!identity(seat) || !identity(session)) throw new Error("invalid context identity")
    return decodeLog(readBounded(repoPath, contextLogPath(repoPath, seat, session), MAX_METADATA_BYTES), seat, session)
  } catch { return { references: [], masks: [], rejected: 1 } }
}

/** Exact origin path only. Complete log, consistent ref and verified regular
 * bytes; caller still must prove current authorization independently. */
export function readContextChunk(
  repoPath: string, seat: string, session: string, ref: string,
): { readonly session: string; readonly reference: ContextReference; readonly markdown: string } | undefined {
  if (process.platform === "win32" || !constants.O_NOFOLLOW || !HASH.test(ref)) return
  try {
    const archive = readContext(repoPath, seat, session)
    if (archive.rejected || archive.seat !== seat) return
    const reference = archive.references.find((item) => item.id === ref)
    if (!reference) return
    const markdown = readBounded(repoPath, blobPath(repoPath, ref), MAX_CHUNK_BYTES)
    if (!verifiedBody(reference, markdown)) return
    return { session, reference, markdown }
  } catch { return undefined }
}

/** Exact existing context log plus selected verified reference bodies, with
 * no scan of other sessions. A content identifier is not committed custody:
 * the host independently matches these Git object proofs to the actual
 * immutable accepted Board bundle. */
export function contextFileProofs(
  repoPath: string, seat: string, session: string, referenceIDs: readonly string[],
): readonly ContextFileProof[] | undefined {
  if (process.platform === "win32" || !constants.O_NOFOLLOW || !identity(seat) || !identity(session) ||
    referenceIDs.length > MAX_REFERENCES || new Set(referenceIDs).size !== referenceIDs.length ||
    referenceIDs.some((ref) => !HASH.test(ref))) return
  try {
    const path = contextLogPath(repoPath, seat, session)
    const raw = readBounded(repoPath, path, MAX_METADATA_BYTES)
    if (raw === undefined) return
    const archive = decodeLog(raw, seat, session)
    if (archive.rejected || archive.seat !== seat) return
    const refs = new Map(archive.references.map((ref) => [ref.id, ref]))
    const proofs = [fileProof(repoPath, path, raw)]
    let bytes = 0
    for (const refID of referenceIDs) {
      const ref = refs.get(refID)
      if (!ref || (bytes += ref.bytes) > MAX_BYTES) return
      const blob = blobPath(repoPath, ref.id)
      const markdown = readBounded(repoPath, blob, MAX_CHUNK_BYTES)
      if (!verifiedBody(ref, markdown)) return
      proofs.push(fileProof(repoPath, blob, markdown))
    }
    if (readBounded(repoPath, path, MAX_METADATA_BYTES) !== raw) return
    return proofs
  } catch { return undefined }
}
