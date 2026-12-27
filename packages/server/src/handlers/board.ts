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

      .handle('board.nativeInsights',ctx=>Option.isNone(planning)?Effect.succeed({coreProjectID:ctx.params.coreProjectID,kind:'unsupported' as const}):planning.value.readInsights(ctx.params.coreProjectID,ctx.query).pipe(mapErrors))
      .handle('board.nativePlan',ctx=>Option.isNone(planning)?Effect.succeed({coreProjectID:ctx.params.coreProjectID,issueID:ctx.params.issueID,through:ctx.query.through,projectID:null,kind:'unsupported' as const}):planning.value.readPlan(ctx.params.coreProjectID,ctx.params.issueID,ctx.query.through).pipe(mapErrors))
      .handle('board.nativePlanning',ctx=>!BoardPlanningHost.enabled()||Option.isNone(planning)?Effect.succeed(BoardPlanningHost.disabled(ctx.params.coreProjectID,ctx.params.issueID)):planning.value.options(ctx.params.coreProjectID,ctx.params.issueID).pipe(mapErrors))
      .handle('board.nativeStage',ctx=>!BoardPlanningHost.enabled()||Option.isNone(planning)?Effect.fail(new BoardRefusedError({message:'Native planning staging is disabled.'})):planning.value.stage(ctx.params.coreProjectID,ctx.params.issueID,ctx.payload).pipe(mapErrors))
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
