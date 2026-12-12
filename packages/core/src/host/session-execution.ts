import { Cause, Effect, Layer } from "effect"
import { LocationServiceMap } from "../location-service-map"
import { makeGlobalNode } from "../effect/app-node"
import { SessionRunCoordinator } from "../session/run-coordinator"
import { SessionRunner } from "../session/runner"
import { SessionSchema } from "../session/schema"
import { SessionStore } from "../session/store"
import { SessionExecution } from "../session/execution"
import { Database } from "../database/database"
import { ProjectV2 } from "../project"
import { SessionExecutionFence } from "../session/execution/fence"
import { SessionRecovery } from "../session/recovery"

/** Current-process routing for implicit-local Locations. Future remote placement belongs here. */
const layer = Layer.effect(
  SessionExecution.Service,
  Effect.gen(function* () {
    yield* SessionExecutionFence.Service
    const database = yield* Database.Service
    const store = yield* SessionStore.Service
    const locations = yield* LocationServiceMap.Service
    const projects = yield* ProjectV2.Service
    const placement = { store, locations, projects }
    const coordinator = yield* SessionRunCoordinator.make<
      SessionSchema.ID,
      SessionRunner.RunError | SessionExecution.PlacementError
    >({
      drain: Effect.fnUntraced(function* (sessionID: SessionSchema.ID, force) {
        const session = yield* store.get(sessionID)
        // A coalesced wake can outlive its Session; an explicit resume reports the vanished placement to its caller.
        if (!session && !force) return
        if (!session) return yield* new SessionExecution.MissingSessionError({ sessionID })
        // Undo remains reversible while staged. A wake admitted during its filesystem window must not promote the
        // pending input or read the hidden history; explicit continuation reports the same busy contract.
        if (session.revert) {
          if (force) return yield* new SessionRunner.BusyError({ sessionID })
          return
        }
        return yield* SessionStore.provideLocation(
          placement, session, SessionRunner.Service.use((runner) => runner.run({ sessionID, force })),
        ).pipe(
          Effect.mapError((error) => error as SessionRunner.RunError | SessionStore.LocationMismatchError),
          Effect.tapCause((cause) =>
            Cause.hasInterruptsOnly(cause)
              ? Effect.void
              : Effect.logError("Failed to drain Session", cause).pipe(Effect.annotateLogs({ sessionID })),
          ),
        )
      }),
    })

    // The Location map waits for the completed global context before acquiring a runner for these wakes.
    for (const sessionID of yield* SessionRecovery.recover(database.db)) yield* coordinator.wake(sessionID)
    return SessionExecution.Service.of({
      active: coordinator.active,
      interrupt: coordinator.interrupt,
      resume: (sessionID, options) => coordinator.run(sessionID, options),
      wake: coordinator.wake,
      exclusive: coordinator.exclusive,
      withRunner: <A, E>(sessionID: SessionSchema.ID, use: (runner: SessionRunner.Interface) => Effect.Effect<A, E>) =>
        Effect.gen(function* () {
          const session = yield* store.get(sessionID)
          if (!session) return yield* new SessionExecution.MissingSessionError({ sessionID })
          return yield* SessionStore.provideLocation(placement, session, SessionRunner.Service.use(use)).pipe(
            Effect.mapError((error) => error as E | SessionStore.LocationMismatchError),
          )
        }),
    })
  }),
)

export const node = makeGlobalNode({
  service: SessionExecution.Service,
  layer,
  deps: [SessionStore.node, LocationServiceMap.node, Database.node, SessionExecutionFence.node, ProjectV2.node],
})

export * as SessionExecutionLocal from "./session-execution"
