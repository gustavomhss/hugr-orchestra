import { expect } from "bun:test"
import { and, eq, sql } from "drizzle-orm"
import { Cause, DateTime, Effect, Schema } from "effect"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { EventTable } from "@orchestra/core/event/sql"
import { ModelV2 } from "@orchestra/core/model"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { ProviderV2 } from "@orchestra/core/provider"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionWorkingMemoryHost } from "@orchestra/core/session"
import { SessionWorkingMemory } from "@orchestra/schema/session-working-memory"
import { SessionEvent } from "@orchestra/core/session/event"
import { SessionHistory } from "../src/session/history"
import { WorkingMemoryView } from "../src/session/working-memory-view"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionProjector } from "@orchestra/core/session/projector"
import { SessionSchema } from "@orchestra/core/session/schema"
import { TaskTool } from "@orchestra/core/tool/task"
import { SessionContextEpochTable, SessionMessageTable, SessionTable } from "@orchestra/core/session/sql"
import { SessionExecutionAttemptTable, SessionExecutionToolTable } from "../src/session/recovery.sql"
import { testEffect } from "./lib/effect"

const layer = AppNodeBuilder.build(LayerNode.group([Database.node, EventV2.node, SessionProjector.node]),
  [[Database.node, Database.layerFromPath(":memory:")]])
const it = testEffect(layer)
const sessionID = SessionSchema.ID.make("ses_wm_owner")
const otherID = SessionSchema.ID.make("ses_wm_other")
const childID = SessionSchema.ID.make("ses_wm_child")
const messageID = SessionMessage.ID.make("msg_wm_owner")
const timestamp = DateTime.makeUnsafe(10)
const model = { id: ModelV2.ID.make("model"), providerID: ProviderV2.ID.make("provider") }
const limits = { rows: 128, bytes: 256 * 1024 }
const seed = Effect.gen(function* () {
  const database = yield* Database.Service
  const { db } = database
  const events = yield* EventV2.Service
  yield* db.insert(ProjectTable).values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] }).run()
  yield* db.insert(SessionTable).values([
    { id: sessionID, agent: "backend" }, { id: otherID, agent: "backend" }, { id: childID, parent_id: sessionID, agent: "reviewer" },
  ].map((row) => ({ ...row, project_id: Project.ID.global, slug: row.id, directory: "/project", title: "memory", version: "test" }))).run()
  yield* db.insert(SessionContextEpochTable).values([sessionID, otherID, childID].map((id) => ({
    session_id: id, baseline: "", baseline_seq: 0, snapshot: {},
  }))).run()
  const prompt = (id: SessionSchema.ID, message: SessionMessage.ID, text: string) => Effect.gen(function* () {
    const input = { sessionID: id, messageID: message, timestamp, prompt: { text }, delivery: "steer" as const }
    yield* events.publish(SessionEvent.PromptAdmitted, input)
    yield* events.publish(SessionEvent.Prompted, input)
  })
  yield* prompt(sessionID, messageID, "Keep scope 🧪")
  return { database, db, events, prompt }
})
type Fixture = Effect.Success<typeof seed>
const prepare = (f: Fixture, target = sessionID, selected?: string) => Effect.gen(function* () {
  const capture = yield* SessionWorkingMemoryHost.scope(f.db, target, selected)
  const range = { after: capture.anchor.kind === "bound" ? capture.anchor.pointer.cutSeq : null, through: capture.current.seq, limits }
  const rows = yield* SessionWorkingMemoryHost.range(f.db, target, range)
  const last = rows.at(-1)!
  const digest = "a".repeat(64)
  const owner = { alias: "u1", sessionID: target, messageID: capture.current.id, seq: capture.current.seq,
    kind: capture.current.kind, status: "closed", hash: digest, custodyDigest: digest } as const
  // The checkpoint is shape-only synthetic data. These tests exercise custody, not domain approval or model context.
  const input = {
    capture, fresh: { range, rows }, retained: { locators: [], limits, rows: [] }, owners: [], tools: [], delegations: [],
    checkpoint: { scope: capture.scope, artifact: {
      version: 1, sessionID: target, inputID: owner.messageID, ownerKind: capture.current.kind, owner,
      boundary: { messageID: last.id, seq: last.seq },
      coverage: { algorithm: "sha256-chain-v1", count: rows.length, digest, aliasHighWater: { u: 1, a: 0, t: 0 } },
      next: 1, items: [], now: { doing: "Storage fixture", next: "Verify custody", src: [owner] },
      protectedIDs: [], inventory: [], retired: [], proofRefs: [], seal: digest,
    } }, render: "Storage fixture only", reason: "manual",
  } as const satisfies SessionWorkingMemoryHost.CommitInput
  return input
})
const bind = (f: Fixture, target = sessionID, selected?: string) => Effect.gen(function* () {
  const input = yield* prepare(f, target, selected)
  const result = yield* SessionWorkingMemoryHost.commit(f.database, f.events, input)
  expect(result.anchor.kind).toBe("bound")
  if (result.anchor.kind !== "bound") return yield* Effect.die("Expected physical bound marker")
  return { input, result, bound: result.anchor }
})
// Physical fixture rows intentionally bypass a new event (negative fork/legacy sequences).
const copiedRow = (f: Fixture, id: SessionMessage.ID, sid: SessionSchema.ID, seq: number, type: "system" | "user", text: string) =>
  f.db.run(sql`insert into session_message(id,session_id,type,seq,time_created,time_updated,data)
    values (${id},${sid},${type},${seq},1,1,${JSON.stringify({ text, time: { created: 1 } })})`)
const memoryRows = (f: Fixture) => f.db.select().from(SessionMessageTable).where(eq(SessionMessageTable.session_id, sessionID)).all()
const markerEvents = (f: Fixture) => f.db.select().from(EventTable).where(eq(EventTable.type, "session.next.compaction.ended.2")).all()

