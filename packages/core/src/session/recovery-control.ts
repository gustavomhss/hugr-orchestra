export * as SessionRecoveryControl from "./recovery-control"
// Review reads published receipt IDs only. Keep attempt mutation inside Session.
export { recentToolReceipts } from "./recovery"

import { SessionRecovery } from "./recovery"
import { and, eq, isNull } from "drizzle-orm"
import { Context, DateTime, Effect, Layer, Option, Schema } from "effect"
import { Database } from "../database/database"
import { EventV2 } from "../event"
import { makeGlobalNode } from "../effect/app-node"
import { SessionEvent } from "./event"
import { SessionExecution } from "./execution"
import { SessionMessage } from "./message"
import { SessionSchema } from "./schema"
import { SessionStore } from "./store"
import { SessionInputTable } from "./sql"
import { SessionExecutionAttemptTable, SessionExecutionStateTable, SessionExecutionToolTable } from "./recovery.sql"

export class NotFoundError extends Schema.TaggedErrorClass<NotFoundError>()("SessionRecovery.NotFoundError", {
  sessionID: SessionSchema.ID,
}) {}
export class ConflictError extends Schema.TaggedErrorClass<ConflictError>()("SessionRecovery.ConflictError", {
  sessionID: SessionSchema.ID,
  reason: Schema.Literals(["busy", "stale-attempt", "invalid-review", "incomplete-receipts"]),
}) {}

export interface Interface {
  readonly get: (sessionID: SessionSchema.ID) => Effect.Effect<SessionRecovery.Status, NotFoundError>
  readonly reconcile: (sessionID: SessionSchema.ID, review: SessionRecovery.Reconcile) =>
    Effect.Effect<SessionRecovery.Status, NotFoundError | ConflictError>
}
export class Service extends Context.Service<Service, Interface>()("@orchestra/SessionRecoveryControl") {}

export const layer = Layer.effect(Service, Effect.gen(function* () {
  const database = yield* Database.Service
  const events = yield* EventV2.Service
  const store = yield* SessionStore.Service
  const execution = yield* SessionExecution.Service
  const db = database.db
  const requireSession = (sessionID: SessionSchema.ID) => store.get(sessionID).pipe(Effect.flatMap((session) =>
    session ? Effect.succeed(session) : Effect.fail(new NotFoundError({ sessionID }))))
  return Service.of({
    get: (sessionID) => requireSession(sessionID).pipe(Effect.andThen(SessionRecovery.status(db, sessionID))),
    reconcile: Effect.fn("SessionRecovery.reconcile")(function* (sessionID, input) {
      // Revalidate embeddings as well as HTTP. Invalid/partial reviews never change evidence or transcript state.
      const review = yield* Schema.decodeUnknownEffect(SessionRecovery.Reconcile)(input).pipe(
        Effect.mapError(() => new ConflictError({ sessionID, reason: "invalid-review" })),
      )
      const result = yield* execution.exclusive(sessionID, events.transact(Effect.gen(function* () {
        yield* requireSession(sessionID)
        const state = yield* db.select().from(SessionExecutionStateTable).where(eq(SessionExecutionStateTable.session_id, sessionID)).get().pipe(Effect.orDie)
        const attempt = yield* db.select().from(SessionExecutionAttemptTable).where(and(
          eq(SessionExecutionAttemptTable.id, review.attemptID), eq(SessionExecutionAttemptTable.session_id, sessionID),
        )).get().pipe(Effect.orDie)
        if (state?.attempt_id !== review.attemptID || attempt?.phase !== "held")
          return yield* new ConflictError({ sessionID, reason: "stale-attempt" })
        const unresolved = yield* db.select().from(SessionExecutionToolTable).where(and(
          eq(SessionExecutionToolTable.attempt_id, review.attemptID), isNull(SessionExecutionToolTable.source),
        )).all().pipe(Effect.orDie)
        const supplied = new Map(review.tools.map((receipt) => [receipt.callID, receipt]))
        if (supplied.size !== review.tools.length || supplied.size !== unresolved.length ||
          unresolved.some((tool) => !supplied.has(tool.call_id)))
          return yield* new ConflictError({ sessionID, reason: "incomplete-receipts" })
        for (const tool of unresolved) {
          const receipt = supplied.get(tool.call_id)!
          yield* db.update(SessionExecutionToolTable).set({ outcome: receipt.outcome, source: "operator", evidence: receipt.evidence })
            .where(and(eq(SessionExecutionToolTable.attempt_id, review.attemptID), eq(SessionExecutionToolTable.call_id, tool.call_id)))
            .run().pipe(Effect.orDie)
          if (tool.assistant_message_id) yield* events.publish(SessionEvent.Tool.Failed, {
            sessionID, timestamp: yield* DateTime.now, assistantMessageID: tool.assistant_message_id, callID: tool.call_id,
            error: { type: "unknown", message: `Execution stopped before capturing a conclusive result. Reviewer reports ${receipt.outcome}: ${receipt.evidence}` },
            provider: { executed: tool.executor !== "orchestra" },
          })
        }
        yield* events.publish(SessionEvent.Synthetic, {
          sessionID, messageID: SessionMessage.ID.create(), timestamp: yield* DateTime.now,
          text: ["# Interrupted execution review", `Attempt: ${attempt.id}. Decision: ${review.action}.`,
            "The runtime stopped without proving the provider's full outcome. Unobserved external effects may exist.",
            "These are reviewer observations, not runtime success receipts. Unknown effects remain unknown. Do not repeat interrupted tools automatically.",
            `Review note: ${review.note}`,
            ...review.tools.map((receipt) => `Call ${receipt.callID}: ${receipt.outcome}. Evidence: ${receipt.evidence}`),
            review.action === "summarize" ? "For this turn, summarize the evidence and remaining uncertainty without tools, then wait for a new user instruction." : "No continuation was requested.",
          ].join("\n"),
        })
        yield* db.update(SessionExecutionAttemptTable).set({ phase: "resolved", resolution: review.action, note: review.note, finished_at: Date.now() })
          .where(eq(SessionExecutionAttemptTable.id, attempt.id)).run().pipe(Effect.orDie)
        yield* db.update(SessionExecutionStateTable).set({ review_attempt_id: attempt.id,
          next_step: review.action === "summarize" ? 1 : null, next_terminal: review.action === "summarize" })
          .where(eq(SessionExecutionStateTable.session_id, sessionID)).run().pipe(Effect.orDie)
        yield* db.update(SessionInputTable).set({ wake_requested: false }).where(eq(SessionInputTable.session_id, sessionID)).run().pipe(Effect.orDie)
      })), { discardPending: true })
      if (Option.isNone(result)) return yield* new ConflictError({ sessionID, reason: "busy" })
      // Admissions after the review transaction retain their own durable wake; do not lose one during exclusive cleanup.
      if (review.action === "summarize" || (yield* SessionRecovery.hasWake(db, sessionID))) yield* execution.wake(sessionID)
      return yield* SessionRecovery.status(db, sessionID)
    }),
  })
}))

export const node = makeGlobalNode({ service: Service, layer,
  deps: [Database.node, EventV2.node, SessionStore.node, SessionExecution.node] })
