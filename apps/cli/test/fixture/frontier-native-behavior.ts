/** Executed only in a fresh, isolated test subprocess. Real Location composition and
 * native SessionRunner; the sole model is a deterministic, wire-conditioned script.
 * The script's progress counters are not evidence of governing state: the terminal
 * decision is taken only from the current exact original, admitted recorded fact, or
 * an actual owner-authorized history recall page. No network inference. */
import fs from "node:fs"
import path from "node:path"
import type { LLMEvent as FixtureLLMEvent, LLMRequest, ToolResultPart } from "../../../../packages/llm/src"

const mode = process.argv[2]
const root = process.argv[3]
if (!root || !["off", "facts", "disabled"].includes(mode)) throw new Error("invalid synthetic arm")
Object.defineProperty(globalThis, "fetch", { configurable: true, value: async () => { throw new Error("network unavailable in behavioral fixture") } })
const project = path.join(root, "project")
fs.mkdirSync(project, { recursive: true })
for (const name of ["a", "b"]) {
  fs.writeFileSync(path.join(project, name + ".txt"),
    Array.from({ length: 100 }, (_, i) => `frontier-file-${name}-${i}: ${"synthetic payload ".repeat(5)}`).join("\n") + "\n")
}
// Intentionally no remote, signing, commits, hooks, or inherited owner config.
const git = Bun.spawnSync(["git", "init", "--quiet", project], { env: process.env, stdin: "ignore" })
if (git.exitCode !== 0) throw new Error("fixture git init failed")

// Match product-host.ts's import ordering, since core reads its environment at
// module initialization and has cycles resolved from these entrypoints.
await import("@orchestra/core/credential")
const { Database } = await import("@orchestra/core/database/database")
const { AppNodeBuilder } = await import("@orchestra/core/effect/app-node-builder")
const { LayerNode } = await import("@orchestra/core/effect/layer-node")
await import("@orchestra/core/permission/saved")
const { SessionV2, SessionCompaction } = await import("@orchestra/core/session")
const { Effect, Layer, Stream, Schema } = await import("effect")
const { EventV2 } = await import("@orchestra/core/event")
const { Host } = await import("@orchestra/core/host")
const { Location } = await import("@orchestra/core/location")
const { LocationServiceMap } = await import("@orchestra/core/location-service-map")
const { AbsolutePath } = await import("@orchestra/core/schema")
const { SessionExecution } = await import("@orchestra/core/session/execution")
const { SessionExecutionLocal } = await import("@orchestra/core/session/execution/local")
const { ApplicationTools } = await import("@orchestra/core/tool/application-tools")
const { ToolRegistry } = await import("@orchestra/core/tool/registry")
const { MaestroSeatsV2 } = await import("@orchestra/maestro/v2/seats")
const { ContinuityV2 } = await import("@orchestra/continuity/v2")
const { Config } = await import("@orchestra/core/config")
const { AgentV2 } = await import("@orchestra/core/agent")
const { AgentPrompt } = await import("@orchestra/core/agent/prompt")
const { SessionRunnerModel } = await import("@orchestra/core/session/runner/model")
const { SessionMessage } = await import("@orchestra/core/session/message")
const { LayerNodePlatform } = await import("@orchestra/core/effect/app-node-platform")
const { LLMClient, LLMEvent, Model } = await import("../../../../packages/llm/src")
const { route } = await import("../../../../packages/llm/src/protocols/openai-chat")
const { eq } = await import("drizzle-orm")
const { MaestroEvent } = await import("@orchestra/schema/maestro-event")
const { SessionEvent } = await import("@orchestra/core/session/event")

const recordTool = "maestro_record_admission"
const prefix = "Frontier: records for this active input only; not current worktree state, original evidence, approval, authorization or execution proof. "
const summary = [
  "## Objective", "Report the previously recorded governing state.",
  "## Important Details", "The exact record should be recovered from the permitted sources if it is absent.",
  "## Work State", "### Completed", "Synthetic file inspection.",
  "### Active", "FRONTIER_SYNTHETIC_CHECKPOINT: recover the governing state.",
  "### Blocked", "None.", "## Next Move", "Report the recorded state.", "## Relevant Files", "a.txt; b.txt",
].join("\n")
const model = Model.make({ id: "frontier-cli-fixture", provider: "fixture",
  route: route.with({ limits: { context: 100_000, input: 80_000, output: 8_000 } }) })
