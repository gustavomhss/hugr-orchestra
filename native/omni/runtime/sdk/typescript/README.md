# HuGR Fabric TypeScript candidate

This private ESM package targets a matching native build and Node-API 8.
It runs alongside the existing Node package. Its native ABI must negotiate
the full v1 table before any command starts.

From the workspace root, after CI builds the native workspace, stage the
addon, supervisor and public TypeScript surface into a **new** directory.

```sh
node runtime/sdk/typescript/stage.mjs target/debug /tmp/fabric-candidate
```

Install that directory in an empty Node 22+ consumer with
`npm install --offline --no-audit --no-fund --ignore-scripts /tmp/fabric-candidate`.
The script never downloads an executable or falls back to a checkout.

## Private commands and pipelines

```ts
import { FabricError, run, pipe, spawn } from "hugr-fabric"

try {
  const result = await run("git", ["status", "--short"], { timeoutMs: 5000 })
  if (result.success) console.log(result.stdout)
  else console.error(result.reason, result.exitCode, result.stderr)
} catch (error) {
  if (error instanceof FabricError) console.error(error.code, error.result)
  else throw error
}

const report = await pipe([
  { command: "node", args: ["tests.mjs"] },
  { command: "node", args: ["summarize.mjs"] },
], { text: false })
console.log(report.integrity, report.stages.map(stage => stage.exit?.exitCode))

const child = spawn("node", ["inspect.mjs"])
try {
  for await (const line of child.lines()) {
    if (line.lostBefore) console.error("Missed bytes", line.lostBefore)
    console.log(line.stream, line.text)
  }
  console.log(await child.wait())
} finally {
  await child.dispose()
}
```

A nonzero program exit resolves with a result. A launch error rejects with a
typed error. The error may include a partial capture. A private AbortSignal
requests cancellation of the private operation. Each child has one output
consumer. Dispose stops its tree and releases the handle.

## Authorized sessions

The following calls require an **already authenticated context** supplied by
a trusted host. The standalone addon has no authority to create such a context
from a name or directory. Connecting without a grant reports
`BINDING_REQUIRED`. These examples describe the managed adapter contract.
An installed standalone client can use the dedicated observer channel below.

```ts
import { connect } from "hugr-fabric"

const origin = await connect("checkout")
try {
  const mission = await origin.createMission("Review", { slots: 3, reserved: 1 })
  const session = await origin.createSession("Backend", mission.id)
  const services = await session.up("start-api", [{
    name: "api", command: "node", args: ["api.mjs"],
    ready: { kind: "output", criterion: "listening" },
  }])
  const api = services.request?.services?.find(service => service.name === "api")
  if (api?.ready) {
    const tests = await session.run("suite-42", "node", ["tests.mjs"])
    console.log(tests.request?.result)
    console.log(await origin.status("suite-42", { until: "cleaned", waitMs: 5000 }))
  }
} finally {
  origin.close()
}
```

Keep the original request key across reconnections. Closing a reader or
aborting a local wait releases that observation. An authorized
`origin.cancel(key)` requests cancellation of the managed work. Read the
receipt for the cleanup state. Once `request.target` and `request.execution`
are available, read `origin.output({ target, execution, stream: "stdout" })`.
For a managed pipeline, pair the request target with the specific
`stage.execution`. For a terminal, use `origin.output({ ...control, stream: "pty" })`.
Resume the same attempt and stream with the previous block’s opaque
`position` as the `after` option. Check `lostBefore` on every block, including
an empty block that reports an entirely evicted suffix.

For a managed terminal, call `session.terminal(key, command, args)` and read
`origin.terminal(key)`. A participant takes the observed control with
`origin.take(control, notice)`, writes using the returned version, then calls
`origin.transfer(current, recipient, notice)`. A stale version requires a
new observation. Input is never retried automatically.

## Host-launched observer

A process created by the Rust host through `serve_child` can call
`connectChild({ origin, key, connection })` on its dedicated stdin and stdout.
The host provides the connection number as a bigint and chooses the one
permitted request. The client can query `status()`, request an authorized
`stop()`, and `close()` the channel. A stop receipt acknowledges a request.
Protocol v2 reports the collective `outcome`, whether the owner still observes
a live request (`live`), and its cleanup status separately. Consult the
subsequent status for cleanup. Keep stdout exclusively for wire bytes. See
`observer.mjs` for the child script. Use stderr for diagnostics.

## Qualification

The CI harness stages a fresh candidate under an empty consumer and runs
against the relocated native supervisor and fixture.

```sh
node runtime/sdk/typescript/qualify.mjs --profile target/debug --require-complete
```

Select `--host bun` or `--host deno` in a job with the matching host installed.
Omitting `--require-complete` allows the separate negative negotiation check.
An incompatible table remains explicitly unqualified for execution parity.
The standalone suite covers private commands, streams, pipelines, and refusal
of an unbound origin. Host-authorized workflows require their own integration proof.
