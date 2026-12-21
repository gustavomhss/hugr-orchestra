export * as SessionExecution from "./execution"

import { Context, Effect, Layer, Schema, type Option } from "effect"
import { LayerNode } from "../effect/layer-node"
import { Node } from "../effect/app-node"
import { SessionRunner } from "./runner/index"
import { SessionSchema } from "./schema"
import type { SessionStore } from "./store"
import type { SessionRunCoordinator } from "./run-coordinator"

export type ResumeOptions = SessionRunCoordinator.RunOptions

export class MissingSessionError extends Schema.TaggedErrorClass<MissingSessionError>()(
  "SessionExecution.MissingSessionError",
  { sessionID: SessionSchema.ID },
) {}

export type PlacementError = MissingSessionError | SessionStore.LocationMismatchError

export interface Interface {
  /** Snapshots active execution owned by this process. */
  readonly active: Effect.Effect<ReadonlySet<SessionSchema.ID>>
  /** Starts execution while idle or joins independently. Opt-in cancellation belongs only to the starter. */
  readonly resume: (
    sessionID: SessionSchema.ID,
    options?: ResumeOptions,
  ) => Effect.Effect<void, SessionRunner.RunError | PlacementError>
  /** Registers newly recorded work. Repeated wakeups may coalesce. */
  readonly wake: (sessionID: SessionSchema.ID) => Effect.Effect<void>
  /**
   * Interrupt active work owned by this process. Idle interruption is a no-op. Durable inbox work admitted during the
   * interrupted drain still gets one follow-up wake unless `discardPending` is set (for a Session being removed).
   */
  readonly interrupt: (sessionID: SessionSchema.ID, options?: SessionRunCoordinator.InterruptOptions) => Effect.Effect<void>
  /**
   * Runs one Session operation as its active execution, never beside a drain. `None` means the Session was busy; with
   * `wait` it runs once the active execution settles instead. Opt-in `discardPending` drops wakes during the operation.
   */
  readonly exclusive: <A, E>(
    sessionID: SessionSchema.ID,
    effect: Effect.Effect<A, E>,
    options?: SessionRunCoordinator.ExclusiveOptions,
  ) => Effect.Effect<Option.Option<A>, E>
  /** Runs `use` with the runner of the Location the Session is placed in. */
  readonly withRunner: <A, E>(
    sessionID: SessionSchema.ID,
    use: (runner: SessionRunner.Interface) => Effect.Effect<A, E>,
  ) => Effect.Effect<A, E | PlacementError>
}

/** Routes execution from a Session ID to the runner owned by that Session's Location. */
export class Service extends Context.Service<Service, Interface>()("@orchestra/v2/SessionExecution") {}

export const node = LayerNode.unbound(Service, Node.tags.values.global)

/** Low-level compatibility layer for callers that only need durable Session recording. */
export const noopLayer = Layer.succeed(
  Service,
  Service.of({
    active: Effect.succeed(new Set()),
    resume: () => Effect.void,
    wake: () => Effect.void,
    interrupt: () => Effect.void,
    exclusive: (_, effect) => Effect.asSome(effect),
    withRunner: () => Effect.die("No Session runner is placed by the recording-only execution layer"),
  }),
)
