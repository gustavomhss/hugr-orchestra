import { expect, test } from "bun:test"
import fs from "node:fs/promises"
import os from "node:os"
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
import { Relay } from "@orchestra/core/relay"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionSchema } from "@orchestra/core/session/schema"
import { SessionTable } from "@orchestra/core/session/sql"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { AuthoringHook } from "@orchestra/relay/authoring/hook"
import { AuthoringStore } from "@orchestra/relay/authoring/store"
import { WorkspaceID } from "@orchestra/schema/workspace-id"
import { nativeProfiles } from "../src/roster"
import { MaestroSeatsV2 } from "../src/v2/seats"
import { MaestroToolsV2 } from "../src/v2/tools"

const projectID = Project.ID.make("hook-draft-project")
const sessionID = SessionSchema.ID.make("ses_hook_draft")
const allow = [{ action: "*", resource: "*", effect: "allow" as const }]
const temporary = (prefix: string) =>
  Effect.acquireRelease(
    Effect.promise(() => fs.mkdtemp(path.join(os.tmpdir(), prefix))),
    (directory) => Effect.promise(() => fs.rm(directory, { recursive: true, force: true })),
  )
const host = (id: Project.ID) =>
  AppNodeBuilder.build(
    LayerNode.group([
      MaestroToolsV2.node,
      ToolRegistry.node,
      Database.node,
      AgentV2.node,
      Location.node,
      Relay.node,
      EventV2.node,
      PermissionV2.node,
    ]),
    [
      [Database.node, Database.layerFromPath(":memory:")],
      [Global.node, Layer.unwrap(temporary("hook-draft-data-").pipe(Effect.map((data) => Global.layerWith({ data }))))],
      [
        Location.node,
        Layer.unwrap(
          temporary("hook-draft-location-").pipe(
            Effect.map((directory) =>
              Layer.succeed(
                Location.Service,
                Location.Service.of({
                  directory: AbsolutePath.make(directory),
                  project: { id, directory: AbsolutePath.make(directory) },
                }),
              ),
            ),
          ),
        ),
      ],
      [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
    ],
  )
const setup = Effect.gen(function* () {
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
      directory: location.directory,
      slug: "hook-draft",
      title: "Hook drafting",
      version: "test",
      agent: "archie",
    })
    .run()
    .pipe(Effect.orDie)
  yield* agents.transform((draft) =>
    ["archie", "maestro"].forEach((id) =>
      draft.update(AgentV2.ID.make(id), (agent) => {
        agent.permissions = [...allow]
      }),
    ),
  )
})
const run = <A, E>(body: Effect.Effect<A, E, Layer.Success<ReturnType<typeof host>> | Scope.Scope>, id = projectID) =>
  Effect.runPromise(setup.pipe(Effect.andThen(body), Effect.scoped, Effect.provide(host(id))))
const graph = (
  type = "relay.hookRemind",
  parameters: Readonly<Record<string, string>> = { message: "Check the generator source." },
) => ({
  name: "Generated file reminder",
  nodes: [
    {
      id: "event",
      name: "Before edit",
      type: "relay.hookEventTrigger",
      position: [0, 0],
      parameters: { operation: "edit", timing: "before" },
    },
    { id: "action", name: "Action", type, position: [200, 0], parameters },
  ],
  connections: { "Before edit": { main: [[{ node: "Action", type: "main", index: 0 }]] } },
})
const call = (document: unknown, agent = "archie", unrestricted = false) =>
  Effect.gen(function* () {
    const registry = yield* ToolRegistry.Service
    const materialized = yield* registry.materialize(
      unrestricted
        ? allow
        : [...allow, ...MaestroSeatsV2.floor(nativeProfiles[agent]), ...MaestroSeatsV2.visibility(agent)],
    )
    return yield* materialized.settle({
      sessionID,
      agent: AgentV2.ID.make(agent),
      assistantMessageID: SessionMessage.ID.make("msg_hook_draft"),
      call: {
        type: "tool-call",
        id: "call_hook_draft",
        name: "archie_draft_hook",
        input: { document: JSON.stringify(document) },
      },
    })
  })
const exists = (file: string) =>
  Effect.promise(() =>
    fs.access(file).then(
      () => true,
      () => false,
    ),
  )

