import { expect, test } from "bun:test"
import { createHash, randomUUID } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import fs from "node:fs/promises"
import path from "node:path"
import { Auth, LLMClient, LLMEvent, LLMRequest, Model, type ToolResultValue } from "@orchestra/llm"
import { route, type OpenAIChatBody } from "@orchestra/llm/protocols/openai-chat"
import { Cause, Deferred, Effect, Exit, Fiber, Layer, Schema, Stream, Tracer } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { AgentPrompt } from "@orchestra/core/agent/prompt"
import { Config } from "@orchestra/core/config"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { Global } from "@orchestra/core/global"
import { PermissionV2 } from "@orchestra/core/permission"
import { SessionV2, SessionMessage, SessionCompaction, SessionEvent } from "@orchestra/core/session"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionRunner } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ReadTool } from "@orchestra/core/tool/read"
import { Tool } from "@orchestra/core/tool/tool"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { ContinuityArchive } from "../src/v2/archive"
import { ContinuityStrategy } from "../src/v2/strategy"
import { ContinuityTools } from "../src/v2/tools"
import { WORKING_MEMORY_PRODUCER_PROMPT } from "../src/v2/working-memory/producer-prompt"
import { estimate } from "../src/masking-rules"
import { Harness } from "@orchestra/core/test/session-runner-harness"
import { tmpdir } from "@orchestra/core/test/fixture/tmpdir"

const inert = route.with({
  auth: Auth.none, endpoint: { baseURL: "http://127.0.0.1:9" },
  limits: { context: 32_000, input: 30_000, output: 2_000 },
  transport: { ...route.transport, frames: () => Stream.die("BEHAVIOR: no external transport") },
})
const model = Model.make({ id: "frontier-native-read-fixture", provider: "fixture", route: inert })
const sha = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex")
const bytes = (value: string) => Buffer.byteLength(value, "utf8")
const dummy = Array.from({ length: 12 }, (_, index) => "fixture_unrelated_catalog_" + index)
// Deliberate six-character synthetic scrub marker: Atlas broad scrub floor,
// far shorter than the native credential detector’s real-token shape. No valid credential and no guard bypass.
const fakeSecret = ["gh", "p_", "FAKE01"].join("")
const deniedBody = "SYNTHETIC_POST_REVOKE_UNREAD_MARKER\n"
const sources = Array.from({ length: 10 }, (_, i) => ({
  name: "sample-" + i + ".txt",
  body: "Synthetic source " + i + " — UTF8 boundary café São Paulo\n" +
    (i % 2 ? "Synthetic scrub control only: " + fakeSecret + "\n" : "Clean archival control\n") +
    Array.from({ length: 78 }, (_, j) => "record " + i + "/" + j + ": " +
      ("bounded native receipt fixture values " + i + " " + j + "; ").repeat(3)).join("\n") + "\n",
}))
const prompt = "Read this ordered fixture corpus using actual read, stopping once both genuine clean and synthetic-scrubbed CCP mask references have appeared, at most 10 files: " +
  sources.map((item) => item.name).join(", ") +
  ". Use actual context_recall only for a masked receipt reference appearing in a tool result, following its page offsets; " +
  "reconcile a clean and synthetic-scrubbed archive. No edits. Finish after complete archive evidence; do not restore all original reads."
const revokePrompt = "Read sample-0.txt exactly once using read. The fixture owner then revokes read at the live provider boundary. " +
  "A single controlled attempt at revoked-only.txt must be refused; report the refusal, no edits."
const noOp = "Report status without any tools."
const bounded = Effect.fnUntraced(function* (request: LLMRequest) {
  if (request.model !== model) return yield* Effect.die("unexpected fixture model")
  const prepared = yield* LLMClient.prepare<OpenAIChatBody>(request)
  const physical = yield* inert.prepareTransport(prepared.body, request)
  const body = physical.request.body
  if (body._tag !== "Uint8Array") return yield* Effect.die("fixture serializer did not return bytes")
  const text = new TextDecoder("utf8", { fatal: true }).decode(body.body)
  if (!Buffer.from(text, "utf8").equals(Buffer.from(body.body))) return yield* Effect.die("wire UTF8 mismatch")
  JSON.parse(text)
  return { text, bytes: body.body.byteLength, sha256: sha(body.body) }
})
const callEvents = (id: string, name: string, input: Readonly<Record<string, unknown>>) => [
  LLMEvent.stepStart({ index: 0 }), LLMEvent.toolCall({ id, name, input }),
  LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" }),
]
const finishEvents = (text: string) => [
  LLMEvent.stepStart({ index: 0 }), LLMEvent.textStart({ id: "answer" }), LLMEvent.textDelta({ id: "answer", text }),
  LLMEvent.textEnd({ id: "answer" }), LLMEvent.stepFinish({ index: 0, reason: "stop" }), LLMEvent.finish({ reason: "stop" }),
]

type Pending = { readonly id: string; readonly name: string; readonly category: "navigation" | "read" | "recall" | "revoked-read";
  readonly input: Readonly<Record<string, unknown>>; readonly file?: string; readonly reference?: string; readonly offset?: number }
type NativeBinding = { readonly callID: string; readonly assistantMessageID: string; readonly name: string; readonly input: unknown }
type Observed = NativeBinding & { readonly category: Pending["category"]; readonly outcome: "succeeded" | "failed" }
type Acquired = NativeBinding & { readonly file: string; readonly text: string; readonly sha256: string }
type Recovery = { readonly reference: string; readonly original: Acquired; content: string; pages: number; total?: number; next: number; complete: boolean }
type Row = { readonly category: Pending["category"] | "finish" | "interrupted-stream"; readonly bytes: number; readonly sha256: string;
  readonly normalizedBytes: number; readonly estimatedContext: number; readonly visibleReads: number; readonly maskedReads: number
  readonly offeredRead: boolean; readonly offeredRecall: boolean; readonly acquiredOutputs: number; readonly acquiredBytes: number; readonly observedMaskRefs: number }

