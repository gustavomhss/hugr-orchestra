import { describe, expect, test } from "bun:test"
import { HttpOptions, LLM, Message, Model } from "@orchestra/llm"
import { Auth } from "@orchestra/llm/route"
import { DateTime, Deferred, Effect, Scope } from "effect"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import {
  SessionCompaction,
  SessionEvent,
  SessionHistory,
  SessionMessage,
  SessionStore,
  SessionSubagentModels,
  SessionV2,
} from "@orchestra/core/session"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionProjector } from "@orchestra/core/session/projector"
import { ContinuityStrategy } from "../src/v2/strategy"
import { config, llm, model, recallTools, run, seed, step } from "./fixture"

const it = run(
  AppNodeBuilder.build(
    LayerNode.group([Database.node, EventV2.node, SessionProjector.node, SessionSubagentModels.node, SessionStore.node]),
  ),
)

const sessionID = SessionV2.ID.make("ses_maintenance")
const SUMMARY = "## Objective\n- Continue the stored work"
// A 20k window: the background summary starts at 8000 tokens (0.4), the hard limit is 14000.
const target = model(20_000)
const entries = config({ compaction: { buffer: 1_000, keep: { tokens: 200 } } })
const tokens = (input: number) => ({ input, output: 0, reasoning: 0, cache: { read: 0, write: 0 } })

const fixture = (summary: () => string | undefined, gate: Effect.Effect<void> = Effect.void, documents = entries) =>
  Effect.gen(function* () {
    yield* seed(sessionID)
    const database = yield* Database.Service
    const events = yield* EventV2.Service
    const client = llm(summary, gate)
    const shared = ContinuityStrategy.state(ContinuityStrategy.settings(documents))
    const compaction = ContinuityStrategy.make({
      events,
      llm: client,
      subagentModels: yield* SessionSubagentModels.Service,
      store: yield* SessionStore.Service,
      config: documents,
      state: shared,
      scope: yield* Scope.Scope,
    })
    let order = 0
    const prompt = (id: string, text: string) =>
      events.publish(SessionEvent.Prompted, {
        sessionID,
        messageID: SessionMessage.ID.make(id),
        timestamp: DateTime.makeUnsafe(++order),
        prompt: Prompt.make({ text }),
        delivery: "steer",
      })
    yield* prompt("msg_one", `ONE ${"work ".repeat(1_500)}`)
    yield* prompt("msg_two", `TWO ${"work ".repeat(1_500)}`)
    const input = (messages: readonly Message[] = [Message.user("next")]) =>
      SessionHistory.entriesForRunner(database.db, sessionID, 0).pipe(
        Effect.map((stored) => ({
          sessionID,
          entries: stored,
          model: target,
          request: LLM.request({ model: target, messages: [...messages], tools: recallTools }),
        })),
      )
    // A successfully settled native turn supplies its own request, not cached state.
    yield* compaction.transform({ sessionID, messages: [], model: target, tools: recallTools })
    expect(yield* compaction.compactIfNeeded(yield* input())).toBe(false)
    const session = shared.session(sessionID)
    // Captures the running summary now: once released it may finish, and clear `running`, before the test resumes.
    const pending = () => {
      const running = session.running
      return running ? Deferred.await(running) : Effect.succeed(false)
    }
    const history = SessionHistory.load(database.db, sessionID)
    const afterStep = (usage: number, allowed = Effect.succeed(true), selected = target,
      current: SessionCompaction.NativeSource["current"] = allowed.pipe(Effect.map((ready) =>
        ready ? { model: selected, http: undefined } : undefined))) =>
      input().pipe(Effect.flatMap((source) => compaction.afterStep({ sessionID, tokens: tokens(usage), model: undefined,
        native: { request: LLM.updateRequest(source.request, { model: selected }), current },
      })))
    return { compaction, client, session, pending, input, prompt, history, afterStep }
  })

