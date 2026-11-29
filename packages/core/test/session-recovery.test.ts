import { expect } from "bun:test"
import { Effect, Exit } from "effect"
import { eq } from "drizzle-orm"
import { LLMEvent } from "@orchestra/llm"
import { Database } from "../src/database/database"
import { EventV2 } from "../src/event"
import { AgentV2 } from "../src/agent"
import { ModelV2 } from "../src/model"
import { ProviderV2 } from "../src/provider"
import { SessionInput } from "../src/session/input"
import { SessionMessage } from "../src/session/message"
import { Prompt } from "../src/session/prompt"
import { SessionRecovery } from "../src/session/recovery"
import { SessionRecoveryControl } from "../src/session/recovery-control"
import { SessionInputTable } from "../src/session/sql"
import { createLLMEventPublisher } from "../src/session/runner/publish-llm-event"
import { createJournalPublisher } from "../src/session/runner/journal-publisher"
import { continueAfterCompaction, continueAfterOverflowCompaction } from "../src/session/runner/turn-transition"
import { layer, seed, sessionID } from "./fixture/session-recovery"
import { testEffect } from "./lib/effect"

const it = testEffect(layer())
const prompt = (id: string, resume: boolean) => Effect.gen(function* () {
  const database = yield* Database.Service
  const events = yield* EventV2.Service
  return yield* SessionInput.admit(database.db, events, { id: SessionMessage.ID.make(id), sessionID,
    prompt: Prompt.make({ text: id }), delivery: "steer" }, undefined, resume)
})

it.effect("wake intent commits with admission while admit-only prompts and promoted exact retries do not recover", () => Effect.gen(function* () {
  yield* seed
  const database = yield* Database.Service
  const events = yield* EventV2.Service
  yield* prompt("msg_admit_only", false)
  expect(yield* SessionRecovery.recover(database.db)).toEqual([])
  yield* prompt("msg_requested", true)
  expect((yield* SessionRecovery.recover(database.db)).map(String)).toEqual([String(sessionID)])
  yield* SessionInput.promoteSteers(database.db, events, sessionID, 999)
  yield* prompt("msg_requested", true)
  expect(yield* SessionRecovery.recover(database.db)).toEqual([])
}))

it.effect("admission rollback cannot leave a recovery wake for an input that did not commit", () => Effect.gen(function* () {
  yield* seed
  const database = yield* Database.Service
  const events = yield* EventV2.Service
  const result = yield* events.transact(prompt("msg_rollback", true).pipe(Effect.andThen(Effect.die("rollback")))).pipe(Effect.exit)
  expect(Exit.isFailure(result)).toBe(true)
  expect(yield* SessionInput.find(database.db, SessionMessage.ID.make("msg_rollback"))).toBeUndefined()
  expect(yield* SessionRecovery.recover(database.db)).toEqual([])
}))

it.effect("a prepared promoted attempt recovers from history without duplicating its prompt or losing its reset step", () => Effect.gen(function* () {
  yield* seed
  const database = yield* Database.Service
  const events = yield* EventV2.Service
  yield* prompt("msg_prepared", true)
  const attempt = yield* SessionRecovery.begin(database.db, sessionID, 7)
  yield* events.transact(SessionInput.promoteSteers(database.db, events, sessionID, 999).pipe(
    Effect.andThen(SessionRecovery.step(database.db, attempt, 1))))
  expect((yield* SessionRecovery.recover(database.db)).map(String)).toEqual([String(sessionID)])
  expect(yield* SessionRecovery.continuation(database.db, sessionID)).toEqual({ step: 1, terminal: false })
  expect((yield* SessionInput.find(database.db, SessionMessage.ID.make("msg_prepared")))?.promotedSeq).toBeDefined()
}))

it.effect("a lost provider response is held even when every observed tool has a recorded receipt", () => Effect.gen(function* () {
  yield* seed
  const database = yield* Database.Service
  const attempt = yield* SessionRecovery.begin(database.db, sessionID, 3)
  yield* SessionRecovery.dispatch(database.db, attempt)
  yield* SessionRecovery.tool(database.db, attempt, { callID: "effect", name: "write", executor: "host" })
  yield* SessionRecovery.settleTool(database.db, attempt, "effect", "succeeded")
  expect(yield* SessionRecovery.recover(database.db)).toEqual([])
  expect(yield* SessionRecovery.status(database.db, sessionID)).toMatchObject({ state: "held",
    attempt: { reason: "provider-outcome-unknown", tools: [{ callID: "effect", outcome: "succeeded", source: "runtime" }] } })
  expect(yield* SessionRecovery.begin(database.db, sessionID, 1).pipe(Effect.flip)).toBeInstanceOf(SessionRecovery.RequiredError)
}))

