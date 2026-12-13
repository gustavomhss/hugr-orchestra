import { expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { AppProcess } from "@orchestra/core/process"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionSchema } from "@orchestra/core/session/schema"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Effect, Exit, Fiber, Layer } from "effect"
import { GeminiProcess } from "../src/process"
import { GeminiTurn } from "../src/turn"
import { GeminiRuntime } from "../src/runtime"
import { fixture, gone } from "./fixture/process"
import { mapping, ref } from "./fixture/selection"
import { SessionMessage } from "@orchestra/core/session/message"
import type { ExecutionHost } from "@orchestra/core/session/runner"
import { LLMEvent } from "@orchestra/llm"
import { DateTime } from "effect"

const spawns = { count: 0 }
const processes = Layer.effect(AppProcess.Service, Effect.gen(function* () {
  const actual = yield* AppProcess.Service
  return AppProcess.Service.of({
    ...actual,
    spawn: (command) => Effect.suspend(() => { spawns.count++; return actual.spawn(command) }),
  })
})).pipe(Layer.provide(AppNodeBuilder.build(AppProcess.node)))

const run = <A, E>(effect: Effect.Effect<A, E, AppProcess.Service>) =>
  Effect.runPromise(effect.pipe(Effect.provide(processes)))
const attempt = <A>(use: () => Promise<A>) => Effect.tryPromise({ try: use, catch: (error) => error })

test.skipIf(process.platform !== "linux")("runtime observation follows the existing owned turn and its native resume without extra ACP sessions", async () => {
  expectSpawn(import.meta.path)
  await using peer = await fixture("normal")
  const home = path.join(peer.directory, "home")
  const settings = path.join(home, ".gemini", "antigravity-cli", "settings.json")
  await mkdir(path.dirname(settings), { recursive: true })
  await writeFile(settings, JSON.stringify({ toolPermission: "strict" }))
  const f = qualification()
  const events: LLMEvent[] = []
  const session = { id: SessionSchema.ID.make("ses_fixture_runtime_core_session") }
  await run(Effect.scoped(Effect.gen(function* () {
    const runtime = yield* GeminiRuntime.make({
      executable: peer.executable, cwd: peer.directory, env: { ...peer.env, HOME: home },
      instructionProfile: peer.instructionProfile,
    })
    const options = runtime.turnOptions(mapping)!
    f.user("msg_runtime_first", "First owned input")
    expect(yield* GeminiTurn.run({ ...f.turn(), session }, options, (event) => events.push(event)))
      .toBe("fixture-process-conversation")
    expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "signed-in" })
    f.user("msg_runtime_second", "Second owned input")
    expect(yield* GeminiTurn.run({ ...f.turn(["Current baseline"]), session }, options, (event) => events.push(event)))
      .toBe("fixture-process-conversation")
    expect((yield* Effect.promise(peer.requests)).map((request) => request.method)).toEqual([
      "initialize", "session/new", "session/prompt", "initialize", "session/resume", "session/prompt",
    ])
    const commands = yield* Effect.promise(peer.commands)
    expect(commands[0]).toEqual(["--version"])
    expect(commands).toHaveLength(3)
    expect(commands.slice(1).every((args) => args[0] === "acp" && args[1] === "--add-dir" && args.length === 3)).toBe(true)
    const profiles = yield* Effect.promise(peer.profiles)
    expect(profiles).toHaveLength(2)
    expect(profiles.every((profile) => !existsSync(profile.file))).toBe(true)
    expect((yield* Effect.promise(peer.pids)).every(gone)).toBe(true)
    expect(f.state.value).toHaveProperty("sessionId", "fixture-process-conversation")
    expect(f.state.value).not.toHaveProperty("pendingDelivery")
    expect(events.filter(LLMEvent.is.stepFinish)).toHaveLength(2)
  })))
})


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
  const writes: unknown[] = []
  const messages: ExecutionHost.Turn["history"][number][] = []
  const time = { created: DateTime.makeUnsafe(0) }
  const user = (id: string, text: string) => {
    messages.push({ id: SessionMessage.ID.make(id), type: "user", text, files: [], agents: [], time })
  }
  const system = (id: string, text: string) => {
    messages.push({ id: SessionMessage.ID.make(id), type: "system", text, time })
  }
  const turn = (context = ["Baseline"]): Parameters<typeof GeminiTurn.run>[0] => ({
    model: ref,
    context, system: ["Seat instructions", ...context], history: [...messages],
    historyEntries: messages.map((message, seq) => ({ seq, message })),
    state: {
      get: Effect.sync(() => state.value),
      update: (fn) => Effect.sync(() => { state.value = fn(state.value); writes.push(state.value) }),
    },
    // No native-compaction capability has been negotiated or qualified.
    memory: { recall: Effect.die("Unexpected native memory recall"), archive: () => Effect.die("Unexpected native archive") },
  })
  return { state, writes, user, system, turn, messages }
}

