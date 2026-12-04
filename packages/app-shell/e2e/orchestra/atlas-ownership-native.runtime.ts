import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { openSurface, prepareWorkspaceOwn } from "@orchestra/atlas-boundary/surface"
import { AtlasSnapshotResult } from "@orchestra/schema/atlas-screen"
import { AtlasHostExecuteResult, AtlasHostPrepareResult } from "@orchestra/schema/atlas-host"
import { Effect, Layer, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { HttpRouter, HttpServer } from "effect/unstable/http"

export type AtlasOwnershipNativeReady = {
  processId: number
  origin: string
  directory: string
  historyDirectory: string
  projectId: string
  accessContextId: string
  manifestId: string
  corpusRevision: string
  anchor: string
  scope: string
}

// Run only in the Bun child. Core's import-time paths inherit the isolated environment set by the launcher.
async function serve(checkout: string, temporary: string, receiptPath: string, previousReceiptPath?: string, corpusName = "corpus") {
  assert.equal(process.env.CI, "true")
  assert.equal(process.platform, "linux")
  assert.equal(realpathSync(checkout), realpathSync(process.env.GITHUB_WORKSPACE!))
  assert.equal(realpathSync(temporary), resolve(temporary))
  assert.equal(temporary.startsWith(`${checkout}/`), false)
  assert.equal(process.env.ORCHESTRA_TEST_HOME, temporary)
  assert.equal(process.env.XDG_DATA_HOME, join(temporary, "data"))
  assert.equal(process.env.ORCHESTRA_DB, join(temporary, "orchestra.sqlite"))
  assert.match(corpusName, /^[a-z][a-z-]*$/)
  const directory = join(temporary, corpusName)
  const previous = previousReceiptPath ? Schema.decodeUnknownSync(Schema.Struct({
    state: Schema.Literal("completed"), revision: Schema.String, productionStore: Schema.Literal(false),
    ready: Schema.Struct({ processId: Schema.Number, origin: Schema.String, directory: Schema.String }),
    corpus: Schema.Struct({
      projectId: Schema.String, accessContextId: Schema.String, corpusRevision: Schema.String, corpusTree: Schema.String,
      emitted: Schema.Struct({ id: Schema.String }),
      source: Schema.Struct({ repository: Schema.String, revision: Schema.String, tree: Schema.String,
        files: Schema.Array(Schema.Struct({ path: Schema.String, gitBlob: Schema.String, bytes: Schema.Number, sha256: Schema.String })) }),
    }),
  }))(JSON.parse(readFileSync(previousReceiptPath, "utf8"))) : undefined
  assert.equal(existsSync(directory), Boolean(previous))
  if (previous) {
    assert.equal(previous.revision, process.env.GITHUB_SHA)
    assert.equal(previous.ready.directory, directory)
    assert.notEqual(previous.ready.processId, process.pid)
    assert.equal(previous.corpus.source.revision, process.env.GITHUB_SHA)
    for (const source of previous.corpus.source.files)
      assert.equal(digest(readFileSync(join(directory, source.path))), source.sha256)
  }
  const anchor = "packages/app-shell/src/orchestra/chapters/atlas/atlas-route.ts"
  const scope = dirname(anchor)
  const requests: {
    actor: string; method: string; path: string; directory: string | null; status: number | null
    request?: unknown; responseSha256?: string
  }[] = []
  const observationErrors: string[] = []
  const receipt: Record<string, unknown> = {
    schemaVersion: 1, kind: "atlas-ownership-native-httpapi", state: "preparing",
    revision: process.env.GITHUB_SHA ?? null,
    productionStore: false, humanSessions: 0, humanAcceptance: "NOT_GRANTED",
    processId: process.pid, processRestart: previous ? "REOPENED_EXISTING_STORE" : "INITIAL_PROCESS", requests, observationErrors,
    seedActions: previous ? [] : ["copy-source", "git-init", "install", "territory", "draft", "emit"],
    previousProcess: previous ? { processId: previous.ready.processId,
      receiptSha256: digest(readFileSync(previousReceiptPath!)) } : null,
    ports: ["openSurface.install", "openSurface.territory", "openSurface.draft", "openSurface.emit",
      "Server.createRoutes", "HttpRouter.toWebHandler", "HTTP atlas.snapshot", "HTTP atlas.own",
      "HTTP atlas.workspacePrepare", "HTTP atlas.workspaceExecute", "HTTP atlas.workspaceActivity",
      "HTTP atlas.workspaceOperation", "prepareWorkspaceOwn context readback"],
    limits: ["One unchanged source file copied into an isolated Git corpus; no live owner store",
      "No index is created; native coverage and verification remain as returned",
      "The territory and advisory fact are explicit test declarations, not human authority",
      "Local files do not prove Git publication or delivery to an agent",
      "The local HttpApi has no password; authentication is not qualified by this journey",
      "Restart coverage is a graceful isolated process replacement, not crash or power-loss recovery"],
  }
  const save = () => {
    receipt.counts = {
      prepare: requests.filter((item) => item.method === "POST" && item.path === "/api/atlas/workspace/prepare").length,
      execute: requests.filter((item) => item.method === "POST" && item.path === "/api/atlas/workspace/execute").length,
      operationReads: requests.filter((item) => item.method === "GET" && item.path.startsWith("/api/atlas/workspace/operations/")).length,
      activityReads: requests.filter((item) => item.method === "GET" && item.path === "/api/atlas/workspace/activity").length,
      sessionMutations: requests.filter((item) => item.method !== "GET" && item.path.startsWith("/api/session")).length,
    }
    writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n")
  }
  save()
  const shutdown = Promise.withResolvers<void>()
  process.stdin.resume()
  process.stdin.once("end", () => shutdown.resolve())
  process.once("SIGTERM", () => shutdown.resolve())
  process.once("SIGINT", () => shutdown.resolve())
  let close: (() => Promise<void>) | undefined
  try {
    const { AppProcess } = await import("@orchestra/core/process")
    const { LayerNode } = await import("@orchestra/core/effect/layer-node")
    const seed = previous?.corpus ?? await Effect.runPromise(Effect.gen(function* () {
      const processes = yield* AppProcess.Service
      const git = (cwd: string, ...args: string[]) => processes.run(ChildProcess.make("git", args, { cwd })).pipe(
        Effect.flatMap(AppProcess.requireSuccess), Effect.map((value) => value.stdout.toString("utf8").trim()),
      )
      const sourceRevision = yield* git(checkout, "rev-parse", "HEAD")
      assert.equal(sourceRevision, process.env.GITHUB_SHA)
      const sourceTree = yield* git(checkout, "rev-parse", "HEAD^{tree}")
      const sourceBlob = yield* git(checkout, "rev-parse", `HEAD:${anchor}`)
      assert.equal(yield* git(checkout, "hash-object", "--", anchor), sourceBlob)
      mkdirSync(dirname(join(directory, anchor)), { recursive: true })
      copyFileSync(join(checkout, anchor), join(directory, anchor))
      const source = readFileSync(join(checkout, anchor))
      assert.deepEqual(readFileSync(join(directory, anchor)), source)
      assert.ok(source.toString("utf8").includes("export function parseAtlasRoute"))
      yield* git(directory, "init", "-q", "--initial-branch=atlas-own-corpus")
      yield* git(directory, "config", "user.name", "Atlas ownership integration")
      yield* git(directory, "config", "user.email", "atlas-ci@example.invalid")
      yield* git(directory, "config", "commit.gpgsign", "false")
      yield* git(directory, "config", "core.autocrlf", "false")
      yield* git(directory, "add", "--", anchor)
      yield* git(directory, "commit", "-q", "-m", `test(atlas): copy Ownership integration source${corpusName === "corpus" ? "" : ` for ${corpusName}`}`)
      const projectId = yield* git(directory, "rev-parse", "HEAD")
      const accessContextId = `project:${projectId}:local-project-read`
      const surface = openSurface(directory, { projectId, accessContextId })
      const install = surface.install()
      assert.equal(install.installed, true, JSON.stringify(install))
      const territory = surface.territory({ name: "Ownership integration corpus", owner: "atlas-integration-reviewer",
        tier: "T2", globs: [scope, `${scope}/**`], projectId, token: "atlas-integration-declaration" })
      assert.ok(territory.state === "ok" && territory.ok, JSON.stringify(territory))
      yield* git(directory, "add", "--", ".gitignore", "TERRITORY-CATALOG.json")
      yield* git(directory, "commit", "-q", "-m", "test(atlas): declare isolated Ownership territory")
      const corpusRevision = yield* git(directory, "rev-parse", "HEAD")
      const draft = surface.draft({ anchor, slot: "definition", claim: "This source defines Atlas route paths and query parsing." })
      if (draft.state !== "ok" || !draft.ok || !draft.data) throw new Error(`Native draft refused: ${JSON.stringify(draft)}`)
      const emitted = surface.emit({ fact: draft.data.draft.fact, at: draft.data.draft.rev })
      if (emitted.state !== "ok" || !emitted.ok || !emitted.data?.emitted) throw new Error(`Native emit refused: ${JSON.stringify(emitted)}`)
      return { projectId, accessContextId, corpusRevision, install, territory, draft: draft.data, emitted: emitted.data,
        corpusTree: yield* git(directory, "rev-parse", "HEAD^{tree}"),
        source: { repository: "gustavomhss/hugr-orchestra", revision: sourceRevision, tree: sourceTree,
          files: [{ path: anchor, gitBlob: sourceBlob, bytes: source.length, sha256: digest(source) }] } }
    }).pipe(Effect.provide(LayerNode.compile(AppProcess.node)), Effect.scoped))
    receipt.corpus = { ...seed, directory, indexed: false,
      declaredTestAuthority: { actor: "atlas-ci@example.invalid", owner: "atlas-integration-reviewer", tier: "T2", productionAuthority: false } }
    save()

    const { createRoutes } = await import("@orchestra/server/routes")
    const { AppNodeBuilder } = await import("@orchestra/core/effect/app-node-builder")
    const { Credential } = await import("@orchestra/core/credential")
    const { PermissionSaved } = await import("@orchestra/core/permission/saved")
    const { ClaudeCodeAccount } = await import("@orchestra/core/claude-code-account")
    const webRoot = join(checkout, "apps/web/dist")
    receipt.webUI = { root: webRoot, htmlSha256: digest(readFileSync(join(webRoot, "index.html"))),
      renderer: "Unchanged production bundle built by playwright.production.config.ts and served by Server.WebUi" }
    const web = HttpRouter.toWebHandler(createRoutes({ allowedHosts: ["127.0.0.1"], webRoot }).pipe(
      HttpRouter.provideRequest(AppNodeBuilder.build(LayerNode.group([Credential.node, PermissionSaved.node, ClaudeCodeAccount.node]))),
      Layer.provide(HttpServer.layerServices),
    ), { disableLogger: true })
    const server = Bun.serve({
      hostname: "127.0.0.1", port: previous ? Number(new URL(previous.ready.origin).port) : 0,
      async fetch(request, listener) {
        const url = new URL(request.url)
        const observed = url.pathname.startsWith("/api/")
        const item = { actor: request.headers.get("x-atlas-integration-observation") ?? "browser",
          method: request.method, path: url.pathname,
          directory: url.searchParams.get("location[directory]"), status: null as number | null,
          ...(request.method === "POST" && url.pathname.startsWith("/api/atlas/workspace/")
            ? { request: await request.clone().json() as unknown } : {}) }
        if (observed) { requests.push(item); save() }
        const response = await web.handler(request)
        // The real event heartbeat is longer than Bun's default idle timeout.
        if (response.headers.get("content-type")?.split(";")[0]?.trim() === "text/event-stream") listener.timeout(request, 0)
        if (!observed) return response
        item.status = response.status
        if (url.pathname.startsWith("/api/atlas/") && response.headers.get("content-type")?.includes("application/json")) {
          const bytes = await response.clone().text()
          Object.assign(item, { responseSha256: digest(bytes) })
          if (url.pathname === "/api/atlas/workspace/prepare" && response.status === 200) {
            const prepared = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasHostPrepareResult }))(JSON.parse(bytes)).data
            receipt.preparation = prepared.state === "prepared" ? { state: prepared.state, kind: prepared.preview.kind,
              target: prepared.preview.target, manifestId: prepared.preview.manifestId, preparedDigest: prepared.preview.preparedDigest,
              files: prepared.preview.files.map(({ path, beforeDigest, afterDigest, content }) => ({ path, beforeDigest, afterDigest,
                bytes: Buffer.byteLength(content), sha256: digest(content) })) } : prepared
          }
          if (url.pathname === "/api/atlas/workspace/execute" && response.status === 200) {
            const executed = Schema.decodeUnknownSync(Schema.Struct({ data: AtlasHostExecuteResult }))(JSON.parse(bytes)).data
            receipt.execution = executed
            if (executed.state === "ok" && executed.receipt.state === "materialized") {
              // Observe native readback before the browser can make its deliberate later edit. The response is unchanged.
              try {
                const readback = prepareWorkspaceOwn({ root: directory, projectId: seed.projectId, scope: anchor, mode: "context" })
                receipt.readback = readback.state !== "ready" ? readback : { state: readback.state,
                  sourceRevision: readback.context.sourceRevision,
                  units: readback.context.units.map((entry) => ({ unit: entry.unit, path: entry.path,
                    sha256: digest(entry.content), bytes: Buffer.byteLength(entry.content), drillUnits: entry.receipt.drillUnits })) }
              } catch (error) {
                // Evidence collection must not turn the real handler's successful response into a different outcome.
                observationErrors.push(error instanceof Error ? error.message : String(error))
              }
            }
          }
        }
        save()
        return response
      },
    })
    close = async () => { try { await server.stop(true) } finally { await web.dispose() } }
    const origin = `http://127.0.0.1:${server.port}`
    const sessions = async (phase: "sessions-before" | "sessions-after") => {
      const response = await fetch(new URL("/api/session", origin), { headers: { "x-atlas-integration-observation": phase } })
      assert.equal(response.status, 200)
      const body = Schema.decodeUnknownSync(Schema.Struct({ data: Schema.Array(Schema.Unknown), cursor: Schema.Struct({}) }))(await response.json())
      assert.equal(body.data.length, 0, "Ownership must not create a Session")
      return { count: body.data.length, status: response.status }
    }
    receipt.sessionsBefore = await sessions("sessions-before")
    const url = new URL("/api/atlas/snapshot", origin)
    url.searchParams.set("location[directory]", directory)
    const response = await fetch(url, { headers: { "x-atlas-integration-observation": "startup-snapshot" } })
    assert.equal(response.status, 200, await response.clone().text())
    const envelope = await response.json() as { location: { directory: string; project: { id: string } }; data: unknown }
    assert.equal(envelope.location.directory, directory)
    assert.equal(envelope.location.project.id, seed.projectId)
    const snapshot = Schema.decodeUnknownSync(AtlasSnapshotResult)(envelope.data)
    if (snapshot.state !== "ok" || !snapshot.catalog || !snapshot.readManifest)
      throw new Error("The actual HttpApi did not return a native catalog and read manifest")
    assert.equal(snapshot.readManifest.projectId, seed.projectId)
    assert.equal(snapshot.readManifest.policy?.accessContextId, seed.accessContextId)
    assert.equal(snapshot.readManifest.code?.revision, seed.corpusRevision)
    assert.ok(snapshot.catalog.nodes.some((node) => node.id === anchor))
    assert.ok(snapshot.facts.some((fact) => fact.hash === seed.emitted.id))
    if (previous) assert.equal(origin, previous.ready.origin)
    const { AtlasWorkspace } = await import("@orchestra/core/atlas")
    const { Global } = await import("@orchestra/core/global")
    const history = await AtlasWorkspace.directory({ data: Global.Path.data, projectId: seed.projectId, accessContextId: seed.accessContextId }, false)
    const ready: AtlasOwnershipNativeReady = { processId: process.pid, origin, directory, historyDirectory: history, projectId: seed.projectId,
      accessContextId: seed.accessContextId, manifestId: snapshot.readManifest.manifestId,
      corpusRevision: seed.corpusRevision, anchor, scope }
    receipt.state = "ready"
    receipt.ready = ready
    receipt.initialReadManifest = snapshot.readManifest
    receipt.coverage = snapshot.catalog.coverage
    save()
    process.stdout.write(`ATLAS_OWNERSHIP_NATIVE_READY ${JSON.stringify(ready)}\n`)
    await shutdown.promise
    receipt.sessionsAfter = await sessions("sessions-after")
    receipt.hostJournal = Object.fromEntries(["prepared", "operations"].map((kind) => {
      const root = join(history, kind)
      return [kind, !existsSync(root) ? [] : readdirSync(root).filter((file) => file.endsWith(".json")).sort().map((file) => {
        const bytes = readFileSync(join(root, file))
        return { file, bytes: bytes.length, sha256: digest(bytes) }
      })]
    }))
    receipt.corpusHeadAfter = await Effect.runPromise(Effect.gen(function* () {
      const processes = yield* AppProcess.Service
      return yield* processes.run(ChildProcess.make("git", ["rev-parse", "HEAD"], { cwd: directory })).pipe(
        Effect.flatMap(AppProcess.requireSuccess), Effect.map((value) => value.stdout.toString("utf8").trim()),
      )
    }).pipe(Effect.provide(LayerNode.compile(AppProcess.node)), Effect.scoped))
    assert.equal(receipt.corpusHeadAfter, seed.corpusRevision)
    assert.equal(digest(readFileSync(join(directory, anchor))), seed.source.files[0]!.sha256)
    await close()
    close = undefined
    receipt.state = "completed"
    receipt.serverClosed = true
    save()
  } catch (error) {
    receipt.state = "failed"
    receipt.error = error instanceof Error ? error.stack ?? error.message : String(error)
    save()
    throw error
  } finally {
    if (close) await close()
  }
}

function digest(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex")
}

if (import.meta.main) await serve(Bun.argv[2]!, Bun.argv[3]!, Bun.argv[4]!, Bun.argv[5] || undefined, Bun.argv[6])