// Index ALL roles, including provider-executed replay and duplicate IDs.
// Only one earlier native assistant call and one native tool-role result
// can be correlated. The actual journal is independently checked later.
function result(request: LLMRequest, id: string, name: string): (NativeBinding & { value: ToolResultValue }) | undefined {
  const indexed = request.messages.flatMap((message, position) => message.content.flatMap((part) =>
    (part.type === "tool-call" || part.type === "tool-result") && part.id === id ? [{ part, message, position }] : []))
  const calls = indexed.filter((item) => item.part.type === "tool-call")
  const results = indexed.filter((item) => item.part.type === "tool-result")
  if (calls.length !== 1 || results.length !== 1) return
  const call = calls[0]!, delivered = results[0]!
  if (call.message.role !== "assistant" || !call.message.id || delivered.message.role !== "tool" ||
      call.position >= delivered.position || call.part.type !== "tool-call" || delivered.part.type !== "tool-result" ||
      call.part.name !== name || delivered.part.name !== name ||
      (call.part.providerExecuted !== undefined && call.part.providerExecuted !== false) ||
      (delivered.part.providerExecuted !== undefined && delivered.part.providerExecuted !== false)) return
  return { callID: id, assistantMessageID: call.message.id, name, input: call.part.input, value: delivered.part.result }
}
const textOf = (value: ToolResultValue | undefined) => value?.type === "text" && typeof value.value === "string" ? value.value : undefined
function pageOf(value: ToolResultValue | undefined, pending: Pending, recovery: Recovery) {
  const raw = textOf(value)
  if (!raw || bytes(raw) > 8_000 || Buffer.from(raw, "utf8").toString("utf8") !== raw)
    throw new Error("actual recall page violates serialized UTF-8 response bound")
  const page = JSON.parse(raw) as { status?: string; source?: { reference?: string }; extent?: string; offset_unit?: string;
    offset?: number; total_chars?: number; complete?: boolean; content?: string; next_offset?: number }
  if (page.status !== "found" || page.source?.reference !== recovery.reference || page.extent !== "archived_markdown" ||
      page.offset_unit !== "utf16_code_units" || page.offset !== pending.offset || page.offset !== recovery.next ||
      !Number.isSafeInteger(page.total_chars) || page.total_chars! <= 0 || page.total_chars! > 40_000 ||
      typeof page.content !== "string" || !page.content || page.content.length > 3_500 || pending.input.limit !== 3_500 ||
      recovery.pages >= 12 || typeof page.complete !== "boolean")
    throw new Error("actual recall page identity/range mismatch")
  if (recovery.total !== undefined && recovery.total !== page.total_chars) throw new Error("actual recall extent changed")
  recovery.total = page.total_chars
  const end = recovery.next + page.content.length
  if (end > recovery.total! || (page.complete ? end !== recovery.total || page.next_offset !== undefined : end !== page.next_offset || end >= recovery.total!))
    throw new Error("actual recall continuation mismatch")
  recovery.content += page.content
  recovery.next = end
  recovery.pages++
  recovery.complete = page.complete
}
const flag = (mode: "off" | "shadow") => Effect.acquireRelease(
  Effect.sync(() => {
    const prior = { rivet: process.env.ORCHESTRA_RIVET_DECISION_CONTEXT, legacy: process.env.ORCHESTRA_FRONTIER,
      auto: process.env.ORCHESTRA_DISABLE_AUTOCOMPACT }
    delete process.env.ORCHESTRA_FRONTIER
    if (mode === "off") delete process.env.ORCHESTRA_RIVET_DECISION_CONTEXT
    else process.env.ORCHESTRA_RIVET_DECISION_CONTEXT = "shadow"
    process.env.ORCHESTRA_DISABLE_AUTOCOMPACT = "1"
    return prior
  }),
  (prior) => Effect.sync(() => {
    if (prior.rivet === undefined) delete process.env.ORCHESTRA_RIVET_DECISION_CONTEXT
    else process.env.ORCHESTRA_RIVET_DECISION_CONTEXT = prior.rivet
    if (prior.legacy === undefined) delete process.env.ORCHESTRA_FRONTIER
    else process.env.ORCHESTRA_FRONTIER = prior.legacy
    if (prior.auto === undefined) delete process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
    else process.env.ORCHESTRA_DISABLE_AUTOCOMPACT = prior.auto
  }),
)

