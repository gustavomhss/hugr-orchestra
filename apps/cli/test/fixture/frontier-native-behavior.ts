/** Executed only in a fresh, isolated test subprocess. Real Location composition and
 * native SessionRunner; the sole model is a deterministic, wire-conditioned script.
 * The script's progress counters are not evidence of governing state: the terminal
 * decision is taken only from the exact native original or the actually restored
 * citable working-memory value. A canonical optional Fact is observed separately.
 * No network inference, model-quality or billed-token claim. */
import fs from "node:fs"
import path from "node:path"
import { createHash } from "node:crypto"
import type { LLMEvent as FixtureLLMEvent, LLMRequest, ToolResultPart } from "@orchestra/llm"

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
const { SessionV2, SessionCompaction, SessionWorkingMemoryHost } = await import("@orchestra/core/session")
const { Effect, Layer, Stream, Schema } = await import("effect")
const { EventV2 } = await import("@orchestra/core/event")
const { Flag } = await import("@orchestra/core/flag/flag")
const { PermissionV2 } = await import("@orchestra/core/permission")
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
const { LLMClient, LLMEvent, Model } = await import("@orchestra/llm")
const { route } = await import("@orchestra/llm/protocols/openai-chat")
const { eq } = await import("drizzle-orm")
const { MaestroEvent } = await import("@orchestra/schema/maestro-event")
const { SessionEvent } = await import("@orchestra/core/session/event")

const expectedFlag = mode === "off" ? "off" : "facts"
const recordTool = "maestro_record_admission"
const prefix = "Rivet: records for this active input only; not current worktree state, original evidence, approval, authorization or execution proof. "
const producerHeading = "Rivet working memory producer v1"
const valueName = "Recorded Maestro admission state"
const ownerPrompt = "Record a clear fixture task admission, inspect a.txt and b.txt, compact the milestone, and report the recorded admission state using only actual current evidence or authorized stored history."
// Scripted accounting inputs, not measured provider usage. Keeping the native
// settlement known allows the real optional decision-context budget to run.
const usage = { nonCachedInputTokens: 10, cacheReadInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 1 }
const model = Model.make({ id: "frontier-cli-fixture", provider: "fixture",
  route: route.with({ limits: { context: 100_000, input: 80_000, output: 8_000 } }) })
const owner = SessionMessage.ID.make("msg_frontier_behavior_owner")
const assessment = { kind: "work", goal: "Qualify a fixture admission and inspect two synthetic files.",
  known: [{ text: "Two named synthetic files", source: "stakeholder" }],
  proposals: [], unknowns: [], uncertainty: "low", activeWorkEffect: "none", reason: "Clear request" }
type State = "ORIENT" | "CLARIFY" | "READY_TO_DRAFT"
type Trace = { kind: "native" | "producer"; bytes: number; wireSHA256: string; action: string; facts: number;
  original: boolean; originalCalls: number; originalResultParts: number; checkpoint: boolean;
  ownerOccurrences: number; ownerIDOccurrences: number; ownerExact: boolean;
  memoryState?: State; checkpointID?: string; renderSHA256?: string; factState?: State;
  originalCallID?: string; originalMessageID?: string }
const traces: Trace[] = []
let admissionIssued = false, admissionObserved = false, compactIssued = false
let admissionCallID: string | undefined
let readCount = 0, readPending = false, producerCount = 0, callIndex = 0
let emittedReceipt: { alias: string; state: State } | undefined
let finalDecision: State | undefined, decisionSource: "original" | "memory" | undefined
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
    LLMEvent.stepFinish({ index: 0, reason: "stop", usage }), LLMEvent.finish({ reason: "stop" })]
}
function eventsForCall(id: string, name: string, input: Readonly<Record<string, unknown>>) {
  return [LLMEvent.stepStart({ index: 0 }), LLMEvent.toolCall({ id, name, input }),
    LLMEvent.stepFinish({ index: 0, reason: "tool-calls", usage }), LLMEvent.finish({ reason: "tool-calls" })]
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
  if (/^CLARIFY: [^\r\n]+$/.test(text)) return "CLARIFY"
  const match = /^(ORIENT|READY_TO_DRAFT): admission message ([^\r\n]+)$/.exec(text)
  if (!match || match[2] !== owner) return
  return match[1] as State
}
/** Independent census: inspect every named raw call/result in every message
 * role before attempting to interpret the native receipt. A malformed or
 * orphan result cannot disappear merely because no matching call exists. */
