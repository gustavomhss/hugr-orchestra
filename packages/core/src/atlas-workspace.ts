import { AtlasScreenMapDocument } from "@orchestra/schema/atlas-screen-map"
export * as AtlasWorkspace from "./atlas-workspace"

import { AtlasFlowDocument, AtlasProposalDocument, narrativeIssues } from "@orchestra/schema/atlas-narrative"
import { readDigest } from "@orchestra/atlas-boundary/surface"
import {
  AtlasWorkspaceArtifact,
  AtlasWorkspaceContent,
  AtlasWorkspaceIndex,
  AtlasWorkspaceLabel,
  AtlasWorkspaceSave,
} from "@orchestra/schema/atlas-workspace"
import type {
  AtlasWorkspaceListResult,
  AtlasWorkspaceReadResult,
  AtlasWorkspaceWriteResult,
} from "@orchestra/schema/atlas-workspace"
import { Effect, Schema } from "effect"
import { constants } from "node:fs"
import fs from "node:fs/promises"
import path from "node:path"
import { createHash, randomUUID } from "node:crypto"
import { Flock } from "./util/flock"

export class Unavailable extends Schema.TaggedErrorClass<Unavailable>()("AtlasWorkspace.Unavailable", {
  message: Schema.String,
}) {}

export type Binding = { readonly data: string; readonly projectId: string; readonly accessContextId: string }
const MAX_OBJECT_BYTES = 4 * 1024 * 1024
const MAX_INDEX_BYTES = 2 * 1024 * 1024
const MAX_ENTRIES = 5000
const Digest = /^[0-9a-f]{64}$/

type Unsupported = { readonly state: "unsupported"; readonly schemaVersion: number }