describe("ContinuityStrategy background summary", () => {
  test("starts at the trigger share and lands before the next turn", () =>
    it(
      Effect.gen(function* () {
        const f = yield* fixture(() => SUMMARY)
        yield* f.afterStep(7_000)
        expect(f.session.running).toBeUndefined()
        const before = yield* f.input()
        yield* f.afterStep(8_000)
        // The turn that read its context before the summary landed restarts on the compacted history, once.
        expect(yield* f.compaction.compactIfNeeded(before)).toBe(true)
        expect(f.client.requests).toHaveLength(1)
        expect(yield* f.history).toMatchObject([{ type: "compaction", reason: "auto", summary: SUMMARY }])
        expect(yield* f.compaction.compactIfNeeded(yield* f.input())).toBe(false)
      }),
    ))

  for (const disable of ["config", "host"] as const) {
    test("honors the " + disable + " preventive disable, retaining manual and overflow", () =>
      it(Effect.gen(function* () {
        const previous = process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
        yield* Effect.addFinalizer(() => Effect.sync(() => {
          if (previous === undefined) delete process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
          else process.env.ORCHESTRA_DISABLE_AUTOCOMPACT = previous
        }))
        if (disable === "host") process.env.ORCHESTRA_DISABLE_AUTOCOMPACT = "1"
        else delete process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
        const f = yield* fixture(() => SUMMARY, Effect.void,
          config({ compaction: { auto: disable !== "config", buffer: 1_000, keep: { tokens: 200 } } }))
        const oversized = yield* f.input([Message.user("x".repeat(90_000))])
        // No recall offered: isolate automatic summarization from ordinary masking.
        const request = LLM.updateRequest(oversized.request, { tools: [] })
        expect(yield* f.compaction.compactIfNeeded({ ...oversized, request })).toBe(false)
        yield* f.afterStep(8_000)
        expect(yield* f.pending()).toBe(false)
        expect(f.client.requests).toHaveLength(0)
        f.session.requested = true
        expect(yield* f.compaction.compactIfNeeded(yield* f.input())).toBe(true)
        expect(f.client.requests).toHaveLength(1)
        yield* f.prompt("msg_overflow", "More " + "work ".repeat(1_500))
        expect(yield* f.compaction.compactAfterOverflow(yield* f.input())).toBe(true)
        expect(f.client.requests).toHaveLength(2)
      })))
  }

  test("a hosted settlement or stale selection cannot reuse another native model request", () =>
    it(Effect.gen(function* () {
      const f = yield* fixture(() => SUMMARY)
      yield* f.afterStep(7_999)
      expect(f.client.requests).toHaveLength(0)
      // The hosted transport's successful high usage contains no native source.
      yield* f.compaction.afterStep({ sessionID, tokens: tokens(18_000), model: undefined })
      expect(yield* f.pending()).toBe(false)
      expect(f.client.requests).toHaveLength(0)
      yield* f.afterStep(8_000, Effect.succeed(false))
      expect(yield* f.pending()).toBe(false)
      expect(f.client.requests).toHaveLength(0)
      expect(f.session.failures).toBe(0)
      const selected = Model.update(target, { id: "native-second",
        route: target.route.with({ id: "native-second-route", endpoint: { baseURL: "https://inert-second.invalid" } }) })
      // Only the next real native settlement may trigger, on its own exact route.
      yield* f.afterStep(8_000, Effect.succeed(true), selected)
      expect(yield* f.compaction.compactIfNeeded(yield* f.input())).toBe(true)
      expect(f.client.requests).toHaveLength(1)
      expect(f.client.requests[0]?.model).toBe(selected)
      expect(f.session.failures).toBe(0)
    })))

  test("a connection refreshed at dispatch replaces the old compatible model and headers", () =>
    it(Effect.gen(function* () {
      const f = yield* fixture(() => SUMMARY)
      const old = Model.update(target, { route: target.route.with({ auth: Auth.bearer(Auth.value("fixture-a")), headers: { "x-inert-connection": "connection-a" } }) })
      const refreshed = Model.update(target, { route: target.route.with({ auth: Auth.bearer(Auth.value("fixture-b")), headers: { "x-inert-connection": "connection-b" } }) })
      let checks = 0
      const current = Effect.sync(() => {
        checks++
        return checks === 1 ? { model: old, http: HttpOptions.make({ headers: { "x-inert-affinity": "session-a" } }) }
          : { model: refreshed, http: HttpOptions.make({ headers: { "x-inert-affinity": "session-b" } }) }
      })
      yield* f.afterStep(8_000, Effect.succeed(true), old, current)
      expect(yield* f.compaction.compactIfNeeded(yield* f.input())).toBe(true)
      expect(f.client.requests).toHaveLength(1)
      expect(f.client.requests[0]?.model).toBe(refreshed)
      expect(f.client.requests[0]?.model.route.auth).toBe(refreshed.route.auth)
      expect(f.client.requests[0]?.model.route.auth).not.toBe(old.route.auth)
      expect(f.client.requests[0]?.model.route.defaults.headers?.["x-inert-connection"]).toBe("connection-b")
      expect(f.client.requests[0]?.http?.headers?.["x-inert-affinity"]).toBe("session-b")
      expect(checks).toBeGreaterThanOrEqual(3)
    })))

  test("withdrawn automatic permission discards a pending summary without circuit failure", () =>
    it(Effect.gen(function* () {
      const previous = process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
      yield* Effect.addFinalizer(() => Effect.sync(() => {
        if (previous === undefined) delete process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
        else process.env.ORCHESTRA_DISABLE_AUTOCOMPACT = previous
      }))
      delete process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
      const gate = yield* Deferred.make<void>()
      const f = yield* fixture(() => SUMMARY, Deferred.await(gate))
      yield* f.afterStep(9_000)
      const done = f.pending()
      process.env.ORCHESTRA_DISABLE_AUTOCOMPACT = "1"
      yield* Deferred.succeed(gate, undefined)
      expect(yield* done).toBe(false)
      expect(f.session.failures).toBe(0)
      expect((yield* f.history).map((message) => message.type)).toEqual(["user", "user"])
    })))

  test("runs once per Session at a time", () =>
    it(
      Effect.gen(function* () {
        const gate = yield* Deferred.make<void>()
        const f = yield* fixture(() => SUMMARY, Deferred.await(gate))
        yield* f.afterStep(9_000)
        const done = f.pending()
        yield* f.afterStep(9_000)
        yield* Deferred.succeed(gate, undefined)
        expect(yield* done).toBe(true)
        expect(f.client.requests).toHaveLength(1)
      }),
    ))

  test("drops a summary whose Session changed while it ran", () =>
    it(
      Effect.gen(function* () {
        const gate = yield* Deferred.make<void>()
        const f = yield* fixture(() => SUMMARY, Deferred.await(gate))
        yield* f.afterStep(9_000)
        const done = f.pending()
        expect(f.session.running).toBeDefined()
        yield* f.prompt("msg_three", "THREE")
        yield* Deferred.succeed(gate, undefined)
        expect(yield* done).toBe(false)
        expect(f.client.requests).toHaveLength(1)
        expect((yield* f.history).map((message) => message.type)).toEqual(["user", "user", "user"])
        expect(f.session.failures).toBe(0)
      }),
    ))

  test("stops after three consecutive failures", () =>
    it(
      Effect.gen(function* () {
        const f = yield* fixture(() => undefined)
        for (const attempt of [1, 2, 3]) {
          yield* f.afterStep(9_000)
          expect(yield* f.pending()).toBe(false)
          expect(f.session.failures).toBe(attempt)
        }
        yield* f.afterStep(9_000)
        expect(f.session.running).toBeUndefined()
        expect(f.client.requests).toHaveLength(3)
      }),
    ))
})

describe("ContinuityStrategy compaction", () => {
  test("a requested compaction summarizes before the next turn", () =>
    it(
      Effect.gen(function* () {
        const f = yield* fixture(() => SUMMARY)
        f.session.requested = true
        expect(yield* f.compaction.compactIfNeeded(yield* f.input())).toBe(true)
        expect(f.session.requested).toBe(false)
        expect(yield* f.history).toMatchObject([{ type: "compaction", reason: "manual", summary: SUMMARY }])
      }),
    ))

  test("a failed summary after an overflow falls back to masking", () =>
    it(
      Effect.gen(function* () {
        const f = yield* fixture(() => undefined)
        const messages = [1, 2, 3].flatMap((index) => step(index, "bash", `OUT${index} ${"x".repeat(800)}`))
        expect(yield* f.compaction.compactAfterOverflow(yield* f.input(messages))).toBe(true)
        expect([...f.session.masks.keys()]).toEqual(["call_1", "call_2"])
        expect((yield* f.history).map((message) => message.type)).toEqual(["user", "user"])
      }),
    ))
})
