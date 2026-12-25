/** Four durable executable launches exercise native Board, Rivet, Atlas
 * in-process authenticated HTTP handlers, scanner and actual local bare Git.
 * Injected Config/owner permission policy, synthetic catalog, GitHub/CI
 * responses, local GitHub identity mapping and no-network LLM client are
 * explicit fixtures. No fixture supplies Atlas authority or writes SQL.
 * The production SessionRunnerModel resolver and actual selected protocol
 * lower each request to transport bytes; provider events are synthetic and
 * no socket/provider request is sent (this is not a distributed CLI test). */
import fs from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import type { LLMEvent as FixtureLLMEvent, LLMRequest, ToolResultPart } from "../../../../packages/llm/src"
import type { OpenAIChatBody } from "../../../../packages/llm/src/protocols/openai-chat"
import type { Grant } from "@orchestra/core/rivet-atlas"
import type { AtlasHostExecuteInput } from "@orchestra/schema/atlas-host"

const phase = process.argv[2], root = process.argv[3]
if (!root || !["assign", "land", "resume", "withdraw"].includes(phase)) throw new Error("invalid operator phase")
const repo = path.join(root, "repo"), remote = path.join(root, "origin.git"), worktree = path.join(root, "worktree")
const key = "RIVPOS", task = key + "-1", member = "backend", githubRepo = "acme/" + key
const bundleBranch = "bundle-" + key + "-1"
const actor = "fixture@example.invalid"
const sha = (text: string | Uint8Array) => createHash("sha256").update(text).digest("hex")
const bytes = (text: string) => Buffer.byteLength(text, "utf8")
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
  await git(repo, "config", "--local", "user.email", actor)
  await fs.mkdir(path.join(repo, ".orchestra"))
  await fs.writeFile(path.join(repo, ".orchestra", "ci.json"), JSON.stringify({
    bundle: { size: 1, waitMinutes: 600 }, merge: "merge", snapshots: { remote: "origin" },
    full: { checks: ["synthetic-review"] },
  }))
  await fs.writeFile(path.join(repo, "fixture.txt"), "synthetic base\n")
  await fs.writeFile(path.join(repo, ".gitattributes"), ".atlas/**/*.jsonl merge=union\n")
  await git(repo, "config", "core.autocrlf", "false")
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
const { makeGlobalNode, makeLocationNode } = await import("@orchestra/core/effect/app-node")
const { LayerNode } = await import("@orchestra/core/effect/layer-node")
await import("@orchestra/core/permission/saved")
const { SessionV2, SessionCompaction, SessionMessage } = await import("@orchestra/core/session")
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
const { Catalog } = await import("@orchestra/core/catalog")
const { PermissionV2 } = await import("@orchestra/core/permission")
const { ToolRegistry } = await import("@orchestra/core/tool/registry")
const { estimate } = await import("@orchestra/continuity/masking-rules")
const { readContext, readContextChunk } = await import("../../../../modules/atlas/boundary/src/generated/context.js")
const { recordPort } = await import("../../../../modules/atlas/boundary/src/generated/record.js")
const { readDigest } = await import("../../../../modules/atlas/boundary/src/generated/surface.js")
const { Harness } = await import("@orchestra/core/test/session-runner-harness")
const { SessionInputTable, SessionTable } = await import("@orchestra/core/session/sql")
const { hostStore } = await import("../../../../packages/core/src/atlas-host-store")
const { eq } = await import("drizzle-orm")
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
const { GenerationOptions, LLMClient, LLMEvent } = await import("../../../../packages/llm/src")
const { AtlasGroup } = await import("../../../../packages/protocol/src/groups/atlas")
const { BoardGroup } = await import("../../../../packages/protocol/src/groups/board")
const { Authorization } = await import("../../../../packages/protocol/src/middleware/authorization")
const { SchemaErrorMiddleware } = await import("../../../../packages/protocol/src/middleware/schema-error")
const { AtlasHostPreview, AtlasHostReceipt } = await import("@orchestra/schema/atlas-host")
const { AtlasHandler } = await import("../../../../packages/server/src/handlers/atlas")
const { BoardHandler } = await import("../../../../packages/server/src/handlers/board")
const { LocationMiddleware, layer: locationLayer } = await import("../../../../packages/server/src/location")
const { ServerAuth } = await import("../../../../packages/server/src/auth")
const { authorizationLayer } = await import("../../../../packages/server/src/middleware/authorization")
const { schemaErrorLayer } = await import("../../../../packages/server/src/middleware/schema-error")