/** Local immutable workspace objects are scoped by the host's project, never by a client-supplied path. */
export function open(binding: Binding) {
  const run = <A>(body: () => Promise<A>) =>
    Effect.tryPromise({
      try: body,
      catch: (error) =>
        new Unavailable({ message: error instanceof Error ? error.message : "Atlas workspace unavailable" }),
    })
  const write = <A>(body: (root: string) => Promise<A>) =>
    Effect.scoped(
      Effect.gen(function* () {
        const root = yield* run(() => directory(binding, true))
        yield* Flock.exclusive(`atlas-workspace:${binding.projectId}`, {
          dir: path.join(root, "locks"),
          timeoutMs: 15_000,
        }).pipe(
          Effect.mapError(() => new Unavailable({ message: "Atlas workspace is busy or its lock is unavailable" })),
        )
        return yield* run(() => body(root))
      }),
    )
  return {
    list: (): Effect.Effect<AtlasWorkspaceListResult, Unavailable> =>
      run(async () => {
        const root = await directory(binding, false)
        const index = await loadIndex(root, binding.projectId)
        if ("state" in index) return index
        return { state: "ok", revision: index.revision, entries: index.entries }
      }),
    read: (artifactId: string): Effect.Effect<AtlasWorkspaceReadResult, Unavailable> =>
      run(async () => {
        if (!Digest.test(artifactId)) return { state: "missing", artifactId }
        return loadArtifact(await directory(binding, false), binding, artifactId)
      }),
    save: (input: AtlasWorkspaceSave): Effect.Effect<AtlasWorkspaceWriteResult, Unavailable> =>
      write(async (root) => {
        const decoded = Schema.decodeUnknownSync(AtlasWorkspaceSave)(input)
        if (!decoded.title.trim()) throw new Error("Atlas artifact title is required")
        validateContent(decoded)
        const index = await loadIndex(root, binding.projectId)
        if ("state" in index) return index
        const content = Schema.decodeUnknownSync(AtlasWorkspaceContent)(decoded)
        const body = {
          ...content,
          schemaVersion: 1 as const,
          projectId: binding.projectId,
          accessContextId: binding.accessContextId,
        }
        const artifact = Schema.decodeUnknownSync(AtlasWorkspaceArtifact)({ ...body, artifactId: readDigest(body) })
        const existing = index.entries.find((entry) => entry.artifactId === artifact.artifactId)
        if (existing) {
          const stored = await loadArtifact(root, binding, artifact.artifactId)
          if (stored.state !== "ok") throw new Error("Indexed Atlas artifact is missing or unsupported")
          return { state: "ok", artifactId: artifact.artifactId, revision: index.revision, reconciled: true }
        }
        if (decoded.expectedRevision !== index.revision)
          return { state: "conflict", currentRevision: index.revision, reason: "collection-revision-changed" }
        if (index.entries.length >= MAX_ENTRIES) throw new Error("Atlas workspace collection limit reached")
        // A producer execution is one immutable intent; new executions must have a new executionId.
        for (const entry of index.entries) {
          const stored = await loadArtifact(root, binding, entry.artifactId)
          if (stored.state !== "ok") throw new Error("Existing Atlas artifact cannot be validated")
          if (
            stored.artifact.provenance.producer === artifact.provenance.producer &&
            stored.artifact.provenance.executionId === artifact.provenance.executionId
          )
            return {
              state: "conflict",
              currentRevision: index.revision,
              reason: "execution-id-reused-with-different-content",
            }
        }
        await publish(
          path.join(root, "objects", `${artifact.artifactId}.json`),
          canonical(artifact),
          false,
          MAX_OBJECT_BYTES,
        )
        const revision = index.revision + 1
        await publish(
          path.join(root, "index.json"),
          canonical({
            ...index,
            revision,
            entries: [
              ...index.entries,
              {
                artifactId: artifact.artifactId,
                kind: artifact.kind,
                title: decoded.title.trim(),
                updatedAt: new Date().toISOString(),
              },
            ],
          }),
          true,
          MAX_INDEX_BYTES,
        )
        return { state: "ok", artifactId: artifact.artifactId, revision, reconciled: false }
      }),
    label: (artifactId: string, input: AtlasWorkspaceLabel): Effect.Effect<AtlasWorkspaceWriteResult, Unavailable> =>
      write(async (root) => {
        const decoded = Schema.decodeUnknownSync(AtlasWorkspaceLabel)(input)
        const index = await loadIndex(root, binding.projectId)
        if ("state" in index) return index
        if (!Digest.test(artifactId) || !index.entries.some((entry) => entry.artifactId === artifactId))
          return { state: "missing", artifactId }
        if (decoded.expectedRevision !== index.revision)
          return { state: "conflict", currentRevision: index.revision, reason: "collection-revision-changed" }
        if (!decoded.title.trim()) throw new Error("Atlas artifact title is required")
        const stored = await loadArtifact(root, binding, artifactId)
        if (stored.state !== "ok") return stored
        const entry = index.entries.find((row) => row.artifactId === artifactId)!
        if (entry.title === decoded.title.trim())
          return { state: "ok", artifactId, revision: index.revision, reconciled: true }
        const revision = index.revision + 1
        await publish(
          path.join(root, "index.json"),
          canonical({
            ...index,
            revision,
            entries: index.entries.map((row) =>
              row.artifactId === artifactId
                ? { ...row, title: decoded.title.trim(), updatedAt: new Date().toISOString() }
                : row,
            ),
          }),
          true,
          MAX_INDEX_BYTES,
        )
        return { state: "ok", artifactId, revision, reconciled: false }
      }),
  }
}

function validateContent(input: typeof AtlasWorkspaceContent.Type) {
  if (!input.provenance.producer.trim() || !input.provenance.executionId.trim())
    throw new Error("Atlas artifact producer and execution identity are required")
  if (input.sourceRefs.length > 1000 || input.manifestRefs.length > 1000)
    throw new Error("Atlas artifact reference limit exceeded")
  if (input.manifestRefs.some((ref) => !Digest.test(ref))) throw new Error("Invalid Atlas manifest identity")
  if (input.sourceRefs.some((ref) => !ref.id.trim())) throw new Error("Invalid Atlas source identity")
  if (input.sourceRefs.some((ref) => ref.path !== undefined && (ref.path.startsWith("/") || ref.path.includes("\\") || /^[A-Za-z]:/.test(ref.path) || /[\x00-\x1f]/.test(ref.path) || ref.path.split("/").some((part) => part === ".." || part === ""))))
    throw new Error("Atlas source path must stay within the project")
  if (input.payload === null || typeof input.payload !== "object" || Array.isArray(input.payload))
    throw new Error("Atlas artifact payload must be an object")
  if (input.kind === "screen-map") {
    const document = Schema.decodeUnknownSync(AtlasScreenMapDocument)(input.payload)
    const digest = createHash("sha256").update(document.source.content, "utf8").digest("hex")
    if (
      digest !== document.source.textDigest ||
      !input.manifestRefs.includes(document.catalogManifestId) ||
      !input.sourceRefs.some(
        (source) =>
          source.id === `sha256:${digest}` &&
          source.path === document.source.path &&
          source.kind === "working-tree" &&
          source.revision === undefined &&
          source.manifestId === undefined,
      )
    )
      throw new Error("Screen mapping origin does not match its captured source")
  }
  if (input.kind === "flow" || input.kind === "proposal") {
    const document =
      input.kind === "flow"
        ? Schema.decodeUnknownSync(AtlasFlowDocument)(input.payload)
        : Schema.decodeUnknownSync(AtlasProposalDocument)(input.payload)
    const issues = narrativeIssues(document)
    if (issues.length) throw new Error(issues.join(", "))
    if (document.sources.some((source) => !input.sourceRefs.some((ref) => canonical(ref) === canonical(source))))
      throw new Error("Narrative source missing from artifact envelope")
    const manifests =
      "manifest" in document
        ? [document.manifest.manifestId]
        : document.manifests.map((manifest) => manifest.manifestId)
    if (manifests.some((id) => !input.manifestRefs.includes(id)))
      throw new Error("Narrative reading missing from artifact envelope")
  }
  // Payload producers validate their domain-specific content. This port records their declared provenance;
  // storing a payload never ratifies it, upgrades a source, or changes the Atlas facts projection.
  if (Buffer.byteLength(canonical(input)) > MAX_OBJECT_BYTES) throw new Error("Atlas artifact exceeds byte limit")
}