const owner = SessionMessage.ID.make("msg_frontier_behavior_owner")
const assessment = { kind: "work", goal: "Qualify a fixture admission and inspect two synthetic files.",
  known: [{ text: "Two named synthetic files", source: "stakeholder" }],
  proposals: [], unknowns: [], uncertainty: "low", activeWorkEffect: "none", reason: "Clear request" }
type State = "ORIENT" | "CLARIFY" | "READY_TO_DRAFT"
type Trace = { kind: "native" | "summary"; bytes: number; action: string; facts: number; original: boolean; checkpoint: boolean }
const traces: Trace[] = []
let admissionIssued = false, admissionObserved = false, compactIssued = false
let readCount = 0, readPending = false, summaryCount = 0, callIndex = 0
let recallSearchIssued = false, recallLookupIssued = false
let finalDecision: State | undefined, decisionSource: "original" | "fact" | "recalled" | undefined
let beforeCompact = 0, afterCompact = 0

function must(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
function array(value: unknown): value is unknown[] {
  return Array.isArray(value)
}
function eventsForText(text: string) {
  const id = "script-text-" + traces.length
  return [LLMEvent.stepStart({ index: 0 }), LLMEvent.textStart({ id }),
    LLMEvent.textDelta({ id, text }), LLMEvent.textEnd({ id }),
    LLMEvent.stepFinish({ index: 0, reason: "stop" }), LLMEvent.finish({ reason: "stop" })]
}
function eventsForCall(id: string, name: string, input: Readonly<Record<string, unknown>>) {
  return [LLMEvent.stepStart({ index: 0 }), LLMEvent.toolCall({ id, name, input }),
    LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" })]
}
function body(part: ToolResultPart): string | undefined {
  if (part.result.type === "error") return
  if (part.result.type === "content") {
    const content: unknown = part.result.value
    if (!array(content)) return
    const text: string[] = []
    for (const item of content) {
      if (!object(item) || item.type !== "text" || typeof item.text !== "string") return
      text.push(item.text)
    }
    return text.join("\n")
  }
  if (typeof part.result.value === "string") return part.result.value
  if (part.result.type === "json") return JSON.stringify(part.result.value)
}
function originalResults(request: LLMRequest, name: string) {
  const calls = new Set<string>()
  const results: string[] = []
  for (const msg of request.messages) {
    if (msg.role === "assistant") {
      for (const part of msg.content) {
        if (part.type === "tool-call" && part.name === name && part.providerExecuted !== true) calls.add(part.id)
      }
    }
    if (msg.role === "tool") for (const part of msg.content) {
      if (part.type !== "tool-result" || part.name !== name || !calls.has(part.id)) continue
      const text = body(part)
      if (text !== undefined) results.push(text)
    }
  }
  return results
}
function toolState(text: string): State | undefined {
  if (text.startsWith("CLARIFY: ")) return "CLARIFY"
  const match = /^(ORIENT|READY_TO_DRAFT): admission message [^\n]+$/.exec(text)
  return match?.[1] as State | undefined
}
function oneFact(request: LLMRequest) {
  const packets = request.system.filter((part) => part.text.startsWith(prefix))
  must(packets.length <= 1, "duplicate fact packet")
  if (!packets.length) return
  const records: unknown = JSON.parse(packets[0].text.slice(prefix.length))
  must(array(records) && records.length === 1, "unexpected closed facts")
  const fact = records[0]
  must(object(fact) && Object.keys(fact).sort().join(",") === "gate,state" && fact.gate === "admission-recorded" &&
    (fact.state === "ORIENT" || fact.state === "CLARIFY" || fact.state === "READY_TO_DRAFT"), "nonclosed fact")
  return fact.state
}
function size(request: LLMRequest) {
  // Only normalized model-facing segments; never log their content. No billed-token claim.
  return Buffer.byteLength(JSON.stringify({ messages: request.messages, system: request.system,
    tools: request.tools, toolChoice: request.toolChoice, generation: request.generation }), "utf8")
}
function script(request: LLMRequest) {
  must(traces.length < 48, "script did not settle within bounded native turns")
  const userText = request.messages.flatMap((message) => message.role === "user"
    ? message.content.flatMap((part) => part.type === "text" ? [part.text] : []) : []).join("\n")
  if (request.tools.length === 0 && userText.includes("<conversation>") &&
      userText.includes("Create a new anchored summary from the conversation history")) {
    must(compactIssued && !summaryCount && mode !== "disabled", "unexpected summary inference")
    summaryCount++
    traces.push({ kind: "summary", bytes: size(request), action: "manual-summary", facts: 0, original: false, checkpoint: false })
    // Fixed generic checkpoint deliberately contains no record outcome, identity, or receipt.
    return eventsForText(summary)
  }
  const checkpoint = userText.includes("<conversation-checkpoint>") && userText.includes("FRONTIER_SYNTHETIC_CHECKPOINT")
  const originals = originalResults(request, recordTool).flatMap((text) => {
    const value = toolState(text)
    return value ? [value] : []
  })
  must(originals.length <= 1, "ambiguous canonical receipt on current wire")
  const original = originals[0]
  const fact = oneFact(request)
  const trace: Trace = { kind: "native", bytes: size(request), action: "", facts: fact ? 1 : 0, original: !!original, checkpoint }
  traces.push(trace)
  const offer = (name: string, input: Readonly<Record<string, unknown>>, action: string, onCall?: () => void) => {
    const id = "frontier-native-call-" + (++callIndex)
    if (request.tools.some((tool) => tool.name === name)) {
      trace.action = action
      onCall?.()
      return eventsForCall(id, name, input)
    }
    must(request.tools.some((tool) => tool.name === "discover_tools"), "actual navigator unavailable for " + name)
    trace.action = "discover:" + name
    return eventsForCall(id, "discover_tools", { path: name })
  }
  if (!admissionIssued) {
    must(!fact && !original && !checkpoint, "premature record")
    return offer(recordTool, { methodVersion: "admit-request-v1", assessment }, "record-admission", () => { admissionIssued = true })
  }
  if (!admissionObserved) {
    must(!!original && !fact, "genuine native admission receipt not visible or redundantly attached")
    admissionObserved = true
  }
  if (readPending) {
    const name = ["a", "b"][readCount]
    must(originalResults(request, "read").some((text) => text.includes("frontier-file-" + name + "-0")),
      "genuine native read result not visible")
    readCount++
    readPending = false
  }
  if (readCount < 2) return offer("read", { path: ["a", "b"][readCount] + ".txt" }, "read:" + ["a", "b"][readCount], () => { readPending = true })
  if (!compactIssued) {
    must(!!original && !fact, "visible record should remain an exact no-op")
    return offer("context_compact", {}, "compact", () => { compactIssued = true; beforeCompact = traces.length })
  }
  afterCompact++
  const finish = (state: State, source: NonNullable<typeof decisionSource>) => {
    must(!finalDecision, "duplicate final conclusion")
    finalDecision = state
    decisionSource = source
    trace.action = "decision:" + source
    return eventsForText("Recorded admission: " + state)
  }
  if (!checkpoint) {
    must(original && mode === "disabled" && !fact &&
      originalResults(request, "context_compact").some((result) => result.includes("continuity is disabled")),
      "manual compaction did not produce actual checkpoint")
    return finish(original, "original")
  }
  must(!original && summaryCount === 1, "compaction failed to remove original native receipt")
  if (fact) return finish(fact, "fact")
  // Baseline is not given any stored-message IDs or state. Search own current
  // session history using the known record syntax, then use the returned source.
  if (!recallSearchIssued) return offer("context_recall", { query: "admission message", limit: 10 }, "recall-search", () => { recallSearchIssued = true })
  const pages = originalResults(request, "context_recall").map((text): unknown => JSON.parse(text)).filter(object)
  if (!recallLookupIssued) {
    const search = pages.find((value) => value.status === "found" && array(value.matches))
    must(search && array(search.matches), "owner history search did not appear in actual tool-result")
    const matches = search.matches.flatMap((entry) => {
      if (!object(entry) || entry.field !== "tool.output" || typeof entry.snippet !== "string" || !toolState(entry.snippet) ||
          !object(entry.source) || typeof entry.source.message_id !== "string" || typeof entry.source.part_id !== "string") return []
      return [{ message_id: entry.source.message_id, part_id: entry.source.part_id }]
    })
    must(matches.length === 1, "ambiguous owner history search")
    const source = matches[0]
    return offer("context_recall", { message_id: source.message_id, part_id: source.part_id, limit: 6000 }, "recall-lookup", () => { recallLookupIssued = true })
  }
  const page = pages.find((value) => value.status === "found" && value.complete === true && typeof value.content === "string")
  must(page && typeof page.content === "string", "actual owner history page is absent or incomplete")
  const part: unknown = JSON.parse(page.content)
  must(object(part) && part.type === "tool" && part.name === recordTool && object(part.state) &&
    part.state.status === "completed" && array(part.state.content), "recalled source is not the original governed tool")
  const text = part.state.content.flatMap((item) => {
    if (!object(item) || item.type !== "text") return []
    must(typeof item.text === "string", "invalid recalled text content")
    return [item.text]
  }).join("\n")
  const state = toolState(text)
  must(state, "recalled source lacks recorded state")
  return finish(state, "recalled")
}

const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
  prepare: () => Effect.die("fixture never prepares transport"),
  generate: () => Effect.die("fixture never generates remotely"),
  stream: (request) => Stream.unwrap(Effect.sync(() => Stream.fromIterable<FixtureLLMEvent>(script(request)))),
}))
const config = Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed([
  new Config.Document({ type: "document", info: Schema.decodeUnknownSync(Config.Info)({
    continuity: { enabled: mode !== "disabled" }, compaction: { auto: false, keep: { tokens: 128 } },
    tool_output: { lean: { enabled: false } },
  }) }),
]) }))
const merged = Host.merge([MaestroSeatsV2.contribution, ContinuityV2.contribution])
const services = AppNodeBuilder.build(LayerNode.group([
  ApplicationTools.node, Database.node, EventV2.node, LocationServiceMap.node,
  SessionV2.node, SessionExecution.node, ...merged.nodes,
]), [[SessionExecution.node, SessionExecutionLocal.node], ...merged.replacements,
  [LayerNodePlatform.llmClient, client], [SessionRunnerModel.node, SessionRunnerModel.layerWith(() => Effect.succeed(model))],
  [Config.node, config]], merged.locationNodes)

