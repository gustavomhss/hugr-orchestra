/** Launch-scope operator control, not a positive historical-resume proof.
 * Real Board dispatch, worktree discovery/scanner/push, persistent Session,
 * public Board/Atlas HTTP handlers. No synthetic SQL, grant mutation, or Atlas
 * authority callbacks. The intentionally unlanded attempt must not resume. */
import fs from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { createHash } from "node:crypto"

const phase = process.argv[2], root = process.argv[3]
if (!root || !["assign", "grant", "withdraw"].includes(phase)) throw new Error("invalid operator phase")
const repo = path.join(root, "repo"), remote = path.join(root, "origin.git"), worktree = path.join(root, "worktree")
const key = "RIVOP", task = key + "-1", member = "backend"
const actor = "fixture@example.invalid"
const initialGrant = process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
function must(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message) }
const object = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)
const originalFetch = globalThis.fetch
// The only external fetch this fixture permits is the normal digest-pinned
// scanner acquisition on the CI runner. No model, GitHub API, or corpus upload.
Object.defineProperty(globalThis, "fetch", { configurable: true, value: (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
  must(/^https:\/\/github\.com\/gitleaks\/gitleaks\/releases\/download\/v8\.30\.1\/gitleaks_8\.30\.1_linux_(x64|arm64)\.tar\.gz$/.test(url),
    "network outside pinned scanner forbidden")
  return originalFetch(input, init)
} })
const git = async (directory: string, ...args: string[]) => {
  const child = Bun.spawn(["git", "-c", "commit.gpgsign=false", "-c", "user.email=fixture@example.invalid",
    "-c", "user.name=Fixture", ...args], { cwd: directory, stdin: "ignore", stdout: "pipe", stderr: "pipe" })
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  must(code === 0, "fixture Git command failed: " + args[0] + ": " + err.slice(-300))
  return out.trim()
}
if (phase === "assign") {
  await git(root, "init", "--bare", remote)
  await git(root, "-c", "init.defaultBranch=main", "init", repo)
  // The Atlas runtime resolves its actor in independent Git invocations,
  // not the transient -c user.email used by this fixture's commit helper.
  await git(repo, "config", "--local", "user.email", actor)
  await fs.mkdir(path.join(repo, ".orchestra"))
  await fs.writeFile(path.join(repo, ".orchestra", "ci.json"), JSON.stringify({
    bundle: { size: 1, waitMinutes: 600 }, merge: "merge", snapshots: { remote: "origin" },
  }))
  await fs.writeFile(path.join(repo, "fixture.txt"), "synthetic base\n")
  await git(repo, "add", ".")
  await git(repo, "commit", "-m", "synthetic base")
  await git(repo, "remote", "add", "origin", pathToFileURL(remote).href)
  await git(repo, "push", "--quiet", "origin", "main")
  await git(repo, "worktree", "add", "-b", "card-1", worktree)
  await fs.writeFile(path.join(worktree, "fixture.txt"), "synthetic work in progress\n")
}

// Match the CLI native fixture's import order and actual contribution graph.
const { Credential } = await import("@orchestra/core/credential")
const { Database } = await import("@orchestra/core/database/database")
const { AppNodeBuilder } = await import("@orchestra/core/effect/app-node-builder")
const { makeGlobalNode } = await import("@orchestra/core/effect/app-node")
const { LayerNode } = await import("@orchestra/core/effect/layer-node")
await import("@orchestra/core/permission/saved")
const { SessionV2, SessionMessage } = await import("@orchestra/core/session")
const { SessionExecution } = await import("@orchestra/core/session/execution")
const { SessionExecutionLocal } = await import("@orchestra/core/session/execution/local")
const { EventV2 } = await import("@orchestra/core/event")
const { Host } = await import("@orchestra/core/host")
const { Location } = await import("@orchestra/core/location")
const { LocationServiceMap } = await import("@orchestra/core/location-service-map")
const { ApplicationTools } = await import("@orchestra/core/tool/application-tools")
const { MaestroSeatsV2 } = await import("@orchestra/maestro/v2/seats")
const { ContinuityV2 } = await import("@orchestra/continuity/v2")
const { Board } = await import("@orchestra/core/board/board")
const { Project } = await import("@orchestra/core/project")
const { Global } = await import("@orchestra/core/global")
const { AppProcess } = await import("@orchestra/core/process")
const { GitCli } = await import("@orchestra/core/git-cli")
const { Npm } = await import("@orchestra/core/npm")
const { BackendToolkit } = await import("@orchestra/core/backend-toolkit")
const { RivetAtlas } = await import("@orchestra/core/rivet-atlas")
const { Config } = await import("@orchestra/core/config")
const { AgentV2 } = await import("@orchestra/core/agent")
const { AbsolutePath } = await import("@orchestra/core/schema")
const { SessionRunnerModel } = await import("@orchestra/core/session/runner/model")
const { ProviderV2 } = await import("@orchestra/core/provider")
const { ModelV2 } = await import("@orchestra/core/model")
const { LayerNodePlatform } = await import("@orchestra/core/effect/app-node-platform")
const { Effect, Layer, Option, Stream, Schema } = await import("effect")
const { HttpRouter, HttpServer } = await import("effect/unstable/http")
const { HttpApi, HttpApiBuilder } = await import("effect/unstable/httpapi")
const { Auth, LLMClient, LLMEvent, Model } = await import("../../../../packages/llm/src")
const { route } = await import("../../../../packages/llm/src/protocols/openai-chat")
const { AtlasGroup } = await import("../../../../packages/protocol/src/groups/atlas")
const { BoardGroup } = await import("../../../../packages/protocol/src/groups/board")
const { Authorization } = await import("../../../../packages/protocol/src/middleware/authorization")
const { SchemaErrorMiddleware } = await import("../../../../packages/protocol/src/middleware/schema-error")
const { AtlasHandler } = await import("../../../../packages/server/src/handlers/atlas")
const { BoardHandler } = await import("../../../../packages/server/src/handlers/board")
const { LocationMiddleware, layer: locationLayer } = await import("../../../../packages/server/src/location")
const { ServerAuth } = await import("../../../../packages/server/src/auth")
const { authorizationLayer } = await import("../../../../packages/server/src/middleware/authorization")
const { schemaErrorLayer } = await import("../../../../packages/server/src/middleware/schema-error")