test.skipIf(process.platform !== "linux")("qualification delivers durable context once and resumes the exact native identity", async () => {
  expectSpawn(import.meta.path)
  const f = qualification()
  f.user("msg_first", "First")
  await using first = await fixture("normal")
  const events: LLMEvent[] = []
  const execute = (peer: typeof first, context = ["Baseline"]) => run(GeminiTurn.run(f.turn(context), {
    executable: peer.executable, cwd: peer.directory, env: peer.env, mapping,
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
    executable: peer.executable, cwd: peer.directory, env: peer.env, mapping,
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
  const result = await run(GeminiTurn.run(f.turn(), { executable: peer.executable, cwd: peer.directory, env: peer.env, mapping },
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
    const fiber = yield* GeminiTurn.run(f.turn(), { executable: peer.executable, cwd: peer.directory, env: peer.env, mapping },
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
    executable: peer.executable, cwd: peer.directory, env: peer.env, mapping,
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
    executable: peer.executable, cwd: peer.directory, env: peer.env, mapping,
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

;[
  { name: "a missing canonical model", model: undefined, mapping },
  { name: "a different provider", model: { ...ref, providerID: ProviderV2.ID.make("foreign-provider") }, mapping },
  { name: "a different model", model: { ...ref, id: ModelV2.ID.make("foreign-model") }, mapping },
  { name: "a different variant", model: { ...ref, variant: ModelV2.VariantID.make("foreign-variant") }, mapping },
  { name: "an omitted canonical variant", model: ModelV2.Ref.make({ providerID: ref.providerID, id: ref.id }), mapping },
  { name: "an untranslated explicit variant", model: ref, mapping: { canonical: ref, native: { model: "fixture-pro" } } },
  { name: "an empty native model", model: ref, mapping: { ...mapping, native: { ...mapping.native, model: "" } } },
  { name: "a malformed native thinking level", model: ref, mapping: { ...mapping, native: { ...mapping.native, thoughtLevel: " high" } } },
].forEach((selected) => {
  test.skipIf(process.platform !== "linux")(`Gemini selection refuses ${selected.name} before spawn or metadata changes`, async () => {
    const f = qualification()
    f.user("msg_selection", "Do not dispatch an incompatible selection")
    await using peer = await fixture("normal")
    const events: LLMEvent[] = []
    const before = spawns.count
    const outcome = await run(GeminiTurn.run({ ...f.turn(), model: selected.model }, {
      executable: peer.executable, cwd: peer.directory, env: peer.env, mapping: selected.mapping,
    }, (event) => events.push(event)).pipe(Effect.exit))
    expect(Exit.isFailure(outcome)).toBe(true)
    expect(spawns.count).toBe(before)
    expect(await Bun.file(peer.env.FIXTURE_PID_FILE).exists()).toBe(false)
    expect(f.writes).toEqual([])
    expect(f.state.value).toBeUndefined()
    expect(events).toEqual([])
  })
})

;["missing-model", "ignore-model", "missing-thought", "ignore-thought"].forEach((mode) => {
  test.skipIf(process.platform !== "linux")(`Gemini selection stops before prompting when the ACP peer reports ${mode}`, async () => {
    expectSpawn(import.meta.path)
    const f = qualification()
    f.user("msg_selection", "Do not accept an unavailable native selector")
    await using peer = await fixture(mode)
    const events: LLMEvent[] = []
    const outcome = await run(GeminiTurn.run(f.turn(), {
      executable: peer.executable, cwd: peer.directory, env: peer.env, mapping,
    }, (event) => events.push(event)).pipe(Effect.exit))
    expect(Exit.isFailure(outcome)).toBe(true)
    expect((await peer.requests()).map((request) => request.method)).toEqual([
      "initialize", "session/new", ...(mode.startsWith("ignore") ? ["session/set_config_option"] : []),
    ])
    expect(f.writes).toEqual([])
    expect(f.state.value).toBeUndefined()
    expect(events.filter(LLMEvent.is.stepFinish)).toEqual([])
    expect(events.filter(LLMEvent.is.providerError)).toHaveLength(1)
    expect(gone(await peer.pid())).toBe(true)
  })
})

test.skipIf(process.platform !== "linux")("Gemini snapshots the runner model translation before state reads and ignores residual selectors", async () => {
  expectSpawn(import.meta.path)
  const f = qualification()
  f.user("msg_selection", "Use the captured requested selection")
  await using peer = await fixture("select")
  const mutable = { canonical: { ...ref }, native: { ...mapping.native } }
  const options = { executable: peer.executable, cwd: peer.directory, env: peer.env, mapping: mutable,
    model: "legacy-model", thoughtLevel: "legacy-thinking" }
  const events: LLMEvent[] = []
  const execution = GeminiTurn.run({ ...f.turn(), model: mutable.canonical }, options, (event) => events.push(event))
  mutable.canonical.id = ModelV2.ID.make("changed-after-capture")
  mutable.canonical.variant = ModelV2.VariantID.make("changed-after-capture")
  mutable.native.model = "changed-after-capture"
  mutable.native.thoughtLevel = "changed-after-capture"
  expect(await run(execution)).toBe("fixture-process-conversation")
  const requests = await peer.requests()
  expect(requests.map((request) => request.method)).toEqual([
    "initialize", "session/new", "session/set_config_option", "session/set_config_option", "session/prompt",
  ])
  expect(requests.slice(2, 4).map((request) => request.params)).toEqual([
    { sessionId: "fixture-process-conversation", configId: "model-selector", value: "fixture-pro" },
    { sessionId: "fixture-process-conversation", configId: "thinking-selector", value: "high" },
  ])
  expect(f.state.value).toHaveProperty("delivery")
  expect(f.state.value).not.toHaveProperty("pendingDelivery")
  expect(events.filter(LLMEvent.is.stepFinish)).toHaveLength(1)
  expect(gone(await peer.pid())).toBe(true)
})

test.skipIf(process.platform !== "linux")("a Gemini mapping without a thought selector cannot inherit a residual caller option", async () => {
  expectSpawn(import.meta.path)
  const f = qualification()
  f.user("msg_selection", "Use only the explicit native model")
  await using peer = await fixture("normal")
  const canonical = ModelV2.Ref.make({ providerID: ref.providerID, id: ref.id })
  const options = { executable: peer.executable, cwd: peer.directory, env: peer.env,
    mapping: { canonical, native: { model: "fixture-pro" } }, model: "legacy-model", thoughtLevel: "legacy-thinking" }
  const events: LLMEvent[] = []
  expect(await run(GeminiTurn.run({ ...f.turn(), model: canonical }, options, (event) => events.push(event))))
    .toBe("fixture-process-conversation")
  expect((await peer.requests()).map((request) => request.method)).toEqual(["initialize", "session/new", "session/prompt"])
  expect(f.state.value).toHaveProperty("delivery")
  expect(f.state.value).not.toHaveProperty("pendingDelivery")
  expect(events.filter(LLMEvent.is.stepFinish)).toHaveLength(1)
  expect(gone(await peer.pid())).toBe(true)
})