test("drafting creates an editable native hook without publishing, installing or running its check", () =>
  run(
    Effect.gen(function* () {
      const relay = yield* Relay.Service
      const location = yield* Location.Service
      const sentinel = path.join(location.directory, "check-ran")
      const authored = graph("relay.hookVerify", { message: "Check generated files", check: `touch '${sentinel}'` })
      const store = yield* AuthoringStore.open(relay.paths.root, projectID)
      // Body resources must finalize while the host still owns their directory.
      yield* Effect.addFinalizer(() =>
        Effect.gen(function* () {
          expect(yield* exists(relay.paths.root)).toBe(true)
        }),
      )
      const original = yield* store.save({ body: { name: "Existing draft" } })
      const result = yield* call({
        ...authored,
        id: original.id,
        active: true,
        activeVersionId: "forged",
        isArchived: true,
        meta: { relay: { kind: "workflow", profile: "approved", publishedBy: "owner" } },
      })
      expect(result.result.type).toBe("text")
      const saved = JSON.parse(String(result.result.value))
      expect(saved).toMatchObject({ name: authored.name, projectID, published: false, installed: false })
      expect(saved.id).not.toBe(original.id)
      const draft = yield* store.get(saved.id)
      expect(draft).toMatchObject({
        active: false,
        activeVersionId: null,
        isArchived: false,
        meta: { relay: { schema: 1, kind: "hook", diagnostics: [] } },
      })
      expect(draft.meta.relay).toEqual({ schema: 1, kind: "hook", diagnostics: [] })
      expect((yield* store.get(original.id)).name).toBe("Existing draft")
      expect(yield* store.versions(draft.id)).toEqual([])
      expect(draft.nodes).toEqual((yield* AuthoringHook.compile(draft)).nodes)
      expect(yield* exists(sentinel)).toBe(false)
      expect(yield* exists(relay.paths.hooks)).toBe(false)
      expect(yield* exists(relay.paths.key)).toBe(false)
      const foreign = yield* AuthoringStore.open(relay.paths.root, "other-project")
      expect(yield* foreign.documents()).toEqual([])
    }),
  ))

test("the native seat gate still refuses a caller with wildcard tool visibility", () =>
  run(
    Effect.gen(function* () {
      const relay = yield* Relay.Service
      for (const agent of ["maestro", "unregistered"]) {
        expect((yield* call(graph(), agent, true)).result).toEqual({
          type: "error",
          value: "Drafting a hook requires the upstream seat",
        })
      }
      const registry = yield* ToolRegistry.Service
      const denied = yield* registry.materialize([
        ...allow,
        { action: "archie_draft_hook", resource: "*", effect: "deny" as const },
      ])
      expect(denied.definitions.map((tool) => tool.name)).not.toContain("archie_draft_hook")
      expect(yield* exists(relay.paths.authoring)).toBe(false)
    }),
  ))

test("a global folder cannot create a project-wide hook draft", () =>
  run(
    Effect.gen(function* () {
      const relay = yield* Relay.Service
      expect((yield* call(graph())).result).toEqual({
        type: "error",
        value: "Hooks need a git repository; this folder is not one.",
      })
      expect(yield* exists(relay.paths.authoring)).toBe(false)
    }),
    Project.ID.global,
  ))

test("a runtime Session denial refuses drafting even under wildcard materialization", () =>
  run(
    Effect.gen(function* () {
      const database = yield* Database.Service
      const relay = yield* Relay.Service
      yield* database.db
        .update(SessionTable)
        .set({ permission: [{ permission: "archie_draft_hook", pattern: `project:${projectID}`, action: "deny" }] })
        .where(eq(SessionTable.id, sessionID))
        .run()
        .pipe(Effect.orDie)
      const result = yield* call(graph(), "archie", true)
      expect(result.result.type).toBe("error")
      expect(result.result.value).toContain("permission")
      expect(yield* exists(relay.paths.authoring)).toBe(false)
    }),
  ))

test("a Session in another workspace cannot draft in this Location", () =>
  run(
    Effect.gen(function* () {
      const database = yield* Database.Service
      const relay = yield* Relay.Service
      yield* database.db
        .update(SessionTable)
        .set({ workspace_id: WorkspaceID.make("wrk_other") })
        .where(eq(SessionTable.id, sessionID))
        .run()
        .pipe(Effect.orDie)
      const result = yield* call(graph())
      expect(result.result.type).toBe("error")
      expect(result.result.value).toContain("HOOK_DRAFT_PROJECT_MISMATCH")
      expect(yield* exists(relay.paths.authoring)).toBe(false)
    }),
  ))

