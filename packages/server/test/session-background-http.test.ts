import { SessionProcess } from "@orchestra/core/session-process"
import { MoveSession } from "@orchestra/core/control-plane/move-session"
import { TaskBackground } from "@orchestra/core/tool/task-background"
import { expect } from "bun:test"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { NodeHttpServer, NodeServices } from "@effect/platform-node"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { Database } from "@orchestra/core/database/database"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Location } from "@orchestra/core/location"
import { LocationServiceMap } from "@orchestra/core/location-service-map"
import { AbsolutePath } from "@orchestra/core/schema"
import { AppProcess } from "@orchestra/core/process"
import { FSUtil } from "@orchestra/core/fs-util"
import { SessionV2 } from "@orchestra/core/session"
import { SessionSubagentModels } from "@orchestra/core/session/subagent-models"
import { SessionRecoveryControl } from "@orchestra/core/session/recovery-control"
import { SessionExecution } from "@orchestra/core/session/execution"
import { makeSessionGroup } from "@orchestra/protocol/groups/session"
import { SchemaErrorMiddleware } from "@orchestra/protocol/middleware/schema-error"
import { Session } from "@orchestra/schema/session"
import { Effect, Fiber, Layer, Option, Schedule, Schema } from "effect"
import { HttpClient, HttpClientRequest, HttpClientResponse, HttpRouter } from "effect/unstable/http"
import { HttpApi, HttpApiBuilder } from "effect/unstable/httpapi"
import { tmpdir } from "@orchestra/core/test/fixture/tmpdir"
import { testEffect } from "@orchestra/core/test/lib/effect"
import { ServerAuth } from "../src/auth"
import { SessionHandler } from "../src/handlers/session"
import { Authorization, authorizationLayer } from "../src/middleware/authorization"
import { bootLocation } from "../src/location"
import { SessionLocationMiddleware, sessionLocationLayer } from "../src/middleware/session-location"
import { schemaErrorLayer } from "../src/middleware/schema-error"

const services = AppNodeBuilder.build(
  LayerNode.group([
    Database.node,
    LocationServiceMap.node,
    AppProcess.node,
    FSUtil.node,
    SessionV2.node,
    SessionExecution.node,
    SessionSubagentModels.node, SessionRecoveryControl.node,
    SessionProcess.node,
    MoveSession.node,
    TaskBackground.node,
  ]),
  [[SessionExecution.node, SessionExecution.noopLayer]],
)
// Serve the actual Session group, handler and middleware over TCP; other API groups are outside this fixture.
const sessionIt = (password: Option.Option<string>) => testEffect(
  HttpRouter.serve(HttpApiBuilder.layer(
    HttpApi.make("server").add(makeSessionGroup(SessionLocationMiddleware))
      .middleware(Authorization).middleware(SchemaErrorMiddleware),
  ).pipe(
    Layer.provide(SessionHandler),
    Layer.provide(sessionLocationLayer),
    Layer.provide(schemaErrorLayer),
    Layer.provide(authorizationLayer),
    Layer.provide(ServerAuth.Config.configLayer({ username: "orchestra", password })),
  ), { disableListenLog: true, disableLogger: true }).pipe(
    Layer.provideMerge(NodeHttpServer.layerTest),
    Layer.provideMerge(NodeServices.layer),
    Layer.provideMerge(services),
  ),
)
const it = sessionIt(Option.none())
const authenticated = sessionIt(Option.some("synthetic-session-password"))
const Info = Schema.Struct({ data: Session.Info })
const request = (path: string, init?: RequestInit) => {
  const url = new URL(path, "http://localhost")
  return HttpClientRequest.fromWeb(new Request(url, init)).pipe(
    HttpClientRequest.setUrl(url.pathname),
    HttpClient.execute,
  )
}
// A route that declares no payload never reads one, and an unread request body keeps its connection open, which holds
// the server's graceful shutdown for its full 20 s. The client sends no body to those routes, so neither does this.
const post = (path: string, body?: unknown) =>
  request(
    path,
    body === undefined
      ? { method: "POST" }
      : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
  )
const Count = Schema.Struct({ data: Schema.Number })

it.live("real HTTP background releases the foreground subagent the Session waits on", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    )
    const created = yield* post("/api/session", { location: { directory: tmp.path } }).pipe(
      Effect.flatMap(HttpClientResponse.schemaBodyJson(Info)),
    )
    const background = yield* TaskBackground.Service
    const waiting = yield* background.requested(created.data.id).pipe(Effect.forkChild)

    // The waiter registers on its own fiber, so retry until the route reports it released one.
    const released = yield* post(`/api/session/${created.data.id}/background`).pipe(
      Effect.flatMap(HttpClientResponse.schemaBodyJson(Count)),
      Effect.flatMap((body) => (body.data === 1 ? Effect.succeed(body) : Effect.fail(new Error("not waiting yet")))),
      Effect.retry({ schedule: Schedule.spaced("10 millis"), times: 100 }),
    )
    expect(released.data).toBe(1)
    yield* Fiber.join(waiting)
    const again = yield* post(`/api/session/${created.data.id}/background`).pipe(
      Effect.flatMap(HttpClientResponse.schemaBodyJson(Count)),
    )
    expect(again.data).toBe(0)
    const missing = yield* post("/api/session/ses_missing/background")
    expect(missing.status).toBe(404)
    expect(yield* missing.json).toMatchObject({ _tag: "SessionNotFoundError", sessionID: "ses_missing" })
  }),
)


