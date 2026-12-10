import { expect, test } from "bun:test"
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { AppProcess } from "@orchestra/core/process"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Cause, Effect, Exit, Fiber } from "effect"
import { ZCodeLogin } from "../src/login"

const processes = AppNodeBuilder.build(AppProcess.node)
const run = <A, E>(effect: Effect.Effect<A, E, AppProcess.Service>) =>
  Effect.runPromise(effect.pipe(Effect.provide(processes)))
const expectedURL = "https://zcode.z.ai/fixture-only?state=not-a-real-authorization"
const exact = ["login", "zai", "--no-browser", "--json"]

async function fixture(mode: string) {
  const cwd = await mkdtemp(path.join(tmpdir(), "zcode-login-"))
  const executable = path.join(cwd, "fixture-zcode")
  const pidFile = path.join(cwd, "pid")
  const requests = path.join(cwd, "requests")
  const spawns = path.join(cwd, "spawns")
  await writeFile(executable, '#!/bin/sh\nexec "$FIXTURE_BUN" "$FIXTURE_PEER" "$@"\n')
  await chmod(executable, 0o700)
  return {
    options: { executable, cwd, env: {
      FIXTURE_BUN: process.execPath, FIXTURE_PEER: fileURLToPath(new URL("./fixture/login-peer.ts", import.meta.url)),
      FIXTURE_PID: pidFile, FIXTURE_REQUESTS: requests, FIXTURE_MODE: mode, FIXTURE_SPAWNS: spawns,
    } },
    pid: async () => Number(await readFile(pidFile, "utf8")),
    requests: async () => JSON.parse(await readFile(requests, "utf8")),
    spawns: async () => {
      try { return (await readFile(spawns, "utf8")).trim().split("\n").filter(Boolean).map(Number) }
      catch (error) { if ((error as { code?: string }).code === "ENOENT") return []; throw error }
    },
    [Symbol.asyncDispose]: () => rm(cwd, { recursive: true, force: true }),
  }
}
function gone(pid: number) {
  expect(Number.isSafeInteger(pid) && pid > 0).toBe(true)
  try { process.kill(pid, 0); return false }
  catch (error) { return (error as { code?: string }).code === "ESRCH" }
}

test.skipIf(process.platform !== "linux")("browser-only official login observes a single URL and validates the native completion receipt", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("normal")
  const urls: string[] = []
  const result = await run(ZCodeLogin.run(f.options, (url) => urls.push(url)))
  expect(urls).toEqual([expectedURL])
  expect(result).toEqual({ status: "completed" })
  expect(JSON.stringify(result)).not.toContain("private-fixture")
  expect(await f.requests()).toEqual(exact)
  expect(gone(await f.pid())).toBe(true)
})

for (const [mode, reason, shown] of [
  ["early-exit", "not-completed", false],
  ["unsafe-url", "invalid-url", false],
  ["foreign-url", "invalid-url", false],
  ["userinfo-url", "invalid-url", false],
  ["duplicate-url", "invalid-output", true],
  ["stderr-overflow", "output-limit", true],
  ["failed", "not-completed", true],
  ["stdout-overflow", "output-limit", true],
  ["false-ready", "invalid-output", true],
  ["foreign-provider", "invalid-output", true],
  ["browser-opened", "invalid-output", true],
] as const) {
  test.skipIf(process.platform !== "linux")("login refuses " + mode + " without success or diagnostic leakage", async () => {
    expectSpawn(import.meta.path)
    await using f = await fixture(mode)
    const urls: string[] = []
    const result = await run(ZCodeLogin.run(f.options, (url) => urls.push(url)).pipe(Effect.exit))
    expect(Exit.isFailure(result)).toBe(true)
    if (Exit.isFailure(result)) {
      expect(String(Cause.squash(result.cause))).toContain(reason)
      expect(String(Cause.squash(result.cause))).not.toContain("private fixture")
    }
    // A second marker or an over-budget chunk may be coalesced with the first URL before publication.
    if (mode === "duplicate-url" || mode === "stderr-overflow")
      expect(urls.length).toBeLessThanOrEqual(1)
    else expect(urls).toEqual(shown ? [expectedURL] : [])
    expect(await f.requests()).toEqual(exact)
    expect(gone(await f.pid())).toBe(true)
  })
}