const sourceFiles = Array.from({ length: 10 }, (_, index) => ({
  name: "rivet-source-" + index + ".txt",
  body: "Synthetic source " + index + "\n" + Array.from({ length: 92 }, (_, line) =>
    "record " + index + "/" + line + " — " + ("bounded native source fixture café; ").repeat(3)).join("\n") + "\n",
}))
const loopback = "http://127.0.0.1:9"
const provider = ProviderV2.ID.make("fixture")
const sourceModel = { providerID: provider, id: ModelV2.ID.make("rivet-positive-source") }
const destinationModel = { providerID: provider, id: ModelV2.ID.make("rivet-positive-destination") }
const destinationVariant = ModelV2.VariantID.make("fixture-approved-variant")
const destinationTemperature = 0.125
type Pending = { id: string; name: string; input: Readonly<Record<string, unknown>> }
type NativeRead = { callID: string; messageID: string; file: string; text: string }
const acquired: NativeRead[] = []
const observed: { callID: string; messageID: string; name: string }[] = []
const traces: { action: string; bytes: number; estimated: number; masks: number }[] = []
let pending: Pending | undefined, page: { reference: string; content: string } | undefined
let emitted: { eventId: string; contentHash: string; callID: string; messageID: string } | undefined
let sequence = 0, chosen: string | undefined, resuming = false, resumePrompt: string | undefined, resumeMessageID: string | undefined, deliveredWires = 0
let deliveredVariant: string | undefined, deliveredBodySHA256: string | undefined
const masks = new Map<string, string>()
function text(part: ToolResultPart) {
  if (part.result.type === "error") return undefined
  if (part.result.type === "content") {
    const value: unknown = part.result.value
    if (!Array.isArray(value)) return undefined
    const text: string[] = []
    for (const item of value) {
      if (!object(item) || item.type !== "text" || typeof item.text !== "string") return undefined
      text.push(item.text)
    }
    return text.join("\n")
  }
  return typeof part.result.value === "string" ? part.result.value : JSON.stringify(part.result.value)
}
function toolResult(request: LLMRequest, id: string, name: string) {
  const calls = request.messages.flatMap((message, index) => message.content.flatMap((part) =>
    part.type === "tool-call" && part.id === id ? [{ message, index, part }] : []))
  const results = request.messages.flatMap((message, index) => message.content.flatMap((part) =>
    part.type === "tool-result" && part.id === id ? [{ message, index, part }] : []))
  if (calls.length !== 1 || results.length !== 1) return
  const [call] = calls, [result] = results
  if (call.message.role !== "assistant" || !call.message.id || result.message.role !== "tool" ||
      call.index >= result.index || call.part.name !== name || result.part.name !== name ||
      call.part.providerExecuted === true || result.part.providerExecuted === true) return
  return { callID: id, messageID: call.message.id, input: call.part.input, text: text(result.part) }
}
function finish(message: string) {
  const id = "fixture-final-" + (++sequence)
  return [LLMEvent.stepStart({ index: 0 }), LLMEvent.textStart({ id }), LLMEvent.textDelta({ id, text: message }),
    LLMEvent.textEnd({ id }), LLMEvent.stepFinish({ index: 0, reason: "stop" }), LLMEvent.finish({ reason: "stop" })]
}
function script(request: LLMRequest, physicalBody: Uint8Array): readonly FixtureLLMEvent[] {
  must(phase === "land" || (phase === "resume" && resuming), "unexpected model call in operator launch")
  must(traces.length < 36, "native fixture request cap exceeded")
  const catalogRef = SessionRunnerModel.reference(request.model)
  const expected = resuming ? destinationModel : sourceModel
  must(catalogRef?.providerID === expected.providerID && catalogRef.id === expected.id &&
    catalogRef.variant === (resuming ? destinationVariant : undefined) &&
    String(request.model.provider) === expected.providerID && String(request.model.id) === expected.id,
    "actual runtime did not resolve the expected catalog identity/variant")
  const estimated = estimate({ messages: request.messages, system: request.system, tools: request.tools })
  must(estimated <= (request.model.route.defaults.limits?.input ?? 0), "actual wire over configured fixture input cap")
  const trace = { action: "", bytes: physicalBody.byteLength, estimated, masks: 0 }
  traces.push(trace)
  if (resuming) {
    const user = request.messages.filter((message) => message.role === "user" && message.id === resumeMessageID)
    const primary = user[0]?.content[0]
    const physical: unknown = JSON.parse(new TextDecoder().decode(physicalBody))
    must(object(physical) && physical.model === destinationModel.id && physical.temperature === destinationTemperature,
      "actual admitted catalog variant generation did not reach physical body")
    const physicalUsers = Array.isArray(physical.messages) ? physical.messages.filter(
      (message: unknown) => object(message) && message.role === "user") : []
    const physicalExact = physicalUsers.filter((message: unknown) => object(message) && message.content === resumePrompt)
    const diagnostic = () => JSON.stringify({ deliveredWires, estimated, expectedBytes: resumePrompt === undefined ? null : bytes(resumePrompt),
      expectedSHA256: resumePrompt === undefined ? null : sha(resumePrompt), userCount: user.length,
      wire: request.messages.map((message) => ({ role: message.role, matchesAdmittedID: message.id === resumeMessageID,
        text: message.content.filter((part) => part.type === "text").map((part) => ({ bytes: bytes(part.text), sha256: sha(part.text) })) })),
      physicalUserCount: physicalUsers.length, physicalExactCount: physicalExact.length, tools: request.tools.map((tool) => tool.name) })
    must(resumePrompt !== undefined && resumeMessageID !== undefined && user.length === 1 && primary?.type === "text" &&
      primary.text === resumePrompt && physicalExact.length === 1 && deliveredWires === 0,
      "actual admitted origin not delivered exactly once on the physical native turn: " + diagnostic())
    deliveredWires++
    deliveredVariant = catalogRef.variant
    deliveredBodySHA256 = sha(physicalBody)
    trace.action = "resumed-wire"
    return finish("Recorded origin received; no previous tool call replayed.")
  }
  if (pending) {
    const result = toolResult(request, pending.id, pending.name)
    must(result?.text !== undefined && isDeepStrictEqual(result.input, pending.input), "actual native tool settlement missing")
    observed.push({ callID: result.callID, messageID: result.messageID, name: pending.name })
    if (pending.name === "read") {
      const file = sourceFiles[acquired.length]
      const actual = result.text.replace(/^Baseline file: readbase_[a-f0-9]{32}\n/, "")
      must(!!file && pending.input.path === file.name && actual === file.body, "actual read bytes differ from fixture")
      acquired.push({ callID: result.callID, messageID: result.messageID, file: file.name, text: result.text })
    } else if (pending.name === "context_recall") {
      const value: unknown = JSON.parse(result.text)
      must(object(value) && value.status === "found" && object(value.source) && value.source.reference === chosen &&
        value.offset === 0 && typeof value.content === "string" && value.content.length > 0 && value.content.length <= 500,
        "actual local archive page unavailable")
      page = { reference: chosen!, content: value.content }
    } else if (pending.name === "atlas_memory_emit") {
      const value: unknown = JSON.parse(result.text)
      must(object(value) && value.outcome === "admitted" && value.reconciled !== true && object(value.ref) &&
        typeof value.ref.eventId === "string" && typeof value.ref.contentHash === "string", "canonical native checkpoint emit refused")
      emitted = { eventId: value.ref.eventId, contentHash: value.ref.contentHash, callID: result.callID, messageID: result.messageID }
    }
    pending = undefined
  }
  // These are genuine prior native tool-result stubs on the current wire, not fabricated mask metadata.
  for (const read of acquired) {
    const result = toolResult(request, read.callID, "read")
    if (!result || result.messageID !== read.messageID) continue
    const stub = result.text && /^\[masked tool result: read .*scrubbed archive: context_recall \{"reference":"([a-f0-9]{64})"\}; stored: context_recall \{"message_id":"([^"]+)","part_id":"([^"]+)"\}\]$/.exec(result.text)
    const ref = stub && stub[2] === result.messageID && stub[3] === read.callID ? stub[1] : undefined
    if (ref) { must(!masks.has(read.callID) || masks.get(read.callID) === ref, "mask reference changed"); masks.set(read.callID, ref) }
  }
  trace.masks = masks.size
  const offered = new Set(request.tools.map((tool) => tool.name))
  const offer = (name: string, input: Readonly<Record<string, unknown>>) => {
    const actual = offered.has(name) ? { name, input } : { name: "discover_tools", input: { path: name } }
    must(offered.has(actual.name), "native navigator/tool absent: " + name)
    pending = { id: "rivet-atlas-call-" + (++sequence), ...actual }
    trace.action = actual.name === "discover_tools" ? "discover:" + name : name
    return [LLMEvent.stepStart({ index: 0 }), LLMEvent.toolCall(pending),
      LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" })]
  }
  if (!chosen && masks.size > 0) chosen = masks.values().next().value
  if (!chosen) {
    if (!offered.has("context_recall") && (acquired.length >= sourceFiles.length || acquired.length >= 4 && estimated >= ContinuityV2.ContinuityStrategy.hardLimit(request.model)))
      return offer("context_recall", {})
    must(acquired.length < sourceFiles.length, "bounded source corpus did not produce a genuine CCP mask")
    return offer("read", { path: sourceFiles[acquired.length]!.name })
  }
  if (!page) return offer("context_recall", { reference: chosen, offset: 0, limit: 500 })
  // The private arm emits one genuine checkpoint after actual pressure/recall. This native emit is not simulated.
  if (phase === "land" && !emitted) return offer("atlas_memory_emit", { entry: { taskId: task,
    attempted: ["Read the ordered synthetic files until a native mask appeared."],
    failedWith: [], stoppedAt: "One genuine archived page was recovered.",
    lesson: "The retained source is historical; check current files before editing." } })
  trace.action = "source-finish"
  return finish("Native archived page observed; no edits.")
}
const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
  prepare: () => Effect.die("fixture client cannot dispatch"), generate: () => Effect.die("no auxiliary inference"),
  stream: (request) => Stream.unwrap(Effect.gen(function* () {
    const prepared = yield* LLMClient.prepare<OpenAIChatBody>(request).pipe(Effect.orDie)
    // Use the selected production route, never a parallel fixture route.
    // The only variant override is canonical generation (already lowered by
    // prepare); there are no catalog body/header overlays to reconstruct.
    const actual: unknown = yield* request.model.route.prepareTransport(prepared.body, request).pipe(Effect.orDie)
    must(object(actual) && object(actual.request) && typeof actual.request.url === "string" &&
      actual.request.url === loopback + "/chat/completions" && object(actual.request.headers) &&
      !("authorization" in actual.request.headers) && !("x-api-key" in actual.request.headers) &&
      object(actual.request.body) && actual.request.body._tag === "Uint8Array" &&
      actual.request.body.body instanceof Uint8Array, "actual selected route must lower unauthenticated loopback bytes")
    return Stream.fromIterable<FixtureLLMEvent>(script(request, actual.request.body.body))
  })),
}))
const config = Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed([
  new Config.Document({ type: "document", info: Schema.decodeUnknownSync(Config.Info)({
    rivet: { enabled: true }, compaction: { auto: false }, tool_output: { lean: { enabled: false } },
  }) }),
]) }))
// Explicit fixture owner policy; retain the actual roster, native tools and real PermissionV2.
// This is not a production widening of the backend profile.
const sourcePolicyNode = makeLocationNode({ name: "test/rivet-atlas-owner-policy", deps: [MaestroSeatsV2.node, AgentV2.node],
  layer: Layer.effectDiscard(Effect.gen(function* () {
    const agents = yield* AgentV2.Service
    yield* agents.transform((draft) => draft.update(AgentV2.ID.make(member), (agent) =>
      agent.permissions.push({ action: "context_recall", resource: "*", effect: "allow" })))
  })) })