it.effect("returns complete signed sparse ranges and refuses excess UTF-8, rows, foreign/missing locators", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const copied = SessionMessage.ID.make("msg_wm_negative")
    yield* copiedRow(f, copied, sessionID, -3, "system", "copied 🧪")
    const gapped = yield* SessionWorkingMemoryHost.range(f.db, sessionID, { after: null, through: 1, limits })
    expect(gapped.map((row) => [row.id, row.seq])).toEqual([[copied, -3], [messageID, 1]])
    const raw = yield* f.db.get<{ data: string }>(sql`select data from session_message where id = ${copied}`)
    expect<string | undefined>(gapped[0].data).toBe(raw?.data)
    const slice = yield* SessionWorkingMemoryHost.range(f.db, sessionID, { after: -3, through: 1, limits })
    expect(slice).toEqual([gapped[1]])
    const locator = { id: copied, seq: -3 }
    expect(yield* SessionWorkingMemoryHost.retained(f.db, sessionID, [locator, locator], limits)).toEqual([gapped[0]])
    const total = [gapped[0].id, gapped[0].sessionID, gapped[0].type, gapped[0].data].reduce((sum, value) =>
      sum + Buffer.byteLength(value, "utf8"), 0)
    expect((yield* Effect.flip(SessionWorkingMemoryHost.retained(f.db, sessionID, [locator], { rows: 1, bytes: total - 1 }))).reason).toBe("limit-exceeded")
    expect(yield* SessionWorkingMemoryHost.retained(f.db, sessionID, [locator], { rows: 1, bytes: total })).toEqual([gapped[0]])
    expect((yield* Effect.flip(SessionWorkingMemoryHost.range(f.db, sessionID, { after: null, through: 1, limits: { rows: 1, bytes: limits.bytes } }))).reason).toBe("limit-exceeded")
    expect((yield* Effect.flip(SessionWorkingMemoryHost.retained(f.db, otherID, [locator], limits))).reason).toBe("missing-row")
    expect((yield* Effect.flip(SessionWorkingMemoryHost.retained(f.db, sessionID, [{ ...locator, seq: -2 }], limits))).reason).toBe("missing-row")
    expect((yield* Effect.flip(SessionWorkingMemoryHost.retained(f.db, sessionID, [locator, { ...locator, seq: -2 }], limits))).reason).toBe("invalid-request")
  }),
)

it.effect("binds exactly one physical typed event and row, advances current input without clearing the old pointer", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const { result, bound } = yield* bind(f)
    expect(yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).toEqual(result)
    const events = yield* markerEvents(f)
    expect(events).toHaveLength(1)
    expect<string>(events[0].id).toBe(bound.eventID)
    expect(events[0].seq).toBe(bound.row.seq)
    expect(events[0].data.workingMemory).toEqual(Schema.encodeSync(SessionWorkingMemory.Checkpoint)(bound.checkpoint))
    yield* f.events.publish(SessionEvent.Synthetic, { sessionID, messageID: SessionMessage.ID.make("msg_wm_append"), timestamp, text: "ordinary append" })
    expect(yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).toEqual(result)
    yield* f.prompt(sessionID, SessionMessage.ID.make("msg_wm_next"), "New input")
    const advanced = yield* SessionWorkingMemoryHost.scope(f.db, sessionID)
    expect(advanced.current.id).toBe("msg_wm_next")
    expect(advanced.anchor).toEqual(bound)
    expect(advanced.revision).toBeGreaterThan(result.revision)
  }),
)

it.effect("scope ABA and physical covered row or event changes invalidate local custody", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const first = yield* bind(f)
    yield* f.db.update(SessionTable).set({ agent: "reviewer" }).where(eq(SessionTable.id, sessionID)).run()
    yield* f.db.update(SessionTable).set({ agent: "backend" }).where(eq(SessionTable.id, sessionID)).run()
    const invalid = yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)
    expect(invalid.anchor.kind).toBe("inactive")
    expect(invalid.revision).toBeGreaterThan(first.result.revision)
    expect((yield* Effect.flip(SessionWorkingMemoryHost.commit(f.database, f.events, first.input))).reason).toBe("stale-capture")
    // A real old-owner event alteration must invalidate a rebound checkpoint even when its projection stays unchanged.
    yield* f.prompt(sessionID, SessionMessage.ID.make("msg_wm_owner2"), "New owner")
    const second = yield* bind(f)
    yield* f.db.run(sql`update event set seal_hash = ${"f".repeat(64)} where aggregate_id = ${sessionID} and seq = 0`)
    expect((yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).anchor.kind).toBe("inactive")
    expect((yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).revision).toBeGreaterThan(second.result.revision)
    yield* f.prompt(sessionID, SessionMessage.ID.make("msg_wm_owner3"), "Third owner")
    yield* bind(f)
    yield* f.db.run(sql`update session_message set data = json_set(data, '$.text', 'changed') where id = ${messageID}`)
    expect((yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).anchor.kind).toBe("inactive")
  }),
)

it.effect("does not bind local-only or ordinary replayed v2 rows and never elevates them as plain summaries", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const input = yield* prepare(f)
    const messageID = SessionMessage.ID.make("msg_wm_unbound")
    const payload = { sessionID, messageID, timestamp, reason: "manual" as const, text: input.render, recent: "", workingMemory: input.checkpoint }
    const before = yield* memoryRows(f)
    const fence = yield* SessionWorkingMemoryHost.fence(f.db, sessionID)
    const live: string[] = []
    const unsubscribe = yield* f.events.listen((event) => Effect.sync(() => { live.push(event.type) }))
    yield* Effect.addFinalizer(() => unsubscribe)
    const exit = yield* f.events.publish(SessionEvent.Compaction.EndedV2, payload, { persist: false }).pipe(Effect.exit)
    expect(exit._tag).toBe("Failure")
    if (exit._tag === "Failure") expect(Cause.pretty(exit.cause)).toContain("Typed working memory requires a durable compaction event")
    expect(yield* markerEvents(f)).toEqual([])
    expect(yield* memoryRows(f)).toEqual(before)
    expect(yield* SessionWorkingMemoryHost.fence(f.db, sessionID)).toEqual(fence)
    expect(live).toEqual([])
    // Existing v1 local-only behavior is unchanged and remains the explicit negative plain compatibility case.
    const legacy = SessionMessage.ID.make("msg_wm_local_plain")
    yield* f.events.publish(SessionEvent.Compaction.Ended, { sessionID, messageID: legacy, timestamp, reason: "manual", text: "Old plain", recent: "" }, { persist: false })
    expect((yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).anchor).toEqual({ kind: "legacy", messageID: legacy, seq: -1 })
    yield* f.db.delete(SessionMessageTable).where(eq(SessionMessageTable.id, legacy)).run()
    yield* f.events.replay({ id: EventV2.ID.make("evt_wm_replayed"), aggregateID: sessionID, seq: 2,
      type: "session.next.compaction.ended.2", data: Schema.encodeSync(SessionEvent.Compaction.EndedV2.data)(payload) })
    expect(yield* markerEvents(f)).toHaveLength(1)
    expect((yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).anchor.kind).toBe("inactive")
  }),
)

