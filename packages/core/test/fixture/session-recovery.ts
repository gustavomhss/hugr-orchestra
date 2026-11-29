import { Effect, Layer } from "effect"
import { Database } from "../../src/database/database"
import { AppNodeBuilder } from "../../src/effect/app-node-builder"
import { LayerNode } from "../../src/effect/layer-node"
import { EventV2 } from "../../src/event"
import { ProjectV2 } from "../../src/project"
import { ProjectTable } from "../../src/project/sql"
import { AbsolutePath } from "../../src/schema"
import { SessionExecution } from "../../src/session/execution"
import { SessionExecutionFence } from "../../src/session/execution/fence"
import { SessionProjector } from "../../src/session/projector"
import { SessionRecoveryControl } from "../../src/session/recovery-control"
import { SessionSchema } from "../../src/session/schema"
import { SessionTable } from "../../src/session/sql"
import { SessionStore } from "../../src/session/store"

export const sessionID = SessionSchema.ID.make("ses_recovery_fixture")
export const seed = Effect.gen(function* () {
  const database = yield* Database.Service
  yield* database.db.insert(ProjectTable).values({ id: ProjectV2.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] }).onConflictDoNothing().run()
  yield* database.db.insert(SessionTable).values({ id: sessionID, project_id: ProjectV2.ID.global, slug: "recovery",
    directory: "/project", title: "Recovery", version: "test" }).onConflictDoNothing().run()
}).pipe(Effect.orDie)

/** Recording-only fixture: each test chooses exactly when execution starts. Real SQL, event projection and review code. */
export const layer = (filename = ":memory:", wake: SessionExecution.Interface["wake"] = () => Effect.void) =>
  AppNodeBuilder.build(LayerNode.group([Database.node, EventV2.node, SessionProjector.node, SessionStore.node,
    SessionRecoveryControl.node, SessionExecutionFence.node]), [[Database.node, Database.layerFromPath(filename)],
    [SessionExecution.node, Layer.succeed(SessionExecution.Service, SessionExecution.Service.of({
      active: Effect.succeed(new Set()), resume: () => Effect.void, wake, interrupt: () => Effect.void,
      exclusive: (_, effect) => Effect.asSome(effect), withRunner: () => Effect.die("Recording fixture has no runner"),
    }))]])
