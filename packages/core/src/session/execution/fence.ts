export * as SessionExecutionFence from "./fence"

import { layer } from "#sqlite"
import { Context, Effect, Layer, Schema } from "effect"
import { SqlClient } from "effect/unstable/sql/SqlClient"
import { isAbsolute } from "node:path"
import { stat } from "node:fs/promises"
import { Database } from "../../database/database"
import { makeGlobalNode } from "../../effect/app-node"

export class OwnershipError extends Schema.TaggedErrorClass<OwnershipError>()("SessionExecution.OwnershipError", {
  reason: Schema.Literals(["owner-live", "unsupported-store"]),
}) {
  override get message() {
    return `Session execution ownership is unavailable (${this.reason})`
  }
}

export class Service extends Context.Service<Service, { readonly identity: string }>()("@orchestra/SessionExecutionFence") {}

/** A dedicated connection and inode: never holds the application database's write lock, never unlinks the fence. */
export const forFile = (filename: string) => Layer.effect(Service, Effect.gen(function* () {
  const sql = yield* SqlClient
  yield* Effect.gen(function* () {
    yield* sql.unsafe("PRAGMA busy_timeout = 0")
    yield* sql.unsafe("PRAGMA journal_mode = DELETE")
    yield* sql.unsafe("BEGIN EXCLUSIVE")
  }).pipe(Effect.mapError(() => new OwnershipError({ reason: "owner-live" })))
  yield* Effect.addFinalizer(() => sql.unsafe("ROLLBACK").pipe(Effect.orDie))
  return { identity: filename }
})).pipe(Layer.provide(layer({ filename: `${filename}.execution-lock`, disableWAL: true })))

export const acquire = Layer.unwrap(Effect.gen(function* () {
  const database = yield* Database.Service
  if (database.filename === ":memory:") return Layer.succeed(Service, { identity: database.storageID ?? ":memory:" })
  if (!database.filename || !isAbsolute(database.filename))
    return yield* new OwnershipError({ reason: "unsupported-store" })
  // Hard-linked aliases could otherwise derive different sibling fences for the same SQLite inode.
  const file = yield* Effect.promise(() => stat(database.filename!))
  if (!file.isFile() || file.nlink !== 1) return yield* new OwnershipError({ reason: "unsupported-store" })
  return forFile(database.filename)
}))

export const node = makeGlobalNode({ service: Service, layer: acquire, deps: [Database.node] })
