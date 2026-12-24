import { expect } from "bun:test"
import { eq, sql } from "drizzle-orm"
import { DateTime, Effect } from "effect"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { ModelV2 } from "@orchestra/core/model"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { ProviderV2 } from "@orchestra/core/provider"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionEvent } from "@orchestra/core/session/event"
import { SessionHistory } from "@orchestra/core/session/history"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionProjector } from "@orchestra/core/session/projector"
import { SessionSchema } from "@orchestra/core/session/schema"
import { SessionMessageTable, SessionTable } from "@orchestra/core/session/sql"
import { ContextBudget } from "../src/session/context-budget"
import { testEffect } from "./lib/effect"

const it = testEffect(AppNodeBuilder.build(LayerNode.group([Database.node, EventV2.node, SessionProjector.node])))
const id = (value: string) => SessionMessage.ID.make("msg_budget_ledger_" + value)
const sessionID = SessionSchema.ID.make("ses_budget_ledger")
const otherID = SessionSchema.ID.make("ses_budget_other")
const model = { id: ModelV2.ID.make("model"), providerID: ProviderV2.ID.make("provider") }
const timestamp = DateTime.makeUnsafe(1)
const tokens = { input: 100, output: 200, reasoning: 15, cache: { read: 40, write: 5 } }

const fixture = Effect.gen(function* () {
  const { db } = yield* Database.Service
  const events = yield* EventV2.Service
  yield* db.insert(ProjectTable).values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] })
    .onConflictDoNothing().run()
  yield* db.insert(SessionTable).values([sessionID, otherID].map((id) => ({
    id, project_id: Project.ID.global, slug: id, directory: "/project", title: "ledger", version: "test",
  }))).run()
  const prompt = (label: string, text: string, target = sessionID) =>
    events.publish(SessionEvent.Prompted, {
      sessionID: target, messageID: id(label), timestamp, delivery: "steer",
      prompt: { text, files: [{ uri: "file:///project/private-evidence.txt", mime: "text/plain" }] },
    })
  const begin = (label: string, agent = "backend", target = sessionID) =>
    events.publish(SessionEvent.Step.Started, { sessionID: target, assistantMessageID: id(label), agent, model, timestamp })
  const finish = (label: string, usageKnown?: boolean, count = tokens, target = sessionID) =>
    events.publish(SessionEvent.Step.Ended, {
      sessionID: target, assistantMessageID: id(label), timestamp, finish: "tool-calls", cost: 0, tokens: count,
      ...(usageKnown === undefined ? {} : { usageKnown }),
    })
  const step = (label: string, usageKnown?: boolean, count = tokens, target = sessionID, agent = "backend") =>
    begin(label, agent, target).pipe(Effect.andThen(finish(label, usageKnown, count, target)))
  const window = () => SessionHistory.loadForRunner(db, sessionID, 0)
  const ledger = (through?: number) => SessionHistory.currentInputBudget(db, sessionID, through)
  return { db, events, prompt, begin, finish, step, window, ledger }
})