test.skipIf(process.platform !== "linux")("interrupting pending browser authorization joins the native process without completion", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("stall")
  const issued = Promise.withResolvers<string>()
  await run(Effect.gen(function* () {
    const fiber = yield* ZCodeLogin.run(f.options, issued.resolve).pipe(Effect.forkChild)
    expect(yield* Effect.promise(() => issued.promise)).toBe(expectedURL)
    yield* Fiber.interrupt(fiber)
    expect(Exit.isFailure(yield* Fiber.await(fiber))).toBe(true)
  }).pipe(Effect.timeout("10 seconds")))
  expect(await f.requests()).toEqual(exact)
  expect(gone(await f.pid())).toBe(true)
})

test("relative executable or cwd cannot start official login", async () => {
  for (const options of [
    { executable: "zcode", cwd: "/fixture", env: {} },
    { executable: "/fixture/zcode", cwd: ".", env: {} },
  ]) {
    const result = await run(ZCodeLogin.run(options, () => { throw new Error("Unexpected URL") }).pipe(Effect.exit))
    expect(Exit.isFailure(result)).toBe(true)
    if (Exit.isFailure(result)) expect(String(Cause.squash(result.cause))).toContain("unavailable")
  }
})


test.skipIf(process.platform !== "linux")("owned browser authorization rejects overlap, joins exact cancellation and refuses stale identities", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("stall")
  await run(Effect.scoped(Effect.gen(function* () {
    const owner = yield* ZCodeLogin.makeAuthorization(f.options)
    const first = yield* owner.start
    expect(first.url).toBe(expectedURL)
    expect(yield* owner.status(first.id)).toBe("pending")
    const second = yield* owner.start.pipe(Effect.exit)
    expect(Exit.isFailure(second)).toBe(true)
    if (Exit.isFailure(second)) expect(String(Cause.squash(second.cause))).toContain("busy")
    const pid = awaitPid(f)
    expect(yield* owner.cancel("stale-attempt")).toBeUndefined()
    expect(gone(yield* pid)).toBe(false)
    expect(yield* owner.cancel(first.id)).toBe("cancelled")
    expect(gone(yield* pid)).toBe(true)
    expect(yield* owner.cancel(first.id)).toBe("cancelled")
    const next = yield* owner.start
    expect(next.id).not.toBe(first.id)
    expect(yield* owner.status(first.id)).toBeUndefined()
    expect(yield* owner.cancel(first.id)).toBeUndefined()
    expect(yield* owner.status(next.id)).toBe("pending")
    const nextPid = yield* awaitPid(f)
    expect(yield* owner.cancel(next.id)).toBe("cancelled")
    expect(gone(nextPid)).toBe(true)
  })).pipe(Effect.timeout("15 seconds")))
})

function awaitPid(f: Awaited<ReturnType<typeof fixture>>) {
  return Effect.promise(f.pid)
}

test.skipIf(process.platform !== "linux")("owned browser authorization expires and joins the native process", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("stall")
  await run(Effect.scoped(Effect.gen(function* () {
    const owner = yield* ZCodeLogin.makeAuthorization(f.options, 2_000)
    const started = yield* owner.start
    expect(yield* owner.awaitResult(started.id)).toBe("expired")
    expect(yield* owner.status(started.id)).toBe("expired")
    expect(gone(yield* awaitPid(f))).toBe(true)
  })).pipe(Effect.timeout("10 seconds")))
})

test.skipIf(process.platform !== "linux")("closing the owner scope joins an outstanding browser authorization", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("stall")
  const pid = await run(Effect.scoped(Effect.gen(function* () {
    const owner = yield* ZCodeLogin.makeAuthorization(f.options)
    const started = yield* owner.start
    expect(yield* owner.status(started.id)).toBe("pending")
    return yield* awaitPid(f)
  })).pipe(Effect.timeout("10 seconds")))
  expect(gone(pid)).toBe(true)
})