it.effect("late physical mismatch rolls back event, projection, revision and notification atomically", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const input = yield* prepare(f)
    const before = yield* memoryRows(f)
    const anchor = yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)
    const published: string[] = []
    const unsubscribe = yield* f.events.listen((event) => Effect.sync(() => { published.push(event.type) }))
    yield* Effect.addFinalizer(() => unsubscribe)
    // The normal projector runs first. A second real projector causes an exact late mismatch.
    yield* f.events.project(SessionEvent.Compaction.EndedV2, (event) =>
      f.db.run(sql`update session_message set data = json_set(data, '$.summary', 'wrong') where id = ${event.data.messageID}`).pipe(Effect.orDie, Effect.asVoid))
    expect((yield* Effect.flip(SessionWorkingMemoryHost.commit(f.database, f.events, input))).reason).toBe("invalid-anchor")
    expect(yield* markerEvents(f)).toEqual([])
    expect(yield* memoryRows(f)).toEqual(before)
    expect(yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).toEqual(anchor)
    expect(published).toEqual([])
  }),
)

const called = (f: Fixture, sid: SessionSchema.ID, assistantID: SessionMessage.ID, callID: string, name: string, input: Record<string, unknown>) =>
  Effect.gen(function* () {
    const base = { sessionID: sid, assistantMessageID: assistantID, callID, timestamp }
    yield* f.events.publish(SessionEvent.Step.Started, { sessionID: sid, assistantMessageID: assistantID, timestamp, agent: "backend", model })
    yield* f.events.publish(SessionEvent.Tool.Input.Started, { ...base, name })
    yield* f.events.publish(SessionEvent.Tool.Input.Ended, { ...base, text: JSON.stringify(input) })
    yield* f.events.publish(SessionEvent.Tool.Called, { ...base, tool: name, input, provider: { executed: false } })
    const attempt = "attempt_" + callID
    yield* f.db.insert(SessionExecutionAttemptTable).values({ id: attempt, session_id: sid, phase: "dispatching",
      step: 1, terminal: false, started_at: 10 }).run()
    yield* f.db.insert(SessionExecutionToolTable).values({ attempt_id: attempt, call_id: callID, name, executor: "orchestra",
      assistant_message_id: assistantID }).run()
    return { base, attempt }
  })

it.effect("delegation requires the actual parent Task identity, native call and journal without returning parent prompt bytes", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const assistant = SessionMessage.ID.make("msg_wm_parent")
    const callID = "call_task"
    const parent = yield* called(f, sessionID, assistant, callID, "task", { description: "Review", prompt: "PARENT_PRIVATE_BYTES", subagent_type: "reviewer" })
    yield* f.events.publish(SessionEvent.Tool.Progress, { ...parent.base,
      structured: { sessionId: childID, parentSessionId: sessionID, agentId: "reviewer" }, content: [] })
    const id = TaskTool.taskPromptID({ sessionID, assistantMessageID: assistant, toolCallID: callID }, childID)
    // Positive child-specific proof cannot scan or require all unrelated parent Task journals to resolve.
    const unrelated = Array.from({ length: 257 }, (_, index) => ({
      attempt_id: parent.attempt, call_id: "unrelated_" + index, name: "task", executor: "orchestra" as const,
      assistant_message_id: index === 0 ? null : SessionMessage.ID.make("msg_unrelated_" + index),
    }))
    for (let index = 0; index < unrelated.length; index += 64)
      yield* f.db.insert(SessionExecutionToolTable).values(unrelated.slice(index, index + 64)).run()
    yield* f.prompt(childID, id, "Approved child request")
    const owned = yield* SessionWorkingMemoryHost.ownerReceipt(f.db, childID, id)
    expect(owned.kind).toBe("delegator")
    expect(owned.parent?.journal.callID).toBe(callID)
    expect(JSON.stringify(owned)).not.toContain("PARENT_PRIVATE_BYTES")
    yield* f.db.insert(SessionExecutionAttemptTable).values({ id: "attempt_parent_conflict", session_id: sessionID,
      phase: "settled", step: 2, terminal: false, started_at: 10 }).run()
    yield* f.db.insert(SessionExecutionToolTable).values({ attempt_id: "attempt_parent_conflict", call_id: callID,
      name: "read", executor: "provider", assistant_message_id: assistant, outcome: "failed", source: "operator" }).run()
    expect((yield* Effect.flip(SessionWorkingMemoryHost.ownerReceipt(f.db, childID, id))).reason).toBe("invalid-owner")
    yield* f.db.delete(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.id, "attempt_parent_conflict")).run()
    const bound = yield* bind(f, childID)
    yield* f.db.update(SessionExecutionToolTable).set({ executor: "provider" }).where(and(eq(SessionExecutionToolTable.attempt_id, parent.attempt), eq(SessionExecutionToolTable.call_id, callID))).run()
    const invalid = yield* SessionWorkingMemoryHost.anchor(f.db, childID)
    expect(invalid.anchor.kind).toBe("inactive")
    expect(invalid.revision).toBeGreaterThan(bound.result.revision)
    expect((yield* Effect.flip(SessionWorkingMemoryHost.ownerReceipt(f.db, childID, id))).reason).toBe("invalid-owner")
    yield* f.prompt(childID, SessionMessage.ID.make("msg_wm_ambiguous"), "Unbound child input")
    expect((yield* Effect.flip(SessionWorkingMemoryHost.ownerReceipt(f.db, childID, SessionMessage.ID.make("msg_wm_ambiguous")))).reason).toBe("invalid-owner")
  }),
)

