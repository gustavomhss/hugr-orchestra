import { expect, test } from "bun:test"
import { Deferred, Effect, Exit, Fiber } from "effect"
import type { Snapshot } from "@orchestra/core/snapshot"
import { ConductorV2 } from "../src/v2/conductor"

const snapshot: Snapshot.Interface = {
  capture: () => Effect.succeed(undefined),
  files: () => Effect.succeed([]),
  diff: () => Effect.succeed([]),
  preview: () => Effect.succeed([]),
  restore: () => Effect.void,
  checkout: () => Effect.void,
}

function fixture() {
  const conductor = ConductorV2.make(snapshot)
  return {
    ...conductor,
    call: <A, E>(tool: string, effect: Effect.Effect<A, E>, args: Record<string, unknown> = {}) =>
      conductor.run({ tool, args, sessionID: "ses_concurrent", callID: "call", agent: "maestro" }, effect),
  }
}

test("one hundred simultaneous reads admit at most the ten available reservations", () => Effect.runPromise(Effect.gen(function* () {
  const conductor = fixture()
  const release = yield* Deferred.make<void>()
  const full = yield* Deferred.make<void>()
  const entered: number[] = []
  const all = yield* Effect.forEach(Array.from({ length: 100 }, (_, index) => index), (index) =>
    conductor.call("read", Effect.gen(function* () {
      entered.push(index)
      if (entered.length === ConductorV2.READS) yield* Deferred.succeed(full, undefined)
      yield* Deferred.await(release)
    })).pipe(Effect.exit), { concurrency: "unbounded" }).pipe(Effect.forkChild)
  yield* Deferred.await(full)
  expect(entered).toHaveLength(10)
  yield* Deferred.succeed(release, undefined)
  const results = yield* Fiber.join(all)
  expect(results.filter(Exit.isSuccess)).toHaveLength(10)
  expect(entered).toHaveLength(10)
  expect(String(results.find(Exit.isFailure)?.cause)).toContain("maestro-read-budget")
}).pipe(Effect.scoped)))

test("cancelling an admitted read returns exactly its reservation", () => Effect.runPromise(Effect.gen(function* () {
  const conductor = fixture()
  yield* Effect.forEach(Array.from({ length: 9 }), () => conductor.call("read", Effect.void))
  const entered = yield* Deferred.make<void>()
  const pending = yield* conductor.call("read", Deferred.succeed(entered, undefined).pipe(Effect.andThen(Effect.never))).pipe(Effect.forkChild)
  yield* Deferred.await(entered)
  expect(Exit.isFailure(yield* conductor.call("read", Effect.void).pipe(Effect.exit))).toBe(true)
  yield* Fiber.interrupt(pending)
  yield* conductor.call("read", Effect.void)
  expect(Exit.isFailure(yield* conductor.call("read", Effect.void).pipe(Effect.exit))).toBe(true)
}).pipe(Effect.scoped)))

test("a late failure from an old read generation cannot refund the new budget", () => Effect.runPromise(Effect.gen(function* () {
  const conductor = fixture()
  const entered = yield* Deferred.make<void>()
  const release = yield* Deferred.make<void>()
  const pending = yield* conductor.call("read", Deferred.succeed(entered, undefined).pipe(
    Effect.andThen(Deferred.await(release)), Effect.andThen(Effect.fail("old read failed")),
  )).pipe(Effect.exit, Effect.forkChild)
  yield* Deferred.await(entered)
  yield* conductor.call("task", Effect.void)
  yield* Effect.forEach(Array.from({ length: 10 }), () => conductor.call("read", Effect.void))
  yield* Deferred.succeed(release, undefined)
  yield* Fiber.join(pending)
  expect(Exit.isFailure(yield* conductor.call("read", Effect.void).pipe(Effect.exit))).toBe(true)
}).pipe(Effect.scoped)))

test("a board read stamp admits only one overlapping write and a cancellation restores it", () => Effect.runPromise(Effect.gen(function* () {
  const conductor = fixture()
  yield* conductor.call("board_read", Effect.void, { project: "ORC", issue: 4 })
  const entered = yield* Deferred.make<void>()
  const pending = yield* conductor.call("board_move", Deferred.succeed(entered, undefined).pipe(Effect.andThen(Effect.never)), { project: "ORC" }).pipe(Effect.forkChild)
  yield* Deferred.await(entered)
  const overlap = yield* conductor.call("board_move", Effect.die("must not enter"), { project: "ORC" }).pipe(Effect.exit)
  expect(String(Exit.isFailure(overlap) && overlap.cause)).toContain("maestro-board-unread")
  yield* Fiber.interrupt(pending)
  yield* conductor.call("board_move", Effect.void, { project: "ORC" })
  expect(Exit.isFailure(yield* conductor.call("board_move", Effect.void, { project: "ORC" }).pipe(Effect.exit))).toBe(true)
}).pipe(Effect.scoped)))

test.each([{ project: "ORC", issue: 4 }, { card: "ORC-4" }])("a board read overlapping a mutation cannot restore stale authority %o", (selector) => Effect.runPromise(Effect.gen(function* () {
  const conductor = fixture()
  yield* conductor.call("board_read", Effect.void, { project: "ORC" })
  const reading = yield* Deferred.make<void>()
  const release = yield* Deferred.make<void>()
  const oldRead = yield* conductor.call("board_read", Deferred.succeed(reading, undefined).pipe(Effect.andThen(Deferred.await(release))), selector).pipe(Effect.forkChild)
  yield* Deferred.await(reading)
  yield* conductor.call("board_move", Effect.void, { project: "ORC" })
  yield* Deferred.succeed(release, undefined)
  yield* Fiber.join(oldRead)
  expect(Exit.isFailure(yield* conductor.call("task", Effect.void, { card: "ORC-4" }).pipe(Effect.exit))).toBe(true)
  yield* conductor.call("board_read", Effect.void, selector)
  yield* conductor.call("task", Effect.void, { card: "ORC-4" })
}).pipe(Effect.scoped)))

test("a card read begun during a write cannot authorize a later dispatch", () => Effect.runPromise(Effect.gen(function* () {
  const conductor = fixture()
  const card = { card: "ORC-4" }
  yield* conductor.call("board_read", Effect.void, { project: "ORC" })
  const entered = yield* Deferred.make<void>()
  const release = yield* Deferred.make<void>()
  const write = yield* conductor.call("board_move", Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release))), { project: "ORC" }).pipe(Effect.forkChild)
  yield* Deferred.await(entered)
  yield* conductor.call("board_read", Effect.void, card)
  yield* Deferred.succeed(release, undefined)
  yield* Fiber.join(write)
  expect(Exit.isFailure(yield* conductor.call("task", Effect.void, card).pipe(Effect.exit))).toBe(true)
  yield* conductor.call("board_read", Effect.void, card)
  yield* conductor.call("task", Effect.void, card)
}).pipe(Effect.scoped)))

test("settling an old drain cannot stamp or charge its successor", () => Effect.runPromise(Effect.gen(function* () {
  const conductor = fixture()
  const entered = yield* Deferred.make<void>()
  const release = yield* Deferred.make<void>()
  const pending = yield* conductor.call("board_read", Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release))), { project: "ORC" }).pipe(Effect.forkChild)
  yield* Deferred.await(entered)
  conductor.idle("ses_concurrent")
  yield* conductor.call("read", Effect.void)
  yield* Deferred.succeed(release, undefined)
  yield* Fiber.join(pending)
  expect(Exit.isFailure(yield* conductor.call("board_move", Effect.void, { project: "ORC" }).pipe(Effect.exit))).toBe(true)
}).pipe(Effect.scoped)))
