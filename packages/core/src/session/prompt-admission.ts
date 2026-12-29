import { Effect, Semaphore } from "effect"
import type { Database } from "../database/database"
import { EventV2 } from "../event"
import type { Interface, NotFoundError, PromptConflictError, BusyError } from "../session"
import { BoardReviewSession } from "../board/review-session"
import { BoardPlanningSession } from "../board/planning-session"
import { BoardNative } from "../board/native"
import { BoardTaskWorkflowMandate } from "../board/task-workflow-mandate"
import { BoardWorkflowMandate } from "../board/workflow-mandate"
import { SessionMessage } from "./message"
import { SessionInput } from "./input"
import { SessionRevert } from "./revert"
import { SessionStore } from "./store"
import { SessionSchema } from "./schema"
import type { SessionExecution } from "./execution"
import type { SessionHooks } from "./hooks"
import { PromptBlockedError } from "./error"
import { resolvePrompt } from "./resolve-prompt"

type Dependencies = {
  db: Database.Interface["db"]
  events: EventV2.Interface
  store: SessionStore.Interface
  hooks: ReturnType<typeof SessionHooks.make<NotFoundError>>
  execution: SessionExecution.Interface
  topology: ReturnType<typeof Semaphore.makeUnsafe>
  closing: Map<SessionSchema.ID, object>
  get: Interface["get"]
  exclusive: <A, E>(session: Pick<SessionSchema.Info, "id">, effect: Effect.Effect<A, E>) => Effect.Effect<A, E | BusyError>
  NotFoundError: typeof NotFoundError
  PromptConflictError: typeof PromptConflictError
  BusyError: typeof BusyError
}
export function makePromptAdmission({
  db, events, store, hooks, execution, topology, closing, get, exclusive,
  NotFoundError, PromptConflictError, BusyError,
}: Dependencies): Interface["prompt"] {
  return Effect.fn("V2Session.prompt")((input: Parameters<Interface["prompt"]>[0], options?: Parameters<Interface["prompt"]>[1]) =>
        Effect.uninterruptibleMask((restore) =>
          Effect.gen(function* () {
            const messageID = input.id ?? SessionMessage.ID.create()
            const prompt = resolvePrompt(input.prompt)
            const delivery = input.delivery ?? "steer"
            if(messageID.startsWith("msg_board_frame_")&&(input.resume!==false||delivery!=="queue"||!options?.beforeCommit||!options?.beforeReconcile))return yield* new PromptBlockedError({sessionID:input.sessionID,reason:"BOARD_FRAME_HOST_REQUIRED",detail:"Board-origin assessment must be admitted by its authorized host."})

            if(BoardNative.isPlanningSession(input.sessionID)&&(input.resume!==false||delivery!=="queue"||!options?.beforeCommit||!options?.beforeReconcile))return yield* new PromptBlockedError({sessionID:input.sessionID,reason:"BOARD_PLANNING_HOST_REQUIRED",detail:"Retained Board planning inputs must be admitted by the authorized host."})
            const taskStage=BoardTaskWorkflowMandate.isStageOptions(options)
            if((taskStage||messageID.startsWith('msg_board_task_'))&&(!taskStage||input.resume!==false||delivery!=='queue'))return yield* new PromptBlockedError({sessionID:input.sessionID,reason:'BOARD_TASK_HOST_STAGE_REQUIRED',detail:'Task inputs are admitted only by the exact authorized Board host.'})
            const expected = { sessionID: input.sessionID, messageID, prompt, delivery }
            const wpStage=BoardPlanningSession.isWPIntegrationStageOptions(options)
            if((wpStage||BoardNative.isWPIntegrationSession(input.sessionID))&&(!wpStage||input.resume!==false||delivery!=='queue'))return yield* new PromptBlockedError({sessionID:input.sessionID,reason:'BOARD_PLANNING_WP_INTEGRATION_HELD',detail:'Exact WP integration host staging required.'})
            if(BoardNative.isTaskReviewSession(input.sessionID)&&(!BoardReviewSession.isTaskStageOptions(options)||input.resume!==false||delivery!=="queue"))return yield* new PromptBlockedError({sessionID:input.sessionID,reason:"BOARD_TASK_REVIEW_HOST_REQUIRED",detail:"Task reviewer requires exact native host authorization."})
            const checkMandate = (taskStage?BoardTaskWorkflowMandate.checkStage(db,expected,options):BoardWorkflowMandate.checkPrompt(db,expected)).pipe(Effect.andThen(BoardNative.isTaskReviewSession(input.sessionID)?BoardReviewSession.checkTaskStage(db,expected,options):BoardReviewSession.checkPrompt(db,expected)),Effect.andThen(BoardPlanningSession.checkPrompt(db,{...expected,resume:input.resume})),Effect.andThen(BoardPlanningSession.checkFramePrompt(db,{...expected,resume:input.resume})),Effect.andThen(wpStage?BoardPlanningSession.checkWPIntegrationStage(db,expected,options):Effect.void),Effect.mapError(error=>new PromptBlockedError({sessionID:input.sessionID,reason:error.reason,detail:"Board mandate does not authorize this input."})))
            yield* checkMandate
            const approval = yield* restore(hooks.prompt({ ...input, id: messageID }))
            const notes = approval?.notes ?? []
            if((wpStage||taskStage||BoardNative.isTaskReviewSession(input.sessionID))&&notes.length)return yield* new PromptBlockedError({sessionID:input.sessionID,reason:'BOARD_TASK_HOOK_CONTEXT_CHANGED',detail:'Task input must match its frozen review context.'})
            const admit = SessionInput.admit(db, events, {
              id: messageID,
              sessionID: input.sessionID,
              prompt,
              ...(notes.length === 0 ? {} : { promptContext: { reminders: [...notes] } }),
              delivery,
            }, options?.beforeCommit, input.resume !== false).pipe(
              Effect.catchCause((cause) => {
                const reason = cause.reasons.length === 1 ? cause.reasons[0] : undefined
                return reason?._tag === "Die" && reason.defect instanceof SessionInput.LifecycleConflict
                  ? new PromptConflictError({ sessionID: input.sessionID, messageID })
                  : Effect.failCause(cause)
              }),
            )
            const ownership = { exclusive: false }
            const admitted = yield* events.transact(Effect.gen(function* () {
              if (closing.has(input.sessionID)) return yield* new NotFoundError({ sessionID: input.sessionID })
              yield* get(input.sessionID)
              yield* checkMandate
              // Reconcile an exact retry before touching staged history.
              if ((yield* SessionInput.find(db, messageID)) || (yield* store.message(messageID))) return yield* SessionInput.reconcileAdmission(admit, options)
              const session = yield* get(input.sessionID)
              if (approval && !SessionStore.samePlacement(approval.session, session)) {
                return yield* new PromptBlockedError({
                  sessionID: session.id,
                  reason: "relay-hook-placement-changed",
                  detail: "The Session moved while evaluating prompt hooks.",
                })
              }
              if (session.revert) {
                if (!ownership.exclusive) return yield* new BusyError({ sessionID: input.sessionID })
                yield* SessionRevert.commit(session).pipe(Effect.provideService(EventV2.Service, events))
              }
              return yield* admit
            }), (transaction) => Effect.gen(function* () {
              const guarded = topology.withPermit(transaction)
              if ((yield* SessionInput.find(db, messageID)) || (yield* store.message(messageID))) return yield* guarded
              if (!(yield* get(input.sessionID)).revert) return yield* guarded
              return yield* exclusive({ id: input.sessionID }, Effect.sync(() => { ownership.exclusive = true }).pipe(
                Effect.andThen(guarded),
              ))
            }))
            if (!SessionInput.equivalent(admitted, expected))
              return yield* new PromptConflictError({ sessionID: input.sessionID, messageID })
            if (options?.afterCommit) yield* options.afterCommit(admitted)
            if (input.resume !== false) yield* execution.wake(admitted.sessionID)
            return admitted
          }),
        ),
      )
}