const inert = route.with({ auth: Auth.none, endpoint: { baseURL: "http://127.0.0.1:9" },
  limits: { context: 40_000, input: 38_000, output: 2_000 },
  transport: { ...route.transport, frames: () => Stream.die("external transport forbidden") } })
const model = Model.make({ id: "rivet-operator-fixture", provider: "fixture", route: inert })
const modelRef = { providerID: ProviderV2.ID.make(model.provider), id: ModelV2.ID.make(model.id) }
let providerTurns = 0
const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
  prepare: () => Effect.die("fixture client cannot dispatch"), generate: () => Effect.die("no auxiliary inference"),
  stream: () => {
    must(phase === "assign" && ++providerTurns === 1, "unexpected model turn")
    return Stream.fromIterable([LLMEvent.stepStart({ index: 0 }), LLMEvent.textStart({ id: "source-final" }),
      LLMEvent.textDelta({ id: "source-final", text: "Synthetic work not reviewed or landed." }),
      LLMEvent.textEnd({ id: "source-final" }), LLMEvent.stepFinish({ index: 0, reason: "stop" }), LLMEvent.finish({ reason: "stop" })])
  },
}))
const config = Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed([
  new Config.Document({ type: "document", info: Schema.decodeUnknownSync(Config.Info)({
    rivet: { enabled: true }, compaction: { auto: false }, tool_output: { lean: { enabled: false } },
  }) }),
]) }))
const boardNode = makeGlobalNode({ service: Board.Service, layer: Board.layerWith({
  gh: () => Effect.succeed({ exitCode: 1, stdout: "", stderr: "fixture GitHub API unavailable" }),
}), deps: [Database.node, EventV2.node, Credential.node, AppProcess.node, Global.node] })
const merged = Host.merge([MaestroSeatsV2.contribution, ContinuityV2.contribution])
const services = AppNodeBuilder.build(LayerNode.group([
  ApplicationTools.node, Database.node, EventV2.node, LocationServiceMap.node, SessionV2.node, SessionExecution.node,
  // AtlasHandler captures the global LLMClient during HTTP route construction;
  // a transitive Location dependency does not export it in the host context.
  Board.node, RivetAtlas.node, Project.node, Npm.node, AppProcess.node, GitCli.node, Global.node,
  LayerNodePlatform.llmClient, ...merged.nodes,
]), [[SessionExecution.node, SessionExecutionLocal.node], ...merged.replacements, [Board.node, boardNode],
  [LayerNodePlatform.llmClient, client], [SessionRunnerModel.node, SessionRunnerModel.layerWith(() => Effect.succeed(model))],
  [Config.node, config]], merged.locationNodes)
const api = HttpApi.make("server").add(BoardGroup).add(AtlasGroup.middleware(LocationMiddleware))
  .middleware(Authorization).middleware(SchemaErrorMiddleware)
