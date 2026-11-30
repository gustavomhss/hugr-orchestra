import { createHash } from "node:crypto"
import { lstat, readFile, realpath } from "node:fs/promises"
import { basename, isAbsolute } from "node:path"
import {
  AtlasGenesisDigest,
  AtlasGenesisScope,
  AtlasGenesisKnowledge,
  AtlasGenesisKnowledgeResult,
} from "@orchestra/schema/atlas-screen"
import { Effect, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { Unavailable } from "./atlas"
import { Flag } from "./flag/flag"
import type { AppProcess } from "./process"

const AbsolutePath = Schema.String.check(Schema.makeFilter(isAbsolute))
const Configuration = Schema.Struct({
  project: AbsolutePath,
  generation: AtlasGenesisDigest,
  carrier: AbsolutePath,
  executable: AbsolutePath,
  request: AbsolutePath,
  knowledge: Schema.optionalKey(Schema.Struct({ path: AbsolutePath, sha256: AtlasGenesisDigest })),
})

const Generation = Schema.Struct({
  kind: Schema.Literal("generation"),
  generation: AtlasGenesisDigest,
  scopes: Schema.Array(Schema.Struct({
    scope: AtlasGenesisScope,
    manifest: AtlasGenesisDigest,
    entry: Schema.String,
    result: AtlasGenesisDigest,
    artifacts: Schema.Int.check(Schema.isGreaterThan(0)),
  })).check(Schema.isMinLength(5), Schema.isMaxLength(5)),
})

const decodeConfiguration = Schema.decodeUnknownEffect(Configuration)
const decodeGeneration = Schema.decodeUnknownEffect(Schema.fromJsonString(Generation))

const configurationForProject = Effect.fn("Atlas.genesisConfiguration")(function* (project: string) {
  const configurationFile = Flag.ORCHESTRA_ATLAS_GENESIS_CONFIG
  if (!configurationFile) return undefined
  if (!isAbsolute(configurationFile)) return yield* new Unavailable({ message: "Invalid Genesis configuration path" })
  const configuration = yield* Effect.tryPromise(() => Bun.file(configurationFile).json()).pipe(
    Effect.flatMap(decodeConfiguration),
    Effect.mapError(() => new Unavailable({ message: "Invalid Genesis reader configuration" })),
  )
  const configuredProject = yield* Effect.tryPromise(() => realpath(configuration.project)).pipe(
    Effect.mapError(() => new Unavailable({ message: "Configured Genesis project is unavailable" })),
  )
  const requestedProject = yield* Effect.tryPromise(() => realpath(project)).pipe(
    Effect.mapError(() => new Unavailable({ message: "Atlas project is unavailable" })),
  )
  return configuredProject === requestedProject ? configuration : undefined
})

const readGeneration = Effect.fn("Atlas.readGenesisGeneration")(function* (
  configuration: typeof Configuration.Type,
  processes: AppProcess.Interface,
) {
  const executable = basename(configuration.executable)
  if (executable !== "orchestra-genesis" && executable !== "orchestra-genesis.exe") {
    return yield* new Unavailable({ message: "Invalid Genesis reader executable" })
  }

  // Only the operator's configuration supplies paths. This route can execute only the governed read operation.
  const result = yield* processes.run(
    ChildProcess.make(configuration.executable, ["generation-read", configuration.carrier, configuration.request], {
      cwd: configuration.carrier,
      extendEnv: true,
      stdin: "ignore",
    }),
    { timeout: "5 minutes", maxOutputBytes: 64_000, maxErrorBytes: 64_000, requireCompleteOutput: true },
  ).pipe(Effect.mapError(() => new Unavailable({ message: "Genesis reader failed" })))
  if (result.exitCode !== 0) return yield* new Unavailable({ message: "Genesis generation could not be read" })

  const generation = yield* decodeGeneration(result.stdout.toString("utf8")).pipe(
    Effect.mapError(() => new Unavailable({ message: "Invalid Genesis generation response" })),
  )
  if (generation.generation !== configuration.generation) {
    return yield* new Unavailable({ message: "Genesis carrier returned a different generation" })
  }
  if (new Set(generation.scopes.map((scope) => scope.scope)).size !== generation.scopes.length) {
    return yield* new Unavailable({ message: "Genesis generation has duplicate scopes" })
  }
  return generation
})

const decodeKnowledge = Schema.decodeUnknownSync(Schema.fromJsonString(AtlasGenesisKnowledge))

export const readAtlasGenesisKnowledge = Effect.fn("Atlas.genesisKnowledge")(function* (
  project: string,
  processes: AppProcess.Interface,
): Effect.fn.Return<typeof AtlasGenesisKnowledgeResult.Type, Unavailable> {
  const configuration = yield* configurationForProject(project)
  if (!configuration?.knowledge)
    return { kind: "not-configured" }

  const source = configuration.knowledge
  const index = yield* Effect.tryPromise({
    try: () => readKnowledgeIndex(source),
    catch: () => new Unavailable({ message: "Genesis knowledge index failed verification" }),
  })
  const active = yield* readGeneration(configuration, processes)
  if (index.generation !== active.generation || !matchesGeneration(index, active)) {
    return yield* new Unavailable({ message: "Genesis knowledge index does not match the active generation" })
  }
  return index
})

async function readKnowledgeIndex(source: { path: string; sha256: string }) {
  const metadata = await lstat(source.path)
  if (!metadata.isFile() || metadata.size > 12_000_000) throw new Error("Invalid Genesis knowledge index file")
  const bytes = await readFile(source.path)
  if (bytes.length !== metadata.size || createHash("sha256").update(bytes).digest("hex") !== source.sha256)
    throw new Error("Genesis knowledge index digest mismatch")
  return decodeKnowledge(bytes.toString("utf8"))
}

function matchesGeneration(index: typeof AtlasGenesisKnowledge.Type, active: typeof Generation.Type) {
  const activeScopes = new Map(active.scopes.map((scope) => [scope.scope, scope]))
  if (new Set(index.documents.map((document) => JSON.stringify([document.scope, document.key]))).size !== index.documents.length ||
      index.documents.some((document) => activeScopes.get(document.scope)?.manifest !== document.manifest)) return false
  return active.scopes.every((scope) => {
    const documents = index.documents.filter((document) => document.scope === scope.scope)
    return documents.length === scope.artifacts &&
      documents.some((document) => document.key === scope.entry && document.result === scope.result)
  })
}