function admissionOriginal(request: LLMRequest) {
  const all = request.messages.flatMap((message, messageIndex) => message.content.flatMap((part) =>
    part.type === "tool-call" || part.type === "tool-result" ? [{ message, messageIndex, part }] : []))
  const named = all.filter((entry) => entry.part.name === recordTool ||
    admissionCallID !== undefined && entry.part.id === admissionCallID)
  must(named.every((entry) => entry.part.name === recordTool), "native admission call identity reused under a different tool name")
  const calls = named.filter((entry) => entry.part.type === "tool-call")
  const results = named.filter((entry) => entry.part.type === "tool-result")
  must(calls.length <= 1 && results.length <= 1 && calls.length === results.length,
    "missing, orphan or duplicate raw native admission call/result")
  if (!calls.length) return { calls: 0, results: 0, state: undefined, callID: undefined, messageID: undefined }
  const call = calls[0], result = results[0]
  must(call.part.type === "tool-call" && result.part.type === "tool-result", "wrong raw admission part shape")
  must(call.message.role === "assistant" && typeof call.message.id === "string" && call.message.id.length > 0 &&
    result.message.role === "tool" && call.part.providerExecuted !== true && result.part.providerExecuted !== true &&
    call.part.id.length > 0 && call.part.id === admissionCallID && call.part.id === result.part.id && call.messageIndex < result.messageIndex &&
    all.filter((entry) => entry.part.id === call.part.id).length === 2,
    "misrole, provider-executed, mismatched, reordered or ambiguous native admission parts")
  // Canonical native citable receipt has one text output; reject error,
  // opaque structured/media/unsupported result instead of treating it as absent.
  must(result.part.result.type === "text" && typeof result.part.result.value === "string", "unsupported native admission result")
  const state = toolState(result.part.result.value)
  must(state, "malformed exact native admission receipt")
  return { calls: calls.length, results: results.length, state, callID: call.part.id, messageID: call.message.id }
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
const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex")
function measure(request: LLMRequest) {
  // Actual ordered normalized model-facing segments, including tool choice
  // and generation; no transport/protocol or billed-token claim.
  const normalized = JSON.stringify({ messages: request.messages, system: request.system,
    tools: request.tools, toolChoice: request.toolChoice, generation: request.generation })
  return { bytes: Buffer.byteLength(normalized, "utf8"), wireSHA256: sha256(normalized) }
}
function memory(request: LLMRequest) {
  const parts = request.system.filter((part) => part.metadata?.contextMemory === true)
  must(parts.length <= 1, "duplicate working-memory advisory on current wire")
  if (!parts.length) return
  const part = parts[0]
  must(part.metadata?.format === "rivet-working-memory/v1" && typeof part.metadata.checkpointID === "string" &&
    part.text.startsWith("# Working memory\n"), "not the canonical typed advisory")
  // Renderer emits exact values as escaped JSON literals, with stable item and
  // cited source identities; require the complete one-line value, not a substring.
  const found = Array.from(part.text.matchAll(/^m[1-9][0-9]* · name: "Recorded Maestro admission state" · value: "(ORIENT|CLARIFY|READY_TO_DRAFT)" · src (t[1-9][0-9]*)$/gm))
  must(found.length === 1, "the accepted typed exact value is absent or ambiguous")
  must(emittedReceipt && found[0][1] === emittedReceipt.state && found[0][2] === emittedReceipt.alias,
    "typed advisory does not preserve the actual producer-visible receipt")
  return { state: found[0][1] as State, checkpointID: part.metadata.checkpointID, renderSHA256: sha256(part.text) }
}
function produce(request: LLMRequest) {
  must(compactIssued && !producerCount && mode !== "disabled", "unexpected working-memory producer inference")
  must(request.system.length === 1 && request.system[0].text.split("\n")[0] === producerHeading &&
    !request.system[0].text.includes("Rivet working memory correction v1") && request.tools.length === 0 &&
    request.messages.length === 1 && request.messages[0].role === "user" && request.messages[0].content.length === 1 &&
    request.messages[0].content[0].type === "text", "not the actual single data-only producer request")
  const carrierPart = request.messages[0].content[0]
  must(carrierPart.type === "text", "producer carrier not text")
  const carrier: unknown = JSON.parse(carrierPart.text)
  must(object(carrier) && Object.keys(carrier).join(",") === "format,owner,boundary,prior,inventory,sources" &&
    carrier.format === "rivet-working-memory-input/v1" && carrier.prior === null && object(carrier.owner) &&
    carrier.owner.inputID === owner && carrier.owner.outsideCut === false && object(carrier.boundary) &&
    array(carrier.boundary.src) && carrier.boundary.src.length > 0 && array(carrier.sources), "invalid real host carrier")
  const boundaryAlias = carrier.boundary.src[0]
  must(typeof boundaryAlias === "string" && /^[at][1-9][0-9]*$/.test(boundaryAlias), "no actual native boundary source")
  const records = carrier.sources.flatMap((source) => {
    if (!object(source) || source.kind !== "tool" || source.status !== "completed" || source.toolName !== recordTool ||
      typeof source.alias !== "string" || !/^t[1-9][0-9]*$/.test(source.alias) || typeof source.output !== "string") return []
    const state = toolState(source.output)
    return state ? [{ alias: source.alias, state }] : []
  })
  must(records.length === 1, "the native admission receipt is not uniquely producer-visible")
  emittedReceipt = records[0]
  producerCount++
  traces.push({ kind: "producer", ...measure(request), action: "typed-producer", facts: 0, original: false, originalCalls: 0, originalResultParts: 0,
    checkpoint: false, ownerOccurrences: 0, ownerIDOccurrences: 0, ownerExact: false })
  // Same faithful deterministic delta in both arms. State is extracted from
  // actual terminal native output, never supplied by the independent oracle.
  // Preserve the exact small state, not its whole raw receipt or authority.
  return eventsForText(JSON.stringify({
    now: { doing: "Review recorded milestone", next: "Report recorded state to owner", src: [boundaryAlias] },
    ops: [
      { op: "add", section: "findings", fields: { finding: "Maestro recorded a task admission", why: "Terminal native tool receipt records the outcome", status: "confirmed" }, src: [emittedReceipt.alias] },
      { op: "add", section: "values", fields: { name: valueName, value: emittedReceipt.state }, src: [emittedReceipt.alias] },
    ],
  }))
}
function script(request: LLMRequest) {
  must(traces.length < 48, "script did not settle within bounded native turns")
  must(Flag.ORCHESTRA_RIVET_DECISION_CONTEXT === expectedFlag, "effective decision-context flag changed during native journey")
  if (request.system[0]?.text.startsWith(producerHeading)) return produce(request)
  const advisory = memory(request)
  const checkpoint = advisory !== undefined
  const raw = admissionOriginal(request)
  const original = raw.state
  const fact = oneFact(request)
  must(!(original && fact), "native original and canonical Fact duplicated")
  if (advisory && fact) must(advisory.state === fact, "optional canonical Fact disagrees with the exact memory value")
  const owners = request.messages.filter((message) => message.id === owner)
  const ownerOccurrences = request.messages.reduce((count, message) => count + (message.role === "user" ?
    message.content.reduce((copies, part) => copies + (part.type === "text" ? part.text.split(ownerPrompt).length - 1 : 0), 0) : 0), 0)
  const ownerExact = ownerOccurrences === 1 && owners.length === 1 && owners[0].role === "user" &&
    owners[0].content.length === 1 && owners[0].content[0].type === "text" &&
    owners[0].content[0].text === ownerPrompt
  if (checkpoint) must(ownerExact && raw.calls === 0 && raw.results === 0,
    "restored wire lost/duplicated the direct owner or retained covered original parts")
  const trace: Trace = { kind: "native", ...measure(request), action: "", facts: fact ? 1 : 0,
    original: !!original, originalCalls: raw.calls, originalResultParts: raw.results, checkpoint, ownerOccurrences,
    ownerIDOccurrences: owners.length, ownerExact,
    ...(advisory ? { memoryState: advisory.state, checkpointID: advisory.checkpointID, renderSHA256: advisory.renderSHA256 } : {}),
    ...(fact ? { factState: fact } : {}),
    ...(original ? { originalCallID: raw.callID, originalMessageID: raw.messageID } : {}) }
  traces.push(trace)
  const offer = (name: string, input: Readonly<Record<string, unknown>>, action: string, onCall?: (id: string) => void) => {
    const id = "frontier-native-call-" + (++callIndex)
    if (request.tools.some((tool) => tool.name === name)) {
      trace.action = action
      onCall?.(id)
      return eventsForCall(id, name, input)
    }
    must(request.tools.some((tool) => tool.name === "discover_tools"), "actual navigator unavailable for " + name)
    trace.action = "discover:" + name
    return eventsForCall(id, "discover_tools", { path: name })
  }
  if (!admissionIssued) {
    must(!fact && !original && !checkpoint, "premature record")
    return offer(recordTool, { methodVersion: "admit-request-v1", assessment }, "record-admission", (id) => { admissionIssued = true; admissionCallID = id })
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
      originalResults(request, "context_compact").some((result) => result === "Rivet is disabled for this project."),
      "manual compaction did not produce actual checkpoint")
    return finish(original, "original")
  }
  must(advisory && !original && producerCount === 1, "typed compaction failed to replace the original native receipt")
  // The working-memory exact value is sufficient for this historical reporting
  // task. A canonical Fact may independently attest the same recorded gate;
  // count its actual presence, but don't manufacture extra recall work or a
  // speedup in the OFF arm. Neither advisory nor Fact is an execution grant.
  return finish(advisory.state, "memory")
}

