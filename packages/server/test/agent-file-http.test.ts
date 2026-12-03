import { expect, spyOn } from "bun:test"
import fs from "node:fs/promises"
import path from "node:path"
import { NodeHttpServer, NodeServices } from "@effect/platform-node"
import { AgentV2 } from "@orchestra/core/agent"
import { ConfigTrust } from "@orchestra/core/config/trust"
import { ConfigAgentFile } from "@orchestra/core/config/agent-file"
import { PermissionV2 } from "@orchestra/core/permission"
import { Flock } from "@orchestra/core/util/flock"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { FSUtil } from "@orchestra/core/fs-util"
import { Global } from "@orchestra/core/global"
import { Location } from "@orchestra/core/location"
import { LocationServiceMap } from "@orchestra/core/location-service-map"
import { AppProcess } from "@orchestra/core/process"
import { ProjectV2 } from "@orchestra/core/project"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionV2 } from "@orchestra/core/session"
import { SessionExecution } from "@orchestra/core/session/execution"
import { tmpdir } from "@orchestra/core/test/fixture/tmpdir"
import { testEffect } from "@orchestra/core/test/lib/effect"
import { AgentGroup } from "@orchestra/protocol/groups/agent"
import { Authorization } from "@orchestra/protocol/middleware/authorization"
import { SchemaErrorMiddleware } from "@orchestra/protocol/middleware/schema-error"
import { Context, Effect, Fiber, Layer, Option } from "effect"
import { HttpClient, HttpClientRequest, HttpRouter } from "effect/unstable/http"
import { HttpApi, HttpApiBuilder } from "effect/unstable/httpapi"
import { ServerAuth } from "../src/auth"
import { AgentHandler } from "../src/handlers/agent"
import { LocationMiddleware, layer } from "../src/location"
import { authorizationLayer } from "../src/middleware/authorization"
import { schemaErrorLayer } from "../src/middleware/schema-error"

// Real agent handler, registry, config plugin and filesystem. No model execution is needed for configuration.
const services = Layer.unwrap(
  Effect.gen(function* () {
    const config = yield* Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    )
    return AppNodeBuilder.build(
      LayerNode.group([
        Database.node,
        LocationServiceMap.node,
        AppProcess.node,
        FSUtil.node,
        Global.node,
        ProjectV2.node,
        SessionV2.node,
        SessionExecution.node,
      ]),
      [
        [Global.node, Global.layerWith({ config: config.path })],
        [SessionExecution.node, SessionExecution.noopLayer],
      ],
    )
  }),
)
const routes = HttpApiBuilder.layer(
  HttpApi.make("server")
    .add(AgentGroup.middleware(LocationMiddleware))
    .middleware(Authorization)
    .middleware(SchemaErrorMiddleware),
).pipe(
  Layer.provide(AgentHandler),
  Layer.provide(layer),
  Layer.provide(schemaErrorLayer),
  Layer.provide(authorizationLayer),
  Layer.provide(ServerAuth.Config.configLayer({ username: "orchestra", password: Option.none() })),
)
const it = testEffect(
  HttpRouter.serve(routes, { disableListenLog: true, disableLogger: true }).pipe(
    Layer.provideMerge(NodeHttpServer.layerTest),
    Layer.provideMerge(NodeServices.layer),
    Layer.provideMerge(services),
  ),
)
const write = (directory: string, id: string, payload: Record<string, unknown>) =>
  HttpClientRequest.put(`/api/agent/${id}/file`).pipe(
    HttpClientRequest.setUrlParam("location[directory]", directory),
    HttpClientRequest.bodyText(JSON.stringify(payload), "application/json"),
    HttpClient.execute,
  )

// Keep the handler, filesystem and OS lock real. The observer only reports when two distinct HTTP
// requests are blocked by an independent owner, so the race does not depend on sleeps or request timing.
function concurrentWrites(
  directory: string,
  id: string,
  payloads: readonly [
    Record<string, unknown> & { description: string },
    Record<string, unknown> & { description: string },
  ],
  otherDirectory: string,
) {
  return Effect.gen(function* () {
    const root = yield* Effect.promise(() => fs.realpath(directory))
    const key = `agent-file:${process.platform === "win32" ? root.toLowerCase() : root}`
    const original = Flock.exclusive
    const ready = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const waiting = Promise.withResolvers<void>()
    const contenders = new Set<object>()
    yield* Effect.acquireRelease(
      Effect.sync(() =>
        spyOn(Flock, "exclusive").mockImplementation((name, options = {}) => {
          const contender = {}
          return original(name, {
            ...options,
            onWait: async (event) => {
              await options.onWait?.(event)
              if (name !== key) return
              contenders.add(contender)
              if (contenders.size === 2) waiting.resolve()
            },
          })
        }),
      ),
      (observer) => Effect.sync(() => observer.mockRestore()),
    )
    const before = yield* ConfigAgentFile.read(directory, id)
    const owner = yield* Effect.gen(function* () {
      // Bypass the observer for the independent owner.
      yield* original(key)
      ready.resolve()
      yield* Effect.promise(() => release.promise)
    }).pipe(Effect.scoped, Effect.forkScoped)
    yield* Effect.promise(() => ready.promise).pipe(Effect.timeout("5 seconds"))
    const requests = yield* Effect.forEach(payloads, (payload, index) =>
      write(index === 0 ? directory : otherDirectory, id, payload).pipe(Effect.forkScoped),
    )
    yield* Effect.promise(() => waiting.promise).pipe(Effect.timeout("5 seconds"))
    expect(yield* ConfigAgentFile.read(directory, id)).toEqual(before)
    release.resolve()
    yield* Fiber.join(owner)
    const responses = yield* Effect.forEach(requests, Fiber.join)
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409])
    const winner = responses.findIndex((response) => response.status === 200)
    const file = yield* ConfigAgentFile.read(directory, id)
    expect(file.description).toBe(payloads[winner].description)
    return file
  }).pipe(Effect.scoped)
}

