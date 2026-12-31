import { Board } from "@orchestra/core/board/board"
import { BoardNotFoundError, BoardRefusedError } from "@orchestra/protocol/groups/board"
import { Effect, Option } from "effect"
import { BoardPlanningHost } from "@orchestra/core/board/planning-host"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import { Api } from "../api"

export const BoardHandler = HttpApiBuilder.group(Api, "server.board", (handlers) =>
  Effect.gen(function* () {
    const board = yield* Board.Service
    const planning=yield* Effect.serviceOption(BoardPlanningHost.Service)

    return handlers
      .handle('board.nativeScopeOptions',ctx=>process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_SCOPE!=='1'?Effect.succeed({coreProjectID:ctx.params.coreProjectID,projectID:null,through:null,availability:'disabled' as const,reason:null,authorities:[],candidates:[]}):board.nativeScopeOptions(ctx.params.coreProjectID).pipe(mapErrors))
      .handle('board.nativeScope',ctx=>process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_SCOPE!=='1'?Effect.fail(new BoardRefusedError({message:'Native campaign and sprint scope is disabled.'})):board.nativeScope(ctx.params.coreProjectID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeCapture',ctx=>board.nativeCapture(ctx.params.coreProjectID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeAnswer',ctx=>process.env.ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_SCOPE!=='1'?Effect.fail(new BoardRefusedError({message:'Native owner decision input is disabled.'})):board.nativeAnswer(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))

      .handle('board.nativeInsights',ctx=>Option.isNone(planning)?Effect.succeed({coreProjectID:ctx.params.coreProjectID,kind:'unsupported' as const}):planning.value.readInsights(ctx.params.coreProjectID,ctx.query).pipe(mapErrors))
      .handle('board.nativePlan',ctx=>Option.isNone(planning)?Effect.succeed({coreProjectID:ctx.params.coreProjectID,issueID:ctx.params.issueID,through:ctx.query.through,projectID:null,kind:'unsupported' as const}):planning.value.readPlan(ctx.params.coreProjectID,ctx.params.issueID,ctx.query.through).pipe(mapErrors))
      .handle('board.nativePlanning',ctx=>!BoardPlanningHost.enabled()||Option.isNone(planning)?Effect.succeed(BoardPlanningHost.disabled(ctx.params.coreProjectID,ctx.params.issueID)):planning.value.options(ctx.params.coreProjectID,ctx.params.issueID).pipe(mapErrors))
      .handle('board.nativeStage',ctx=>!BoardPlanningHost.enabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native planning staging is disabled.'})):planning.value.stage(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeAdmissionClarify',ctx=>!BoardPlanningHost.startPlanningEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native admission clarification is disabled.'})):planning.value.clarify(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativePlanningStart',ctx=>!BoardPlanningHost.startPlanningEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native planning start is disabled.'})):planning.value.startPlanning(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativePlanReviewStart',ctx=>!BoardPlanningHost.startPlanReviewEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native plan review start is disabled.'})):planning.value.startPlanReview(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativePlanningReconcile',ctx=>!BoardPlanningHost.reconcileEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native planning reconciliation is disabled.'})):planning.value.reconcile(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeTaskPrepare',ctx=>!BoardPlanningHost.taskPrepareEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native Task preparation is disabled.'})):planning.value.prepareTask(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeTaskStart',ctx=>!BoardPlanningHost.startTaskEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native Task start is disabled.'})):planning.value.startTask(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeTaskReconcile',ctx=>!BoardPlanningHost.taskReconcileEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native Task reconciliation is disabled.'})):planning.value.reconcileTask(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeTaskReviewPrepare',ctx=>!BoardPlanningHost.taskReviewPrepareEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native Task review preparation is disabled.'})):planning.value.prepareTaskReview(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeTaskReviewStart',ctx=>!BoardPlanningHost.startTaskReviewEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native Task review start is disabled.'})):planning.value.startTaskReview(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeTaskReviewReconcile',ctx=>!BoardPlanningHost.taskReviewReconcileEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native Task review reconciliation is disabled.'})):planning.value.reconcileTaskReview(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeTaskRepairPrepare',ctx=>!BoardPlanningHost.taskRepairPrepareEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native Task repair preparation is disabled.'})):planning.value.prepareTaskRepair(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeTaskGradeStart',ctx=>!BoardPlanningHost.startTaskGradeEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native Task grade start is disabled.'})):planning.value.startTaskGrade(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeTaskGradeReconcile',ctx=>!BoardPlanningHost.taskGradeReconcileEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native Task grade reconciliation is disabled.'})):planning.value.reconcileTaskGrade(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeTaskAccept',ctx=>!BoardPlanningHost.taskAcceptEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native Task acceptance is disabled.'})):planning.value.acceptTask(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeWPIntegrationPrepare',ctx=>!BoardPlanningHost.wpIntegrationPrepareEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native WP integration preparation is disabled.'})):planning.value.prepareWPIntegration(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeWPAssessmentStart',ctx=>!BoardPlanningHost.startWPAssessmentEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native WP assessment start is disabled.'})):planning.value.startWPAssessment(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeWPAssessmentReconcile',ctx=>!BoardPlanningHost.wpAssessmentReconcileEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native WP assessment reconciliation is disabled.'})):planning.value.reconcileWPAssessment(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeWPClose',ctx=>!BoardPlanningHost.wpCloseEnabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native WP closure is disabled.'})):planning.value.closeWP(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
      .handle('board.nativeProject',ctx=>board.nativeProject(ctx.params.coreProjectID).pipe(mapErrors))
      .handle('board.nativeJournal',ctx=>board.nativeJournal(ctx.params.coreProjectID,ctx.params.issueID,ctx.query).pipe(mapErrors))

      .handle("board.create", (ctx) => board.issue(
        { ...ctx.payload, project: ctx.params.key, reason: "Created by the owner." },
        { kind: "owner", seat: null, sessionID: null, messageID: null, callID: null, model: null },
      ).pipe(mapErrors))
      .handle("board.execution", (ctx) => board.execution(ctx.params.key, ctx.params.number).pipe(mapNotFound))
      .handle("board.list", (ctx) => board.summaries({ archived: ctx.query.archived }))
      .handle("board.get", (ctx) => board.snapshot(ctx.params.key).pipe(mapNotFound))
      .handle("board.issue", (ctx) => board.issuePage(ctx.params.key, ctx.params.number).pipe(mapNotFound))
      .handle("board.activity", (ctx) => board.activity(ctx.params.key, ctx.query.since).pipe(mapNotFound))
      .handle("board.spend", (ctx) => board.spend(ctx.params.key).pipe(mapNotFound))
      .handle("board.decisions", (ctx) => board.decisions(ctx.params.key).pipe(mapNotFound))
      .handle("board.proof", (ctx) => board.proof(ctx.params.key, ctx.params.number).pipe(mapNotFound))
      .handle("board.decisionChange", (ctx) => board.changeDecision(ctx.params.key, ctx.params.id, ctx.payload).pipe(mapErrors))
      .handle("board.settings", (ctx) => board.settings(ctx.params.key, ctx.payload, "owner").pipe(mapErrors))
      .handle("board.answer", (ctx) => board.answer(ctx.params.key, ctx.params.id, ctx.payload).pipe(mapErrors))
      .handle("board.note", (ctx) => board.note(ctx.params.key, ctx.params.number, ctx.payload).pipe(mapErrors))
      .handle("board.attach", (ctx) => board.attach(ctx.params.key, ctx.params.number, ctx.payload).pipe(mapErrors))
      .handle("board.noteEdit", (ctx) =>
        board.editNote(ctx.params.key, ctx.params.number, ctx.params.id, ctx.payload).pipe(mapErrors),
      )
      .handle("board.noteDelete", (ctx) => board.deleteNote(ctx.params.key, ctx.params.number, ctx.params.id).pipe(mapErrors))
      .handle("board.attachmentRemove", (ctx) =>
        board.removeAttachment(ctx.params.key, ctx.params.number, ctx.params.id).pipe(mapErrors),
      )
      .handle("board.undo", (ctx) => board.undo(ctx.params.key, ctx.params.id).pipe(mapErrors))
      .handle("board.pause", (ctx) => board.pause(ctx.params.key, ctx.payload).pipe(mapErrors))
      .handle("board.resume", (ctx) => board.resume(ctx.params.key).pipe(mapErrors))
      .handle("board.archive", (ctx) => board.archive(ctx.params.key).pipe(mapErrors))
      .handle("board.unarchive", (ctx) => board.unarchive(ctx.params.key).pipe(mapErrors))
      .handle("board.githubSync", (ctx) => board.sync(ctx.params.key).pipe(mapErrors))
      .handle("board.pauseIssue", (ctx) => board.pauseIssue(ctx.params.key, ctx.params.number).pipe(mapErrors))
      .handle("board.resumeIssue", (ctx) => board.resumeIssue(ctx.params.key, ctx.params.number).pipe(mapErrors))
      .handle("board.hold", (ctx) => board.hold(ctx.params.key, ctx.params.number, ctx.payload).pipe(mapErrors))
      .handle("board.accept", (ctx) => board.accept(ctx.params.key, ctx.params.number).pipe(mapErrors))
      .handle("board.decline", (ctx) => board.decline(ctx.params.key, ctx.params.number).pipe(mapErrors))
  }),
)

function mapNotFound<A, R>(effect: Effect.Effect<A, Board.NotFoundError, R>) {
  return effect.pipe(Effect.mapError((error) => new BoardNotFoundError({ message: error.message })))
}

// Core errors become the protocol's tagged errors so the HTTP layer can set 404 and 409.
function mapErrors<A, R>(effect: Effect.Effect<A, Board.Error, R>) {
  return effect.pipe(
    Effect.mapError((error) =>
      error._tag === "Board.NotFoundError"
        ? new BoardNotFoundError({ message: error.message })
        : new BoardRefusedError({ message: error.message }),
    ),
  )
}
