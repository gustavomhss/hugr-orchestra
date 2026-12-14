import { expect } from "bun:test"
import fs from "fs/promises"
import path from "path"
import { NodeHttpServer, NodeServices } from "@effect/platform-node"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { Database } from "@orchestra/core/database/database"
import { FileSystem } from "@orchestra/core/filesystem"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { LocationServiceMap } from "@orchestra/core/location-service-map"
import { AppProcess } from "@orchestra/core/process"
import { FSUtil } from "@orchestra/core/fs-util"
import { ProjectV2 } from "@orchestra/core/project"
import { SessionV2 } from "@orchestra/core/session"
import { SessionExecution } from "@orchestra/core/session/execution"
import { makeFileSystemGroup } from "@orchestra/protocol/groups/fs"
import { SchemaErrorMiddleware } from "@orchestra/protocol/middleware/schema-error"
import { Effect, Layer, Option } from "effect"
import { HttpClient, HttpClientRequest, HttpRouter } from "effect/unstable/http"
import { HttpApi, HttpApiBuilder } from "effect/unstable/httpapi"
import { tmpdir } from "@orchestra/core/test/fixture/tmpdir"
import { testEffect } from "@orchestra/core/test/lib/effect"
import { ServerAuth } from "../src/auth"
import { FileSystemHandler } from "../src/handlers/fs"
import { LocationMiddleware, layer } from "../src/location"
import { authorizationLayer } from "../src/middleware/authorization"
import { schemaErrorLayer } from "../src/middleware/schema-error"

// A Location's task tool captures the process-global Session services, so the fixture exports them as the server does.
const services = AppNodeBuilder.build(
  LayerNode.group([
    Database.node,
    LocationServiceMap.node,
    AppProcess.node,
    FSUtil.node,
    ProjectV2.node,
    SessionV2.node,
    SessionExecution.node,
  ]),
  [[SessionExecution.node, SessionExecution.noopLayer]],
)
// Serve the actual fs group, handler and location middleware over TCP; other API groups are outside this fixture.
const routes = HttpApiBuilder.layer(
  HttpApi.make("server").add(makeFileSystemGroup(LocationMiddleware)).middleware(SchemaErrorMiddleware),
).pipe(
  Layer.provide(FileSystemHandler),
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

const read = (file: string, directory: string) =>
  HttpClientRequest.get("/api/fs/read").pipe(
    HttpClientRequest.setUrlParam("path", file),
    HttpClientRequest.setUrlParam("location[directory]", directory),
    HttpClient.execute,
  )

const list = (file: string, directory: string) =>
  HttpClientRequest.get("/api/fs/list").pipe(
    HttpClientRequest.setUrlParam("path", file),
    HttpClientRequest.setUrlParam("location[directory]", directory),
    HttpClient.execute,
  )

it.live("fs.list answers the declared 400 for a path it cannot serve", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    )
    const directory = yield* Effect.promise(() => fs.realpath(tmp.path))
    yield* Effect.promise(() => fs.writeFile(path.join(directory, "hello.txt"), "hello"))

    const served = yield* list(".", directory)
    expect(served.status).toBe(200)

    for (const [file, kind] of [
      ["missing", "file_not_found"],
      ["../outside", "path_outside_location"],
    ] as const) {
      const refused = yield* list(file, directory)
      expect(refused.status).toBe(400)
      expect(yield* refused.json).toMatchObject({ _tag: "InvalidRequestError", kind, field: "path" })
    }
  }),
)

it.live("fs.read serves a file and answers the declared 400 for a path it cannot serve", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    )
    const directory = yield* Effect.promise(() => fs.realpath(tmp.path))
    yield* Effect.promise(() => fs.writeFile(path.join(directory, "hello.txt"), "hello"))
    yield* Effect.promise(() => fs.mkdir(path.join(directory, "folder")))

    // A sparse file past the cap costs no disk or memory to create.
    yield* Effect.promise(async () => {
      await fs.writeFile(path.join(directory, "huge.bin"), "")
      await fs.truncate(path.join(directory, "huge.bin"), FileSystem.READ_LIMIT + 1)
    })

    const served = yield* read("hello.txt", directory)
    expect(served.status).toBe(200)
    expect(yield* served.text).toBe("hello")
    // The file is served in the type its extension names, so the browser must not sniff or script it.
    expect(served.headers["x-content-type-options"]).toBe("nosniff")
    expect(served.headers["content-security-policy"]).toBe("sandbox")

    for (const [file, kind] of [
      ["missing.txt", "file_not_found"],
      ["../outside.txt", "path_outside_location"],
      ["folder", "not_a_file"],
      ["huge.bin", "file_too_large"],
    ]) {
      const refused = yield* read(file, directory)
      expect(refused.status).toBe(400)
      expect(yield* refused.json).toMatchObject({ _tag: "InvalidRequestError", kind, field: "path" })
    }
  }),
)