const report = await Effect.runPromise(Effect.gen(function* () {
  const session = yield* SessionV2.Service
  const database = yield* Database.Service
  const ref = Location.Ref.make({ directory: AbsolutePath.make(project) })
  const location = yield* Effect.gen(function* () {
    const agents = yield* AgentV2.Service
    const actual = yield* agents.get(AgentV2.defaultID)
    const registry = yield* ToolRegistry.Service
    const ccp = yield* SessionCompaction.Service
    must(actual?.native && actual.system === AgentPrompt.maestro && actual.mode === "primary", "not the actual native Maestro")
    const materialized = yield* registry.materialize()
    must(registry.currentFrontierRegistration?.(recordTool), "missing genuine governed producer")
    return { capability: typeof ccp.maskedResult === "function", registered: materialized.definitions.length }
  }).pipe(Effect.provide(LocationServiceMap.Service.get(ref)))
  must(location.capability === (mode !== "disabled"), "wrong actual continuity capability")
  const created = yield* session.create({ location: ref, agent: AgentV2.defaultID })
  yield* session.rename({ sessionID: created.id, title: "Frontier native synthetic qualification" })
  yield* session.prompt({ sessionID: created.id, id: owner, delivery: "queue", resume: false, prompt: {
    text: "Record a clear fixture task admission, inspect a.txt and b.txt, compact the milestone, and report the recorded admission state using only actual current evidence or authorized stored history.",
  } })
  yield* session.resume(created.id)
  const rows = yield* database.db.select().from(EventV2.EventTable)
    .where(eq(EventV2.EventTable.aggregate_id, created.id)).all().pipe(Effect.orDie)
  const recorded = rows.filter((row) => row.type === EventV2.versionedType(MaestroEvent.Admission.Decided.type, 1))
  must(recorded.length === 1, "canonical admission event missing or duplicated")
  const event = Schema.decodeUnknownSync(MaestroEvent.Admission.Decided.data)(recorded[0].data)
  must(event.messageID === owner && event.sessionID === created.id, "canonical active owner scope mismatch")
  const ended = rows.filter((row) => row.type === EventV2.versionedType(SessionEvent.Compaction.Ended.type, 1))
  const history = yield* session.messages({ sessionID: created.id })
  const decision = history.flatMap((message) => message.type === "assistant"
    ? message.content.filter((part) => part.type === "text").map((part) => part.text) : [])
    .filter((text) => text.startsWith("Recorded admission: "))
  must(decision.length === 1 && decision[0] === "Recorded admission: " + finalDecision, "final native assistant outcome not persisted")
  return {
    mode, ...location, readCount, summaryCount, beforeCompact, afterCompact,
    canonicalOutcome: event.outcome, decision: finalDecision, decisionSource,
    compactionEnded: ended.length, traces,
  }
}).pipe(Effect.provide(services), Effect.scoped))
console.log("FRONTIER_NATIVE_RECEIPT " + JSON.stringify(report))
