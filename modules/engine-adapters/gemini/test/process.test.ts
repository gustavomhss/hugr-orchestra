import { expect, test } from "bun:test"
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { AppProcess } from "@orchestra/core/process"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Effect, Exit, Fiber } from "effect"
import { GeminiProcess } from "../src/process"
import { GeminiTurn } from "../src/turn"
import { SessionMessage } from "@orchestra/core/session/message"
import type { ExecutionHost } from "@orchestra/core/session/runner"
import { LLMEvent } from "@orchestra/llm"
import { DateTime } from "effect"

const processes = AppNodeBuilder.build(AppProcess.node)

async function fixture(mode: string) {
  const directory = await mkdtemp(path.join(tmpdir(), "gemini-acp-"))
  const executable = path.join(directory, "fixture-agy")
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
      FIXTURE_REQUESTS: path.join(directory, "requests.jsonl"),
    },
    pid: async () => Number(await readFile(pidFile, "utf8")),
    requests: async () => (await readFile(path.join(directory, "requests.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line)),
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

test.skipIf(process.platform !== "linux")("managed process exchanges ACP frames, drains stderr and exits with its scope", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("normal")
  const updates: string[] = []
  const result = await run(GeminiProcess.withSession({
    executable: f.executable, cwd: f.directory, env: f.env, resumeID: "recorded-id",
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
  const result = await run(GeminiProcess.withSession({
    executable: f.executable, cwd: f.directory, env: f.env, onUpdate: () => {},
  }, () => Effect.die("Unexpected session")).pipe(Effect.exit))
  expect(Exit.isFailure(result)).toBe(true)
  expect(gone(await f.pid())).toBe(true)
})

test.skipIf(process.platform !== "linux")("explicit cancellation reaches the process and scope closure ends it", async () => {
  expectSpawn(import.meta.path)
  await using f = await fixture("cancel")
  const updated = Promise.withResolvers<void>()
  const result = await run(GeminiProcess.withSession({
    executable: f.executable, cwd: f.directory, env: f.env,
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
  const result = await run(GeminiProcess.withSession({
    executable: f.executable, cwd: f.directory, env: f.env, onUpdate: () => {},
  }, (session) => attempt(() => session.prompt("exit"))).pipe(Effect.exit))
  expect(Exit.isFailure(result)).toBe(true)
  expect(gone(await f.pid())).toBe(true)
})


function qualification() {
  const state: { value: unknown } = { value: undefined }
  const messages: ExecutionHost.Turn["history"][number][] = []
  const time = { created: DateTime.makeUnsafe(0) }
  const user = (id: string, text: string) => {
    messages.push({ id: SessionMessage.ID.make(id), type: "user", text, files: [], agents: [], time })
  }
  const system = (id: string, text: string) => {
    messages.push({ id: SessionMessage.ID.make(id), type: "system", text, time })
  }
  const turn = (context = ["Baseline"]): Parameters<typeof GeminiTurn.run>[0] => ({
    context, system: ["Seat instructions", ...context], history: [...messages],
    historyEntries: messages.map((message, seq) => ({ seq, message })),
    state: {
      get: Effect.sync(() => state.value),
      update: (fn) => Effect.sync(() => { state.value = fn(state.value) }),
    },
    // No native-compaction capability has been negotiated or qualified.
    memory: { recall: Effect.die("Unexpected native memory recall"), archive: () => Effect.die("Unexpected native archive") },
  })
  return { state, user, system, turn, messages }
}

test.skipIf(process.platform !== "linux")("qualification delivers durable context once and resumes the exact native identity", async () => {
  expectSpawn(import.meta.path)
  const f = qualification()
  f.user("msg_first", "First")
  await using first = await fixture("normal")
  const events: LLMEvent[] = []
  const execute = (peer: typeof first, context = ["Baseline"]) => run(GeminiTurn.run(f.turn(context), {
    executable: peer.executable, cwd: peer.directory, env: peer.env,
  }, (event) => events.push(event)))
  expect(await execute(first)).toBe("fixture-process-conversation")
  const firstRequests = await first.requests()
  const firstPrompt = JSON.parse(firstRequests.find((request) => request.method === "session/prompt").params.prompt[0].text)
  expect(firstPrompt.context).toBe("Baseline")
  expect(firstPrompt.seatInstructions).toEqual(["Seat instructions"])
  expect(firstPrompt.history).toEqual([{ id: "msg_first", type: "user", text: "First", reminders: [] }])
  expect(f.state.value).toMatchObject({ sessionId: "fixture-process-conversation", delivery: { version: 1, through: 0, exceptions: [] } })
  expect(gone(await first.pid())).toBe(true)
  f.user("msg_second", "Second")
  await using second = await fixture("normal")
  expect(await execute(second)).toBe("fixture-process-conversation")
  const secondRequests = await second.requests()
  expect(secondRequests.map((request) => request.method)).toEqual(["initialize", "session/resume", "session/prompt"])
  expect(secondRequests[1]?.params.sessionId).toBe("fixture-process-conversation")
  const secondPrompt = JSON.parse(secondRequests[2].params.prompt[0].text)
  expect(secondPrompt.context).toBeUndefined()
  expect(secondPrompt.history.map((message: { id: string }) => message.id)).toEqual(["msg_second"])
  f.system("msg_update", "Board changed")
  f.user("msg_third", "Third")
  await using third = await fixture("normal")
  expect(await execute(third)).toBe("fixture-process-conversation")
  const thirdRequests = await third.requests()
  const thirdPrompt = JSON.parse(thirdRequests[2].params.prompt[0].text)
  expect(thirdPrompt.context).toBe("Board changed")
  expect(thirdPrompt.history.map((message: { id: string }) => message.id)).toEqual(["msg_third"])
  expect(f.state.value).toMatchObject({ delivery: { through: 3, exceptions: [] } })
  expect(f.state.value).not.toHaveProperty("pendingDelivery")
  expect(events.filter(LLMEvent.is.stepFinish)).toHaveLength(3)
  expect(events.filter(LLMEvent.is.providerError)).toHaveLength(0)
  expect(gone(await second.pid())).toBe(true)
  expect(gone(await third.pid())).toBe(true)
})

test.skipIf(process.platform !== "linux")("ambiguous exit preserves the pending receipt and refuses replay on a new process", async () => {
  expectSpawn(import.meta.path)
  const f = qualification()
  f.user("msg_first", "First")
  await using peer = await fixture("exit")
  const events: LLMEvent[] = []
  const execute = () => run(GeminiTurn.run(f.turn(), {
    executable: peer.executable, cwd: peer.directory, env: peer.env,
  }, (event) => events.push(event)).pipe(Effect.exit))
  expect(Exit.isFailure(await execute())).toBe(true)
  expect(f.state.value).toMatchObject({ sessionId: "fixture-process-conversation", pendingDelivery: expect.any(String) })
  expect(f.state.value).not.toHaveProperty("delivery")
  expect(gone(await peer.pid())).toBe(true)
  const requests = await peer.requests()
  expect(Exit.isFailure(await execute())).toBe(true)
  expect(await peer.requests()).toEqual(requests)
  expect(events.filter(LLMEvent.is.stepFinish)).toEqual([])
  expect(events.filter(LLMEvent.is.providerError)).toHaveLength(1)
})

test.skipIf(process.platform !== "linux")("a refused terminal response never commits the delivery receipt", async () => {
  expectSpawn(import.meta.path)
  const f = qualification()
  f.user("msg_first", "First")
  await using peer = await fixture("refusal")
  const events: LLMEvent[] = []
  const result = await run(GeminiTurn.run(f.turn(), { executable: peer.executable, cwd: peer.directory, env: peer.env },
    (event) => events.push(event)).pipe(Effect.exit))
  expect(Exit.isFailure(result)).toBe(true)
  expect(f.state.value).toHaveProperty("pendingDelivery")
  expect(f.state.value).not.toHaveProperty("delivery")
  expect(events.filter(LLMEvent.is.stepFinish)).toEqual([])
  expect(events.filter(LLMEvent.is.providerError)).toHaveLength(1)
  expect(gone(await peer.pid())).toBe(true)
})

test.skipIf(process.platform !== "linux")("interruption closes the owned process and cannot acknowledge or retry an uncertain prompt", async () => {
  expectSpawn(import.meta.path)
  const f = qualification()
  f.user("msg_first", "First")
  await using peer = await fixture("cancel")
  const entered = Promise.withResolvers<void>()
  const events: LLMEvent[] = []
  await run(Effect.gen(function* () {
    const fiber = yield* GeminiTurn.run(f.turn(), { executable: peer.executable, cwd: peer.directory, env: peer.env },
      (event) => { events.push(event); if (LLMEvent.is.textDelta(event)) entered.resolve() }).pipe(Effect.forkChild)
    yield* Effect.promise(() => entered.promise)
    yield* Fiber.interrupt(fiber)
  }))
  expect(f.state.value).toHaveProperty("pendingDelivery")
  expect(f.state.value).not.toHaveProperty("delivery")
  expect(events.filter(LLMEvent.is.stepFinish)).toEqual([])
  expect(gone(await peer.pid())).toBe(true)
  const requests = await peer.requests()
  expect(Exit.isFailure(await run(GeminiTurn.run(f.turn(), {
    executable: peer.executable, cwd: peer.directory, env: peer.env,
  }, () => {}).pipe(Effect.exit)))).toBe(true)
  expect(await peer.requests()).toEqual(requests)
})


test.skipIf(process.platform !== "linux")("a stalled foreign update invalidates durable delivery without waiting for a prompt response", async () => {
  expectSpawn(import.meta.path)
  const f = qualification()
  f.user("msg_first", "First")
  await using peer = await fixture("foreign-stall")
  const events: LLMEvent[] = []
  const execute = () => run(GeminiTurn.run(f.turn(), {
    executable: peer.executable, cwd: peer.directory, env: peer.env,
  }, (event) => events.push(event)).pipe(Effect.timeout("10 seconds"), Effect.exit))
  expect(Exit.isFailure(await execute())).toBe(true)
  expect(f.state.value).toHaveProperty("pendingDelivery")
  expect(f.state.value).not.toHaveProperty("delivery")
  expect(events.filter(LLMEvent.is.stepFinish)).toHaveLength(0)
  expect(events.filter(LLMEvent.is.textDelta)).toHaveLength(0)
  expect(events.filter(LLMEvent.is.providerError)).toHaveLength(1)
  expect(gone(await peer.pid())).toBe(true)
  const requests = await peer.requests()
  expect(Exit.isFailure(await execute())).toBe(true)
  expect(await peer.requests()).toEqual(requests)
})
