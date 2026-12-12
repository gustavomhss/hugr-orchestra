import { expect, test } from "bun:test"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { ModelV2 } from "@orchestra/core/model"
import { AppProcess } from "@orchestra/core/process"
import { SessionMessage } from "@orchestra/core/session/message"
import type { ExecutionHost } from "@orchestra/core/session/runner"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { LLMEvent } from "@orchestra/llm"
import { Cause, DateTime, Effect, Exit, Fiber, Stream } from "effect"
import { GeminiTurn } from "../src/turn"
import { fixture, gone } from "./fixture/process"
import { mapping, ref } from "./fixture/selection"

const processes = AppNodeBuilder.build(AppProcess.node)
const run = <A, E>(effect: Effect.Effect<A, E, AppProcess.Service>) =>
  Effect.runPromise(effect.pipe(Effect.provide(processes)))

function qualification() {
  const state: { value: unknown } = { value: undefined }
  const message: ExecutionHost.Turn["history"][number] = {
    id: SessionMessage.ID.make("msg_stream"), type: "user", text: "Stream the fixture response",
    files: [], agents: [], time: { created: DateTime.makeUnsafe(0) },
  }
  const turn: Parameters<typeof GeminiTurn.stream>[0] = {
    model: ref, context: ["Baseline"], system: ["Seat instructions", "Baseline"], history: [message],
    historyEntries: [{ seq: 0, message }],
    state: {
      get: Effect.sync(() => state.value),
      update: (fn) => Effect.sync(() => { state.value = fn(state.value) }),
    },
    memory: { recall: Effect.die("Unexpected native memory recall"), archive: () => Effect.die("Unexpected native archive") },
  }
  return { state, turn }
}

;[
  { mode: "full-events", budget: undefined, name: "preserves the acknowledged terminal behind a full normal-event queue" },
  { mode: "flood-events", budget: "event", name: "event overflow joins the process before draining its queued prefix" },
  { mode: "flood-bytes", budget: "byte", name: "byte overflow joins the process before draining its queued prefix" },
].forEach(({ mode, budget, name }) => {
  test.skipIf(process.platform !== "linux")(`Gemini stream ${name}`, async () => {
    expectSpawn(import.meta.path)
    const f = qualification()
    await using peer = await fixture(mode)
    const entered = Promise.withResolvers<void>()
    const consume = Promise.withResolvers<void>()
    const events: LLMEvent[] = []
    await run(Effect.gen(function* () {
      const running = yield* GeminiTurn.stream(f.turn, {
        executable: peer.executable, cwd: peer.directory, env: peer.env, mapping,
      }).pipe(
        Stream.runForEach((event) => Effect.gen(function* () {
          events.push(event)
          if (LLMEvent.is.textDelta(event) && event.text === "fixture answer") {
            entered.resolve()
            yield* Effect.promise(() => consume.promise)
          }
        })),
        Effect.exit,
        Effect.forkChild,
      )
      yield* Effect.promise(() => entered.promise).pipe(Effect.timeout("10 seconds"))
      const pid = yield* Effect.promise(peer.pid)
      expect(gone(pid)).toBe(false)
      const pending = f.state.value
      // Match a detached snapshot so Bun's asymmetric matcher cannot replace the live receipt UUID.
      expect(structuredClone(pending)).toMatchObject({ sessionId: "fixture-process-conversation", pendingDelivery: expect.any(String) })
      expect(pending).not.toHaveProperty("delivery")
      // Hold the downstream consumer, then fill or exceed the producer's pending queue budget.
      yield* Effect.promise(peer.release)
      yield* Effect.promise(async () => {
        const deadline = Date.now() + 10_000
        // The normal receipt is written after process cleanup; await both before taking the terminal.
        while (!gone(pid) || (budget === undefined && f.state.value === pending)) {
          if (Date.now() >= deadline) throw new Error("Fixture did not reach the process and receipt boundary")
          await new Promise<void>((resolve) => setTimeout(resolve, 10))
        }
      })
      // Neither cleanup nor the receipt outcome depends on the consumer taking another event.
      if (budget) {
        expect(f.state.value).toEqual(pending)
        expect(f.state.value).not.toHaveProperty("delivery")
      } else {
        expect(f.state.value).toMatchObject({ sessionId: "fixture-process-conversation", delivery: { version: 1, through: 0, exceptions: [] } })
        expect(f.state.value).not.toHaveProperty("pendingDelivery")
      }
      consume.resolve()
      const result = yield* Fiber.join(running)
      if (budget) {
        expect(Exit.isFailure(result)).toBe(true)
        if (!Exit.isFailure(result)) throw new Error("Expected the stream overflow failure")
        expect(String(Cause.squash(result.cause))).toContain(`Gemini stream output exceeded the ${budget} budget`)
        expect(events.filter(LLMEvent.is.stepFinish)).toEqual([])
      } else {
        expect(Exit.isSuccess(result)).toBe(true)
        expect(events.filter(LLMEvent.is.stepFinish)).toEqual([LLMEvent.stepFinish({ index: 0, reason: "stop" })])
      }
      const deltas = events.filter(LLMEvent.is.textDelta)
      expect(deltas).toHaveLength(budget === "byte" ? 2 : budget === "event" ? 129 : 128)
      expect(deltas[0]?.text).toBe("fixture answer")
      expect(gone(pid)).toBe(true)
      expect((yield* Effect.promise(peer.requests)).map((request) => request.method))
        .toEqual(["initialize", "session/new", "session/prompt"])
    }))
  }, 30_000)
})

test.skipIf(process.platform !== "linux")("Gemini stream captures selection and invocation before subscription", async () => {
  expectSpawn(import.meta.path)
  const f = qualification()
  await using peer = await fixture("select")
  const requested = { ...ref }
  const selected = { canonical: { ...ref }, native: { ...mapping.native } }
  const options = { executable: peer.executable, cwd: peer.directory, env: { ...peer.env }, mapping: selected }
  const output = GeminiTurn.stream({ ...f.turn, model: requested }, options)
  requested.id = ModelV2.ID.make("changed-after-construction")
  requested.variant = ModelV2.VariantID.make("changed-after-construction")
  selected.canonical.id = requested.id
  selected.canonical.variant = requested.variant
  selected.native.model = "changed-after-construction"
  selected.native.thoughtLevel = "changed-after-construction"
  options.executable = `${peer.directory}/missing-executable`
  options.cwd = `${peer.directory}/missing-directory`
  options.env.FIXTURE_MODE = "exit"

  const events = await run(Stream.runCollect(output))
  expect(events.filter(LLMEvent.is.textDelta).map((event) => event.text)).toEqual(["fixture answer"])
  expect(events.filter(LLMEvent.is.stepFinish)).toHaveLength(1)
  expect(events.filter(LLMEvent.is.providerError)).toEqual([])
  expect(f.state.value).toMatchObject({ sessionId: "fixture-process-conversation", delivery: { version: 1, through: 0, exceptions: [] } })
  expect(f.state.value).not.toHaveProperty("pendingDelivery")
  const requests = await peer.requests()
  expect(requests.map((request) => request.method)).toEqual([
    "initialize", "session/new", "session/set_config_option", "session/set_config_option", "session/prompt",
  ])
  expect(requests.slice(2, 4).map((request) => request.params)).toEqual([
    { sessionId: "fixture-process-conversation", configId: "model-selector", value: "fixture-pro" },
    { sessionId: "fixture-process-conversation", configId: "thinking-selector", value: "high" },
  ])
  expect(gone(await peer.pid())).toBe(true)
}, 30_000)