const auth = ServerAuth.headers({ username: "orchestra", password: "fixture" })
const statePath = path.join(root, "operator-receipt.json")
const ref = Location.Ref.make({ directory: AbsolutePath.make(repo) })
const sourceRef = Location.Ref.make({ directory: AbsolutePath.make(worktree) })
const report = await Effect.runPromise(Effect.gen(function* () {
  const context = yield* Layer.build(services)
  const routes = HttpApiBuilder.layer(api).pipe(
    Layer.provide(Layer.mergeAll(BoardHandler, AtlasHandler)),
    Layer.provide(locationLayer),
    Layer.provide(authorizationLayer), Layer.provide(schemaErrorLayer),
    Layer.provide(ServerAuth.Config.configLayer({ username: "orchestra", password: Option.some("fixture") })),
    Layer.provide(Layer.succeedContext(context)), Layer.provide(HttpServer.layerServices))
  const web = yield* Effect.acquireRelease(
    Effect.sync(() => HttpRouter.toWebHandler(routes, { disableLogger: true })),
    (value) => Effect.promise(() => value.dispose()))
  const request = (pathname: string, payload?: unknown) => Effect.promise(async () => {
    const url = new URL(pathname, "http://orchestra.test")
    url.searchParams.set("location[directory]", repo)
    const response = await web.handler(new Request(url, { method: payload === undefined ? "GET" : "POST",
      headers: { ...auth, "content-type": "application/json" },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) }))
    const body: unknown = await response.json().catch(() => null)
    must(response.status === 200 && object(body), "operator HTTP " + pathname + ": " + response.status)
    return body
  })
  const run = Effect.gen(function* () {
    const board = yield* Board.Service, sessions = yield* SessionV2.Service, db = yield* Database.Service
    must(db.filename === path.join(root, "operator.db"), "persistent isolated fixture DB required")
    let grant: import("@orchestra/core/rivet-atlas").RivetAtlas.Grant
    if (phase === "assign") {
      must(initialGrant === undefined, "assign must start ungranted")
      const maestro = yield* sessions.create({ location: ref, agent: AgentV2.ID.make("maestro"), model: modelRef })
      const source = yield* sessions.create({ location: sourceRef, agent: AgentV2.ID.make(member), model: modelRef })
      must(maestro.projectID === source.projectID && maestro.location.directory === repo &&
        source.location.directory === worktree && maestro.agent === "maestro" && source.agent === member, "real native placement mismatch")
      yield* board.project({ key, name: "Synthetic Operator", repo, github_repo: "acme/" + key, reason: "Fixture" })
      const created = yield* request("/api/board/" + key + "/issue", { title: "Synthetic source" })
      must(object(created.issue) && created.issue.ref === task && created.issue.sessionID === null, "owner creates only backlog proposal")
      // The trusted host writer is bound to the actual Maestro Session. No
      // synthesized tool receipt: this is the supported host Board interface.
      const writer = { kind: "seat" as const, seat: maestro.agent, sessionID: maestro.id, messageID: null, callID: null, model: modelRef }
      yield* board.issue({ project: key, number: 1, seat: member, session: source.id, branch: "card-1",
        reason: "Assign exact synthetic native session" }, writer)
      yield* board.move({ project: key, number: 1, stage: "building", reason: "Dispatch work" }, writer)
      const pushed = yield* board.snapshotPush(key, 1)
      must(pushed.status === "pushed" && pushed.ref === "refs/orchestra/wip/" + task + "/a1", "real scanner-backed snapshot not pushed")
      const snapshot = yield* Effect.promise(() => git(remote, "show", pushed.ref + ":fixture.txt"))
      must(snapshot === "synthetic work in progress", "actual bare remote snapshot missing")
      yield* sessions.rename({ sessionID: source.id, title: "Rivet operator synthetic source" })
      yield* sessions.prompt({ sessionID: source.id, id: SessionMessage.ID.make("msg_operator_source"),
        prompt: { text: "Synthetic source review intentionally remains unlanded." }, delivery: "queue", resume: false })
      yield* sessions.resume(source.id)
      must(providerTurns === 1, "native source runner did not settle")
      grant = { projectId: source.projectID, repo: "acme/" + key, taskId: task, attempt: 1, member, sessionId: source.id }
      const installed = yield* request("/api/atlas/install", {})
      must(object(installed.data) && installed.data.state === "ok" && installed.data.installed === true &&
        installed.data.refusal === null && installed.data.actor === actor && installed.data.gitignore !== "failed" &&
        object(installed.location) && installed.location.directory === repo && object(installed.location.project) &&
        installed.location.project.directory === repo && installed.location.project.id === grant.projectId,
        "actual Atlas installation refused or wrong canonical root: " + JSON.stringify(installed.data))
      yield* Effect.promise(() => fs.writeFile(statePath, JSON.stringify(grant), { mode: 0o600 }))
    } else {
      const raw = yield* Effect.promise(() => fs.readFile(statePath, "utf8"))
      const parsed = RivetAtlas.parseGrant(raw)
      must(parsed, "prior exact host grant identity unavailable")
      grant = parsed
      must((phase === "grant" && initialGrant === raw && RivetAtlas.granted(grant)) ||
        (phase === "withdraw" && initialGrant === undefined && !RivetAtlas.currentGrant()), "new process launch consent mismatch")
    }
    const execution = yield* request("/api/board/" + key + "/issue/1/execution")
    must(Array.isArray(execution.attempts) && execution.attempts.length === 1 && object(execution.attempts[0]) &&
      execution.attempts[0].sessionID === grant.sessionId && execution.attempts[0].n === 1 &&
      execution.attempts[0].seat === member && execution.attempts[0].branch === "card-1" &&
      execution.attempts[0].outcome === null, "durable actual Board attribution mismatch")
    const prior = yield* sessions.get(SessionV2.ID.make(grant.sessionId))
    must(prior.projectID === grant.projectId && prior.location.directory === worktree, "source session not preserved across process")
    const history = yield* sessions.messages({ sessionID: prior.id })
    must(history.some((message) => message.type === "user" && message.id === "msg_operator_source") &&
      history.some((message) => message.type === "assistant"), "durable actual source history absent")
    // A structural snapshot can look healthy even when the store never
    // installed. Prove the supported installation, persistent actor/policy,
    // canonical Location and actual non-missing store before testing authority.
    const health = yield* request("/api/atlas/health")
    must(object(health.data) && health.data.state === "ok" && health.data.actor === actor &&
      object(health.location) && health.location.directory === repo && object(health.location.project) &&
      health.location.project.id === grant.projectId && health.location.project.directory === repo,
      "actual Atlas store health/canonical binding unavailable")
    const policySHA256 = yield* Effect.promise(async () => {
      const store = path.join(repo, ".atlas"), policy = path.join(store, "policy.json")
      must(await fs.realpath(store) === store && (await fs.lstat(store)).isDirectory() &&
        (await fs.lstat(policy)).isFile() && await fs.realpath(policy) === policy,
        "actual installed canonical Atlas policy missing")
      must(await git(repo, "config", "--local", "user.email") === actor, "persistent repository actor missing")
      const raw = await fs.readFile(policy)
      const document: unknown = JSON.parse(raw.toString("utf8"))
      must(object(document) && object(document.authz) && object(document.authz.scopes) &&
        Array.isArray(document.authz.scopes["atlas:mined"]) && document.authz.scopes["atlas:mined"].includes(actor),
        "actual installed Atlas policy did not persist actor scope")
      const digest = createHash("sha256").update(raw).digest("hex")
      const proof = path.join(root, "operator-atlas-policy.sha256")
      if (phase === "assign") await fs.writeFile(proof, digest, { mode: 0o600 })
      else must(await fs.readFile(proof, "utf8") === digest, "installed Atlas policy changed across restart")
      return digest
    })
    const snapshot = yield* request("/api/atlas/snapshot")
    must(object(snapshot.data) && snapshot.data.state === "ok" && object(snapshot.data.readManifest) &&
      typeof snapshot.data.readManifest.manifestId === "string" && snapshot.data.readManifest.projectId === grant.projectId &&
      object(snapshot.data.readManifest.consistency) && Array.isArray(snapshot.data.readManifest.consistency.limitations) &&
      !snapshot.data.readManifest.consistency.limitations.includes("atlas-store-missing"), "actual Atlas read manifest/store unavailable")
    const denied = yield* request("/api/atlas/workspace/prepare", { request: {
      kind: "resume", mode: "origin-bound", taskId: task, member, attempt: 1,
      previousSessionId: grant.sessionId, eventId: "deliberately-unlanded", expectedManifestId: snapshot.data.readManifest.manifestId,
    } })
    const expected = phase === "grant" ? "origin-authority-unavailable" : "origin-grant-unavailable"
    must(object(denied.data) && denied.data.state === "blocked" && denied.data.reason === expected,
      "exact HTTP refusal mismatch: " + JSON.stringify(denied.data))
    must(process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT === initialGrant, "fixture mutated launch consent")
    return { phase, grant, database: db.filename, attempts: execution.attempts.length, blocked: denied.data.reason, providerTurns,
      atlasRoot: repo, atlasActor: actor, policySHA256 }
  })
  return yield* run.pipe(Effect.provide(Layer.succeedContext(context)))
}).pipe(Effect.scoped))
console.log("RIVET_OPERATOR_FLOW " + JSON.stringify(report))
