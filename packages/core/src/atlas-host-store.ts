import { readDigest } from "@orchestra/atlas-boundary/surface"
import { AtlasHostExecuteInput, AtlasHostPrepareInput, AtlasHostPreview, AtlasHostReceipt } from "@orchestra/schema/atlas-host"
import { Effect, Schema } from "effect"
import fs from "node:fs/promises"
import path from "node:path"
import { AtlasWorkspace } from "./atlas-workspace"
import { Flock } from "./util/flock"

const Prepared = Schema.Struct({
  schemaVersion: Schema.Literal(1), projectId: Schema.String, accessContextId: Schema.String,
  request: AtlasHostPrepareInput, preview: AtlasHostPreview,
})
const Operation = Schema.Struct({
  schemaVersion: Schema.Literal(1), projectId: Schema.String, accessContextId: Schema.String,
  request: AtlasHostExecuteInput, receipt: AtlasHostReceipt,
})
export type Operation = typeof Operation.Type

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
  return {
    prepare: (request: AtlasHostPrepareInput, value: Omit<AtlasHostPreview, "preparedDigest">) => Effect.gen(function* () {
      const location = yield* directory("prepared", true)
      const body = { schemaVersion: 1 as const, projectId: binding.projectId, accessContextId: binding.accessContextId, request, preview: value }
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
        const stored = Schema.decodeUnknownSync(Prepared)(raw)
        matches(stored)
        const { preparedDigest, ...preview } = stored.preview
        if (preparedDigest !== digest || readDigest({ ...stored, preview }) !== digest) throw new Error("Atlas preparation digest mismatch")
        return stored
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
      readonly write: (receipt: AtlasHostReceipt) => Effect.Effect<void, AtlasWorkspace.Unavailable>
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
      return yield* use({ existing, write: (receipt) => io(() => AtlasWorkspace.publish(filename, AtlasWorkspace.canonical({
        schemaVersion: 1, projectId: binding.projectId, accessContextId: binding.accessContextId, request, receipt,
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
  }
}
