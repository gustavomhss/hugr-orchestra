export * as ContinuityArchive from "./archive"

import { createHash, randomUUID } from "node:crypto"
import { constants } from "node:fs"
import fs from "node:fs/promises"
import path from "node:path"
import { Cause, Effect, Option, Schema } from "effect"
import { ToolCallPart, ToolOutput, ToolResultPart } from "@orchestra/llm"
import { exportContext, scrubText } from "@orchestra/atlas-boundary/context"
import { KeyedMutex } from "@orchestra/core/effect/keyed-mutex"
import { Global } from "@orchestra/core/global"
import { RivetAtlas } from "@orchestra/core/rivet-atlas"
import { PROTECTED } from "../masking-rules"
import { ContinuityMaskingV2 } from "./masking"

// On-disk layout: <data>/continuity/<sha256(sessionID)>/{index.json,memory.json,<sha256(markdown)>.md}.
// Ordinary recall is only local to this Session. The separately admitted Board host port may export a
// bounded, independently proven subset into an exclusive private record scratch; no ordinary lookup reads Atlas.

export const PAYLOAD_LIMIT = 32 * 1024
// An absolute end assertion: JavaScript's `$` also accepts a final newline.
export const HASH = /^[0-9a-f]{64}(?![\s\S])/
const SOURCE = /^msg[A-Za-z0-9_-]+(?![\s\S])/
const SESSION = /^ses[A-Za-z0-9_-]+(?![\s\S])/

export class ArchiveError extends Schema.TaggedErrorClass<ArchiveError>()("ContinuityArchiveError", {
  reason: Schema.String,
}) {}

const positive = Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(Number.MAX_SAFE_INTEGER))
const Reference = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(HASH)),
  title: Schema.NonEmptyString,
  first: Schema.String.check(Schema.isPattern(SOURCE)),
  last: Schema.String.check(Schema.isPattern(SOURCE)),
  bytes: positive,
})
export type Reference = typeof Reference.Type
export type Chunk = Reference & { readonly markdown: string }

const Manifest = Schema.Struct({
  version: Schema.Literal(1),
  sessionID: Schema.String.check(Schema.isPattern(SESSION)),
  references: Schema.Array(Reference),
})
// V2 owns only the masks; a legacy working-memory entry in the same file is kept as it is.
const Memory = Schema.Struct({
  version: Schema.Literal(1),
  sessionID: Schema.String,
  entry: Schema.Unknown,
  masks: Schema.Array(Schema.Tuple([Schema.NonEmptyString, Schema.String.check(Schema.isPattern(HASH))])),
})
const decodeManifest = Schema.decodeUnknownOption(Schema.fromJsonString(Manifest), { onExcessProperty: "error" })
const decodeMemory = Schema.decodeUnknownOption(Schema.fromJsonString(Memory), { onExcessProperty: "error" })

const locks = KeyedMutex.makeUnsafe<string>()

export function hash(value: string) {
  return createHash("sha256").update(value).digest("hex")
}

