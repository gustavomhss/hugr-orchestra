export * as BoardNativeReview from "./board-native-review"
import { isDeepStrictEqual } from "node:util"
import { and, eq } from "drizzle-orm"
import { Effect, Schema } from "effect"
import { ToolFailure } from "@orchestra/llm"
import { AgentV2 } from "@orchestra/core/agent"
import { Board } from "@orchestra/core/board/board"
import { BoardProjectTable, BoardIssueTable, BoardQuestionTable, BoardDecisionTable } from "@orchestra/core/board/sql"
import { EventV2 } from "@orchestra/core/event"
import { BoardReviewSession } from "@orchestra/core/board/review-session"
import { BoardWorkflowMandate } from "@orchestra/core/board/workflow-mandate"
import { SessionV2, SessionSubagentModels } from "@orchestra/core/session"
import { Board as BoardSchema } from "@orchestra/schema/board"
import type { NativeAction, Writer } from "@orchestra/schema/board"
import type { Model } from "@orchestra/schema/model"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import type { MaestroChainTools } from "./tools/chain"
import { MaestroReviewRecords } from "./tools/review-records"
import { MaestroReviewTools } from "./tools/review"
import { GovernanceRecordsV2 } from "./governance/records"
import { WorkflowAdmissionV2 } from "./governance/workflow-admission"
import { ReviewPRConcurrencyV2 } from "./tools/review-pr-concurrency"
import { MaestroReviewOutput } from "./tools/review-output"
import { WorkflowReviewV2 } from "./workflow/review"
import { WorkflowRecordsV2 } from "./workflow/records"
import type { MaestroWorkflowHostV2 } from "./workflow/host"
type Services = MaestroChainTools.Services & {
  board: Pick<Board.Interface, "nativeState" | "nativeCommand">
  sessions: Pick<SessionV2.Interface, "create">
  models: Pick<SessionSubagentModels.Interface, "assertChild" | "assert">
  review: Pick<ReturnType<typeof MaestroReviewTools.runtime>, "governed">
  workflow?: Pick<MaestroWorkflowHostV2.Interface, "resolveHeld">
}
const deny = (message: string) => new ToolFailure({ message: `Board review HOLD: ${message}` })
const requestOnce = Effect.fn("BoardNativeReview.request")(function* (
  services: Services,
  input: { eventID: string; validationRecordID: string; model: Model.Ref; tier?: string; profile?: string },
) {
  const row = yield* GovernanceRecordsV2.row(services.db, input.eventID)
  if (!row || row.type !== EventV2.versionedType(BoardSchema.Event.NativeEvent.type, 1))
    return yield* deny("Missing native review transition")
  const event = Schema.decodeUnknownSync(BoardSchema.Event.NativeEvent.data)(row.data)
  const stage =
    event.action.kind === "result" && event.action.outcome === "plan-ready" && event.to === "lucy-plan"
      ? ("plan" as const)
      : event.action.kind === "result" && event.action.outcome === "backend-ready" && event.to === "lucy-code"
        ? ("code" as const)
        : undefined
  if (!stage || event.action.kind !== "result" || !event.action.candidateRef)
    return yield* deny("Event is not a review dispatch")
  const candidateRef = event.action.candidateRef,
    receiptRef = event.action.receiptRef
  const project = yield* services.db
    .select()
    .from(BoardProjectTable)
    .where(eq(BoardProjectTable.id, event.projectID))
    .get()
    .pipe(Effect.orDie)
  const issue = yield* services.db
    .select()
    .from(BoardIssueTable)
    .where(and(eq(BoardIssueTable.id, event.issueID), eq(BoardIssueTable.project_id, event.projectID)))
    .get()
    .pipe(Effect.orDie)
  if (!project || !issue || row.aggregate_id !== `board-native:${project.id}`)
    return yield* deny("Board review scope unavailable")
  const live = Effect.gen(function* () {
    const p = yield* services.db
        .select()
        .from(BoardProjectTable)
        .where(eq(BoardProjectTable.id, project.id))
        .get()
        .pipe(Effect.orDie),
      i = yield* services.db
        .select()
        .from(BoardIssueTable)
        .where(eq(BoardIssueTable.id, issue.id))
        .get()
        .pipe(Effect.orDie)
    if (!p || !i || p.status !== "active" || p.github_repo !== null || i.paused || i.hold_before_merge)
      return yield* deny("Card held")
    const s = yield* services.board.nativeState(project.key, issue.number).pipe(Effect.mapError((e) => deny(e.message)))
    if (
      !s ||
      s.column !== event.to ||
      s.decisionID ||
      (stage === "plan"
        ? s.planRef !== candidateRef
        : s.candidateRef !== candidateRef ||
          s.backendRef !== receiptRef ||
          !s.mandate ||
          s.mandate.revoked ||
          !s.mandate.authorizationID)
    )
      return yield* deny("Review candidate no longer current")
    const q = yield* services.db
      .select()
      .from(BoardQuestionTable)
      .where(
        and(
          eq(BoardQuestionTable.issue_id, issue.id),
          eq(BoardQuestionTable.project_id, project.id),
          eq(BoardQuestionTable.status, "open"),
          eq(BoardQuestionTable.blocking, true),
        ),
      )
      .get()
      .pipe(Effect.orDie)
    if (q) return yield* deny("Owner decision pending")
    if (s.resolvedDecisionID) {
      const d = yield* services.db
        .select()
        .from(BoardDecisionTable)
        .where(eq(BoardDecisionTable.id, s.resolvedDecisionID))
        .get()
        .pipe(Effect.orDie)
      if (!d || d.overturned_by_id !== null) return yield* deny("Owner decision superseded")
    }
    return s
  })
  const state = yield* live
  if (!state.planRef) return yield* deny("Missing native plan")
  const plan = yield* GovernanceRecordsV2.readWorkflowRevision(services.db, state.planRef).pipe(
    Effect.mapError((e) => deny(e.reason)),
  )
  if (
    plan.revision !== "v4" ||
    plan.sessionID !== state.authoritySessionID ||
    plan.upstreamAttribution.dispatch.boardProjectID !== project.id ||
    plan.upstreamAttribution.dispatch.issueID !== issue.id
  )
    return yield* deny("Plan/card mismatch")
  yield* WorkflowAdmissionV2.upstream(services, plan)
  const validation = yield* GovernanceRecordsV2.readValidation(services.db, input.validationRecordID),
    parent = yield* services.store.get(plan.upstreamAttribution.parentSessionID)
  if (
    !validation ||
    !parent ||
    parent.agent !== "maestro" ||
    parent.time.archived !== undefined ||
    validation.sessionID !== parent.id ||
    validation.projectID !== parent.projectID ||
    validation.planRevisionID !== plan.id ||
    validation.outcome !== "VALID" ||
    (stage === "code" && state.mandate?.validationRef !== validation.id)
  )
    return yield* deny("Validation is not the current plan/card")
  const codeHold =
    stage === "code"
      ? yield* Effect.gen(function* () {
          const hold = yield* GovernanceRecordsV2.row(services.db, receiptRef)
          if (!hold || hold.type !== EventV2.versionedType(MaestroEvent.Task.WorkflowReviewHeldV2.type, 2))
            return yield* deny("Native held candidate missing")
          const data = Schema.decodeUnknownSync(MaestroEvent.Task.WorkflowReviewHeldV2.data)(hold.data)
          const bound = yield* WorkflowRecordsV2.read(services.db, data.executionSessionID).pipe(
            Effect.mapError((e) => deny(e.reason)),
          )
          if (
            !bound ||
            !("origin" in bound) ||
            bound.token !== data.token ||
            bound.executionSessionID !== state.bindings.backend ||
            bound.origin.mandateID !== state.mandate?.id ||
            data.candidate.validationRecordID !== validation.id ||
            data.candidate.planRevisionID !== plan.id ||
            `${data.candidate.validationRecordID}:${data.candidate.tree}:${data.candidate.sha256}` !== candidateRef
          )
            return yield* deny("Held candidate belongs to another mandate")
          yield* BoardWorkflowMandate.current(services.db, bound, true).pipe(Effect.mapError((e) => deny(e.reason)))
          return { data, bound, settlement: { assistantMessageID: data.assistantMessageID, expected: data.expected } }
        })
      : undefined
  let leadID: SessionV2.ID | undefined
  let finalGuard: Effect.Effect<void, ToolFailure> | undefined
  let exactBindID: string | undefined
  const makeGuard = (lead: SessionV2.ID) =>
    Effect.gen(function* () {
      const current = yield* live
      if (
        current.bindings.lucy !== lead ||
        current.reviewCandidate !== candidateRef ||
        !isDeepStrictEqual(current.bindingModels.lucy, input.model) ||
        current.planRef !== plan.id ||
        (codeHold && current.mandate?.id !== codeHold.bound.origin.mandateID)
      )
        return yield* deny("Cold review binding superseded")
      if (codeHold)
        yield* BoardWorkflowMandate.current(services.db, codeHold.bound, true).pipe(
          Effect.mapError((e) => deny(e.reason)),
        )
    })
  const origin: MaestroReviewTools.BoardReviewOrigin = {
    identity: GovernanceRecordsV2.hash([input.eventID, input.model]),
    model: input.model,
    bindLead: ({ lead, parentID, validationRecordID, stage: roundStage, artifact }) =>
      Effect.gen(function* () {
        if (
          parentID !== parent.id ||
          validationRecordID !== validation.id ||
          roundStage !== stage ||
          !input.model.providerID ||
          !input.model.id
        )
          return yield* deny("Native review request changed")
        if (
          codeHold &&
          (!isDeepStrictEqual([...artifact.changedPaths].sort(), [...codeHold.data.candidate.changedPaths].sort()) ||
            artifact.headSHA !== codeHold.data.candidate.tree ||
            artifact.sha256 !== codeHold.data.candidate.sha256 ||
            artifact.baseSHA !== codeHold.data.candidate.base ||
            artifact.worktree !== codeHold.data.candidate.worktree)
        )
          return yield* deny("Review artifact differs from original held bytes")
        const s = yield* live
        if (s.revision !== event.revision && !(s.bindings.lucy === lead && s.reviewCandidate === candidateRef))
          return yield* deny("Review dispatch superseded")
        yield* services.models.assertChild(parent.id, input.model).pipe(Effect.mapError((e) => deny(String(e))))
        yield* BoardReviewSession.reserve(services.db, services.events, {
          sessionID: lead,
          leadSessionID: lead,
          parentSessionID: parent.id,
          authoritySessionID: parent.id,
          projectID: parent.projectID,
          boardProjectID: project.id,
          issueID: issue.id,
          dispatchEventID: input.eventID,
          validationRecordID: validation.id,
          candidateRef,
          stage,
          model: input.model,
        }).pipe(Effect.mapError((e) => deny(e.reason)))
        const child = yield* services.sessions
          .create(
            {
              id: lead,
              parentID: parent.id,
              agent: AgentV2.ID.make("lucy"),
              model: input.model,
              location: parent.location,
            },
            { inheritParentPlacement: true, beforeCommit: live.pipe(Effect.asVoid, Effect.orDie) },
          )
          .pipe(Effect.mapError((e) => deny(String(e))))
        if (
          child.id !== lead ||
          child.parentID !== parent.id ||
          child.agent !== "lucy" ||
          child.projectID !== parent.projectID ||
          !isDeepStrictEqual(child.model, input.model) ||
          !isDeepStrictEqual(child.location, parent.location) ||
          child.time.archived !== undefined
        )
          return yield* deny("Cold review Session placement/model mismatch")
        yield* services.models.assert(lead, input.model).pipe(Effect.mapError((e) => deny(String(e))))
        const commandID = `review-bind-${GovernanceRecordsV2.hash([input.eventID, lead, artifact.headSHA, input.model])}`
        const now = yield* live
        if (now.bindings.lucy !== lead || now.reviewCandidate !== candidateRef) {
          const actor: Writer = {
            kind: "seat",
            seat: "maestro",
            sessionID: parent.id,
            messageID: null,
            callID: null,
            model: parent.model ?? null,
          }
          yield* services.board
            .nativeCommand(
              {
                project: project.key,
                number: issue.number,
                commandID,
                expectedRevision: now.revision,
                action: { kind: "bind", seat: "lucy", sessionID: lead, model: input.model },
              },
              actor,
            )
            .pipe(Effect.mapError((e) => deny(e.message)))
        }
        const rows = yield* services.db
          .select()
          .from(EventV2.EventTable)
          .where(eq(EventV2.EventTable.aggregate_id, `board-native:${project.id}`))
          .all()
          .pipe(Effect.orDie)
        const binds = rows.filter(
          (r) =>
            r.type === EventV2.versionedType(BoardSchema.Event.NativeEvent.type, 1) && r.data.commandID === commandID,
        )
        if (binds.length !== 1) return yield* deny("Unique cold review bind event missing")
        const bind = Schema.decodeUnknownSync(BoardSchema.Event.NativeEvent.data)(binds[0].data)
        if (
          bind.issueID !== issue.id ||
          bind.action.kind !== "bind" ||
          bind.action.seat !== "lucy" ||
          bind.action.sessionID !== lead ||
          !isDeepStrictEqual(bind.action.model, input.model)
        )
          return yield* deny("Cold review bind event differs")
        exactBindID = binds[0].id
        const guard = makeGuard(lead)
        yield* guard
        leadID = lead
        finalGuard = guard
        return {
          guard,
          authority: {
            dispatchEventID: input.eventID,
            bindEventID: binds[0].id,
            reviewerSessionID: lead,
            boardProjectID: project.id,
            issueID: issue.id,
            candidateRef,
            model: input.model,
          },
        }
      }),
  }
  const prior =
    stage === "plan"
      ? yield* MaestroReviewRecords.findReview(services, parent.id, validation.id, validation.workCardHash)
      : yield* WorkflowReviewV2.receipt(services.db, parent.id, validation.id, codeHold!.data.candidate.tree).pipe(
          Effect.map((row) => (row ? { id: row.id, ...row.data } : undefined)),
        )
  const output = yield* Effect.gen(function* () {
    if (prior) {
      const attestation = yield* MaestroReviewRecords.boardOrigin(services.db, prior.id)
      if (
        !attestation ||
        attestation.dispatchEventID !== input.eventID ||
        !isDeepStrictEqual(attestation.model, input.model)
      )
        return yield* deny("Existing review has no exact Board origin")
      const lead = SessionV2.ID.make(attestation.reviewerSessionID)
      yield* MaestroReviewRecords.verifyBoardOrigin(
        services,
        prior.id,
        {
          sessionID: parent.id,
          boardProjectID: project.id,
          issueID: issue.id,
          stage,
          validationRecordID: validation.id,
          candidateRef,
          reviewerSessionID: lead,
          model: input.model,
        },
        stage === "code" ? receiptRef : undefined,
      )
      leadID = lead
      exactBindID = attestation.bindEventID
      finalGuard = makeGuard(lead)
      yield* finalGuard
      return MaestroReviewOutput.recorded(prior, prior.verdict + ": " + prior.id, lead)
    }
    return yield* services.review.governed(
      {
        validationRecordID: validation.id,
        workCard: validation.workCard,
        reviewMethodVersion: "review-v2",
        stage,
        ...(input.tier ? { tier: input.tier } : {}),
        ...(input.profile ? { profile: input.profile } : {}),
      },
      parent.id,
      origin,
    )
  })

  if (
    !leadID ||
    !finalGuard ||
    output.record.schema !== "maestro-review-result-v1" ||
    output.record.childSessionID !== leadID
  )
    return yield* deny("No native receipt from the bound cold review")
  yield* finalGuard
  const receipt = yield* WorkflowRecordsV2.review(services.db, output.record.reviewReceiptID)
  if (
    !receipt ||
    receipt.sessionID !== parent.id ||
    receipt.validationRecordID !== validation.id ||
    receipt.projectID !== parent.projectID ||
    receipt.reviewerID !== "lucy" ||
    receipt.verdict !== output.record.verdict ||
    receipt.stage !== stage ||
    receipt.workCardHash !== validation.workCardHash ||
    (codeHold &&
      (receipt.artifact.headSHA !== codeHold.data.candidate.tree ||
        receipt.artifact.sha256 !== codeHold.data.candidate.sha256))
  )
    return yield* deny("Review receipt is not exact")
  const receiptID = output.record.reviewReceiptID
  yield* MaestroReviewRecords.verifyBoardOrigin(
    services,
    receiptID,
    {
      sessionID: parent.id,
      boardProjectID: project.id,
      issueID: issue.id,
      stage,
      validationRecordID: validation.id,
      candidateRef,
      reviewerSessionID: leadID,
      model: input.model,
    },
    stage === "code" ? receiptRef : undefined,
  )
  const entries = yield* services.store.entries(leadID).pipe(Effect.mapError((e) => deny(e.message)))
  const originReceipt = yield* MaestroReviewRecords.boardOrigin(services.db, receiptID)
  if (
    !originReceipt ||
    !exactBindID ||
    originReceipt.sessionID !== parent.id ||
    originReceipt.boardProjectID !== project.id ||
    originReceipt.issueID !== issue.id ||
    originReceipt.dispatchEventID !== input.eventID ||
    originReceipt.bindEventID !== exactBindID ||
    originReceipt.reviewerSessionID !== leadID ||
    originReceipt.candidateRef !== candidateRef ||
    originReceipt.validationRecordID !== validation.id ||
    originReceipt.stage !== stage ||
    !isDeepStrictEqual(originReceipt.model, input.model)
  )
    return yield* deny("Native receipt origin mismatch")

  const recorded = entries
    .map((e) => e.message)
    .findLast(
      (msg) =>
        msg.type === "assistant" &&
        msg.id === originReceipt.assistantMessageID &&
        msg.agent === "lucy" &&
        msg.content.some(
          (part) =>
            part.type === "tool" &&
            part.name === MaestroReviewTools.names.review &&
            part.id === originReceipt.toolCallID &&
            part.state.status === "completed" &&
            part.state.structured?.reviewReceiptID === receiptID,
        ),
    )
  if (!recorded) return yield* deny("Missing actual Lucy receipt-producing tool reply")
  const actor: Writer = {
    kind: "seat",
    seat: "lucy",
    sessionID: leadID,
    messageID: recorded.id,
    callID: originReceipt.toolCallID,
    model: input.model,
  }
  if (receipt.verdict === "REJECT") return { disposition: "escalate" as const, receiptID, actor }
  let pass = receipt.verdict === "APPROVE"
  if (codeHold) {
    if (!services.workflow) return yield* deny("Native held arm host unavailable")
    const resolved = yield* services.workflow
      .resolveHeld({
        executionSessionID: codeHold.data.executionSessionID,
        settlement: codeHold.settlement,
        expectedBoard: {
          holdID: receiptRef,
          codeReviewID: receiptID,
          dispatchEventID: originReceipt.dispatchEventID,
          bindEventID: originReceipt.bindEventID,
          candidateRef,
        },
      })
      .pipe(Effect.mapError((e) => deny(e.reason)))
    if (
      resolved.holdID !== receiptRef ||
      resolved.codeReviewID !== receiptID ||
      !isDeepStrictEqual(resolved.candidate, codeHold.data.candidate)
    )
      return yield* deny("Resolved arm proof differs")
    if(receipt.verdict==="APPROVE" && resolved.disposition!=="complete")return {disposition:"escalate" as const,receiptID,actor}
    pass = receipt.verdict === "APPROVE" && resolved.disposition === "complete"
    if (receipt.verdict === "FIX_FIRST" && resolved.disposition !== "repair")
      return yield* deny("FIX_FIRST did not return original arm for repair")
  }
  yield* finalGuard
  const action = {
    kind: "result",
    outcome: pass ? "review-pass" : "review-fix",
    sessionID: leadID,
    receiptRef,
    candidateRef,
  } satisfies Extract<NativeAction, { kind: "result" }>
  return {
    disposition: pass ? ("pass" as const) : ("repair" as const),
    action: { ...action, receiptRef: receiptID },
    actor,
    receiptID,
  }
})

export const request = (services: Parameters<typeof requestOnce>[0], input: Parameters<typeof requestOnce>[1]) =>
  ReviewPRConcurrencyV2.withCandidate("board-review:" + input.eventID, () => requestOnce(services, input))