it.effect("genuine tool publication and settlement commit together; cleanup failure leaves uncertainty", () => Effect.gen(function* () {
  yield* seed
  const database = yield* Database.Service
  const events = yield* EventV2.Service
  const attempt = yield* SessionRecovery.begin(database.db, sessionID, 1)
  yield* SessionRecovery.dispatch(database.db, attempt)
  const publisher = createLLMEventPublisher(events, { sessionID, agent: AgentV2.defaultID,
    model: { id: ModelV2.ID.make("test"), providerID: ProviderV2.ID.make("test") } })
  const journal = createJournalPublisher({ db: database.db, events, attempt, publisher, hosted: false, snapshotReady: Effect.succeed(undefined) })
  yield* journal.publish(LLMEvent.toolCall({ id: "known", name: "write", input: {} }))
  yield* journal.publish(LLMEvent.toolResult({ id: "known", name: "write", result: { type: "text", value: "ok" } }))
  yield* journal.publish(LLMEvent.toolCall({ id: "unknown", name: "write", input: {} }))
  yield* publisher.failUnsettledTools("Tool execution interrupted")
  expect(yield* SessionRecovery.finish(database.db, attempt, Exit.succeed({ type: "provider-turn", step: 1, needsContinuation: true }))).toBe(true)
  expect((yield* SessionRecovery.status(database.db, sessionID)).attempt?.tools).toMatchObject([
    { callID: "known", outcome: "succeeded", source: "runtime" }, { callID: "unknown", outcome: "unknown" },
  ])
}))

it.effect("settled continuation survives a crash boundary while a caught failure has no automatic retry", () => Effect.gen(function* () {
  yield* seed
  const database = yield* Database.Service
  const attempt = yield* SessionRecovery.begin(database.db, sessionID, 9)
  yield* SessionRecovery.dispatch(database.db, attempt)
  yield* SessionRecovery.finish(database.db, attempt, Exit.succeed({ type: "provider-turn", step: 9, needsContinuation: true }))
  expect((yield* SessionRecovery.recover(database.db)).map(String)).toEqual([String(sessionID)])
  expect(yield* SessionRecovery.continuation(database.db, sessionID)).toEqual({ step: 10, terminal: false })
  const next = yield* SessionRecovery.begin(database.db, sessionID, 10)
  yield* SessionRecovery.finish(database.db, next, Exit.fail("provider unavailable"))
  expect(yield* SessionRecovery.recover(database.db)).toEqual([])
}))

it.effect("stale, malformed and incomplete reviews cannot release a hold; stop preserves unknown evidence and inbox", () => Effect.gen(function* () {
  yield* seed
  const database = yield* Database.Service
  const control = yield* SessionRecoveryControl.Service
  const attempt = yield* SessionRecovery.begin(database.db, sessionID, 1)
  yield* SessionRecovery.dispatch(database.db, attempt)
  yield* SessionRecovery.tool(database.db, attempt, { callID: "unknown", name: "write", executor: "host" })
  yield* SessionRecovery.recover(database.db)
  yield* prompt("msg_pending_during_hold", true)
  for (const review of [
    { attemptID: "stale", action: "stop" as const, note: "Inspected", tools: [] },
    { attemptID: attempt.id, action: "stop" as const, note: " ", tools: [] },
    { attemptID: attempt.id, action: "stop" as const, note: "Inspected", tools: [] },
  ]) {
    expect(yield* control.reconcile(sessionID, review).pipe(Effect.flip)).toBeInstanceOf(SessionRecoveryControl.ConflictError)
    expect((yield* control.get(sessionID)).state).toBe("held")
  }
  const result = yield* control.reconcile(sessionID, { attemptID: attempt.id, action: "stop", note: "Cannot verify the external effect",
    tools: [{ callID: "unknown", outcome: "unknown", evidence: "External system is unavailable" }] })
  expect(result).toMatchObject({ state: "idle", wakePending: false, review: { phase: "resolved", resolution: "stop",
    tools: [{ outcome: "unknown", source: "operator", evidence: "External system is unavailable" }] } })
  const pending = yield* database.db.select().from(SessionInputTable).where(eq(SessionInputTable.id, SessionMessage.ID.make("msg_pending_during_hold"))).get()
  expect(pending?.promoted_seq).toBeNull()
  expect(yield* SessionRecovery.recover(database.db)).toEqual([])
}))

it.effect("compaction transitions preserve a reviewed summary's terminal authority across restart", () => Effect.gen(function* () {
  yield* seed
  const database = yield* Database.Service
  const control = yield* SessionRecoveryControl.Service
  const interrupted = yield* SessionRecovery.begin(database.db, sessionID, 4)
  yield* SessionRecovery.dispatch(database.db, interrupted)
  yield* SessionRecovery.recover(database.db)
  yield* prompt("msg_summary_inbox", false)
  yield* control.reconcile(sessionID, { attemptID: interrupted.id, action: "summarize", note: "Only summarize the uncertain outcome", tools: [] })
  for (const transition of [continueAfterCompaction(1), continueAfterOverflowCompaction(1)]) {
    const summary = yield* SessionRecovery.begin(database.db, sessionID, 1)
    expect(summary.terminal).toBe(true)
    yield* SessionRecovery.dispatch(database.db, summary)
    yield* SessionRecovery.finish(database.db, summary, Exit.die(transition))
    expect((yield* SessionRecovery.recover(database.db)).map(String)).toEqual([String(sessionID)])
    expect(yield* SessionRecovery.continuation(database.db, sessionID)).toEqual({ step: 1, terminal: true })
  }
  const final = yield* SessionRecovery.begin(database.db, sessionID, 1)
  expect(final.terminal).toBe(true)
  yield* SessionRecovery.finish(database.db, final, Exit.succeed({ type: "provider-turn", step: 1, needsContinuation: true }))
  expect(yield* SessionRecovery.continuation(database.db, sessionID)).toBeUndefined()
  expect((yield* SessionInput.find(database.db, SessionMessage.ID.make("msg_summary_inbox")))?.promotedSeq).toBeUndefined()
}))