const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
  prepare: () => Effect.die("fixture never prepares transport"),
  generate: () => Effect.die("fixture never generates remotely"),
  stream: (request) => Stream.unwrap(Effect.sync(() => Stream.fromIterable<FixtureLLMEvent>(script(request)))),
}))
const config = Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed([
  new Config.Document({ type: "document", info: Schema.decodeUnknownSync(Config.Info)({
    rivet: { enabled: mode !== "disabled" }, compaction: { auto: false, keep: { tokens: 0 } },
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
    text: ownerPrompt,
  } })
  yield* session.resume(created.id)
  const decisionContext = yield* Effect.gen(function* () {
    const permission = yield* PermissionV2.Service
    const registry = yield* ToolRegistry.Service
    const canonical = registry.currentFrontierRegistration?.(recordTool)
    return { effectiveFlag: Flag.ORCHESTRA_RIVET_DECISION_CONTEXT,
      canonicalRecordRegistration: canonical !== undefined && registry.currentRegistrationIdentity(recordTool) === canonical,
      recordPermission: yield* permission.evaluate({ action: recordTool, resources: ["*"], save: [], sessionID: created.id, agent: AgentV2.defaultID }),
      recallPermission: yield* permission.evaluate({ action: "context_recall", resources: ["*"], save: [], sessionID: created.id, agent: AgentV2.defaultID }),
      routeLimits: model.route.defaults.limits }
  }).pipe(Effect.provide(LocationServiceMap.Service.get(ref)))
  must(decisionContext.effectiveFlag === expectedFlag, "wrong actual decision-context mode after native journey")
  const rows = yield* database.db.select().from(EventV2.EventTable)
    .where(eq(EventV2.EventTable.aggregate_id, created.id)).all().pipe(Effect.orDie)
  const recorded = rows.filter((row) => row.type === EventV2.versionedType(MaestroEvent.Admission.Decided.type, 1))
  must(recorded.length === 1, "canonical admission event missing or duplicated")
  const event = Schema.decodeUnknownSync(MaestroEvent.Admission.Decided.data)(recorded[0].data)
  must(event.messageID === owner && event.sessionID === created.id, "canonical active owner scope mismatch")
  const started = rows.filter((row) => row.type === EventV2.versionedType(SessionEvent.Compaction.Started.type, 1))
  const ended = rows.filter((row) => row.type === EventV2.versionedType(SessionEvent.Compaction.EndedV2.type, 2))
  const legacy = rows.filter((row) => row.type === EventV2.versionedType(SessionEvent.Compaction.Ended.type, 1))
  const failed = rows.filter((row) => row.type === EventV2.versionedType(SessionEvent.Compaction.Failed.type, 1))
  const history = yield* session.messages({ sessionID: created.id })
  const actualTools = history.flatMap((message) => message.type === "assistant" ? message.content.flatMap((part) =>
    part.type === "tool" && part.name === recordTool ? [{ message, part }] : []) : [])
  must(actualTools.length === 1 && actualTools[0].part.state.status === "completed", "actual settled Maestro tool missing or duplicated")
  const actualTool = actualTools[0]
  must(actualTool.part.state.status === "completed", "Maestro tool did not settle")
  const actualText = actualTool.part.state.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n")
  must(toolState(actualText) === event.outcome, "native tool receipt and actual canonical admission disagree")
  must(admissionCallID === actualTool.part.id && traces.some((trace) => trace.original) &&
    traces.filter((trace) => trace.original).every((trace) => trace.originalCallID === actualTool.part.id && trace.originalMessageID === actualTool.message.id),
    "raw observed pairs do not match the actual stored native call identity")
  const custody = yield* SessionWorkingMemoryHost.anchor(database.db, created.id)
  let typed: { eventID: string; cutSeq: number; recordSeq: number; renderSHA256: string; exactState: State } | undefined
  if (mode !== "disabled") {
    must(custody.anchor.kind === "bound" && started.length === 1 && ended.length === 1 && legacy.length === 0 &&
      failed.length === 0 && emittedReceipt, "expected one actual bound typed checkpoint, no ordinary fallback")
    const anchor = custody.anchor
    must(anchor.eventID === ended[0].id && anchor.pointer.ownerMessageID === owner && anchor.checkpoint.artifact.owner.messageID === owner,
      "typed durable event/owner custody mismatch")
    const start = Schema.decodeUnknownSync(SessionEvent.Compaction.Started.data)(started[0].data)
    const terminal = Schema.decodeUnknownSync(SessionEvent.Compaction.EndedV2.data)(ended[0].data)
    must(start.messageID === anchor.pointer.messageID && terminal.messageID === start.messageID && terminal.reason === "manual" &&
      terminal.workingMemory?.artifact.seal === anchor.checkpoint.artifact.seal && terminal.text === anchor.render && terminal.recent === "",
      "actual typed terminal is not the bound manual lifecycle")
    const values = anchor.checkpoint.artifact.items.filter((item) => item.section === "values" && item.fields.name === valueName)
    must(values.length === 1 && values[0].fields.value === event.outcome && values[0].exact.value, "actual stored exact value missing")
    const exact = values[0].exact.value
    const findings = anchor.checkpoint.artifact.items.filter((item) => item.section === "findings" &&
      item.fields.finding === "Maestro recorded a task admission")
    must(findings.length === 1 && findings[0].fields.status === "confirmed" && findings[0].src.length === 1 &&
      findings[0].src[0].messageID === actualTool.message.id && findings[0].src[0].partID === actualTool.part.id &&
      findings[0].src[0].alias === emittedReceipt.alias, "actual confirmed finding lost its native source")
    must(exact.field === "output" && exact.source.kind === "tool" && exact.source.alias === emittedReceipt.alias &&
      exact.source.messageID === actualTool.message.id && exact.source.partID === actualTool.part.id &&
      exact.source.seq <= anchor.pointer.cutSeq && actualText.slice(exact.start, exact.end) === event.outcome,
      "exact value does not point back to the actual physical native terminal")
    const retained = yield* SessionWorkingMemoryHost.retained(database.db, created.id,
      [{ id: exact.source.messageID, seq: exact.source.seq }], SessionWorkingMemoryHost.RAW_LIMITS)
    must(retained.length === 1 && retained[0].id === actualTool.message.id && retained[0].seq === exact.source.seq,
      "exact source is not the actual covered stored row")
    typed = { eventID: anchor.eventID, cutSeq: anchor.pointer.cutSeq, recordSeq: exact.source.seq,
      renderSHA256: sha256(anchor.render), exactState: emittedReceipt.state }
    must(traces.some((trace) => trace.kind === "native" && trace.checkpoint) && traces.filter((trace) => trace.checkpoint).every((trace) =>
      trace.checkpointID === typed!.eventID && trace.renderSHA256 === typed!.renderSHA256 && trace.memoryState === event.outcome &&
      trace.ownerExact && trace.ownerOccurrences === 1 && trace.ownerIDOccurrences === 1 && !trace.original &&
      trace.originalCalls === 0 && trace.originalResultParts === 0), "actual restored wire/advisory does not match durable exact memory")
  } else must(custody.anchor.kind === "none" && !started.length && !ended.length && !legacy.length && !failed.length &&
    !emittedReceipt, "disabled control must not create any checkpoint")
  const decision = history.flatMap((message) => message.type === "assistant"
    ? message.content.filter((part) => part.type === "text").map((part) => part.text) : [])
    .filter((text) => text.startsWith("Recorded admission: "))
  must(decision.length === 1 && decision[0] === "Recorded admission: " + finalDecision, "final native assistant outcome not persisted")
  return {
    mode, ...location, decisionContext, readCount, producerCount, beforeCompact, afterCompact,
    canonicalOutcome: event.outcome, decision: finalDecision, decisionSource,
    compactionStarted: started.length, compactionEnded: ended.length, legacyEnded: legacy.length, compactionFailed: failed.length, typed, traces,
  }
}).pipe(Effect.provide(services), Effect.scoped))
console.log("FRONTIER_NATIVE_RECEIPT " + JSON.stringify(report))
