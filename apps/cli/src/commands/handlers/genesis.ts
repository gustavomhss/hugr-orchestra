import { lstat, realpath } from "node:fs/promises"
import path from "node:path"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { ChildProcessSpawner } from "effect/unstable/process/ChildProcessSpawner"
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

    const spawner = yield* ChildProcessSpawner
    const args = [input.operation, input.repo, input.input, ...(input.outputOrApproval === undefined ? [] : [input.outputOrApproval])]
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
