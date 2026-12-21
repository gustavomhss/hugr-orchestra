import { describe, expect } from "bun:test"
import { Effect, Layer, Schema } from "effect"
import { eq, sql } from "drizzle-orm"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { Location } from "@orchestra/core/location"
import { ModelV2 } from "@orchestra/core/model"
import { PermissionV2 } from "@orchestra/core/permission"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { ProviderV2 } from "@orchestra/core/provider"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionDiagnostics } from "@orchestra/core/session"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionSchema } from "@orchestra/core/session/schema"
import { SessionMessageTable, SessionTable } from "@orchestra/core/session/sql"
import { SessionDiagnosticsTool } from "@orchestra/core/tool/session-diagnostics"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { WorkspaceV2 } from "@orchestra/core/workspace"
import { location } from "./fixture/location"
import { testEffect } from "./lib/effect"
import { executeTool, settleTool, toolIdentity } from "./lib/tool"

const root = SessionSchema.ID.make("ses_diagnostics_root")
const child = SessionSchema.ID.make("ses_diagnostics_child")
const scope = { projectID: Project.ID.global, directory: AbsolutePath.make("/project") }
const secret = "private prompt and tool payload sentinel"
const assertions: PermissionV2.AssertInput[] = []
let denied: SessionSchema.ID | undefined
const permission = Layer.succeed(PermissionV2.Service, PermissionV2.Service.of({
  evaluate: () => Effect.succeed("allow" as const), authorize: () => Effect.die("unused"), askExplicit: () => Effect.die("unused"),
  assert: (input) => Effect.sync(() => assertions.push(input)).pipe(Effect.andThen(
    input.resources.includes(denied ?? "") ? Effect.fail(new PermissionV2.CorrectedError({ feedback: "Keep this child private." })) : Effect.void)),
  ask: () => Effect.die("unused"), reply: () => Effect.die("unused"), cancelSession: () => Effect.void,
  get: () => Effect.die("unused"), forSession: () => Effect.die("unused"), list: () => Effect.die("unused"),
}))
const it = testEffect(AppNodeBuilder.build(LayerNode.group([
  Database.node, EventV2.node, ToolRegistry.node, ToolRegistry.toolsNode, SessionDiagnosticsTool.node,
]), [
  [PermissionV2.node, permission],
  [Location.node, Layer.succeed(Location.Service, location(scope))],
  [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
]))

const session = (id: SessionSchema.ID, extra: Partial<typeof SessionTable.$inferInsert> = {}) => Effect.gen(function* () {
  const database = yield* Database.Service
  yield* database.db.insert(SessionTable).values({ id, project_id: scope.projectID, directory: scope.directory,
    slug: id, title: secret, version: "test", ...extra }).run().pipe(Effect.orDie)
})
const setup = Effect.gen(function* () {
  denied = undefined
  assertions.length = 0
  const database = yield* Database.Service
  yield* database.db.insert(ProjectTable).values({ id: scope.projectID, worktree: scope.directory, sandboxes: [] })
    .run().pipe(Effect.orDie)
  yield* session(root)
})
type AssistantData = Omit<typeof SessionMessage.Assistant.Encoded, "type" | "id">
const assistant = (seq: number, override: Partial<AssistantData> = {}) => Effect.gen(function* () {
  const database = yield* Database.Service
  const data: AssistantData = {
    agent: "general", model: { providerID: ProviderV2.ID.make("provider"), id: ModelV2.ID.make("model") },
    time: { created: seq * 100, completed: seq * 100 + 80 },
    content: [{ type: "text", id: "text", text: secret }, { type: "tool", id: `tool-${seq}`, name: "read",
      time: { created: seq * 100, ran: seq * 100 + 10, completed: seq * 100 + 30 },
      state: { status: "completed", input: { value: secret }, structured: { value: secret },
        content: [{ type: "text", text: secret }] } }],
    tokens: { input: 10, output: 5, reasoning: 2, cache: { read: 3, write: 1 } }, usageKnown: true,
    cost: 0.125, costSource: "provider", ...override,
  }
  yield* database.db.insert(SessionMessageTable).values({ id: SessionMessage.ID.make(`msg_diagnostics_${seq}`),
    session_id: root, seq, type: "assistant", data }).run().pipe(Effect.orDie)
})
const call = (includeChildren = true) => ({ sessionID: root, ...toolIdentity,
  call: { type: "tool-call" as const, id: "diagnostics-call", name: SessionDiagnosticsTool.name, input: { includeChildren } } })

describe("native session diagnostics", () => {
  it.effect("reconciles mixed attribution coverage per turn without exposing extra fields", () => Effect.gen(function* () {
    yield* setup
    const detail = { component: "messages" as const, input: 14, output: 7, cacheRead: 3, cacheWrite: 1 }
    yield* assistant(1)
    yield* assistant(2, { attribution: [detail] })
    yield* assistant(3, { attribution: [{ ...detail, input: 15 }] })
    yield* assistant(4, { attribution: [detail], usageKnown: false })
    const summary = yield* SessionDiagnostics.collect({ sessionID: root, scope })
    expect(summary?.accounting.attribution).toEqual([
      detail, { component: "unattributed", input: 28, output: 14, cacheRead: 6, cacheWrite: 2 },
    ])
  }))

  it.effect("separates known, unknown and estimated accounting and never returns transcript content", () => Effect.gen(function* () {
    yield* setup
    yield* assistant(1)
    yield* assistant(2, { costSource: "catalog", cost: 0.25 })
    yield* assistant(3, { usageKnown: false, costSource: "catalog", cost: 0,
      error: { type: "unknown", message: "Provider turn interrupted" } })
    yield* assistant(4, { usageKnown: false, costSource: "unavailable", cost: 0, time: { created: 400 },
      content: [], error: { type: "unknown", message: secret } })
    const database = yield* Database.Service
    yield* database.db.run(sql`INSERT INTO message (id, session_id, data, time_created, time_updated)
      VALUES ('msg_diagnostics_legacy', ${root}, '{}', 0, 0)`).pipe(Effect.orDie)
    const summary = yield* SessionDiagnostics.collect({ sessionID: root, scope })
    expect(summary?.accounting).toEqual({ knownUsageTurns: 2, unknownUsageTurns: 2,
      tokens: { input: 20, output: 10, reasoning: 4, cacheRead: 6, cacheWrite: 2 },
      costUSD: { provider: 0.125, catalog: 0.25, unknownTurns: 2 } })
    expect(summary?.turns).toEqual({ completed: 2, failed: 1, interrupted: 1, incomplete: 0 })
    expect(summary?.completedTurnDurationMs).toBe(240)
    expect(summary?.unknownDurationTurns).toBe(1)
    expect(summary?.observedWindowMs).toBe(280)
    expect(summary?.tools).toEqual([{ name: "read", calls: 3, completed: 3, failed: 0, incomplete: 0,
      completedDurationMs: 60, unknownDurationCalls: 0 }])
    expect(summary?.coverage.legacyMessagesExcluded).toBe(true)
    expect(summary?.models[0].accounting).toEqual(summary?.accounting)
    expect(JSON.stringify(summary)).not.toContain(secret)
  }))

  it.effect("bounds recent turns and their tools and reports partial coverage", () => Effect.gen(function* () {
    yield* setup
    yield* assistant(1, { cost: 100 })
    yield* assistant(2)
    yield* assistant(3)
    const summary = yield* SessionDiagnostics.collect({ sessionID: root, scope, turnLimit: 2, toolLimit: 1 })
    expect(summary?.coverage).toMatchObject({ turns: 2, tools: 1, turnLimit: 2, toolLimit: 1,
      turnsTruncated: true, toolsTruncated: true })
    expect(summary?.accounting.costUSD.provider).toBe(0.25)
    expect(summary?.tools[0].calls).toBe(1)
  }))

  it.effect("does not convert malformed usage or missing identity into measured facts", () => Effect.gen(function* () {
    yield* setup
    yield* assistant(1, { model: { providerID: ProviderV2.ID.make("provider"), id: ModelV2.ID.make(secret) },
      tokens: { input: -1, output: 5, reasoning: 2, cache: { read: 3, write: 1 } }, costSource: "catalog" })
    const summary = yield* SessionDiagnostics.collect({ sessionID: root, scope })
    expect(summary?.accounting.knownUsageTurns).toBe(0)
    expect(summary?.accounting.unknownUsageTurns).toBe(1)
    expect(summary?.accounting.costUSD).toEqual({ provider: 0, catalog: 0, unknownTurns: 1 })
    expect(summary?.models[0].modelID).toBe("unknown")
    expect(JSON.stringify(summary)).not.toContain(secret)
  }))

  it.effect("authorizes each descendant and excludes foreign placement and disconnected branches", () => Effect.gen(function* () {
    yield* setup
    yield* session(child, { parent_id: root })
    const grandchild = SessionSchema.ID.make("ses_diagnostics_grandchild")
    yield* session(grandchild, { parent_id: child })
    const foreign = SessionSchema.ID.make("ses_diagnostics_foreign")
    yield* session(foreign, { parent_id: root, directory: "/elsewhere" })
    yield* session(SessionSchema.ID.make("ses_diagnostics_disconnected"), { parent_id: foreign })
    yield* session(SessionSchema.ID.make("ses_diagnostics_workspace"), { parent_id: root, workspace_id: WorkspaceV2.ID.make("wrk_elsewhere") })
    const database = yield* Database.Service
    const foreignProject = Project.ID.make("foreign")
    yield* database.db.insert(ProjectTable).values({ id: foreignProject, worktree: AbsolutePath.make("/elsewhere"), sandboxes: [] })
      .run().pipe(Effect.orDie)
    yield* session(SessionSchema.ID.make("ses_diagnostics_other_project"), { parent_id: root, project_id: foreignProject })
    const registry = yield* ToolRegistry.Service
    const settled = yield* settleTool(registry, call())
    const output = Schema.decodeUnknownSync(SessionDiagnosticsTool.Output)(settled.output?.structured)
    expect(output.sessions.map((item) => item.sessionID)).toEqual([root, child, grandchild])
    expect(assertions.map((item) => item.resources[0])).toEqual([root, child, grandchild])
    expect(assertions.every((item) => item.action === SessionDiagnosticsTool.name && item.sessionID === root)).toBe(true)
    expect(assertions[1].source).toEqual({ type: "tool", messageID: toolIdentity.assistantMessageID, callID: "diagnostics-call" })
    expect(yield* SessionDiagnostics.collect({ sessionID: foreign, scope })).toBeUndefined()
    expect(yield* SessionDiagnostics.collect({ sessionID: root, scope: { ...scope, projectID: Project.ID.make("foreign") } })).toBeUndefined()
  }))

  it.effect("retains an owner's refusal and does not return a denied child's metrics", () => Effect.gen(function* () {
    yield* setup
    yield* session(child, { parent_id: root })
    denied = child
    const registry = yield* ToolRegistry.Service
    expect(yield* executeTool(registry, call())).toEqual({ type: "error",
      value: "The owner declined this call and said: Keep this child private." })
    expect(assertions.map((item) => item.resources[0])).toEqual([root, child])
    assertions.length = 0
    const settled = yield* settleTool(registry, call(false))
    const output = Schema.decodeUnknownSync(SessionDiagnosticsTool.Output)(settled.output?.structured)
    expect(output.sessions.map((item) => item.sessionID)).toEqual([root])
    expect(assertions.map((item) => item.sessionID)).toEqual([root])
  }))

  it.effect("caps descendant traversal and identifies omitted sessions even with an ancestry cycle", () => Effect.gen(function* () {
    yield* setup
    const database = yield* Database.Service
    yield* database.db.update(SessionTable).set({ parent_id: root }).where(eq(SessionTable.id, root)).run().pipe(Effect.orDie)
    yield* Effect.forEach(Array.from({ length: SessionDiagnostics.LIMITS.sessions }, (_, index) => index),
      (index) => session(SessionSchema.ID.make(`ses_diagnostics_z_${index}`), { parent_id: root }), { discard: true })
    const registry = yield* ToolRegistry.Service
    const settled = yield* settleTool(registry, call())
    const output = Schema.decodeUnknownSync(SessionDiagnosticsTool.Output)(settled.output?.structured)
    expect(output.sessions).toHaveLength(SessionDiagnostics.LIMITS.sessions)
    expect(output.sessionsTruncated).toBe(true)
    expect(assertions).toHaveLength(SessionDiagnostics.LIMITS.sessions)
  }))
})