// Populate the real host catalog, rather than a fake Atlas capacity callback.
// This fixture provider has only a loopback transport, no account or credential.
const catalogNode = makeLocationNode({ name: "test/rivet-operator-positive-catalog", deps: [Catalog.node],
  layer: Layer.effectDiscard(Effect.gen(function* () {
    const catalog = yield* Catalog.Service
    yield* catalog.transform((draft) => {
      draft.provider.update(provider, (value) => {
        value.name = "Synthetic inert provider"
        value.api.url = loopback
      })
      for (const [ref, limits] of [
        [sourceModel, { context: 40_000, input: 38_000, output: 2_000 }],
        [destinationModel, { context: 180_000, input: 160_000, output: 2_000 }],
      ] as const) {
        draft.model.update(ref.providerID, ref.id, (value) => {
          value.api = { type: "native", id: ref.id, url: loopback, settings: {} }
          value.limit = limits
          value.capabilities = { tools: true, input: ["text"], output: ["text"] }
          if (ref.id === destinationModel.id) {
            // The mutable catalog draft's array types differ from the immutable canonical schema class.
            const variants = [{ id: destinationVariant, headers: {}, body: {},
              generation: GenerationOptions.make({ temperature: destinationTemperature }) }] satisfies import("@orchestra/core/model").Info["variants"]
            Object.assign(value, { variants })
            value.request.variant = destinationVariant
          }
        })
      }
    })
  })) })

