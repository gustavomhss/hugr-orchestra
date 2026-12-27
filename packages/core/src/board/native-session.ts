export * as NativeSession from "./native-session"

import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { and, eq } from "drizzle-orm"
import { Effect, Schema } from "effect"
import { Board } from "@orchestra/schema/board"
import type { Interface } from "./service-contract"
import { BoardNative } from "./native"
import { BoardWorkflowMandate } from "./workflow-mandate"
import { BoardProjectTable, BoardIssueTable, BoardQuestionTable, BoardDecisionTable } from "./sql"
import { EventV2 } from "../event"
import { Prompt } from "../session/prompt"
import { SessionV2, SessionStore, SessionInput } from "../session"
import { SessionSchema } from "../session/schema"
import { SessionMessage } from "../session/message"
import { TaskTool } from "../tool/task"
import { Database } from "../database/database"

export type BoundSeat = Readonly<{
  id: SessionSchema.ID
  parentID: SessionSchema.ID
  projectID: SessionSchema.Info["projectID"]
  agent: NonNullable<SessionSchema.Info["agent"]>
  model: NonNullable<SessionSchema.Info["model"]>
  location: SessionSchema.Info["location"]
}>
export type Delivery = Readonly<{ eventID: string; binding: BoundSeat; body: string; mandateID?: string }>

/** Read-only original Board checkpoint, shared by host evidence verification. */
export const readStateAt = BoardNative.readStateAt

const liveAdmissions = new WeakMap<Delivery, { guard: Effect.Effect<void>; snapshot: Delivery }>()

export function promptID(intent: Delivery) {
  return SessionMessage.ID.make(
    `msg_${createHash("sha256")
      .update(JSON.stringify(["board-native-v1", intent.eventID, intent.binding.id]))
      .digest("hex")}`,
  )
}

const mismatch = () => Effect.die(new Error("Board-native session binding or intent is not current"))
export const check = (store: SessionStore.Interface, bound: BoundSeat) =>
  Effect.gen(function* () {
    const actual = yield* store.get(bound.id)
    if (
      !actual ||
      actual.parentID !== bound.parentID ||
      actual.projectID !== bound.projectID ||
      actual.agent !== bound.agent ||
      !isDeepStrictEqual(actual.model, bound.model) ||
      !isDeepStrictEqual(actual.location, bound.location) ||
      actual.time.archived !== undefined
    )
      return yield* mismatch()
  })
export const admit = (
  sessions: SessionV2.Interface,
  store: SessionStore.Interface,
  intent: Delivery,
  current: Effect.Effect<void>,
  options?: { readonly resume?: boolean; readonly before?: Effect.Effect<void> },
) =>
  Effect.gen(function* () {
    const entry = liveAdmissions.get(intent)
    if (
      !entry ||
      entry.guard !== current ||
      !isDeepStrictEqual(intent, entry.snapshot) ||
      (entry.snapshot.mandateID && entry.snapshot.binding.agent === "backend") || BoardNative.isWPIntegrationSession(entry.snapshot.binding.id)
    )
      return yield* mismatch()
    const snapshot = entry.snapshot
    const guard = Effect.gen(function* () {
      if (!isDeepStrictEqual(intent, snapshot)) return yield* mismatch()
      yield* entry.guard
      yield* check(store, snapshot.binding)
      if(options?.before)yield* options.before
    })
    yield* guard
    return yield* sessions.prompt(
      { id: promptID(snapshot), sessionID: snapshot.binding.id, prompt: { text: snapshot.body }, delivery: "queue", resume: options?.resume },
      { beforeCommit: guard, beforeReconcile: guard },
    )
  })

