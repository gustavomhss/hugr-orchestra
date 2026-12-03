import { expect, test } from "bun:test"
import { Deferred, Effect, Exit, Fiber } from "effect"
import { ClaudeCodeContribution } from "../src/v2/contribution"

test("concurrent callers share one successful host and reuse it", async () => {
  await Effect.runPromise(Effect.gen(function* () {
    const entered = yield* Deferred.make<void>()
    const release = yield* Deferred.make<void>()
    const state = { calls: 0 }
    const host = { id: "host" }
    const get = ClaudeCodeContribution.successfulOnce(Effect.gen(function* () {
      state.calls++
      yield* Deferred.succeed(entered, undefined)
      yield* Deferred.await(release)
      return host
    }))
    const first = yield* get.pipe(Effect.forkChild)
    yield* Deferred.await(entered)
    const second = yield* get.pipe(Effect.forkChild)
    yield* Deferred.succeed(release, undefined)
    expect(yield* Fiber.join(first)).toBe(host)
    expect(yield* Fiber.join(second)).toBe(host)
    expect(yield* get).toBe(host)
    expect(state.calls).toBe(1)
  }))
})

test("a failed initialization is retried and only success is retained", async () => {
  await Effect.runPromise(Effect.gen(function* () {
    const state = { calls: 0 }
    const host = { id: "host" }
    const get = ClaudeCodeContribution.successfulOnce(Effect.suspend(() => {
      state.calls++
      return state.calls === 1 ? Effect.fail("transient") : Effect.succeed(host)
    }))
    expect(yield* Effect.flip(get)).toBe("transient")
    expect(yield* get).toBe(host)
    expect(yield* get).toBe(host)
    expect(state.calls).toBe(2)
  }))
})

test("a loader defect does not poison later initialization", async () => {
  await Effect.runPromise(Effect.gen(function* () {
    const state = { calls: 0 }
    const host = { id: "host" }
    const get = ClaudeCodeContribution.successfulOnce(Effect.suspend(() => {
      state.calls++
      return state.calls === 1 ? Effect.die(new Error("temporary import failure")) : Effect.succeed(host)
    }))
    expect(Exit.isFailure(yield* Effect.exit(get))).toBe(true)
    expect(yield* get).toBe(host)
    expect(state.calls).toBe(2)
  }))
})

test("interrupting the initializer releases a waiting caller to retry", async () => {
  await Effect.runPromise(Effect.gen(function* () {
    const entered = yield* Deferred.make<void>()
    const state = { calls: 0 }
    const host = { id: "host" }
    const get = ClaudeCodeContribution.successfulOnce(Effect.suspend(() => {
      state.calls++
      return state.calls === 1
        ? Deferred.succeed(entered, undefined).pipe(Effect.andThen(Effect.never))
        : Effect.succeed(host)
    }))
    const first = yield* get.pipe(Effect.forkChild)
    yield* Deferred.await(entered)
    const second = yield* get.pipe(Effect.forkChild)
    yield* Fiber.interrupt(first)
    expect(yield* Fiber.join(second)).toBe(host)
    expect(yield* get).toBe(host)
    expect(state.calls).toBe(2)
  }))
})
