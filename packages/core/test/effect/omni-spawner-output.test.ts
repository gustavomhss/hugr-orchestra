// The omni Effect spawner's output fidelity (integration plan WP1, tests 4, 5 and 8): large and stalled reads lose
// no byte, and exit ordering keeps the full output. Shared fixtures: omni-spawner-fixture.ts.
import { describe, expect, spyOn } from "bun:test"
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { Cause, Effect, Exit, Fiber, Scope, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/unstable/process"
import { PlatformError } from "effect/PlatformError"
import { ActivityIsolationPolicy } from "@orchestra/core/activity-isolation-policy"
import { ActivityMonitor } from "@orchestra/core/activity-monitor"
import { ActivityStopOwnedCohort } from "@orchestra/core/activity-stop-owned-cohort"
import { Database } from "@orchestra/core/database/database"
import { Omni } from "@orchestra/core/omni"
import { OmniAdoption } from "@orchestra/core/omni-adoption"
import { OmniSpawner } from "@orchestra/core/omni-spawner"
import { expectSpawn } from "../fixture/omni-expect"
import { bytes, catFile, fx, LONG, mode, repository, sha, Spawner, swept, until } from "./omni-spawner-fixture"

const MIB = 1024 * 1024
const FRAME = 64 * 1024
// Two independently paced writers, with numbered, distinct binary frames. Physical progress markers and an
// explicit release hold the root alive until the test has observed both complete streams, not merely exitCode.
const writer = `
const fs = require('node:fs'), path = require('node:path');
const [dir, nonce, mib] = process.argv.slice(-3);
const mark = name => fs.writeFileSync(path.join(dir, name), nonce);
const emit = async (stream, seed, label) => {
  for (let i = 0; i < Number(mib) * 16; i++) {
    const bytes = Buffer.alloc(65536, (i * 31 + seed) & 255);
    bytes.writeUInt32LE(i, 0); bytes.writeUInt32LE(seed, 4);
    await new Promise((resolve, reject) => stream.write(bytes, error => error ? reject(error) : resolve()));
    if ((i + 1) % 16 === 0) mark(label + '-' + ((i + 1) / 16));
  }
};
(async () => {
  mark('ready');
  await Promise.all([emit(process.stdout, 17, 'stdout'), emit(process.stderr, 189, 'stderr')]);
  mark('written');
  while (!fs.existsSync(path.join(dir, 'release'))) await new Promise(resolve => setTimeout(resolve, 10));
})().catch(error => { console.error(error); process.exitCode = 1 });
`
function writing(mib: number) {
  return Effect.acquireRelease(Effect.promise(async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "orchestra-fabric-pressure-"))
    const nonce = `fabric-pressure-${randomUUID()}`
    const args = ["-e", writer, dir, nonce, String(mib)]
    return {
      dir, nonce, args,
      command: ChildProcess.make(process.execPath, args, { stdin: "ignore", killSignal: "SIGKILL" }),
      marked: (name: string) => {
        const file = path.join(dir, name)
        return existsSync(file) && readFileSync(file, "utf8") === nonce
      },
      release: () => writeFile(path.join(dir, "release"), nonce),
    }
  }), (fixture) => Effect.promise(() => rm(fixture.dir, { recursive: true, force: true })))
}
function expectedHash(mib: number, seed: number) {
  const hash = createHash("sha256")
  for (let i = 0; i < mib * MIB / FRAME; i++) {
    const bytes = Buffer.alloc(FRAME, (i * 31 + seed) & 255)
    bytes.writeUInt32LE(i, 0)
    bytes.writeUInt32LE(seed, 4)
    hash.update(bytes)
  }
  return hash.digest("hex")
}