export async function directory(binding: Binding, create: boolean): Promise<string> {
  if (!binding.projectId || !binding.accessContextId) throw new Error("Atlas workspace binding is required")
  const base = await fs.realpath(binding.data)
  const components = ["projects", readDigest(binding.projectId), "atlas-ui", "v1"]
  const root = path.join(base, ...components)
  await components.reduce(async (previous, component) => {
    const parent = await previous
    const next = path.join(parent, component)
    if (create)
      await fs.mkdir(next, { mode: 0o700 }).catch((error: unknown) => {
        if (!code(error, "EEXIST")) throw error
      })
    const stat = await fs.lstat(next).catch((error: unknown) => {
      if (!create && code(error, "ENOENT")) return undefined
      throw error
    })
    if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) throw new Error("Unsafe Atlas workspace directory")
    return next
  }, Promise.resolve(base))
  for (const component of ["objects", ...(create ? ["locks"] : [])]) {
    const next = path.join(root, component)
    if (create)
      await fs.mkdir(next, { mode: 0o700 }).catch((error: unknown) => {
        if (!code(error, "EEXIST")) throw error
      })
    const stat = await fs.lstat(next).catch((error: unknown) => {
      if (!create && code(error, "ENOENT")) return undefined
      throw error
    })
    if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) throw new Error("Unsafe Atlas workspace directory")
  }
  return root
}

async function loadIndex(root: string, projectId: string): Promise<AtlasWorkspaceIndex | Unsupported> {
  const raw = await readJson(path.join(root, "index.json"), MAX_INDEX_BYTES)
  if (raw === undefined) return { schemaVersion: 1, projectId, revision: 0, entries: [] }
  const version = unsupported(raw)
  if (version) return version
  const index = Schema.decodeUnknownSync(AtlasWorkspaceIndex)(raw)
  if (index.projectId !== projectId) throw new Error("Atlas workspace project binding mismatch")
  if (
    index.entries.length > MAX_ENTRIES ||
    new Set(index.entries.map((entry) => entry.artifactId)).size !== index.entries.length ||
    index.entries.some((entry) => !Digest.test(entry.artifactId))
  )
    throw new Error("Invalid Atlas workspace collection")
  return index
}

async function loadArtifact(root: string, binding: Binding, artifactId: string): Promise<AtlasWorkspaceReadResult> {
  const raw = await readJson(path.join(root, "objects", `${artifactId}.json`), MAX_OBJECT_BYTES)
  if (raw === undefined) return { state: "missing", artifactId }
  const version = unsupported(raw)
  if (version) return version
  const artifact = Schema.decodeUnknownSync(AtlasWorkspaceArtifact)(raw)
  const { artifactId: storedId, ...body } = artifact
  if (storedId !== artifactId || readDigest(body) !== artifactId) throw new Error("Atlas artifact digest mismatch")
  if (artifact.projectId !== binding.projectId || artifact.accessContextId !== binding.accessContextId)
    throw new Error("Atlas artifact access context no longer matches")
  validateContent(artifact)
  return { state: "ok", artifact }
}

