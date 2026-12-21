import { expect } from "bun:test"
import { Cause, Effect, Exit, Fiber, Stream } from "effect"
import { ChildProcess } from "effect/unstable/process"
import type { ChildProcessHandle } from "effect/unstable/process/ChildProcessSpawner"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { AppProcess } from "@orchestra/core/process"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { testEffect } from "@orchestra/core/test/lib/effect"
import { observeNativeFixture } from "./native-fixture-diagnostics.fixture"

const it = testEffect(LayerNode.compile(AppProcess.node))
type Diagnostic = Effect.Success<ReturnType<typeof observeNativeFixture>>

function owned(
  code: string,
  input: Omit<Parameters<typeof observeNativeFixture>[1], "fixture">,
  stdin: "ignore" | "pipe" = "ignore",
  ...args: string[]
) {
  return Effect.gen(function* () {
    const node = Bun.which("node")
    if (!node) return yield* Effect.die("Hosted Node is required for native diagnostic controls")
    const proc = yield* AppProcess.Service
    const child = yield* proc.spawn(ChildProcess.make(node, ["--eval", code, "--", ...args], {
      cwd: import.meta.dir, env: {}, extendEnv: false, stdin, stdout: "pipe", stderr: "pipe",
    }))
    const diagnostic = yield* observeNativeFixture(child, { fixture: "native-diagnostic-control", ...input })
    return { child, diagnostic }
  })
}

function cleanup(child: ChildProcessHandle, diagnostic: Diagnostic) {
  return diagnostic.cleanupStep("handle-state", diagnostic.isRunning).pipe(
    Effect.flatMap((running) => {
      if (!running) return Effect.void
      diagnostic.beforeOwnerStop()
      return diagnostic.cleanupStep("kill", child.kill({ killSignal: "SIGKILL" }))
    }),
    Effect.andThen(diagnostic.cleanupStep("confirm-stopped", diagnostic.isRunning)),
    Effect.flatMap((running) => running ? Effect.die("Diagnostic control child still running") : Effect.void),
    Effect.andThen(diagnostic.cleanupStep("stdout-join", Fiber.await(diagnostic.output))),
    Effect.andThen(diagnostic.cleanupStep("stderr-join", Fiber.await(diagnostic.errors))),
    Effect.timeout("3 seconds"), Effect.orDie,
  )
}

const ready = (diagnostic: Diagnostic) => Effect.gen(function* () {
  while (diagnostic.snapshot().stderr.bytes === 0) yield* Effect.sleep("5 millis")
}).pipe(Effect.timeout("3 seconds"))

it.live("native diagnostics retain exit 17 and complete stderr while preserving stdout and the original failure", Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const lines: string[] = []
  const { child, diagnostic } = yield* owned("process.stdout.write('private-stdout-body'); process.stderr.write('startup-before-ready\\n'); process.exitCode = 17", {
    mode: "early-exit", emit: (line) => { lines.push(line) },
  })
  const failure = new Error("Owned Node did not reach control marker")
  const result = yield* diagnostic.finish(Effect.gen(function* () {
    diagnostic.phase("control-marker")
    yield* Fiber.join(diagnostic.exitObserver)
    yield* Fiber.join(diagnostic.output)
    yield* Fiber.join(diagnostic.errors)
    expect(yield* diagnostic.isRunning).toBe(false)
    diagnostic.reason("handle-ended")
    return yield* Effect.die(failure)
  }), cleanup(child, diagnostic)).pipe(Effect.exit)
  expect(Exit.isFailure(result)).toBe(true)
  if (Exit.isFailure(result)) expect(result.cause.reasons.some((reason) => Cause.isDieReason(reason) && reason.defect === failure)).toBe(true)
  expect(lines).toHaveLength(1)
  const report: ReturnType<typeof diagnostic.snapshot> = JSON.parse(lines[0])
  expect(report).toMatchObject({ phase: "control-marker", failure: { phase: "control-marker", reason: "handle-ended", observedExit: { status: "code", code: 17 } },
    handleRunning: false, observedExit: { status: "code", code: 17 }, cleanup: { status: "success", phase: "stderr-join" },
    stdout: { bytes: 19, status: "eof" }, stderr: { status: "eof", text: "startup-before-ready", overflow: false } })
  expect(lines[0]).not.toContain("private-stdout-body")
  expect(Buffer.concat([...(yield* Fiber.join(diagnostic.output))]).toString()).toBe("private-stdout-body")
}), 8000)