authenticated.live("authenticated HTTP changes only the named Session's rules and background waiters", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    )
    const directory = yield* Effect.promise(() => fs.realpath(tmp.path))
    const authorization = ServerAuth.header({ username: "orchestra", password: "synthetic-session-password" })!
    const create = () => request("/api/session", {
      method: "POST", headers: { authorization, "content-type": "application/json" },
      body: JSON.stringify({ location: { directory } }),
    }).pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(Info)))
    const first = yield* create()
    const second = yield* create()
    expect(first.data.id).not.toBe(second.data.id)
    expect(first.data.location).toEqual(second.data.location)

    const firstRoute = `/api/session/${first.data.id}`
    const secondRoute = `/api/session/${second.data.id}`
    const rules = [{ permission: "bash", pattern: "*", action: "deny" }]
    const setRules = (route: string, credential?: string) => request(route + "/permission-rules", {
      method: "POST",
      headers: { "content-type": "application/json", ...(credential ? { authorization: credential } : {}) },
      body: JSON.stringify({ permission: rules }),
    })
    const readRules = (route: string) => request(route + "/permission-rules", { headers: { authorization } })

    const unauthorized = yield* setRules(firstRoute)
    expect(unauthorized.status).toBe(401)
    expect(yield* unauthorized.json).toMatchObject({ _tag: "UnauthorizedError" })
    const initial = yield* readRules(firstRoute)
    expect(initial.status).toBe(200)
    expect(yield* initial.json).toEqual({ data: [] })
    const changed = yield* setRules(firstRoute, authorization)
    expect(changed.status).toBe(200)
    expect(yield* changed.json).toEqual({ data: rules })
    const unchanged = yield* readRules(secondRoute)
    expect(unchanged.status).toBe(200)
    expect(yield* unchanged.json).toEqual({ data: [] })

    const background = yield* TaskBackground.Service
    // Immediate fork reaches the synchronous registration before its first Deferred wait.
    const firstWaiting = yield* background.requested(first.data.id).pipe(Effect.forkChild({ startImmediately: true }))
    const secondWaiting = yield* background.requested(second.data.id).pipe(Effect.forkChild({ startImmediately: true }))
    const denied = yield* request(firstRoute + "/background", { method: "POST" })
    expect(denied.status).toBe(401)
    yield* denied.text
    const release = (route: string) => request(route + "/background", {
      method: "POST", headers: { authorization },
    }).pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(Count)))

    expect((yield* release(firstRoute)).data).toBe(1)
    yield* Fiber.join(firstWaiting)
    expect((yield* release(firstRoute)).data).toBe(0)
    // The positive peer control also proves the earlier release did not signal the other Session.
    expect((yield* release(secondRoute)).data).toBe(1)
    yield* Fiber.join(secondWaiting)
    expect((yield* release(secondRoute)).data).toBe(0)
    const final = yield* readRules(firstRoute)
    expect(final.status).toBe(200)
    expect(yield* final.json).toEqual({ data: rules })
  }),
)

// The real session-location middleware already 404s a missing row before the handler runs. This one boots a location
// and does not look up the session, so the test fails if session.events still returns the stream and Stream.orDie.
const reachHandler = Layer.effect(
  SessionLocationMiddleware,
  Effect.gen(function* () {
    const locations = yield* LocationServiceMap.Service
    const directory = yield* Effect.promise(() => fs.mkdtemp(path.join(os.tmpdir(), "orchestra-events-")))
    const location = Location.Ref.make({ directory: AbsolutePath.make(directory) })
    return SessionLocationMiddleware.of((effect) =>
      Effect.gen(function* () {
        return yield* effect.pipe(Effect.provide(bootLocation(locations.get(location), location)))
      }),
    )
  }),
)
const handlerRoutes = HttpApiBuilder.layer(
  HttpApi.make("server").add(makeSessionGroup(SessionLocationMiddleware)).middleware(SchemaErrorMiddleware),
).pipe(
  Layer.provide(SessionHandler),
  Layer.provide(reachHandler),
  Layer.provide(schemaErrorLayer),
  Layer.provide(authorizationLayer),
  Layer.provide(ServerAuth.Config.configLayer({ username: "orchestra", password: Option.none() })),
)
const handlerIt = testEffect(
  HttpRouter.serve(handlerRoutes, { disableListenLog: true, disableLogger: true }).pipe(
    Layer.provideMerge(NodeHttpServer.layerTest),
    Layer.provideMerge(NodeServices.layer),
    Layer.provideMerge(services),
  ),
)

handlerIt.live("a missing session that reaches the handler is the declared 404, not an event stream", () =>
  Effect.gen(function* () {
    const missing = yield* request("/api/session/ses_missing/event")
    expect(missing.status).toBe(404)
    expect(missing.headers["content-type"] ?? "").not.toContain("text/event-stream")
    expect(yield* missing.json).toMatchObject({ _tag: "SessionNotFoundError", sessionID: "ses_missing" })
  }),
)