// Narrow simulated GitHub transport, backed by real refs in this one
// synthetic bare repository. Neither this nor the local URL mapping is a
// production override, and no external GitHub command is ever executed.
let visibilityChecks = 0, bundleOpened = false, bundleGreen = false
const gh = (args: ReadonlyArray<string>) => Effect.promise(async () => {
  const fail = { exitCode: 1, stdout: "", stderr: "unsupported synthetic GitHub request" }
  const ok = (stdout: string) => ({ exitCode: 0, stdout, stderr: "" })
  const name = args[0] === "api" ? args[1]?.split("/").slice(1, 3).join("/") : args[args.indexOf("--repo") + 1]
  if (name !== githubRepo) return fail
  if (isDeepStrictEqual(args, ["api", `repos/${githubRepo}`, "--jq", ".private", "--hostname", "github.com"])) {
    visibilityChecks++
    return ok("true")
  }
  const remoteHead = (branch: string) => git(remote, "rev-parse", "--verify", "refs/heads/" + branch)
  if (args[0] === "api" && args[1] === `repos/${githubRepo}/pulls/1`)
    return ok(JSON.stringify({ head: { sha: await remoteHead("card-1"), ref: "card-1" }, labels: [] }))
  if (args[0] === "pr" && args[1] === "create" && args[args.indexOf("--head") + 1] === bundleBranch) {
    await remoteHead(bundleBranch)
    bundleOpened = true
    return ok("https://github.com/" + githubRepo + "/pull/101\n")
  }
  if (args[0] === "pr" && args[1] === "view" && args[2] === "101" && bundleOpened) {
    return ok(JSON.stringify({ headRefOid: await remoteHead(bundleBranch), statusCheckRollup: [{
      name: "synthetic-review", status: bundleGreen ? "COMPLETED" : "IN_PROGRESS",
      conclusion: bundleGreen ? "SUCCESS" : null, workflowName: "synthetic-review",
    }] }))
  }
  if (args[0] === "pr" && args[1] === "edit" && args[2] === "1") return ok("")
  return fail
})

const boardNode = makeGlobalNode({ service: Board.Service,
  layer: Layer.unwrap(Effect.map(RivetAtlas.Service, (rivet) => Board.layerWith({
    gh, record: recordPort, rivet,
    rivetDestination: (url, identity) => url === pathToFileURL(remote).href && identity === githubRepo,
  }))), deps: [Database.node, EventV2.node, Credential.node, AppProcess.node, Global.node, RivetAtlas.node] })
const merged = Host.merge([MaestroSeatsV2.contribution, ContinuityV2.contribution])
const services = AppNodeBuilder.build(LayerNode.group([
  ApplicationTools.node, Database.node, EventV2.node, LocationServiceMap.node, SessionV2.node, SessionExecution.node,
  // AtlasHandler captures the global LLMClient during HTTP route construction;
  // a transitive Location dependency does not export it in the host context.
  Board.node, RivetAtlas.node, Project.node, Npm.node, AppProcess.node, GitCli.node, Global.node,
  LayerNodePlatform.llmClient, ...merged.nodes,
]), [[SessionExecution.node, SessionExecutionLocal.node], ...merged.replacements, [Board.node, boardNode],
  [LayerNodePlatform.llmClient, client], [Config.node, config]], [...merged.locationNodes, sourcePolicyNode, catalogNode])
const api = HttpApi.make("server").add(BoardGroup).add(AtlasGroup.middleware(LocationMiddleware))
  .middleware(Authorization).middleware(SchemaErrorMiddleware)
const auth = ServerAuth.headers({ username: "orchestra", password: "fixture" })
const statePath = path.join(root, "operator-state.json")
const ref = Location.Ref.make({ directory: AbsolutePath.make(repo) })
const sourceRef = Location.Ref.make({ directory: AbsolutePath.make(worktree) })
type ArchiveWitness = { readonly id: string; readonly bytes: number; readonly first: string; readonly last: string }
type OperatorState = {
  grant: Grant
  maestro: string
  checkpoint?: { eventId: string; contentHash: string; callID: string; messageID: string }
  bundle?: string
  archive?: ArchiveWitness[]
  sourceTurns?: number
  sourceReads?: number
  receipt?: import("@orchestra/schema/atlas-host").AtlasHostReceipt
  preview?: import("@orchestra/schema/atlas-host").AtlasHostPreview
  intent?: AtlasHostExecuteInput
}
const saveState = (state: OperatorState) => Effect.promise(() => fs.writeFile(statePath, JSON.stringify(state), { mode: 0o600 }))