it.effect("settled native tool receipt binds call, assistant, typed state and actual journal", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const assistant = SessionMessage.ID.make("msg_wm_tool")
    const completed = yield* called(f, sessionID, assistant, "call_read", "read", { filePath: "/project/file" })
    yield* f.events.publish(SessionEvent.Tool.Success, { ...completed.base, structured: {}, content: [{ type: "text", text: "observed" }],
      provider: { executed: false } })
    yield* f.db.update(SessionExecutionToolTable).set({ outcome: "succeeded", source: "runtime" })
      .where(eq(SessionExecutionToolTable.attempt_id, completed.attempt)).run()
    const receipt = yield* SessionWorkingMemoryHost.toolReceipt(f.db, sessionID, assistant, "call_read", "read")
    expect(receipt.call.state.status).toBe("completed")
    expect(receipt.journal.outcome).toBe("succeeded")
    yield* f.db.insert(SessionExecutionAttemptTable).values({ id: "attempt_tool_conflict", session_id: sessionID,
      phase: "settled", step: 2, terminal: false, started_at: 10 }).run()
    yield* f.db.insert(SessionExecutionToolTable).values({ attempt_id: "attempt_tool_conflict", call_id: "call_read",
      name: "wrong", executor: "provider", assistant_message_id: assistant, outcome: "failed", source: "operator" }).run()
    expect((yield* Effect.flip(SessionWorkingMemoryHost.toolReceipt(f.db, sessionID, assistant, "call_read", "read"))).reason).toBe("invalid-tool")
    yield* f.db.delete(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.id, "attempt_tool_conflict")).run()
    expect(yield* SessionWorkingMemoryHost.toolReceipt(f.db, sessionID, assistant, "call_read", "read")).toEqual(receipt)
    expect((yield* Effect.flip(SessionWorkingMemoryHost.toolReceipt(f.db, otherID, assistant, "call_read", "read"))).reason).toBe("missing-row")
    yield* f.db.update(SessionExecutionToolTable).set({ source: "operator" }).where(eq(SessionExecutionToolTable.attempt_id, completed.attempt)).run()
    expect((yield* Effect.flip(SessionWorkingMemoryHost.toolReceipt(f.db, sessionID, assistant, "call_read", "read"))).reason).toBe("invalid-tool")
  }),
)

it.effect("revision saturation refuses rather than wrapping or rebinding", () =>
  Effect.gen(function* () {
    const f = yield* seed
    yield* bind(f)
    yield* f.db.run(sql`update session set wm_revision = ${Number.MAX_SAFE_INTEGER - 1} where id = ${sessionID}`)
    yield* f.db.update(SessionTable).set({ agent: "reviewer" }).where(eq(SessionTable.id, sessionID)).run()
    yield* f.db.update(SessionTable).set({ agent: "backend" }).where(eq(SessionTable.id, sessionID)).run()
    expect((yield* Effect.flip(SessionWorkingMemoryHost.anchor(f.db, sessionID))).reason).toBe("saturated")
    expect(yield* f.db.get(sql`select wm_revision as revision, wm_event_id as eventID from session where id = ${sessionID}`))
      .toEqual({ revision: Number.MAX_SAFE_INTEGER, eventID: null })
  }),
)

it.effect("native copied negative history is never the new direct owner; unresolved parent progress blocks a fork claim", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const copied = SessionMessage.ID.make("msg_wm_copied_user")
    yield* copiedRow(f, copied, childID, -2, "user", "copied old owner")
    expect((yield* Effect.flip(SessionWorkingMemoryHost.ownerReceipt(f.db, childID, copied))).reason).toBe("invalid-owner")
    yield* f.db.update(SessionTable).set({ agent: null }).where(eq(SessionTable.id, childID)).run()
    // Native generated ID cannot collide with TaskTool's 64-hex SHA identity. Unrelated
    // parent journal rows, even unresolved, cannot require an all-parent absence scan.
    yield* f.db.insert(SessionExecutionAttemptTable).values({ id: "attempt_fork_unrelated", session_id: sessionID,
      phase: "settled", step: 1, terminal: false, started_at: 10 }).run()
    const unrelated = Array.from({ length: 257 }, (_, index) => ({ attempt_id: "attempt_fork_unrelated",
      call_id: "fork_unrelated_" + index, name: "task", executor: "orchestra" as const, assistant_message_id: null }))
    for (let index = 0; index < unrelated.length; index += 64)
      yield* f.db.insert(SessionExecutionToolTable).values(unrelated.slice(index,index+64)).run()
    const ambiguous = SessionMessage.ID.make("msg_" + "f".repeat(64))
    yield* f.prompt(childID, ambiguous, "Unproved SHA-shaped prompt")
    expect((yield* Effect.flip(SessionWorkingMemoryHost.ownerReceipt(f.db, childID, ambiguous))).reason).toBe("invalid-owner")
    const current = SessionMessage.ID.create()
    yield* f.prompt(childID, current, "New direct owner request")
    expect((yield* SessionWorkingMemoryHost.ownerReceipt(f.db, childID, current)).kind).toBe("human")
    expect<string>((yield* SessionWorkingMemoryHost.scope(f.db, childID, "reviewer")).scope.agentID).toBe("reviewer")
    const bound = yield* bind(f, childID, "reviewer")
    expect(bound.bound.checkpoint.artifact.owner.messageID).toBe(current)
    yield* f.db.update(SessionTable).set({ agent: "reviewer" }).where(eq(SessionTable.id, childID)).run()
    // A child progress claim without a native parent call/journal cannot support either a positive or negative owner classification.
    yield* f.events.publish(SessionEvent.Tool.Progress, { sessionID, assistantMessageID: SessionMessage.ID.make("msg_wm_missing_parent"),
      callID: "call_unresolved", timestamp, structured: { sessionId: childID, parentSessionId: sessionID, agentId: "reviewer" }, content: [] })
    expect((yield* Effect.flip(SessionWorkingMemoryHost.ownerReceipt(f.db, childID, current))).reason).toBe("invalid-owner")
  }),
)

it.effect("a bounded source mutation within publication aborts even without an existing pointer or revision hit", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const old = SessionMessage.ID.make("msg_wm_source")
    yield* copiedRow(f, old, sessionID, -2, "system", "first")
    const input = yield* prepare(f)
    const before = yield* memoryRows(f)
    const local = yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)
    yield* f.events.project(SessionEvent.Compaction.EndedV2, () =>
      f.db.run(sql`update session_message set data = json_set(data, '$.text', 'other') where id = ${old}`).pipe(Effect.orDie, Effect.asVoid))
    const outcome = yield* Effect.result(SessionWorkingMemoryHost.commit(f.database, f.events, input))
    expect(outcome._tag).toBe("Failure")
    if (outcome._tag === "Failure") expect(outcome.failure.reason).toBe("stale-capture")
    expect(yield* memoryRows(f)).toEqual(before)
    expect(yield* markerEvents(f)).toEqual([])
    expect(yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).toEqual(local)
  }),
)