/** Dedicated host admission for the exact Board-origin native workflow input. */
export const admitBoard = (
  db: Database.Interface["db"],
  sessions: SessionV2.Interface,
  store: SessionStore.Interface,
  intent: Delivery,
  current: Effect.Effect<void>,
  options?: { readonly resume?: boolean },
) =>
  Effect.gen(function* () {
    const entry = liveAdmissions.get(intent)
    if (
      !entry ||
      entry.guard !== current ||
      !isDeepStrictEqual(intent, entry.snapshot) ||
      !entry.snapshot.mandateID ||
      entry.snapshot.binding.agent !== "backend"
    )
      return yield* mismatch()
    const snapshot = entry.snapshot
    const guard = Effect.gen(function* () {
      if (!isDeepStrictEqual(intent, snapshot)) return yield* mismatch()
      yield* entry.guard
      yield* check(store, snapshot.binding)
      yield* BoardWorkflowMandate.checkPrompt(db, {
        sessionID: snapshot.binding.id,
        messageID: promptID(snapshot),
        prompt: Prompt.make({ text: snapshot.body }),
        delivery: "queue",
      }).pipe(Effect.orDie)
    })
    yield* guard
    return yield* sessions.prompt(
      {
        id: promptID(snapshot),
        sessionID: snapshot.binding.id,
        prompt: { text: snapshot.body },
        delivery: "queue",
        resume: options?.resume,
      },
      { beforeCommit: guard, beforeReconcile: guard },
    )
  })
export const completed = (
  db: Database.Interface["db"],
  store: SessionStore.Interface,
  intent: Delivery,
  current: Effect.Effect<void>,
) =>
  Effect.gen(function* () {
    yield* current
    yield* check(store, intent.binding)
    const id = promptID(intent)
    const input = yield* SessionInput.find(db, id)
    if (
      !input ||
      input.promotedSeq === undefined ||
      !SessionInput.equivalent(input, {
        sessionID: intent.binding.id,
        prompt: Prompt.make({ text: intent.body }),
        delivery: "queue",
      })
    )
      return undefined
    const reply = TaskTool.completedReply(
      (yield* store.entries(intent.binding.id)).map((entry) => entry.message),
      id,
    )
    if (!reply || reply.agent !== intent.binding.agent || !isDeepStrictEqual(reply.model, intent.binding.model))
      return undefined
    return { sessionID: intent.binding.id, promptID: id, replyID: reply.id, reply }
  })

function deliveryTarget(event: Board.NativeEventData) {
  const action = event.action
  return action.kind === "wp-chain-bind" ? "general" : action.kind === "message"
    ? action.toSeat
    : action.kind === "bind"
      ? action.seat
      : action.kind === "result" && event.from !== event.to
        ? BoardNative.seatForColumn(event.to)
        : action.kind === "decision-resolve"
          ? BoardNative.seatForColumn(event.to)
          : undefined
}