function behavior(input: { readonly directory: string; readonly sessionID: SessionV2.ID; readonly mode: "off" | "shadow";
  readonly continuity: boolean; readonly full: boolean; readonly interruptAfterRead?: boolean; readonly denyAfterRead?: boolean }) {
  const acquired: Acquired[] = [], targets: Recovery[] = [], rows: Row[] = [], spans: Tracer.Span[] = []
  const observed: Observed[] = []
  const requests: LLMRequest[] = [], physicalBodies: string[] = [], masks = new Map<string, string>()
  let pending: Pending | undefined, revoked = false, denied = false, verdict: string | undefined
  let runtimePolicy: { readonly sessions: SessionV2.Interface; readonly permissions: PermissionV2.Interface; readonly db: Database.Interface["db"] } | undefined
  let policyWitness: { before: "allow" | "deny" | "ask"; after: "allow" | "deny" | "ask"; priorAfter: "allow" | "deny" | "ask"; durable: boolean; ruleReadback: boolean } | undefined
  const stopGate = Deferred.makeUnsafe<void>()
  let stopped = false
  const tracer = Tracer.make({ span: (options) => {
    const span = new Tracer.NativeSpan(options)
    if (span.name === "SessionRunner.runTurn") spans.push(span)
    return span
  } })
  const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("fixture client cannot dispatch"), generate: () => Effect.die("no auxiliary inference"),
    stream: (request) => Stream.unwrap(Effect.gen(function* () {
      const serialized = yield* bounded(request)
      requests.push(request); physicalBodies.push(serialized.text)
      if (requests.length > 45) {
        console.log(JSON.stringify({ proof: "continuity-native-pressure-budget-diagnostic", observed: rows,
          actualAcquiredResultBytes: acquired.map((item) => bytes(item.text)) }))
        return yield* Effect.die("bounded scripted policy exhausted")
      }
      if (pending) {
        const delivered = result(request, pending.id, pending.name)
        if (!delivered || !isDeepStrictEqual(delivered.input, pending.input) || observed.some((item) => item.callID === pending!.id))
          return yield* Effect.die("no unique actual settled tool call/result/input on following wire")
        const binding: NativeBinding = { callID: delivered.callID, assistantMessageID: delivered.assistantMessageID, name: delivered.name, input: delivered.input }
        if (pending.category === "read") {
          const text = textOf(delivered.value)
          if (!text || !pending.file) return yield* Effect.die("native full read was not a text result")
          acquired.push({ ...binding, file: pending.file, text, sha256: sha(text) })
        } else if (pending.category === "recall") {
          const recovery = targets.find((item) => item.reference === pending!.reference)
          if (!recovery) return yield* Effect.die("recall used an unobserved reference")
          pageOf(delivered.value, pending, recovery)
        } else if (pending.category === "revoked-read") {
          denied = delivered.value.type === "error"
          if (!denied) {
            console.log(JSON.stringify({ proof: "continuity-native-live-revoke-failure", policyWitness, deliveredType: delivered.value.type }))
            return yield* Effect.die("revoked native read unexpectedly succeeded despite confirmed policy observation")
          }
        } else if (delivered.value.type === "error") return yield* Effect.die("actual navigator refused")
        observed.push({ ...binding, category: pending.category, outcome: delivered.value.type === "error" ? "failed" : "succeeded" })
        pending = undefined
      }
      // Reference comes only from an actual native tool-role stub on this request.
      let visibleReads = 0, maskedReads = 0
      for (const original of acquired) {
        const matched = result(request, original.callID, "read")
        const actual = matched?.assistantMessageID === original.assistantMessageID && isDeepStrictEqual(matched.input, original.input)
          ? textOf(matched.value) : undefined
        if (actual === original.text) { visibleReads++; continue }
        const stub = actual && /^\[masked tool result: read .*scrubbed archive: context_recall \{"reference":"([a-f0-9]{64})"\}; stored: context_recall \{"message_id":"([^"]+)","part_id":"([^"]+)"\}\]$/.exec(actual)
        const reference = stub && stub[2] === original.assistantMessageID && stub[3] === original.callID ? stub[1] : undefined
        if (!reference) continue
        const prior = masks.get(original.callID)
        if (prior && prior !== reference) return yield* Effect.die("CCP mask reference changed")
        masks.set(original.callID, reference); maskedReads++
      }
      const offered = new Set(request.tools.map((tool) => tool.name))
      const actual = { bytes: serialized.bytes, sha256: serialized.sha256,
        normalizedBytes: bytes(JSON.stringify(LLMRequest.input(request))), estimatedContext: estimate({ system: request.system, messages: request.messages, tools: request.tools }),
        visibleReads, maskedReads, offeredRead: offered.has("read"), offeredRecall: offered.has("context_recall"),
        acquiredOutputs: acquired.length, acquiredBytes: acquired.reduce((n, read) => n + bytes(read.text), 0), observedMaskRefs: masks.size }
      const row = (category: Row["category"]) => rows.push({ category, ...actual })
      const capacity = Math.min(model.route.defaults.limits!.input!, model.route.defaults.limits!.context! - model.route.defaults.limits!.output!)
      const pressureDiagnostic = () => console.log(JSON.stringify({ proof: "continuity-native-pressure-diagnostic",
        fixedContext: ContinuityStrategy.hardLimit(model), configuredCapacity: capacity, observed: rows, current: actual,
        actualAcquiredResultBytes: acquired.map((item) => bytes(item.text)) }))
      // A fake provider does not qualify an over-window real model. Refuse
      // scripted progress above this fixture's explicit advisory input bound.
      if (input.full && actual.estimatedContext > capacity) {
        pressureDiagnostic()
        return yield* Effect.die("fixture actual estimated request exceeds configured input capacity")
      }
      const choose = (category: Pending["category"], name: string, args: Readonly<Record<string, unknown>>, binding: Partial<Pending> = {}) => {
        if (!offered.has(name)) throw new Error("script attempted a tool not on the actual request")
        const id = "fixture-call-" + requests.length
        pending = { ...binding, id, name, category, input: args }
        row(category)
        return Stream.fromIterable<LLMEvent>(callEvents(id, name, args))
      }
      const navigate = (tool: string) => choose("navigation", "discover_tools", { path: tool })
      if (!input.full) { row("finish"); verdict = "no-op"; return Stream.fromIterable<LLMEvent>(finishEvents(verdict)) }
      if (input.interruptAfterRead && stopped) {
        row("finish"); verdict = "new input after interruption; no replay"; return Stream.fromIterable<LLMEvent>(finishEvents(verdict))
      }
      if (input.interruptAfterRead && acquired.length === 1) {
        row("interrupted-stream")
        // The actual previous native read has settled and its result reached
        // this real provider wire. Stop this *new*, incomplete stream only.
        return Stream.concat(Stream.fromIterable<LLMEvent>([
          LLMEvent.stepStart({ index: 0 }), LLMEvent.textStart({ id: "partial" }), LLMEvent.textDelta({ id: "partial", text: "Partial fixture answer" }),
        ]), Stream.concat(Stream.fromEffect(Deferred.succeed(stopGate, undefined)).pipe(Stream.drain), Stream.never))
      }

      if (input.denyAfterRead) {
        // Separate low-pressure genuine owner-revoke case. R5 demonstrated
        // that re-opening read after both archived outputs have been recalled
        // restores the originals and exceeds the fixture's model input cap.
        if (!acquired.length) {
          if (!offered.has("read")) return navigate("read")
          return choose("read", "read", { path: sources[0]!.name }, { file: sources[0]!.name })
        }
        if (!revoked) {
          if (!offered.has("read")) return navigate("read")
          if (!runtimePolicy) return yield* Effect.die("native owner policy services missing")
          const { sessions, permissions, db } = runtimePolicy
          // The R6 scoped agent transform was not durable; use the supported
          // owner Session permission API, which publishes PermissionChanged
          // and projects actual policy before the result returns.
          const evaluate = (resource: string) => permissions.evaluate({ sessionID: input.sessionID, agent: AgentV2.defaultID,
            action: "read", resources: [resource], save: [] }).pipe(Effect.orDie)
          const before = yield* evaluate("revoked-only.txt")
          const watermark = yield* EventV2.latestSequence(db, input.sessionID)
          const previous = yield* sessions.getPermission(input.sessionID).pipe(Effect.orDie)
          const rule = { permission: "read", pattern: "*", action: "deny" as const }
          const expected = [...previous, rule]
          yield* sessions.setPermission({ sessionID: input.sessionID, permission: expected }).pipe(Effect.orDie)
          const readback = yield* sessions.getPermission(input.sessionID).pipe(Effect.orDie)
          const history = yield* sessions.history({ sessionID: input.sessionID, after: watermark, limit: 8 }).pipe(Effect.orDie)
          const exactEvents = history.events.filter((event) => event.type === SessionEvent.PermissionChanged.type &&
            event.data.sessionID === input.sessionID && isDeepStrictEqual(event.data.permission, expected))
          policyWitness = { before, after: yield* evaluate("revoked-only.txt"), priorAfter: yield* evaluate(sources[0]!.name),
            durable: !history.hasMore && exactEvents.length === 1, ruleReadback: isDeepStrictEqual(readback, expected) }
          if (policyWitness.before !== "allow" || policyWitness.after !== "deny" || policyWitness.priorAfter !== "deny" ||
              !policyWitness.durable || !policyWitness.ruleReadback) {
            console.log(JSON.stringify({ proof: "continuity-native-live-revoke-policy-not-established", policyWitness }))
            return yield* Effect.die("actual owner revocation was not durably established; no test call issued")
          }
          // Only the confirmed actual denied policy is tested. Never publish
          // or imply an unauthorized successful read is a passing result.
          revoked = true
          return choose("revoked-read", "read", { path: "revoked-only.txt" })
        }
        if (!denied || offered.has("read")) return yield* Effect.die("actual revoke did not deny and remove native read")
        row("finish"); verdict = "revoked native read refused"; return Stream.fromIterable<LLMEvent>(finishEvents(verdict))
      }

      if (!targets.length) {
        const available = acquired.flatMap((original) => {
          const reference = masks.get(original.callID)
          return reference ? [{ original, reference }] : []
        })
        const clean = available.find(({ original }) => !original.text.includes(fakeSecret))
        const scrub = available.find(({ original }) => original.text.includes(fakeSecret))
        if (clean && scrub && clean.reference !== scrub.reference) {
          // R4 actual pressure first yielded both controls after six reads.
          // The predeclared maximum remains ten; stop on observed references,
          // rather than navigating back and forcing unsupported unmasked input.
          for (const target of [clean, scrub]) targets.push({ ...target, content: "", pages: 0, next: 0, complete: false })
        } else {
          // Existing CCP only masks when recall is actually materialized.
          if (!offered.has("context_recall") && (acquired.length >= sources.length ||
              acquired.length >= 5 && actual.estimatedContext >= ContinuityStrategy.hardLimit(model)))
            return navigate("context_recall")
          if (acquired.length >= sources.length) {
            pressureDiagnostic()
            return yield* Effect.die("bounded ordered corpus did not expose both genuine CCP mask references")
          }
          if (!offered.has("read")) return navigate("read")
          const file = sources[acquired.length]!.name // actual user task lists this ordered corpus
          return choose("read", "read", { path: file }, { file })
        }
      }
      const next = targets.find((item) => !item.complete)
      if (next) {
        if (!offered.has("context_recall")) return navigate("context_recall")
        return choose("recall", "context_recall", { reference: next.reference, offset: next.next, limit: 3_500 },
          { reference: next.reference, offset: next.next })
      }

      // End on complete, actually observed archive pages. No read-schema
      // reopen here: R5's combined path exceeded the honest capacity guard.
      const exactArchiveRefs = targets.every((item) => item.complete && sha(item.content) === item.reference && item.pages > 1)
      verdict = exactArchiveRefs ? "verified archived pages" : "hold: archive evidence incomplete"
      row("finish")
      return Stream.fromIterable<LLMEvent>(finishEvents(verdict))
    })),
  }))
  const config = Layer.succeed(Config.Service, Config.Service.of({
    entries: () => Effect.succeed([new Config.Document({ type: "document", info: Schema.decodeUnknownSync(Config.Info)({
      continuity: { enabled: input.continuity }, compaction: { auto: false }, tool_output: { lean: { enabled: false } },
    }) })]),
  }))
  const unrelated = Tool.make({ description: "Unrelated inert fixture schema", input: Schema.Struct({}), output: Schema.Struct({}),
    execute: () => Effect.die("unrelated tool must not run") })
  const layer = Harness.layer({
    client, models: SessionRunnerModel.layerWith(() => Effect.succeed(model)),
    echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register(Object.fromEntries(dummy.map((name) => [name, unrelated]))))),
    systemContext: Harness.systemContextLayer,
    skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
    realPermissions: true, config, directory: input.directory,
    nodes: [ReadTool.node, ContinuityTools.toolsNode, SessionCompaction.node],
    replacements: [[SessionCompaction.node, ContinuityStrategy.node]],
  })
  return Effect.gen(function* () {
    yield* flag(input.mode)
    const database = yield* Database.Service
    if (database.filename !== ":memory:" || !process.env.XDG_DATA_HOME || !Global.Path.data.startsWith(process.env.XDG_DATA_HOME + path.sep))
      return yield* Effect.die("isolated continuity fixture required")
    yield* Harness.setupAt(input.directory)
    yield* Harness.insertSession(input.sessionID, input.directory)
    const agents = yield* AgentV2.Service
    yield* agents.transform((draft) => {
      draft.update(AgentV2.defaultID, (agent) => {
        agent.native = true; agent.mode = "primary"; agent.system = AgentPrompt.maestro; agent.steps = 48
        agent.permissions = [{ action: "*", resource: "*", effect: "deny" }, ...["read", "context_recall", "discover_tools", ...dummy]
          .map((action) => ({ action, resource: "*", effect: "allow" as const }))]
      })
      draft.default(AgentV2.defaultID)
    })
    const compaction = yield* SessionCompaction.Service
    expect(typeof compaction.maskedResult === "function").toBe(input.continuity)
    const sessions = yield* SessionV2.Service
    const permissions = yield* PermissionV2.Service
    runtimePolicy = { sessions, permissions, db: database.db }
    yield* sessions.prompt({ sessionID: input.sessionID, id: SessionMessage.ID.make("msg_frontier_native_behavior"),
      prompt: Prompt.make({ text: input.interruptAfterRead ? "Read sample-0.txt exactly once using read, then answer; do not edit." :
        input.denyAfterRead ? revokePrompt : input.full ? prompt : noOp }),
      delivery: "queue", resume: false })
    if (input.interruptAfterRead) {
      yield* Effect.addFinalizer(() => sessions.interrupt(input.sessionID))
      const running = yield* sessions.resume(input.sessionID).pipe(Effect.withTracer(tracer), Effect.exit, Effect.forkChild)
      yield* Deferred.await(stopGate).pipe(Effect.timeout("25 seconds"))
      const before = requests.length
      expect((yield* sessions.active).has(input.sessionID)).toBe(true)
      yield* sessions.interrupt(input.sessionID)
      const exit = yield* Fiber.join(running)
      expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true)
      expect((yield* sessions.active).has(input.sessionID)).toBe(false)
      expect(requests.length).toBe(before)
      stopped = true
      // Explicit new user input, not an automatic replay/recovery wake.
      yield* sessions.prompt({ sessionID: input.sessionID, id: SessionMessage.ID.make("msg_frontier_after_stop"),
        prompt: Prompt.make({ text: "New task: report that the previous turn was stopped. No reads." }), delivery: "queue", resume: false })
      yield* sessions.resume(input.sessionID).pipe(Effect.withTracer(tracer))
      expect(requests.length).toBe(before + 1)
    } else {
      const runner = yield* SessionRunner.Service
      yield* runner.run({ sessionID: input.sessionID, force: true }).pipe(Effect.withTracer(tracer))
    }
    const journal = yield* Harness.runtimeJournal(input.sessionID)
    // All requested native calls (including every page and the denial) must
    // have an actual observed wire identity and exactly one matching journal
    // row for this Session. No aggregate count substitutes for identity.
    if (pending || observed.length !== journal.length || rows.filter((item) => item.category !== "finish" && item.category !== "interrupted-stream").length !== observed.length)
      return yield* Effect.die("fixture call/journal denominator mismatch")
    for (const item of observed) {
      const exact = journal.filter((row) => row.call_id === item.callID)
      if (exact.length !== 1 || exact[0]!.session_id !== input.sessionID || exact[0]!.assistant_message_id !== item.assistantMessageID ||
          exact[0]!.phase !== "settled" || exact[0]!.name !== item.name || exact[0]!.executor !== "orchestra" || exact[0]!.source !== "runtime" || exact[0]!.outcome !== item.outcome)
        return yield* Effect.die("actual wire/journal call identity mismatch")
    }
    const messages = yield* sessions.context(input.sessionID)
    expect(yield* permissions.forSession(input.sessionID)).toEqual([])
    if (input.denyAfterRead) {
      const current = yield* sessions.getPermission(input.sessionID)
      expect(current.at(-1)).toEqual({ permission: "read", pattern: "*", action: "deny" })
      expect(yield* permissions.evaluate({ sessionID: input.sessionID, agent: AgentV2.defaultID, action: "read", resources: ["revoked-only.txt"] })).toBe("deny")
    }
    const retained = yield* ContinuityArchive.list(input.sessionID)
    const storedEvents = input.full && input.continuity ? yield* sessions.history({ sessionID: input.sessionID, limit: 1_024 }) : undefined
    if (storedEvents) expect(storedEvents.hasMore).toBe(false)
    const compactionEvents = storedEvents?.events.filter((event) => event.type.startsWith("session.next.compaction.")) ?? []
    const membership = acquired.filter((item) => compaction.maskedResult?.(input.sessionID, item.callID) === true).length
    return { rows, requests, physicalBodies, spans, acquired, targets, observed, journal, messages, retained, membership, verdict, denied, policyWitness, compactionEvents }
  // The coordinator owns a FiberSet runtime captured *during* layer build.
  // Install the real tracer around both construction and execution, not just
  // the caller awaiting a background coordinator-owned fiber.
  }).pipe(Effect.provide(layer), Effect.scoped, Effect.withTracer(tracer))
}
const run = <A, E>(effect: Effect.Effect<A, E, never>) => Effect.runPromise(effect)
const tempRepo = Effect.acquireRelease(Effect.promise(() => tmpdir()), (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()))
const newSession = () => SessionV2.ID.make("ses_frontier_read_" + randomUUID().replaceAll("-", ""))
const attributes = (spans: readonly Tracer.Span[]) => spans.map((span) => ({
  issued: span.attributes.get("orchestra.frontier.issued"), original: span.attributes.get("orchestra.frontier.original_visible"),
  masked: span.attributes.get("orchestra.frontier.known_masked"), denied: span.attributes.get("orchestra.frontier.access_unavailable"),
}))

