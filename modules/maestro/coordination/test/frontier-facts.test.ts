import { expect, test } from "bun:test"
import { eq } from "drizzle-orm"
import { DateTime, Effect, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { ProjectTable } from "@orchestra/core/project/sql"
import { SessionInput, SessionSchema } from "@orchestra/core/session"
import { SessionEvent } from "@orchestra/core/session/event"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionContextEpochTable, SessionMessageTable, SessionTable } from "@orchestra/core/session/sql"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { MaestroFrontierFacts } from "../src/v2/governance/frontier"
import { MaestroAdmissionTools } from "../src/v2/tools/admission"
import { MaestroReviewRecords } from "../src/v2/tools/review-records"
import { field, requireBindings, requireRecordID, validationChecks, workCard } from "./fixture/lucy-governed-data"
import { host, model, time } from "./fixture/lucy-governed-host"
import { directory, projectID } from "./fixture/lucy-governed-repository"

const table = EventV2.EventTable
const sessionID = SessionSchema.ID.make("ses_frontier_canonical")
const ownerID = SessionMessage.ID.make("msg_frontier_owner")
const callingID = SessionMessage.ID.make("msg_frontier_calling")
const assessment = {
  kind: "work", goal: "CSV export", known: [{ text: "Private owner text", source: "stakeholder" }],
  proposals: [], unknowns: [], uncertainty: "low", activeWorkEffect: "none", reason: "Clear request",
}
const planInput = {
  admissionMessageID: ownerID, methodVersion: "plan-v1", goal: field("Private plan title"),
  acceptance: [field("A CSV downloads")], scope: [field("backend")], units: ["packages/alpha/shared"],
  constraints: [], reviewRequirement: field("cold review"), assumptions: [], risks: [],
}

