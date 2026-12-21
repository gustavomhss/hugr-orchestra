import { expect, test } from "bun:test"
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { AppProcess } from "@orchestra/core/process"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Cause, Effect, Exit, Fiber } from "effect"
import { AcpProcess } from "../src/acp-process"
import { AcpSession } from "../src/acp-session"
import { CliObservation } from "../src/cli-observation"
import { NdjsonProcess } from "../src/ndjson-process"

const processes = AppNodeBuilder.build(AppProcess.node)

async function fixture(mode: string) {
  const directory = await mkdtemp(path.join(tmpdir(), "common-acp-"))
  const executable = path.join(directory, "fixture-engine")
  const pidFile = path.join(directory, "pid")
  await writeFile(executable, '#!/bin/sh\nexec "$FIXTURE_BUN" "$FIXTURE_PEER" "$@"\n')
  await chmod(executable, 0o700)
  return {
    executable,
    directory,
    env: {
      FIXTURE_BUN: process.execPath,
      FIXTURE_PEER: fileURLToPath(new URL("./fixture/peer.ts", import.meta.url)),
      FIXTURE_PID_FILE: pidFile,
      FIXTURE_MODE: mode,
    },
    pid: async () => Number(await readFile(pidFile, "utf8")),
    [Symbol.asyncDispose]: () => rm(directory, { recursive: true, force: true }),
  }
}

function gone(pid: number) {
  expect(Number.isSafeInteger(pid) && pid > 0).toBe(true)
  try {
    process.kill(pid, 0)
    return false
  } catch (error) {
    return (error as { code?: string }).code === "ESRCH"
  }
}

const run = <A, E>(effect: Effect.Effect<A, E, AppProcess.Service>) =>
  Effect.runPromise(effect.pipe(Effect.provide(processes)))
const attempt = <A>(use: () => Promise<A>) => Effect.tryPromise({ try: use, catch: (error) => error })

test("cancellation during ACP loading leaves both caller-owned streams untouched", async () => {
  const controller = new AbortController()
  const input = new ReadableStream<Uint8Array>()
  const output = new WritableStream<Uint8Array>()
  const opening = AcpSession.open({ input, output, cwd: import.meta.dir, onUpdate: () => {} }, controller.signal)
  const reason = new Error("ACP scope closed")
  controller.abort(reason)
  await expect(opening).rejects.toBe(reason)
  expect(input.locked).toBe(false)
  expect(output.locked).toBe(false)
})

test("native CLI observations require successful, bounded output", async () => {
  expectSpawn(import.meta.path)
  const options = { executable: process.execPath, cwd: import.meta.dir, env: {} }
  const read = (args: string[]) => run(CliObservation.read(options, args))
  expect((await read(["--version"]))?.trim()).toBe(Bun.version)
  expect(await read(["--eval", 'console.log("partial"); process.exit(2)'])).toBeUndefined()
  expect(await read(["--eval", 'console.log("x".repeat(65537))'])).toBeUndefined()
})

test.skipIf(process.platform !== "linux")("managed process exchanges ACP frames, drains stderr and exits with its scope", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("normal")
  const updates: string[] = []
  const result = await run(AcpProcess.withSession({
    executable: f.executable, args: ["fixture-acp", "--stdio"], cwd: f.directory, env: f.env, resumeID: "recorded-id",
    onUpdate: ({ update }) => {
      if (update.sessionUpdate === "agent_message_chunk" && update.content.type === "text") updates.push(update.content.text)
    },
  }, (session) => attempt(async () => ({ pid: session.pid, id: session.id, answer: await session.prompt("hello") }))))
  expect(result.id).toBe("recorded-id")
  expect(result.answer.stopReason).toBe("end_turn")
  expect(updates).toEqual(["fixture answer"])
  expect(result.pid).toBe(await f.pid())
  expect(gone(result.pid)).toBe(true)
})

test.skipIf(process.platform !== "linux")("incompatible protocol closes the managed process even before a session opens", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("incompatible")
  const result = await run(AcpProcess.withSession({
    executable: f.executable, args: ["fixture-acp", "--stdio"], cwd: f.directory, env: f.env, onUpdate: () => {},
  }, () => Effect.die("Unexpected session")).pipe(Effect.exit))
  expect(Exit.isFailure(result)).toBe(true)
  expect(gone(await f.pid())).toBe(true)
})

test.skipIf(process.platform !== "linux")("explicit cancellation reaches the process and scope closure ends it", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("cancel")
  const updated = Promise.withResolvers<void>()
  const result = await run(AcpProcess.withSession({
    executable: f.executable, args: ["fixture-acp", "--stdio"], cwd: f.directory, env: f.env,
    onUpdate: () => updated.resolve(),
  }, (session) => Effect.gen(function* () {
    const prompt = yield* attempt(() => session.prompt("cancel me")).pipe(Effect.forkChild)
    yield* Effect.promise(() => updated.promise)
    yield* attempt(() => session.cancel())
    return yield* Fiber.join(prompt)
  })))
  expect(result.stopReason).toBe("cancelled")
  expect(gone(await f.pid())).toBe(true)
})

test.skipIf(process.platform !== "linux")("unexpected subprocess exit rejects the in-flight prompt without retry", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("exit")
  const result = await run(AcpProcess.withSession({
    executable: f.executable, args: ["fixture-acp", "--stdio"], cwd: f.directory, env: f.env, onUpdate: () => {},
  }, (session) => attempt(() => session.prompt("exit"))).pipe(Effect.exit))
  expect(Exit.isFailure(result)).toBe(true)
  expect(gone(await f.pid())).toBe(true)
})