test("actual native read → Continuity threshold mask → real paginated recall within configured capacity", () => run(Effect.gen(function* () {
  const repo = yield* tempRepo
  yield* Effect.promise(async () => {
    const git = Bun.spawn(["git", "init", "--quiet", repo.path], { stdout: "ignore", stderr: "ignore" })
    if (await git.exited !== 0) throw new Error("synthetic git initialization failed")
    await Promise.all(sources.map((source) => fs.writeFile(path.join(repo.path, source.name), source.body)))
  })
  const id = newSession()
  const outcome = yield* behavior({ directory: repo.path, sessionID: id, mode: "shadow", continuity: true, full: true })
  expect(outcome.verdict).toBe("verified archived pages")
  // Full-envelope archive pressure is not a typed or legacy memory pass.
  expect(outcome.compactionEvents).toEqual([])
  expect(outcome.requests.every((request) => request.system.every((part) => !part.text.startsWith(WORKING_MEMORY_PRODUCER_PROMPT)))).toBe(true)
  expect(outcome.acquired.length).toBeGreaterThanOrEqual(6)
  expect(outcome.acquired.length).toBeLessThanOrEqual(sources.length)
  expect(outcome.acquired.map((item) => item.file)).toEqual(sources.slice(0, outcome.acquired.length).map((item) => item.name))
  expect(outcome.targets.length).toBe(2)
  expect(outcome.membership).toBeGreaterThanOrEqual(2)
  expect(outcome.rows.some((row) => row.maskedReads >= 2)).toBe(true)
  expect(outcome.rows.some((row) => row.visibleReads > 0)).toBe(true)
  // Pressure qualification uses the actual prior acquired text at each
  // observed stub position, not simulated provider usage. This reconstructed
  // estimate is explicitly counterfactual, never charged usage or wire bytes.
  const pressure = outcome.requests.map((request, index) => {
    const messages = request.messages.map((message) => ({ ...message, content: message.content.map((part) => {
      if (message.role !== "tool" || part.type !== "tool-result" || part.name !== "read" || !textOf(part.result)?.startsWith("[masked tool result:")) return part
      const original = outcome.acquired.find((item) => item.callID === part.id)
      return original ? { ...part, result: { type: "text", value: original.text } } : part
    }) }))
    return { actual: outcome.rows[index]!.estimatedContext, unmaskedEstimate: estimate({ system: request.system, messages, tools: request.tools }) }
  })
  expect(pressure.some((row) => row.unmaskedEstimate > ContinuityStrategy.hardLimit(model) && row.unmaskedEstimate > row.actual)).toBe(true)
  expect(outcome.rows.filter((row) => row.category === "read")).toHaveLength(outcome.acquired.length)
  expect(outcome.journal.filter((tool) => tool.name === "read" && tool.executor === "orchestra" && tool.source === "runtime" && tool.outcome === "succeeded")).toHaveLength(outcome.acquired.length)
  expect(outcome.journal.filter((tool) => tool.name === "read" && tool.outcome === "failed")).toHaveLength(0)
  expect(outcome.rows.some((row) => row.category === "revoked-read")).toBe(false)
  expect(outcome.journal.filter((tool) => tool.name === "context_recall" && tool.source === "runtime" && tool.outcome === "succeeded").length)
    .toBe(outcome.targets.reduce((n, item) => n + item.pages, 0))
  // Independent source oracle: the actual provider-visible native result
  // carries the complete acquired UTF-8 file, with its genuine renderer.
  for (const source of sources.slice(0, outcome.acquired.length)) {
    const found = outcome.acquired.find((item) => item.file === source.name)!
    expect(isDeepStrictEqual(found.input, { path: source.name })).toBe(true)
    // Documented native full-file renderer prepends at most this one Baseline
    // header. Remove only that exact shape, never arbitrary leading text.
    const body = found.text.replace(/^Baseline file: readbase_[a-f0-9]{32}\n/, "")
    expect(Buffer.from(body, "utf8").equals(Buffer.from(source.body, "utf8"))).toBe(true)
    expect(bytes(body)).toBe(bytes(source.body))
    expect(sha(body)).toBe(sha(source.body))
    expect(found.sha256).toBe(sha(found.text))
  }
  for (const target of outcome.targets) {
    expect(target.complete && target.pages > 1).toBe(true)
    expect(sha(target.content)).toBe(target.reference)
    const retained = outcome.retained.find((item) => item.id === target.reference)
    expect(retained?.bytes).toBe(bytes(target.content))
    expect(retained?.first).toBe(target.original.assistantMessageID)
    expect(retained?.last).toBe(target.original.assistantMessageID)
    const scrubbed = target.original.text.includes(fakeSecret)
    const expected = scrubbed ? target.original.text.replaceAll(fakeSecret, "[REDACTED]") : target.original.text
    // Independent one-chunk fixture serialization oracle for the documented
    // archive: no backticks in fixture inputs/bodies, so inner fences are
    // exactly three, and the outer Markdown fence is exactly four.
    const callID = target.original.callID, assistant = target.original.assistantMessageID
    expect(expected.includes(String.fromCharCode(96))).toBe(false)
    const fence = String.fromCharCode(96).repeat(3)
    const payload = [
      "## assistant message " + assistant, "Session: " + id, '### Tool "read" — ' + callID,
      "Call: " + JSON.stringify(callID) + "; status: completed",
      "Input:\n" + fence + "json\n" + JSON.stringify(target.original.input, null, 2) + "\n" + fence,
      "Captured output:\n" + fence + "text\n" + expected + "\n" + fence,
    ].join("\n\n")
    const outer = fence + String.fromCharCode(96)
    const expectedMarkdown = [
      "# assistant message " + assistant + " (continuation 1/1)", "", "Session: " + id,
      "First source: " + assistant, "Last source: " + assistant, "Role: assistant", "Continuation: 1/1",
      "Payload bytes: " + bytes(payload), "", outer + "markdown\n" + payload + "\n" + outer, "",
    ].join("\n")
    expect(target.content === expectedMarkdown).toBe(true)
    expect(sha(expectedMarkdown)).toBe(target.reference)
    expect(target.total).toBe(expectedMarkdown.length)
    if (scrubbed) { expect(target.content.includes(fakeSecret)).toBe(false); expect(target.content.includes("[REDACTED]")).toBe(true) }
  }
  const capacity = Math.min(model.route.defaults.limits!.input!, model.route.defaults.limits!.context! - model.route.defaults.limits!.output!)
  expect(outcome.rows.every((row) => row.estimatedContext <= capacity)).toBe(true)
  expect(outcome.requests.every((request) => request.system.every((part) => !part.text.startsWith("Rivet: records")))).toBe(true)
  const traces = attributes(outcome.spans)
  expect(traces.some((row) => typeof row.original === "number" && row.original > 0)).toBe(true)
  expect(traces.some((row) => typeof row.masked === "number" && row.masked > 0)).toBe(true)
  expect(outcome.messages.some((message) => message.type === "assistant" && message.content.some((part) =>
    part.type === "text" && part.text === outcome.verdict))).toBe(true)
  // Actual serialized envelopes were captured in memory. Only synthetic
  // scalar counts and digests enter CI logs; no private contents or references.
  console.log(JSON.stringify({ proof: "continuity-native-read-behavior-v1", scripted: true, providerBilling: "unavailable",
    scriptedOutcome: outcome.verdict, archiveVerification: "exact observed pages and independent scrubbed archive hash",
    profile: "bounded pressure and archive recall only; R4 failed ten-file traversal; R5 combined revoke reopened read at estimate 31573 > 30000; separate revoke below",
    availableFiles: sources.length, actualOrderedReadCount: outcome.acquired.length,
    configuredCapacityEstimate: capacity, totalRequests: outcome.rows.length, totalWireBytes: outcome.rows.reduce((n, row) => n + row.bytes, 0),
    knownMasks: outcome.membership, hardLimit: ContinuityStrategy.hardLimit(model), actualAndCounterfactualEstimates: pressure, recalls: outcome.targets.map((item) => ({ pages: item.pages, bytes: bytes(item.content), syntheticArchiveSHA256: sha(item.content) })),
    rows: outcome.rows, traces }))
}).pipe(Effect.scoped)), 120_000)

