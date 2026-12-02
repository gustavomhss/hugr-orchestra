import { expect } from "bun:test"
import { Deferred, Effect, Stream } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "../src/effect/layer-node"
import { AppProcess } from "../src/process"
import { DRAIN_GRACE_MS } from "../src/omni-spawner"
import { TcpProxyStartup } from "../src/tcp-proxy-startup"
import { expectSpawn } from "./fixture/omni-expect"
import { testEffect } from "./lib/effect"

const it = testEffect(LayerNode.compile(AppProcess.node))

it.live.skipIf(process.platform !== "linux")("broker diagnostics withhold a secret prefix when root exit ends the adapter before physical stderr EOF", Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const node = Bun.which("node")
  if (!node) return yield* Effect.die("Hosted Node is required for the broker completion control")
  const processes = yield* AppProcess.Service
  const secret = `ghp_${"d".repeat(36)}`
  const prefix = secret.slice(0, 15)
  const descendant = `
    setTimeout(() => require('node:fs').writeSync(2, ${JSON.stringify(secret.slice(15))}), ${DRAIN_GRACE_MS * 3});
    setTimeout(() => {}, ${DRAIN_GRACE_MS * 5});
  `
  const root = `
    const fs = require('node:fs');
    const descendant = require('node:child_process').spawn(process.execPath, ['--eval', ${JSON.stringify(descendant)}], {
      stdio: ['ignore', 'ignore', 'inherit']
    });
    descendant.once('spawn', () => {
      fs.writeSync(2, ${JSON.stringify(prefix)});
      fs.writeSync(1, JSON.stringify({ descendantPid: descendant.pid }));
      descendant.unref();
      process.exitCode = 17;
    });
  `
  const child = yield* processes.spawn(ChildProcess.make(node, ["--eval", root], {
    cwd: import.meta.dir, env: {}, extendEnv: false, stdin: "ignore", stdout: "pipe", stderr: "pipe",
  }))
  const ended = yield* Deferred.make<void>()
  const release = yield* Deferred.make<void>()
  const ready = yield* TcpProxyStartup.observe({
    ...child,
    // Hold refusal until the actual stderr collector has observed the adapter's terminal event.
    stdout: Stream.never,
    stderr: child.stderr.pipe(Stream.ensuring(Deferred.succeed(ended, undefined))),
    exitCode: Deferred.await(release).pipe(Effect.andThen(child.exitCode)),
  })
  const output = yield* child.stdout.pipe(Stream.runCollect)
  const report: { descendantPid: number } = JSON.parse(Buffer.concat([...output]).toString("utf8"))
  expect(report.descendantPid).toBeGreaterThan(0)
  expect(Number(yield* child.exitCode)).toBe(17)
  yield* Deferred.await(ended)
  yield* Effect.yieldNow
  expect(yield* child.isRunning).toBe(false)
  expect(() => process.kill(report.descendantPid, 0)).not.toThrow()
  yield* Deferred.succeed(release, undefined)
  const denial = yield* Effect.flip(ready)
  expect(denial.reason).toBe("sandbox-tcp-proxy-listen-acquisition")
  const detail = JSON.parse(denial.detail ?? "{}") as {
    observedPhase: string; exitCode: number; stderr: { state: string; bytes: number; overflow: boolean; text?: string }
  }
  expect(detail).toMatchObject({ observedPhase: "child-exit-before-ready", exitCode: 17,
    stderr: { state: "eof", bytes: Buffer.byteLength(prefix), overflow: false } })
  expect(detail.stderr.text).toBeUndefined()
  expect(denial.detail).not.toContain(prefix)
}).pipe(Effect.timeout("5 seconds")), 10_000)