test.skipIf(process.platform !== "linux")("fragmented UTF-8 notifications survive unchanged across the common process bridge", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("split")
  const updates: string[] = []
  const answer = await run(AcpProcess.withSession({
    executable: f.executable, args: ["fixture-acp", "--stdio"], cwd: f.directory, env: f.env,
    onUpdate: ({ update }) => {
      if (update.sessionUpdate === "agent_message_chunk" && update.content.type === "text") updates.push(update.content.text)
    },
  }, (session) => attempt(() => session.prompt("fragmented"))))
  expect(answer.stopReason).toBe("end_turn")
  expect(updates).toEqual(["fixture café ☕"])
  expect(gone(await f.pid())).toBe(true)
})

test.skipIf(process.platform !== "linux")("the ACP decoder receives a clean final frame but no prefix from an oversized line", async () => {
  expectSpawn(import.meta.path)
  const read = (script: string, seen: string[]) => run(NdjsonProcess.withTransport({
    executable: process.execPath, args: ["--eval", script], cwd: import.meta.dir, env: {},
    diagnosticName: "fixture", bufferOutputFrames: true,
  }, (transport) => attempt(async () => {
    const reader = transport.input.getReader()
    while (true) {
      const next = await reader.read()
      if (next.done) break
      seen.push(Buffer.from(next.value).toString("utf8"))
    }
  })).pipe(Effect.exit))
  const complete: string[] = []
  expect(Exit.isSuccess(await read('process.stdout.write("1\\n2")', complete))).toBe(true)
  expect(complete.join("")).toBe("1\n2")
  const oversized: string[] = []
  const rejected = await read(`process.stdout.write("x".repeat(${NdjsonProcess.MAX_FRAME_BYTES + 1}))`, oversized)
  expect(Exit.isFailure(rejected)).toBe(true)
  if (Exit.isFailure(rejected)) expect(String(Cause.squash(rejected.cause))).toContain("stdout exceeded the NDJSON frame budget")
  expect(oversized.length).toBe(0)
})

test.skipIf(process.platform !== "linux")("an oversized partial NDJSON frame fails the owning ACP scope without waiting for a newline", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("oversized")
  const result = await run(AcpProcess.withSession({
    executable: f.executable, args: ["fixture-acp", "--stdio"], cwd: f.directory, env: f.env, onUpdate: () => {},
  }, (session) => attempt(() => session.prompt("bounded"))).pipe(
    Effect.timeout("10 seconds"),
    Effect.exit,
  ))
  expect(Exit.isFailure(result)).toBe(true)
  if (Exit.isFailure(result)) expect(String(Cause.squash(result.cause))).toContain("stdout exceeded the NDJSON frame budget")
  expect(gone(await f.pid())).toBe(true)
})

test.skipIf(process.platform !== "linux")("outbound frame budget fails before an oversized request can be written in full", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("normal")
  const result = await run(AcpProcess.withSession({
    executable: f.executable, args: ["fixture-acp", "--stdio"], cwd: f.directory, env: f.env, onUpdate: () => {},
  }, (session) => attempt(() => session.prompt("x".repeat(NdjsonProcess.MAX_FRAME_BYTES)))).pipe(
    Effect.timeout("10 seconds"),
    Effect.exit,
  ))
  expect(Exit.isFailure(result)).toBe(true)
  if (Exit.isFailure(result)) expect(String(Cause.squash(result.cause))).toContain("stdin exceeded the NDJSON frame budget")
  expect(gone(await f.pid())).toBe(true)
})


for (const mode of ["foreign-stall", "callback-stall"]) {
  test.skipIf(process.platform !== "linux")("invalid ACP update fails immediately even when the peer never finishes: " + mode, async () => {
    expectSpawn(import.meta.path)
    await using f = await fixture(mode)
    let callbacks = 0
    const result = await run(AcpProcess.withSession({
      executable: f.executable, args: ["fixture-acp", "--stdio"], cwd: f.directory, env: f.env,
      onUpdate: () => { callbacks++; throw new Error("fixture projection refused") },
    }, (session) => attempt(() => session.prompt("stalled"))).pipe(Effect.timeout("10 seconds"), Effect.exit))
    expect(Exit.isFailure(result)).toBe(true)
    if (Exit.isFailure(result)) expect(String(Cause.squash(result.cause))).toContain("session update failed qualification")
    expect(callbacks).toBe(mode === "foreign-stall" ? 0 : 1)
    expect(gone(await f.pid())).toBe(true)
  })
}

test.skipIf(process.platform !== "linux")("an unanswered cancellation is ambiguous, not a successful stop, and joins process cleanup", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("cancel-stall")
  const entered = Promise.withResolvers<void>()
  const result = await run(AcpProcess.withSession({
    executable: f.executable, args: ["fixture-acp", "--stdio"], cwd: f.directory, env: f.env,
    onUpdate: () => entered.resolve(),
  }, (session) => Effect.gen(function* () {
    const prompt = yield* attempt(() => session.prompt("cancel stalled peer")).pipe(Effect.forkChild)
    yield* Effect.promise(() => entered.promise)
    yield* attempt(() => session.cancel())
    return yield* Fiber.join(prompt)
  })).pipe(Effect.timeout("10 seconds"), Effect.exit))
  expect(Exit.isFailure(result)).toBe(true)
  if (Exit.isFailure(result)) expect(String(Cause.squash(result.cause))).toContain("cancellation was not confirmed")
  expect(gone(await f.pid())).toBe(true)
})
