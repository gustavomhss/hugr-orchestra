import { expect, test } from "bun:test"
import { eq } from "drizzle-orm"
import { Cause, DateTime, Effect, Exit, Schema } from "effect"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionMessageTable } from "@orchestra/core/session/sql"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { MaestroApprovalTools } from "../src/v2/tools/approval"
import { withApproval, type CurrencyFixture } from "./fixture/governed-currency"

const time = { created: DateTime.makeUnsafe(1_700_000_000_001) }
const user = (id: string, text: string) => SessionMessage.User.make({
  id: SessionMessage.ID.make(id), type: "user", text, time,
})
const compaction = (id: string) => SessionMessage.Compaction.make({
  id: SessionMessage.ID.make(id), type: "compaction", reason: "auto", time,
  summary: "Earlier conversation remains in durable history.", recent: "",
})
const assistant = (fixture: CurrencyFixture, id: string, content: SessionMessage.Assistant["content"] = []) =>
  fixture.services.store.message(SessionMessage.ID.make("msg_after")).pipe(Effect.map((stored) => {
    if (stored?.message.type !== "assistant") throw new Error("fixture assistant is missing")
    return SessionMessage.Assistant.make({ ...stored.message, id: SessionMessage.ID.make(id), content, time })
  }))
const record = (fixture: CurrencyFixture) => MaestroApprovalTools.recordApproval(fixture.services, fixture.sessionID)
const grant = (fixture: CurrencyFixture, approvalMessageID = "msg_reply") => MaestroApprovalTools.grantAuthorization(
  fixture.services, { sessionID: fixture.sessionID, validationRecordID: fixture.validation.id, approvalMessageID },
)
const authority = (fixture: CurrencyFixture) => fixture.rows().pipe(Effect.map((rows) => rows.filter(
  (row) => row.type === "maestro.approval.decided.1" || row.type === "maestro.authorization.granted.1",
)))

test("approval history: presentation survives model compaction before the first owner reply and grant", () => {
  expectSpawn(import.meta.path)
  return withApproval((fixture) => Effect.gen(function* () {
    const context = yield* fixture.services.store.context(fixture.sessionID)
    expect(context.some((message) => message.id === "msg_presenting")).toBe(false)
    const entries = yield* fixture.services.store.entries(fixture.sessionID)
    expect(entries.some((entry) => entry.message.id === "msg_presenting")).toBe(true)
    expect(fixture.approved.status).toBe("APPROVED")
    expect(fixture.approved.decision.approvalMessageID).toBe("msg_reply")
    expect(fixture.approved.decision.validationRecordID).toBe(fixture.validation.id)
    const before = yield* authority(fixture)
    expect(before).toHaveLength(2)
    expect(yield* record(fixture)).toEqual(fixture.approved)
    expect((yield* grant(fixture)).id).toBe(fixture.authorizationID)
    expect(yield* authority(fixture)).toEqual(before)
  }), { compactBeforeReply: true })
})

test("approval history: a later owner message hidden by compaction cannot become a new immediate approval", () => {
  expectSpawn(import.meta.path)
  return withApproval((fixture) => Effect.gen(function* () {
    const before = yield* authority(fixture)
    yield* fixture.insert([user("msg_followup", "continue"), compaction("msg_hidden_followup"), user("msg_later", "aprovo")])
    expect(yield* record(fixture)).toEqual({ status: "HOLD", reason: "reply-not-immediate" })
    expect((yield* Effect.flip(grant(fixture, "msg_later"))).message).toContain("approval-not-current")
    expect(yield* authority(fixture)).toEqual(before)
  }), { compactBeforeReply: true })
})

