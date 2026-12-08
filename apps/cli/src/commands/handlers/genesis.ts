import { lstat, realpath } from "node:fs/promises"
import path from "node:path"
import { Effect, Option } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { ChildProcessSpawner } from "effect/unstable/process/ChildProcessSpawner"
import { installAtlasGenesisBundle } from "@orchestra/core/atlas-genesis"
import { AppProcess } from "@orchestra/core/process"
import { Flag } from "@orchestra/core/flag/flag"
import { Commands } from "../commands"
import { Runtime } from "../../framework/runtime"

export default Runtime.handler(
  Commands.commands.genesis,
  Effect.fn("cli.genesis")(function* (input) {
    const cli = yield* Effect.promise(() => realpath(process.execPath))
    const executable = path.join(path.dirname(cli), process.platform === "win32" ? "orchestra-genesis.exe" : "orchestra-genesis")
    const regular = yield* Effect.promise(() => lstat(executable).then((entry) => entry.isFile(), () => false))
    if (!regular) {
      console.error(JSON.stringify({ kind: "error", error: "Genesis companion missing from this Orchestra installation" }))
      process.exitCode = 1
      return
    }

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
    const args = [input.operation, input.repo, input.input, ...Option.toArray(input.outputOrApproval)]
    const exit = yield* Effect.scoped(
      Effect.gen(function* () {
        const child = yield* spawner.spawn(ChildProcess.make(executable, args, {
          stdin: "ignore",
          stdout: "inherit",
          stderr: "inherit",
          extendEnv: true,
        }))
        return yield* child.exitCode
      }),
    ).pipe(Effect.catch((error) => Effect.sync(() => {
      console.error(JSON.stringify({ kind: "error", error: "Could not start Genesis companion", detail: error.message }))
      return 1
    })))
    process.exitCode = Number(exit)
  }),
)