it.effect("pending steer and synthesized historical admission cannot acquire owner custody", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const input = yield* prepare(f)
    yield* f.events.publish(SessionEvent.PromptAdmitted, { sessionID, messageID: SessionMessage.ID.make("msg_wm_pending"),
      timestamp, prompt: { text: "pending steer" }, delivery: "steer" })
    expect((yield* SessionWorkingMemoryHost.scope(f.db, sessionID)).pendingSteer).toBe(true)
    expect((yield* Effect.flip(SessionWorkingMemoryHost.commit(f.database, f.events, input))).reason).toBe("stale-capture")
    const pending = yield* prepare(f)
    expect((yield* Effect.flip(SessionWorkingMemoryHost.commit(f.database, f.events, pending))).reason).toBe("stale-capture")
    expect(yield* markerEvents(f)).toEqual([])
    const historical = SessionMessage.ID.make("msg_wm_historical")
    yield* f.events.publish(SessionEvent.Prompted, { sessionID: otherID, messageID: historical, timestamp, prompt: { text: "legacy without admission" }, delivery: "steer" })
    expect((yield* Effect.flip(SessionWorkingMemoryHost.ownerReceipt(f.db, otherID, historical))).reason).toBe("invalid-owner")
  }),
)

it.effect("grant and PR-stage ABA invalidates custody even if the final metadata matches the original", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const metadata = { scope: { scope: { skills: { entry: "review", allow: [] }, tools: ["read"],
      budgets: { loads: 1, toolCalls: 1 }, quickPR: { entryTools: 1 } }, prStage: "entry",
      loads: 0, toolCalls: 0, held: [], deviations: [] } }
    yield* f.db.update(SessionTable).set({ metadata }).where(eq(SessionTable.id, sessionID)).run()
    const before = yield* bind(f)
    yield* f.db.run(sql`update session set metadata = json_set(metadata,'$.scope.prStage','finish') where id = ${sessionID}`)
    yield* f.db.run(sql`update session set metadata = json_set(metadata,'$.scope.prStage','entry') where id = ${sessionID}`)
    const after = yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)
    expect(after.anchor.kind).toBe("inactive")
    expect(after.revision).toBeGreaterThan(before.result.revision)
  }),
)

it.effect("physical v2 provenance prevents a projected wrapper deletion from becoming legacy", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const { bound } = yield* bind(f)
    yield* f.db.run(sql`update session_message set data = json_remove(data, '$.workingMemory') where id = ${bound.row.id}`)
    expect((yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).anchor.kind).toBe("inactive")
    yield* f.db.run(sql`delete from event where id = ${bound.eventID}`)
    expect((yield* Effect.flip(SessionWorkingMemoryHost.anchor(f.db, sessionID))).reason).toBe("invalid-anchor")
  }),
)

it.effect("recognizes exact durable v1 compatibility, but refuses mismatched marker projection", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const marker = SessionMessage.ID.make("msg_wm_legacy")
    yield* f.events.publish(SessionEvent.Compaction.Ended, { sessionID, messageID: marker, timestamp,
      reason: "manual", text: "Old summary", recent: "Old recent" })
    expect((yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).anchor).toEqual({ kind: "legacy", messageID: marker, seq: 2 })
    expect(yield* WorkingMemoryView.classify(f.db, sessionID)).toEqual({ kind: "legacy", messageID: marker, seq: 2 })
    expect((yield* SessionHistory.entriesForRunner(f.db, sessionID, 0)).map((entry) => entry.message))
      .toMatchObject([{ type: "compaction", id: marker, summary: "Old summary", recent: "Old recent" }])
    yield* f.db.run(sql`update session_message set data = json_set(data, '$.summary', 'Wrong') where id = ${marker}`)
    expect((yield* Effect.flip(SessionWorkingMemoryHost.anchor(f.db, sessionID))).reason).toBe("invalid-anchor")
    const negative = SessionMessage.ID.make("msg_wm_legacy_negative")
    yield* f.db.run(sql`insert into session_message(id,session_id,type,seq,time_created,time_updated,data)
      values (${negative},${otherID},'compaction',-2,1,1,${JSON.stringify({ summary: "Old copied summary", recent: "", reason: "manual", time: { created: 1 } })})`)
    expect((yield* SessionWorkingMemoryHost.anchor(f.db, otherID)).anchor).toEqual({ kind: "legacy", messageID: negative, seq: -2 })
    expect(yield* WorkingMemoryView.classify(f.db, otherID)).toEqual({ kind: "legacy", messageID: negative, seq: -2 })
  }),
)

it.effect("null persisted agent requires the native resolved seat, and archive/route/epoch changes invalidate custody", () =>
  Effect.gen(function* () {
    const f = yield* seed
    yield* f.db.update(SessionTable).set({ agent: null }).where(eq(SessionTable.id, sessionID)).run()
    expect((yield* SessionWorkingMemoryHost.ownerReceipt(f.db, sessionID, messageID)).kind).toBe("human")
    expect((yield* Effect.flip(SessionWorkingMemoryHost.scope(f.db, sessionID))).reason).toBe("invalid-scope")
    expect<string>((yield* SessionWorkingMemoryHost.scope(f.db, sessionID, "reviewer")).scope.agentID).toBe("reviewer")
    const chosen = yield* bind(f, sessionID, "reviewer")
    expect<string>(chosen.bound.checkpoint.scope.agentID).toBe("reviewer")
    yield* f.db.update(SessionTable).set({ agent: "backend" }).where(eq(SessionTable.id, sessionID)).run()
    expect((yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).anchor.kind).toBe("inactive")
    yield* f.prompt(sessionID, SessionMessage.ID.make("msg_wm_explicit_route"), "New selected seat")
    expect((yield* Effect.flip(SessionWorkingMemoryHost.scope(f.db, sessionID, "reviewer"))).reason).toBe("invalid-scope")
    const active = yield* bind(f)
    expect(yield* SessionWorkingMemoryHost.fence(f.db, sessionID)).toEqual({ revision: active.result.revision, pointer: active.bound.pointer })
    yield* f.db.update(SessionTable).set({ subagent_models: JSON.stringify({ mode: "allowlist", models: [] }) }).where(eq(SessionTable.id, sessionID)).run()
    expect((yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).anchor.kind).toBe("inactive")
    const routed = yield* SessionWorkingMemoryHost.scope(f.db, sessionID)
    expect(routed.placement.subagentModels).toBe('{"mode":"allowlist","models":[]}')
    yield* f.prompt(sessionID, SessionMessage.ID.make("msg_wm_route2"), "New direct owner")
    const beforeSnapshot = yield* bind(f)
    yield* f.db.run(sql`update session_context_epoch set snapshot = ' { } ' where session_id = ${sessionID}`)
    const afterSnapshot = yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)
    expect(afterSnapshot.anchor).toEqual(beforeSnapshot.bound)
    expect(afterSnapshot.revision).toBeGreaterThan(beforeSnapshot.result.revision)
    yield* f.db.run(sql`update session_context_epoch set baseline = 'Changed baseline' where session_id = ${sessionID}`)
    expect((yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).anchor.kind).toBe("inactive")
    yield* f.prompt(sessionID, SessionMessage.ID.make("msg_wm_route3"), "New owner")
    yield* bind(f)
    yield* f.db.update(SessionTable).set({ time_archived: 100 }).where(eq(SessionTable.id, sessionID)).run()
    expect((yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).anchor.kind).toBe("inactive")
    expect((yield* Effect.flip(SessionWorkingMemoryHost.scope(f.db, sessionID))).reason).toBe("invalid-scope")
  }),
)

