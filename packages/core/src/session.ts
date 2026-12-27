export * as SessionV2 from "./session"
export * from "./session/schema"

import { Cause, DateTime, Effect, Layer, Option, Schema, Context, Semaphore, Stream } from "effect"
import { ListAnchor } from "@orchestra/schema/session"
import { eq } from "drizzle-orm"
import { ProjectV2 } from "./project"
import { ModelV2 } from "./model"
import { Location } from "./location"
import { SessionMessage } from "./session/message"
import { BoardReviewSession } from "./board/review-session"
import { BoardPlanningSession } from "./board/planning-session"
import { BoardNative } from "./board/native"
import { BoardTaskWorkflowMandate } from "./board/task-workflow-mandate"
import { BoardWorkflowMandate } from "./board/workflow-mandate"
import { PromptInput } from "@orchestra/schema/prompt-input"
import { EventV2 } from "./event"
import { Database } from "./database/database"
import { SessionProjector } from "./session/projector"
import { SessionTable } from "./session/sql"
import { SessionSchema } from "./session/schema"
import { AbsolutePath, RelativePath } from "./schema"
import { AgentV2 } from "./agent"
import path from "path"
import { SessionRunner } from "./session/runner/index"
import { SessionStore } from "./session/store"
import { makeRead } from "./session/read"
import { makeFork } from "./session/fork"
import { resolvePrompt } from "./session/resolve-prompt"
import { SessionExecution } from "./session/execution"
import type { SessionRunCoordinator } from "./session/run-coordinator"
import { makeGlobalNode } from "./effect/app-node"
import { MessageDecodeError, PromptBlockedError } from "./session/error"
import { SessionEvent } from "./session/event"
import { SessionInput } from "./session/input"
import { ListInput } from "./session/list-input"
import { Snapshot } from "./snapshot"
import { File } from "./file"
import { SessionRevert } from "./session/revert"
import { Revert } from "@orchestra/schema/revert"
import { Global } from "./global"
import { SessionArchive } from "./session/archive"
import { SessionHooks } from "./session/hooks"
import { SessionLifecycle } from "./session/lifecycle"
import { SessionSubagentModels } from "./session/subagent-models"
import type { Permission } from "@orchestra/schema/permission"

export const RevertState = Revert.State
export type RevertState = Revert.State

// get project -> project.locations
//
// get all sessions
//

// - by project
//   - by subpath
// - by workspace (home is special)

export { ListAnchor, ListInput }
// Public through the session entry so product modules need no deep import (R7).
export { SessionStore, SessionInput }
export { SessionRecoveryControl } from "./session/recovery-control"
export { SessionLegacyImport } from "./session/legacy-import"
export { SessionActivity } from "./session/activity"
export { LeanProfilePreferences } from "./session/lean-profile-preferences"
export { LeanProject } from "./session/lean-project"
export { SessionMeeting } from "./session/meeting"
export { MeetingConsolidation } from "./session/meeting-consolidation"
export { SessionTodo } from "./session/todo"
export { SessionCompaction } from "./session/compaction"
export { SessionWorkingMemoryHost } from "./session/working-memory-host"
export { SessionHistory } from "./session/history"
export { SessionDiagnostics } from "./session/diagnostics"
export { SessionEvent, SessionMessage, SessionSubagentModels }

type CreateInput = {
  id?: SessionSchema.ID
  parentID?: SessionSchema.ID
  agent?: AgentV2.ID
  model?: ModelV2.Ref
  location: Location.Ref
}

export class NotFoundError extends Schema.TaggedErrorClass<NotFoundError>()("Session.NotFoundError", {
  sessionID: SessionSchema.ID,
}) {}

/** The Session is running; the operation would interleave with its drain. */
export const BusyError = SessionRunner.BusyError
export type BusyError = SessionRunner.BusyError

export class SkillNotFoundError extends Schema.TaggedErrorClass<SkillNotFoundError>()("Session.SkillNotFoundError", {
  sessionID: SessionSchema.ID,
  skill: Schema.String,
}) {}

/** Compaction or generation could not run: no model, an unsupported API, a provider failure. */
export class RunFailedError extends Schema.TaggedErrorClass<RunFailedError>()("Session.RunFailedError", {
  sessionID: SessionSchema.ID,
  message: Schema.String,
}) {}

/** A Session moves only within its own project. */
export class MoveError extends Schema.TaggedErrorClass<MoveError>()("Session.MoveError", {
  sessionID: SessionSchema.ID,
  directory: Schema.String,
}) {}

export { ContextSnapshotDecodeError, MessageDecodeError, PromptBlockedError } from "./session/error"

export class PromptConflictError extends Schema.TaggedErrorClass<PromptConflictError>()("Session.PromptConflictError", {
  sessionID: SessionSchema.ID,
  messageID: SessionMessage.ID,
}) {}
export const MessageNotFoundError = SessionRevert.MessageNotFoundError
export type MessageNotFoundError = SessionRevert.MessageNotFoundError