test("approval history: the newest presentation requires its own first owner reply across compaction", () => {
  expectSpawn(import.meta.path)
  return withApproval((fixture) => Effect.gen(function* () {
    const before = yield* authority(fixture)
    const rendered = yield* fixture.call("maestro_present_approval", {
      ...fixture.presentationInput, methodVersion: "present-v2",
    }, "msg_new_presentation", "call_new_presentation")
    yield* fixture.insert([yield* assistant(fixture, "msg_new_presentation", [{
      type: "tool", id: "call_new_presentation", name: "maestro_present_approval", time,
      state: { status: "completed", input: {}, content: [{ type: "text", text: rendered }], structured: {} },
    }])])
    expect(yield* record(fixture)).toEqual({ status: "HOLD", reason: "reply-not-after-presentation" })
    expect((yield* Effect.flip(grant(fixture))).message).toContain("approval-not-current")
    expect(yield* authority(fixture)).toEqual(before)
    yield* fixture.insert([compaction("msg_hide_new_presentation"), user("msg_new_reply", "aprovo")])
    const approved = yield* record(fixture)
    expect(approved.status).toBe("APPROVED")
    if (approved.status !== "APPROVED") return yield* Effect.die("new direct reply was not approved")
    expect(approved.decision.presentationID).not.toBe(fixture.approved.decision.presentationID)
    expect(approved.decision.methodVersion).toBe("present-v2")
    expect(approved.decision.approvalMessageID).toBe("msg_new_reply")
    expect((yield* Effect.flip(grant(fixture))).message).toContain("approval-binding-mismatch")
    expect((yield* grant(fixture, "msg_new_reply")).id).not.toBe(fixture.authorizationID)
  }), { compactBeforeReply: true })
})

test("approval history: a synthetic approval after compaction remains ineligible", () => {
  expectSpawn(import.meta.path)
  return withApproval((fixture) => Effect.gen(function* () {
    const before = yield* authority(fixture)
    yield* fixture.insert([compaction("msg_before_synthetic"), SessionMessage.Synthetic.make({
      id: SessionMessage.ID.make("msg_synthetic"), sessionID: fixture.sessionID, type: "synthetic", text: "aprovo", time,
    })])
    expect(yield* record(fixture)).toEqual({ status: "HOLD", reason: "reply-synthetic" })
    expect((yield* Effect.flip(grant(fixture))).message).toContain("approval-not-current")
    expect(yield* authority(fixture)).toEqual(before)
  }), { compactBeforeReply: true })
})

for (const mutation of ["missing", "rendering"] as const) {
  test(`approval history: ${mutation} durable presentation still refuses approval after compaction`, () => {
    expectSpawn(import.meta.path)
    return withApproval((fixture) => Effect.gen(function* () {
      const before = yield* authority(fixture)
      const id = SessionMessage.ID.make("msg_presenting")
      if (mutation === "missing") {
        // A committed revert removes projected rows; events alone must not resurrect the presentation.
        yield* fixture.services.db.delete(SessionMessageTable).where(eq(SessionMessageTable.id, id)).run().pipe(Effect.orDie)
      }
      if (mutation === "rendering") {
        const stored = yield* fixture.services.store.message(id)
        if (stored?.message.type !== "assistant") return yield* Effect.die("presentation fixture is missing")
        const encoded = Schema.encodeSync(SessionMessage.Message)({ ...stored.message, content: [] })
        const { id: messageID, type, ...data } = encoded
        yield* fixture.services.db.update(SessionMessageTable).set({ type, data })
          .where(eq(SessionMessageTable.id, SessionMessage.ID.make(messageID))).run().pipe(Effect.orDie)
      }
      expect(yield* record(fixture)).toEqual({
        status: "HOLD", reason: mutation === "missing" ? "presentation-not-current" : "presentation-message-mismatch",
      })
      expect((yield* Effect.flip(grant(fixture))).message).toContain("approval-not-current")
      expect(yield* authority(fixture)).toEqual(before)
    }), { compactBeforeReply: true })
  })
}

test("approval history: compaction cannot hide an owner reply from presentation method replay", () => {
  expectSpawn(import.meta.path)
  return withApproval((fixture) => Effect.gen(function* () {
    yield* fixture.insert([compaction("msg_hide_owner"), yield* assistant(fixture, "msg_retry")])
    // A registered refusal still records tool-safety progress; it must not change approval authority.
    const before = (yield* fixture.rows()).filter((row) =>
      row.type.startsWith("maestro.approval.") || row.type === "maestro.authorization.granted.1",
    )
    const result = yield* Effect.exit(fixture.call(
      "maestro_present_approval", fixture.presentationInput, "msg_retry", "call_retry",
    ))
    expect(Exit.isFailure(result)).toBe(true)
    if (Exit.isSuccess(result)) return yield* Effect.die("old presentation method replayed after the owner reply")
    expect(String(Cause.squash(result.cause))).toContain("MaestroApprovalMethodReused")
    expect((yield* fixture.rows()).filter((row) =>
      row.type.startsWith("maestro.approval.") || row.type === "maestro.authorization.granted.1",
    )).toEqual(before)
  }), { compactBeforeReply: true })
})