it.effect("covered historical input mutation clears custody; pending pre-cut queue promotion beyond the cut only increments revision", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const pending = SessionMessage.ID.make("msg_wm_pending_queue")
    const queued = { sessionID, messageID: pending, timestamp, delivery: "queue" as const, prompt: { text: "Queued" } }
    yield* f.events.publish(SessionEvent.PromptAdmitted, queued)
    yield* f.prompt(sessionID, SessionMessage.ID.make("msg_wm_new_bound_owner"), "New owner before queue")
    const bound = yield* bind(f)
    yield* f.events.publish(SessionEvent.Prompted, queued)
    const moved = yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)
    expect(moved.anchor).toEqual(bound.bound)
    expect(moved.revision).toBeGreaterThan(bound.result.revision)
    yield* f.db.run(sql`update session_input set prompt = json_set(prompt, '$.text', 'Changed old input') where id = ${messageID}`)
    expect((yield* SessionWorkingMemoryHost.anchor(f.db, sessionID)).anchor.kind).toBe("inactive")
  }),
)

it.effect("INTEGER-affinity oversized scalars cannot escape raw-read caps or masquerade as a legal sequence", () =>
  Effect.gen(function* () {
    const f = yield* seed
    // Larger than all fixture read limits, but represented as SQLite TEXT in INTEGER-affinity columns.
    const huge = "x".repeat(1024 * 1024)
    const negative = SessionMessage.ID.make("msg_wm_scalar")
    yield* copiedRow(f, negative, sessionID, -2, "system", "bounded")
    expect((yield* SessionWorkingMemoryHost.range(f.db, sessionID, { after: null, through: 0, limits })).map((row) => row.seq)).toEqual([-2])
    for (const invalid of [{ value: huge, kind: "text" }, { value: 0.5, kind: "real" },
      { value: new Uint8Array([0, 1, 2]), kind: "blob" }]) {
      yield* f.db.run(sql`update session_message set seq = ${invalid.value} where id = ${negative}`)
      expect(yield* f.db.get(sql`select typeof(seq) as kind from session_message where id = ${negative}`)).toEqual({ kind: invalid.kind })
      expect((yield* Effect.flip(SessionWorkingMemoryHost.range(f.db, sessionID, { after: null, through: 1, limits }))).reason).toBe("invalid-row")
      expect((yield* Effect.flip(SessionWorkingMemoryHost.retained(f.db, sessionID, [{ id: negative, seq: -2 }], limits))).reason).toBe("invalid-row")
    }
    yield* f.db.run(sql`update session_message set seq = -2 where id = ${negative}`)
    const zero = SessionMessage.ID.make("msg_wm_zero")
    yield* copiedRow(f, zero, sessionID, 0, "system", "safe zero")
    expect((yield* SessionWorkingMemoryHost.range(f.db, sessionID, { after: null, through: 0, limits })).map((row) => row.seq)).toEqual([-2,0])
    yield* f.db.run(sql`delete from session_message where id in (${negative}, ${zero})`)
    yield* f.db.run(sql`update session_input set admitted_seq = ${huge} where id = ${messageID}`)
    expect((yield* Effect.flip(SessionWorkingMemoryHost.ownerReceipt(f.db, sessionID, messageID))).reason).toBe("invalid-owner")
    yield* f.db.run(sql`update session_input set admitted_seq = 0 where id = ${messageID}`)
    yield* f.db.run(sql`update session_context_epoch set baseline_seq = ${huge} where session_id = ${sessionID}`)
    expect((yield* Effect.flip(SessionWorkingMemoryHost.scope(f.db, sessionID))).reason).toBe("invalid-scope")
    yield* f.db.run(sql`update session_context_epoch set baseline_seq = 0 where session_id = ${sessionID}`)
    const active = yield* bind(f)
    yield* f.db.run(sql`update event set seq = ${huge} where id = ${active.bound.eventID}`)
    expect((yield* Effect.flip(SessionWorkingMemoryHost.anchor(f.db, sessionID))).reason).toBe("invalid-anchor")
    yield* f.db.run(sql`update session set wm_revision = ${huge} where id = ${sessionID}`)
    expect((yield* Effect.flip(SessionWorkingMemoryHost.fence(f.db, sessionID))).reason).toBe("saturated")
  }),
)

it.effect("a caught nested transaction refusal never leaves a marker, revision or notification committed", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const input = yield* prepare(f)
    const before = yield* memoryRows(f)
    const fence = yield* SessionWorkingMemoryHost.fence(f.db, sessionID)
    const live: string[] = []
    const unsubscribe = yield* f.events.listen((event) => Effect.sync(() => { live.push(event.type) }))
    yield* Effect.addFinalizer(() => unsubscribe)
    yield* f.events.transact(Effect.gen(function* () {
      // Outer caller deliberately catches the inner failure and succeeds.
      expect((yield* Effect.flip(SessionWorkingMemoryHost.commit(f.database, f.events, input))).reason).toBe("unbound-transaction")
    }))
    expect(yield* memoryRows(f)).toEqual(before)
    expect(yield* markerEvents(f)).toEqual([])
    expect(yield* SessionWorkingMemoryHost.fence(f.db, sessionID)).toEqual(fence)
    expect(live).toEqual([])
  }),
)

it.effect("old owner sources require their own exact admitted/promoted receipt, even when the physical row is retained", () =>
  Effect.gen(function* () {
    const f = yield* seed
    yield* f.prompt(sessionID, SessionMessage.ID.make("msg_wm_current_owner"), "Current")
    const input = yield* prepare(f)
    const old = yield* SessionWorkingMemoryHost.ownerReceipt(f.db, sessionID, messageID)
    const artifact = input.checkpoint.artifact
    const ref = { ...artifact.owner, alias: "u2", messageID: old.id, seq: old.seq }
    const checkpoint = { ...input.checkpoint, artifact: { ...artifact, now: { ...artifact.now, src: [artifact.owner, ref] } } }
    expect((yield* Effect.flip(SessionWorkingMemoryHost.commit(f.database, f.events, { ...input, checkpoint }))).reason).toBe("invalid-checkpoint")
    expect((yield* SessionWorkingMemoryHost.commit(f.database, f.events, { ...input, checkpoint, owners: [old] })).anchor.kind).toBe("bound")
  }),
)

