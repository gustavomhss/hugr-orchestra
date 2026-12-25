/** Local Git + real native Runner/Board/Continuity/Atlas Memory and host admission.
 * The only simulated boundaries are deterministic model events, GitHub visibility/CI over a bare local remote,
 * and a clean synthetic scanner stdin transport. No external provider or secret-detector claim. */
import fs from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import type { LLMEvent as FixtureLLMEvent, LLMRequest, ToolResultPart } from "../../../../packages/llm/src"
import type { OpenAIChatBody } from "../../../../packages/llm/src/protocols/openai-chat"

const mode = process.argv[2], root = process.argv[3]
if (!root || !["private", "public", "unknown", "off"].includes(mode)) throw new Error("invalid fixture arm")
Object.defineProperty(globalThis, "fetch", { configurable: true, value: async () => { throw new Error("no fixture network") } })
delete process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
const scanner = path.join(root, "clean-fixture-scanner")
await fs.writeFile(scanner, "#!/bin/sh\n/bin/cat >/dev/null\nexit 0\n", { mode: 0o700 })

// Match the real CLI host's import ordering and use its actual composition.
const { Credential } = await import("@orchestra/core/credential")
const { Database } = await import("@orchestra/core/database/database")
const { AppNodeBuilder } = await import("@orchestra/core/effect/app-node-builder")
const { makeGlobalNode, makeLocationNode } = await import("@orchestra/core/effect/app-node")
const { LayerNode } = await import("@orchestra/core/effect/layer-node")
await import("@orchestra/core/permission/saved")
const { PermissionV2 } = await import("@orchestra/core/permission")
const { SessionV2, SessionCompaction, SessionMessage } = await import("@orchestra/core/session")
const { SessionInputTable, SessionTable } = await import("@orchestra/core/session/sql")
const { SessionExecution } = await import("@orchestra/core/session/execution")
const { SessionExecutionLocal } = await import("@orchestra/core/session/execution/local")
const { EventV2 } = await import("@orchestra/core/event")
const { Host } = await import("@orchestra/core/host")
const { Location } = await import("@orchestra/core/location")
const { LocationServiceMap } = await import("@orchestra/core/location-service-map")
const { ApplicationTools } = await import("@orchestra/core/tool/application-tools")
const { ToolRegistry } = await import("@orchestra/core/tool/registry")
const { MaestroSeatsV2 } = await import("@orchestra/maestro/v2/seats")
const { ContinuityV2 } = await import("@orchestra/continuity/v2")
const { estimate } = await import("@orchestra/continuity/masking-rules")
const { MaestroAtlasMemoryTools } = await import("../../../../modules/maestro/coordination/src/v2/tools/atlas-memory")
const { createNativeMemory } = await import("../../../../modules/atlas/boundary/src/generated/native-memory.js")
const { readContext, readContextChunk } = await import("../../../../modules/atlas/boundary/src/generated/context.js")
const { BackendToolkit } = await import("@orchestra/core/backend-toolkit")
const { RivetAtlas } = await import("@orchestra/core/rivet-atlas")
const { Board } = await import("@orchestra/core/board/board")
const { BoardAttemptTable, BoardBundleTable, BoardIssueTable, BoardProjectTable } = await import("@orchestra/core/board/sql")
const { gh, RENDER, repository, card, row, origin, stage, commit } = await import("@orchestra/core/test/fixture/board-queue")
const { Harness } = await import("@orchestra/core/test/session-runner-harness")
const { Project } = await import("@orchestra/core/project")
const { ProjectTable } = await import("@orchestra/core/project/sql")
const { Global } = await import("@orchestra/core/global")
const { AppProcess } = await import("@orchestra/core/process")
const { GitCli } = await import("@orchestra/core/git-cli")
const { Npm } = await import("@orchestra/core/npm")
const { Atlas, AtlasHost } = await import("@orchestra/core/atlas")
const { Config } = await import("@orchestra/core/config")
const { AgentV2 } = await import("@orchestra/core/agent")
const { AbsolutePath } = await import("@orchestra/core/schema")
const { SessionRunnerModel } = await import("@orchestra/core/session/runner/model")
const { ProviderV2 } = await import("@orchestra/core/provider")
const { ModelV2 } = await import("@orchestra/core/model")
const { LayerNodePlatform } = await import("@orchestra/core/effect/app-node-platform")
const { Effect, Layer, Stream, Schema } = await import("effect")
const { Auth, LLMClient, LLMEvent, Model } = await import("../../../../packages/llm/src")
const { route } = await import("../../../../packages/llm/src/protocols/openai-chat")
const { eq } = await import("drizzle-orm")
const sha = (text: string | Uint8Array) => createHash("sha256").update(text).digest("hex")
const bytes = (text: string) => Buffer.byteLength(text, "utf8")
function must(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message) }
const object = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)
const git = async (cwd: string, ...args: string[]) => {
  const result = Bun.spawn(["git", "-c", "commit.gpgsign=false", "-c", "user.email=fixture@example.invalid", "-c", "user.name=Fixture", ...args],
    { cwd, stdin: "ignore", stdout: "pipe", stderr: "pipe" })
  const [out, err, exit] = await Promise.all([new Response(result.stdout).text(), new Response(result.stderr).text(), result.exited])
  must(exit === 0, "fixture Git command failed: " + args[0] + ": " + err.slice(-300))
  return out.trim()
}
const member = "backend"
const task = "RVA-1"
const sourceFiles = Array.from({ length: 10 }, (_, index) => ({
  name: "rivet-source-" + index + ".txt",
  body: "Synthetic source " + index + "\n" + Array.from({ length: 92 }, (_, line) =>
    "record " + index + "/" + line + " — " + ("bounded native source fixture café; ").repeat(3)).join("\n") + "\n",
}))
const inert = route.with({ auth: Auth.none, endpoint: { baseURL: "http://127.0.0.1:9" },
  limits: { context: 40_000, input: 38_000, output: 2_000 },
  transport: { ...route.transport, frames: () => Stream.die("external transport forbidden") } })
