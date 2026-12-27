export * as BoardNativeSettlement from "./board-native-settlement"

import { isDeepStrictEqual } from "node:util"
import { ToolFailure } from "@orchestra/llm"
import { Effect } from "effect"
import type { Board } from "@orchestra/core/board/board"
import { BoardWorkflowMandate } from "@orchestra/core/board/workflow-mandate"
import { WorkflowRecordsV2 } from "./workflow/records"
import { NativeSession } from "@orchestra/core/board/native-session"
import type { Database } from "@orchestra/core/database/database"
import type { SessionStore } from "@orchestra/core/session"
import type { TaskGovernance } from "@orchestra/core/tool/task-governance"
import type { Writer, NativeAction } from "@orchestra/schema/board"
import type { MaestroWorkflowHostV2 } from "./workflow/host"

/** Actual recorded reply -> actual native typed settlement. Not acceptance or transition authorization. */
export const settle = Effect.fn("BoardNativeSettlement.settle")(function* (
  services: {
    readonly db: Database.Interface["db"]
    readonly board: Pick<Board.Interface, "nativeState">
    readonly store: SessionStore.Interface
    readonly governance: TaskGovernance.Interface
  },
  eventID: string,
  writer: Writer,
) {
  if (
    !services.governance.settleRecorded ||
    writer.kind !== "seat" ||
    !writer.sessionID ||
    !writer.messageID ||
    !writer.seat ||
    !writer.model
  )
    return yield* new ToolFailure({ message: "Native settlement requires recorded host seat authority" })
  const route = yield* NativeSession.committedDelivery(services.db, services.board, services.store, eventID).pipe(
    Effect.catchDefect(() => Effect.fail(new ToolFailure({ message: "Board-native dispatch stale or missing" }))),
  )
  const reply = yield* NativeSession.completed(services.db, services.store, route.intent, route.guard).pipe(
    Effect.mapError((error) => new ToolFailure({ message: String(error) })),
    Effect.catchDefect(() => Effect.fail(new ToolFailure({ message: "Board-native completed reply unavailable" }))),
  )
  if (
    !reply ||
    reply.sessionID !== writer.sessionID ||
    reply.replyID !== writer.messageID ||
    route.intent.binding.agent !== writer.seat ||
    !isDeepStrictEqual(route.intent.binding.model, writer.model)
  )
    return yield* new ToolFailure({ message: "Native settlement writer does not match recorded delivery" })
  const settled = yield* services.governance.settleRecorded({
    executionSessionID: reply.sessionID,
    authoritySessionID: route.intent.binding.parentID,
    promptID: reply.promptID,
    replyID: reply.replyID,
  })
  return {
    provenance: {
      eventID,
      authoritySessionID: route.intent.binding.parentID,
      executionSessionID: reply.sessionID,
      promptID: reply.promptID,
      replyID: reply.replyID,
    },
    settled,
    scope: route.scope,
  }
})

/** A candidate at the native review HOLD is ready for Lucy, never accepted or complete. */
export const backendHeld = Effect.fn("BoardNativeSettlement.backendHeld")(function* (
  services: Parameters<typeof settle>[0] & { readonly workflow: Pick<MaestroWorkflowHostV2.Interface, "observeHeld"> },
  eventID: string,
  writer: Writer,
) {
  if (writer.kind !== "seat" || writer.seat !== "backend")
    return yield* new ToolFailure({ message: "Only the bound backend can offer a held candidate" })
  const deny = (message: string) => new ToolFailure({ message })
  if (!writer.sessionID || !writer.messageID || !writer.model) return yield* deny("Backend reply identity required")
  const bound = yield* WorkflowRecordsV2.read(services.db, writer.sessionID).pipe(
    Effect.mapError((e) => deny(e.reason)),
  )
  const recorded = yield* Effect.gen(function* () {
    if (!bound || !("origin" in bound)) return yield* settle(services, eventID, writer)
    const current = yield* BoardWorkflowMandate.current(services.db, bound).pipe(Effect.mapError((e) => deny(e.reason)))
    const list = yield* BoardWorkflowMandate.dispatches(services.db, bound, current).pipe(
      Effect.mapError((e) => deny(e.reason)),
    )
    const dispatch = list.at(-1)
    if (!dispatch || dispatch.eventID !== eventID) return yield* deny("Backend result dispatch mismatch")
    const historical = yield* NativeSession.historicalDelivery(services.db, services.store, eventID).pipe(
      Effect.catchDefect(() => Effect.fail(deny("Historical reply unavailable"))),
      Effect.mapError((error) => deny(String(error))),
    )
    const reply = historical.reply
    if (
      !reply ||
      reply.promptID !== dispatch.promptID ||
      reply.replyID !== writer.messageID ||
      reply.sessionID !== bound.executionSessionID ||
      historical.intent.binding.parentID !== bound.binding.authoritySessionID ||
      historical.intent.binding.agent !== "backend" ||
      historical.intent.mandateID !== bound.origin.mandateID ||
      !isDeepStrictEqual(historical.intent.binding.model, writer.model) ||
      historical.intent.body !== dispatch.prompt.text ||
      !services.governance.settleRecorded
    )
      return yield* deny("Backend reply does not match authorized dispatch")
    const settled = yield* services.governance.settleRecorded({
      executionSessionID: reply.sessionID,
      authoritySessionID: historical.intent.binding.parentID,
      promptID: reply.promptID,
      replyID: reply.replyID,
    })
    return {
      provenance: {
        eventID,
        authoritySessionID: historical.intent.binding.parentID,
        executionSessionID: reply.sessionID,
        promptID: reply.promptID,
        replyID: reply.replyID,
      },
      scope: { planRef: bound.binding.planRevisionID },
      settled,
    }
  })
  const proof = yield* services.workflow
    .observeHeld({
      executionSessionID: recorded.provenance.executionSessionID,
      assistantMessageID: recorded.provenance.replyID,
    })
    .pipe(Effect.mapError((error) => new ToolFailure({ message: error.reason })))
  if (
    !recorded.scope.planRef ||
    proof.binding.planRevisionID !== recorded.scope.planRef ||
    proof.binding.authoritySessionID !== recorded.provenance.authoritySessionID ||
    proof.binding.executionSessionID !== recorded.provenance.executionSessionID ||
    proof.settlement.assistantMessageID !== recorded.provenance.replyID ||
    proof.candidate.planRevisionID !== recorded.scope.planRef
  )
    return yield* new ToolFailure({ message: "Held candidate does not belong to the Board's approved plan and reply" })
  if (bound && "origin" in bound) {
    yield* BoardWorkflowMandate.current(services.db, bound).pipe(Effect.mapError((e) => deny(e.reason)))
    if (proof.token !== bound.token || !isDeepStrictEqual(proof.binding, bound.binding))
      return yield* deny("Original held arm differs")
  }
  const action = {
    kind: "result",
    outcome: "backend-ready",
    sessionID: recorded.provenance.executionSessionID,
    receiptRef: proof.holdID,
    candidateRef: `${proof.candidate.validationRecordID}:${proof.candidate.tree}:${proof.candidate.sha256}`,
  } satisfies Extract<NativeAction, { kind: "result" }>
  return { action, proof, provenance: recorded.provenance }
})