/** Resolve a committed Board dispatch message, never a caller-built prompt. Bounded host adapter, not a public tool. */
export const committedDelivery = (
  db: Database.Interface["db"],
  board: Pick<Interface, "nativeState">,
  store: SessionStore.Interface,
  eventID: string,
) =>
  Effect.gen(function* () {
    const row = yield* db
      .select()
      .from(EventV2.EventTable)
      .where(eq(EventV2.EventTable.id, EventV2.ID.make(eventID)))
      .get()
      .pipe(Effect.orDie)
    if (!row || row.type !== EventV2.versionedType(Board.Event.NativeEvent.type, 1)) return yield* mismatch()
    const event = Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(row.data)
    if (row.aggregate_id !== `board-native:${event.projectID}` || event.aggregateID !== row.aggregate_id)
      return yield* mismatch()
    const target = deliveryTarget(event)
    if (!target) return yield* mismatch()
    const project = yield* db
      .select()
      .from(BoardProjectTable)
      .where(eq(BoardProjectTable.id, event.projectID))
      .get()
      .pipe(Effect.orDie)
    const issue = yield* db
      .select()
      .from(BoardIssueTable)
      .where(and(eq(BoardIssueTable.id, event.issueID), eq(BoardIssueTable.project_id, event.projectID)))
      .get()
      .pipe(Effect.orDie)
    if (!project || !issue) return yield* mismatch()
    const state = yield* board.nativeState(project.key, issue.number).pipe(Effect.orDie)
    if (
      !state ||
      (state.wpChain&&target==="general"&&event.action.kind!=="wp-chain-bind") ||
      state.revision !== event.revision ||
      BoardNative.seatForColumn(state.column) !== target ||
      !state.bindings[target] ||
      !state.bindingModels[target] ||
      (target === "backend" &&
        state.mandateRequired &&
        (!state.mandate ||
          state.mandate.revoked ||
          !state.mandate.authorizationID ||
          state.mandate.sessionID !== state.bindings[target])) ||
      (target === "lucy" &&
        (!state.reviewCandidate ||
          state.reviewCandidate !== (state.column === "lucy-plan" ? state.planRef : state.candidateRef)))
    )
      return yield* mismatch()
    const child = yield* store.get(SessionSchema.ID.make(state.bindings[target]!))
    if (
      !child ||
      !child.parentID ||
      !child.agent ||
      !child.model ||
      child.agent !== target ||
      child.parentID !== state.authoritySessionID ||
      !isDeepStrictEqual(child.model, state.bindingModels[target])
    )
      return yield* mismatch()
    const binding: BoundSeat = {
      id: child.id,
      parentID: child.parentID,
      agent: child.agent,
      model: child.model,
      projectID: child.projectID,
      location: child.location,
    }
    const guard = Effect.gen(function* () {
      const p = yield* db
        .select()
        .from(BoardProjectTable)
        .where(eq(BoardProjectTable.id, event.projectID))
        .get()
        .pipe(Effect.orDie)
      const i = yield* db
        .select()
        .from(BoardIssueTable)
        .where(eq(BoardIssueTable.id, event.issueID))
        .get()
        .pipe(Effect.orDie)
      if (
        !p ||
        !i ||
        i.project_id !== p.id ||
        p.status !== "active" ||
        p.github_repo !== null ||
        i.paused ||
        i.hold_before_merge
      )
        return yield* mismatch()
      const now = yield* board.nativeState(p.key, i.number).pipe(Effect.orDie)
      if (
        !now ||
        now.revision !== event.revision ||
        now.decisionID ||
        BoardNative.seatForColumn(now.column) !== target ||
        now.bindings[target] !== binding.id ||
        now.authoritySessionID !== binding.parentID ||
        !isDeepStrictEqual(now.bindingModels[target], binding.model) ||
        (target === "backend" &&
          now.mandateRequired &&
          (!now.mandate ||
            now.mandate.revoked ||
            !now.mandate.authorizationID ||
            now.mandate.sessionID !== binding.id ||
            now.mandate.id !== state.mandate?.id)) ||
        (target === "lucy" && now.reviewCandidate !== (now.column === "lucy-plan" ? now.planRef : now.candidateRef))
      )
        return yield* mismatch()
      const authority = yield* store.get(binding.parentID)
      if (
        !authority ||
        authority.agent !== "maestro" ||
        authority.projectID !== binding.projectID ||
        authority.time.archived !== undefined
      )
        return yield* mismatch()
      const blocking = yield* db
        .select()
        .from(BoardQuestionTable)
        .where(
          and(
            eq(BoardQuestionTable.issue_id, i.id),
            eq(BoardQuestionTable.status, "open"),
            eq(BoardQuestionTable.blocking, true),
          ),
        )
        .get()
        .pipe(Effect.orDie)
      if (blocking) return yield* mismatch()
      for (const decisionID of [now.resolvedDecisionID, now.policyDecisionID]) {
        if (!decisionID) continue
        const d = yield* db
          .select()
          .from(BoardDecisionTable)
          .where(eq(BoardDecisionTable.id, decisionID))
          .get()
          .pipe(Effect.orDie)
        if (
          !d ||
          d.issue_id !== i.id ||
          d.project_id !== p.id ||
          d.overturned_by_id !== null ||
          d.answered_by !== "owner"
        )
          return yield* mismatch()
      }
      if(now.wpChain&&target==="general")yield* BoardNative.currentWPChain(db,{boardProjectID:p.id,issueID:i.id,chainRef:now.wpChain.chainRef}).pipe(Effect.orDie)
      yield* check(store, binding)
    })
    yield* guard
    const body = BoardNative.deliveryBody(eventID, event, state)
    const intent: Delivery = Object.freeze({
      eventID,
      binding: Object.freeze(binding),
      body,
      ...(target === "backend" && state.mandateRequired ? { mandateID: state.mandate?.id } : {}),
    })
    liveAdmissions.set(intent, { guard, snapshot: structuredClone(intent) })
    return {
      intent,
      guard,
      scope: {
        project: project.key,
        number: issue.number,
        issueID: event.issueID,
        projectID: event.projectID,
        revision: event.revision,
        planRef: state.planRef,
      },
    }
  })