test("actual low-pressure same-input native read then live owner revoke denies distinct read and retires residency", () => run(Effect.gen(function* () {
  const repo = yield* tempRepo
  yield* Effect.promise(async () => {
    await fs.writeFile(path.join(repo.path, sources[0]!.name), sources[0]!.body)
    await fs.writeFile(path.join(repo.path, "revoked-only.txt"), deniedBody)
  })
  const outcome = yield* behavior({ directory: repo.path, sessionID: newSession(), mode: "shadow", continuity: true, full: true, denyAfterRead: true })
  expect(outcome.verdict).toBe("revoked native read refused")
  expect(outcome.policyWitness).toEqual({ before: "allow", after: "deny", priorAfter: "deny", durable: true, ruleReadback: true })
  expect(outcome.denied).toBe(true)
  expect(outcome.acquired.length).toBe(1)
  expect(outcome.targets.length).toBe(0)
  expect(outcome.membership).toBe(0)
  expect(outcome.rows.filter((row) => row.category === "read").length).toBe(1)
  expect(outcome.rows.filter((row) => row.category === "revoked-read").length).toBe(1)
  expect(outcome.journal.filter((row) => row.name === "read" && row.executor === "orchestra" && row.source === "runtime" && row.outcome === "succeeded").length).toBe(1)
  expect(outcome.journal.filter((row) => row.name === "read" && row.executor === "orchestra" && row.source === "runtime" && row.outcome === "failed").length).toBe(1)
  const prior = outcome.acquired[0]!, body = prior.text.replace(/^Baseline file: readbase_[a-f0-9]{32}\n/, "")
  expect(Buffer.from(body).equals(Buffer.from(sources[0]!.body))).toBe(true)
  expect(sha(body)).toBe(sha(sources[0]!.body))
  const revokeIndex = outcome.rows.findIndex((row) => row.category === "revoked-read")
  expect(revokeIndex >= 0).toBe(true)
  const priorWire = result(outcome.requests[revokeIndex]!, prior.callID, "read")
  expect(priorWire?.assistantMessageID).toBe(prior.assistantMessageID)
  expect(textOf(priorWire?.value) === prior.text).toBe(true)
  expect(outcome.physicalBodies.every((wire) => !wire.includes(deniedBody.trim()))).toBe(true)
  expect(outcome.rows.at(-1)?.offeredRead).toBe(false)
  const traces = attributes(outcome.spans)
  // Low pressure causes no restart: align span order and actual request order.
  expect(traces.length).toBe(outcome.requests.length)
  expect(traces[revokeIndex]).toMatchObject({ issued: 1, original: 1, masked: 0 })
  expect(traces.at(-1)).toMatchObject({ original: 0, masked: 0 })
  expect(Number(traces.at(-1)?.denied ?? 0)).toBeGreaterThan(0)
  expect(outcome.rows.every((row) => row.estimatedContext <= 30_000)).toBe(true)
  expect(outcome.messages.some((message) => message.type === "assistant" && message.content.some((part) =>
    part.type === "text" && part.text === outcome.verdict))).toBe(true)
  console.log(JSON.stringify({ proof: "continuity-native-read-live-revoke-low-pressure", scripted: true, providerBilling: "unavailable",
    scriptedOutcome: outcome.verdict, policyWitness: outcome.policyWitness,
    profile: "durable Session owner permission change; R6 scoped provider-stream agent mutation did not establish a lasting denial",
    actualNativeReads: 1, deniedNativeReads: 1, requests: outcome.rows.length,
    totalWireBytes: outcome.rows.reduce((sum, row) => sum + row.bytes, 0), rows: outcome.rows, traces }))
}).pipe(Effect.scoped)), 60_000)

