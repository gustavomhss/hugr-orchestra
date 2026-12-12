export * as MoveSession from "./move-session"

import { Context, DateTime, Effect, Layer, Option, Schema } from "effect"
import { makeGlobalNode } from "../effect/app-node"
import { EventV2 } from "../event"
import { Git } from "../git"
import { Location } from "../location"
import { ProjectV2 } from "../project"
import { SessionV2 } from "../session"
import { SessionEvent } from "../session/event"
import { SessionExecution } from "../session/execution"
import { SessionSchema } from "../session/schema"
import { SessionStore } from "../session/store"
import { AbsolutePath, RelativePath } from "../schema"
import { WorkspaceID } from "@orchestra/schema/workspace-id"
import path from "path"

export const Destination = Schema.Struct({
  directory: AbsolutePath,
  workspaceID: Schema.optional(WorkspaceID),
}).annotate({ identifier: "MoveSession.Destination" })
export type Destination = typeof Destination.Type

export const Input = Schema.Struct({
  sessionID: SessionSchema.ID,
  destination: Destination,
  moveChanges: Schema.optional(Schema.Boolean),
}).annotate({ identifier: "MoveSession.Input" })
export type Input = typeof Input.Type

export class DestinationProjectMismatchError extends Schema.TaggedErrorClass<DestinationProjectMismatchError>()(
  "MoveSession.DestinationProjectMismatchError",
  {
    expected: ProjectV2.ID,
    actual: ProjectV2.ID,
  },
) {}

export class ApplyChangesError extends Schema.TaggedErrorClass<ApplyChangesError>()("MoveSession.ApplyChangesError", {
  message: Schema.String,
}) {}

export class CaptureChangesError extends Schema.TaggedErrorClass<CaptureChangesError>()(
  "MoveSession.CaptureChangesError",
  {
    message: Schema.String,
  },
) {}

/** Legacy compatibility type. Session moves retain source changes and no longer emit this error. */
export class ResetSourceChangesError extends Schema.TaggedErrorClass<ResetSourceChangesError>()(
  "MoveSession.ResetSourceChangesError",
  {
    directory: AbsolutePath,
    message: Schema.String,
    cause: Schema.optional(Schema.Defect()),
  },
) {}

export type Error =
  | SessionV2.NotFoundError
  | SessionV2.BusyError
  | DestinationProjectMismatchError
  | CaptureChangesError
  | ApplyChangesError
  | ResetSourceChangesError

export interface Interface {
  readonly moveSession: (input: Input) => Effect.Effect<void, Error>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/ControlPlaneMoveSession") {}

const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const git = yield* Git.Service
    const events = yield* EventV2.Service
    const project = yield* ProjectV2.Service
    const sessions = yield* SessionStore.Service
    const execution = yield* SessionExecution.Service

    const moveSession = Effect.fn("MoveSession.moveSession")(function* (input: Input) {
      const sessionID = input.sessionID
      const target: { value?: { location: Location.Ref; subdirectory: RelativePath } } = {}
      yield* events.transact(Effect.gen(function* () {
        if (!target.value) return
        yield* events.publish(SessionEvent.Moved, { sessionID, timestamp: yield* DateTime.now, ...target.value })
      }), (transaction) => Effect.uninterruptible(Effect.gen(function* () {
        const owned = yield* execution.exclusive(sessionID, SessionStore.withPlacement(sessions, sessionID, "move",
          Effect.gen(function* () {
            const current = yield* sessions.get(sessionID)
            if (!current) return yield* new SessionV2.NotFoundError({ sessionID })
            const directory = input.destination.directory
            const workspaceID = input.destination.workspaceID ?? current.location.workspaceID
            const sameDirectory = current.location.directory === directory
            if (sameDirectory && current.location.workspaceID === workspaceID) return
            const destination = yield* project.resolve(directory)
            if (current.projectID !== destination.id)
              return yield* new DestinationProjectMismatchError({ expected: current.projectID, actual: destination.id })

            const apply = yield* Effect.gen(function* () {
              if (!input.moveChanges || sameDirectory) return
              const source = yield* project.resolve(current.location.directory)
              if (current.projectID !== source.id)
                return yield* new CaptureChangesError({ message: "Source no longer matches the Session's project" })
              if (source.directory === destination.directory) return
              const sourceRepository = yield* git.repo.discover(current.location.directory)
              if (!sourceRepository)
                return yield* new CaptureChangesError({ message: "Source is not a Git repository" })
              const patch = yield* git.change.capture({ repository: sourceRepository, path: current.location.directory })
                .pipe(Effect.mapError((error) => new CaptureChangesError({ message: error.message })))
              if (!patch) return
              const repository = yield* git.repo.discover(directory)
              if (!repository) return yield* new ApplyChangesError({ message: "Destination is not a Git repository" })
              return git.change.apply({ repository, path: directory, changes: patch })
                .pipe(Effect.mapError((error) => new ApplyChangesError({ message: error.message })))
            })

            target.value = {
              location: Location.Ref.make({ directory, ...(workspaceID ? { workspaceID } : {}) }),
              subdirectory: RelativePath.make(path.relative(destination.directory, directory).replaceAll("\\", "/")),
            }
            // Once the patch reaches the destination, a Session interrupt must wait for the move receipt.
            yield* apply ? apply.pipe(Effect.andThen(transaction), Effect.uninterruptible) : transaction
          }),
        ))
        if (Option.isNone(owned) || Option.isNone(owned.value)) return yield* new SessionV2.BusyError({ sessionID })
      })))
    })

    return Service.of({ moveSession })
  }),
)

export const node = makeGlobalNode({
  service: Service,
  layer,
  deps: [Git.node, EventV2.node, ProjectV2.node, SessionStore.node, SessionExecution.node],
})
