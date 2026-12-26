export * as SessionRecovery from "./recovery"
export { Attempt, Reconcile, Status, Tool, ToolReceipt } from "@orchestra/schema/session-recovery"

import { SessionRecovery } from "@orchestra/schema/session-recovery"
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm"
import { Cause, Effect, Exit, Schema } from "effect"
import type { Database } from "../database/database"
import { SessionSchema } from "./schema"
import type { SessionMessage } from "./message"
import { SessionInputTable, SessionMessageTable } from "./sql"
import { SessionExecutionAttemptTable, SessionExecutionStateTable, SessionExecutionToolTable } from "./recovery.sql"
import { WorkingMemoryView } from "./working-memory-view"
import { TurnTransitionError } from "./runner/turn-transition"

type Db = Pick<Database.Interface["db"], "select" | "insert" | "update" | "transaction">
export type Handle = { readonly id: string; readonly sessionID: SessionSchema.ID; readonly terminal: boolean }
type Turn = { readonly type: "workflow-reconciled" | "workflow-complete" | "verification-stop" } |
  { readonly type: "provider-turn"; readonly step: number; readonly needsContinuation: boolean }

export class RequiredError extends Schema.TaggedErrorClass<RequiredError>()("SessionRecovery.RequiredError", {
  sessionID: SessionSchema.ID, attemptID: Schema.String,
}) {
  override get message() { return "Session requires review of an interrupted execution before it can run again" }
}

/** Must be composed inside admission's transaction. Exact retries cannot reawaken already promoted work. */
export const requestInput = (db: Db, messageID: SessionMessage.ID) => db.update(SessionInputTable)
  .set({ wake_requested: true }).where(and(eq(SessionInputTable.id, messageID), isNull(SessionInputTable.promoted_seq)))
  .run().pipe(Effect.orDie, Effect.asVoid)

export const continuation = Effect.fnUntraced(function* (db: Db, sessionID: SessionSchema.ID) {
  const state = yield* db.select().from(SessionExecutionStateTable).where(eq(SessionExecutionStateTable.session_id, sessionID)).get().pipe(Effect.orDie)
  if (state?.attempt_id) {
    const attempt = yield* db.select().from(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.id, state.attempt_id)).get().pipe(Effect.orDie)
    if (!attempt) return yield* Effect.die("Recovery state references a missing attempt")
    if (attempt.phase === "held") return yield* new RequiredError({ sessionID, attemptID: attempt.id })
  }
  return state?.next_step == null ? undefined : { step: state.next_step, terminal: state.next_terminal }
})

export const begin = Effect.fnUntraced(function* (db: Db, sessionID: SessionSchema.ID, step: number) {
  return yield* db.transaction((tx) => Effect.gen(function* () {
    const pending = yield* continuation(tx, sessionID)
    const handle: Handle = { id: `attempt_${crypto.randomUUID()}`, sessionID, terminal: pending?.terminal ?? false }
    yield* tx.insert(SessionExecutionAttemptTable).values({ id: handle.id, session_id: sessionID,
      phase: "preparing", step, terminal: handle.terminal, started_at: Date.now() }).run()
    yield* tx.insert(SessionExecutionStateTable).values({ session_id: sessionID, attempt_id: handle.id })
      .onConflictDoUpdate({ target: SessionExecutionStateTable.session_id,
        set: { attempt_id: handle.id, next_step: null, next_terminal: false } }).run()
    // A later admission writes its own intention. Failure does not reawaken the inputs this attempt already owned.
    if (!handle.terminal) yield* tx.update(SessionInputTable).set({ wake_requested: false })
      .where(and(eq(SessionInputTable.session_id, sessionID), eq(SessionInputTable.wake_requested, true))).run()
    return handle
  }), { behavior: "immediate" }).pipe(Effect.catch((error) => error instanceof RequiredError ? Effect.fail(error) : Effect.die(error)))
})

/** Commit with input promotion; a crash cannot turn a reset allowance into the previous step count. */
export const step = (db: Db, attempt: Handle, value: number) => db.update(SessionExecutionAttemptTable).set({ step: value })
  .where(eq(SessionExecutionAttemptTable.id, attempt.id)).run().pipe(Effect.orDie, Effect.asVoid)