test("closed facts come from the genuine native governed producers, never their text, revision guesses or competing records", () =>
  Effect.runPromise(Effect.gen(function* () {
    const database = yield* Database.Service
    const db = database.db
    const events = yield* EventV2.Service
    const registry = yield* ToolRegistry.Service
    // The actual MaestroToolsV2 Location registration, not merely a matching
    // name, supplies the host-only Frontier producer marker.
    const names = ["maestro_record_admission", "maestro_record_plan_revision", "maestro_record_validation"] as const
    const identities = names.map((name) => registry.currentFrontierRegistration?.(name))
    for (const [index, name] of names.entries()) {
      expect(identities[index]).toBeDefined()
      expect(identities[index]).toBe(registry.currentRegistrationIdentity(name))
    }
    expect(new Set(identities).size).toBe(names.length)
    let executed = false
    yield* Effect.scoped(Effect.gen(function* () {
      yield* registry.register({
        maestro_record_admission: Tool.make({
          description: "Unmarked same-name test replacement", input: Schema.Struct({}), output: Schema.String,
          execute: () => Effect.sync(() => { executed = true; return "unmarked" }),
        }),
      })
      expect(registry.currentRegistrationIdentity(names[0])).not.toBe(identities[0])
      expect(registry.currentFrontierRegistration?.(names[0])).toBeUndefined()
      expect(registry.currentFrontierRegistration?.(names[1])).toBe(identities[1])
      expect(registry.currentFrontierRegistration?.(names[2])).toBe(identities[2])
    }))
    expect(registry.currentFrontierRegistration?.(names[0])).toBe(identities[0])
    expect(executed).toBe(false)
    yield* db.insert(ProjectTable).values({ id: projectID, worktree: directory, sandboxes: [] }).onConflictDoNothing().run().pipe(Effect.orDie)
    yield* db.insert(SessionTable).values({
      id: sessionID, project_id: projectID, directory, slug: "frontier", title: "frontier", version: "test", agent: AgentV2.defaultID,
    }).run().pipe(Effect.orDie)
    // This fixture drives the actual canonical tool leaves via ToolRegistry.
    // It publishes a real direct input, with the same projections as the
    // runner (the specialized registry fixture has no SessionProjector node).
    const promote = (id: SessionMessage.ID, text: string) => Effect.gen(function* () {
      const timestamp = time.created
      const event = yield* events.publish(SessionEvent.Prompted, {
        sessionID, messageID: id, timestamp, prompt: { text }, delivery: "steer",
      })
      if (event.durable === undefined) return yield* Effect.die("prompt was not durable")
      const seq = event.durable.seq
      yield* SessionInput.projectPrompted(db, {
        sessionID, id, prompt: { text }, delivery: "steer", timeCreated: timestamp, promotedSeq: seq,
      })
      const message = SessionMessage.User.make({ id, type: "user", text, time })
      const { id: _, type, ...data } = Schema.encodeSync(SessionMessage.Message)(message)
      yield* db.insert(SessionMessageTable).values({ id, session_id: sessionID, type, seq, data,
        time_created: DateTime.toEpochMillis(timestamp) }).onConflictDoNothing().run().pipe(Effect.orDie)
      return seq
    })
    const inputSeq = yield* promote(ownerID, "Ship the CSV export")
    const started = yield* events.publish(SessionEvent.Step.Started, {
      sessionID, assistantMessageID: callingID, timestamp: time.created, agent: AgentV2.defaultID, model,
    })
    if (!started.durable) return yield* Effect.die("assistant was not durable")
    const assistant = SessionMessage.Assistant.make({ id: callingID, type: "assistant", agent: AgentV2.defaultID, model, content: [], time })
    const { id: _, type, ...assistantData } = Schema.encodeSync(SessionMessage.Message)(assistant)
    yield* db.insert(SessionMessageTable).values({ id: callingID, session_id: sessionID, type, seq: started.durable.seq,
      data: assistantData, time_created: DateTime.toEpochMillis(time.created) }).onConflictDoNothing().run().pipe(Effect.orDie)
    yield* db.insert(SessionContextEpochTable).values({ session_id: sessionID, baseline: "", baseline_seq: inputSeq, snapshot: {} })
      .onConflictDoNothing().run().pipe(Effect.orDie)
    const provider = MaestroFrontierFacts.make({ db, location: { directory, project: { id: projectID, directory } } })
    const cut: Parameters<typeof provider>[0]["cut"] = { sessionID, inputID: ownerID, inputSeq, epochSeq: inputSeq, agentID: AgentV2.defaultID,
      projectID, directory, attemptID: "fixture-real-call-cut" }
    const get = (delta: Partial<typeof cut> = {}, through?: number) => Effect.gen(function* () {
      return yield* provider({ cut: { ...cut, ...delta }, through: through ?? (yield* EventV2.latestSequence(db, sessionID)) })
    })
    let calls = 0
    const call = (name: string, input: unknown) => Effect.gen(function* () {
      const materialized = yield* registry.materialize()
      const settled = yield* materialized.settle({
        sessionID, agent: AgentV2.defaultID, assistantMessageID: callingID,
        call: { type: "tool-call", id: `call_frontier_${calls++}`, name, input },
      })
      if (settled.result.type === "error") return yield* Effect.die(new Error(`${name}: ${String(settled.result.value)}`))
      return String(settled.result.value)
    })
    expect(yield* get()).toEqual([])
    yield* call("maestro_record_admission", { methodVersion: MaestroAdmissionTools.methodVersion, assessment })
    const admission = yield* get()
    expect(admission.map((r) => r.fact)).toEqual([{ gate: "admission-recorded", state: "READY_TO_DRAFT" }])
    expect(admission[0]?.eventID).toBe(MaestroAdmissionTools.eventID({ sessionID, messageID: ownerID, methodVersion: MaestroAdmissionTools.methodVersion }))
    const planResult = requireBindings(yield* call("maestro_record_plan_revision", planInput), "plan")
    const planID = requireRecordID(planResult.planRevisionID, "plan")
    expect((yield* get()).map((r) => r.fact)).toEqual([
      { gate: "admission-recorded", state: "READY_TO_DRAFT" }, { gate: "plan-recorded", state: "PROPOSED" },
    ])
    const contextResult = requireBindings(yield* call("maestro_record_context", { planRevisionID: planID }), "context")
    const contextID = requireRecordID(contextResult.contextRecordID, "context")
    const validationResult = requireBindings(yield* call("maestro_record_validation", {
      planRevisionID: planID, contextRecordID: contextID, contextHash: contextResult.contextHash, projectID,
      workCardID: "frontier-card", workCard, routedMemberID: "backend", validatorVersion: "validator-v1", checks: validationChecks,
    }), "validation")
    const validationID = requireRecordID(validationResult.validationRecordID, "validation")
    const all = yield* get()
    expect(all.map((r) => r.fact)).toEqual([
      { gate: "admission-recorded", state: "READY_TO_DRAFT" },
      { gate: "plan-recorded", state: "PROPOSED" },
      { gate: "validation-recorded", state: "VALID" },
    ])
    expect(all.map((r) => r.tool)).toEqual(["maestro_record_admission", "maestro_record_plan_revision", "maestro_record_validation"])
    for (const item of all) {
      expect(Object.keys(item.fact).sort()).toEqual(["gate", "state"])
      expect(item.eventSeq).toBeGreaterThan(inputSeq)
    }
    expect(JSON.stringify(all)).not.toContain("Private owner text")
    expect(JSON.stringify(all)).not.toContain("Private plan title")
    expect(yield* get({ agentID: AgentV2.ID.make("backend") })).toEqual([])
    expect(yield* get({ inputSeq: inputSeq + 1 })).toEqual([])
    expect(yield* get({ epochSeq: inputSeq + 1 })).toEqual([])
    expect(yield* get({ directory: directory + "/foreign" })).toEqual([])
    expect(yield* get({}, inputSeq)).toEqual([])

    // Negative controls mutate only this isolated test DB, not a user ledger.
    const stored = (id: string) => db.select().from(table).where(eq(table.id, EventV2.ID.make(id))).get().pipe(Effect.orDie)
    const mutate = (id: string, transform: (data: Record<string, unknown>) => Record<string, unknown>, want: number) =>
      Effect.gen(function* () {
        const row = yield* stored(id)
        if (!row) return yield* Effect.die("expected fixture record")
        yield* db.update(table).set({ data: transform(row.data) }).where(eq(table.id, row.id)).run().pipe(Effect.orDie)
        expect((yield* get()).length).toBe(want)
        yield* db.update(table).set({ data: row.data }).where(eq(table.id, row.id)).run().pipe(Effect.orDie)
      })
    yield* mutate(admission[0]!.eventID, (data) => ({ ...data, outcome: "ORIENT" }), 0)
    yield* mutate(admission[0]!.eventID, (data) => ({ ...data, sessionID: "ses_foreign" }), 0)
    yield* mutate(admission[0]!.eventID, (data) => ({ ...data, messageID: "msg_foreign" }), 0)
    yield* db.insert(EventV2.EventSequenceTable).values({ aggregate_id: "ses_foreign_aggregate", seq: 999 }).run().pipe(Effect.orDie)
    const aID = EventV2.ID.make(admission[0]!.eventID)
    yield* db.update(table).set({ aggregate_id: "ses_foreign_aggregate" }).where(eq(table.id, aID)).run().pipe(Effect.orDie)
    expect(yield* get()).toEqual([])
    yield* db.update(table).set({ aggregate_id: sessionID }).where(eq(table.id, aID)).run().pipe(Effect.orDie)
    yield* mutate(planID, (data) => ({ ...data, revisionHash: "0".repeat(64) }), 1)
    yield* mutate(planID, (data) => ({ ...data, goal: { value: "x".repeat(65 * 1024), source: "stakeholder" } }), 1)
    yield* mutate(planID, (data) => ({ ...data, admissionMessageID: "msg_foreign" }), 1)
    yield* mutate(validationID, (data) => ({ ...data, outcome: "INVALID" }), 2)
    yield* mutate(validationID, (data) => ({ ...data, workCardHash: "0".repeat(64) }), 2)
    yield* mutate(validationID, (data) => ({ ...data, actor: { ...(data.actor as Record<string, unknown>), bytes: "forged" } }), 2)
    yield* mutate(contextID, (data) => ({ ...data, contextHash: "0".repeat(64) }), 2)
    yield* mutate(contextID, (data) => ({ ...data, directory: directory + "/foreign" }), 2)
    // Even a rehashed tool-plan body must retain the exact serialized actor
    // binding. This negative intentionally preserves a valid body hash.
    yield* mutate(contextID, (data) => {
      const { hash: _oldHash, ...body } = data.toolPlan as Record<string, unknown>
      const changed = { ...body, actorBytes: "forged-but-rehashed" }
      return { ...data, toolPlan: { ...changed, hash: MaestroReviewRecords.hash(changed) } }
    }, 2)
    // Inject competing context into an unrelated existing event position of
    // this isolated DB, then restore it exactly. Validation remains recorded
    // and unique throughout, so this isolates context ambiguity, rather than
    // merely withholding validation because the validation record disappeared.
    const extraPosition = yield* stored(started.id)
    const actualContext = yield* stored(contextID)
    if (!extraPosition || !actualContext) return yield* Effect.die("context ambiguity fixture unavailable")
    yield* db.update(table).set({ type: actualContext.type, data: actualContext.data })
      .where(eq(table.id, extraPosition.id)).run().pipe(Effect.orDie)
    expect((yield* get()).map((r) => r.fact)).toEqual([
      { gate: "admission-recorded", state: "READY_TO_DRAFT" }, { gate: "plan-recorded", state: "PROPOSED" },
    ])
    yield* db.update(table).set({ type: extraPosition.type, data: extraPosition.data })
      .where(eq(table.id, extraPosition.id)).run().pipe(Effect.orDie)
    expect(yield* get()).toEqual(all)
    const plan = yield* stored(planID)
    if (!plan) return yield* Effect.die("plan not found")
    yield* db.update(table).set({ type: version(MaestroEvent.PlanRevision.Recorded.type, 4) }).where(eq(table.id, plan.id)).run().pipe(Effect.orDie)
    expect((yield* get()).length).toBe(1)
    yield* db.update(table).set({ type: plan.type }).where(eq(table.id, plan.id)).run().pipe(Effect.orDie)
    expect(yield* get()).toEqual(all)

    // A second actual validation for the same revision but another work card
    // is not silently chosen by recency.
    yield* call("maestro_record_validation", {
      planRevisionID: planID, contextRecordID: contextID, contextHash: contextResult.contextHash, projectID,
      workCardID: "frontier-second-card", workCard, routedMemberID: "backend", validatorVersion: "validator-v1", checks: validationChecks,
    })
    expect((yield* get()).map((r) => r.fact)).toEqual([
      { gate: "admission-recorded", state: "READY_TO_DRAFT" }, { gate: "plan-recorded", state: "PROPOSED" },
    ])

    // A second *real* proposed plan for the same admission is ambiguous and
    // cannot be guessed by recency. Both plan and downstream validation omit.
    yield* call("maestro_record_plan_revision", { ...planInput, goal: field("Competing plan") })
    expect((yield* get()).map((r) => r.fact)).toEqual([{ gate: "admission-recorded", state: "READY_TO_DRAFT" }])
    yield* promote(SessionMessage.ID.make("msg_frontier_later"), "New input")
    expect(yield* get()).toEqual([])
  }).pipe(Effect.provide(host), Effect.scoped)))

const version = EventV2.versionedType