function unsupported(value: unknown): Unsupported | undefined {
  if (
    typeof value === "object" &&
    value !== null &&
    "schemaVersion" in value &&
    typeof value.schemaVersion === "number" &&
    Number.isFinite(value.schemaVersion) &&
    value.schemaVersion !== 1
  )
    return { state: "unsupported", schemaVersion: value.schemaVersion }
}

export type CapturedJson =
  | { readonly state: "available"; readonly bytes: Buffer; readonly value: unknown }
  | { readonly state: "missing" }
  | { readonly state: "invalid" | "unreadable"; readonly bytes?: Buffer; readonly reason: string }

/** Validation and evidence use the same bounded descriptor read, including malformed JSON bytes. */
export async function readJsonCaptured(filename: string, cap: number): Promise<CapturedJson> {
  let captured: Buffer | undefined
  try {
    const stat = await fs.lstat(filename).catch((error: unknown) => {
      if (code(error, "ENOENT")) return undefined
      throw error
    })
    if (!stat) return { state: "missing" }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > cap)
      return { state: "unreadable", reason: "Unsafe or oversized Atlas workspace file" }
    const handle = await fs.open(filename, constants.O_RDONLY | constants.O_NOFOLLOW)
    try {
      const opened = await handle.stat()
      if (!opened.isFile() || opened.size > cap) throw new Error("Unsafe or oversized Atlas workspace file")
      const bytes = Buffer.alloc(opened.size + 1)
      let offset = 0
      while (offset < bytes.byteLength) {
        const read = await handle.read(bytes, offset, bytes.byteLength - offset, offset)
        if (read.bytesRead === 0) break
        offset += read.bytesRead
        captured = bytes.subarray(0, offset)
      }
      captured ??= bytes.subarray(0, 0)
      const after = await handle.stat()
      if (offset !== opened.size || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs ||
          after.ctimeMs !== opened.ctimeMs || after.ino !== opened.ino || after.dev !== opened.dev)
        throw new Error("Atlas workspace file changed during read")
      try {
        return { state: "available", bytes: captured, value: Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json))(
          new TextDecoder("utf-8", { fatal: true }).decode(captured),
        ) }
      } catch {
        return { state: "invalid", bytes: captured, reason: "Atlas workspace file is not valid UTF-8 JSON" }
      }
    } finally {
      await handle.close()
    }
  } catch (error) {
    return { state: "unreadable", ...(captured ? { bytes: captured } : {}),
      reason: error instanceof Error ? error.message : "Atlas workspace file cannot be read" }
  }
}

export async function readJson(filename: string, cap: number): Promise<unknown> {
  const captured = await readJsonCaptured(filename, cap)
  if (captured.state === "missing") return undefined
  if (captured.state === "available") return captured.value
  throw new Error(captured.reason)
}

export async function publish(filename: string, content: string, replace: boolean, cap: number) {
  if (Buffer.byteLength(content) > cap) throw new Error("Atlas workspace file exceeds byte limit")
  const temporary = `${filename}.${randomUUID()}.staging`
  const handle = await fs.open(
    temporary,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    0o600,
  )
  try {
    try {
      await handle.writeFile(content)
      await handle.sync()
    } finally {
      await handle.close()
    }
    if (!replace) {
      await fs.link(temporary, filename).catch(async (error: unknown) => {
        if (!code(error, "EEXIST")) throw error
        const previous = await readJson(filename, cap)
        if (canonical(previous) !== content) throw new Error("Immutable Atlas artifact content conflict")
      })
      return
    }
    const previous = await fs.lstat(filename).catch((error: unknown) => {
      if (code(error, "ENOENT")) return undefined
      throw error
    })
    if (previous && (!previous.isFile() || previous.isSymbolicLink())) throw new Error("Unsafe Atlas workspace index")
    await fs.rename(temporary, filename)
  } finally {
    await fs.unlink(temporary).catch((error: unknown) => {
      if (!code(error, "ENOENT")) throw error
    })
  }
}

export function canonical(value: unknown): string {
  if (value === undefined) throw new Error("Atlas workspace cannot encode undefined")
  if (value === null || typeof value !== "object") return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  return `{${Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
    .join(",")}}`
}

function code(error: unknown, expected: string) {
  return error instanceof Error && "code" in error && error.code === expected
}