it.live("native diagnostics freeze the timed out phase before reaping a real held child", Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const lines: string[] = []
  const secret = `ghp_${"a".repeat(36)}`
  const { child, diagnostic } = yield* owned("process.stderr.write(process.argv[1]); setInterval(() => {}, 1000)", {
    mode: "deadline", privateValues: [secret], emit: (line) => { lines.push(line) },
  }, "ignore", secret.slice(0, 15))
  yield* ready(diagnostic)
  const result = yield* diagnostic.finish(Effect.gen(function* () {
    diagnostic.phase("committed-marker")
    expect(yield* diagnostic.isRunning).toBe(true)
    return yield* Effect.never
  }).pipe(Effect.timeout("25 millis")), cleanup(child, diagnostic)).pipe(Effect.exit)
  expect(Exit.isFailure(result)).toBe(true)
  if (Exit.isFailure(result)) expect(Cause.findErrorOption(result.cause)).toMatchObject({ _tag: "Some", value: { _tag: "TimeoutError" } })
  expect(lines).toHaveLength(1)
  const report: ReturnType<typeof diagnostic.snapshot> = JSON.parse(lines[0])
  expect(report).toMatchObject({ phase: "committed-marker", failure: { phase: "committed-marker", handleRunning: true, observedExit: { status: "pending" } },
    handleRunning: false, cleanup: { status: "success", phase: "stderr-join" }, stderr: { suppressed: "owner-stop" } })
  expect(report.stderr.text).toBeUndefined()
  expect(lines[0]).not.toContain(secret.slice(0, 15))
  expect(yield* child.isRunning).toBe(false)
}), 8000)

it.live("native diagnostics never promote a partial secret to publishable text after an explicit parent kill", Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const lines: string[] = []
  const secret = `ghp_${"b".repeat(36)}`
  const { child, diagnostic } = yield* owned("process.stderr.write(process.argv[1]); setInterval(() => {}, 1000)", {
    mode: "parent-kill", privateValues: [secret], emit: (line) => { lines.push(line) },
  }, "ignore", secret.slice(0, 15))
  const failure = new Error("post-kill control failure")
  const result = yield* diagnostic.finish(Effect.gen(function* () {
    yield* ready(diagnostic)
    diagnostic.phase("parent-kill")
    diagnostic.beforeOwnerStop()
    yield* child.kill({ killSignal: "SIGKILL" })
    yield* Fiber.join(diagnostic.exitObserver)
    yield* Fiber.join(diagnostic.errors)
    return yield* Effect.die(failure)
  }), cleanup(child, diagnostic)).pipe(Effect.exit)
  expect(Exit.isFailure(result)).toBe(true)
  expect(lines).toHaveLength(1)
  const report: ReturnType<typeof diagnostic.snapshot> = JSON.parse(lines[0])
  expect(report.stderr.suppressed).toBe("owner-stop")
  expect(report.stderr.text).toBeUndefined()
  expect(lines[0]).not.toContain(secret.slice(0, 15))
  expect(yield* child.isRunning).toBe(false)
}), 8000)

