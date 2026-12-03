export * as LeanShell from "./lean-shell"

import { realpath } from "node:fs/promises"
import path from "node:path"
import { Effect, Option } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { Flag } from "../flag/flag"
import type { AppProcess } from "../process"
import { Shell } from "../shell"
import { ToolEnvironment } from "../tool-environment"

interface Collector {
  readonly node: string
  readonly script: string
}

export const installed = Effect.fn("LeanShell.installed")(function* (app: AppProcess.Interface) {
  if (!Flag.ORCHESTRA_LEAN_SHELL_CAPTURE || process.platform === "win32") return
  const binary = yield* Effect.tryPromise(() => realpath(process.execPath)).pipe(Effect.option)
  if (Option.isNone(binary)) return
  const script = path.join(path.dirname(binary.value), "lean", "dist", "cli", "shell.js")
  if (!(yield* Effect.tryPromise(() => Bun.file(script).exists()).pipe(Effect.orElseSucceed(() => false)))) return

  const search = (process.env.PATH ?? "").split(path.delimiter).filter((directory) => path.isAbsolute(directory)).join(path.delimiter)
  const node = search && Bun.which("node", { PATH: search })
  if (!node) return
  const version = yield* app.run(ChildProcess.make(node, ["--version"], {
    env: ToolEnvironment.select(process.env).env,
    extendEnv: false,
  }), { timeout: "2 seconds", maxOutputBytes: 128 }).pipe(Effect.option)
  if (Option.isNone(version) || version.value.exitCode !== 0) return
  const major = /^v(\d+)\.\d+\.\d+/.exec(version.value.stdout.toString("utf8"))?.[1]
  if (!major || Number(major) < 22) return
  return { node, script } satisfies Collector
})

/** The caller passes the environment-scrubbed command after sandbox and PTY selection. */
export const capture = Effect.fn("LeanShell.capture")(function* (
  command: ChildProcess.Command,
  installed: Effect.Effect<Collector | undefined>,
) {
  if (command._tag !== "StandardCommand" || command.options.extendEnv !== false) return command
  const shell = command.options.shell
  if (typeof shell !== "string" || !path.isAbsolute(shell) || path.basename(shell) === "hugr-lean-shell") return command
  const calls = Shell.invocation(shell, command.command, command.args)
  if (calls?.args[0] !== "-c") return command
  const collector = yield* installed
  if (!collector || shell === collector.script) return command

  return ChildProcess.make(collector.node, [collector.script, ...calls.args], {
    ...command.options,
    shell: false,
    env: { ...command.options.env, HUGR_LEAN_REAL_SHELL: shell, HUGR_LEAN_SHELL_MODE: "capture" },
  })
})
