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
  await writeFile(executable, '#!/bin/sh\nexec "$FIXTURE_BUN" "$FIXTURE_PEER" "$@"\n')
  await chmod(executable, 0o700)
  return {
    options: { executable, cwd, env: {
      FIXTURE_BUN: process.execPath, FIXTURE_PEER: fileURLToPath(new URL("./fixture/login-peer.ts", import.meta.url)),
      FIXTURE_PID: pidFile, FIXTURE_REQUESTS: requests, FIXTURE_MODE: mode,
    } },
    pid: async () => Number(await readFile(pidFile, "utf8")),
    requests: async () => JSON.parse(await readFile(requests, "utf8")),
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