test("hook permission correction returns the owner's words without storing a draft", () =>
  run(
    Effect.gen(function* () {
      const database = yield* Database.Service
      const permission = yield* PermissionV2.Service
      const events = yield* EventV2.Service
      const relay = yield* Relay.Service
      yield* database.db
        .update(SessionTable)
        .set({ permission: [{ permission: "archie_draft_hook", pattern: `project:${projectID}`, action: "ask" }] })
        .where(eq(SessionTable.id, sessionID))
        .run()
        .pipe(Effect.orDie)
      const asked = yield* Deferred.make<PermissionV2.Request>()
      const unsubscribe = yield* events.listen((event) => {
        if (event.type !== PermissionV2.Event.Asked.type) return Effect.void
        const request = Schema.decodeUnknownSync(PermissionV2.Request)(event.data)
        return request.action === "archie_draft_hook"
          ? Deferred.succeed(asked, request).pipe(Effect.asVoid)
          : Effect.void
      })
      yield* Effect.addFinalizer(() => unsubscribe)
      const running = yield* call(graph(), "archie", true).pipe(Effect.forkChild)
      const request = yield* Effect.raceFirst(
        Deferred.await(asked),
        Fiber.join(running).pipe(
          Effect.flatMap(() => Effect.fail(new Error("Drafting completed without requesting permission"))),
        ),
      )
      expect(request.resources).toEqual([`project:${projectID}`])
      yield* permission.reply({ requestID: request.id, reply: "reject", message: "Keep this as an inline proposal." })
      expect((yield* Fiber.join(running)).result).toEqual({
        type: "error",
        value: "The owner declined this call and said: Keep this as an inline proposal.",
      })
      expect(yield* exists(relay.paths.authoring)).toBe(false)
    }),
  ))

test("a foreign Session cannot save into this Location's Relay database", () =>
  run(
    Effect.gen(function* () {
      const database = yield* Database.Service
      const relay = yield* Relay.Service
      const location = yield* Location.Service
      const foreign = Project.ID.make("foreign-hook-project")
      yield* database.db
        .insert(ProjectTable)
        .values({ id: foreign, worktree: location.directory, sandboxes: [] })
        .run()
        .pipe(Effect.orDie)
      yield* database.db
        .update(SessionTable)
        .set({ project_id: foreign })
        .where(eq(SessionTable.id, sessionID))
        .run()
        .pipe(Effect.orDie)
      const result = yield* call(graph())
      expect(result.result.type).toBe("error")
      expect(result.result.value).toContain("HOOK_DRAFT_PROJECT_MISMATCH")
      expect(yield* exists(relay.paths.authoring)).toBe(false)
    }),
  ))

test("native compiler refusals leave no draft behind", () =>
  run(
    Effect.gen(function* () {
      const relay = yield* Relay.Service
      const authored = graph()
      const invalid = [
        { name: "Not a hook", nodes: [], connections: {} },
        graph("relay.execute"),
        {
          ...authored,
          nodes: authored.nodes.map((node, index) =>
            index === 0 ? { ...node, parameters: { operation: "session-start", timing: "before" } } : node,
          ),
        },
        {
          ...authored,
          connections: { ...authored.connections, Action: { main: [[{ node: "Action", type: "main", index: 0 }]] } },
        },
      ]
      for (const document of invalid) expect((yield* call(document)).result.type).toBe("error")
      expect(yield* exists(relay.paths.authoring)).toBe(false)
    }),
  ))

test("an unavailable authoring database returns a hold instead of a saved draft", () =>
  run(
    Effect.gen(function* () {
      const relay = yield* Relay.Service
      yield* Effect.promise(() => fs.mkdir(relay.paths.root, { recursive: true }))
      yield* Effect.promise(() => fs.writeFile(relay.paths.authoring, "not a sqlite database"))
      const result = yield* call(graph())
      expect(result.result.type).toBe("error")
      expect(result.result.value).toContain("HOOK_DRAFT_ACQUISITION")
      expect(yield* exists(relay.paths.hooks)).toBe(false)
    }),
  ))
