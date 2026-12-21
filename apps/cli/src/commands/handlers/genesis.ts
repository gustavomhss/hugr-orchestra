import { realpath } from "node:fs/promises"
import path from "node:path"
import { Effect, Option } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { ChildProcessSpawner } from "effect/unstable/process/ChildProcessSpawner"
import { installAtlasGenesisBundle } from "@orchestra/core/atlas-genesis"
import { AppProcess } from "@orchestra/core/process"
import { Flag } from "@orchestra/core/flag/flag"
import { Commands } from "../commands"
import { Runtime } from "../../framework/runtime"
import { InstallationVersion } from "@orchestra/core/installation/version"
import { comparePrepared, readPrepared } from "./genesis-refresh"
import { resolveGenesisCompanion } from "./genesis-companion"

export default Runtime.handler(
  Commands.commands.genesis,
  Effect.fn("cli.genesis")(function* (input) {
    const cli = yield* Effect.promise(() => realpath(process.execPath))
    const companion = yield* Effect.promise(() => resolveGenesisCompanion(cli, process.platform, process.arch, InstallationVersion).catch(() => undefined))
    if (!companion) {
      console.error(JSON.stringify({ kind: "error", error: "Genesis companion missing or failed integrity verification in this Orchestra installation" }))
      process.exitCode = 1
      return
    }
    const executable = companion.path

    if (input.operation === "install-bundle") {
      const destination = Option.getOrUndefined(input.outputOrApproval)
      if (!destination) {
        console.error(JSON.stringify({ kind: "error", error: "install-bundle requires the Desktop userData directory" }))
        process.exitCode = 1
        return
      }
      const install = Effect.gen(function* () {
        const processes = yield* AppProcess.Service
        const installed = yield* Effect.tryPromise(() => installAtlasGenesisBundle({
          project: path.resolve(input.repo), bundle: path.resolve(input.input), userData: path.resolve(destination), executable,
          ...(companion.sha256 === undefined ? {} : { executableSha256: companion.sha256 }),
        }, processes))
        console.log(JSON.stringify({ kind: "installed", ...installed }))
      }).pipe(
        Effect.provide(AppProcess.layerWith(Flag.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER)),
        Effect.catch((error) => Effect.sync(() => {
          console.error(JSON.stringify({ kind: "error", error: "Genesis bundle installation refused", detail: error.message }))
          process.exitCode = 1
        })),
      )
      yield* install
      return
    }

    const spawner = yield* ChildProcessSpawner
    const output = Option.getOrUndefined(input.outputOrApproval)
    const exit = yield* Effect.scoped(
      Effect.gen(function* () {
        const baseline = input.operation === "refresh"
          ? yield* Effect.tryPromise(() => readPrepared(input.repo, input.input))
          : undefined
        if (baseline && !output) return yield* Effect.fail(new Error("refresh requires a new candidate path"))
        const args = baseline && output
          ? ["prepare", input.repo, baseline.candidate.transport.path, output]
          : [input.operation, input.repo, input.input, ...Option.toArray(input.outputOrApproval)]
        const child = yield* spawner.spawn(ChildProcess.make(executable, args, {
          stdin: "ignore",
          stdout: baseline ? "ignore" : "inherit",
          stderr: "inherit",
          extendEnv: true,
        }))
        const code = yield* child.exitCode
        if (code === 0 && baseline && output) {
          const delta = yield* Effect.tryPromise(async () => comparePrepared(baseline, await readPrepared(input.repo, output)))
          console.log(JSON.stringify(delta))
        }
        return code
      }),
    ).pipe(Effect.catch((error) => Effect.sync(() => {
      const message = input.operation === "refresh" ? "Genesis refresh refused" : "Could not start Genesis companion"
      console.error(JSON.stringify({ kind: "error", error: message, detail: error.message }))
      return 1
    })))
    process.exitCode = Number(exit)
  }),
)