const model = Model.make({ id: "rivet-atlas-physical-fixture", provider: "fixture", route: inert })
const originModel = Model.make({ id: "rivet-atlas-origin-fixture", provider: "fixture",
  route: inert.with({ limits: { context: 180_000, input: 160_000, output: 2_000 } }) })
type Pending = { id: string; name: string; input: Readonly<Record<string, unknown>> }
type NativeRead = { callID: string; messageID: string; file: string; text: string }
const acquired: NativeRead[] = []
const observed: { callID: string; messageID: string; name: string }[] = []
const traces: { action: string; bytes: number; estimated: number; masks: number }[] = []
let pending: Pending | undefined, page: { reference: string; content: string } | undefined
let emitted: { eventId: string; contentHash: string; callID: string; messageID: string } | undefined
let sequence = 0, chosen: string | undefined, resuming = false, resumePrompt: string | undefined, resumeMessageID: string | undefined, deliveredWires = 0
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
  must(traces.length < 36, "native fixture request cap exceeded")
  const estimated = estimate({ messages: request.messages, system: request.system, tools: request.tools })
  must(estimated <= (request.model.route.defaults.limits?.input ?? 0), "actual wire over configured fixture input cap")
  const trace = { action: "", bytes: physicalBody.byteLength, estimated, masks: 0 }
  traces.push(trace)
  if (resuming) {
    must(request.model.id === originModel.id, "actual resume wire used a different destination model")
    const user = request.messages.filter((message) => message.role === "user" && message.id === resumeMessageID)
    const primary = user[0]?.content[0]
    const physical: unknown = JSON.parse(new TextDecoder().decode(physicalBody))
    const physicalUsers = object(physical) && Array.isArray(physical.messages) ? physical.messages.filter(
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
    if (!offered.has("context_recall") && (acquired.length >= sourceFiles.length || acquired.length >= 4 && estimated >= ContinuityV2.ContinuityStrategy.hardLimit(model)))
      return offer("context_recall", {})
    must(acquired.length < sourceFiles.length, "bounded source corpus did not produce a genuine CCP mask")
    return offer("read", { path: sourceFiles[acquired.length]!.name })
  }
  if (!page) return offer("context_recall", { reference: chosen, offset: 0, limit: 500 })
  // The private arm emits one genuine checkpoint after actual pressure/recall. This native emit is not simulated.
  if (mode === "private" && !emitted) return offer("atlas_memory_emit", { entry: { taskId: task,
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
    // The request model's actual protocol prepares the physical local bytes; no transport is opened.
    const actual = yield* inert.prepareTransport(prepared.body, request).pipe(Effect.orDie)
    must(actual.request.body._tag === "Uint8Array", "no physical fixture body")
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
let trustedDestination: { readonly url: string; readonly repo: string } | undefined
const boardNode = makeGlobalNode({ service: Board.Service,
  layer: Layer.unwrap(Effect.map(RivetAtlas.Service, (rivet) => Board.layerWith({ gh, record: RENDER, rivet,
    // Exact test-only identity of the bare local fixture backing the fake GitHub response. No production override.
    rivetDestination: (url, repo) => trustedDestination?.url === url && trustedDestination.repo === repo }))),
  deps: [Database.node, EventV2.node, Credential.node, AppProcess.node, Global.node, RivetAtlas.node],
})
const merged = Host.merge([MaestroSeatsV2.contribution, ContinuityV2.contribution])
const services = AppNodeBuilder.build(LayerNode.group([
  ApplicationTools.node, Database.node, EventV2.node, LocationServiceMap.node, SessionV2.node, SessionExecution.node,
  Board.node, RivetAtlas.node, Project.node, Npm.node, AppProcess.node, GitCli.node, Global.node, ...merged.nodes,
]), [[SessionExecution.node, SessionExecutionLocal.node], ...merged.replacements, [Board.node, boardNode],
  [LayerNodePlatform.llmClient, client], [SessionRunnerModel.node, SessionRunnerModel.layerWith((session) => Effect.succeed(
    String(session.model?.id) === originModel.id ? originModel : model))],
  [Config.node, config]], [...merged.locationNodes, sourcePolicyNode])
const report = await Effect.runPromise(Effect.gen(function* () {
  const database = yield* Database.Service, sessions = yield* SessionV2.Service, board = yield* Board.Service
  const projects = yield* Project.Service, locations = yield* LocationServiceMap.Service
  must(database.filename === ":memory:" && process.env.XDG_DATA_HOME && Global.Path.data.startsWith(process.env.XDG_DATA_HOME + path.sep),
    "isolated fixture data required")
  const repo = yield* repository("RVA", 1)
  repo.remote.private = mode === "unknown" ? undefined : mode !== "public"
  trustedDestination = { url: pathToFileURL(repo.remote.origin).href, repo: "acme/" + repo.key }
  yield* card(repo, "RVA", 1, "fixture-card.txt")
  const worktree = path.join(repo.root, "card-1")
  const projectRow = yield* database.db.select().from(BoardProjectTable).where(eq(BoardProjectTable.key, "RVA")).get().pipe(Effect.orDie)
  must(projectRow?.repo_project_id, "actual linked Board project absent")
  const projectId = projectRow.repo_project_id
  const canonical = yield* projects.resolve(AbsolutePath.make(repo.directory))
  must(canonical.vcs?.type === "git", "fixture canonical Git identity absent")
  yield* projects.commit({ store: canonical.vcs.store, id: projectId })
  yield* Effect.promise(async () => {
    // Synthetic inspection files are ignored and never sent to the fake remote as source files.
    await fs.appendFile(path.join(repo.directory, ".git", "info", "exclude"), "\nrivet-source-*.txt\n")
    await Promise.all(sourceFiles.map((file) => fs.writeFile(path.join(worktree, file.name), file.body)))
  })
  const ref = Location.Ref.make({ directory: AbsolutePath.make(worktree) })
  const native = yield* Effect.gen(function* () {
    const agent = yield* (yield* AgentV2.Service).get(AgentV2.ID.make(member))
    const loc = yield* Location.Service
    const registry = yield* ToolRegistry.Service
    const compaction = yield* SessionCompaction.Service
    const names = (yield* registry.materialize()).definitions.map((tool) => tool.name)
    must(agent?.native && loc.project.id === projectId && loc.directory === worktree && !!compaction.maskedResult &&
      names.includes("context_recall") && names.includes("atlas_memory_emit"), "actual native backend/CCP graph unavailable")
    return agent
  }).pipe(Effect.provide(locations.get(ref)))
  must(PermissionV2.evaluate("context_recall", "*", native.permissions).effect === "allow", "explicit fixture owner recall policy absent")
  const created = yield* sessions.create({ location: ref, agent: AgentV2.ID.make(member),
    model: { providerID: ProviderV2.ID.make(model.provider), id: ModelV2.ID.make(model.id) } })
  must(created.projectID === projectId && created.location.directory === worktree && created.agent === member && !created.parentID,
    "actual board source Session placement mismatch")
  // Name this fixture session explicitly: a background title request is a different inference boundary.
  yield* sessions.rename({ sessionID: created.id, title: "Rivet source fixture" })
  yield* sessions.setPermission({ sessionID: created.id, permission: [{ permission: "context_recall", pattern: "*", action: "allow" }] })
  const livePolicy = yield* Effect.gen(function* () {
    const permission = yield* PermissionV2.Service
    return yield* permission.evaluate({ action: "context_recall", resources: ["*"], save: [], sessionID: created.id,
      agent: AgentV2.ID.make(member) })
  }).pipe(Effect.provide(locations.get(ref)))
  must(livePolicy === "allow", "actual source owner permission not granted")
  const item = yield* row(repo, 1)
  const started = Date.now()
  // Fixture-only Board assignment uses genuine current relational rows before any native tool runs. No forged
  // Session message, runtime attempt or tool journal: actual SessionRunner produces all execution identity.
  yield* database.db.update(BoardIssueTable).set({ seat: member, session_id: created.id, attempts: 1 })
    .where(eq(BoardIssueTable.id, item.issue.id)).run().pipe(Effect.orDie)
  yield* database.db.insert(BoardAttemptTable).values({ issue_id: item.issue.id, n: 1, seat: member, session_id: created.id,
    worktree, branch: "card-1", pr_number: 1, write_paths: ["fixture-card.txt"], time_created: started, time_updated: started }).run().pipe(Effect.orDie)
  const grant = { projectId, repo: "acme/RVA", taskId: task, attempt: 1, member, sessionId: created.id }
  if (mode !== "off") process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT = JSON.stringify(grant)
  yield* sessions.prompt({ sessionID: created.id, id: SessionMessage.ID.make("msg_rivet_atlas_owner"),
    prompt: { text: "Read these ordered synthetic fixture files until native Rivet masking occurs: " + sourceFiles.map((file) => file.name).join(", ") +
      ". Recover one actual masked page with context_recall. For the private checkpoint task only, record one real Atlas task-memory entry for " + task + ". No edits." },
    delivery: "queue", resume: false })
  yield* sessions.resume(created.id)
  must(!pending && acquired.length > 1 && masks.size > 0 && page && traceSourceFinished(), "actual source run did not settle with genuine pressure/recall")
  function traceSourceFinished() { return traces.at(-1)?.action === "source-finish" }
  const journal = yield* Harness.runtimeJournal(created.id)
  must(journal.length === observed.length, "actual native call/journal denominator mismatch")
  for (const item of observed) {
    const exact = journal.filter((entry) => entry.call_id === item.callID)
    must(exact.length === 1 && exact[0]!.assistant_message_id === item.messageID && exact[0]!.name === item.name &&
      exact[0]!.phase === "settled" && exact[0]!.source === "runtime" && exact[0]!.executor === "orchestra" && exact[0]!.outcome === "succeeded",
      "actual native settled journal identity mismatch")
  }
  const local = path.join(Global.Path.data, "continuity", sha(created.id))
  const raw = yield* Effect.promise(() => fs.readFile(path.join(local, "index.json"), "utf8"))
  const manifest = JSON.parse(raw) as { sessionID: string; references: { id: string; bytes: number; first: string; last: string }[] }
  must(manifest.sessionID === created.id && manifest.references.length > 0, "native archive manifest missing")
  const nativeChunks = yield* Effect.promise(async () => Promise.all(manifest.references.map(async (reference) => {
    const markdown = await fs.readFile(path.join(local, reference.id + ".md"), "utf8")
    must(sha(markdown) === reference.id && bytes(markdown) === reference.bytes && acquired.some((read) => read.messageID === reference.first),
      "native archive identity mismatch")
    return { ...reference, markdown }
  })))
  must(nativeChunks.some((chunk) => chunk.id === page!.reference && chunk.markdown.startsWith(page!.content)), "actual local page does not match retained bytes")
  const sourceContextPath = ".atlas/members/" + member + "/context/" + created.id + ".jsonl"
  const beforeQueue = yield* Effect.promise(() => git(repo.directory, "ls-tree", "-r", "--name-only", "origin/main"))
  must(!beforeQueue.includes(sourceContextPath) && !repo.remote.calls.some((args) => args.includes(".private")), "ordinary source run performed Atlas export")
  let checkpoint = false
  if (mode === "private") {
    must(emitted, "native checkpoint not emitted")
    checkpoint = yield* RivetAtlas.checkpointCurrent(database.db, grant, emitted.messageID, emitted.callID)
    must(checkpoint, "actual canonical checkpoint runtime journal not proven")
    const actual = (yield* sessions.messages({ sessionID: created.id, order: "asc" })).find((message) => message.id === emitted!.messageID)
    must(actual?.type === "assistant", "checkpoint canonical message absent")
    const part = actual.content.find((part) => part.type === "tool" && part.id === emitted!.callID)
    must(part?.type === "tool" && part.state.status === "completed" && object(part.state.structured.atlasMemory), "canonical checkpoint receipt absent")
    const receipt = part.state.structured.atlasMemory
    must(receipt.outcome === "admitted" && object(receipt.binding) && receipt.binding.root === worktree &&
      receipt.binding.sessionID === created.id && object(receipt.ref) && receipt.ref.eventId === emitted.eventId, "native checkpoint receipt binding mismatch")
    // The existing native Memory tool wrote the actual record into this source worktree. Carry it through the
    // ordinary PR branch Git commit and actual Board bundle, never copy/recreate a missing historical record.
    yield* Effect.promise(async () => {
      await git(worktree, "add", ".atlas")
      await commit(worktree, "native fixture checkpoint")
      await git(worktree, "push", "--quiet", "origin", "card-1")
    })
  }
  const preRecordTree = yield* Effect.promise(() => git(repo.directory, "ls-tree", "-r", "--name-only", "card-1"))
  must(!preRecordTree.includes(sourceContextPath), "native source branch already contained an Atlas context export")
  yield* board.queue({ project: "RVA", number: 1, reason: "Verified synthetic fixture." })
  yield* board.queueTick()
  const bundle = yield* origin(repo, "bundle-RVA-1")
  must(/^[a-f0-9]{40}$/.test(bundle), "actual queue record bundle not published")
  const recordMessage = yield* Effect.promise(() => git(repo.directory, "show", "-s", "--format=%B", bundle))
  const markers = recordMessage.split("\n").filter((line) => line.startsWith("Rivet-Atlas-Context:"))
  const marked = markers.length === 1 && markers[0] === "Rivet-Atlas-Context: v1:" + RivetAtlas.grantDigest(grant)
  must(mode === "private" ? marked : markers.length === 0, "actual record commit mark does not match private authorization")
  yield* board.queueTick()
  must((yield* origin(repo, "bundle-RVA-1")) === bundle, "repeat pending bundle changed record commit")
  repo.remote.conclusion = "SUCCESS"
  yield* board.queueTick()
  must((yield* stage(repo, 1)) === "shipped" && (yield* origin(repo, "main")) === bundle, "actual queue bundle did not land")
  const cold = path.join(root, "cold-landed")
  yield* Effect.promise(() => git(root, "clone", "--quiet", "--no-local", "--branch", "main", repo.remote.origin, cold))
  const stored = readContext(cold, member, created.id)
  const files = yield* Effect.promise(() => git(cold, "ls-tree", "-r", "--name-only", "HEAD"))
  if (mode === "private") {
    must(files.includes(sourceContextPath) && stored.rejected === 0 && stored.seat === member &&
      stored.references.length === nativeChunks.length, "private bundle context missing or incomplete")
    for (const chunk of nativeChunks) {
      const exact = readContextChunk(cold, member, created.id, chunk.id)
      must(exact?.markdown === chunk.markdown && exact.reference.bytes === chunk.bytes &&
        !readContextChunk(cold, member, "ses_other", chunk.id), "committed bounded archive differs or wrong-session accepted")
    }
  } else {
    must(!files.includes(sourceContextPath) && stored.references.length === 0 && nativeChunks.every((chunk) =>
      !files.includes(".atlas/blobs/" + chunk.id.slice(0, 2) + "/" + chunk.id) &&
      !readContextChunk(cold, member, created.id, chunk.id)), "public/unknown/off context metadata or body leaked")
  }
  let previewStored = false, durableAdmission = false, hostExact = false, tamperedHeadRefused = false
  let budgetSmallRefused = false, budgetUnknownRefused = false, budgetSwitchRefused = false, budgetRetryPinned = false, implicitVariantRefused = false
  let previewPromptBytes = 0, originBudgetBytes = 0
  if (mode === "private") {
    must(yield* RivetAtlas.originCurrent(database.db, grant), "actual landed Board origin authority absent")
    yield* Effect.promise(async () => { await git(repo.directory, "fetch", "--quiet", "origin", "main"); await git(repo.directory, "merge", "--ff-only", "FETCH_HEAD") })
    const canonicalRef = Location.Ref.make({ directory: AbsolutePath.make(repo.directory) })
    const atlas = Atlas.open({ npm: yield* Npm.Service, processes: yield* AppProcess.Service }, repo.directory, projectId)
    const snapshot = yield* atlas.snapshot()
    must(snapshot.state === "ok", "actual landed Atlas snapshot unavailable")
    const global = yield* Global.Service
    const agents = yield* Effect.gen(function* () { return yield* AgentV2.Service }).pipe(Effect.provide(locations.get(canonicalRef)))
    const gitService = yield* GitCli.Service
    let committedChecks = 0, committedDenied = 0
    let changeAfterProof: typeof Effect.void | undefined
    const documents = yield* Effect.gen(function* () {
      const configuration = yield* Config.Service
      return yield* configuration.entries()
    }).pipe(Effect.provide(locations.get(canonicalRef)))
    const budgetFor = (selected: InstanceType<typeof Model>) => {
      const limits = selected.route.defaults.limits
      return limits?.context !== undefined && limits.output !== undefined
        ? AtlasHost.originPromptBudget({ context: limits.context, input: limits.input, output: limits.output },
          SessionCompaction.settings(documents).buffer) : undefined
    }
    let switchBeforeAdmission = false, refuseBeforeCreate = false
    let configuredVariant: ReturnType<typeof ModelV2.VariantID.make> | undefined
    const hostSessions = { ...sessions, create: (input: Parameters<typeof sessions.create>[0], options?: Parameters<typeof sessions.create>[1]) =>
      Effect.suspend(() => {
        if (!refuseBeforeCreate) return sessions.create(input, options)
        refuseBeforeCreate = false
        return Effect.die(new Error("fixture-interruption-before-create"))
      }),
      prompt: (input: Parameters<typeof sessions.prompt>[0], options?: Parameters<typeof sessions.prompt>[1]) =>
      Effect.gen(function* () {
        if (switchBeforeAdmission) {
          switchBeforeAdmission = false
          yield* sessions.switchModel({ sessionID: input.sessionID,
            model: { providerID: ProviderV2.ID.make(model.provider), id: ModelV2.ID.make(model.id) } })
        }
        return yield* sessions.prompt(input, options)
      })
    }
    const host = AtlasHost.open({ atlas, agents, sessions: hostSessions, originBudget: (ref) => Effect.sync(() => {
      const selected = [model, originModel].find((candidate) => String(ref.id) === candidate.id && String(ref.providerID) === candidate.provider)
      const maxPromptBytes = selected ? budgetFor(selected) : undefined
      return maxPromptBytes === undefined ? undefined : { model: ref.variant === undefined && configuredVariant !== undefined
        ? { ...ref, variant: configuredVariant } : ref, maxPromptBytes }
    }), origin: {
      current: (value, expected) => RivetAtlas.originCurrent(database.db, value, expected),
      checkpoint: (value, message, call) => RivetAtlas.checkpointCurrent(database.db, value, message, call),
      history: (value) => RivetAtlas.checkpointHistory(database.db, value),
      committed: (value, proofs, checkpoint) => Effect.gen(function* () {
        committedChecks++
        const verified = yield* RivetAtlas.verifyLandedFiles(database.db, gitService, repo.directory, value, proofs, checkpoint)
        if (!verified) committedDenied++
        if (verified && changeAfterProof) {
          const change = changeAfterProof
          changeAfterProof = undefined
          yield* change
        }
        return verified
      }),
      source: (value) => Effect.gen(function* () {
        const project = yield* database.db.select().from(ProjectTable).where(eq(ProjectTable.id, projectId)).get().pipe(Effect.orDie)
        if (!project || project.vcs !== "git" || project.worktree !== repo.directory || value.projectId !== projectId) return
        return yield* Effect.gen(function* () {
          const location = yield* Location.Service
          const agent = yield* (yield* AgentV2.Service).get(AgentV2.ID.make(value.member))
          if (!agent || location.vcs?.type !== "git" || location.directory !== repo.directory ||
              location.project.directory !== repo.directory || location.project.id !== projectId) return
          return { root: repo.directory, agent }
        }).pipe(Effect.provide(locations.get(canonicalRef)))
      }).pipe(Effect.catch(() => Effect.succeed(undefined))),
    } }, { data: global.data, projectId, root: repo.directory, accessContextId: "project:" + projectId + ":local-project-read", location: canonicalRef })
    const intent = { kind: "resume" as const, mode: "origin-bound" as const, member, taskId: task,
      eventId: emitted!.eventId, attempt: 1, previousSessionId: created.id, expectedManifestId: snapshot.readManifest.manifestId }
    const preview = yield* host.prepare(intent)
    must(preview.state === "prepared", "actual Atlas host refused authorized exact origin: " + (preview.state === "blocked" ? preview.reason : "unknown"))
    const originProof = preview.preview.origin
    must(originProof.previousSessionId === created.id && originProof.eventId === emitted!.eventId && originProof.contextRefs.length > 0 &&
      originProof.contextRefs.every((id) => nativeChunks.some((chunk) => chunk.id === id)), "actual host origin proof mismatch")
    resumePrompt = preview.preview.prompt
    previewPromptBytes = bytes(resumePrompt)
    originBudgetBytes = budgetFor(originModel) ?? 0
    must(previewPromptBytes > (budgetFor(model) ?? Infinity) && previewPromptBytes <= originBudgetBytes,
      "retained synthetic origin should require the explicitly selected larger destination model")
    must(nativeChunks.filter((chunk) => originProof.contextRefs.includes(chunk.id)).every((chunk) =>
      resumePrompt!.includes(JSON.stringify(chunk.markdown).slice(1, -1))), "host preview missing exact archived bytes")
    must(committedChecks > 0 && committedDenied === 0, "actual origin failed to prove the immutable Git record")
    const beforeDelivery = traces.length
    // Tamper only the synthetic Board's claimed landed head to a genuine existing but unmarked parent.
    // Source history, retained bytes, live grant and current agent remain unchanged. Only the immutable Git proof must fail.
    const landed = (yield* database.db.select().from(BoardBundleTable)
      .where(eq(BoardBundleTable.project_id, projectRow.id)).all().pipe(Effect.orDie)).filter((record) => record.status === "merged")
    must(landed.length === 1 && landed[0]!.head_sha === bundle, "actual merged Board head fixture mismatch")
    const actualRecord = landed[0]!
    // A second genuine marked commit can carry exactly the same files. A proof of
    // the old head must not silently grant admission after the Board changes to it.
    const alternateHead = yield* Effect.promise(async () => {
      const tree = await git(repo.directory, "rev-parse", bundle + "^{tree}")
      return git(repo.directory, "commit-tree", tree, "-p", bundle,
        "-m", "chore(queue): record RVA-B1", "-m", "Rivet-Atlas-Context: v1:" + RivetAtlas.grantDigest(grant))
    })
    must(alternateHead !== bundle && /^[a-f0-9]{40}$/.test(alternateHead), "alternate marked head fixture unavailable")
    const inputCountBefore = (yield* database.db.select({ id: SessionInputTable.id }).from(SessionInputTable).all().pipe(Effect.orDie)).length
    const sessionCountBefore = (yield* database.db.select({ id: SessionTable.id }).from(SessionTable).all().pipe(Effect.orDie)).length
    changeAfterProof = database.db.update(BoardBundleTable).set({ head_sha: alternateHead })
      .where(eq(BoardBundleTable.id, actualRecord.id)).run().pipe(Effect.orDie, Effect.asVoid)
    yield* Effect.gen(function* () {
      const result = yield* host.execute({ operationId: "rivet-atlas-mark-drift", preparedDigest: preview.preview.preparedDigest,
        destination: "session", start: false })
      must(result.state === "blocked" && result.reason === "origin-authority-changed" &&
        changeAfterProof === undefined && traces.length === beforeDelivery, "different marked head after proof did not block admission")
      const inputCountAfter = (yield* database.db.select({ id: SessionInputTable.id }).from(SessionInputTable).all().pipe(Effect.orDie)).length
      const sessionCountAfter = (yield* database.db.select({ id: SessionTable.id }).from(SessionTable).all().pipe(Effect.orDie)).length
      must(inputCountBefore === inputCountAfter && sessionCountBefore === sessionCountAfter &&
        (yield* host.operation("rivet-atlas-mark-drift")).state === "missing", "marked head drift created an operation, session or input")
      const beforeAlternateProof = committedChecks
      const freshAlternate = yield* host.prepare(intent)
      must(freshAlternate.state === "prepared" && committedChecks > beforeAlternateProof,
        "alternate fixture mark was not independently valid")
    }).pipe(Effect.ensuring(database.db.update(BoardBundleTable).set({ head_sha: actualRecord.head_sha })
      .where(eq(BoardBundleTable.id, actualRecord.id)).run().pipe(Effect.orDie, Effect.asVoid)))
    const wrongHead = yield* Effect.promise(() => git(repo.directory, "rev-parse", bundle + "^"))
    must(wrongHead !== bundle && /^[a-f0-9]{40}$/.test(wrongHead), "actual unmarked parent unavailable")
    const beforeDenied = committedDenied
    yield* Effect.gen(function* () {
      yield* database.db.update(BoardBundleTable).set({ head_sha: wrongHead })
        .where(eq(BoardBundleTable.id, actualRecord.id)).run().pipe(Effect.orDie)
      must(yield* RivetAtlas.originCurrent(database.db, grant), "tampered fixture must preserve other current-origin authority")
      const altered = yield* host.prepare(intent)
      const alteredExecute = yield* host.execute({ operationId: "rivet-atlas-tampered", preparedDigest: preview.preview.preparedDigest,
        destination: "session", start: false })
      tamperedHeadRefused = altered.state === "blocked" && alteredExecute.state === "blocked" &&
        committedDenied > beforeDenied && traces.length === beforeDelivery
      must(tamperedHeadRefused, "actual immutable Git binding did not reject a tampered landed head")
    }).pipe(Effect.ensuring(database.db.update(BoardBundleTable).set({ head_sha: actualRecord.head_sha })
      .where(eq(BoardBundleTable.id, actualRecord.id)).run().pipe(Effect.orDie, Effect.asVoid)))
    const restored = yield* database.db.select().from(BoardBundleTable).where(eq(BoardBundleTable.id, actualRecord.id)).get().pipe(Effect.orDie)
    must(restored?.head_sha === bundle, "fixture could not restore exact actual Board head")
    delete process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
    const denied = yield* host.execute({ operationId: "rivet-atlas-closed", preparedDigest: preview.preview.preparedDigest, destination: "session", start: false })
    must(denied.state === "blocked" && traces.length === beforeDelivery, "revoked exact preview unexpectedly admitted")
    process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT = JSON.stringify(grant)
    const sessionsBeforeBudget = (yield* database.db.select({ id: SessionTable.id }).from(SessionTable).all().pipe(Effect.orDie)).length
    const inputsBeforeBudget = (yield* database.db.select({ id: SessionInputTable.id }).from(SessionInputTable).all().pipe(Effect.orDie)).length
    const small = yield* host.execute({ operationId: "rivet-atlas-small", preparedDigest: preview.preview.preparedDigest, destination: "session", start: false })
    const unavailable = yield* host.execute({ operationId: "rivet-atlas-unknown-model", preparedDigest: preview.preview.preparedDigest,
      destination: "session", start: false, model: { providerID: model.provider, id: "fixture-unavailable-model" } })
    configuredVariant = ModelV2.VariantID.make("fixture-new-default")
    const newDefault = yield* host.execute({ operationId: "rivet-atlas-new-default", preparedDigest: preview.preview.preparedDigest,
      destination: "session", start: false })
    configuredVariant = undefined
    implicitVariantRefused = newDefault.state === "blocked" && newDefault.reason === "origin-model-variant-requires-selection" &&
      (yield* host.operation("rivet-atlas-new-default")).state === "missing"
    budgetSmallRefused = small.state === "blocked" && small.reason === "origin-payload-over-budget" &&
      small.details.includes(`prompt-bytes:${previewPromptBytes}`)
    budgetUnknownRefused = unavailable.state === "blocked" && unavailable.reason === "origin-model-capacity-unavailable"
    must(budgetSmallRefused && budgetUnknownRefused && implicitVariantRefused && (yield* host.operation("rivet-atlas-small")).state === "missing" &&
      (yield* host.operation("rivet-atlas-unknown-model")).state === "missing" && traces.length === beforeDelivery &&
      (yield* database.db.select({ id: SessionTable.id }).from(SessionTable).all().pipe(Effect.orDie)).length === sessionsBeforeBudget &&
      (yield* database.db.select({ id: SessionInputTable.id }).from(SessionInputTable).all().pipe(Effect.orDie)).length === inputsBeforeBudget,
      "rejected origin capacity created a Session, operation, input or physical request")
    switchBeforeAdmission = true
    const changed = yield* host.execute({ operationId: "rivet-atlas-changed-model", preparedDigest: preview.preview.preparedDigest,
      destination: "session", start: true, model: { providerID: originModel.provider, id: originModel.id } })
    budgetSwitchRefused = !switchBeforeAdmission && changed.state === "ok" && changed.receipt.state === "unknown" &&
      changed.receipt.reason === "origin-destination-changed" && !changed.receipt.started && traces.length === beforeDelivery &&
      (yield* database.db.select({ id: SessionInputTable.id }).from(SessionInputTable).all().pipe(Effect.orDie)).length === inputsBeforeBudget
    must(budgetSwitchRefused && changed.state === "ok" && changed.receipt.sessionId,
      "destination model change between real create and prompt commit admitted or woke the task")
    const changedSession = yield* sessions.get(SessionV2.ID.make(changed.receipt.sessionId))
    must(String(changedSession.model?.id) === model.id, "fixture did not really switch the destination model")
    const originIntent = { operationId: "rivet-atlas-actual", preparedDigest: preview.preview.preparedDigest,
      destination: "session" as const, start: false, model: { providerID: originModel.provider, id: originModel.id } }
    const variantA = ModelV2.VariantID.make("fixture-variant-a")
    configuredVariant = variantA
    refuseBeforeCreate = true
    const beforeRetrySessions = (yield* database.db.select({ id: SessionTable.id }).from(SessionTable).all().pipe(Effect.orDie)).length
    const interrupted = yield* host.execute(originIntent)
    must(!refuseBeforeCreate && interrupted.state === "ok" && interrupted.receipt.state === "unknown" &&
      interrupted.receipt.reason === "fixture-interruption-before-create" &&
      (yield* database.db.select({ id: SessionTable.id }).from(SessionTable).all().pipe(Effect.orDie)).length === beforeRetrySessions &&
      traces.length === beforeDelivery, "fixture did not stop after intent and before Session creation")
    configuredVariant = ModelV2.VariantID.make("fixture-variant-b")
    const admitted = yield* host.execute(originIntent)
    budgetRetryPinned = admitted.state === "ok" && admitted.reconciled && admitted.receipt.sessionId === interrupted.receipt.sessionId
    must(budgetRetryPinned, "actual retry did not reconcile the pinned origin intent")
    must(admitted.state === "ok" && admitted.receipt.state === "delivered" && admitted.receipt.sessionId && admitted.receipt.messageId &&
      traces.length === beforeDelivery, "actual host admission missing or prematurely invoked provider")
    const operation = yield* host.operation("rivet-atlas-actual")
    previewStored = operation.state === "ok" && operation.preview.prompt === resumePrompt &&
      operation.preview.preparedDigest === preview.preview.preparedDigest && operation.receipt.sessionId === admitted.receipt.sessionId
    must(previewStored, "stored immutable preview differs from prepared")
    const resumed = SessionV2.ID.make(admitted.receipt.sessionId)
    const selectedModel = (yield* sessions.get(resumed)).model
    must(String(selectedModel?.id) === originModel.id && String(selectedModel?.providerID) === originModel.provider && selectedModel?.variant === variantA,
      "actual origin Session did not pin the accepted destination model and variant")
    const input = yield* database.db.select().from(SessionInputTable)
      .where(eq(SessionInputTable.id, SessionMessage.ID.make(admitted.receipt.messageId))).get().pipe(Effect.orDie)
    must(input?.session_id === resumed && input.prompt.text === resumePrompt && input.promoted_seq === null,
      "actual durable admitted input differs from preview or was prematurely promoted")
    // Name the destination before draining the already-admitted input. This intentionally excludes
    // the unrelated asynchronous title-generation inference without changing the origin prompt.
    yield* sessions.rename({ sessionID: resumed, title: "Rivet origin fixture" })
    resumeMessageID = admitted.receipt.messageId
    resuming = true
    yield* sessions.resume(resumed)
    const history = yield* sessions.messages({ sessionID: resumed, order: "asc" })
    const exactUser = history.find((message) => message.type === "user" && message.id === admitted.receipt.messageId)
    durableAdmission = exactUser?.type === "user" && exactUser.text === resumePrompt
    hostExact = durableAdmission && deliveredWires === 1 && (yield* Harness.runtimeJournal(resumed)).length === 0
    must(hostExact, "actual admitted/delivered origin changed or replayed source tools")
  }
  return { mode, nativeReads: acquired.length, nativeCalls: observed.length, masks: nativeChunks.length,
    localPage: !!page, committedRefs: stored.references.length, physicalRequests: traces.length,
    physicalBytes: traces.reduce((n, trace) => n + trace.bytes, 0), traceActions: traces.map((trace) => trace.action),
    checkpoint, marked, previewStored, durableAdmission, hostExact, tamperedHeadRefused, deliveredWires,
    budgetSmallRefused, budgetUnknownRefused, budgetSwitchRefused, budgetRetryPinned, implicitVariantRefused, previewPromptBytes, originBudgetBytes,
    visibilityChecks: repo.remote.calls.filter((args) => args.includes(".private")).length }
}).pipe(Effect.provide(services),
  Effect.provideService(BackendToolkit.Target, { unsupported: "fixture-pins-clean-scanner-transport" }),
  Effect.provideService(MaestroAtlasMemoryTools.Open, (binding) => createNativeMemory({ ...binding, scanner: { name: "gitleaks", command: scanner } })),
  Effect.scoped))
console.log("RIVET_ATLAS_NATIVE_RECEIPT " + JSON.stringify(report))
