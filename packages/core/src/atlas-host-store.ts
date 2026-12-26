import { readDigest } from "@orchestra/atlas-boundary/surface"
import { AtlasHostExecuteInput, AtlasHostPrepareInput, AtlasHostPreview, AtlasHostReceipt } from "@orchestra/schema/atlas-host"
import type { AtlasReadArtifact } from "@orchestra/schema/atlas-read"
import { Model } from "@orchestra/schema/model"
import { Effect, Schema } from "effect"
import fs from "node:fs/promises"
import path from "node:path"
import { AtlasWorkspace } from "./atlas-workspace"
import { Flock } from "./util/flock"

const Prepared = Schema.Struct({
  schemaVersion: Schema.Literal(1), projectId: Schema.String, accessContextId: Schema.String,
  request: AtlasHostPrepareInput, preview: AtlasHostPreview,
  // Optional private checkpoint witness; covered by preparedDigest, not the
  // memory material digest or any provider prompt.
  originModel: Schema.optional(Model.Ref),
})
const Operation = Schema.Struct({
  schemaVersion: Schema.Literal(1), projectId: Schema.String, accessContextId: Schema.String,
  request: AtlasHostExecuteInput, receipt: AtlasHostReceipt,
  // Optional internal intent, never a credential or provider request.
  originModel: Schema.optional(Model.Ref),
})
export type Operation = typeof Operation.Type
export type Prepared = typeof Prepared.Type
export type HostHistory = {
  readonly entries: readonly { readonly operation: Operation; readonly prepared: Prepared }[]
  readonly operationArtifacts: readonly AtlasReadArtifact[]
  readonly preparationArtifacts: readonly AtlasReadArtifact[]
  readonly enumeration: "complete" | "partial" | "unavailable"
  readonly rejected: number
  readonly scanned: number
  readonly limitations: readonly string[]
}
const MAX_HISTORY_BYTES = 64 * 1024 * 1024