/** Historical proof is not permission to send a new prompt. Reads the original immutable dispatch checkpoint only. */
export const historicalDelivery = (db: Database.Interface["db"], store: SessionStore.Interface, eventID: string) =>
  Effect.gen(function* () {
    const row = yield* db
      .select()
      .from(EventV2.EventTable)
      .where(eq(EventV2.EventTable.id, EventV2.ID.make(eventID)))
      .get()
      .pipe(Effect.orDie)
    if (!row || row.type !== EventV2.versionedType(Board.Event.NativeEvent.type, 1)) return yield* mismatch()
    const event = Schema.decodeUnknownSync(Board.Event.NativeEvent.data)(row.data)
    if (row.aggregate_id !== `board-native:${event.projectID}` || event.aggregateID !== row.aggregate_id)
      return yield* mismatch()
    const { state, event: checkpoint } = yield* BoardNative.readStateAt(db, event.projectID, event.issueID, row.seq)
    const target = deliveryTarget(event)
    if (
      !state ||
      (state.wpChain&&target==="general"&&event.action.kind!=="wp-chain-bind") ||
      !isDeepStrictEqual(event, checkpoint) ||
      !target ||
      state.revision !== event.revision ||
      BoardNative.seatForColumn(state.column) !== target ||
      !state.bindings[target] ||
      !state.bindingModels[target] ||
      (target === "backend" &&
        state.mandateRequired &&
        (!state.mandate ||
          state.mandate.revoked ||
          !state.mandate.authorizationID ||
          state.mandate.sessionID !== state.bindings[target])) ||
      (target === "lucy" &&
        (!state.reviewCandidate ||
          state.reviewCandidate !== (state.column === "lucy-plan" ? state.planRef : state.candidateRef)))
    )
      return yield* mismatch()
    const child = yield* store.get(SessionSchema.ID.make(state.bindings[target]!))
    const authority = yield* store.get(SessionSchema.ID.make(state.authoritySessionID))
    if (
      !child ||
      !authority ||
      !child.parentID ||
      !child.agent ||
      !child.model ||
      child.agent !== target ||
      child.parentID !== authority.id ||
      authority.agent !== "maestro" ||
      authority.projectID !== child.projectID ||
      !isDeepStrictEqual(child.model, state.bindingModels[target])
    )
      return yield* mismatch()
    const binding: BoundSeat = {
      id: child.id,
      parentID: child.parentID,
      agent: child.agent,
      model: child.model,
      projectID: child.projectID,
      location: child.location,
    }
    yield* check(store, binding)
    const intent: Delivery = {
      eventID,
      binding,
      body: BoardNative.deliveryBody(eventID, event, state),
      ...(target === "backend" && state.mandateRequired ? { mandateID: state.mandate?.id } : {}),
    }
    return {
      intent,
      scope: {
        projectID: event.projectID,
        issueID: event.issueID,
        revision: event.revision,
        sequence: row.seq,
        authoritySessionID: state.authoritySessionID,
      },
      reply: yield* completed(db, store, intent, Effect.void),
    }
  })
