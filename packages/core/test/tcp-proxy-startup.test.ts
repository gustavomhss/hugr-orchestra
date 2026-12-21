import { expect } from "bun:test"
import { Cause, Deferred, Effect, Exit, Fiber, Queue, Stream } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { BackendToolkitDiagnostics } from "../src/backend-toolkit/diagnostics"
import { LayerNode } from "../src/effect/layer-node"
import { AppProcess } from "../src/process"
import { TcpProxyStartup } from "../src/tcp-proxy-startup"
import { ToolSafety } from "../src/tool-safety"
import { expectSpawn } from "./fixture/omni-expect"
import { testEffect } from "./lib/effect"

const it = testEffect(LayerNode.compile(AppProcess.node))
const HOLD = 'process.stdin.resume();process.stdin.once("end",()=>process.exit(0));'
type Child = Parameters<typeof TcpProxyStartup.observe>[0]

const worker = (
  script: string,
  boundary: (child: Child) => Child = (child) => child,
  ...args: string[]
) => Effect.gen(function* () {
  const processes = yield* AppProcess.Service
  const child = yield* processes.spawn(ChildProcess.make("node", ["-e", HOLD + script, "--", ...args], {
    env: BackendToolkitDiagnostics.environment(process.cwd()), stdin: "pipe", forceKillAfter: "2 seconds",
  }))
  const input = yield* Queue.make<Uint8Array, Cause.Done>()
  const writer = yield* Stream.fromQueue(input).pipe(Stream.run(child.stdin), Effect.forkScoped)
  const ready = yield* TcpProxyStartup.observe(boundary(child))
  yield* Effect.addFinalizer(() => Effect.gen(function* () {
    yield* Queue.end(input)
    yield* Effect.all([Fiber.join(writer).pipe(Effect.exit), child.exitCode.pipe(Effect.exit)], {
      concurrency: "unbounded",
    }).pipe(Effect.timeoutOrElse({
      duration: "2 seconds",
      orElse: () => child.kill({ forceKillAfter: "2 seconds" }).pipe(
        Effect.ensuring(Fiber.interrupt(writer)), Effect.orDie,
      ),
    }))
  }))
  return { child, input, ready }
})

function diagnostic(denial: ToolSafety.Denied) {
  expect(denial.reason).toBe("sandbox-tcp-proxy-listen-acquisition")
  expect(denial.detail).toBeDefined()
  return JSON.parse(denial.detail ?? "{}") as {
    observedPhase: string
    elapsedMs: number
    readyPrefixBytes: number
    exitCode?: number
    stderr: { state: string; bytes: number; retainedBytes: number; overflow: boolean; redacted: boolean; text?: string }
  }
}

const bytes = (stream: Child["stdout"]) => stream.pipe(
  Stream.flatMap((chunk) => Stream.fromIterable(Array.from(chunk, (byte) => new Uint8Array([byte])))),
)

// Hold the two refusal observations while the real stderr collector finishes. This tests complete-output
// publication independently of OS scheduling; production never waits for stderr to enrich a refusal.
const completedStderr = (
  script: string,
  boundary: (stream: Child["stderr"]) => Child["stderr"] = (stream) => stream,
  ...args: string[]
) =>
  Effect.gen(function* () {
    const ended = yield* Deferred.make<void>()
    const release = yield* Deferred.make<void>()
    const fixture = yield* worker(script, (child) => ({
      ...child,
      stdout: Stream.concat(child.stdout, Stream.never),
      stderr: boundary(child.stderr).pipe(Stream.ensuring(Deferred.succeed(ended, undefined))),
      exitCode: Deferred.await(release).pipe(Effect.andThen(child.exitCode)),
    }), ...args)
    yield* fixture.child.exitCode
    yield* Deferred.await(ended)
    // The stream finalizer signals before observe's onExit records its terminal state.
    yield* Effect.yieldNow
    yield* Deferred.succeed(release, undefined)
    return yield* Effect.flip(fixture.ready)
  })

it.live("accepts fragmented READY, drains later bytes, and releases the real child through stdin EOF", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const drained = yield* Deferred.make<void>()
  const received = { bytes: 0 }
  const tail = "ignored-after-ready"
  const fixture = yield* worker(`process.stdout.write("READY\\n");process.stdin.on("data",chunk=>process.stdout.write(chunk));`,
    (child) => ({
      ...child,
      stdout: bytes(child.stdout).pipe(Stream.mapEffect((chunk) => Effect.gen(function* () {
        received.bytes += chunk.length
        if (received.bytes === 6 + tail.length) yield* Deferred.succeed(drained, undefined)
        return chunk
      }))),
    }))
  yield* fixture.ready
  expect(yield* fixture.child.isRunning).toBe(true)
  yield* Queue.offer(fixture.input, Buffer.from(tail))
  yield* Deferred.await(drained)
  yield* fixture.ready
  yield* Queue.end(fixture.input)
  expect(Number(yield* fixture.child.exitCode)).toBe(0)
}))