it.effect("tool and answer references require exact native question settlement; missing or wrong part is refused", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const assistant = SessionMessage.ID.make("msg_wm_question")
    const question = yield* called(f, sessionID, assistant, "call_question", "question", {
      questions: [{ question: "Keep?", header: "Choice", options: [{ label: "Yes", description: "Keep it" }] }],
    })
    yield* f.events.publish(SessionEvent.Tool.Success, { ...question.base, structured: { answers: [["Yes"]] },
      content: [{ type: "text", text: "Display text is not proof" }], provider: { executed: false } })
    yield* f.db.update(SessionExecutionToolTable).set({ outcome: "succeeded", source: "runtime" })
      .where(eq(SessionExecutionToolTable.attempt_id, question.attempt)).run()
    const receipt = yield* SessionWorkingMemoryHost.toolReceipt(f.db, sessionID, assistant, "call_question", "question")
    expect(receipt.answer?.answers).toEqual([["Yes"]])
    yield* f.prompt(sessionID, SessionMessage.ID.make("msg_wm_post_question"), "Next")
    const input = yield* prepare(f)
    const artifact = input.checkpoint.artifact
    const tool = { ...artifact.owner, alias: "t1", messageID: assistant, partID: receipt.call.id, seq: receipt.row.seq,
      kind: "tool", status: "completed" } as const
    const answer = { ...tool, alias: "u2", kind: "answer", status: "closed" } as const
    const checkpoint = { ...input.checkpoint, artifact: { ...artifact, proofRefs: [tool, answer] } }
    expect((yield* Effect.flip(SessionWorkingMemoryHost.commit(f.database, f.events, { ...input, checkpoint }))).reason).toBe("invalid-checkpoint")
    const wrong = { ...checkpoint, artifact: { ...checkpoint.artifact, proofRefs: [tool, { ...answer, partID: "wrong" }] } }
    expect((yield* Effect.flip(SessionWorkingMemoryHost.commit(f.database, f.events, { ...input, checkpoint: wrong, tools: [receipt] }))).reason).toBe("invalid-checkpoint")
    expect((yield* SessionWorkingMemoryHost.commit(f.database, f.events, { ...input, checkpoint, tools: [receipt] })).anchor.kind).toBe("bound")
  }),
)

for (const mutation of ["project", "delete"] as const) {
  it.effect("parent session " + mutation + " invalidates the actual bound child's custody", () =>
    Effect.gen(function* () {
      const f = yield* seed
      const assistant = SessionMessage.ID.make("msg_wm_parent_change")
      const callID = "call_parent_change"
      const parent = yield* called(f, sessionID, assistant, callID, "task", { description: "Review", prompt: "Private", subagent_type: "reviewer" })
      yield* f.events.publish(SessionEvent.Tool.Progress, { ...parent.base,
        structured: { sessionId: childID, parentSessionId: sessionID, agentId: "reviewer" }, content: [] })
      const id = TaskTool.taskPromptID({ sessionID, assistantMessageID: assistant, toolCallID: callID }, childID)
      yield* f.prompt(childID, id, "Child owner")
      const bound = yield* bind(f, childID)
      if (mutation === "project") {
        const projectID = Project.ID.make("project_wm_other")
        yield* f.db.insert(ProjectTable).values({ id: projectID, worktree: AbsolutePath.make("/other"), sandboxes: [] }).run()
        yield* f.db.update(SessionTable).set({ project_id: projectID }).where(eq(SessionTable.id, sessionID)).run()
      } else yield* f.db.delete(SessionTable).where(eq(SessionTable.id, sessionID)).run()
      const after = yield* SessionWorkingMemoryHost.anchor(f.db, childID)
      expect(after.anchor.kind).toBe("inactive")
      expect(after.revision).toBeGreaterThan(bound.result.revision)
      expect((yield* Effect.flip(SessionWorkingMemoryHost.ownerReceipt(f.db, childID, id))).reason).toBe("invalid-owner")
    }),
  )
}

for (const mutation of ["insert", "update", "delete"] as const) {
  it.effect("bound child fence invalidates on exact journal " + mutation + " even with conflicting names", () =>
    Effect.gen(function* () {
      const f = yield* seed
      const assistant = SessionMessage.ID.make("msg_wm_journal_parent")
      const callID = "call_journal_parent"
      const parent = yield* called(f, sessionID, assistant, callID, "task", { description: "Review", prompt: "Private", subagent_type: "reviewer" })
      yield* f.events.publish(SessionEvent.Tool.Progress, { ...parent.base,
        structured: { sessionId: childID, parentSessionId: sessionID, agentId: "reviewer" }, content: [] })
      const id = TaskTool.taskPromptID({ sessionID, assistantMessageID: assistant, toolCallID: callID }, childID)
      yield* f.prompt(childID, id, "Actual Task prompt")
      if (mutation !== "delete") {
        yield* f.db.insert(SessionExecutionAttemptTable).values({ id: "attempt_conflict_after_bind", session_id: sessionID,
          phase: "settled", step: 2, terminal: false, started_at: 10 }).run()
        if (mutation === "update") yield* f.db.insert(SessionExecutionToolTable).values({
          attempt_id: "attempt_conflict_after_bind", call_id: "unrelated", name: "read", executor: "provider",
          assistant_message_id: assistant, outcome: "failed", source: "operator",
        }).run()
      }
      expect((yield* SessionWorkingMemoryHost.ownerReceipt(f.db, childID, id)).kind).toBe("delegator")
      const bound = yield* bind(f, childID)
      expect(yield* SessionWorkingMemoryHost.fence(f.db, childID)).toEqual({ revision: bound.result.revision, pointer: bound.bound.pointer })
      if (mutation === "insert") yield* f.db.insert(SessionExecutionToolTable).values({
        attempt_id: "attempt_conflict_after_bind", call_id: callID, name: "read", executor: "provider",
        assistant_message_id: assistant, outcome: "failed", source: "operator",
      }).run()
      else if (mutation === "update") yield* f.db.update(SessionExecutionToolTable).set({ call_id: callID })
        .where(eq(SessionExecutionToolTable.attempt_id, "attempt_conflict_after_bind")).run()
      else yield* f.db.delete(SessionExecutionToolTable).where(eq(SessionExecutionToolTable.attempt_id, parent.attempt)).run()
      const fence = yield* SessionWorkingMemoryHost.fence(f.db, childID)
      expect(fence.pointer).toBeUndefined()
      expect(fence.revision).toBeGreaterThan(bound.result.revision)
      expect((yield* SessionWorkingMemoryHost.anchor(f.db, childID)).anchor.kind).toBe("inactive")
      expect((yield* Effect.flip(SessionWorkingMemoryHost.ownerReceipt(f.db, childID, id))).reason).toBe("invalid-owner")
    }),
  )
}

