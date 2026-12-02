import { expect } from "bun:test"
import fs from "node:fs/promises"
import path from "node:path"
import { NodeHttpServer, NodeServices } from "@effect/platform-node"
import { AgentV2 } from "@orchestra/core/agent"
import { ConfigTrust } from "@orchestra/core/config/trust"
import { ConfigAgentFile } from "@orchestra/core/config/agent-file"
import { PermissionV2 } from "@orchestra/core/permission"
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
import { Context, Effect, Layer, Option } from "effect"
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