it.live("rejects malformed and overlong READY chunks with the same public refusal", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  yield* Effect.forEach(["WRONG\n", "READY\nextra"], (frame) => Effect.scoped(Effect.gen(function* () {
    const fixture = yield* worker("process.stdout.write(process.argv[1],()=>process.exit(17));", (child) => ({
      ...child,
      // Explicitly control the transport chunk; OS pipe reads may otherwise split an overlong write at READY.
      stdout: Stream.fromEffect(child.stdout.pipe(Stream.runCollect, Effect.map((chunks) => Buffer.concat(Array.from(chunks))))),
      exitCode: Effect.never,
    }), frame)
    const denial = yield* Effect.flip(fixture.ready)
    expect(diagnostic(denial)).toMatchObject({ observedPhase: "invalid-ready", readyPrefixBytes: 0 })
    expect(denial.detail).not.toContain(frame)
  })))
}))

it.live("reports the first observed early termination without assuming exit wins over stdout EOF", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const fixture = yield* worker("process.exit(17)")
  const detail = diagnostic(yield* Effect.flip(fixture.ready))
  expect(["child-exit-before-ready", "stdout-eof-before-ready"]).toContain(detail.observedPhase)
  expect(detail.readyPrefixBytes).toBe(0)
  if (detail.observedPhase === "child-exit-before-ready") expect(detail.exitCode).toBe(17)
  expect(Number(yield* fixture.child.exitCode)).toBe(17)
}))

it.live("distinguishes partial EOF and typed stdout or exit observation errors without exposing them", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  yield* Effect.forEach(["stdout-eof-before-ready", "stdout-error", "exit-observation-error"], (phase) => Effect.scoped(Effect.gen(function* () {
    const fixture = yield* worker(phase === "exit-observation-error" ? "" : 'process.stdout.write("REA",()=>process.exit(17));',
      (child) => ({
        ...child,
        stdout: phase === "stdout-error" ? Stream.concat(child.stdout, Stream.fail(new Error("private stdout error"))) : child.stdout,
        exitCode: phase === "exit-observation-error" ? Effect.fail(new Error("private exit error")) : Effect.never,
      }))
    const denial = yield* Effect.flip(fixture.ready)
    const detail = diagnostic(denial)
    expect(detail.observedPhase).toBe(phase)
    expect(detail.readyPrefixBytes).toBe(phase === "exit-observation-error" ? 0 : 3)
    expect(detail.exitCode).toBeUndefined()
    expect(denial.detail).not.toContain("private")
  })))
}))

it.live("keeps the five-second deadline and freezes incomplete stderr before cleanup observes exit", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const outcome = yield* Effect.scoped(Effect.gen(function* () {
    const fixture = yield* worker('process.stderr.write("partial ghp_credential");')
    const denial = yield* Effect.flip(fixture.ready)
    expect(yield* fixture.child.isRunning).toBe(true)
    expect(diagnostic(denial)).toMatchObject({
      observedPhase: "ready-timeout", readyPrefixBytes: 0,
      stderr: { state: "open", overflow: false },
    })
    return { child: fixture.child, denial, snapshot: denial.detail }
  }))
  expect(Number(yield* outcome.child.exitCode)).toBe(0)
  expect(outcome.denial.detail).toBe(outcome.snapshot)
  const detail = diagnostic(outcome.denial)
  expect(detail.elapsedMs).toBeGreaterThanOrEqual(4_950)
  expect(detail.exitCode).toBeUndefined()
  expect(detail.stderr.text).toBeUndefined()
  expect(outcome.denial.detail).not.toContain("ghp_")
}), 15_000)

it.live("preserves caller interruption while awaiting READY and closes the real child", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const waiting = yield* Deferred.make<void>()
  const spawned = yield* Deferred.make<Effect.Success<ReturnType<typeof worker>>>()
  const pending = yield* Effect.scoped(Effect.gen(function* () {
    const fixture = yield* worker("", (child) => ({
      ...child,
      exitCode: Deferred.succeed(waiting, undefined).pipe(Effect.andThen(child.exitCode)),
    }))
    yield* Deferred.succeed(spawned, fixture)
    yield* fixture.ready
  })).pipe(Effect.forkScoped)
  const fixture = yield* Deferred.await(spawned)
  yield* Deferred.await(waiting)
  yield* Fiber.interrupt(pending)
  expect(Exit.hasInterrupts(yield* Fiber.await(pending))).toBe(true)
  expect(Number(yield* fixture.child.exitCode)).toBe(0)
}))