export function fenced(text: string, language = "text") {
  const fence = "`".repeat(Array.from(text.matchAll(/`+/g)).reduce((size, match) => Math.max(size, match[0].length + 1), 3))
  // The extra LF is framing, not part of the captured payload (including CRLF).
  return `${fence}${language}\n${text}\n${fence}`
}

/** Splits text into UTF-8 payloads of at most PAYLOAD_LIMIT bytes without cutting a code point. */
export function split(text: string) {
  const bytes = Buffer.from(text.toWellFormed(), "utf8")
  const result: string[] = []
  for (let start = 0; start < bytes.length; ) {
    let end = Math.min(start + PAYLOAD_LIMIT, bytes.length)
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end--
    result.push(bytes.subarray(start, end).toString("utf8"))
    start = end
  }
  return result
}

/** The archive chunks of one source message's rendered text, one per payload piece, scrubbed before they are hashed. */
export function chunks(sessionID: string, source: string, role: "user" | "assistant", text: string): Chunk[] {
  const pieces = split(scrubText(text))
  return pieces.map((payload, index) => {
    const markdown = render(sessionID, source, role, index + 1, pieces.length, payload)
    return {
      id: hash(markdown),
      title: title(role, source, index + 1, pieces.length),
      first: source,
      last: source,
      bytes: Buffer.byteLength(markdown),
      markdown,
    }
  })
}

/** Publishes chunks under the Session's archive and indexes them; an existing chunk is verified, never rewritten. */
export const publish = Effect.fn("ContinuityArchive.publish")(function* (sessionID: string, values: readonly Chunk[]) {
  if (!SESSION.test(sessionID) || values.some((value) => !SOURCE.test(value.first)))
    return yield* new ArchiveError({ reason: "archive-invalid-identity" })
  const dir = directory(sessionID)
  return yield* locks.withLock(dir)(
    Effect.gen(function* () {
      yield* attempt(() => fs.mkdir(dir, { recursive: true, mode: 0o700 }))
      const retained = yield* index(sessionID)
      const refs = new Map(retained.map((ref) => [ref.id, ref]))
      for (const value of values) {
        const existing = refs.get(value.id)
        if (existing) yield* load(sessionID, existing)
        if (!existing) yield* atomic(dir, `${value.id}.md`, value.markdown)
        refs.set(value.id, { id: value.id, title: value.title, first: value.first, last: value.last, bytes: value.bytes })
      }
      if (refs.size === retained.length) return
      yield* atomic(
        dir,
        "index.json",
        JSON.stringify({ version: 1, sessionID, references: [...refs.values()] }, null, 2) + "\n",
      )
    }),
  )
})

/** The Session's indexed references; none when nothing was archived. */
export const list = Effect.fn("ContinuityArchive.list")(function* (sessionID: string) {
  return yield* index(sessionID)
})

/** One verified local chunk; undefined for an unknown or malformed ID. Never search another Session or Atlas. */
export const read = Effect.fn("ContinuityArchive.read")(function* (sessionID: string, id: string) {
  if (!HASH.test(id)) return undefined
  const ref = (yield* index(sessionID)).find((item) => item.id === id)
  return ref ? yield* load(sessionID, ref) : undefined
})

const skipped = { status: "skipped" } as const
const invalidExport = () => new ArchiveError({ reason: "archive-export-preflight-unavailable" })
const safeCurrent = (request: RivetAtlas.ExportRequest) => Effect.gen(function* () {
  return RivetAtlas.granted(request.grant) && (yield* request.current) && RivetAtlas.granted(request.grant)
}).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(false)))

/** Only the private, explicit host record path. A local archive is not its own authority: every exact stored
 * byte must match a canonical independently settled native tool result. No holes are filled or rewritten. */
export const exportTo = Effect.fn("ContinuityArchive.exportTo")(function* (
  request: RivetAtlas.ExportRequest,
): Effect.fn.Return<RivetAtlas.ExportResult, RivetAtlas.ExportError> {
  // Stage 1 is qualified only where owner/mode and no-follow checks have real POSIX semantics.
  if (process.platform === "win32" || typeof process.getuid !== "function" ||
      !constants.O_NOFOLLOW || !(yield* safeCurrent(request))) return skipped
  const sessionID = request.grant.sessionId
  const archive = yield* Effect.gen(function* () {
    if (!SESSION.test(sessionID)) return undefined
    const held = yield* exportSnapshot(sessionID)
    if (!held || held.masks.length === 0 || held.references.length === 0) return undefined
    const expected = new Map<string, Chunk>()
    let expectedBytes = 0
    for (const [callID, first] of held.masks) {
      if (!(yield* safeCurrent(request))) return undefined
      const source = yield* request.source(callID)
      if (!source || !SOURCE.test(source.messageID) || source.tool.id !== callID ||
          source.tool.state.status !== "completed" || source.tool.provider?.executed === true || PROTECTED.has(source.tool.name) ||
          Buffer.byteLength(JSON.stringify(source.tool)) > RivetAtlas.MAX_METADATA_BYTES)
        return undefined
      const call = ToolCallPart.make({ id: callID, name: source.tool.name, input: source.tool.state.input,
        providerExecuted: source.tool.provider?.executed })
      const result = ToolResultPart.make({ id: callID, name: source.tool.name,
        result: ToolOutput.toResultValue({ structured: source.tool.state.structured, content: source.tool.state.content }),
        providerExecuted: source.tool.provider?.executed })
      // Rendering is the same existing Rivet native lowering used to mask; only compare it, never publish regenerated data.
      const chunks = ContinuityMaskingV2.chunks(sessionID, { messageID: source.messageID, call, result, saved: 0 })
      if (!chunks.length || chunks[0].id !== first || expected.size + chunks.length > RivetAtlas.MAX_REFERENCES) return undefined
      for (const chunk of chunks) {
        expectedBytes += chunk.bytes
        if (expected.has(chunk.id) || chunk.bytes > RivetAtlas.MAX_CHUNK_BYTES || expectedBytes > RivetAtlas.MAX_BYTES)
          return undefined
        expected.set(chunk.id, chunk)
      }
    }
    if (expected.size !== held.references.length || held.references.some((ref) => {
      const item = expected.get(ref.id)
      return !item || item.markdown !== ref.markdown || item.title !== ref.title || item.first !== ref.first ||
        item.last !== ref.last || item.bytes !== ref.bytes
    })) return undefined
    // Read the existing local bytes again after independent source acquisition; no stale projection or moving archive.
    const again = yield* exportSnapshot(sessionID)
    if (!again || JSON.stringify(again) !== JSON.stringify(held)) return undefined
    return held
  }).pipe(Effect.catchCause((cause) => Cause.hasInterrupts(cause) ? Effect.interrupt : Effect.succeed(undefined)))
  if (!archive || !(yield* safeCurrent(request))) return skipped
  // From this boundary on, any failure must abort the exclusive scratch, not be reported as an innocent skip.
  const published = yield* Effect.try({
    try: () => exportContext(request.root, request.grant.member, sessionID,
      { references: archive.references, masks: archive.masks }, { commit: true, at: request.at }),
    catch: () => new RivetAtlas.ExportError({ reason: "archive-export-failed" }),
  })
  const files = published.files
  // The adapter returns actual installed/read-back Git blob identities (including idempotent incumbents).
  // A missing or incomplete publication proof is unsafe after writes have started.
  const segment = (id: string) => encodeURIComponent(id).replaceAll(".", "%2E").replaceAll("*", "%2A")
  const log = ".atlas/members/" + segment(request.grant.member) + "/context/" + segment(sessionID) + ".jsonl"
  const byPath = new Map(files?.map((file) => [file.path, file]))
  const logProof = byPath.get(log)
  if (!files || files.length !== archive.references.length + 1 || byPath.size !== files.length ||
      !logProof || logProof.bytes > RivetAtlas.MAX_METADATA_BYTES || files.some((file) =>
        !Number.isSafeInteger(file.bytes) || file.bytes <= 0 || !/^[a-f0-9]{40}(?![\s\S])/.test(file.gitSHA1) || !HASH.test(file.gitSHA256)))
    return yield* new RivetAtlas.ExportError({ reason: "archive-export-publication-unproven" })
  for (const ref of archive.references) {
    const proof = byPath.get(".atlas/blobs/" + ref.id.slice(0, 2) + "/" + ref.id)
    const header = "blob " + ref.bytes + "\0"
    if (!proof || proof.bytes !== ref.bytes ||
        proof.gitSHA1 !== createHash("sha1").update(header).update(ref.markdown).digest("hex") ||
        proof.gitSHA256 !== createHash("sha256").update(header).update(ref.markdown).digest("hex"))
      return yield* new RivetAtlas.ExportError({ reason: "archive-export-publication-unproven" })
  }
  if (!(yield* safeCurrent(request))) return yield* new RivetAtlas.ExportError({ reason: "archive-export-authorization-changed" })
  return { status: "exported", appended: published.appended, references: archive.references.length,
    bytes: archive.references.reduce((n, ref) => n + ref.bytes, 0), files, current: request.current }
})

/** Strict bounded export-only reads. Local ordinary recall keeps its historical behavior. */
const exportSnapshot = Effect.fnUntraced(function* (sessionID: string) {
  const location = yield* attempt(async () => {
    const base = await fs.realpath(Global.Path.data)
    const parent = path.join(base, "continuity")
    const dir = path.join(parent, hash(sessionID))
    const before = await privateDirectory(parent)
    const identity = await privateDirectory(dir)
    return { parent, dir, before, identity }
  })
  const indexText = yield* boundedText(path.join(location.dir, "index.json"), RivetAtlas.MAX_METADATA_BYTES)
  const memoryText = yield* boundedText(path.join(location.dir, "memory.json"), RivetAtlas.MAX_METADATA_BYTES)
  if (Buffer.byteLength(indexText) + Buffer.byteLength(memoryText) > RivetAtlas.MAX_METADATA_BYTES)
    return yield* invalidExport()
  const decoded = decodeManifest(indexText)
  const saved = decodeMemory(memoryText)
  if (Option.isNone(decoded) || Option.isNone(saved) || decoded.value.sessionID !== sessionID ||
      saved.value.sessionID !== sessionID || indexText !== JSON.stringify(decoded.value, null, 2) + "\n" ||
      memoryText !== JSON.stringify(saved.value)) return yield* invalidExport()
  const refs = decoded.value.references, masks = saved.value.masks
  if (refs.length > RivetAtlas.MAX_REFERENCES || masks.length > RivetAtlas.MAX_REFERENCES ||
      new Set(refs.map((ref) => ref.id)).size !== refs.length || new Set(masks.map(([call]) => call)).size !== masks.length ||
      refs.some((ref) => ref.bytes > RivetAtlas.MAX_CHUNK_BYTES) ||
      refs.reduce((total, ref) => total + ref.bytes, 0) > RivetAtlas.MAX_BYTES) return yield* invalidExport()
  const ids = new Set(refs.map((ref) => ref.id))
  if (masks.some(([call, ref]) => Buffer.byteLength(call) > 256 || !ids.has(ref)) ||
      !(yield* attempt(() => completeDirectory(location.dir, ids)))) return yield* invalidExport()
  const references = yield* Effect.forEach(refs, (ref) => Effect.gen(function* () {
    const markdown = yield* boundedText(path.join(location.dir, ref.id + ".md"), ref.bytes)
    if (Buffer.byteLength(markdown) !== ref.bytes || hash(markdown) !== ref.id || scrubText(markdown) !== markdown)
      return yield* invalidExport()
    return { ...ref, markdown } satisfies Chunk
  }))
  if (!(yield* attempt(async () => sameFile(location.before, await privateDirectory(location.parent)) &&
    sameFile(location.identity, await privateDirectory(location.dir))))) return yield* invalidExport()
  return { references, masks }
})

type FileIdentity = { readonly dev: number; readonly ino: number; readonly size: number; readonly mtimeMs: number; readonly ctimeMs: number }
const sameFile = (left: FileIdentity, right: FileIdentity) => left.dev === right.dev && left.ino === right.ino &&
  left.size === right.size && left.mtimeMs === right.mtimeMs && left.ctimeMs === right.ctimeMs
const ownerOnly = (stat: { readonly uid: number; readonly mode: number }) =>
  stat.uid === process.getuid?.() && (stat.mode & 0o077) === 0
async function privateDirectory(file: string) {
  const stat = await fs.lstat(file)
  if (!stat.isDirectory() || stat.isSymbolicLink() || !ownerOnly(stat)) throw new Error("unsafe archive directory")
  return stat
}
// A partially published, unindexed file is not a complete export snapshot. Iterate a bounded
// directory stream; neither a large directory nor a stale temporary file is materialized.
async function completeDirectory(dir: string, ids: ReadonlySet<string>) {
  const expected = new Set(["index.json", "memory.json", ...Array.from(ids, (id) => id + ".md")])
  const handle = await fs.opendir(dir, { bufferSize: 16 })
  try {
    for (;;) {
      const entry = await handle.read()
      if (!entry) return expected.size === 0
      if (!entry.isFile() || entry.isSymbolicLink() || !expected.delete(entry.name)) return false
    }
  } finally { await handle.close() }
}
/** Limit the actual read, not just the declared length. Do not traverse links or accept replaced/invalid UTF-8 bytes. */
const boundedText = (file: string, cap: number) => attempt(async () => {
  const before = await fs.lstat(file)
  if (!before.isFile() || before.isSymbolicLink() || !ownerOnly(before) || before.nlink !== 1 ||
      before.size < 0 || before.size > cap) throw new Error("unsafe archive file")
  const handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const opened = await handle.stat()
    if (!sameFile(before, opened) || !opened.isFile() || !ownerOnly(opened) || opened.nlink !== 1)
      throw new Error("archive changed")
    const buffer = Buffer.alloc(cap + 1)
    let read = 0
    while (read < buffer.length) {
      const item = await handle.read(buffer, read, buffer.length - read, read)
      if (item.bytesRead === 0) break
      read += item.bytesRead
    }
    if (read !== before.size || read > cap || !sameFile(before, await handle.stat()) ||
        !sameFile(before, await fs.lstat(file))) throw new Error("archive changed")
    return new TextDecoder("utf8", { fatal: true, ignoreBOM: true }).decode(buffer.subarray(0, read))
  } finally { await handle.close() }
})

/** Masked tool calls and the reference holding their full output. */
export const readMasks = Effect.fn("ContinuityArchive.readMasks")(function* (sessionID: string) {
  return (yield* memory(sessionID))?.masks.map(([call, reference]) => [call, reference] as const) ?? []
})

export const writeMasks = Effect.fn("ContinuityArchive.writeMasks")(function* (
  sessionID: string,
  masks: ReadonlyArray<readonly [string, string]>,
) {
  const dir = directory(sessionID)
  return yield* locks.withLock(dir)(
    Effect.gen(function* () {
      yield* attempt(() => fs.mkdir(dir, { recursive: true, mode: 0o700 }))
      const entry = (yield* memory(sessionID))?.entry ?? null
      yield* atomic(dir, "memory.json", JSON.stringify({ version: 1, sessionID, entry, masks }))
    }),
  )
})

function directory(sessionID: string) {
  return path.join(Global.Path.data, "continuity", hash(sessionID))
}

function title(role: string, source: string, piece: number, total: number) {
  return `${role} message ${source} (continuation ${piece}/${total})`
}

function render(sessionID: string, source: string, role: string, piece: number, total: number, payload: string) {
  return [
    `# ${title(role, source, piece, total)}`,
    "",
    `Session: ${sessionID}`,
    `First source: ${source}`,
    `Last source: ${source}`,
    `Role: ${role}`,
    `Continuation: ${piece}/${total}`,
    `Payload bytes: ${Buffer.byteLength(payload)}`,
    "",
    fenced(payload, "markdown"),
    "",
  ].join("\n")
}

const index = Effect.fnUntraced(function* (sessionID: string) {
  const text = yield* readText(path.join(directory(sessionID), "index.json"))
  if (text === undefined) return [] as Reference[]
  const manifest = decodeManifest(text)
  if (Option.isNone(manifest) || manifest.value.sessionID !== sessionID)
    return yield* new ArchiveError({ reason: "archive-corrupt-index" })
  return [...manifest.value.references]
})

const memory = Effect.fnUntraced(function* (sessionID: string) {
  const text = yield* readText(path.join(directory(sessionID), "memory.json"))
  if (text === undefined) return undefined
  const stored = decodeMemory(text)
  if (Option.isNone(stored) || stored.value.sessionID !== sessionID)
    return yield* new ArchiveError({ reason: "archive-corrupt-memory" })
  return stored.value
})

const load = Effect.fnUntraced(function* (sessionID: string, ref: Reference) {
  const markdown = yield* readText(path.join(directory(sessionID), `${ref.id}.md`))
  if (markdown === undefined) return yield* new ArchiveError({ reason: "archive-unavailable" })
  if (hash(markdown) !== ref.id || Buffer.byteLength(markdown) !== ref.bytes)
    return yield* new ArchiveError({ reason: "archive-corrupt-hash" })
  return { ...ref, markdown } satisfies Chunk
})

const readText = (file: string) =>
  attempt(() => fs.readFile(file, "utf8")).pipe(
    Effect.catch((error) => (error.reason === "archive-missing" ? Effect.succeed(undefined) : Effect.fail(error))),
  )

// Write a private temporary file, flush it, then rename it over the target: readers see the old or the new file.
const atomic = (dir: string, name: string, content: string) => {
  const temp = path.join(dir, `.archive-${randomUUID()}.tmp`)
  return attempt(async () => {
    const handle = await fs.open(temp, "wx", 0o600)
    await handle
      .writeFile(content, "utf8")
      .then(() => handle.sync())
      .finally(() => handle.close())
    await fs.rename(temp, path.join(dir, name))
  }).pipe(Effect.ensuring(Effect.promise(() => fs.rm(temp, { force: true }))))
}

function attempt<A>(body: () => Promise<A>) {
  return Effect.tryPromise({
    try: body,
    catch: (error) =>
      new ArchiveError({
        reason:
          error instanceof Error && "code" in error && error.code === "ENOENT" ? "archive-missing" : "archive-unavailable",
      }),
  })
}