export function hostStore(binding: AtlasWorkspace.Binding) {
  const io = <A>(body: () => Promise<A>) => Effect.tryPromise({ try: body,
    catch: (error) => new AtlasWorkspace.Unavailable({ message: error instanceof Error ? error.message : "Atlas host storage unavailable" }) })
  const directory = (kind: "prepared" | "operations", create: boolean) => io(async () => {
    const root = await AtlasWorkspace.directory(binding, create)
    const target = path.join(root, kind)
    if (create) await fs.mkdir(target, { mode: 0o700 }).catch((error: unknown) => {
      if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error
    })
    const stat = await fs.lstat(target).catch((error: unknown) => {
      if (!create && error instanceof Error && "code" in error && error.code === "ENOENT") return undefined
      throw error
    })
    if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) throw new Error("Unsafe Atlas host storage directory")
    return { root, target }
  })
  const matches = (value: { projectId: string; accessContextId: string }) => {
    if (value.projectId !== binding.projectId || value.accessContextId !== binding.accessContextId)
      throw new Error("Atlas host operation binding mismatch")
  }
  const operation = (raw: unknown, name: string) => {
    const stored = Schema.decodeUnknownSync(Operation)(raw)
    matches(stored)
    if (`${readDigest(stored.request.operationId)}.json` !== name || stored.request.operationId !== stored.receipt.operationId ||
        stored.request.preparedDigest !== stored.receipt.preparedDigest) throw new Error("Atlas operation receipt identity mismatch")
    return stored
  }
  const preparation = (raw: unknown, digest: string) => {
    const stored = Schema.decodeUnknownSync(Prepared)(raw)
    matches(stored)
    const { preparedDigest, ...preview } = stored.preview
    if (preparedDigest !== digest || readDigest({ ...stored, preview }) !== digest)
      throw new Error("Atlas preparation digest mismatch")
    if (stored.originModel && (stored.request.kind !== "resume" || stored.request.mode !== "origin-bound"))
      throw new Error("Atlas preparation origin model witness mismatch")
    return stored
  }
  return {
    prepare: (request: AtlasHostPrepareInput, value: Omit<AtlasHostPreview, "preparedDigest">, originModel?: Model.Ref) => Effect.gen(function* () {
      const location = yield* directory("prepared", true)
      const body = { schemaVersion: 1 as const, projectId: binding.projectId, accessContextId: binding.accessContextId, request, preview: value,
        ...(originModel ? { originModel } : {}) }
      const preview = { ...value, preparedDigest: readDigest(body) }
      yield* io(() => AtlasWorkspace.publish(path.join(location.target, `${preview.preparedDigest}.json`),
        AtlasWorkspace.canonical({ ...body, preview }), false, 8 * 1024 * 1024))
      return preview
    }),
    read: (digest: string) => Effect.gen(function* () {
      if (!/^[0-9a-f]{64}$/.test(digest)) return undefined
      const location = yield* directory("prepared", false)
      return yield* io(async () => {
        const raw = await AtlasWorkspace.readJson(path.join(location.target, `${digest}.json`), 8 * 1024 * 1024)
        if (raw === undefined) return undefined
        return preparation(raw, digest)
      })
    }),
    operation: (operationId: string) => Effect.gen(function* () {
      const location = yield* directory("operations", false)
      const name = `${readDigest(operationId)}.json`
      return yield* io(async () => {
        const raw = await AtlasWorkspace.readJson(path.join(location.target, name), 1024 * 1024)
        if (raw === undefined) return undefined
        const stored = operation(raw, name)
        if (stored.request.operationId !== operationId) throw new Error("Atlas operation identity mismatch")
        return stored
      })
    }),
    operate: <A, E>(request: AtlasHostExecuteInput, use: (input: {
      readonly existing: Operation | undefined
      readonly write: (receipt: AtlasHostReceipt, originModel?: Model.Ref) => Effect.Effect<void, AtlasWorkspace.Unavailable>
    }) => Effect.Effect<A, E>) => Effect.scoped(Effect.gen(function* () {
      const location = yield* directory("operations", true)
      yield* Flock.exclusive(`atlas-host:${binding.projectId}:${request.operationId}`, { dir: path.join(location.root, "locks"), timeoutMs: 15_000 }).pipe(
        Effect.mapError(() => new AtlasWorkspace.Unavailable({ message: "Atlas operation is busy or its lock is unavailable" })),
      )
      // The operation lock is destination-independent: conflicting reuse must not race a Session admission
      // against publication. A second lock also serializes different operations writing the same project files.
      if (request.destination === "worktree") yield* Flock.exclusive(`atlas-host-publish:${binding.projectId}`, {
        dir: path.join(location.root, "locks"), timeoutMs: 15_000,
      }).pipe(Effect.mapError(() => new AtlasWorkspace.Unavailable({ message: "Atlas publication is busy or its lock is unavailable" })))
      const filename = path.join(location.target, `${readDigest(request.operationId)}.json`)
      const existing = yield* io(async () => {
        const raw = await AtlasWorkspace.readJson(filename, 1024 * 1024)
        if (raw === undefined) return undefined
        return operation(raw, path.basename(filename))
      })
      return yield* use({ existing, write: (receipt, originModel) => io(() => AtlasWorkspace.publish(filename, AtlasWorkspace.canonical({
        schemaVersion: 1, projectId: binding.projectId, accessContextId: binding.accessContextId, request, receipt,
        ...(existing?.originModel || originModel ? { originModel: existing?.originModel ?? originModel } : {}),
      }), true, 1024 * 1024)) })
    })),
    activity: () => Effect.gen(function* () {
      const location = yield* directory("operations", false)
      return yield* io(async () => {
        const files = await fs.readdir(location.target).catch((error: unknown) => {
          if (error instanceof Error && "code" in error && error.code === "ENOENT") return []
          throw error
        })
        const names = files.filter((name) => /^[0-9a-f]{64}\.json$/.test(name))
        if (names.length > 5000) throw new Error("Atlas operation history exceeds bounded reader")
        const receipts = await Promise.all(names.map(async (name) => {
          return operation(await AtlasWorkspace.readJson(path.join(location.target, name), 1024 * 1024), name).receipt
        }))
        return { state: "ok" as const, receipts: receipts.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)) }
      })
    }),
    // Inspection only: this port never reconciles, prepares against current sources or admits a Session.
    history: (): Effect.Effect<HostHistory> => Effect.gen(function* () {
      const location = yield* directory("operations", false).pipe(Effect.catch(() => Effect.succeed(undefined)))
      if (!location) return unavailableHistory()
      const prepared = yield* directory("prepared", false).pipe(Effect.catch(() => Effect.succeed(undefined)))
      return yield* Effect.promise(async () => {
        const files = await fs.readdir(location.target).catch((error: unknown) => {
          if (error instanceof Error && "code" in error && error.code === "ENOENT") return []
          return undefined
        })
        if (!files) return unavailableHistory()
        const names = files.filter((name) => name.endsWith(".json")).sort()
        const operationArtifacts: AtlasReadArtifact[] = []
        const preparationArtifacts: AtlasReadArtifact[] = []
        const entries: { operation: Operation; prepared: Prepared }[] = []
        const preparations = new Map<string, Prepared | undefined>()
        const limitations: string[] = ["local-project-access-bound-host-history-only", "host-history-is-not-a-cross-file-transaction"]
        let rejected = 0
        let consumed = 0
        let limited = names.length > 5000
        if (limited) limitations.push("host-history-entry-limit:5000")
        // Both count and total captured bytes are bounded. Omitted sources make the read partial.
        for (const name of names.slice(0, 5000)) {
          if (consumed >= MAX_HISTORY_BYTES) {
            limited = true
            limitations.push("host-history-byte-limit:67108864")
            break
          }
          const remaining = MAX_HISTORY_BYTES - consumed
          const captured = await AtlasWorkspace.readJsonCaptured(path.join(location.target, name), Math.min(1024 * 1024, remaining))
          const artifact = capturedArtifact(`operations/${name}`, captured)
          operationArtifacts.push(artifact)
          consumed += artifact.bytes ?? 0
          if (captured.state !== "available") {
            if (captured.state === "unreadable" && remaining < 1024 * 1024) {
              limited = true
              limitations.push("host-history-byte-limit:67108864")
            }
            rejected++
            limitations.push(`host-operation-${captured.state}:${name}`)
            continue
          }
          let stored: Operation
          try {
            stored = operation(captured.value, name)
            if (!/^[0-9a-f]{64}$/.test(stored.request.preparedDigest)) throw new Error("Invalid preparation digest")
          } catch {
            operationArtifacts[operationArtifacts.length - 1] = { ...artifact, state: "invalid" }
            rejected++
            limitations.push(`host-operation-invalid:${name}`)
            continue
          }
          const digest = stored.request.preparedDigest
          if (!preparations.has(digest)) {
            const preparationRemaining = MAX_HISTORY_BYTES - consumed
            const value = prepared && preparationRemaining > 0
              ? await AtlasWorkspace.readJsonCaptured(path.join(prepared.target, `${digest}.json`), Math.min(8 * 1024 * 1024, preparationRemaining))
              : { state: "unreadable" as const, reason: "Unsafe Atlas preparation directory" }
            if (value.state === "unreadable" && preparationRemaining < 8 * 1024 * 1024) {
              limited = true
              limitations.push("host-history-byte-limit:67108864")
            }
            const source = capturedArtifact(`prepared/${digest}.json`, value)
            preparationArtifacts.push(source)
            consumed += source.bytes ?? 0
            try {
              if (value.state !== "available") throw new Error("Preparation source unavailable")
              const decoded = preparation(value.value, digest)
              validatePreparation(decoded)
              preparations.set(digest, decoded)
            } catch {
              if (source.state === "available") preparationArtifacts[preparationArtifacts.length - 1] = { ...source, state: "invalid" }
              preparations.set(digest, undefined)
              limitations.push(`host-preparation-${source.state === "available" ? "invalid" : source.state}:${digest}`)
            }
          }
          const original = preparations.get(digest)
          if (!original) {
            rejected++
            continue
          }
          try {
            validateLink(binding, stored, original)
            entries.push({ operation: stored, prepared: original })
          } catch {
            operationArtifacts[operationArtifacts.length - 1] = { ...artifact, state: "invalid" }
            rejected++
            limitations.push(`host-operation-preparation-mismatch:${name}`)
          }
        }
        return { entries, operationArtifacts, preparationArtifacts: preparationArtifacts.sort((a, b) => a.path.localeCompare(b.path)),
          enumeration: limited || rejected > 0 ? "partial" as const : "complete" as const,
          rejected, scanned: operationArtifacts.length, limitations: [...new Set(limitations)].sort() }
      })
    }),
  }
}