/** Write-ahead evidence: dispatch may happen after this commits, never before it. */
export const dispatch = (db: Db, attempt: Handle) => db.update(SessionExecutionAttemptTable)
  .set({ phase: "dispatching", dispatched_at: Date.now() })
  .where(and(eq(SessionExecutionAttemptTable.id, attempt.id), eq(SessionExecutionAttemptTable.phase, "preparing")))
  .run().pipe(Effect.orDie, Effect.asVoid)

export const tool = Effect.fnUntraced(function* (db: Db, attempt: Handle, input: {
  readonly callID: string; readonly name: string; readonly executor: SessionRecovery.Tool["executor"]
  readonly assistantMessageID?: SessionMessage.ID
}) {
  const previous = yield* db.select().from(SessionExecutionToolTable).where(and(
    eq(SessionExecutionToolTable.attempt_id, attempt.id), eq(SessionExecutionToolTable.call_id, input.callID),
  )).get().pipe(Effect.orDie)
  if (previous) {
    if (previous.name !== input.name) return yield* Effect.die("A recovery tool identity changed within one provider attempt")
    // A pre-handoff refusal can be rechecked with the same SDK identity. That new authorization needs fresh evidence.
    if (previous.assistant_message_id === null && previous.source !== null)
      yield* db.update(SessionExecutionToolTable).set({ outcome: "unknown", source: null, evidence: null }).where(and(
        eq(SessionExecutionToolTable.attempt_id, attempt.id), eq(SessionExecutionToolTable.call_id, input.callID),
      )).run().pipe(Effect.orDie)
    if (input.assistantMessageID && !previous.assistant_message_id)
      yield* db.update(SessionExecutionToolTable).set({ assistant_message_id: input.assistantMessageID }).where(and(
        eq(SessionExecutionToolTable.attempt_id, attempt.id), eq(SessionExecutionToolTable.call_id, input.callID),
      )).run().pipe(Effect.orDie)
    return
  }
  yield* db.insert(SessionExecutionToolTable).values({ attempt_id: attempt.id, call_id: input.callID,
    name: input.name, executor: input.executor, assistant_message_id: input.assistantMessageID }).run().pipe(Effect.orDie)
})

/** Only actual tool-result publication calls this, in the same EventV2 transaction. Cleanup errors are not receipts. */
export const settleTool = (db: Db, attempt: Handle, callID: string, outcome: "succeeded" | "failed", evidence?: string) =>
  db.update(SessionExecutionToolTable).set({ outcome, source: "runtime", evidence }).where(and(
    eq(SessionExecutionToolTable.attempt_id, attempt.id), eq(SessionExecutionToolTable.call_id, callID),
  )).run().pipe(Effect.orDie, Effect.asVoid)

/** Only local runtime publications from completed steps. No prompt or tool payload leaves this lookup. */
export const recentToolReceipts = (db: Db, sessionID: SessionSchema.ID, name: string, limit: number) =>
  db.select({ messageID: SessionMessageTable.id, callID: SessionExecutionToolTable.call_id })
    .from(SessionExecutionAttemptTable)
    .innerJoin(SessionExecutionToolTable, eq(SessionExecutionToolTable.attempt_id, SessionExecutionAttemptTable.id))
    .innerJoin(SessionMessageTable, eq(SessionMessageTable.id, SessionExecutionToolTable.assistant_message_id))
    .where(and(
      eq(SessionExecutionAttemptTable.session_id, sessionID), eq(SessionMessageTable.session_id, sessionID),
      eq(SessionExecutionAttemptTable.phase, "settled"), isNull(SessionExecutionAttemptTable.reason),
      eq(SessionExecutionToolTable.executor, "orchestra"), eq(SessionExecutionToolTable.name, name),
      eq(SessionExecutionToolTable.source, "runtime"), eq(SessionExecutionToolTable.outcome, "succeeded"),
    )).orderBy(desc(SessionMessageTable.seq), desc(SessionExecutionToolTable.call_id)).limit(limit).all().pipe(Effect.orDie)