const report = await Effect.runPromise(Effect.gen(function* () {
  const context = yield* Layer.build(services)
  const routes = HttpApiBuilder.layer(api).pipe(
    Layer.provide(Layer.mergeAll(BoardHandler, AtlasHandler)),
    Layer.provide(locationLayer), Layer.provide(authorizationLayer), Layer.provide(schemaErrorLayer),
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
    const board = yield* Board.Service, sessions = yield* SessionV2.Service, database = yield* Database.Service
    const locations = yield* LocationServiceMap.Service
    const global = yield* Global.Service
    must(database.filename === path.join(root, "operator.db") &&
      process.env.XDG_DATA_HOME && global.data.startsWith(process.env.XDG_DATA_HOME + path.sep), "isolated durable data required")
    const result = (state: OperatorState) => {
      must(process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT === initialGrant, "fixture mutated launch consent")
      return { phase, grant: state.grant, database: database.filename,
      sourceTurns: state.sourceTurns ?? 0, sourceReads: state.sourceReads ?? 0, masks: state.archive?.length ?? 0,
      checkpoint: state.checkpoint?.eventId, bundle: state.bundle, visibilityChecks, physicalTurns: traces.length,
      deliveredWires, deliveredVariant, deliveredBodySHA256, admittedSession: state.receipt?.sessionId, admittedInput: state.receipt?.messageId,
      previewDigest: state.preview?.preparedDigest, previewBytes: state.preview ? bytes(state.preview.prompt) : 0 }
    }
    // This positive fixture obtains its store through the actual native
    // checkpoint and marked Board landing, never a manually seeded policy.
    // A subsequent process must see the persisted canonical store, not a
    // structural-only snapshot for an absent .atlas.
    const proveLandedStore = (grant: Grant) => Effect.gen(function* () {
      const health = yield* request("/api/atlas/health")
      must(object(health.data) && health.data.state === "ok" && health.data.actor === actor &&
        object(health.location) && health.location.directory === repo && object(health.location.project) &&
        health.location.project.id === grant.projectId && health.location.project.directory === repo,
        "actual landed canonical Atlas store unavailable")
      yield* Effect.promise(async () => {
        const store = path.join(repo, ".atlas")
        must(await fs.realpath(store) === store && (await fs.lstat(store)).isDirectory() &&
          await git(repo, "config", "--local", "user.email") === actor, "persistent landed Atlas store/actor missing")
      })
      const snapshot = yield* request("/api/atlas/snapshot")
      must(object(snapshot.data) && snapshot.data.state === "ok" && object(snapshot.data.readManifest) &&
        snapshot.data.readManifest.projectId === grant.projectId && typeof snapshot.data.readManifest.manifestId === "string" &&
        object(snapshot.data.readManifest.consistency) && Array.isArray(snapshot.data.readManifest.consistency.limitations) &&
        !snapshot.data.readManifest.consistency.limitations.includes("atlas-store-missing"),
        "actual landed Atlas read manifest/store unavailable")
      return snapshot.data.readManifest.manifestId
    })
    const execution = () => request("/api/board/" + key + "/issue/1/execution")
    const proveAttempt = (grant: Grant, outcome: "merged" | null) => Effect.gen(function* () {
      const info = yield* execution()
      must(Array.isArray(info.attempts) && info.attempts.length === 1 && object(info.attempts[0]) &&
        info.attempts[0].sessionID === grant.sessionId && info.attempts[0].n === grant.attempt &&
        info.attempts[0].seat === member && info.attempts[0].branch === "card-1" &&
        info.attempts[0].outcome === outcome, "durable native Board attempt not proven")
    })

    if (phase === "assign") {
      must(initialGrant === undefined, "assign must start without launch grant")
      const maestro = yield* sessions.create({ location: ref, agent: AgentV2.ID.make("maestro"), model: sourceModel })
      const source = yield* sessions.create({ location: sourceRef, agent: AgentV2.ID.make(member), model: sourceModel })
      must(maestro.projectID === source.projectID && maestro.location.directory === repo &&
        source.location.directory === worktree && maestro.agent === "maestro" && source.agent === member, "native placement mismatch")
      yield* sessions.rename({ sessionID: source.id, title: "Rivet operator synthetic source" })
      yield* sessions.setPermission({ sessionID: source.id, permission: [{ permission: "context_recall", pattern: "*", action: "allow" }] })
      yield* board.project({ key, name: "Synthetic Operator", repo, github_repo: githubRepo, reason: "Fixture" })
      const created = yield* request("/api/board/" + key + "/issue", { title: "Synthetic source" })
      must(object(created.issue) && created.issue.ref === task && created.issue.sessionID === null, "owner creates only backlog proposal")
      const writer = { kind: "seat" as const, seat: maestro.agent, sessionID: maestro.id, messageID: null, callID: null, model: sourceModel }
      yield* board.issue({ project: key, number: 1, seat: member, session: source.id, branch: "card-1",
        reason: "Assign exact synthetic native session" }, writer)
      yield* board.move({ project: key, number: 1, stage: "building", reason: "Dispatch work" }, writer)
      // Fail on actual scanner acquisition rather than substitute a clean
      // shell stub. The toolkit verifies the pinned release digest itself.
      const scanner = yield* BackendToolkit.ensure("gitleaks")
      must(scanner.executable.includes("/gitleaks/8.30.1-"), "actual pinned scanner identity unavailable")
      const pushed = yield* board.snapshotPush(key, 1)
      must(pushed.status === "pushed" && pushed.ref === "refs/orchestra/wip/" + task + "/a1", "real scanner-backed snapshot not pushed")
      must((yield* Effect.promise(() => git(remote, "show", pushed.ref + ":fixture.txt"))) === "synthetic work in progress",
        "actual bare remote snapshot missing")
      const grant: Grant = { projectId: source.projectID, repo: githubRepo, taskId: task, attempt: 1, member, sessionId: source.id }
      yield* proveAttempt(grant, null)
      const state = { grant, maestro: maestro.id }
      yield* saveState(state)
      must(traces.length === 0, "assignment should have no model call")
      return result(state)
    }

    const state = JSON.parse(yield* Effect.promise(() => fs.readFile(statePath, "utf8"))) as OperatorState
    const grant = RivetAtlas.parseGrant(JSON.stringify(state.grant))
    must(grant && grant.repo === githubRepo && grant.taskId === task && grant.member === member && grant.attempt === 1,
      "durable assigned grant identity unavailable")
    must(phase === "withdraw" ? initialGrant === undefined && !RivetAtlas.currentGrant() :
      initialGrant === JSON.stringify(state.grant) && RivetAtlas.granted(grant), "new process launch consent mismatch")
    const sourceID = SessionV2.ID.make(grant.sessionId)
    const source = yield* sessions.get(sourceID)
    must(source.projectID === grant.projectId && source.location.directory === worktree && source.agent === member &&
      source.model?.id === sourceModel.id && source.model.providerID === sourceModel.providerID, "durable assigned source/native model mismatch")

    if (phase === "land") {
      yield* proveAttempt(grant, null)
      const maestro = yield* sessions.get(SessionV2.ID.make(state.maestro))
      must(maestro.agent === "maestro" && maestro.projectID === grant.projectId, "durable trusted Maestro identity missing")
      const writer = { kind: "seat" as const, seat: maestro.agent, sessionID: maestro.id, messageID: null, callID: null, model: sourceModel }
      yield* Effect.promise(async () => {
        await fs.appendFile(path.join(repo, ".git", "info", "exclude"), "\nrivet-source-*.txt\n")
        await Promise.all(sourceFiles.map((file) => fs.writeFile(path.join(worktree, file.name), file.body)))
      })
      yield* Effect.gen(function* () {
        const agents = yield* AgentV2.Service
        const agent = yield* agents.get(AgentV2.ID.make(member))
        const registry = yield* ToolRegistry.Service
        const names = (yield* registry.materialize()).definitions.map((tool) => tool.name)
        const location = yield* Location.Service
        must(agent?.native && location.project.id === grant.projectId && location.directory === worktree &&
          !!(yield* SessionCompaction.Service).maskedResult &&
          names.includes("context_recall") && names.includes("atlas_memory_emit"), "actual native source graph unavailable")
        const permission = yield* PermissionV2.Service
        must((yield* permission.evaluate({ action: "context_recall", resources: ["*"], save: [], sessionID: sourceID,
          agent: AgentV2.ID.make(member) })) === "allow", "native recall not granted")
      }).pipe(Effect.provide(locations.get(sourceRef)))
      yield* sessions.prompt({ sessionID: sourceID, id: SessionMessage.ID.make("msg_operator_source"),
        prompt: { text: "Read these ordered synthetic fixture files until native Rivet masking occurs: " +
          sourceFiles.map((file) => file.name).join(", ") + ". Recover one actual masked archive page and record one real task checkpoint for " + task + ". No edits." },
        delivery: "queue", resume: false })
      yield* sessions.resume(sourceID)
      must(!pending && acquired.length > 1 && masks.size > 0 && page && emitted && traces.at(-1)?.action === "source-finish",
        "native source run did not settle with genuine pressure/recall/checkpoint")
      const journal = yield* Harness.runtimeJournal(sourceID)
      must(journal.length === observed.length, "actual source journal denominator mismatch")
      for (const item of observed) {
        const exact = journal.filter((entry) => entry.call_id === item.callID)
        must(exact.length === 1 && exact[0]!.assistant_message_id === item.messageID && exact[0]!.name === item.name &&
          exact[0]!.phase === "settled" && exact[0]!.source === "runtime" && exact[0]!.executor === "orchestra" &&
          exact[0]!.outcome === "succeeded", "actual source journal identity mismatch")
      }
      must(yield* RivetAtlas.checkpointCurrent(database.db, grant, emitted.messageID, emitted.callID),
        "actual canonical checkpoint runtime journal not proven")
      const local = path.join(global.data, "continuity", sha(sourceID))
      const manifest = JSON.parse(yield* Effect.promise(() => fs.readFile(path.join(local, "index.json"), "utf8"))) as {
        sessionID: string; references: ArchiveWitness[]
      }
      must(manifest.sessionID === sourceID && manifest.references.length > 0, "native source archive missing")
      const nativeChunks = yield* Effect.promise(() => Promise.all(manifest.references.map(async (reference) => {
        const markdown = await fs.readFile(path.join(local, reference.id + ".md"), "utf8")
        must(sha(markdown) === reference.id && bytes(markdown) === reference.bytes &&
          acquired.some((read) => read.messageID === reference.first), "native archive identity mismatch")
        return { ...reference, markdown }
      })))
      must(nativeChunks.some((chunk) => chunk.id === page!.reference && chunk.markdown.startsWith(page!.content)),
        "native recalled page does not match retained bytes")
      const sourcePath = ".atlas/members/" + member + "/context/" + sourceID + ".jsonl"
      // Real native Memory emit wrote its task record to the source worktree.
      // Carry those exact bytes in the legitimate branch, no reconstructed
      // checkpoint, source SQL edit, or manual context archive export.
      yield* Effect.promise(async () => {
        await git(worktree, "add", "-f", ".atlas")
        await git(worktree, "add", "fixture.txt")
        await git(worktree, "commit", "-m", "verified synthetic native checkpoint")
        await git(worktree, "push", "--quiet", "origin", "card-1")
      })
      const sourceTree = yield* Effect.promise(() => git(remote, "ls-tree", "-r", "--name-only", "refs/heads/card-1"))
      must(sourceTree.includes(".atlas/members/backend/memory/task/" + task + ".jsonl") &&
        !sourceTree.includes(sourcePath), "native branch checkpoint absent or fabricated archive export")
      yield* board.issue({ project: key, number: 1, pr: 1,
        record: { intent: "Verify the synthetic native checkpoint", decisions: "Use existing native Memory", not_covered: "External inference", risk: { level: "low" } },
        reason: "Link actual reviewed synthetic branch" }, writer)
      yield* board.move({ project: key, number: 1, stage: "review", reason: "Synthetic source complete and reviewed" }, writer)
      yield* board.queue({ project: key, number: 1, reason: "Reviewed synthetic fixture" })
      yield* board.queueTick()
      const bundle = yield* Effect.promise(() => git(remote, "rev-parse", "refs/heads/" + bundleBranch))
      const message = yield* Effect.promise(() => git(remote, "show", "-s", "--format=%B", bundle))
      const marker = "Rivet-Atlas-Context: v1:" + RivetAtlas.grantDigest(grant)
      must(bundleOpened && visibilityChecks >= 2 && /^[0-9a-f]{40}$/.test(bundle) &&
        message.split("\n").filter((line) => line === marker).length === 1, "actual candidate publication not freshly authorized/marked")
      yield* board.queueTick()
      must((yield* Effect.promise(() => git(remote, "rev-parse", "refs/heads/" + bundleBranch))) === bundle,
        "pending candidate changed")
      bundleGreen = true
      yield* board.queueTick()
      must(visibilityChecks >= 3 && (yield* Effect.promise(() => git(remote, "rev-parse", "refs/heads/main"))) === bundle,
        "actual final base publication did not land with fresh privacy")
      yield* proveAttempt(grant, "merged")
      must(yield* RivetAtlas.originCurrent(database.db, grant), "actual landed source authority unavailable")
      const cold = path.join(root, "cold-landed")
      yield* Effect.promise(() => git(root, "clone", "--quiet", "--no-local", "--branch", "main", remote, cold))
      const archive = readContext(cold, member, sourceID)
      must(archive.rejected === 0 && archive.seat === member && archive.references.length === nativeChunks.length,
        "cold landed archive incomplete")
      for (const chunk of nativeChunks) {
        const exact = readContextChunk(cold, member, sourceID, chunk.id)
        must(exact?.markdown === chunk.markdown && exact.reference.bytes === chunk.bytes &&
          !readContextChunk(cold, member, "ses_other", chunk.id), "cold committed archive differs")
      }
      yield* Effect.promise(async () => {
        await git(repo, "fetch", "--quiet", "origin", "main")
        await git(repo, "merge", "--ff-only", "FETCH_HEAD")
      })
      yield* proveLandedStore(grant)
      const next: OperatorState = { ...state, checkpoint: emitted, bundle, archive: manifest.references,
        sourceReads: acquired.length, sourceTurns: traces.length }
      yield* saveState(next)
      return result(next)
    }

    must(state.checkpoint && state.bundle && state.archive?.length, "prior landed operator proof missing")
    yield* proveAttempt(grant, "merged")
    must((yield* Effect.promise(() => git(repo, "rev-parse", "HEAD"))) === state.bundle, "canonical landed root changed")
    const currentArchive = readContext(repo, member, sourceID)
    must(currentArchive.rejected === 0 && currentArchive.references.length === state.archive.length,
      "landed archive cannot be read after restart")
    const exact = state.archive.map((reference) => {
      const chunk = readContextChunk(repo, member, sourceID, reference.id)
      must(chunk && sha(chunk.markdown) === reference.id && chunk.reference.bytes === reference.bytes, "landed retained bytes differ")
      return chunk
    })
    const manifestId = yield* proveLandedStore(grant)
    const prepareInput = { request: { kind: "resume", mode: "origin-bound", taskId: task, member, attempt: grant.attempt,
      previousSessionId: sourceID, eventId: state.checkpoint.eventId, expectedManifestId: manifestId } }
    const counts = () => Effect.gen(function* () {
      const sessions = (yield* database.db.select({ id: SessionTable.id }).from(SessionTable).all().pipe(Effect.orDie)).length
      const inputs = (yield* database.db.select({ id: SessionInputTable.id }).from(SessionInputTable).all().pipe(Effect.orDie)).length
      return { sessions, inputs }
    })

    if (phase === "resume") {
      yield* Effect.gen(function* () {
        const catalog = yield* Catalog.Service
        const available = yield* catalog.model.available()
        must(available.some((model) => model.id === sourceModel.id && model.providerID === provider && model.limit.context === 40_000) &&
          available.some((model) => model.id === destinationModel.id && model.providerID === provider &&
            model.request.variant === destinationVariant && model.limit.context === 180_000 &&
            model.variants.some((variant) => variant.id === destinationVariant &&
              variant.generation instanceof GenerationOptions && variant.generation.temperature === destinationTemperature)),
          "actual supported catalog fixture not available")
      }).pipe(Effect.provide(locations.get(ref)))
      const prepared = yield* request("/api/atlas/workspace/prepare", prepareInput)
      must(object(prepared.data) && prepared.data.state === "prepared" && object(prepared.data.preview),
        "actual HTTP origin prepare refused: " + JSON.stringify(prepared.data))
      const preview = Schema.decodeUnknownSync(AtlasHostPreview)(prepared.data.preview)
      // All prompt bytes are synthetic. Check exact prior archive material and
      // the production history digest; model witness is stored separately.
      must(preview.origin.previousSessionId === sourceID && preview.origin.eventId === state.checkpoint.eventId &&
        preview.origin.contentHash === state.checkpoint.contentHash && preview.origin.contextRefs.length > 0 &&
        preview.origin.contextRefs.every((id) => exact.some((chunk) => chunk.reference.id === id)), "HTTP origin witness differs")
      must(exact.filter((chunk) => preview.origin.contextRefs.includes(chunk.reference.id)).every((chunk) =>
        preview.prompt.includes(JSON.stringify(chunk.markdown).slice(1, -1))), "HTTP historical payload lacks archived exact bytes")
      const material: unknown = JSON.parse(preview.prompt.slice(preview.prompt.indexOf("\n") + 1))
      must(readDigest(material) === preview.memoryManifestId && object(material) && !("originModel" in material),
        "actual material digest differs or leaked private model witness into prompt")
      const intent: AtlasHostExecuteInput = { operationId: "rivet-positive-origin", preparedDigest: preview.preparedDigest,
        destination: "session", start: false, model: destinationModel }
      const store = hostStore({ data: global.data, projectId: grant.projectId, accessContextId: `project:${grant.projectId}:local-project-read` })
      const saved = yield* store.read(preview.preparedDigest)
      must(saved?.originModel?.id === sourceModel.id && saved.originModel.providerID === provider &&
        saved.preview.prompt === preview.prompt, "private prepared checkpoint model witness missing")
      const before = yield* counts()
      const denied = yield* Effect.promise(async () => {
        const url = new URL("/api/atlas/workspace/execute", "http://orchestra.test")
        url.searchParams.set("location[directory]", repo)
        const response = await web.handler(new Request(url, { method: "POST",
          headers: { "content-type": "application/json" }, body: JSON.stringify(intent) }))
        const body: unknown = await response.json().catch(() => null)
        return { status: response.status, challenge: response.headers.get("www-authenticate"), body }
      })
      must(denied.status === 401 && denied.challenge?.startsWith("Basic ") && object(denied.body) &&
        denied.body._tag === "UnauthorizedError" && denied.body.message === "Authentication required" &&
        !("data" in denied.body) && !("preview" in denied.body) &&
        !(yield* store.operation(intent.operationId)) && isDeepStrictEqual(yield* counts(), before) && traces.length === 0,
        "unauthenticated valid origin execute was not refused before operation/input/model")
      const small = yield* request("/api/atlas/workspace/execute", { ...intent, operationId: "rivet-positive-small",
        model: sourceModel })
      must(object(small.data) && small.data.state === "blocked" && small.data.reason === "origin-payload-over-budget" &&
        isDeepStrictEqual(yield* counts(), before) && traces.length === 0, "actual catalog small destination did not refuse without admission")
      const admitted = yield* request("/api/atlas/workspace/execute", intent)
      must(object(admitted.data) && admitted.data.state === "ok" && object(admitted.data.receipt),
        "actual HTTP origin admission refused: " + JSON.stringify(admitted.data))
      const receipt = Schema.decodeUnknownSync(AtlasHostReceipt)(admitted.data.receipt)
      must(receipt.state === "delivered" && receipt.sessionId && receipt.messageId && !receipt.started && traces.length === 0,
        "admit-only HTTP operation not durably delivered or prematurely woke a model")
      const savedOperation = yield* store.operation(intent.operationId)
      must(savedOperation?.originModel?.id === destinationModel.id && savedOperation.originModel.providerID === provider &&
        savedOperation.originModel.variant === destinationVariant, "actual effective destination model/variant not pinned")
      const after = yield* counts()
      must(after.sessions === before.sessions + 1 && after.inputs === before.inputs + 1, "origin admission count mismatch")
      const input = yield* database.db.select().from(SessionInputTable)
        .where(eq(SessionInputTable.id, SessionMessage.ID.make(receipt.messageId))).get().pipe(Effect.orDie)
      must(input?.session_id === receipt.sessionId && input.prompt.text === preview.prompt && input.promoted_seq === null,
        "durable exact HTTP admission differs from prepared bytes")
      const duplicate = yield* request("/api/atlas/workspace/execute", intent)
      must(object(duplicate.data) && duplicate.data.state === "ok" && duplicate.data.reconciled === true &&
        isDeepStrictEqual(duplicate.data.receipt, admitted.data.receipt) && isDeepStrictEqual(yield* counts(), after) &&
        traces.length === 0, "duplicate HTTP operation admitted or woke more than once")
      const resumed = SessionV2.ID.make(receipt.sessionId)
      const destination = yield* sessions.get(resumed)
      must(destination.model?.id === destinationModel.id && destination.model.providerID === provider &&
        destination.model.variant === destinationVariant, "destination model differs from persisted intent")
      yield* sessions.rename({ sessionID: resumed, title: "Rivet positive origin" })
      resumePrompt = preview.prompt
      resumeMessageID = receipt.messageId
      resuming = true
      yield* sessions.resume(resumed)
      const history = yield* sessions.messages({ sessionID: resumed, order: "asc" })
      const exactUser = history.filter((message) => message.type === "user" && message.id === receipt.messageId)
      must(exactUser.length === 1 && exactUser[0]?.type === "user" && exactUser[0].text === preview.prompt &&
        deliveredWires === 1 && Number(traces.length) === 1 && (yield* Harness.runtimeJournal(resumed)).length === 0 &&
        isDeepStrictEqual(yield* counts(), after), "actual durable admission wire did not deliver once without replay")
      const next = { ...state, preview, intent, receipt }
      yield* saveState(next)
      return { ...result(next), unauthorizedStatus: denied.status }
    }

    must(state.preview && state.intent && state.receipt, "previous exact delivered proof missing")
    const before = yield* counts()
    const fresh = yield* request("/api/atlas/workspace/prepare", prepareInput)
    must(object(fresh.data) && fresh.data.state === "blocked" && fresh.data.reason === "origin-grant-unavailable",
      "fresh origin prepare persisted after launch withdrawal")
    const stale = yield* request("/api/atlas/workspace/execute", { ...state.intent, operationId: "rivet-positive-withdrawn-new" })
    must(object(stale.data) && stale.data.state === "blocked" && stale.data.reason === "origin-grant-unavailable",
      "stale preview created new admission after withdrawal")
    const historical = yield* request("/api/atlas/workspace/execute", state.intent)
    must(object(historical.data) && historical.data.state === "ok" && historical.data.reconciled === true &&
      isDeepStrictEqual(historical.data.receipt, state.receipt), "previous historical receipt should reconcile without new effect")
    const operation = yield* request("/api/atlas/workspace/operations/" + state.intent.operationId)
    must(object(operation.data) && operation.data.state === "ok" &&
      isDeepStrictEqual(operation.data.receipt, state.receipt) && object(operation.data.preview) &&
      operation.data.preview.preparedDigest === state.preview.preparedDigest && operation.data.preview.prompt === state.preview.prompt &&
      isDeepStrictEqual(yield* counts(), before) && traces.length === 0 && deliveredWires === 0 &&
      process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT === initialGrant, "withdrawal changed historical receipt or allowed new admission")
    return { ...result(state), freshBlocked: fresh.data.reason, staleBlocked: stale.data.reason, historicalReconciled: true }
  })
  return yield* run.pipe(Effect.provide(Layer.succeedContext(context)))
}).pipe(Effect.scoped))
console.log("RIVET_OPERATOR_POSITIVE " + JSON.stringify(report))