export type Error =
  | NotFoundError
  | MessageDecodeError
  | BusyError
  | SkillNotFoundError
  | MoveError
  | RunFailedError
  | PromptConflictError
  | PromptBlockedError

export type CommitOptions = SessionInput.CommitOptions

/** Host-only placement for a new child at its parent's exact Location. */
export interface CreateOptions extends CommitOptions {
  readonly inheritParentPlacement?: boolean
}

export interface Interface {
  readonly list: (input?: ListInput) => Effect.Effect<SessionSchema.Info[]>
  readonly create: (input: CreateInput, options?: CreateOptions) => Effect.Effect<SessionSchema.Info, NotFoundError>
  readonly get: (sessionID: SessionSchema.ID) => Effect.Effect<SessionSchema.Info, NotFoundError>
  readonly archive: (input: { sessionID: SessionSchema.ID; archived: boolean }) => Effect.Effect<void, NotFoundError>
  readonly rename: (input: { sessionID: SessionSchema.ID; title: string }) => Effect.Effect<void, NotFoundError>
  /** Stops the runs of the Session and its children, then deletes them with their history. */
  readonly remove: (sessionID: SessionSchema.ID) => Effect.Effect<void, NotFoundError>
  readonly messages: (input: {
    sessionID: SessionSchema.ID
    limit?: number
    order?: "asc" | "desc"
    cursor?: {
      id: SessionMessage.ID
      direction: "previous" | "next"
    }
  }) => Effect.Effect<SessionMessage.Message[], NotFoundError | MessageDecodeError>
  readonly message: (input: {
    sessionID: SessionSchema.ID
    messageID: SessionMessage.ID
  }) => Effect.Effect<SessionMessage.Message | undefined>
  readonly context: (
    sessionID: SessionSchema.ID,
  ) => Effect.Effect<SessionMessage.Message[], NotFoundError | MessageDecodeError>
  readonly events: (input: {
    sessionID: SessionSchema.ID
    after?: number
  }) => Stream.Stream<SessionEvent.DurableEvent, NotFoundError | EventV2.InvalidDurableEventError>
  readonly history: (input: {
    sessionID: SessionSchema.ID
    after?: number
    limit: number
  }) => Effect.Effect<{ events: ReadonlyArray<SessionEvent.DurableEvent>; hasMore: boolean }, NotFoundError>
  readonly switchAgent: (input: { sessionID: SessionSchema.ID; agent: string }) => Effect.Effect<void, NotFoundError>
  readonly switchModel: (input: {
    sessionID: SessionSchema.ID
    model: ModelV2.Ref
  }) => Effect.Effect<void, NotFoundError>
  readonly getPermission: (sessionID: SessionSchema.ID) => Effect.Effect<Permission.SessionRuleset, NotFoundError>
  readonly setPermission: (input: {
    sessionID: SessionSchema.ID
    permission: Permission.SessionRuleset
  }) => Effect.Effect<Permission.SessionRuleset, NotFoundError>
  readonly prompt: (input: {
    id?: SessionMessage.ID
    sessionID: SessionSchema.ID
    prompt: PromptInput.Prompt
    delivery?: SessionInput.Delivery
    resume?: boolean
  }, options?: SessionInput.PromptCommitOptions) => Effect.Effect<SessionInput.Admitted, NotFoundError | BusyError | PromptConflictError | PromptBlockedError>
  /** Copies the history before `messageID` (and before a staged revert) into a new Session. */
  readonly fork: (input: {
    sessionID: SessionSchema.ID
    messageID?: SessionMessage.ID
  }) => Effect.Effect<SessionSchema.Info, NotFoundError | MessageNotFoundError>
  /** Moves the Session to another directory or workspace of its project. */
  readonly move: (input: {
    sessionID: SessionSchema.ID
    location: Location.Ref
  }) => Effect.Effect<void, NotFoundError | BusyError | MoveError>
  /** Runs a person's shell command in the Session's Location and records it with its output; no turn follows. */
  readonly shell: (input: {
    id?: string
    sessionID: SessionSchema.ID
    command: string
  }) => Effect.Effect<void, NotFoundError | BusyError>
  /** Records a skill's instructions as context, then runs a turn unless `resume` is false. */
  readonly skill: (input: {
    sessionID: SessionSchema.ID
    skill: string
    resume?: boolean
  }) => Effect.Effect<void, NotFoundError | BusyError | SkillNotFoundError>
  /** Records text as synthetic context, then runs a turn unless `resume` is false. */
  readonly synthetic: (input: {
    id?: SessionMessage.ID
    sessionID: SessionSchema.ID
    text: string
    resume?: boolean
  }) => Effect.Effect<SessionMessage.ID, NotFoundError | BusyError>
  /** One tool-less completion of `prompt` after the Session's history; nothing is recorded. */
  readonly generate: (input: {
    sessionID: SessionSchema.ID
    prompt: string
  }) => Effect.Effect<string, NotFoundError | RunFailedError>
  /** Summarizes the history now; false when there was nothing to summarize. */
  readonly compact: (input: {
    sessionID: SessionSchema.ID
  }) => Effect.Effect<boolean, NotFoundError | BusyError | RunFailedError>
  /** Waits until the Session has no active execution. */
  readonly wait: (id: SessionSchema.ID) => Effect.Effect<void, NotFoundError>
  readonly active: Effect.Effect<ReadonlySet<SessionSchema.ID>>
  readonly resume: (sessionID: SessionSchema.ID) => Effect.Effect<void, NotFoundError | RunFailedError | SessionRunner.RunError>
  readonly interrupt: (sessionID: SessionSchema.ID) => Effect.Effect<void>
  /** File changes made by the assistant turns that answer the user message `messageID`. */
  readonly diff: (input: {
    sessionID: SessionSchema.ID
    messageID: SessionMessage.ID
    /** Unchanged lines kept around each hunk. */
    context?: number
  }) => Effect.Effect<readonly File.Diff[], NotFoundError | MessageNotFoundError | Snapshot.Error>
  readonly revert: {
    readonly stage: (input: {
      sessionID: SessionSchema.ID
      messageID: SessionMessage.ID
      files?: boolean
    }) => Effect.Effect<Revert.State, NotFoundError | BusyError | MessageNotFoundError | Snapshot.Error>
    readonly clear: (sessionID: SessionSchema.ID) => Effect.Effect<void, NotFoundError | BusyError | Snapshot.Error>
    readonly commit: (sessionID: SessionSchema.ID) => Effect.Effect<void, NotFoundError | BusyError>
  }
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/Session") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const database = yield* Database.Service
    const db = database.db
    const events = yield* EventV2.Service
    const projects = yield* ProjectV2.Service
    const execution = yield* SessionExecution.Service
    // Topology admission is separate from execution ownership: a running parent may create a Task child.
    const topology = Semaphore.makeUnsafe(1)
    const closing = new Map<SessionSchema.ID, object>()
    const store = yield* SessionStore.Service
    const placement = yield* SessionStore.PlacementService
    const global = yield* Global.Service
    const reads = makeRead({ db, events, store, get: (id) => result.get(id) })

