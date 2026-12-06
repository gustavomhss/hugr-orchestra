/** Credential-free readiness probe; it performs no task work or model request. */
import { spawn } from "node:child_process"
import { Effect } from "effect"
import { ToolSafetySandbox } from "../packages/core/src/tool-safety-sandbox"
import { ToolSafetySandboxRuntime } from "../packages/core/src/tool-safety-sandbox-runtime"

const directory = process.argv[2]
if (!directory) throw new Error("Expected the isolated fixture directory")
if (process.env.OPENROUTER_API_KEY) throw new Error("The sandbox probe must not receive a provider credential")

const runtime = await Effect.runPromise(ToolSafetySandboxRuntime.ready())
if ("reason" in runtime) {
  console.log(JSON.stringify({ status: "blocked", reason: runtime.reason }))
  process.exitCode = 1
} else {
  const result = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const confined = yield* ToolSafetySandbox.confine({
      command: "/usr/bin/true",
      args: [],
      cwd: directory,
      env: process.env,
      acquire: false,
    })
    return yield* Effect.promise(() => new Promise<{ exitCode: number | null; signal: string | null }>((resolve, reject) => {
      const child = spawn(confined.command, [...confined.args], {
        cwd: directory,
        env: confined.env,
        stdio: ["ignore", "inherit", "inherit"],
      })
      child.once("error", reject)
      child.once("exit", (exitCode, signal) => resolve({ exitCode, signal }))
    }))
  })))
  console.log(JSON.stringify({ status: result.exitCode === 0 ? "ready" : "blocked", runtime: runtime.directory,
    probe: "/usr/bin/true", providerCalls: 0, ...result }))
  process.exitCode = result.exitCode ?? 1
}