it.effect("preserves the exact current input budget across a real projected checkpoint and resets for the next user", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    expect(yield* f.ledger()).toBeUndefined()
    yield* f.prompt("previous", "previous unrelated goal")
    yield* f.step("previous_work", true, { ...tokens, input: 5000 })
    const text = "Auditar cache_write e leitura_persistida"
    yield* f.prompt("current", text)
    const count = { ...tokens, input: 4100 }
    yield* f.step("known", true, count)
    yield* f.step("unknown", false, { ...tokens, output: 9999 })
    // A historical complete normalized settlement without a usageKnown flag.
    yield* f.step("legacy", undefined, count)
    // Counts belong to the request, not to the current seat alone.
    yield* f.step("other_seat", true, count, sessionID, "maestro")
    yield* f.begin("failed")
    yield* f.events.publish(SessionEvent.Step.Failed, {
      sessionID, assistantMessageID: id("failed"), timestamp, error: { type: "unknown", message: "failed before usage" },
    })
    yield* f.prompt("other_owner", "unrelated session", otherID)
    yield* f.step("other_session", true, { ...tokens, input: 9999 }, otherID)
    const full = yield* f.window()
    const original = ContextBudget.plan(full, 3)
    expect(original.spent).toBe(13080)
    expect(original.unknownTurns).toBe(2)
    expect(original.terms.has("cache_write")).toBe(true)
    const stats = SessionHistory.runnerCacheStats(f.db)
    const before = yield* f.ledger()
    expect(before).toEqual({ text, spent: 13080, unknownTurns: 2 })
    expect(SessionHistory.runnerCacheStats(f.db)).toEqual(stats)
    yield* f.events.publish(SessionEvent.Compaction.Started, {
      sessionID, messageID: id("checkpoint"), timestamp, reason: "manual",
    })
    yield* f.events.publish(SessionEvent.Compaction.Ended, {
      sessionID, messageID: id("checkpoint"), timestamp, reason: "manual", text: "summary", recent: "checkpoint",
    })
    const compacted = yield* SessionHistory.entriesForRunner(f.db, sessionID, 0)
    expect(compacted.map((entry) => entry.message.type)).toEqual(["compaction"])
    const checkpointSeq = compacted.at(-1)?.seq
    expect(checkpointSeq).toBeDefined()
    const ledger = yield* f.ledger(checkpointSeq)
    expect(ledger).toEqual(before)
    const plan = ContextBudget.plan(compacted.map((entry) => entry.message), 3, undefined, ledger)
    expect(plan.start).toBe(-1)
    expect(plan.spent).toBe(original.spent)
    expect(plan.unknownTurns).toBe(original.unknownTurns)
    expect(plan.terms).toEqual(original.terms)
    expect(plan.target).toBe(original.target)
    expect(ContextBudget.plan(compacted.map((entry) => entry.message), 3).target).toBeGreaterThan(plan.target)
    yield* f.step("after_checkpoint", true, count)
    const later = yield* f.window()
    expect(later.map((message) => message.type)).toEqual(["compaction", "assistant"])
    const laterLedger = yield* f.ledger()
    expect(laterLedger).toEqual({ text, spent: 17440, unknownTurns: 2 })
    expect(ContextBudget.plan(later, 3, undefined, laterLedger).spent).toBe(17440)
    // No transcript mutation or synthetic user insertion is needed.
    expect((yield* f.window()).map((message) => message.type)).toEqual(["compaction", "assistant"])
    yield* f.prompt("next_owner", "next request")
    expect(yield* f.ledger()).toEqual({ text: "next request", spent: 0, unknownTurns: 0 })
    // The runner may still hold an earlier window while a new steer is being
    // projected. Its ledger is bounded by that window, never by the new owner.
    expect(yield* f.ledger(checkpointSeq)).toEqual(before)
    yield* f.step("next_work", true)
    expect(yield* f.ledger()).toEqual({ text: "next request", spent: 360, unknownTurns: 0 })
  }),
)

it.effect("makes invalid scalar usage and arithmetic overflow explicit unknowns without discarding valid spend", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    yield* f.prompt("owner", "")
    yield* f.step("good", true)
    yield* f.step("invalid", false)
    yield* f.step("legacy", undefined)
    yield* f.step("overflow", true)
    expect(yield* f.ledger()).toEqual({ text: "", spent: 1080, unknownTurns: 1 })
    // All rows are now durably projected. The projector decodes its latest
    // assistant before starting a turn, so do not publish events after corrupting
    // this isolated fixture. The narrow accounting read is the subject here.
    yield* f.db.run(sql`UPDATE session_message SET data = json_set(data, '$.usageKnown', json('true'),
      '$.tokens.input', json('{"opaque":"not a token count"}')) WHERE id = ${id("invalid")}`)
    yield* f.db.run(sql`UPDATE session_message SET data = json_set(data, '$.tokens.output', -1) WHERE id = ${id("legacy")}`)
    yield* f.db.run(sql`UPDATE session_message SET data = json_set(data, '$.tokens.input', ${Number.MAX_SAFE_INTEGER}) WHERE id = ${id("overflow")}`)
    const ledger = yield* f.ledger()
    expect(ledger).toEqual({ text: "", spent: 360, unknownTurns: 3 })
    // The old worker must not need to re-decode corrupted payloads to read advisory accounting.
    expect(SessionHistory.runnerCacheStats(f.db).decodedRows).toBe(0)
    expect(yield* f.db.select({ id: SessionMessageTable.id }).from(SessionMessageTable)
      .where(eq(SessionMessageTable.session_id, sessionID)).all()).toHaveLength(5)
  }),
)

it.effect("a measurement failure is nonblocking and a session without a user has no ledger", () =>
  Effect.gen(function* () {
    const f = yield* fixture
    yield* f.begin("ownerless")
    expect(yield* f.ledger()).toBeUndefined()
    yield* f.prompt("valid_owner", "continue")
    yield* f.step("good", true)
    expect(yield* f.ledger()).toEqual({ text: "continue", spent: 360, unknownTurns: 0 })
    // Invalid JSON makes SQLite's scalar extraction fail. No repair, overwrite,
    // or row materialization is attempted by currentInputBudget.
    yield* f.db.run(sql`UPDATE session_message SET data = 'invalid JSON' WHERE id = ${id("good")}`)
    expect(yield* f.ledger()).toBeUndefined()
  }),
)