it.live("native diagnostics distinguish interrupted observers and suppress stderr without natural EOF", Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const lines: string[] = []
  const { child, diagnostic } = yield* owned("process.stderr.write('incomplete-private-prefix'); setInterval(() => {}, 1000)", {
    mode: "interruption", emit: (line) => { lines.push(line) },
  })
  yield* diagnostic.finish(Effect.gen(function* () {
    yield* ready(diagnostic)
    yield* Effect.raceFirst(Effect.void, child.exitCode)
    expect(diagnostic.snapshot().observedExit).toEqual({ status: "pending" })
    yield* Fiber.interrupt(diagnostic.exitObserver)
    yield* Fiber.interrupt(diagnostic.errors)
    expect(yield* diagnostic.isRunning).toBe(true)
    expect(diagnostic.snapshot()).toMatchObject({ handleRunning: true, observedExit: { status: "interrupted" },
      stderr: { status: "interrupted", suppressed: "interrupted" } })
    expect(diagnostic.snapshot().stderr.text).toBeUndefined()
  }), cleanup(child, diagnostic))
  expect(lines).toEqual([])
}), 8000)

it.live("native diagnostics inspect complete split stderr before publishing a bounded detail", Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const secret = `ghp_${"a".repeat(36)}`
  const { child, diagnostic } = yield* owned(
    "process.stderr.write(process.argv[1]); process.stdin.once('data', () => { process.stderr.write(process.argv[2]); process.stdin.pause() })",
    { mode: "split-secret" }, "pipe", secret.slice(0, 15), secret.slice(15),
  )
  yield* diagnostic.finish(Effect.gen(function* () {
    yield* ready(diagnostic)
    expect(diagnostic.snapshot().stderr).toMatchObject({ status: "pending", suppressed: "pending" })
    expect(diagnostic.snapshot().stderr.text).toBeUndefined()
    yield* Stream.make(Buffer.from("release")).pipe(Stream.run(child.stdin))
    yield* Fiber.join(diagnostic.exitObserver)
    const original = Buffer.concat([...(yield* Fiber.join(diagnostic.errors))]).toString()
    expect(original).toBe(secret)
    expect(diagnostic.snapshot().stderr).toMatchObject({ status: "eof", overflow: false, suppressed: "sensitive" })
    expect(diagnostic.snapshot().stderr.text).toBeUndefined()
  }), cleanup(child, diagnostic))
}), 8000)

it.live("native diagnostics discard an overflowing copy without truncating the assertion buffer", Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { child, diagnostic } = yield* owned("process.stderr.write('x'.repeat(16 * 1024 + 1))", { mode: "overflow" })
  yield* diagnostic.finish(Effect.gen(function* () {
    yield* Fiber.join(diagnostic.exitObserver)
    const original = Buffer.concat([...(yield* Fiber.join(diagnostic.errors))])
    expect(original.byteLength).toBe(16 * 1024 + 1)
    expect(diagnostic.snapshot().stderr).toMatchObject({ bytes: 16 * 1024 + 1, status: "eof", overflow: true, suppressed: "overflow" })
    expect(diagnostic.snapshot().stderr.text).toBeUndefined()
  }), cleanup(child, diagnostic))
}), 8000)

it.live("native diagnostic publication cannot replace original and cleanup defects", Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { child, diagnostic } = yield* owned("process.exitCode = 0", { mode: "failed-cleanup", emit: () => { throw new Error("diagnostic sink failed") } })
  const original = new Error("original marker failure"), cleanupFailure = new Error("cleanup failure")
  const result = yield* diagnostic.finish(Effect.gen(function* () {
    yield* Fiber.join(diagnostic.exitObserver)
    diagnostic.phase("original-marker")
    return yield* Effect.die(original)
  }), cleanup(child, diagnostic).pipe(Effect.andThen(Effect.die(cleanupFailure)))).pipe(Effect.exit)
  expect(Exit.isFailure(result)).toBe(true)
  if (Exit.isFailure(result)) {
    const defects = result.cause.reasons.flatMap((reason) => Cause.isDieReason(reason) ? [reason.defect] : [])
    expect(defects).toEqual([original, cleanupFailure])
  }
  expect(diagnostic.snapshot()).toMatchObject({ phase: "original-marker", failure: { phase: "original-marker" }, cleanup: { status: "failed" } })
}), 8000)
