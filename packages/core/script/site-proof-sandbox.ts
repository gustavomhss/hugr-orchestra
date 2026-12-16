/** Credential-free readiness probe; it performs no task work or model request. */
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { AppProcess } from "@orchestra/core/process"
import { ToolSafetySandbox } from "@orchestra/core/tool-safety-sandbox"
import { ToolSafetySandboxRuntime } from "@orchestra/core/tool-safety-sandbox-runtime"

const directory = process.argv[2]
if (!directory) throw new Error("Expected the isolated fixture directory")
if (process.env.OPENROUTER_API_KEY) throw new Error("The sandbox probe must not receive a provider credential")

// The generic diagnostic still uses true. Only the debit launcher requests
// the known failing, immutable baseline through the same shell as the seat.
const debit = process.argv[3] === "--debit-tests"
const probe = debit ? "python3 -m unittest discover -s tests -v" : "/usr/bin/true"
const runtime = await Effect.runPromise(ToolSafetySandboxRuntime.ready())
if ("reason" in runtime) {
  console.log(JSON.stringify({ status: "blocked", reason: runtime.reason }))
  process.exitCode = 1
} else {
  const result = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const confined = yield* ToolSafetySandbox.confine({
      command: debit ? "/bin/sh" : probe,
      args: debit ? ["-c", probe] : [],
      cwd: directory,
      env: process.env,
      acquire: false,
    })
    const processes = yield* AppProcess.Service
    return yield* processes.run(ChildProcess.make(confined.command, confined.args, {
      cwd: directory,
      env: confined.env,
      extendEnv: false,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    }), { requireCompleteOutput: true })
  }).pipe(Effect.provide(LayerNode.compile(AppProcess.node)))))
  process.stdout.write(result.stdout)
  process.stderr.write(result.stderr)
  // Exit 1 alone is insufficient. The launcher checks all four failure names
  // and the seven-test summary before allowing a provider turn.
  const ready = result.exitCode === (debit ? 1 : 0)
  console.log(JSON.stringify({ status: ready ? "ready" : "blocked", runtime: runtime.directory,
    probe, providerCalls: 0, exitCode: result.exitCode, signal: null }))
  process.exitCode = ready ? 0 : result.exitCode || 1
}
