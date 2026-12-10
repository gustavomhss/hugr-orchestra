import { expect, test } from "bun:test"
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { AppProcess } from "@orchestra/core/process"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Cause, Effect, Exit, Fiber } from "effect"
import { ZCodeProbe } from "../src/probe"

const processes = AppNodeBuilder.build(AppProcess.node)
const run = <A, E>(effect: Effect.Effect<A, E, AppProcess.Service>) =>
  Effect.runPromise(effect.pipe(Effect.provide(processes)))

async function fixture(mode: string) {
  const cwd = await mkdtemp(path.join(tmpdir(), "zcode-probe-"))
  const executable = path.join(cwd, "fixture-zcode")
  const pidFile = path.join(cwd, "pid")
  const requests = path.join(cwd, "requests")
  await writeFile(executable, '#!/bin/sh\nexec "$FIXTURE_BUN" "$FIXTURE_PEER" "$@"\n')
  await chmod(executable, 0o700)
  return {
    options: { executable, cwd, env: {
      FIXTURE_BUN: process.execPath,
      FIXTURE_PEER: fileURLToPath(new URL("./fixture/peer.ts", import.meta.url)),
      FIXTURE_PID: pidFile, FIXTURE_REQUESTS: requests, FIXTURE_MODE: mode,
    } },
    pid: async () => Number(await readFile(pidFile, "utf8")),
    requests: async () => (await readFile(requests, "utf8")).trim().split("\n").map((line) => JSON.parse(line)),
    [Symbol.asyncDispose]: () => rm(cwd, { recursive: true, force: true }),
  }
}
function gone(pid: number) {
  expect(Number.isSafeInteger(pid) && pid > 0).toBe(true)
  try { process.kill(pid, 0); return false }
  catch (error) { return (error as { code?: string }).code === "ESRCH" }
}

const exact = [{ id: 1, method: "runtime/capabilities", params: {} }]
test.skipIf(process.platform !== "linux")("negotiates only the pinned standalone ZCode capability envelope through Omni", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("normal")
  expect(await run(ZCodeProbe.observe(f.options))).toEqual({
    source: ZCodeProbe.UPSTREAM_REVISION,
    capabilities: { sessionLifecycleWorkspace: true, sessionWorkspaceRouting: true, historyFirst: false },
  })
  expect(await f.requests()).toEqual(exact)
  expect(gone(await f.pid())).toBe(true)
})

for (const [mode, reason] of [
  ["wrong-id", "Unmatched ZCode capability response"],
  ["reverse", "Unexpected ZCode reverse request"],
  ["refusal", "ZCode capability request refused"],
  ["malformed", "Invalid ZCode protocol frame"],
  ["wrong-type", "Invalid ZCode capability field"],
  ["startup-failed", "ZCode storage startup failed"],
  ["exit", "ZCode closed before its capability response"],
] as const) {
  test.skipIf(process.platform !== "linux")("qualification rejects " + mode + " without a second request", async () => {
    expectSpawn(import.meta.path)
    await using f = await fixture(mode)
    const result = await run(ZCodeProbe.observe(f.options).pipe(Effect.exit))
    expect(Exit.isFailure(result)).toBe(true)
    if (Exit.isFailure(result)) {
      const message = String(Cause.squash(result.cause))
      expect(message).toContain(reason)
      expect(message).not.toContain("private fixture diagnostic")
    }
    expect(await f.requests()).toEqual(exact)
    expect(gone(await f.pid())).toBe(true)
  })
}

test.skipIf(process.platform !== "linux")("interrupting a blocked capability observation joins the subprocess scope", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("hang")
  await run(Effect.gen(function* () {
    const fiber = yield* ZCodeProbe.observe(f.options).pipe(Effect.forkChild)
    yield* Effect.tryPromise(async () => {
      for (let index = 0; index < 200; index++) {
        const observed = await f.requests().catch(() => undefined)
        if (observed?.length) return
        await new Promise<void>((resolve) => setTimeout(resolve, 20))
      }
      throw new Error("Fixture did not receive capability request")
    })
    yield* Fiber.interrupt(fiber)
  }))
  expect(await f.requests()).toEqual(exact)
  expect(gone(await f.pid())).toBe(true)
})
