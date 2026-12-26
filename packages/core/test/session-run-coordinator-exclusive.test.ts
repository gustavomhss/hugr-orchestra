import { describe, expect } from "bun:test"
import { Cause, Deferred, Effect, Exit, Fiber, Layer, Option, Scheduler } from "effect"
import { SessionRunCoordinator } from "@orchestra/core/session/run-coordinator"
import { testEffect } from "./lib/effect"

const it = testEffect(Layer.empty)

describe("SessionRunCoordinator", () => {
  for (const cancel of [false, true]) it.effect(cancel
    ? "a cancelled resume during an exclusive operation leaves no forced drain"
    : "an explicit resume during an exclusive operation still runs after it settles", () =>
    Effect.scoped(Effect.gen(function* () {
      const entered = yield* Deferred.make<void>()
      const release = yield* Deferred.make<void>()
      const forces: boolean[] = []
      const coordinator = yield* SessionRunCoordinator.make<string, never>({
        drain: (_key, force) => Effect.sync(() => { forces.push(force) }),
      })
      const owner = yield* coordinator.exclusive("session",
        Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release))),
      ).pipe(Effect.forkChild)
      yield* Deferred.await(entered)
      const resume = yield* coordinator.run("session", { interruptOnCancel: true })
        .pipe(Effect.forkChild({ startImmediately: true }))
      if (cancel) yield* Fiber.interrupt(resume)
      expect(forces).toEqual([])
      yield* Deferred.succeed(release, undefined)
      yield* Fiber.join(owner)
      yield* Fiber.await(resume)
      expect(forces).toEqual(cancel ? [] : [true])
      expect(yield* coordinator.active).toEqual(new Set())
    })),
  )

  it.effect("coalesces wakes held by a successful exclusive operation into one non-forced drain", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const holdStarted = yield* Deferred.make<void>()
        const holdGate = yield* Deferred.make<void>()
        const drainStarted = yield* Deferred.make<void>()
        const drainGate = yield* Deferred.make<void>()
        const forces: boolean[] = []
        const overlaps: boolean[] = []
        let holding = false
        const coordinator = yield* SessionRunCoordinator.make<string, never>({
          drain: (_key, force) =>
            Effect.sync(() => {
              forces.push(force)
              overlaps.push(holding)
            }).pipe(
              Effect.andThen(Deferred.succeed(drainStarted, undefined)),
              Effect.andThen(Deferred.await(drainGate)),
            ),
        })
        // Register after the coordinator so LIFO teardown releases gates before awaiting its fibers.
        yield* Effect.addFinalizer(() =>
          Deferred.succeed(holdGate, undefined).pipe(
            Effect.andThen(Deferred.succeed(drainGate, undefined)),
            Effect.asVoid,
          ),
        )
        const holdEffect = Effect.sync(() => (holding = true)).pipe(
          Effect.andThen(Deferred.succeed(holdStarted, undefined)),
          Effect.andThen(Deferred.await(holdGate)),
          Effect.as("held"),
          Effect.ensuring(Effect.sync(() => (holding = false))),
        )

        const owner = yield* coordinator.exclusive("session", holdEffect).pipe(Effect.forkChild)
        yield* Deferred.await(holdStarted)
        yield* coordinator.wake("session")
        yield* coordinator.wake("session")
        yield* coordinator.wake("session")
        expect(forces).toEqual([])
        expect((yield* coordinator.active).has("session")).toBeTrue()
        const joiner = yield* coordinator.run("session").pipe(Effect.forkChild)
        yield* Effect.yieldNow
        yield* Deferred.succeed(holdGate, undefined)
        expect(Option.getOrThrow(yield* Fiber.join(owner))).toBe("held")
        yield* Deferred.await(drainStarted)
        expect((yield* coordinator.active).has("session")).toBe(true)
        expect(yield* Deferred.isDone(drainGate)).toBe(false)
        expect(forces).toEqual([false])
        expect(overlaps).toEqual([false])
        yield* Deferred.succeed(drainGate, undefined)
        yield* Fiber.join(joiner)
        expect(Array.from(yield* coordinator.active)).toEqual([])
        expect(forces).toEqual([false])
      }),
    ),
  )

  it.effect("retains and coalesces wakes through exclusive interruption cleanup", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const holdStarted = yield* Deferred.make<void>()
        const cleanupStarted = yield* Deferred.make<void>()
        const cleanupGate = yield* Deferred.make<void>()
        const drainStarted = yield* Deferred.make<void>()
        const drainGate = yield* Deferred.make<void>()
        const forces: boolean[] = []
        const overlaps: boolean[] = []
        let holding = false
        const coordinator = yield* SessionRunCoordinator.make<string, never>({
          drain: (_key, force) =>
            Effect.sync(() => {
              forces.push(force)
              overlaps.push(holding)
            }).pipe(
              Effect.andThen(Deferred.succeed(drainStarted, undefined)),
              Effect.andThen(Deferred.await(drainGate)),
            ),
        })
        // Register after the coordinator so LIFO teardown releases gates before awaiting its fibers.
        yield* Effect.addFinalizer(() =>
          Deferred.succeed(cleanupGate, undefined).pipe(
            Effect.andThen(Deferred.succeed(drainGate, undefined)),
            Effect.asVoid,
          ),
        )
        const holdEffect = Effect.sync(() => (holding = true)).pipe(
          Effect.andThen(Deferred.succeed(holdStarted, undefined)),
          Effect.andThen(Effect.never),
          Effect.onInterrupt(() =>
            Deferred.succeed(cleanupStarted, undefined).pipe(Effect.andThen(Deferred.await(cleanupGate))),
          ),
          Effect.ensuring(Effect.sync(() => (holding = false))),
        )

        const owner = yield* coordinator.exclusive("session", holdEffect).pipe(Effect.forkChild)
        yield* Deferred.await(holdStarted)
        yield* coordinator.wake("session")
        const interrupt = yield* coordinator.interrupt("session").pipe(Effect.forkChild)
        yield* Deferred.await(cleanupStarted)
        yield* coordinator.wake("session")
        yield* coordinator.wake("session")
        expect(forces).toEqual([])
        expect((yield* coordinator.active).has("session")).toBeTrue()
        yield* Deferred.succeed(cleanupGate, undefined)
        yield* Fiber.join(interrupt)
        const exit = yield* Fiber.await(owner)
        expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBeTrue()
        yield* Deferred.await(drainStarted)
        expect(forces).toEqual([false])
        expect(overlaps).toEqual([false])
        const joiner = yield* coordinator.run("session").pipe(Effect.forkChild)
        yield* Effect.yieldNow
        yield* Deferred.succeed(drainGate, undefined)
        yield* Fiber.join(joiner)
        expect(forces).toEqual([false])
        expect(Array.from(yield* coordinator.active)).toEqual([])
      }),
    ),
  )

  it.effect("opt-in exclusive caller cancellation joins its exact owner cleanup and retains one durable wake", () =>
    Effect.scoped(Effect.gen(function* () {
      const entered = yield* Deferred.make<void>()
      const cleanupStarted = yield* Deferred.make<void>()
      const cleanupGate = yield* Deferred.make<void>()
      const successorStarted = yield* Deferred.make<void>()
      const successorGate = yield* Deferred.make<void>()
      const forces: boolean[] = []
      const cleanedAtDrain: boolean[] = []
      let cleaned = false
      const coordinator = yield* SessionRunCoordinator.make<string, never>({
        drain: (_key, force) => Effect.sync(() => {
          cleanedAtDrain.push(cleaned)
          forces.push(force)
        }).pipe(Effect.andThen(Deferred.succeed(successorStarted, undefined)), Effect.andThen(Deferred.await(successorGate))),
      })
      yield* Effect.addFinalizer(() => Deferred.succeed(cleanupGate, undefined).pipe(
        Effect.andThen(Deferred.succeed(successorGate, undefined)), Effect.asVoid,
      ))
      const waiter = yield* coordinator.exclusive("session",
        Deferred.succeed(entered, undefined).pipe(
          Effect.andThen(Effect.never),
          Effect.onInterrupt(() => Deferred.succeed(cleanupStarted, undefined).pipe(
            Effect.andThen(Deferred.await(cleanupGate)), Effect.andThen(Effect.sync(() => { cleaned = true })),
          )),
        ), { interruptOnCancel: true }).pipe(Effect.forkChild)
      yield* Deferred.await(entered)
      yield* coordinator.wake("session")
      const cancellation = yield* Fiber.interrupt(waiter).pipe(Effect.forkChild)
      yield* Deferred.await(cleanupStarted)
      yield* coordinator.wake("session")
      yield* coordinator.wake("session")
      expect(cancellation.pollUnsafe()).toBeUndefined()
      expect(waiter.pollUnsafe()).toBeUndefined()
      expect((yield* coordinator.active).has("session")).toBe(true)
      expect(cleaned).toBe(false)
      expect(forces).toEqual([])
      yield* Deferred.succeed(cleanupGate, undefined)
      yield* Fiber.join(cancellation)
      const exit = yield* Fiber.await(waiter)
      expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true)
      expect(cleaned).toBe(true)
      yield* Deferred.await(successorStarted)
      expect(cleanedAtDrain).toEqual([true])
      expect(forces).toEqual([false])
      expect((yield* coordinator.active).has("session")).toBe(true)
      const joined = yield* coordinator.run("session").pipe(Effect.forkChild({ startImmediately: true }))
      yield* Deferred.succeed(successorGate, undefined)
      yield* Fiber.join(joined)
      expect(yield* coordinator.active).toEqual(new Set())
    })),
  )

  it.effect("default exclusive cancellation only detaches; busy opt-in cannot interrupt another owner", () =>
    Effect.scoped(Effect.gen(function* () {
      const entered = yield* Deferred.make<void>()
      const gate = yield* Deferred.make<void>()
      const finished = yield* Deferred.make<void>()
      let interrupted = false, busyWork = 0
      const coordinator = yield* SessionRunCoordinator.make<string, never>({ drain: () => Effect.die("unexpected drain") })
      yield* Effect.addFinalizer(() => Deferred.succeed(gate, undefined).pipe(Effect.asVoid))
      const waiter = yield* coordinator.exclusive("session", Deferred.succeed(entered, undefined).pipe(
        Effect.andThen(Deferred.await(gate)),
        Effect.onInterrupt(() => Effect.sync(() => { interrupted = true })),
        Effect.ensuring(Deferred.succeed(finished, undefined)),
      )).pipe(Effect.forkChild)
      yield* Deferred.await(entered)
      yield* Fiber.interrupt(waiter)
      expect(interrupted).toBe(false)
      expect(yield* Deferred.isDone(finished)).toBe(false)
      expect((yield* coordinator.active).has("session")).toBe(true)
      expect(yield* coordinator.exclusive("session", Effect.sync(() => ++busyWork), { interruptOnCancel: true })).toEqual(Option.none())
      expect(busyWork).toBe(0)
      yield* Deferred.succeed(gate, undefined)
      yield* Deferred.await(finished)
      const next = yield* coordinator.exclusive("session", Effect.succeed("next"), { wait: true })
      expect(next).toEqual(Option.some("next"))
      expect(interrupted).toBe(false)
      expect(yield* coordinator.active).toEqual(new Set())
    })),
  )

  it.effect("late opt-in exclusive waiter cancellation does not stop a successor reusing the entry", () =>
    Effect.scoped(Effect.gen(function* () {
      const entered = yield* Deferred.make<void>()
      const release = yield* Deferred.make<void>()
      const successorStarted = yield* Deferred.make<void>()
      const successorGate = yield* Deferred.make<void>()
      const forces: boolean[] = []
      let successorInterrupted = false
      const coordinator = yield* SessionRunCoordinator.make<string, never>({
        drain: (_key, force) => Effect.sync(() => { forces.push(force) }).pipe(
          Effect.andThen(Deferred.succeed(successorStarted, undefined)), Effect.andThen(Deferred.await(successorGate)),
          Effect.onInterrupt(() => Effect.sync(() => { successorInterrupted = true })),
        ),
      })
      // Only the caller uses this manual dispatcher. The coordinator's real
      // captured runtime can finish the original owner and reuse its entry;
      // the caller's Fiber.await continuation remains queued for cancellation.
      const tasks: Array<() => void> = []
      const flush = () => { tasks.splice(0).forEach((task) => task()) }
      let park = false
      const scheduler: Scheduler.Scheduler = {
        executionMode: "async",
        shouldYield: () => park,
        makeDispatcher: () => ({ scheduleTask: (task) => { tasks.push(task) }, flush }),
      }
      const waiter = Effect.runFork(coordinator.exclusive("session", Deferred.succeed(entered, undefined).pipe(
        Effect.andThen(Deferred.await(release)), Effect.as("held"),
      ), { interruptOnCancel: true }), { scheduler })
      yield* Effect.addFinalizer(() => Effect.gen(function* () {
        park = false
        yield* Deferred.succeed(release, undefined)
        yield* Deferred.succeed(successorGate, undefined)
        waiter.interruptUnsafe()
        for (let i = 0; i < 32 && waiter.pollUnsafe() === undefined; i++) {
          flush()
          yield* Effect.yieldNow
        }
      }))
      yield* Deferred.await(entered)
      yield* coordinator.wake("session")
      // Arm the caller-only yield barrier before the old owner releases.
      // An asynchronous resume can otherwise continue inline in Effect.
      park = true
      yield* Deferred.succeed(release, undefined)
      yield* Deferred.await(successorStarted)
      expect(forces).toEqual([false])
      // Positive handoff witness: the old owner has settled and the actual
      // successor entered, but the original waiter has not resumed yet.
      expect(waiter.pollUnsafe()).toBeUndefined()
      expect(tasks.length).toBeGreaterThan(0)
      park = false
      waiter.interruptUnsafe()
      for (let i = 0; i < 32 && waiter.pollUnsafe() === undefined; i++) {
        flush()
        yield* Effect.yieldNow
      }
      const exit = waiter.pollUnsafe()
      expect(exit !== undefined && Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true)
      expect(successorInterrupted).toBe(false)
      expect((yield* coordinator.active).has("session")).toBe(true)
      // Flush any old waiter continuation too; it still cannot stop the new owner.
      flush()
      const joined = yield* coordinator.run("session").pipe(Effect.forkChild({ startImmediately: true }))
      yield* Deferred.succeed(successorGate, undefined)
      yield* Fiber.join(joined)
      expect(successorInterrupted).toBe(false)
      expect(forces).toEqual([false])
      expect(yield* coordinator.active).toEqual(new Set())
    })),
  )
})