    const hooks = SessionHooks.make({ store, placement, data: global.data, db, get: (id) => result.get(id) })

    // Session execution places the Session and hands over its Location's runner.
    const runner = <A, E>(session: SessionSchema.Info, use: (runner: SessionRunner.Interface) => Effect.Effect<A, E>) =>
      execution.withRunner(session.id, use)

    // Session operations hold the Session as a drain would, so none interleaves with a running turn.
    const exclusive = <A, E>(session: Pick<SessionSchema.Info, "id">, effect: Effect.Effect<A, E>,
      options?: SessionRunCoordinator.ExclusiveOptions) =>
      (options === undefined ? execution.exclusive(session.id, effect) : execution.exclusive(session.id, effect, options)).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.fail(new BusyError({ sessionID: session.id })),
            onSome: Effect.succeed,
          }),
        ),
      )

    // Revert owns the Session before reading its state. Cancelling its caller only detaches the waiter.
    const exclusiveRevert = <A, E>(
      sessionID: SessionSchema.ID,
      use: (session: SessionSchema.Info) => Effect.Effect<A, E>,
    ): Effect.Effect<A, E | NotFoundError | BusyError> =>
      execution
        .exclusive(
          sessionID,
          Effect.gen(function* () {
            const session = yield* result.get(sessionID)
            return yield* use(session)
          }),
        )
        .pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.fail(new BusyError({ sessionID })),
              onSome: Effect.succeed,
            }),
          ),
        )

    const stopped = <A, E>(
      ids: ReadonlyArray<SessionSchema.ID>,
      effect: Effect.Effect<A, E>,
      options?: { readonly discardPending?: boolean },
    ) => SessionLifecycle.stopped(execution, ids, effect, options)

    // A turn after recorded context runs in the background; the request that recorded it does not wait for the turn.
    const resumeDetached = (sessionID: SessionSchema.ID) =>
      execution.resume(sessionID).pipe(
        Effect.catchCause((cause) =>
          Cause.hasInterruptsOnly(cause)
            ? Effect.void
            : Effect.logError("Failed to resume Session", cause).pipe(Effect.annotateLogs({ sessionID })),
        ),
        Effect.forkDetach,
        Effect.asVoid,
      )

    // Info.subpath normalizes both null and an empty stored path to undefined. Admission keeps that distinction.
    const readPlacement = (sessionID: SessionSchema.ID) => db.select({
      projectID: SessionTable.project_id,
      directory: SessionTable.directory,
      workspaceID: SessionTable.workspace_id,
      path: SessionTable.path,
    }).from(SessionTable).where(eq(SessionTable.id, sessionID)).get().pipe(Effect.orDie)

    const create = Effect.fn("V2Session.create")(function* (
      input: CreateInput,
      options?: CreateOptions,
      forkSource?: SessionSchema.ID,
    ) {
        const beforeCommit = options?.beforeCommit
        const inheritParentPlacement = options?.inheritParentPlacement === true
        const sessionID = input.id ?? SessionSchema.ID.create()
        if(BoardNative.isWPIntegrationSession(sessionID)){
          if(forkSource||!options)return yield* new NotFoundError({sessionID})
          yield* BoardPlanningSession.checkWPIntegrationCreate(db,sessionID,input,options).pipe(Effect.mapError(()=>new NotFoundError({sessionID})))
        }
        if(BoardNative.isTaskReviewSession(sessionID)){
          if(!beforeCommit)return yield* new NotFoundError({sessionID})
          yield* BoardReviewSession.checkTaskCreation(db,sessionID,input).pipe(Effect.mapError(()=>new NotFoundError({sessionID})))
        }
        if((input.parentID&&BoardNative.isTaskReviewSession(input.parentID)&&!BoardNative.isTaskReviewSession(sessionID))||(forkSource&&BoardNative.isTaskReviewSession(forkSource)))return yield* new NotFoundError({sessionID})

        if (((BoardNative.isPlanningSession(sessionID)||(yield* BoardWorkflowMandate.isTaskReserved(db,sessionID)))&&!beforeCommit) || (input.parentID&&((yield* BoardPlanningSession.isReserved(db,input.parentID))||(yield* BoardWorkflowMandate.isTaskReserved(db,input.parentID)))) || (forkSource&&((yield* BoardPlanningSession.isReserved(db,forkSource))||(yield* BoardWorkflowMandate.isTaskReserved(db,forkSource))))) return yield* new NotFoundError({sessionID})

        const placementID = forkSource ?? (inheritParentPlacement ? input.parentID : undefined)
        const admitted = yield* topology.withPermit(
          Effect.gen(function* () {
            if (closing.has(sessionID)) return yield* new NotFoundError({ sessionID })
            const recorded = yield* store.get(sessionID)
            if (recorded) return { type: "existing", session: recorded } as const
            const parentID = input.parentID
            if (parentID) {
              if (closing.has(parentID)) return yield* new NotFoundError({ sessionID: parentID })
              yield* result.get(parentID)
            }
            if (inheritParentPlacement && !parentID) return yield* new NotFoundError({ sessionID })
            if (!placementID) return { type: "resolved" } as const
            if (closing.has(placementID)) return yield* new NotFoundError({ sessionID: placementID })
            const placement = yield* readPlacement(placementID)
            if (!placement || placement.directory !== input.location.directory ||
              (placement.workspaceID ?? undefined) !== input.location.workspaceID)
              return yield* new NotFoundError({ sessionID: placementID })
            return { type: "inherited", placementID, placement } as const
          }),
        )
        if (admitted.type === "existing") return admitted.session
        const target = admitted.type === "inherited" ? admitted : {
          type: "resolved" as const,
          project: yield* projects.resolve(input.location.directory),
        }
        if (target.type === "resolved") yield* ProjectV2.record(db, events, target.project)
        const parentID = input.parentID
        const location = target.type === "inherited" ? Location.Ref.make({
          directory: AbsolutePath.make(target.placement.directory),
          ...(target.placement.workspaceID === null ? {} : { workspaceID: target.placement.workspaceID }),
        }) : input.location
        const timestamp = yield* DateTime.now
        const projected = yield* events.transact(
          Effect.gen(function* () {
                if (closing.has(sessionID)) return yield* new NotFoundError({ sessionID })
                const recorded = yield* store.get(sessionID)
                if (recorded) return { type: "existing", session: recorded } as const
                if (parentID) {
                  if (closing.has(parentID)) return yield* new NotFoundError({ sessionID: parentID })
                  yield* result.get(parentID)
                }
                if (target.type === "inherited") {
                  const current = yield* readPlacement(target.placementID)
                  const captured = target.placement
                  if (closing.has(target.placementID) || !current || current.projectID !== captured.projectID ||
                    current.directory !== captured.directory || current.workspaceID !== captured.workspaceID ||
                    current.path !== captured.path)
                    return yield* new NotFoundError({ sessionID: target.placementID })
                }
                return yield* events
                  .publish(
                    SessionEvent.Created,
                    {
                      sessionID,
                      timestamp,
                      projectID: target.type === "inherited" ? target.placement.projectID : target.project.id,
                      location,
                      ...(target.type === "inherited"
                        ? target.placement.path === null ? {} : { subdirectory: RelativePath.make(target.placement.path) }
                        : { subdirectory: RelativePath.make(
                          path.relative(target.project.directory, input.location.directory).replaceAll("\\", "/"),
                        ) }),
                      title: `New session - ${DateTime.formatIso(timestamp)}`,
                      // Optional event keys must be absent, not undefined, to encode.
                      ...(parentID ? { parentID } : {}),
                      ...(input.agent ? { agent: input.agent } : {}),
                      ...(input.model
                        ? {
                            model: {
                              id: ModelV2.ID.make(input.model.id),
                              providerID: input.model.providerID,
                              ...(input.model.variant !== undefined ? { variant: input.model.variant } : {}),
                            },
                          }
                        : {}),
                    },
                    { location, ...(beforeCommit ? { commit: () => beforeCommit } : {}) },
                  )
                  .pipe(
                    Effect.as({ type: "created" } as const),
                    Effect.catchCause((cause) => {
                      const reason = cause.reasons.length === 1 ? cause.reasons[0] : undefined
                      if (reason?._tag !== "Die" || !(reason.defect instanceof SessionProjector.SessionAlreadyProjected)) {
                        return Effect.failCause(cause)
                      }
                      // Concurrent creation lost the projection race. The existing Session identity wins.
                      return store
                        .get(sessionID)
                        .pipe(
                          Effect.flatMap((session) =>
                            session ? Effect.succeed({ type: "existing", session } as const) : Effect.failCause(cause),
                          ),
                        )
                    }),
                  )
          }),
          (transaction) => {
            const related = parentID ?? placementID
            return related ? SessionLifecycle.withParent(related, topology.withPermit(transaction)) : topology.withPermit(transaction)
          },
        )
        if (projected.type === "existing") return projected.session
        // TODO: Restore recorded sessions onto replacement synchronized workspaces in a future API slice.
        const created = yield* result.get(sessionID).pipe(Effect.orDie)
        // `session-start` hooks run once a new Session is stored; their outcome never undoes it.
        yield* hooks.run(created, { operation: "session-start" }).pipe(Effect.exit)
        return created
    })

    const result: Interface = Service.of({
      create: (input, options) => create(input, options),
      get: Effect.fn("V2Session.get")(function* (sessionID) {
        const session = yield* store.get(sessionID)
        if (!session) return yield* new NotFoundError({ sessionID })
        return session
      }),
      archive: Effect.fn("V2Session.archive")(function* (input) {
        if(BoardNative.isTaskReviewSession(input.sessionID)||(yield* BoardPlanningSession.isReserved(db,input.sessionID))||(yield* BoardWorkflowMandate.isTaskReserved(db,input.sessionID)))return yield* new NotFoundError({sessionID:input.sessionID})
        // An archived Session is hidden from every client, so nobody could answer a permission prompt of its run.
        if (!input.archived) {
          if (!(yield* SessionArchive.set(db, events, input)))
            return yield* new NotFoundError({ sessionID: input.sessionID })
          return
        }
        yield* result.get(input.sessionID)
        if (!(yield* stopped([input.sessionID], SessionArchive.set(db, events, input), { discardPending: true })))
          return yield* new NotFoundError({ sessionID: input.sessionID })
      }),
      rename: Effect.fn("V2Session.rename")(function* (input) {
        if (!(yield* SessionLifecycle.rename(db, events, input)))
          return yield* new NotFoundError({ sessionID: input.sessionID })
      }),
      remove: Effect.fn("V2Session.remove")(function* (sessionID) {
        const token = {}
        const marked = new Set<SessionSchema.ID>()
        const initial = [sessionID]
        yield* events.transact(Effect.gen(function* () {
          if (!(yield* SessionLifecycle.remove(db, events, sessionID)))
            return yield* new NotFoundError({ sessionID })
        }).pipe(Effect.asVoid), (transaction) => Effect.uninterruptible(Effect.acquireUseRelease(
          Effect.void,
          () => {
            const run = (ids: ReadonlyArray<SessionSchema.ID>): Effect.Effect<void, NotFoundError> => Effect.suspend(() =>
              topology.withPermit(Effect.gen(function* () {
                yield* result.get(sessionID)
                const covered = [...new Set([...ids, ...(yield* SessionLifecycle.descendants(db, sessionID))])]
                if(covered.some(id=>BoardNative.isNoToolBoardSession(id)))return yield* new NotFoundError({sessionID})
                for(const id of covered)if(BoardNative.isTaskReviewSession(id)||(yield* BoardWorkflowMandate.isTaskReserved(db,id)))return yield* new NotFoundError({sessionID})
                if (covered.some((id) => closing.has(id) && closing.get(id) !== token))
                  return yield* new NotFoundError({ sessionID })
                covered.forEach((id) => { closing.set(id, token); marked.add(id) })
                return covered
              })).pipe(
                Effect.flatMap((covered) => stopped(covered, SessionLifecycle.withTree(db, sessionID, (current) =>
                  current.some((id) => !covered.includes(id))
                    ? Effect.succeed<{ retry: ReadonlyArray<SessionSchema.ID> | undefined }>({ retry: current })
                    : topology.withPermit(transaction).pipe(Effect.as({ retry: undefined })),
                ), { discardPending: true }).pipe(
                  // Every execution/tree hold has settled before expanding ownership. Keep the closing token.
                  Effect.flatMap((outcome) => outcome.retry ? run([...new Set([...covered, ...outcome.retry])]) : Effect.void),
                )),
              ),
            )
            return run(initial)
          },
          () => topology.withPermit(Effect.sync(() => {
            marked.forEach((id) => { if (closing.get(id) === token) closing.delete(id) })
          })),
        )))
      }),
      list: (input) => SessionArchive.list(db, input),
      ...reads.api,
      prompt: Effect.fn("V2Session.prompt")((input, options) =>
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
              yield* result.get(input.sessionID)
              yield* checkMandate
              // Reconcile an exact retry before touching staged history.
              if ((yield* SessionInput.find(db, messageID)) || (yield* store.message(messageID))) return yield* SessionInput.reconcileAdmission(admit, options)
              const session = yield* result.get(input.sessionID)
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
              if (!(yield* result.get(input.sessionID)).revert) return yield* guarded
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
      ),
      fork: Effect.fn("V2Session.fork")(function* (input) {
        if(BoardNative.isTaskReviewSession(input.sessionID)||(yield* BoardPlanningSession.isReserved(db,input.sessionID))||(yield* BoardWorkflowMandate.isTaskReserved(db,input.sessionID))) return yield* new NotFoundError({sessionID:input.sessionID})
        return yield* makeFork({
        db, events, get: (id) => result.get(id), decode: reads.decode,
        create: (source) => create({ location: source.location, agent: source.agent, model: source.model }, undefined, source.id),
        })(input)
      }),
      move: Effect.fn("V2Session.move")(function* (input) {
        if(BoardNative.isTaskReviewSession(input.sessionID)||(yield* BoardPlanningSession.isReserved(db,input.sessionID))||(yield* BoardWorkflowMandate.isTaskReserved(db,input.sessionID))) return yield* new NotFoundError({sessionID:input.sessionID})
        const sessionID = input.sessionID
        const location = input.location
        const destination = { subdirectory: RelativePath.make("") }
        yield* events.transact(Effect.gen(function* () {
          yield* events.publish(SessionEvent.Moved, {
            sessionID, timestamp: yield* DateTime.now, location, subdirectory: destination.subdirectory,
          }, { location })
        }), (transaction) => Effect.uninterruptible(exclusive({ id: sessionID }, SessionStore.withPlacement(store, sessionID, "move",
          Effect.gen(function* () {
            if (closing.has(sessionID)) return yield* new NotFoundError({ sessionID })
            const session = yield* result.get(sessionID)
            const project = yield* projects.resolve(location.directory)
            if (project.id !== session.projectID)
              return yield* new MoveError({ sessionID, directory: location.directory })
            destination.subdirectory = RelativePath.make(path.relative(project.directory, location.directory).replaceAll("\\", "/"))
            yield* transaction
          }),
        ).pipe(Effect.flatMap(Option.match({
          onNone: () => Effect.fail(new BusyError({ sessionID })),
          onSome: Effect.succeed,
        }))))))
      }),
      shell: Effect.fn("V2Session.shell")(function* (input) {
        if(BoardNative.isTaskReviewSession(input.sessionID)||(yield* BoardPlanningSession.isReserved(db,input.sessionID))||(yield* BoardWorkflowMandate.isTaskReserved(db,input.sessionID))) return yield* new NotFoundError({sessionID:input.sessionID})
        const session = yield* result.get(input.sessionID)
        // An interrupt aborts the command, which the runner records as its end; the request itself still succeeds.
        yield* exclusive(
          session,
          runner(session, (runner) => runner.shell({ sessionID: session.id, command: input.command, callID: input.id })),
        ).pipe(
          Effect.catchTags({
            "SessionExecution.MissingSessionError": () => new NotFoundError({ sessionID: session.id }),
            "SessionStore.LocationMismatchError": () => new BusyError({ sessionID: session.id }),
          }),
          Effect.catchCause((cause) => (Cause.hasInterruptsOnly(cause) ? Effect.void : Effect.failCause(cause))),
        )
      }),
      skill: Effect.fn("V2Session.skill")(function* (input) {
        if(BoardNative.isTaskReviewSession(input.sessionID)||(yield* BoardPlanningSession.isReserved(db,input.sessionID))||(yield* BoardWorkflowMandate.isTaskReserved(db,input.sessionID))) return yield* new NotFoundError({sessionID:input.sessionID})
        const session = yield* result.get(input.sessionID)
        const found = yield* exclusive(
          session,
          runner(session, (runner) => runner.skill({ sessionID: session.id, skill: input.skill })),
        ).pipe(Effect.catchTags({
          "SessionExecution.MissingSessionError": () => new NotFoundError({ sessionID: session.id }),
          "SessionStore.LocationMismatchError": () => new BusyError({ sessionID: session.id }),
        }))
        if (!found) return yield* new SkillNotFoundError({ sessionID: session.id, skill: input.skill })
        if (input.resume !== false) yield* resumeDetached(session.id)
      }),
      synthetic: Effect.fn("V2Session.synthetic")(function* (input) {
        if(BoardNative.isTaskReviewSession(input.sessionID)||(yield* BoardPlanningSession.isReserved(db,input.sessionID))||(yield* BoardWorkflowMandate.isTaskReserved(db,input.sessionID))) return yield* new NotFoundError({sessionID:input.sessionID})
        const session = yield* result.get(input.sessionID)
        const messageID = input.id ?? SessionMessage.ID.create()
        yield* exclusive(
          session,
          Effect.gen(function* () {
            yield* events.publish(SessionEvent.Synthetic, {
              sessionID: session.id,
              messageID,
              timestamp: yield* DateTime.now,
              text: input.text,
            })
          }),
        )
        if (input.resume !== false) yield* resumeDetached(session.id)
        return messageID
      }),
      generate: Effect.fn("V2Session.generate")(function* (input) {
        if(BoardNative.isTaskReviewSession(input.sessionID)||(yield* BoardPlanningSession.isReserved(db,input.sessionID))||(yield* BoardWorkflowMandate.isTaskReserved(db,input.sessionID))) return yield* new RunFailedError({sessionID:input.sessionID,message:"Board work is staged only"})
        const session = yield* result.get(input.sessionID)
        return yield* runner(session, (runner) => runner.generate({ sessionID: session.id, prompt: input.prompt })).pipe(
          Effect.mapError((error) => new RunFailedError({ sessionID: session.id, message: messageOf(error) })),
        )
      }),
      switchAgent: Effect.fn("V2Session.switchAgent")(function* (input) {
        if(BoardNative.isTaskReviewSession(input.sessionID)||(yield* BoardPlanningSession.isReserved(db,input.sessionID))||(yield* BoardWorkflowMandate.isTaskReserved(db,input.sessionID))) return yield* new NotFoundError({sessionID:input.sessionID})
        // As a model switch: choosing the agent the Session already has records nothing.
        if ((yield* result.get(input.sessionID)).agent === input.agent) return
        yield* events.publish(SessionEvent.AgentSwitched, {
          sessionID: input.sessionID,
          messageID: SessionMessage.ID.create(),
          timestamp: yield* DateTime.now,
          agent: input.agent,
        })
      }),
      switchModel: Effect.fn("V2Session.switchModel")(function* (input) {
        if(BoardNative.isTaskReviewSession(input.sessionID)||(yield* BoardPlanningSession.isReserved(db,input.sessionID))||(yield* BoardWorkflowMandate.isTaskReserved(db,input.sessionID))) return yield* new NotFoundError({sessionID:input.sessionID})
        const session = yield* result.get(input.sessionID)
        if (
          session.model?.providerID === input.model.providerID &&
          session.model.id === input.model.id &&
          session.model.variant === input.model.variant
        )
          return
        yield* events.publish(SessionEvent.ModelSwitched, {
          sessionID: input.sessionID,
          messageID: SessionMessage.ID.create(),
          timestamp: yield* DateTime.now,
          model: input.model,
        })
      }),
      getPermission: Effect.fn("V2Session.getPermission")(function* (sessionID) {
        yield* result.get(sessionID)
        const row = yield* db.select({ permission: SessionTable.permission }).from(SessionTable).where(eq(SessionTable.id, sessionID)).get().pipe(Effect.orDie)
        return row?.permission ?? []
      }),
      setPermission: Effect.fn("V2Session.setPermission")(function* (input) {
        if(BoardNative.isTaskReviewSession(input.sessionID)||(yield* BoardPlanningSession.isReserved(db,input.sessionID))) return yield* new NotFoundError({sessionID:input.sessionID})
        yield* result.get(input.sessionID)
        const permission = [...input.permission]
        yield* events.publish(SessionEvent.PermissionChanged, { sessionID: input.sessionID, timestamp: yield* DateTime.now, permission })
        return permission
      }),
      compact: Effect.fn("V2Session.compact")(function* (input) {
        if(BoardNative.isTaskReviewSession(input.sessionID)||(yield* BoardPlanningSession.isReserved(db,input.sessionID))||(yield* BoardWorkflowMandate.isTaskReserved(db,input.sessionID))) return yield* new NotFoundError({sessionID:input.sessionID})
        const session = yield* result.get(input.sessionID)
        return yield* exclusive(
          session,
          runner(session, (runner) => runner.compact(session.id)).pipe(
            Effect.mapError((error) => new RunFailedError({ sessionID: session.id, message: messageOf(error) })),
          ),
          { interruptOnCancel: true },
        )
      }),
      wait: Effect.fn("V2Session.wait")(function* (sessionID) {
        yield* result.get(sessionID)
        yield* execution.exclusive(sessionID, Effect.void, { wait: true })
      }),
      active: execution.active,
      resume: Effect.fn("V2Session.resume")(function* (sessionID) {
        if(BoardNative.isTaskReviewSession(sessionID)||BoardNative.isNoToolBoardSession(sessionID)||(yield* BoardWorkflowMandate.isTaskReserved(db,sessionID)))return yield* new RunFailedError({sessionID,message:"Board work is staged only"})
        yield* topology.withPermit(
          Effect.gen(function* () {
            if (closing.has(sessionID)) return yield* new NotFoundError({ sessionID })
            yield* result.get(sessionID)
          }),
        )
        yield* execution
          .resume(sessionID)
          .pipe(Effect.catchTags({
            "SessionExecution.MissingSessionError": () => new NotFoundError({ sessionID }),
            "SessionStore.LocationMismatchError": (error) => new RunFailedError({ sessionID, message: error.message }),
          }))
      }),
      interrupt: Effect.fn("V2Session.interrupt")((sessionID) =>
        Effect.uninterruptible(execution.interrupt(sessionID)),
      ),
      diff: Effect.fn("V2Session.diff")(function* (input) {
        const session = yield* result.get(input.sessionID)
        return yield* placement.provideLocation(session, SessionRevert.diff(input).pipe(
          Effect.provideService(Database.Service, database),
        )).pipe(
          Effect.catchTag("SessionStore.LocationMismatchError", (error) =>
            new Snapshot.Error({ operation: "diff", message: error.message })),
          Effect.mapError((error) => error as NotFoundError | MessageNotFoundError | Snapshot.Error),
        )
      }),
      revert: {
        stage: Effect.fn("V2Session.revert.stage")(function* (input) {
          if(BoardNative.isTaskReviewSession(input.sessionID)||(yield* BoardPlanningSession.isReserved(db,input.sessionID))||(yield* BoardWorkflowMandate.isTaskReserved(db,input.sessionID)))return yield* new NotFoundError({sessionID:input.sessionID})
          return yield* exclusiveRevert(input.sessionID, (session) =>
            placement.provideLocation(session, SessionRevert.stage({ session, messageID: input.messageID, files: input.files }).pipe(
              Effect.provideService(Database.Service, database),
              Effect.provideService(EventV2.Service, events),
            )).pipe(
              Effect.catchTag("SessionStore.LocationMismatchError", (error) =>
                new Snapshot.Error({ operation: "restore", message: error.message })),
              Effect.mapError((error) => error as NotFoundError | MessageNotFoundError | Snapshot.Error),
            ),
          )
        }),
        clear: Effect.fn("V2Session.revert.clear")(function* (sessionID) {
          if(BoardNative.isTaskReviewSession(sessionID)||(yield* BoardPlanningSession.isReserved(db,sessionID))||(yield* BoardWorkflowMandate.isTaskReserved(db,sessionID)))return yield* new NotFoundError({sessionID:sessionID})
          return yield* exclusiveRevert(sessionID, (session) =>
            (session.revert ? placement.provideLocation(session, SessionRevert.clear(session).pipe(
              Effect.provideService(EventV2.Service, events),
            )).pipe(
              Effect.catchTag("SessionStore.LocationMismatchError", (error) =>
                new Snapshot.Error({ operation: "restore", message: error.message })),
              Effect.mapError((error) => error as NotFoundError | Snapshot.Error),
            ) : Effect.void),
          )
        }),
        commit: Effect.fn("V2Session.revert.commit")(function* (sessionID) {
          if(BoardNative.isTaskReviewSession(sessionID)||(yield* BoardPlanningSession.isReserved(db,sessionID))||(yield* BoardWorkflowMandate.isTaskReserved(db,sessionID)))return yield* new NotFoundError({sessionID:sessionID})
          return yield* exclusiveRevert(sessionID, (session) =>
            SessionRevert.commit(session).pipe(Effect.provideService(EventV2.Service, events)),
          )
        }),
      },
    })

    return result
  }),
)

function messageOf(error: unknown) {
  return error instanceof Error && error.message ? error.message : String(error)
}

export const node = makeGlobalNode({
  service: Service,
  layer: layer.pipe(Layer.orDie),
  deps: [
    Database.node,
    EventV2.node,
    ProjectV2.node,
    SessionExecution.node,
    SessionStore.node,
    SessionStore.placementNode,
    SessionProjector.node,
    SessionArchive.node,
    SessionSubagentModels.node,
    Global.node,
  ],
})