it.live("native lifecycle edits are rejected before disk changes while supported settings still save", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    )
    const directory = yield* Effect.promise(() => fs.realpath(tmp.path))
    // Configurable mode/removal edits require project trust, just as they do in the app.
    yield* ConfigTrust.approve(directory)
    const locations = yield* LocationServiceMap.Service
    // Match the middleware's exact cache key; an omitted workspaceID acquires a different registry.
    const context = yield* locations.contextEffect(
      Location.Ref.make({ directory: AbsolutePath.make(directory), workspaceID: undefined }),
    )
    const agents = Context.get(context, AgentV2.Service)
    // An arbitrary future native ID proves this is server ownership metadata, not an allowlist in the handler.
    yield* agents.transform((draft) =>
      draft.update(AgentV2.ID.make("future-seat"), (agent) => {
        agent.native = true
        agent.mode = "subagent"
      }),
    )
    const listed = yield* HttpClientRequest.get("/api/agent").pipe(
      HttpClientRequest.setUrlParam("location[directory]", directory),
      HttpClient.execute,
    )
    expect(listed.status).toBe(200)
    expect(yield* listed.json).toMatchObject({
      data: expect.arrayContaining([expect.objectContaining({ id: "future-seat", native: true, mode: "subagent" })]),
    })
    const accepted = yield* write(directory, "future-seat", { description: "Project-specific remit" })
    expect(accepted.status).toBe(200)
    const filepath = path.join(directory, ".orchestra", "agent", "future-seat.md")
    const original = yield* Effect.promise(() => fs.readFile(filepath, "utf8"))
    expect(original).toContain("Project-specific remit")
    for (const payload of [{ mode: "primary" }, { disable: true }]) {
      const refused = yield* write(directory, "future-seat", payload)
      expect(refused.status).toBe(400)
      expect(yield* refused.json).toMatchObject({
        _tag: "InvalidRequestError",
        kind: "agent_file_protected",
        field: "agentID",
      })
      expect(yield* Effect.promise(() => fs.readFile(filepath, "utf8"))).toBe(original)
      expect(yield* agents.get(AgentV2.ID.make("future-seat"))).toMatchObject({ native: true, mode: "subagent" })
    }
    // Built-in general/explore are configurable; only lifecycle-owned native seats are locked.
    expect(yield* agents.get(AgentV2.defaultID)).toMatchObject({ native: true })
    expect(yield* agents.get(AgentV2.ID.make("general"))).toMatchObject({ native: false })
    const configured = yield* write(directory, "general", { mode: "all", description: "Local general agent" })
    expect(configured.status).toBe(200)
    expect(yield* agents.get(AgentV2.ID.make("general"))).toMatchObject({
      mode: "all",
      description: "Local general agent",
      native: false,
    })
    const removed = yield* write(directory, "general", { disable: true })
    expect(removed.status).toBe(200)
    expect(yield* agents.get(AgentV2.ID.make("general"))).toBeUndefined()
  }),
)

it.live("create-only writes refuse existing definitions and ordered edits reach the runtime policy", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    )
    const directory = yield* Effect.promise(() => fs.realpath(tmp.path))
    yield* ConfigTrust.approve(directory)
    const locations = yield* LocationServiceMap.Service
    const context = yield* locations.contextEffect(
      Location.Ref.make({ directory: AbsolutePath.make(directory), workspaceID: undefined }),
    )
    const agents = Context.get(context, AgentV2.Service)
    const initial = {
      description: "Retained review definition",
      mode: "primary",
      model: "example/reasoner",
      steps: 7,
      system: "Preserve these instructions.",
      permission: { bash: "allow", "*": "allow" },
    }
    expect((yield* write(directory, "reviewer", { ...initial, revision: "" })).status).toBe(200)
    const before = yield* ConfigAgentFile.read(directory, "reviewer")
    expect((yield* write(directory, "reviewer", { description: "Accidental replacement", revision: "" })).status).toBe(409)
    expect(yield* ConfigAgentFile.read(directory, "reviewer")).toEqual(before)

    const permission = { "*": "allow", bash: "deny" }
    expect((yield* write(directory, "reviewer", { ...initial, permission, revision: before.revision })).status).toBe(200)
    const resolved = yield* agents.get(AgentV2.ID.make("reviewer"))
    expect(resolved).toBeDefined()
    expect(PermissionV2.evaluate("bash", "git status", resolved!.permissions).effect).toBe("deny")

    const configured = yield* ConfigAgentFile.read(directory, "reviewer")
    expect((yield* write(directory, "reviewer", { ...initial, permission, disable: true, revision: configured.revision })).status).toBe(200)
    const disabled = yield* ConfigAgentFile.read(directory, "reviewer")
    expect(disabled.disable).toBe(true)
    expect((yield* write(directory, "reviewer", { ...initial, permission, revision: disabled.revision })).status).toBe(200)
    expect(yield* ConfigAgentFile.read(directory, "reviewer")).toMatchObject({
      ...initial,
      permission,
      exists: true,
    })
    expect((yield* ConfigAgentFile.read(directory, "reviewer")).disable).toBeUndefined()
  }),
)