for (const variant of ["choices", "questions", "blank"] as const) {
  it.effect("question " + variant + " remain settled tool evidence but cannot acquire owner-answer authority", () =>
    Effect.gen(function* () {
      const f = yield* seed
      const assistant = SessionMessage.ID.make("msg_wm_multiple_question")
      const prompt = { question: "Choose", header: "Choice", multiple: true,
        options: [{ label: "A", description: "First" }, { label: "B", description: "Second" }] }
      const questions = variant === "questions" ? [prompt, { ...prompt, question: "Choose again" }] : [prompt]
      const answers = variant === "questions" ? [["A"],["B"]] : variant === "choices" ? [["A","B"]] : [[" "]]
      const question = yield* called(f, sessionID, assistant, "call_multi", "question", { questions })
      yield* f.events.publish(SessionEvent.Tool.Success, { ...question.base, structured: { answers },
        content: [{ type: "text", text: "actual output" }], provider: { executed: false } })
      yield* f.db.update(SessionExecutionToolTable).set({ outcome: "succeeded", source: "runtime" })
        .where(eq(SessionExecutionToolTable.attempt_id, question.attempt)).run()
      const receipt = yield* SessionWorkingMemoryHost.toolReceipt(f.db, sessionID, assistant, "call_multi", "question")
      expect(receipt.call.state.status).toBe("completed")
      expect(receipt.answer).toBeUndefined()
      yield* f.prompt(sessionID, SessionMessage.ID.make("msg_wm_after_multi"), "Next")
      const input = yield* prepare(f)
      const artifact = input.checkpoint.artifact
      const tool = { ...artifact.owner, alias: "t1", messageID: assistant, partID: receipt.call.id, seq: receipt.row.seq,
        kind: "tool", status: "completed" } as const
      const answer = { ...tool, alias: "u2", kind: "answer", status: "closed" } as const
      const checkpoint = { ...input.checkpoint, artifact: { ...artifact, proofRefs: [tool, answer] } }
      expect((yield* Effect.flip(SessionWorkingMemoryHost.commit(f.database, f.events, { ...input, checkpoint, tools: [receipt] }))).reason).toBe("invalid-checkpoint")
      const onlyTool = { ...checkpoint, artifact: { ...checkpoint.artifact, proofRefs: [tool] } }
      expect((yield* SessionWorkingMemoryHost.commit(f.database, f.events, { ...input, checkpoint: onlyTool, tools: [receipt] })).anchor.kind).toBe("bound")
    }),
  )
}


it.effect("assistant evidence requires actual nonempty text; hidden reasoning is never citable", () =>
  Effect.gen(function* () {
    const f = yield* seed
    const onlyReasoning = SessionMessage.ID.make("msg_wm_reasoning_only")
    const visible = SessionMessage.ID.make("msg_wm_visible")
    const finish = { sessionID, timestamp, finish: "stop", cost: 0,
      tokens: { input: 1, output: 1, reasoning: 1, cache: { read: 0, write: 0 } } }
    for (const assistantMessageID of [onlyReasoning, visible]) {
      yield* f.events.publish(SessionEvent.Step.Started, { sessionID, timestamp, assistantMessageID, agent: "backend", model })
      yield* f.events.publish(SessionEvent.Reasoning.Started, { sessionID, timestamp, assistantMessageID, reasoningID: "hidden" })
      yield* f.events.publish(SessionEvent.Reasoning.Ended, { sessionID, timestamp, assistantMessageID, reasoningID: "hidden", text: "private analysis" })
      if (assistantMessageID === visible) {
        yield* f.events.publish(SessionEvent.Text.Started, { sessionID, timestamp, assistantMessageID, textID: "visible" })
        yield* f.events.publish(SessionEvent.Text.Ended, { sessionID, timestamp, assistantMessageID, textID: "visible", text: "Visible response" })
      }
      yield* f.events.publish(SessionEvent.Step.Ended, { ...finish, assistantMessageID })
    }
    yield* f.prompt(sessionID, SessionMessage.ID.make("msg_wm_after_text"), "Next")
    const input = yield* prepare(f)
    const artifact = input.checkpoint.artifact
    const ref = (id: string, partID?: string) => ({ alias: "a1",
      custodyDigest: artifact.owner.custodyDigest, sessionID: artifact.owner.sessionID, messageID: id,
      ...(partID === undefined ? {} : { partID }), seq: input.fresh.rows.find((row) => row.id === id)!.seq,
      kind: "assistant" as const, status: "closed" as const, hash: artifact.owner.hash } satisfies SessionWorkingMemory.SourceRef)
    const checkpoint = (source: ReturnType<typeof ref>) => ({ ...input.checkpoint, artifact: { ...artifact, proofRefs: [source] } })
    const decode = Schema.decodeUnknownSync(SessionWorkingMemory.Checkpoint)
    // The negative aggregate and part references reach the actual physical
    // locator guard, rather than being rejected first by wire optionalKey.
    for (const source of [ref(onlyReasoning), ref(onlyReasoning,"hidden"), ref(visible,"hidden")]) {
      const candidate = checkpoint(source)
      expect(() => decode(candidate)).not.toThrow()
      expect((yield* Effect.flip(SessionWorkingMemoryHost.commit(f.database, f.events, { ...input, checkpoint: candidate }))).reason).toBe("invalid-checkpoint")
    }
    const positive = { ...input.checkpoint, artifact: { ...artifact,
      proofRefs: [ref(visible,"visible"), { ...ref(visible), alias: "a2" }] } }
    expect(() => decode(positive)).not.toThrow()
    expect((yield* SessionWorkingMemoryHost.commit(f.database, f.events, { ...input, checkpoint: positive })).anchor.kind).toBe("bound")
  }),
)
