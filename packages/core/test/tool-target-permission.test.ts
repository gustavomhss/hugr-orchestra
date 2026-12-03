import { describe, expect } from "bun:test"
import { eq } from "drizzle-orm"
import { Deferred, Effect, Fiber, Layer, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { Location } from "@orchestra/core/location"
import { PermissionV2 } from "@orchestra/core/permission"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionSchema } from "@orchestra/core/session/schema"
import { SessionTable } from "@orchestra/core/session/sql"
import { SessionDiagnosticsTool } from "@orchestra/core/tool/session-diagnostics"
import { ToolTargetPermission } from "@orchestra/core/tool/target-permission"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { location } from "./fixture/location"
import { testEffect } from "./lib/effect"
import { executeTool, toolIdentity } from "./lib/tool"

const parent = SessionSchema.ID.make("ses_diagnostics_policy_parent")
const child = SessionSchema.ID.make("ses_diagnostics_policy_child")
const action = SessionDiagnosticsTool.name
const context = { sessionID: parent, ...toolIdentity, toolCallID: "diagnostics-policy-call" }
const it = testEffect(
  AppNodeBuilder.build(
    LayerNode.group([
      Database.node,
      EventV2.node,
      AgentV2.node,
      PermissionV2.node,
      ToolRegistry.node,
      ToolRegistry.toolsNode,
      SessionDiagnosticsTool.node,
    ]),
    [
      [Location.node, Layer.succeed(Location.Service, location({ directory: AbsolutePath.make("/project") }))],
      [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
    ],
  ),
)

const setup = (caller: "allow" | "ask" | "deny", target: "allow" | "ask" | "deny") =>
  Effect.gen(function* () {
    const database = yield* Database.Service
    const agents = yield* AgentV2.Service
    yield* agents.transform((editor) =>
      editor.update(toolIdentity.agent, (agent) => {
        agent.permissions = [{ action: "*", resource: "*", effect: "allow" }]
      }),
    )
    yield* database.db
      .insert(ProjectTable)
      .values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] })
      .run()
      .pipe(Effect.orDie)
    yield* database.db
      .insert(SessionTable)
      .values([
        {
          id: parent,
          project_id: Project.ID.global,
          directory: "/project",
          slug: "parent",
          title: "parent",
          version: "test",
          permission: [
            { permission: action, pattern: parent, action: "allow" },
            { permission: action, pattern: child, action: caller },
          ],
        },
        {
          id: child,
          parent_id: parent,
          project_id: Project.ID.global,
          directory: "/project",
          slug: "child",
          title: "child",
          version: "test",
          permission: [{ permission: action, pattern: child, action: target }],
        },
      ])
      .run()
      .pipe(Effect.orDie)
  })

describe("cross-session native permissions", () => {
  it.effect("target privacy changed while the owner decides is rechecked after approval", () =>
    Effect.gen(function* () {
      yield* setup("allow", "ask")
      const permission = yield* PermissionV2.Service
      const events = yield* EventV2.Service
      const database = yield* Database.Service
      const asked = yield* Deferred.make<PermissionV2.Request>()
      const unsubscribe = yield* events.listen((event) =>
        event.type === PermissionV2.Event.Asked.type
          ? Deferred.succeed(asked, Schema.decodeUnknownSync(PermissionV2.Request)(event.data)).pipe(Effect.asVoid)
          : Effect.void,
      )
      yield* Effect.addFinalizer(() => unsubscribe)
      const fiber = yield* ToolTargetPermission.assert(permission, context, { action, targetSessionID: child }).pipe(
        Effect.result,
        Effect.forkScoped,
      )
      const request = yield* Deferred.await(asked)
      yield* database.db
        .update(SessionTable)
        .set({ permission: [{ permission: action, pattern: child, action: "deny" }] })
        .where(eq(SessionTable.id, child))
        .run()
        .pipe(Effect.orDie)
      yield* permission.reply({ requestID: request.id, reply: "once" })
      expect(yield* Fiber.join(fiber)).toMatchObject({
        _tag: "Failure",
        failure: { _tag: "PermissionV2.BlockedError" },
      })
    }),
  )
  it.effect("a permissive child cannot bypass a caller's denied diagnostics resource", () =>
    Effect.gen(function* () {
      yield* setup("deny", "allow")
      const registry = yield* ToolRegistry.Service
      const result = yield* executeTool(registry, {
        sessionID: parent,
        ...toolIdentity,
        call: { type: "tool-call", id: context.toolCallID, name: action, input: {} },
      })
      expect(result.type).toBe("error")
      expect(result.value).toContain(`deny rules: ${action} ${child}`)
      const permission = yield* PermissionV2.Service
      expect(yield* permission.list()).toEqual([])
    }),
  )

  it.effect("a caller allow cannot override target deny", () =>
    Effect.gen(function* () {
      yield* setup("allow", "deny")
      const permission = yield* PermissionV2.Service
      const result = yield* ToolTargetPermission.assert(permission, context, { action, targetSessionID: child }).pipe(
        Effect.result,
      )
      expect(result).toMatchObject({ _tag: "Failure", failure: { _tag: "PermissionV2.BlockedError" } })
      expect(yield* permission.list()).toEqual([])
    }),
  )

  it.effect("caller and target asks create one prompt owned by the caller's message and call", () =>
    Effect.gen(function* () {
      yield* setup("ask", "ask")
      const permission = yield* PermissionV2.Service
      const events = yield* EventV2.Service
      const asked = yield* Deferred.make<PermissionV2.Request>()
      const requests: PermissionV2.Request[] = []
      const unsubscribe = yield* events.listen((event) => {
        if (event.type !== PermissionV2.Event.Asked.type) return Effect.void
        const request = Schema.decodeUnknownSync(PermissionV2.Request)(event.data)
        requests.push(request)
        return Deferred.succeed(asked, request).pipe(Effect.asVoid)
      })
      yield* Effect.addFinalizer(() => unsubscribe)
      const fiber = yield* ToolTargetPermission.assert(permission, context, { action, targetSessionID: child }).pipe(
        Effect.forkScoped,
      )
      const request = yield* Deferred.await(asked)
      expect(request.sessionID).toBe(parent)
      expect(request.resources).toEqual([child])
      expect(request.source).toEqual({
        type: "tool",
        messageID: context.assistantMessageID,
        callID: context.toolCallID,
      })
      expect(yield* permission.forSession(child)).toEqual([])
      yield* permission.reply({ requestID: request.id, reply: "once" })
      yield* Fiber.join(fiber)
      expect(requests).toHaveLength(1)
    }),
  )
})
