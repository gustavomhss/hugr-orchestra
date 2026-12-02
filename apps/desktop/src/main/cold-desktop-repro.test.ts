// Temporary source-only control. Root may overlay this as
// apps/desktop/src/main/cold-desktop-repro.test.ts for one Actions Linux run.
// It imports production observeNativeFixture and the actual AppProcess/Omni stack.
import { expect } from "bun:test"
import { Cause, Effect, Exit, Fiber } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { AppProcess } from "@orchestra/core/process"
import { DRAIN_GRACE_MS } from "@orchestra/core/omni-spawner"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { testEffect } from "@orchestra/core/test/lib/effect"
import { observeNativeFixture } from "./native-fixture-diagnostics.fixture"

const it = testEffect(LayerNode.compile(AppProcess.node))

it.live.skipIf(process.platform !== "linux")("COLD: an Omni drain-grace EOF must not authorize publication of an incomplete secret", Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const node = Bun.which("node")
  if (!node) return yield* Effect.die("Hosted Node is required for this control")
  const processes = yield* AppProcess.Service
  const secret = `ghp_${"c".repeat(36)}` // Deliberately fictitious; never an ambient credential.
  const prefix = secret.slice(0, 15)
  // The descendant inherits the real stderr pipe but withholds the suffix beyond
  // Omni's unchanged drain grace. It remains bounded even if outer cleanup fails.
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
  const lines: string[] = []
  const diagnostic = yield* observeNativeFixture(child, {
    fixture: "cold-drain-grace", mode: "root-exit-descendant-holds-stderr",
    privateValues: [secret], emit: (line) => { lines.push(line) },
  })
  const original = new Error("controlled marker failure after root exit")
  const result = yield* diagnostic.finish(Effect.gen(function* () {
    diagnostic.phase("natural-root-exit")
    yield* Fiber.join(diagnostic.exitObserver)
    const stdout = Buffer.concat([...(yield* Fiber.join(diagnostic.output))]).toString("utf8")
    const stderr = Buffer.concat([...(yield* Fiber.join(diagnostic.errors))]).toString("utf8")
    const report: { descendantPid: number } = JSON.parse(stdout)
    expect(report.descendantPid).toBeGreaterThan(0)
    // signal 0 is an OS existence observation, not a kill or a claim of reaping.
    expect(() => process.kill(report.descendantPid, 0)).not.toThrow()
    expect(yield* diagnostic.isRunning).toBe(false)
    expect(diagnostic.snapshot().observedExit).toEqual({ status: "code", code: 17 })
    expect(diagnostic.snapshot().stderr.status).toBe("eof")
    expect(stderr).toBe(prefix)
    diagnostic.reason("handle-ended")
    return yield* Effect.die(original)
  }).pipe(Effect.timeout("5 seconds")),
  // No explicit owner stop before publication: the real parent already exited.
  // The enclosing AppProcess scope still unconditionally stops/releases its tree.
  diagnostic.cleanupStep("stderr-joined", Fiber.await(diagnostic.errors)))
    .pipe(Effect.exit)
  expect(Exit.isFailure(result)).toBe(true)
  if (Exit.isFailure(result))
    expect(result.cause.reasons.some((reason) => Cause.isDieReason(reason) && reason.defect === original)).toBe(true)
  expect(lines).toHaveLength(1)
  const published: ReturnType<typeof diagnostic.snapshot> = JSON.parse(lines[0])
  expect(published).toMatchObject({
    phase: "natural-root-exit", observedExit: { status: "code", code: 17 }, handleRunning: false,
    stderr: { status: "eof", overflow: false }, cleanup: { status: "success" },
  })
  // Privacy oracle. Current source is expected to fail here if the hypothesis is real.
  // Do not invert this assertion into a passing test of the leakage.
  expect(published.stderr.text).toBeUndefined()
  expect(lines[0]).not.toContain(prefix)
}), 10_000)