export const hasWake = (db: Db, sessionID: SessionSchema.ID) => db.select({ id: SessionInputTable.id }).from(SessionInputTable).where(and(
  eq(SessionInputTable.session_id, sessionID), eq(SessionInputTable.wake_requested, true), isNull(SessionInputTable.promoted_seq),
)).limit(1).get().pipe(Effect.orDie, Effect.map((row) => row !== undefined))

export const finish = Effect.fnUntraced(function* <A extends Turn, E>(db: Db, attempt: Handle, exit: Exit.Exit<A, E>) {
  return yield* db.transaction((tx) => Effect.gen(function* () {
    const row = yield* tx.select().from(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.id, attempt.id)).get()
    if (!row) return yield* Effect.die("Recovery attempt disappeared before settlement")
    const open = yield* tx.select({ id: SessionExecutionToolTable.call_id }).from(SessionExecutionToolTable).where(and(
      eq(SessionExecutionToolTable.attempt_id, attempt.id), eq(SessionExecutionToolTable.outcome, "unknown"),
      isNull(SessionExecutionToolTable.source),
    )).limit(1).get()
    const failure = Exit.isFailure(exit) ? Cause.squash(exit.cause) : undefined
    const next = failure instanceof TurnTransitionError ? failure.transition.step
      : Exit.isSuccess(exit) && exit.value.type === "provider-turn" && exit.value.needsContinuation ? exit.value.step + 1
      : Exit.isSuccess(exit) && exit.value.type === "workflow-reconciled" ? row.step : null
    const held = open !== undefined
    const terminalContinuation = attempt.terminal && failure instanceof TurnTransitionError
    yield* tx.update(SessionExecutionAttemptTable).set({ phase: held ? "held" : "settled", finished_at: Date.now(),
      reason: held ? "tool-outcome-unknown" : Exit.isFailure(exit) ?
        failure instanceof TurnTransitionError ? "context-transition" : failure instanceof WorkingMemoryView.Refused ? "working-memory-context-refused" :
        Cause.hasInterrupts(exit.cause) ? "interrupted" : "failed" : null,
    }).where(eq(SessionExecutionAttemptTable.id, attempt.id)).run()
    yield* tx.update(SessionExecutionStateTable).set({ next_step: held || attempt.terminal && !terminalContinuation ? null : next,
      next_terminal: !held && terminalContinuation })
      .where(eq(SessionExecutionStateTable.session_id, attempt.sessionID)).run()
    return held
  }), { behavior: "immediate" }).pipe(Effect.orDie)
})

/** Scope teardown joins/cancels tool fibers before this wrapper records a terminal outcome. */
export function track<A extends Turn, E, R>(db: Db, sessionID: SessionSchema.ID, step: number,
  run: (attempt: Handle) => Effect.Effect<A, E, R>) {
  return Effect.uninterruptibleMask((restore) => Effect.gen(function* () {
    const attempt = yield* begin(db, sessionID, step)
    const exit = yield* restore(run(attempt)).pipe(Effect.exit)
    const held = yield* finish(db, attempt, exit)
    // Preserve the cancellation/failure contract for the original waiter; the next execution sees the durable hold.
    if (held && Exit.isSuccess(exit)) return yield* new RequiredError({ sessionID, attemptID: attempt.id })
    return yield* exit
  }))
}

