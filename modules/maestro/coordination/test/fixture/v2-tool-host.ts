import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { Effect, Layer, Scope } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { AppProcess } from "@orchestra/core/process"
import { PermissionV2 } from "@orchestra/core/permission"
import { PermissionSaved } from "@orchestra/core/permission/saved"
import { Global } from "@orchestra/core/global"
import { Location } from "@orchestra/core/location"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionSchema } from "@orchestra/core/session/schema"
import { SessionTable } from "@orchestra/core/session/sql"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { nativeProfiles } from "../../src/roster"
import { MaestroSeatsV2 } from "../../src/v2/seats"
import { MaestroToolsV2 } from "../../src/v2/tools"

export const temporary = (prefix: string) =>
  Effect.acquireRelease(
    Effect.promise(() => fs.mkdtemp(path.join(os.tmpdir(), prefix))),
    (directory) => Effect.promise(() => fs.rm(directory, { recursive: true, force: true })),
  )

const host = AppNodeBuilder.build(
  LayerNode.group([MaestroToolsV2.node, ToolRegistry.node, Database.node, EventV2.node, AgentV2.node, Location.node, PermissionV2.node, PermissionSaved.node]),
  [
    [Database.node, Database.layerFromPath(":memory:")],
    [
      Global.node,
      Layer.unwrap(temporary("maestro-tools-data-").pipe(Effect.map((data) => Global.layerWith({ data })))),
    ],
    [
      Location.node,
      Layer.unwrap(
        temporary("maestro-tools-location-").pipe(
          Effect.map((directory) => {
            const root = AbsolutePath.make(directory)
            return Layer.succeed(
              Location.Service,
              Location.Service.of({ directory: root, project: { id: Project.ID.global, directory: root } }),
            )
          }),
        ),
      ),
    ],
    [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
  ],
)

export const run = <A, E>(
  body: Effect.Effect<
    A,
    E,
    ToolRegistry.Service | Database.Service | EventV2.Service | AppProcess.Service | AgentV2.Service | PermissionV2.Service | PermissionSaved.Service | Location.Service | Scope.Scope
  >,
) =>
  Effect.runPromise(
    body.pipe(
      Effect.provide(
        host as Layer.Layer<
          ToolRegistry.Service | Database.Service | EventV2.Service | AppProcess.Service | AgentV2.Service | PermissionV2.Service | PermissionSaved.Service | Location.Service
        >,
      ),
      Effect.scoped,
    ),
  )

export const sessionID = SessionSchema.ID.make("ses_maestro_tools")
export const allow = [{ action: "*", resource: "*", effect: "allow" as const }]
// The rules `v2/seats.ts` gives each agent: its seat floor, then the Maestro tool visibility.
export const rulesOf = (id: string) => [
  ...allow,
  ...MaestroSeatsV2.floor(nativeProfiles[id]),
  ...MaestroSeatsV2.visibility(id),
]

export const setup = Effect.gen(function* () {
  const database = yield* Database.Service
  const location = yield* Location.Service
  const agents = yield* AgentV2.Service
  yield* database.db
    .insert(ProjectTable)
    .values({ id: location.project.id, worktree: location.directory, sandboxes: [] })
    .onConflictDoNothing()
    .run()
    .pipe(Effect.orDie)
  yield* database.db
    .insert(SessionTable)
    .values({
      id: sessionID,
      project_id: location.project.id,
      slug: "maestro-tools",
      directory: location.directory,
      title: "maestro tools",
      version: "test",
      agent: AgentV2.defaultID,
    })
    .run()
    .pipe(Effect.orDie)
  yield* agents.transform((draft) =>
    ["maestro", "lucy", "archie", "general"].forEach((id) => draft.update(AgentV2.ID.make(id), () => {})),
  )
  return database.db
})

export const call = (agent: string, name: string, input: unknown, assistantMessageID = "msg_calling") =>
  Effect.gen(function* () {
    const registry = yield* ToolRegistry.Service
    const materialized = yield* registry.materialize(rulesOf(agent))
    return yield* materialized.settle({
      sessionID,
      agent: AgentV2.ID.make(agent),
      assistantMessageID: SessionMessage.ID.make(assistantMessageID),
      call: { type: "tool-call", id: `call_${name}`, name, input },
    })
  })