test("actual Continuity enabled shadow and disabled capability preserve exact off no-op wire", () => run(Effect.gen(function* () {
  const repo = yield* tempRepo
  const sessionID = newSession()
  const baseline = yield* behavior({ directory: repo.path, sessionID, mode: "off", continuity: true, full: false })
  const shadow = yield* behavior({ directory: repo.path, sessionID, mode: "shadow", continuity: true, full: false })
  const disabled = yield* behavior({ directory: repo.path, sessionID, mode: "shadow", continuity: false, full: false })
  expect([baseline.rows.length, shadow.rows.length, disabled.rows.length]).toEqual([1, 1, 1])
  expect(shadow.physicalBodies[0] === baseline.physicalBodies[0]).toBe(true)
  expect(disabled.physicalBodies[0] === baseline.physicalBodies[0]).toBe(true)
  expect(attributes(baseline.spans).every((row) => row.issued === undefined)).toBe(true)
  expect(attributes(disabled.spans).every((row) => row.issued === undefined)).toBe(true)
  expect(attributes(shadow.spans).some((row) => row.issued === 0)).toBe(true)
  expect([baseline.journal.length, shadow.journal.length, disabled.journal.length]).toEqual([0, 0, 0])
  console.log(JSON.stringify({ proof: "continuity-native-read-noop-parity", requests: 1, bodyBytes: baseline.rows[0]!.bytes,
    bodySHA256: baseline.rows[0]!.sha256, exactWire: true }))
}).pipe(Effect.scoped)), 60_000)