// The omni binaries exist only in runs that turn omni on (test-ci provides them with the flag), so a flag-off run
// skips this file; the positive control (D-L1) makes sure flag-on runs do spawn through omni.
describe.skipIf(mode === "off")("omni spawner", () => {
  fx.live(
    "4. git cat-file --batch with 200 objects and one blob over 20 MiB is byte-identical",
    () =>
      Effect.gen(function* () {
        const svc = yield* Spawner
        const blobs = [
          ...Array.from({ length: 200 }, (_, index) => randomBytes(64 + index * 37)),
          randomBytes(21 * 1024 * 1024),
        ]
        const repo = yield* Effect.acquireRelease(
          Effect.promise(() => repository(blobs)),
          (repo) => Effect.promise(() => repo[Symbol.asyncDispose]()),
        )
        const handle = yield* svc.spawn(catFile(repo))
        const [out, code] = yield* Effect.all([bytes(handle.stdout), handle.exitCode], { concurrency: "unbounded" })
        expect(code).toBe(ChildProcessSpawner.ExitCode(0))
        expect(out.length).toBe(repo.expected.length)
        expect(out.equals(repo.expected)).toBe(true)
      }),
    LONG,
  )

  fx.live(
    "5. a 200 ms event-loop block during a 64 MiB cat-file loses 0 bytes",
    () =>
      Effect.gen(function* () {
        const svc = yield* Spawner
        const repo = yield* Effect.acquireRelease(
          Effect.promise(() => repository([randomBytes(64 * 1024 * 1024)])),
          (repo) => Effect.promise(() => repo[Symbol.asyncDispose]()),
        )
        const handle = yield* svc.spawn(catFile(repo))
        const blocks = { done: 0 }
        let seen = 0
        // Blocks the whole event loop (the pump included) right away and again past 32 MiB.
        const stalled = handle.stdout.pipe(
          Stream.tap((chunk) =>
            Effect.sync(() => {
              seen += chunk.length
              if (blocks.done === 0 || (blocks.done === 1 && seen > 32 * 1024 * 1024)) {
                blocks.done++
                const end = Date.now() + 200
                while (Date.now() < end) {}
              }
            }),
          ),
        )
        const [out, code] = yield* Effect.all([bytes(stalled), handle.exitCode], { concurrency: "unbounded" })
        expect(blocks.done).toBe(2)
        expect(code).toBe(ChildProcessSpawner.ExitCode(0))
        expect(out.length).toBe(repo.expected.length)
        expect(sha(out)).toBe(sha(repo.expected))
      }),
    LONG,
  )

  fx.live(
    "8. exit ordering: exit wins the race, then the joined reader holds the full output",
    () =>
      Effect.gen(function* () {
        const svc = yield* Spawner
        const size = 24 * 1024 * 1024
        const handle = yield* svc.spawn(
          ChildProcess.make(process.execPath, [
            "-e",
            `process.stdout.write(Buffer.alloc(${size - 4}, 97)); process.stdout.write("END\\n")`,
          ]),
        )
        const chunks: Uint8Array[] = []
        const reader = yield* Effect.forkScoped(
          Stream.runForEach(handle.all, (chunk) => Effect.sync(() => void chunks.push(chunk))),
        )
        // The shell tool's pattern: exit races the reader, and only after exit is the reader joined.
        const exit = yield* Effect.raceAll([
          handle.exitCode.pipe(Effect.map((code) => ({ kind: "exit" as const, code }))),
          Fiber.join(reader).pipe(Effect.andThen(Effect.never)),
        ])
        yield* Fiber.join(reader)
        const out = Buffer.concat(chunks)
        expect(exit).toEqual({ kind: "exit", code: ChildProcessSpawner.ExitCode(0) })
        expect(out.length).toBe(size)
        expect(out.subarray(-4).toString()).toBe("END\n")
      }),
    LONG,
  )

  fx.live(
    "preclaimed managed pipes withstand delayed native handoff and late host reads with exact binary bytes on both streams",
    () => Effect.gen(function* () {
      const svc = yield* Spawner
      const fixture = yield* writing(44)
      const binding = yield* Effect.promise(() => Omni.load())
      const native = binding.spawnWithOutput
      const gate = Promise.withResolvers<void>()
      let pair: Awaited<ReturnType<typeof native>> | undefined
      // Delay only the actual Fabric return to the managed adapter. This is not a fake child or fake output source;
      // native readers and the writer really run while Core has not received the iterator. Ordinary spawn cannot
      // satisfy this witness (and its explicit no-consumer control below must lose bytes).
      const witness = spyOn(binding, "spawnWithOutput").mockImplementation(async (...args) => {
        const acquired = await native(...args)
        pair = acquired
        await gate.promise
        return acquired
      })
      expectSpawn(import.meta.path)
      const before = Omni.snapshot()
      yield* Effect.gen(function* () {
        const spawning = yield* Effect.forkScoped(svc.spawn(fixture.command))
        yield* Effect.promise(() => until(() => pair !== undefined && fixture.marked("stdout-8") && fixture.marked("stderr-8")))
        expect(witness).toHaveBeenCalledTimes(1)
        expect(pair!.child.droppedBytes).toEqual({ stdout: 0, stderr: 0 })
        expect(() => pair!.child.output[Symbol.asyncIterator]()).toThrow()
        expect((yield* Effect.promise(() => pair!.child.processes())).some((process) => process.pid === pair!.child.pid)).toBe(true)
        yield* Effect.sleep("200 millis")
        expect(fixture.marked("written")).toBe(false)
        gate.resolve()
        const handle = yield* Fiber.join(spawning)
        // The host pump now exists, but neither host stream is subscribed. Both native and host budgets apply.
        yield* Effect.promise(() => until(() => fixture.marked("stdout-20") || fixture.marked("stderr-20")))
        expect(fixture.marked("written")).toBe(false)
        expect(yield* handle.isRunning).toBe(true)
        const total = 44 * MIB
        const seen = { stdout: 0, stderr: 0 }
        const hash = { stdout: createHash("sha256"), stderr: createHash("sha256") }
        const consume = (stream: "stdout" | "stderr") => Stream.runForEach(handle[stream], (chunk) => Effect.sync(() => {
          seen[stream] += chunk.length
          hash[stream].update(chunk)
        }))
        const stdout = yield* Effect.forkScoped(consume("stdout"))
        const stderr = yield* Effect.forkScoped(consume("stderr"))
        yield* Effect.promise(() => until(() => seen.stdout >= total && seen.stderr >= total && fixture.marked("written")))
        yield* Effect.promise(fixture.release)
        yield* Fiber.join(stdout)
        yield* Fiber.join(stderr)
        expect(yield* handle.exitCode).toBe(ChildProcessSpawner.ExitCode(0))
        expect(seen).toEqual({ stdout: total, stderr: total })
        expect(hash.stdout.digest("hex")).toBe(expectedHash(44, 17))
        expect(hash.stderr.digest("hex")).toBe(expectedHash(44, 189))
        expect(pair!.child.droppedBytes).toEqual({ stdout: 0, stderr: 0 })
        expect(OmniSpawner.outputCompletion(handle, "stdout")).toEqual({ state: "natural-eof", bytes: total })
        expect(OmniSpawner.outputCompletion(handle, "stderr")).toEqual({ state: "natural-eof", bytes: total })
      }).pipe(
        Effect.ensuring(Effect.sync(() => { gate.resolve(); witness.mockRestore() })),
        Effect.scoped,
      )
      expect(yield* Effect.promise(() => pair!.child.processes())).toEqual([])
      expect(yield* Effect.promise(() => swept(fixture.nonce))).toEqual([])
      expect(Omni.snapshot().spawns - before.spawns).toBe(1)
      expect(Omni.snapshot().delegations - before.delegations).toBe(0)
    }),
    LONG,
  )

  fx.live(
    "ordinary spawn delayed-claim control retains exactly 1 MiB per stream and accounts for native loss",
    () => Effect.gen(function* () {
      const fixture = yield* writing(3)
      const binding = yield* Effect.promise(() => Omni.load())
      // Deliberately do not declare a managed spawn here: this is the native ordinary-spawn negative control.
      yield* Effect.scoped(Effect.gen(function* () {
        const child = yield* Effect.acquireRelease(Effect.sync(() => binding.spawn(process.execPath, fixture.args, {
          text: false, backpressure: true, stdin: "closed",
        })), (child) => Effect.promise(() => child.stop({ graceMs: 0 })))
        yield* Effect.promise(() => until(() => fixture.marked("written") && child.droppedBytes.stdout === 2 * MIB && child.droppedBytes.stderr === 2 * MIB))
        const received = { stdout: 0, stderr: 0 }
        const lost = { stdout: 0, stderr: 0 }
        yield* Effect.promise(async () => {
          const iterator = child.output[Symbol.asyncIterator]()
          try {
            await fixture.release()
            for (;;) {
              const next = await iterator.next()
              if (next.done) break
              const chunk = next.value
              if (chunk.stream === "pty") throw new Error("unexpected PTY output")
              received[chunk.stream] += chunk.data.length
              lost[chunk.stream] += chunk.lostBefore ?? 0
            }
          } finally { await iterator.return?.() }
        })
        expect(received).toEqual({ stdout: MIB, stderr: MIB })
        expect(lost).toEqual({ stdout: 2 * MIB, stderr: 2 * MIB })
        expect((yield* Effect.promise(() => child.wait())).success).toBe(true)
      }))
      expect(yield* Effect.promise(() => swept(fixture.nonce))).toEqual([])
    }),
    LONG,
  )

  fx.live(
    "managed handoff failure before the pump stops the exact acquired child even when caught inside an open scope",
    () => Effect.gen(function* () {
      const svc = yield* Spawner
      const nonce = `fabric-monitor-failure-${randomUUID()}`
      let acquired: Omni.Child | undefined
      let adoptions = 0
      const before = Omni.snapshot()
      const binding = yield* Effect.promise(() => Omni.load())
      const native = binding.spawnWithOutput
      let pair: Awaited<ReturnType<typeof native>> | undefined
      const witness = spyOn(binding, "spawnWithOutput").mockImplementation(async (...args) => pair = await native(...args))
      const forced = new Error("forced post-handoff observation failure")
      const observation = spyOn(ActivityMonitor, "observe").mockImplementation((child) => {
        acquired = child
        throw forced
      })
      const result = yield* Effect.exit(svc.spawn(ChildProcess.make(process.execPath, ["-e", "setInterval(() => {}, 1000)", nonce], {
        killSignal: "SIGKILL",
      })).pipe(
        Effect.provideService(OmniAdoption.Service, { sessionID: "preclaim-failed", policy: "tool" }),
        Effect.provideService(OmniAdoption.Registry, { register: () => Effect.sync(() => { adoptions++ }) }),
        Effect.ensuring(Effect.sync(() => { observation.mockRestore(); witness.mockRestore() })),
      ))
      if (!Exit.isFailure(result)) throw new Error("The forced post-handoff failure succeeded")
      const failure = Cause.squash(result.cause)
      expect(failure).toBeInstanceOf(PlatformError)
      if (!(failure instanceof PlatformError)) throw new Error("Missing normalized spawn failure")
      expect(failure.reason).toMatchObject({ _tag: "Unknown", module: "ChildProcess", method: "spawn" })
      expect(failure.reason.cause).toBe(forced)
      expect(failure.cause).toBe(forced)
      expect(acquired).toBeDefined()
      expect(acquired).toBe(pair!.child)
      expect(yield* Effect.promise(() => pair!.output.next())).toMatchObject({ done: true })
      expect(yield* Effect.promise(() => acquired!.processes())).toEqual([])
      expect(yield* Effect.promise(() => swept(nonce))).toEqual([])
      expect(adoptions).toBe(0)
      expect(Omni.snapshot()).toEqual(before)
      // No stale admission or binding state: the very next normal fast-exit command works and counts once.
      expectSpawn(import.meta.path)
      expect(yield* svc.string(ChildProcess.make(process.execPath, ["-e", "process.stdout.write('after-failure')"]))).toBe("after-failure")
      expect(Omni.snapshot().spawns - before.spawns).toBe(1)
      expect(Omni.snapshot().delegations - before.delegations).toBe(0)
    }),
    LONG,
  )

  fx.live(
    "interruption while native preclaimed handoff is pending waits for custody and then stops before the outer scope closes",
    () => Effect.gen(function* () {
      const svc = yield* Spawner
      const fixture = yield* writing(44)
      const binding = yield* Effect.promise(() => Omni.load())
      const native = binding.spawnWithOutput
      const gate = Promise.withResolvers<void>()
      let pair: Awaited<ReturnType<typeof native>> | undefined
      const witness = spyOn(binding, "spawnWithOutput").mockImplementation(async (...args) => {
        const acquired = await native(...args)
        pair = acquired
        await gate.promise
        return acquired
      })
      const before = Omni.snapshot()
      yield* Effect.gen(function* () {
        const spawning = yield* Effect.forkScoped(svc.spawn(fixture.command))
        yield* Effect.promise(() => until(() => pair !== undefined && fixture.marked("stdout-8") && fixture.marked("stderr-8")))
        const cancelling = yield* Effect.forkScoped(Fiber.interrupt(spawning))
        yield* Effect.sleep("100 millis")
        expect(fixture.marked("written")).toBe(false)
        gate.resolve()
        yield* Fiber.join(cancelling)
        expect(Exit.isFailure(yield* Fiber.await(spawning))).toBe(true)
        expect(yield* Effect.promise(() => pair!.output.next())).toMatchObject({ done: true })
        expect(yield* Effect.promise(() => pair!.child.processes())).toEqual([])
        expect(yield* Effect.promise(() => swept(fixture.nonce))).toEqual([])
        expect(Omni.snapshot()).toEqual(before)
      }).pipe(Effect.ensuring(Effect.sync(() => { gate.resolve(); witness.mockRestore() })))
    }),
    LONG,
  )

  fx.live(
    "successful parent close after the real pump starts but before handle publication must stop, not adopt",
    () => Effect.gen(function* () {
      const svc = yield* Spawner
      const fixture = yield* writing(44)
      const parent = yield* Scope.make()
      const binding = yield* Effect.promise(() => Omni.load())
      const native = binding.spawnWithOutput
      const before = Omni.snapshot()
      const adopted: Omni.Child[] = []
      let pair: Awaited<ReturnType<typeof native>> | undefined
      let closing: Fiber.Fiber<void> | undefined
      let pumpReads = 0
      let finished = false
      let waitCalls = 0
      let live = false
      let restore = () => {}
      const witness = spyOn(binding, "spawnWithOutput").mockImplementation(async (...args) => {
        const acquired = await native(...args)
        pair = acquired
        live = (await acquired.child.processes()).some((process) => process.pid === acquired.child.pid)
        const next = acquired.output.next.bind(acquired.output)
        const output = spyOn(acquired.output, "next").mockImplementation(async (...args) => {
          pumpReads++
          const item = await next(...args)
          if (item.done) finished = true
          return item
        })
        const wait = acquired.child.wait.bind(acquired.child)
        const waiting = spyOn(acquired.child, "wait").mockImplementation(() => {
          const settled = wait()
          // The monitor owns the first wait, before pump construction. Core's own wait comes after the pump
          // starts, but before it constructs or returns the handle. Close the actual supplied parent at that cut.
          if (++waitCalls === 2) closing = Effect.runFork(Scope.close(parent, Exit.void))
          return settled
        })
        restore = () => { output.mockRestore(); waiting.mockRestore() }
        return acquired
      })
      yield* Effect.gen(function* () {
        const result = yield* Effect.exit(svc.spawn(fixture.command).pipe(
          Scope.provide(parent),
          Effect.provideService(OmniAdoption.Service, { sessionID: "preclaim-unpublished", policy: "tool" }),
          Effect.provideService(OmniAdoption.Registry, { register: (child) => Effect.sync(() => { adopted.push(child) }) }),
        ))
        expect(live).toBe(true)
        expect(pumpReads).toBeGreaterThan(0)
        expect(waitCalls).toBe(2)
        expect(closing).toBeDefined()
        yield* Fiber.join(closing!)
        expect({ adopted: adopted.length, published: Exit.isSuccess(result), spawns: Omni.snapshot().spawns - before.spawns }).toEqual({
          adopted: 0, published: false, spawns: 0,
        })
        if (!Exit.isFailure(result)) throw new Error("A closed scope published an unowned handle")
        const failure = Cause.squash(result.cause)
        expect(failure).toBeInstanceOf(PlatformError)
        if (!(failure instanceof PlatformError)) throw new Error("Missing normalized publication refusal")
        expect(failure.reason).toMatchObject({ _tag: "Unknown", module: "ChildProcess", method: "spawn" })
        expect(String(failure.reason.cause)).toContain("Spawn scope closed before handle publication")
        yield* Effect.promise(() => until(() => finished))
        expect(yield* Effect.promise(() => pair!.child.processes())).toEqual([])
        expect(yield* Effect.promise(() => swept(fixture.nonce))).toEqual([])
        expect(Omni.snapshot()).toEqual(before)
      }).pipe(Effect.ensuring(Effect.gen(function* () {
        // The negative control used to leak an adoption. Never leave its real child behind when the assertion fails.
        witness.mockRestore()
        if (pair) yield* Effect.promise(() => pair!.child.stop({ graceMs: 0 }))
        yield* Scope.close(parent, Exit.void)
        if (closing) yield* Fiber.join(closing)
        restore()
      })))
    }),
    LONG,
  )

  fx.live(
    "native refusal of an isolated command releases the pending stop-cohort admission",
    () => Effect.gen(function* () {
      const svc = yield* Spawner
      const fixture = yield* writing(1)
      yield* Effect.gen(function* () {
        const database = yield* Database.Service
        const cohort = ActivityStopOwnedCohort.make(database, { ownerID: "test-owner", instanceID: fixture.nonce })
        const missing = `/fabric-omni-missing-${randomUUID()}`
        const command = ChildProcess.make(missing, [], { killSignal: "SIGKILL" })
        const stopIsolation = ActivityIsolationPolicy.bindActivityIsolation(JSON.stringify([missing]))
        const stopCohort = OmniSpawner.bindStopCohort(cohort)
        const before = Omni.snapshot()
        yield* Effect.gen(function* () {
          expect(ActivityIsolationPolicy.activityIsolationRequested(command)).toBe(true)
          expect(OmniSpawner.unsupported(command)).toBeUndefined()
          // Native isolation itself may be unavailable here. Either way the missing command cannot become a child,
          // and the actual cohort must quiesce rather than retain an intake token after refusal.
          expect(Exit.isFailure(yield* Effect.exit(svc.spawn(command)))).toBe(true)
          expect(Omni.snapshot()).toEqual(before)
        }).pipe(Effect.ensuring(Effect.gen(function* () {
          stopIsolation()
          yield* Effect.promise(stopCohort)
        })))
      }).pipe(Effect.provide(Database.layerFromPath(path.join(fixture.dir, "cohort.sqlite"))))
    }),
    LONG,
  )

})