it.live("copies at most 16 KiB and sanitizes complete stderr before limiting published text", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const chunks: Uint8Array[] = []
  const denial = yield* completedStderr('process.stderr.write("\\x1b[31m"+"a".repeat(16*1024-9)+"\\x1b[0m",()=>process.exit(17));',
    (stream) => Stream.concat(stream.pipe(Stream.tap((chunk) => Effect.sync(() => { chunks.push(chunk) }))),
      Stream.fromEffect(Effect.sync(() => {
        // Mutation after consumption catches retained views; an empty chunk at the cap must not mean overflow.
        chunks.forEach((chunk) => chunk.fill(0x78))
        return new Uint8Array()
      }))))
  const detail = diagnostic(denial)
  expect(detail.stderr).toMatchObject({ state: "eof", bytes: 16 * 1024, retainedBytes: 16 * 1024, overflow: false, redacted: false })
  expect(detail.stderr.text).toBe("a".repeat(4096))
  expect(denial.detail).not.toContain("\\u001b")
}))

it.live("redacts complete credentials split across chunks, including terminal escapes", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  yield* Effect.forEach(["ghp_" + "x".repeat(36), "ghp_\x1b[31m" + "x".repeat(36) + "\x1b[0m"], (token) =>
    Effect.scoped(Effect.gen(function* () {
      const denial = yield* completedStderr("process.stderr.write(process.argv[1],()=>process.exit(17));", bytes, token)
      const detail = diagnostic(denial)
      expect(detail.stderr).toMatchObject({ state: "eof", overflow: false, redacted: true })
      expect(detail.stderr.text).toBeUndefined()
      expect(denial.detail).not.toContain("ghp_")
      expect(denial.detail).not.toContain("x".repeat(36))
    })))
}))

it.live("continues draining beyond the capture cap and withholds the overflowed prefix", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  // Exceed both the capture cap and the spawner's 8 MiB queue so stopping the drain would block this child.
  const denial = yield* completedStderr('process.stderr.write(Buffer.alloc(16*1024*1024,0x61),()=>process.exit(17));')
  const detail = diagnostic(denial)
  expect(detail.stderr).toMatchObject({ state: "eof", bytes: 16 * 1024 * 1024, retainedBytes: 16 * 1024, overflow: true })
  expect(detail.stderr.text).toBeUndefined()
}), 15_000)

it.live("does not publish a stderr prefix when its stream fails", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const denial = yield* completedStderr('process.stderr.write("partial ghp_credential",()=>process.exit(17));',
    (stream) => Stream.concat(stream, Stream.fail(new Error("private stderr error"))))
  const detail = diagnostic(denial)
  expect(detail.stderr).toMatchObject({ state: "error", bytes: 22, overflow: false })
  expect(detail.stderr.text).toBeUndefined()
  expect(denial.detail).not.toContain("ghp_")
  expect(denial.detail).not.toContain("private")
}))

it.live("withholds details when a handle decorator ends stderr before collecting all physical output", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const denial = yield* completedStderr('process.stderr.write("private-prefix-with-a-suffix",()=>process.exit(17));',
    (stream) => bytes(stream).pipe(Stream.take(1)))
  expect(diagnostic(denial).stderr).toMatchObject({ state: "eof", bytes: 1, overflow: false })
  expect(diagnostic(denial).stderr.text).toBeUndefined()
  expect(denial.detail).not.toContain("private-prefix")
}))

it.live("successful termination of an unverified stream never certifies complete stderr", () => Effect.gen(function* () {
  const ended = yield* Deferred.make<void>()
  const release = yield* Deferred.make<void>()
  const ready = yield* TcpProxyStartup.observe({
    stdout: Stream.never,
    stderr: Stream.make(Buffer.from("unverified-private-prefix")).pipe(Stream.ensuring(Deferred.succeed(ended, undefined))),
    exitCode: Deferred.await(release).pipe(Effect.as(17)),
  })
  yield* Deferred.await(ended)
  yield* Effect.yieldNow
  yield* Deferred.succeed(release, undefined)
  const denial = yield* Effect.flip(ready)
  expect(diagnostic(denial).stderr).toMatchObject({ state: "eof", bytes: 25, overflow: false })
  expect(diagnostic(denial).stderr.text).toBeUndefined()
  expect(denial.detail).not.toContain("unverified-private-prefix")
}))
