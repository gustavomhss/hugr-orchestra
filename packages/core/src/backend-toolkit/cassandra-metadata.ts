export * as BackendToolkitCassandra from "./cassandra-metadata"

import path from "path"
import { createHash } from "crypto"
import { readFile, writeFile } from "fs/promises"
import { Effect } from "effect"
import { PinnedArtifact } from "../pinned-artifact"
import { BackendToolkitCassandraDialer } from "./cassandra-dialer"
import { METADATA } from "../../generated/backend-toolkit/compatibility"

export const { artifact, BEFORE, AFTER } = METADATA
const { MODULE, REPLACED_MODULE, SUM, GUARD } = METADATA

export function patch(source: Uint8Array) {
  requireHash(source, BEFORE, "driver-source")
  const anchor = METADATA.ANCHOR
  const patched = Buffer.from(Buffer.from(source).toString("utf8").replace(anchor, `${GUARD}${anchor}`))
  requireHash(patched, AFTER, "patched-driver-source")
  return patched
}

/** Runs only inside the pinned artifact installer, before the readonly Go build. Never touches a module cache. */
export const prepare = Effect.fn("BackendToolkitCassandra.prepare")(function* (staging: string) {
  const driver = yield* read(path.join(staging, "driver", "metadata_scylla.go"), "driver-source")
  const module = yield* read(path.join(staging, "src", "go.mod"), "generator-module")
  const sum = yield* read(path.join(staging, "src", "go.sum"), "generator-sum")
  const generator = yield* read(path.join(staging, "src", "cmd", "schemagen", "schemagen.go"), "generator-source")
  const prepared = yield* Effect.try({
    try: () => {
      requireHash(module, MODULE, "generator-module")
      requireHash(sum, SUM, "generator-sum")
      const replaced = Buffer.from(module.toString("utf8").replace(
        METADATA.MODULE_REPLACEMENT[0],
        METADATA.MODULE_REPLACEMENT[1],
      ))
      requireHash(replaced, REPLACED_MODULE, "replaced-generator-module")
      return { driver: patch(driver), module: replaced, generator: BackendToolkitCassandraDialer.patch(generator) }
    },
    catch: (error) => error instanceof PinnedArtifact.Failed ? error : hold("source-invalid"),
  })
  yield* Effect.tryPromise({
    try: async () => {
      await writeFile(path.join(staging, "driver", "metadata_scylla.go"), prepared.driver)
      await writeFile(path.join(staging, "src", "go.mod"), prepared.module)
      await writeFile(path.join(staging, "src", "cmd", "schemagen", "schemagen.go"), prepared.generator)
      await writeFile(path.join(staging, "src", "cmd", "schemagen", "ORCHESTRA-MODIFICATIONS.txt"),
        METADATA.GENERATOR_NOTICE)
      await writeFile(path.join(staging, "driver", "ORCHESTRA-MODIFICATIONS.txt"),
        METADATA.DRIVER_NOTICE)
    },
    catch: () => hold("write"),
  })
})

function requireHash(bytes: Uint8Array, expected: string, name: string) {
  if (createHash("sha256").update(bytes).digest("hex") !== expected) throw hold(`${name}-hash-mismatch`)
}

const read = (file: string, name: string) => Effect.tryPromise({ try: () => readFile(file), catch: () => hold(`${name}-unreadable`) })
const hold = (reason: string) => new PinnedArtifact.Failed({ cause: `compatibility:cassandra-metadata:${reason}` })