/** Call only while holding SessionExecutionFence for the full execution-service lifetime. */
export const recover = Effect.fn("SessionRecovery.recover")(function* (db: Db) {
  const interrupted = yield* db.select().from(SessionExecutionAttemptTable).where(
    inArray(SessionExecutionAttemptTable.phase, ["preparing", "dispatching"]),
  ).all().pipe(Effect.orDie)
  for (const attempt of interrupted) {
    yield* db.transaction((tx) => Effect.gen(function* () {
      const open = yield* tx.select({ id: SessionExecutionToolTable.call_id }).from(SessionExecutionToolTable)
        .where(and(eq(SessionExecutionToolTable.attempt_id, attempt.id), eq(SessionExecutionToolTable.outcome, "unknown"),
          isNull(SessionExecutionToolTable.source))).limit(1).get()
      const held = attempt.phase === "dispatching" || open !== undefined
      yield* tx.update(SessionExecutionAttemptTable).set({ phase: held ? "held" : "settled", finished_at: Date.now(),
        reason: held ? open ? "tool-outcome-unknown" : "provider-outcome-unknown" : "interrupted-before-dispatch",
      }).where(eq(SessionExecutionAttemptTable.id, attempt.id)).run()
      yield* tx.update(SessionExecutionStateTable).set({ next_step: held ? null : attempt.step, next_terminal: !held && attempt.terminal })
        .where(eq(SessionExecutionStateTable.session_id, attempt.session_id)).run()
    }), { behavior: "immediate" }).pipe(Effect.orDie)
  }
  const pending = yield* db.select({ id: SessionInputTable.session_id }).from(SessionInputTable)
    .where(and(eq(SessionInputTable.wake_requested, true), isNull(SessionInputTable.promoted_seq))).all().pipe(Effect.orDie)
  const continuations = yield* db.select({ id: SessionExecutionStateTable.session_id }).from(SessionExecutionStateTable)
    .where(isNotNull(SessionExecutionStateTable.next_step)).all().pipe(Effect.orDie)
  const held = new Set((yield* db.select({ id: SessionExecutionAttemptTable.session_id }).from(SessionExecutionAttemptTable)
    .where(eq(SessionExecutionAttemptTable.phase, "held")).all().pipe(Effect.orDie)).map((row) => row.id))
  return [...new Set([...pending, ...continuations].map((row) => row.id))].filter((id) => !held.has(id))
})

export const status = Effect.fn("SessionRecovery.status")(function* (db: Db, sessionID: SessionSchema.ID) {
  return yield* db.transaction((tx) => Effect.gen(function* () {
    const state = yield* tx.select().from(SessionExecutionStateTable).where(eq(SessionExecutionStateTable.session_id, sessionID)).get()
    const row = state?.attempt_id ? yield* tx.select().from(SessionExecutionAttemptTable)
      .where(eq(SessionExecutionAttemptTable.id, state.attempt_id)).get() : undefined
    const wakePending = yield* hasWake(tx, sessionID)
    const review = state?.review_attempt_id ? yield* tx.select().from(SessionExecutionAttemptTable)
      .where(eq(SessionExecutionAttemptTable.id, state.review_attempt_id)).get() : undefined
    const attempt = row ? yield* describeAttempt(tx, row) : undefined
    return SessionRecovery.Status.make({ sessionID, wakePending,
      state: row?.phase === "held" ? "held" : row?.phase === "preparing" || row?.phase === "dispatching" ? "running"
        : wakePending || state?.next_step != null ? "pending" : "idle",
      ...(state?.next_step == null ? {} : { continuation: { step: state.next_step, terminal: state.next_terminal } }),
      ...(attempt ? { attempt } : {}),
      ...(review ? { review: review.id === attempt?.id ? attempt : yield* describeAttempt(tx, review) } : {}),
    })
  })).pipe(Effect.orDie)
})

const describeAttempt = Effect.fnUntraced(function* (db: Db, row: typeof SessionExecutionAttemptTable.$inferSelect) {
  const tools = yield* db.select().from(SessionExecutionToolTable).where(eq(SessionExecutionToolTable.attempt_id, row.id)).all().pipe(Effect.orDie)
  return SessionRecovery.Attempt.make({ id: row.id, phase: row.phase, step: row.step, terminal: row.terminal, startedAt: row.started_at,
    ...(row.dispatched_at === null ? {} : { dispatchedAt: row.dispatched_at }),
    ...(row.finished_at === null ? {} : { finishedAt: row.finished_at }),
    ...(row.reason === null ? {} : { reason: row.reason }), ...(row.resolution === null ? {} : { resolution: row.resolution }),
    ...(row.note === null ? {} : { note: row.note }),
    tools: tools.map((tool) => ({ callID: tool.call_id, name: tool.name, executor: tool.executor, outcome: tool.outcome,
      ...(tool.source === null ? {} : { source: tool.source }), ...(tool.evidence === null ? {} : { evidence: tool.evidence }) })),
  })
})