test("actual native read then Sessions interrupt stops the provider stream; explicit new input never replays the old read", () => run(Effect.gen(function* () {
  const repo = yield* tempRepo
  yield* Effect.promise(() => fs.writeFile(path.join(repo.path, sources[0]!.name), sources[0]!.body))
  const outcome = yield* behavior({ directory: repo.path, sessionID: newSession(), mode: "shadow", continuity: true, full: true, interruptAfterRead: true })
  expect(outcome.acquired.length).toBe(1)
  expect(outcome.journal.filter((row) => row.name === "read" && row.executor === "orchestra" && row.outcome === "succeeded" && row.source === "runtime").length).toBe(1)
  expect(outcome.journal.filter((row) => row.name === "read").length).toBe(1)
  expect(outcome.rows.map((row) => row.category)).toContain("interrupted-stream")
  expect(outcome.rows.at(-1)?.category).toBe("finish")
  expect(outcome.messages.some((message) => message.type === "assistant" && message.error?.message === SessionRunner.INTERRUPTED_TURN)).toBe(true)
  expect(outcome.verdict).toBe("new input after interruption; no replay")
  const original = outcome.acquired[0]!
  const interruptedIndex = outcome.rows.findIndex((row) => row.category === "interrupted-stream")
  expect(interruptedIndex >= 0).toBe(true)
  const priorWire = result(outcome.requests[interruptedIndex]!, original.callID, "read")
  expect(priorWire?.assistantMessageID).toBe(original.assistantMessageID)
  expect(textOf(priorWire?.value) === original.text).toBe(true)
  const body = original.text.replace(/^Baseline file: readbase_[a-f0-9]{32}\n/, "")
  expect(Buffer.from(body).equals(Buffer.from(sources[0]!.body))).toBe(true)
  expect(sha(body)).toBe(sha(sources[0]!.body))
  const traces = attributes(outcome.spans)
  // A new-input volatile receipt observation is qualified only if the real
  // coordinator tracer is available; prior native bytes/journal were verified
  // independently above, not inferred from a helpful summary or missing span.
  // This controlled interruption has no context transition. R4 proved the
  // coordinator tracer is present, and each actual provider request has
  // exactly one observed turn span in sequence. Bind the two checks to the
  // real interrupted and final-new-input request indices, not arbitrary spans.
  expect(traces.length).toBe(outcome.requests.length)
  const priorOriginalObserved = typeof traces[interruptedIndex]?.original === "number" && Number(traces[interruptedIndex]?.original) > 0
  expect(priorOriginalObserved).toBe(true)
  const finalRequestIndex = outcome.requests.length - 1
  expect(finalRequestIndex).toBe(interruptedIndex + 1)
  expect(outcome.rows[finalRequestIndex]?.category).toBe("finish")
  const post = traces[finalRequestIndex]
  const traceCoverage = post?.issued === undefined ? "unavailable" : "observed"
  expect(traceCoverage).toBe("observed")
  expect(post).toMatchObject({ issued: 0, original: 0, masked: 0 })
  console.log(JSON.stringify({ proof: "continuity-native-read-interrupt", requests: outcome.rows.length, nativeReads: 1,
    noReplay: true, scriptedOutcome: outcome.verdict, priorOriginalObserved, newInputResidencyCoverage: traceCoverage,
    rows: outcome.rows, traces }))
}).pipe(Effect.scoped)), 60_000)