test.skipIf(process.platform !== "linux")("owner reports native completion separately from URL issuance and never exposes account metadata", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("normal")
  await run(Effect.scoped(Effect.gen(function* () {
    const owner = yield* ZCodeLogin.makeAuthorization(f.options)
    const started = yield* owner.start
    expect(started.url).toBe(expectedURL)
    expect(Object.keys(started).sort()).toEqual(["id", "url"])
    expect(yield* owner.awaitResult(started.id)).toBe("completed")
    expect(yield* owner.status(started.id)).toBe("completed")
    expect(yield* owner.cancel(started.id)).toBe("completed")
    expect(gone(yield* awaitPid(f))).toBe(true)
  })).pipe(Effect.timeout("10 seconds")))
})

test.skipIf(process.platform !== "linux")("exit before URL cannot create a successful attempt receipt", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("early-exit")
  await run(Effect.scoped(Effect.gen(function* () {
    const owner = yield* ZCodeLogin.makeAuthorization(f.options)
    const result = yield* owner.start.pipe(Effect.exit)
    expect(Exit.isFailure(result)).toBe(true)
    if (Exit.isFailure(result)) expect(String(Cause.squash(result.cause))).not.toContain("private fixture")
    expect(gone(yield* awaitPid(f))).toBe(true)
  })).pipe(Effect.timeout("10 seconds")))
})


test.skipIf(process.platform !== "linux")("simultaneous browser starts admit exactly one native process and joined cancellation is idempotent", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("stall")
  await run(Effect.scoped(Effect.gen(function* () {
    const owner = yield* ZCodeLogin.makeAuthorization(f.options)
    const results = yield* Effect.all([
      owner.start.pipe(Effect.exit),
      owner.start.pipe(Effect.exit),
    ], { concurrency: "unbounded" })
    const admitted = results.filter(Exit.isSuccess)
    const rejected = results.filter(Exit.isFailure)
    expect(admitted).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(String(Cause.squash(rejected[0].cause))).toContain("busy")
    const id = admitted[0].value.id
    const pids = yield* Effect.promise(f.spawns)
    expect(pids).toHaveLength(1)
    expect(gone(pids[0])).toBe(false)
    expect(yield* Effect.all([owner.cancel(id), owner.cancel(id)], { concurrency: "unbounded" }))
      .toEqual(["cancelled", "cancelled"])
    expect(gone(pids[0])).toBe(true)
  })).pipe(Effect.timeout("15 seconds")))
})

test.skipIf(process.platform !== "linux")("interrupted startup before URL joins its child and releases the authorization slot", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("stall-before-url")
  const spawned = (count: number) => Effect.gen(function* () {
    for (;;) {
      const pids = yield* Effect.promise(f.spawns)
      if (pids.length >= count) return pids
      yield* Effect.sleep("20 millis")
    }
  })
  await run(Effect.scoped(Effect.gen(function* () {
    const owner = yield* ZCodeLogin.makeAuthorization(f.options)
    const first = yield* owner.start.pipe(Effect.forkChild)
    const initial = yield* spawned(1)
    expect(gone(initial[0])).toBe(false)
    yield* Fiber.interrupt(first)
    expect(Exit.isFailure(yield* Fiber.await(first))).toBe(true)
    expect(gone(initial[0])).toBe(true)
    // Retry only after joined interruption. It must create its own child, not hang behind a stale slot.
    const second = yield* owner.start.pipe(Effect.forkChild)
    const all = yield* spawned(2)
    expect(all).toHaveLength(2)
    expect(gone(all[1])).toBe(false)
    yield* Fiber.interrupt(second)
    expect(Exit.isFailure(yield* Fiber.await(second))).toBe(true)
    expect(gone(all[1])).toBe(true)
  })).pipe(Effect.timeout("15 seconds")))
})
