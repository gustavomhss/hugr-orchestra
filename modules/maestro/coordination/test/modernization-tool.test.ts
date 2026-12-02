import { expect, test } from "bun:test"
import path from "node:path"
import { eq } from "drizzle-orm"
import { Deferred, Effect, Fiber, Layer, Schema, type Scope } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { Global } from "@orchestra/core/global"
import { Location } from "@orchestra/core/location"
import { PermissionV2 } from "@orchestra/core/permission"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionSchema } from "@orchestra/core/session/schema"
import { SessionTable } from "@orchestra/core/session/sql"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { WorkspaceV2 } from "@orchestra/core/workspace"
import { MaestroToolsV2 } from "../src/v2/tools"
import { MaestroModernizationTools } from "../src/v2/tools/modernization"
import { session, worktree } from "./fixture/v2-governance"

const name = MaestroModernizationTools.name
const layer = (directory: string) => AppNodeBuilder.build(LayerNode.group([
  MaestroToolsV2.node, ToolRegistry.node, Database.node, EventV2.node, AgentV2.node, Location.node, PermissionV2.node,
]), [
  [Database.node, Database.layerFromPath(":memory:")],
  [Global.node, Layer.unwrap(worktree.pipe(Effect.map((data) => Global.layerWith({ data }))))],
  [Location.node, Layer.succeed(Location.Service, Location.Service.of({ directory: AbsolutePath.make(directory),
    project: { id: Project.ID.global, directory: AbsolutePath.make(directory) } }))],
  [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
])
const run = <A, E>(body: (directory: string) => Effect.Effect<A, E, Layer.Success<ReturnType<typeof layer>> | Scope.Scope>) =>
  Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const directory = yield* worktree
    return yield* Effect.gen(function* () {
      const agents = yield* AgentV2.Service
      yield* agents.transform((draft) => {
        draft.update(AgentV2.defaultID, () => {})
        draft.update(AgentV2.ID.make("general"), () => {})
      })
      return yield* body(directory)
    }).pipe(Effect.provide(layer(directory)))
  })))
const call = (sessionID: SessionSchema.ID, agent = AgentV2.defaultID) => Effect.gen(function* () {
  const registry = yield* ToolRegistry.Service
  const materialized = yield* registry.materialize()
  return (yield* materialized.settle({ sessionID, agent,
    assistantMessageID: SessionMessage.ID.make("msg_modernization_tool"),
    call: { type: "tool-call", id: "call_modernization", name, input: { manifest: "evidence/manifest.json" } },
  })).result
})

test("registered modernization tool refuses every foreign placement before file acquisition", () => run((directory) => Effect.gen(function* () {
  const database = yield* Database.Service
  const foreign = Project.ID.make("modernization-foreign")
  yield* database.db.insert(ProjectTable).values({ id: foreign, worktree: AbsolutePath.make(directory), sandboxes: [] }).run().pipe(Effect.orDie)
  for (const moved of [
    { directory: path.join(directory, "other") },
    { project_id: foreign },
    { workspace_id: WorkspaceV2.ID.make("wrk_modernization_foreign") },
  ]) {
    const id = yield* session({ directory, agent: "maestro" })
    yield* database.db.update(SessionTable).set(moved).where(eq(SessionTable.id, id)).run().pipe(Effect.orDie)
    expect(yield* call(id)).toEqual({ type: "error", value: "Modernization evidence requires the calling Session's current project and location" })
  }
  const permission = yield* PermissionV2.Service
  expect(yield* permission.list()).toEqual([])
})))

test("native modernization seat gate rejects a non-conductor even when registered", () => run((directory) => Effect.gen(function* () {
  const id = yield* session({ directory, agent: "general" })
  expect(yield* call(id, AgentV2.ID.make("general"))).toEqual({ type: "error", value: "Modernization evidence assessment requires Maestro" })
})))

test("native permission denial retains the matching policy and next step", () => run((directory) => Effect.gen(function* () {
  const id = yield* session({ directory, agent: "maestro", permission: [{ permission: name, pattern: "*", action: "deny" }] })
  const result = yield* call(id)
  expect(result.type).toBe("error")
  expect(result.value).toContain("Orchestra's permission rules deny this call")
  expect(result.value).toContain(`${name} *`)
})))

test("a live owner correction is preserved through the native tool failure boundary", () => run((directory) => Effect.gen(function* () {
  const id = yield* session({ directory, agent: "maestro", permission: [{ permission: name, pattern: "*", action: "ask" }] })
  const events = yield* EventV2.Service
  const permission = yield* PermissionV2.Service
  const asked = yield* Deferred.make<PermissionV2.Request>()
  const unsubscribe = yield* events.listen((event) => {
    if (event.type !== PermissionV2.Event.Asked.type) return Effect.void
    const request = Schema.decodeUnknownSync(PermissionV2.Request)(event.data)
    return request.action === name ? Deferred.succeed(asked, request).pipe(Effect.asVoid) : Effect.void
  })
  yield* Effect.addFinalizer(() => unsubscribe)
  const running = yield* call(id).pipe(Effect.forkChild)
  const request = yield* Effect.raceFirst(Deferred.await(asked), Fiber.join(running).pipe(
    Effect.flatMap(() => Effect.fail(new Error("modernization did not request permission"))),
  ))
  expect(request.source).toEqual({ type: "tool", messageID: "msg_modernization_tool", callID: "call_modernization" })
  yield* permission.reply({ requestID: request.id, reply: "reject", message: "Use the reviewed evidence bundle only." })
  expect(yield* Fiber.join(running)).toEqual({ type: "error", value: "The owner declined this call and said: Use the reviewed evidence bundle only." })
})))