it.live("fs.read isolates untrusted HTML and SVG with sandbox headers and intact bytes", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    )
    const directory = yield* Effect.promise(() => fs.realpath(tmp.path))
    for (const [file, content] of [
      ["untrusted-page.html", '<script>document.title = "untrusted"</script>'],
      ["untrusted.svg", '<svg xmlns="http://www.w3.org/2000/svg"><script>document.title = "untrusted"</script></svg>'],
    ]) {
      yield* Effect.promise(() => fs.writeFile(path.join(directory, file), content))
      const served = yield* read(file, directory)
      expect(served.status).toBe(200)
      expect(served.headers["content-security-policy"]).toBe("sandbox")
      expect(served.headers["x-content-type-options"]).toBe("nosniff")
      expect(yield* served.text).toBe(content)
    }
  }),
)

it.live("fs.read and fs.list resolve the requested Location independently across concurrent requests", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    )
    const directory = yield* Effect.promise(() => fs.realpath(tmp.path))
    const first = path.join(directory, "first")
    const second = path.join(directory, "second")
    yield* Effect.promise(async () => {
      await fs.mkdir(first)
      await fs.mkdir(second)
      await fs.writeFile(path.join(first, "shared.txt"), "first-location")
      await fs.writeFile(path.join(second, "shared.txt"), "second-location")
      await fs.writeFile(path.join(second, "second-only.txt"), "second-only")
    })

    const results = yield* Effect.all(
      [read("shared.txt", first), read("shared.txt", second), list(".", first), list(".", second)],
      { concurrency: "unbounded" },
    )
    expect(results.map((response) => response.status)).toEqual([200, 200, 200, 200])
    expect(yield* results[0].text).toBe("first-location")
    expect(yield* results[1].text).toBe("second-location")
    expect(yield* results[2].json).toMatchObject({ data: [{ path: "shared.txt", type: "file" }] })
    expect(yield* results[3].json).toMatchObject({
      data: [{ path: "second-only.txt", type: "file" }, { path: "shared.txt", type: "file" }],
    })

    // A local API caller may explicitly select another Location. Relative paths must not escape the selected one.
    const refusedRead = yield* read("../second/shared.txt", first)
    expect(refusedRead.status).toBe(400)
    expect(yield* refusedRead.json).toMatchObject({ _tag: "InvalidRequestError", kind: "path_outside_location" })
    const refusedList = yield* list("../second", first)
    expect(refusedList.status).toBe(400)
    expect(yield* refusedList.json).toMatchObject({ _tag: "InvalidRequestError", kind: "path_outside_location" })
  }),
)

const linux = process.platform === "linux" ? it.live : it.live.skip

linux("fs.read and fs.list accept internal symlinks but reject links to a sibling Location", () =>
  Effect.gen(function* () {
    const tmp = yield* Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
    )
    const directory = yield* Effect.promise(() => fs.realpath(tmp.path))
    const root = path.join(directory, "root")
    const sibling = path.join(directory, "sibling")
    yield* Effect.promise(async () => {
      await fs.mkdir(path.join(root, "inside"), { recursive: true })
      await fs.mkdir(sibling)
      await fs.writeFile(path.join(root, "inside", "internal.txt"), "internal-marker")
      await fs.writeFile(path.join(sibling, "external.txt"), "external-marker")
      await fs.symlink("inside", path.join(root, "internal-link"))
      await fs.symlink("../sibling", path.join(root, "external-link"))
      await fs.symlink("../sibling/external.txt", path.join(root, "external-file-link"))
    })

    const allowed = yield* read("internal-link/internal.txt", root)
    expect(allowed.status).toBe(200)
    expect(yield* allowed.text).toBe("internal-marker")
    const allowedList = yield* list("internal-link", root)
    expect(allowedList.status).toBe(200)
    expect(yield* allowedList.json).toMatchObject({ data: [{ path: "internal-link/internal.txt", type: "file" }] })

    for (const response of yield* Effect.all([
      read("external-link/external.txt", root),
      read("external-file-link", root),
      list("external-link", root),
    ], { concurrency: "unbounded" })) {
      expect(response.status).toBe(400)
      const body = yield* response.text
      expect(JSON.parse(body)).toMatchObject({ _tag: "InvalidRequestError", kind: "path_outside_location" })
      expect(body).not.toContain("external-marker")
    }
  }),
)