it.live(
  "concurrent creates, edits and restores through physical aliases have one winner and one conflict",
  () =>
    Effect.gen(function* () {
      const tmp = yield* Effect.acquireRelease(
        Effect.promise(() => tmpdir()),
        (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
      )
      const root = yield* Effect.promise(() => fs.realpath(tmp.path))
      const directory = path.join(root, "project")
      const alias = path.join(root, "alias")
      yield* Effect.promise(() => fs.mkdir(directory))
      yield* Effect.promise(() => fs.symlink(directory, alias, process.platform === "win32" ? "junction" : "dir"))
      yield* ConfigTrust.approve(directory)
      yield* ConfigTrust.approve(alias)
      const retained = {
        mode: "subagent",
        model: "example/reasoner",
        steps: 7,
        system: "Keep these instructions across every concurrent edit.",
        permission: { "b?sh": "allow", bash: "deny", read: { "src/*": "allow", "*": "ask" } },
      }
      const created = yield* concurrentWrites(
        directory,
        "reviewer",
        [
          { ...retained, description: "First create", revision: "" },
          { ...retained, description: "Second create", revision: "" },
        ],
        alias,
      )
      expect(created).toMatchObject({ ...retained, exists: true })
      const edited = yield* concurrentWrites(
        directory,
        "reviewer",
        [
          { ...retained, description: "First edit", revision: created.revision },
          { ...retained, description: "Second edit", revision: created.revision },
        ],
        alias,
      )
      expect(edited).toMatchObject(retained)
      expect(edited.revision).not.toBe(created.revision)
      expect(
        (yield* write(directory, "reviewer", {
          ...retained,
          description: edited.description,
          disable: true,
          revision: edited.revision,
        })).status,
      ).toBe(200)
      const disabled = yield* ConfigAgentFile.read(directory, "reviewer")
      expect(disabled.disable).toBe(true)
      const restored = yield* concurrentWrites(
        directory,
        "reviewer",
        [
          { ...retained, description: "First restore", revision: disabled.revision },
          { ...retained, description: "Second restore", revision: disabled.revision },
        ],
        alias,
      )
      expect(restored).toMatchObject(retained)
      expect(restored.disable).toBeUndefined()
    }),
  30_000,
)

it.live("question-mark and intersecting MCP rules retain their meaning before and after an explicit Deny", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    )
    const directory = yield* Effect.promise(() => fs.realpath(tmp.path))
    yield* ConfigTrust.approve(directory)
    const locations = yield* LocationServiceMap.Service
    const context = yield* locations.contextEffect(
      Location.Ref.make({ directory: AbsolutePath.make(directory), workspaceID: undefined }),
    )
    const agents = Context.get(context, AgentV2.Service)
    const cases = [
      {
        before: { bash: "deny", "b?sh": "allow" },
        after: { "b?sh": "allow", bash: "deny" },
        tools: [
          { name: "bash", before: "allow", after: "deny" },
          { name: "bosh", before: "allow", after: "allow" },
        ],
      },
      {
        before: { "docs_*": "deny", "*_search": "allow", "other_*": "ask" },
        after: { "*_search": "allow", "other_*": "ask", "docs_*": "deny" },
        tools: [
          { name: "docs_search", before: "allow", after: "deny" },
          { name: "docs_read", before: "deny", after: "deny" },
          { name: "web_search", before: "allow", after: "allow" },
          { name: "other_search", before: "ask", after: "ask" },
        ],
      },
    ] as const
    for (const example of cases) {
      for (const phase of ["before", "after"] as const) {
        const current = yield* ConfigAgentFile.read(directory, "reviewer")
        expect(
          (yield* write(directory, "reviewer", {
            mode: "subagent",
            permission: example[phase],
            revision: current.revision,
          })).status,
        ).toBe(200)
        const agent = yield* agents.get(AgentV2.ID.make("reviewer"))
        expect(agent).toBeDefined()
        for (const tool of example.tools) {
          expect(PermissionV2.evaluate(tool.name, "*", agent!.permissions).effect).toBe(tool[phase])
        }
      }
    }
  }),
)
