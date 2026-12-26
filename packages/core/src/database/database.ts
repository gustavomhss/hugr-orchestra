export * as Database from "./database"

import { EffectDrizzleSqlite } from "@orchestra/effect-drizzle-sqlite"
import { layer as sqliteLayer } from "#sqlite"
import { Context, Effect, Layer, Option } from "effect"
import { SqlClient } from "effect/unstable/sql/SqlClient"
import { createHash, randomUUID } from "crypto"
import { realpath } from "node:fs/promises"
import { Global } from "../global"
import { Flag } from "../flag/flag"
import { isAbsolute, join } from "path"
import { DatabaseMigration } from "./migration"
import { installWorkingMemoryFence } from "../session/working-memory-fence"
import { makeGlobalNode } from "../effect/app-node"

const makeDatabase = EffectDrizzleSqlite.makeWithDefaults()
type DatabaseShape = Effect.Success<typeof makeDatabase>
/** Shared query surface: root database and native transaction, without owning the SqlClient. */
export type Query = Omit<DatabaseShape, "$client">

export interface Interface {
  db: DatabaseShape
  /** Stable store namespace; in-memory databases intentionally receive independent identities. */
  storageID?: string
  /** Canonical opened file, or the exact memory URI. Execution ownership must not infer liveness from storageID. */
  filename?: string
  /** Captures this database's actual SQL client's ambient transaction key. */
  inTransaction?: Effect.Effect<boolean>
}

const Filename = Context.Reference<string>("@orchestra/Database/Filename", { defaultValue: () => path() })

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/storage/Database") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const db = yield* makeDatabase
    const client = yield* SqlClient

    yield* db.run("PRAGMA journal_mode = WAL")
    yield* db.run("PRAGMA synchronous = NORMAL")
    yield* db.run("PRAGMA busy_timeout = 5000")
    yield* db.run("PRAGMA cache_size = -64000")
    yield* db.run("PRAGMA foreign_keys = ON")
    yield* db.run("PRAGMA wal_checkpoint(PASSIVE)")
    yield* DatabaseMigration.apply(db)
    yield* installWorkingMemoryFence(db)

    const filename = yield* Filename
    const files = yield* client.unsafe<{ name: string; file: string }>("PRAGMA database_list")
    const opened = files.find((entry) => entry.name === "main")?.file
    const canonical = opened ? yield* Effect.promise(() => realpath(opened)) : filename
    return { db, filename: canonical, inTransaction: Effect.serviceOption(client.transactionService).pipe(Effect.map(Option.isSome)),
      storageID: filename === ":memory:" ? randomUUID()
      : createHash("sha256").update(canonical).digest("hex") }
  }).pipe(Effect.orDie),
)

export function layerFromPath(filename: string) {
  return layer.pipe(Layer.provide(sqliteLayer({ filename })), Layer.provide(Layer.succeed(Filename, filename)))
}

export function path() {
  if (Flag.ORCHESTRA_DB) {
    if (Flag.ORCHESTRA_DB === ":memory:" || isAbsolute(Flag.ORCHESTRA_DB)) return Flag.ORCHESTRA_DB
    return join(Global.Path.data, Flag.ORCHESTRA_DB)
  }
  return releasePath()
}

/** The database used by release channels (the installed app). */
export function releasePath() {
  return join(Global.Path.data, "orchestra.db")
}

export const defaultFilename = path()

export const node = makeGlobalNode({ service: Service, layer: layerFromPath(defaultFilename), deps: [] })