function capturedArtifact(name: string, captured: AtlasWorkspace.CapturedJson): AtlasReadArtifact {
  const bytes = "bytes" in captured ? captured.bytes : undefined
  return { path: name, state: captured.state, digest: bytes ? readDigest({ bytes: bytes.toString("hex") }) : null,
    bytes: bytes?.byteLength ?? null }
}

function unavailableHistory(): HostHistory {
  return { entries: [], operationArtifacts: [{ path: "operations", state: "unreadable", digest: null, bytes: null }],
    preparationArtifacts: [], enumeration: "unavailable", rejected: 0, scanned: 0,
    limitations: ["host-history-enumeration-unavailable", "local-project-access-bound-host-history-only"] }
}

function validatePreparation(stored: Prepared) {
  const { request, preview } = stored
  if (request.kind !== preview.kind || request.expectedManifestId !== preview.manifestId)
    throw new Error("Atlas preparation request mismatch")
  if (request.kind === "resume") {
    if (preview.mode !== request.mode || preview.target !== request.taskId || preview.member !== request.member ||
        preview.origin.taskId !== request.taskId || preview.origin.member !== request.member || !preview.memoryManifestId ||
        (request.eventId !== undefined && preview.origin.eventId !== request.eventId) ||
        (request.attempt !== undefined && preview.origin.attempt !== request.attempt) ||
        (request.previousSessionId !== undefined && preview.origin.previousSessionId !== request.previousSessionId))
      throw new Error("Atlas memory preparation binding mismatch")
    return
  }
  if (preview.mode !== null || preview.target !== request.scope || preview.memoryManifestId !== null ||
      preview.member !== (request.kind === "context" ? request.member : null))
    throw new Error("Atlas context preparation binding mismatch")
}

function validateLink(binding: AtlasWorkspace.Binding, stored: Operation, prepared: Prepared) {
  const { request, receipt } = stored
  const preview = prepared.preview
  if (receipt.kind !== preview.kind || (preview.kind === "ownership"
    ? request.destination !== "worktree" || request.start : request.destination !== "session"))
    throw new Error("Atlas operation preparation mismatch")
  if (stored.originModel && (preview.kind !== "resume" || preview.mode !== "origin-bound" ||
    (request.model && (request.model.id !== stored.originModel.id || request.model.providerID !== stored.originModel.providerID))))
    throw new Error("Atlas origin model intent mismatch")
  if (receipt.state !== "delivered") return
  const identity = readDigest({ projectId: binding.projectId, operationId: request.operationId, preparedDigest: request.preparedDigest })
  if (preview.kind === "ownership" || !preview.member || receipt.sessionId !== `ses_atlas_${identity}` ||
      receipt.messageId !== `msg_atlas_${identity}` || receipt.started !== request.start || receipt.reason !== null ||
      receipt.paths.length !== 0)
    throw new Error("Atlas delivery admission identity mismatch")
}
