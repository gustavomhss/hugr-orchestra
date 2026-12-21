import { lstat, realpath } from "node:fs/promises"
import { basename, isAbsolute } from "node:path"
import { readGenesisJSON, readGenesisKnowledge } from "@orchestra/atlas-boundary/genesis-knowledge"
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
import { installGenesisBundle, type GenesisBundleInstall } from "./atlas-genesis-bundle"
import { verifyGenesisReaderDigest } from "./atlas-genesis-reader"

const AbsolutePath = Schema.String.check(Schema.makeFilter(isAbsolute))
const Configuration = Schema.Struct({
  project: AbsolutePath,
  generation: AtlasGenesisDigest,
  carrier: AbsolutePath,
  executable: AbsolutePath,
  executableSha256: Schema.optional(AtlasGenesisDigest),
  request: AbsolutePath,
})
export type GenesisConfiguration = typeof Configuration.Type

const ConfigurationRegistry = Schema.Struct({
  schema: Schema.Literal("orchestra-atlas-genesis-registry/v1"),
  projects: Schema.Array(Configuration).check(Schema.isMaxLength(64)),
})
const ConfigurationFile = Schema.Union([Configuration, ConfigurationRegistry])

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

const decodeConfigurationFile = Schema.decodeUnknownEffect(ConfigurationFile)
const decodeGeneration = Schema.decodeUnknownEffect(Schema.fromJsonString(Generation))

export const resolveAtlasGenesisConfiguration = Effect.fn("Atlas.genesisConfiguration")(function* (
  project: string,
  configurationFile = Flag.ORCHESTRA_ATLAS_GENESIS_CONFIG,
) {
  if (!configurationFile) return undefined
  if (!isAbsolute(configurationFile))
    return yield* new Unavailable({ message: "Invalid Genesis reader configuration path" })
  const raw = yield* Effect.tryPromise(async () => {
    const exists = await lstat(configurationFile).then(() => true, (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return false
      throw error
    })
    return exists ? { value: await readGenesisJSON(configurationFile, 64 * 1024) } : undefined
  }).pipe(Effect.mapError(() => new Unavailable({ message: "Invalid Genesis reader configuration" })))
  if (raw === undefined) return undefined
  const decoded = yield* decodeConfigurationFile(raw.value).pipe(
    Effect.mapError(() => new Unavailable({ message: "Invalid Genesis reader configuration" })),
  )
  const requestedProject = yield* Effect.promise(() => realpath(project).catch(() => undefined))
  if (!requestedProject) return undefined
  const configurations: ReadonlyArray<GenesisConfiguration> = "projects" in decoded ? decoded.projects : [decoded]
  const resolved = yield* Effect.forEach(configurations, (configuration: GenesisConfiguration) =>
    Effect.promise(() => realpath(configuration.project)
      .then((configuredProject) => ({ configuredProject, configuration }))
      .catch(() => undefined)),
  )
  const matches = resolved.filter((candidate) => candidate?.configuredProject === requestedProject)
  if (matches.length > 1) {
    return yield* new Unavailable({ message: "Genesis reader configuration selects the project more than once" })
  }
  return matches[0]?.configuration
})

const readGeneration = Effect.fn("Atlas.readGenesisGeneration")(function* (
  configuration: GenesisConfiguration,
  processes: AppProcess.Interface,
) {
  const executable = basename(configuration.executable)
  if (executable !== "orchestra-genesis" && executable !== "orchestra-genesis.exe") {
    return yield* new Unavailable({ message: "Invalid Genesis reader executable" })
  }

  if (configuration.executableSha256 !== undefined) {
    const digest = configuration.executableSha256
    yield* Effect.tryPromise(() => verifyGenesisReaderDigest(configuration.executable, digest)).pipe(
      Effect.mapError(() => new Unavailable({ message: "Genesis reader failed integrity verification" })),
    )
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

const decodeRequest = Schema.decodeUnknownEffect(Schema.Struct({
  mounts: Schema.Array(Schema.Struct({
    root: AbsolutePath,
    scope: AtlasGenesisScope,
    manifest: AtlasGenesisDigest,
  })).check(Schema.isMinLength(5), Schema.isMaxLength(5)),
}))
const decodeKnowledge = Schema.decodeUnknownEffect(AtlasGenesisKnowledge)

export const readAtlasGenesisKnowledge = Effect.fn("Atlas.genesisKnowledge")(function* (
  project: string,
  processes: AppProcess.Interface,
): Effect.fn.Return<typeof AtlasGenesisKnowledgeResult.Type, Unavailable> {
  const configuration = yield* resolveAtlasGenesisConfiguration(project)
  if (!configuration) return { kind: "not-configured" }
  return yield* readConfiguredGenesisKnowledge(configuration, processes)
})

export const readConfiguredGenesisKnowledge = Effect.fn("Atlas.configuredGenesisKnowledge")(function* (
  configuration: GenesisConfiguration,
  processes: AppProcess.Interface,
): Effect.fn.Return<typeof AtlasGenesisKnowledge.Type, Unavailable> {
  const request = yield* Effect.tryPromise(() => readGenesisJSON(configuration.request, 8 * 1024 * 1024)).pipe(
    Effect.flatMap(decodeRequest),
    Effect.mapError(() => new Unavailable({ message: "Invalid Genesis generation request" })),
  )
  const active = yield* readGeneration(configuration, processes)
  return yield* Effect.tryPromise(() => readGenesisKnowledge(active.scopes, request.mounts)).pipe(
    Effect.flatMap((documents) => decodeKnowledge({ kind: "knowledge", generation: active.generation, documents })),
    Effect.mapError(() => new Unavailable({ message: "Genesis knowledge failed verification against the active generation" })),
  )
})

/** Explicit operator install. The same governed reader used by Desktop must accept the private copy before the registry changes. */
export function installAtlasGenesisBundle(input: GenesisBundleInstall, processes: AppProcess.Interface) {
  return installGenesisBundle(input, async (configuration) => {
    await Effect.runPromise(readConfiguredGenesisKnowledge(configuration, processes))
  }, (raw) => Effect.runPromise(Schema.decodeUnknownEffect(ConfigurationRegistry)(raw)))
}
