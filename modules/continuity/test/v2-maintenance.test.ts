import { describe, expect, test } from "bun:test"
import { LLM, LLMClient, LLMEvent, Message, Model, SystemPart, type LLMRequest } from "@orchestra/llm"
import { Auth } from "@orchestra/llm/route"
import { OpenAIResponses } from "@orchestra/llm/protocols"
import { Context, DateTime, Deferred, Effect, Fiber, Layer, Schema, Scope, Stream } from "effect"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { AgentV2 } from "@orchestra/core/agent"
import { AgentPrompt } from "@orchestra/core/agent/prompt"
import { Config } from "@orchestra/core/config"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { ModelV2 } from "@orchestra/core/model"
import { PermissionSaved, PermissionV2 } from "@orchestra/core/permission"
import { Policy } from "@orchestra/core/policy"
import { RelativePath } from "@orchestra/core/schema"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionCompaction, SessionEvent, SessionHistory, SessionMessage, SessionV2, SessionWorkingMemoryHost as Host } from "@orchestra/core/session"
import { SessionRecovery } from "@orchestra/core/session/recovery"
import { SessionRunner } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SessionContextEpochTable } from "@orchestra/core/session/sql"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { Harness } from "@orchestra/core/test/session-runner-harness"
import { ContinuityStrategy } from "../src/v2/strategy"
import { ContinuityTools } from "../src/v2/tools"
import { WORKING_MEMORY_PRODUCER_PROMPT, PRODUCER_CORRECTION_REASONS, workingMemoryCorrectionPrompt } from "../src/v2/working-memory/producer-prompt"
import { config, model } from "./fixture"
import { prepareNativeWorkingMemory } from "../src/v2/working-memory/native-adapter"
import { NATIVE_CAPS } from "../src/v2/working-memory/native-projection"

const sessionID = Harness.sessionID
const target = model(100_000, 8_000)
const stamp = DateTime.makeUnsafe(1)
const rule = "Always preserve the original diagnostic."
const covered = "SOURCE_DIAGNOSTIC_LITERAL_NOT_IN_MEMORY"
const tail = "Recent raw work " + "tail ".repeat(300)
const startedType = "session.next.compaction.started.1"
const failedType = "session.next.compaction.failed.1"
const endedType = "session.next.compaction.ended.2"
const ordinary = (text = "Next completed work", input = 1): LLMEvent[] => [
  LLMEvent.stepStart({ index: 0 }), LLMEvent.textStart({ id: "answer" }),
  LLMEvent.textDelta({ id: "answer", text }), LLMEvent.textEnd({ id: "answer" }),
  LLMEvent.stepFinish({ index: 0, reason: "stop", usage: { nonCachedInputTokens: input,
    cacheReadInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 1 } }),
  LLMEvent.finish({ reason: "stop" }),
]
const reply = (text: string) => Harness.fragmentFixture("text", "working-memory-reply", [text]).completeEvents
type Carrier = { format: string; owner: { inputID: string; outsideCut: boolean }; boundary: { messageID: string; seq: number; src: string[] };
  prior: null | { items: unknown[] }; sources: Array<{ alias?: string; text?: string }>; inventory: unknown[] }
function carrier(request: LLMRequest): Carrier {
  expect(request.system).toHaveLength(1)
  expect(request.messages).toHaveLength(1)
  expect(request.messages[0].role).toBe("user")
  expect(request.messages[0].content).toHaveLength(1)
  expect(request.tools).toEqual([])
  expect(request.generation?.maxTokens).toBe(4096)
  expect(Buffer.byteLength(JSON.stringify({ system: request.system, messages: request.messages, tools: request.tools }), "utf8"))
    .toBeLessThanOrEqual(Math.min(request.model.route.defaults.limits!.context! - 4096,
      request.model.route.defaults.limits?.input ?? Infinity))
  const part = request.messages[0].content[0]
  if (part.type !== "text") throw new Error("Producer carrier not a single JSON user text")
  const parsed = JSON.parse(part.text) as Carrier
  expect(Object.keys(parsed)).toEqual(["format", "owner", "boundary", "prior", "inventory", "sources"])
  expect(parsed.format).toBe("rivet-working-memory-input/v1")
  return parsed
}
function accept(request: LLMRequest) {
  const input = carrier(request)
  const owner = input.sources.find((source) => source.text === rule)
  return reply(JSON.stringify({ now: { doing: "Record observed work", next: "Verify next step", src: [input.boundary.src[0]] },
    ops: input.prior === null && owner ? [{ op: "add", section: "rules", fields: { kind: "must",
      rule: "Preserve original diagnostic", quote: rule }, src: [owner.alias] }] : [] }))
}

type Db = Database.Interface["db"]
/** Observe actual Drizzle query execution (including fluent query builders),
 * not synthetic host results. The underlying transaction receiver is preserved. */
function observeDb(db: Db, observe: (result: unknown) => Effect.Effect<void>): Db {
  const wrap = <T extends object>(target: T): T => new Proxy(target, {
    get(original, key) {
      const method = Reflect.get(original, key, original)
      if (typeof method !== "function") return method
      if (key === "transaction") return (body: (tx: Db) => unknown, options?: unknown) =>
        Reflect.apply(method, original, [(tx: Db) => body(wrap(tx)), options])
      return (...args: unknown[]) => {
        const result: unknown = Reflect.apply(method, original, args)
        if (key === "get" || key === "all") {
          if (!Effect.isEffect(result)) throw new Error("actual SQL materialization expected")
          return result.pipe(Effect.tap(observe))
        }
        if (typeof result === "object" && result !== null &&
          ["from", "where", "all", "get", "execute"].some((name) => typeof Reflect.get(result, name) === "function"))
          return wrap(result)
        if (Effect.isEffect(result)) return result.pipe(Effect.tap(observe))
        return result
      }
    },
  })
  return wrap(db)
}

/** Pair each actual measured SQL preflight with its actual materialized
 * result. A cap refusal has no matching transfer and is not debited. */
function measureTransfers(db: Db) {
  let measured: { rows: number; bytes: number } | undefined
  const charged = { rows: 0, bytes: 0 }
  const transfers: number[] = []
  const wrapped = observeDb(db, (result) => Effect.sync(() => {
    if (Array.isArray(result)) {
      if (measured) {
        expect(result.length).toBe(measured.rows)
        charged.rows += measured.rows; charged.bytes += measured.bytes
        transfers.push(measured.rows)
        measured = undefined
      }
    } else if (result && typeof result === "object") {
      const value = result as Record<string, unknown>
      measured = typeof value.rows === "number" && typeof value.bytes === "number" ? { rows: value.rows, bytes: value.bytes } : undefined
      // The one actual native directory codec read is charged separately in Host.scope.
      if (Object.keys(value).length === 1 && typeof value.directory === "string") {
        charged.rows++; charged.bytes += Buffer.byteLength(value.directory, "utf8")
      }
    }
  }))
  return { db: wrapped, charged, transfers }
}
type Options = { readonly auto?: boolean; readonly enabled?: boolean; readonly denied?: boolean; readonly selected?: Model;
  readonly keep?: number; readonly permissionRace?: boolean; readonly observe?: boolean; readonly observeJoin?: boolean; readonly filename?: string }
function fixture(options: Options = {}) {
  const normal: LLMRequest[] = [], producers: LLMRequest[] = []
  const phases: string[] = []
  let ordinaryEvents: LLMEvent[][] = [], producerReply = accept, selected = options.selected ?? target
  let gate: Effect.Effect<void> = Effect.void, entered = Deferred.makeUnsafe<void>()
  let resolverCount = 0, resolveHook: ((count: number) => Effect.Effect<void>) | undefined
  let database: Database.Interface | undefined
  let beforePublication: { readonly effect: Effect.Effect<void>; readonly ended: number } | undefined, publicationRaces = 0
  let readRace: { readonly marker: string; readonly producers: number; readonly started: number; readonly ended: number; readonly effect: Effect.Effect<void> } | undefined
  let racedReads = 0, watchedRaw = "", watchedTransfers = 0
  let joinGate: Deferred.Deferred<void> | undefined
  const strategyNode = ContinuityStrategy.node
  if (!Layer.isLayer(strategyNode.implementation)) throw new Error("Expected actual Continuity strategy layer")
  const observedStrategy = (strategyNode.implementation as Layer.Layer<SessionCompaction.Service>).pipe(Layer.flatMap((context) => {
    const actual = Context.get(context, SessionCompaction.Service)
    const wrapped = SessionCompaction.Service.of({ ...actual, joinMaintenance: (id) => Effect.gen(function* () {
      if (id === sessionID && joinGate) yield* Deferred.succeed(joinGate, undefined)
      return actual.joinMaintenance ? yield* actual.joinMaintenance(id) : false
    }) })
    return Layer.succeedContext(Context.add(context, SessionCompaction.Service, wrapped))
  }))
  const databaseLayer = Database.layerFromPath(options.filename ?? ":memory:")
  const observedDatabase = databaseLayer.pipe(Layer.flatMap((context) => {
    const actual = Context.get(context, Database.Service)
    return Layer.succeed(Database.Service, { ...actual, db: observeDb(actual.db, (result) => Effect.gen(function* () {
      if (!readRace && !watchedRaw) return
      const raw = JSON.stringify(result)
      if (watchedRaw && raw?.includes(watchedRaw)) watchedTransfers++
      const race = readRace
      if (!race || producers.length !== race.producers || !raw?.includes(race.marker)) return
      // Query through the actual underlying DB in the SAME ambient snapshot,
      // including an uncommitted terminal during publication rechecks.
      const state = yield* actual.db.get<{ started: number; ended: number }>("select " +
        "sum(case when type='" + startedType + "' then 1 else 0 end) as started," +
        "sum(case when type='" + endedType + "' then 1 else 0 end) as ended from event where aggregate_id='" +
        sessionID + "'").pipe(Effect.orDie)
      if (state?.started !== race.started || state.ended !== race.ended) return
      readRace = undefined; racedReads++
      yield* race.effect
    })) })
  }))
  const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("fixture never dispatches external provider"), generate: () => Effect.die("unexpected auxiliary inference"),
    stream: (request) => Stream.unwrap(Effect.gen(function* () {
      if (request.system[0]?.text.startsWith(WORKING_MEMORY_PRODUCER_PROMPT)) {
        producers.push(request)
        if (database) {
          const status = yield* SessionRecovery.status(database.db, sessionID)
          phases.push(status.attempt?.phase ?? "none")
        }
        yield* Deferred.succeed(entered, undefined)
        yield* gate
        return Stream.fromIterable(producerReply(request))
      }
      normal.push(request)
      return Stream.fromIterable(ordinaryEvents.shift() ?? ordinary())
    })),
  }))
  const documents = config({ rivet: { enabled: options.enabled !== false }, compaction: {
    auto: options.auto !== false, buffer: 1_000, keep: { tokens: options.keep ?? 200 },
  }, tool_output: { lean: { enabled: false } } })
  let liveDocuments = documents
  // An actual permission evaluation, mutated only at the native write
  // boundary. No fabricated policy result or fake grant.
  const permissionNode = PermissionV2.node
  if (!Layer.isLayer(permissionNode.implementation)) throw new Error("Expected actual PermissionV2 implementation")
  const observedPermission = (permissionNode.implementation as Layer.Layer<PermissionV2.Service>).pipe(Layer.flatMap((context) => {
    const real = Context.get(context, PermissionV2.Service)
    const wrapped = PermissionV2.Service.of({ ...real, evaluate: (input) => Effect.gen(function* () {
      if (beforePublication && database?.inTransaction && (yield* database.inTransaction) && input.action === "context_recall") {
        const ended = yield* database.db.get<{ count: number }>("select count(*) as count from event where aggregate_id='" +
          sessionID + "' and type='" + endedType + "'").pipe(Effect.orDie)
        // Do not fire during the new post-proof read transaction or the
        // prepublication callback. The actual candidate event must exist.
        if (ended?.count === beforePublication.ended) {
          const mutation = beforePublication.effect
          beforePublication = undefined; publicationRaces++
          yield* mutation
        }
      }
      return yield* real.evaluate(input)
    }) })
    return Layer.succeedContext(Context.add(context, PermissionV2.Service, wrapped))
  }))
  const layer = Harness.layer({
    client, models: SessionRunnerModel.layerWith(() => Effect.gen(function* () {
      const count = ++resolverCount
      if (resolveHook) yield* resolveHook(count)
      return selected
    })),
    echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({}))),
    realPermissions: true, config: Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.sync(() => liveDocuments) })),
    systemContext: Harness.systemContextLayer,
    skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
    nodes: [PermissionSaved.node, ContinuityTools.toolsNode, ContinuityStrategy.stateNode, SessionCompaction.node, Policy.node],
    replacements: [[Database.node, options.observe ? observedDatabase : databaseLayer], [SessionCompaction.node, options.observeJoin ? { ...strategyNode, implementation: observedStrategy } : strategyNode],
      ...(options.permissionRace ? [[PermissionV2.node, { ...permissionNode, implementation: observedPermission }] as const] : [])],
  })
  const initialize = Effect.gen(function* () {
    const originalFlag = process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
    yield* Effect.addFinalizer(() => Effect.sync(() => {
      if (originalFlag === undefined) delete process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
      else process.env.ORCHESTRA_DISABLE_AUTOCOMPACT = originalFlag
    }))
    delete process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
    yield* Harness.setup
    database = yield* Database.Service
    const agents = yield* AgentV2.Service
    yield* agents.transform((draft) => {
      draft.update(AgentV2.defaultID, (agent) => {
        agent.native = true; agent.mode = "primary"; agent.system = AgentPrompt.maestro; agent.steps = 12
        agent.permissions = [{ action: "*", resource: "*", effect: "deny" },
          { action: "context_recall", resource: "*", effect: options.denied ? "deny" : "allow" },
          { action: "context_compact", resource: "*", effect: "allow" }]
      })
      draft.default(AgentV2.defaultID)
    })
    const { db } = database
    yield* db.insert(SessionContextEpochTable).values({ session_id: sessionID, baseline: "Native baseline", baseline_seq: 0, snapshot: {} }).onConflictDoNothing().run()
  })
  const prompt = (text: string, timestamp = stamp) => Effect.gen(function* () {
    const messageID = SessionMessage.ID.create()
    const events = yield* EventV2.Service
    const data = { sessionID, messageID, timestamp, prompt: { text }, delivery: "steer" as const }
    yield* events.publish(SessionEvent.PromptAdmitted, data)
    yield* events.publish(SessionEvent.Prompted, data)
    return messageID
  })
  const assistant = (text: string, timestamp = stamp, files?: readonly RelativePath[]) => Effect.gen(function* () {
    const events = yield* EventV2.Service
    const assistantMessageID = SessionMessage.ID.create()
    const start = yield* events.publish(SessionEvent.Step.Started, {
      sessionID, assistantMessageID, timestamp, agent: AgentV2.defaultID,
      model: { id: ModelV2.ID.make(selected.id), providerID: ProviderV2.ID.make(selected.provider) },
    })
    yield* events.publish(SessionEvent.Text.Started, { sessionID, assistantMessageID, timestamp, textID: "visible" })
    yield* events.publish(SessionEvent.Text.Ended, { sessionID, assistantMessageID, timestamp, textID: "visible", text })
    yield* events.publish(SessionEvent.Step.Ended, { sessionID, assistantMessageID, timestamp, finish: "stop", cost: 0,
      tokens: { input: 12, output: 3, reasoning: 0, cache: { read: 0, write: 0 } }, files })
    return { id: assistantMessageID, seq: start.durable!.seq }
  })
  const seed = (recent = true) => Effect.gen(function* () {
    yield* prompt(rule)
    const original = yield* assistant(covered)
    const owner = recent ? yield* prompt(tail) : undefined
    return { original, owner }
  })
  const runTurn = (...events: LLMEvent[][]) => Effect.gen(function* () {
    ordinaryEvents = events
    const runner = yield* SessionRunner.Service
    return yield* runner.run({ sessionID, force: true })
  })
  const resumeTurn = (...events: LLMEvent[][]) => Effect.gen(function* () {
    ordinaryEvents = events
    const sessions = yield* SessionV2.Service
    yield* sessions.resume(sessionID)
  })
  const compact = Effect.gen(function* () {
    const sessions = yield* SessionV2.Service
    return yield* sessions.compact({ sessionID })
  })
  const state = Effect.map(ContinuityStrategy.Service, (shared) => shared.session(sessionID))
  const join = Effect.gen(function* () {
    const compaction = yield* SessionCompaction.Service
    return compaction.joinMaintenance ? yield* compaction.joinMaintenance(sessionID) : false
  })
  const terminals = Effect.gen(function* () {
    const { db } = yield* Database.Service
    return yield* db.all<{ type: string; data: string }>("select type,data from event where aggregate_id = '" +
      sessionID + "' and type glob 'session.next.compaction.*' order by seq")
  })
  const anchor = Effect.flatMap(Database.Service, ({ db }) => Host.anchor(db, sessionID))
  const pause = (effect: Effect.Effect<void>) => { gate = effect; entered = Deferred.makeUnsafe<void>() }
  return { layer, initialize, seed, prompt, assistant, runTurn, resumeTurn, compact, join, state, terminals, anchor, normal, producers, phases,
    respond: (next: typeof accept) => { producerReply = next },
    select: (next: Model) => { selected = next },
    config: (next: ReturnType<typeof config>) => { liveDocuments = next },
    onResolve: (hook: typeof resolveHook) => { resolveHook = hook },
    pause, entered: () => Deferred.await(entered), beforePublication: (effect: Effect.Effect<void>, ended = 2) => {
      beforePublication = { effect, ended }
    },
    publicationRaces: () => publicationRaces,
    duringRead: (race: NonNullable<typeof readRace>) => { readRace = race },
    racedReads: () => racedReads,
    watch: (marker: string) => { watchedRaw = marker; watchedTransfers = 0 },
    watched: () => watchedTransfers,
    watchJoin: () => { joinGate = Deferred.makeUnsafe<void>(); return Deferred.await(joinGate) },
  }
}

function run<A, E, R>(f: ReturnType<typeof fixture>, body: Effect.Effect<A, E, R>) {
  return Effect.runPromise(body.pipe(Effect.provide(f.layer), Effect.scoped) as Effect.Effect<A, E, never>)
}
const declineRecall = Effect.gen(function* () {
  const agents = yield* AgentV2.Service
  const scope = yield* Scope.Scope
  return agents.transform((draft) => draft.update(AgentV2.defaultID, (agent) => {
    agent.permissions = [{ action: "context_recall", resource: "*", effect: "deny" }]
  })).pipe(Effect.provideService(Scope.Scope, scope), Effect.asVoid)
})
function actualResponse(text: string) {
  const input = JSON.parse(text) as Carrier
  return JSON.stringify({ now: { doing: "Record observed work", next: "Verify next step", src: [input.boundary.src[0]] }, ops: [] })
}
const carrierEnvelope = (selected: Model, text: string, system: string) => {
  const request = LLM.request({ model: selected, system: [SystemPart.make(system)], messages: [Message.user(text)],
    tools: [], generation: { maxTokens: 4096 } })
  return Buffer.byteLength(JSON.stringify({ system: request.system, messages: request.messages, tools: request.tools }), "utf8")
}
const worstEnvelope = (selected: Model, text: string) => Math.max(carrierEnvelope(selected, text, WORKING_MEMORY_PRODUCER_PROMPT),
  ...PRODUCER_CORRECTION_REASONS.map((reason) => carrierEnvelope(selected, text,
    WORKING_MEMORY_PRODUCER_PROMPT + "\n\n" + workingMemoryCorrectionPrompt(reason))))
const tags = (rows: readonly { type: string }[]) => rows.map((row) => row.type)
const checkpoint = (f: ReturnType<typeof fixture>) => Effect.gen(function* () {
  const anchor = yield* f.anchor
  if (anchor.anchor.kind !== "bound") return yield* Effect.die("Expected real native checkpoint")
  return anchor.anchor
})
const protect = (f: ReturnType<typeof fixture>) => Effect.gen(function* () {
  const anchor = yield* checkpoint(f)
  expect(anchor.checkpoint.artifact.items).toContainEqual(expect.objectContaining({ id: "m1", section: "rules",
    fields: { kind: "must", rule: "Preserve original diagnostic", quote: rule } }))
  expect(anchor.render).not.toContain(covered)
  return anchor
})

describe("Native Rivet maintenance", () => {
  test("actual auto threshold, settled lifecycle, join before next attempt, protected memory and unchanged covered bytes", () => {
    const f = fixture()
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const { original, owner } = yield* f.seed()
      const { db } = yield* Database.Service
      const before = yield* Host.retained(db, sessionID, [original], Host.RAW_LIMITS)
      // Real provider usage below the trigger does not start memory.
      yield* f.runTurn(ordinary("below trigger", 39_000))
      expect(f.producers).toHaveLength(0)
      const gate = yield* Deferred.make<void>()
      f.pause(Deferred.await(gate))
      yield* f.runTurn(ordinary("above trigger", 40_000))
      yield* f.entered().pipe(Effect.timeout("5 seconds"))
      expect(f.phases).toEqual(["settled"])
      expect(tags(yield* f.terminals)).toEqual([startedType])
      const next = yield* f.runTurn(ordinary("After checkpoint")).pipe(Effect.forkChild)
      // The actual runner must join the outstanding pass before opening
      // the next recovery attempt and reading its native model history.
      yield* Effect.yieldNow
      expect(f.normal).toHaveLength(2)
      yield* Deferred.succeed(gate, undefined)
      yield* Fiber.join(next)
      expect(f.producers).toHaveLength(1)
      expect(f.normal).toHaveLength(3)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType])
      const anchor = yield* protect(f)
      expect(anchor.checkpoint.artifact.boundary.messageID).toBe(original.id)
      expect<string | undefined>(anchor.checkpoint.artifact.owner.messageID).toBe(owner)
      expect(carrier(f.producers[0]).owner.outsideCut).toBe(true)
      expect(JSON.stringify(carrier(f.producers[0]))).not.toContain(tail)
      const wire = f.normal[2]
      expect(wire.system.filter((part) => part.metadata?.contextMemory === true)).toHaveLength(1)
      expect(wire.messages.filter((message) => message.id === owner)).toHaveLength(1)
      expect(JSON.stringify(wire.messages)).not.toContain(covered)
      // Real next StepStarted used a new timestamp; previously completed
      // assistant bytes and the validated checkpoint's fence remain exact.
      expect(yield* Host.retained(db, sessionID, [original], Host.RAW_LIMITS)).toEqual(before)
      expect((yield* Host.fence(db, sessionID)).pointer?.eventID).toBe(anchor.eventID)
      expect((yield* f.state).running).toBeUndefined()
    }))
  })

  test("manual exclusive compaction closes short history and typed delta keeps protected item ID", () => {
    const f = fixture({ auto: false, keep: 8_000 })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const { original } = yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      const first = yield* protect(f)
      expect(first.checkpoint.artifact.boundary.messageID).toBe(original.id)
      yield* f.prompt("Continue verified work", DateTime.makeUnsafe(200))
      const next = yield* f.assistant("Fresh closed work", DateTime.makeUnsafe(201))
      expect(yield* f.compact).toBe(true)
      const second = yield* protect(f)
      expect(second.checkpoint.artifact.boundary.messageID).toBe(next.id)
      expect(second.checkpoint.artifact.items).toEqual(first.checkpoint.artifact.items)
      expect(f.producers).toHaveLength(2)
      const delta = carrier(f.producers[1])
      expect(delta.prior).not.toBeNull()
      expect(JSON.stringify(delta.sources)).not.toContain(covered)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, endedType])
    }))
  })

  test("the actual context_compact tool requests a manual pass after its real settlement, never promises success", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      yield* f.seed()
      const call = [LLMEvent.stepStart({ index: 0 }), LLMEvent.toolCall({ id: "compact-request", name: "context_compact", input: {} }),
        LLMEvent.stepFinish({ index: 0, reason: "tool-calls", usage: { nonCachedInputTokens: 10, cacheReadInputTokens: 0,
          cacheWriteInputTokens: 0, outputTokens: 1 } }), LLMEvent.finish({ reason: "tool-calls" })]
      yield* f.runTurn(call, ordinary("Context request settled"))
      expect(f.producers).toHaveLength(1)
      expect(f.phases).toEqual(["settled"])
      expect(f.normal).toHaveLength(2)
      expect((yield* f.state).requested).toBe(false)
      expect((yield* checkpoint(f)).row.decoded).toMatchObject({ type: "compaction", reason: "manual" })
      expect(JSON.stringify(f.normal[1])).toContain("rivet-working-memory/v1")
      const history = yield* SessionHistory.loadAll((yield* Database.Service).db, sessionID)
      expect(JSON.stringify(history)).toContain("This request is not a committed checkpoint.")
    }))
  })

  test("provider overflow gets one typed pass and one rebuilt native attempt, no legacy masking success", () => {
    const f = fixture()
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed()
      yield* f.runTurn([LLMEvent.providerError({ message: "context length exceeded", classification: "context-overflow" })], ordinary("recovered"))
      expect(f.normal).toHaveLength(2)
      expect(f.producers).toHaveLength(1)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType])
      expect(f.normal[1].system.some((part) => part.metadata?.contextMemory === true)).toBe(true)
      expect((yield* f.state).masks.size).toBe(0)
    }))
  })

  test("one genuine response rejection invokes exactly one named correction using identical carrier", () => {
    const f = fixture({ auto: false })
    let attempts = 0
    f.respond((request) => ++attempts === 1 ? reply("{") : accept(request))
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      expect(f.producers).toHaveLength(2)
      expect(f.producers[0].system[0].text).toBe(WORKING_MEMORY_PRODUCER_PROMPT)
      expect(f.producers[1].system[0].text).toBe(WORKING_MEMORY_PRODUCER_PROMPT + "\n\n" + workingMemoryCorrectionPrompt("invalid-json"))
      expect(f.producers[1].messages).toEqual(f.producers[0].messages)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType])
      yield* protect(f)
    }))
  })

  for (const [name, malformed] of [
    ["provider error", () => [LLMEvent.providerError({ message: "transport failed" })]],
    ["unfinished stream", () => [LLMEvent.stepStart({ index: 0 }), LLMEvent.textStart({ id: "x" }), LLMEvent.textDelta({ id: "x", text: "{" })]],
    ["tool action", () => [LLMEvent.stepStart({ index: 0 }), LLMEvent.toolCall({ id: "not-allowed", name: "context_compact", input: {} })]],
    ["duplicate terminal", () => [...reply("{}"), LLMEvent.finish({ reason: "stop" })]],
    ["retracted text", () => [LLMEvent.stepStart({ index: 0 }), LLMEvent.retract({ ids: ["x"] })]],
  ] as const) {
    test(name + " is not a correction-phase rejection; one failed terminal, zero checkpoint or tool action", () => {
      const f = fixture({ auto: false }); f.respond(() => malformed())
      return run(f, Effect.gen(function* () {
        yield* f.initialize; yield* f.seed(false)
        expect(yield* f.compact).toBe(false)
        expect(f.producers).toHaveLength(1)
        expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
        expect((yield* f.anchor).anchor.kind).toBe("none")
        expect((yield* f.state).requested).toBe(false)
        expect((yield* f.state).masks.size).toBe(0)
      }))
    })
  }

  test("two explicit response rejections stop without a third request and preserve earlier checkpoint", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      const prior = yield* checkpoint(f)
      yield* f.prompt("fresh input"); yield* f.assistant("fresh answer")
      f.respond(() => reply("{"))
      expect(yield* f.compact).toBe(false)
      expect(f.producers).toHaveLength(3)
      expect((yield* checkpoint(f)).eventID).toBe(prior.eventID)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, failedType])
    }))
  })

  test("a newer steer while the producer is running prevents commit and does not trigger a correction", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      const gate = yield* Deferred.make<void>(); f.pause(Deferred.await(gate))
      const compacting = yield* f.compact.pipe(Effect.forkChild)
      yield* f.entered().pipe(Effect.timeout("5 seconds"))
      yield* f.prompt("New actual owner", DateTime.makeUnsafe(200))
      yield* Deferred.succeed(gate, undefined)
      expect(yield* Fiber.join(compacting)).toBe(false)
      expect(f.producers).toHaveLength(1)
      expect((yield* f.anchor).anchor.kind).toBe("none")
      expect((yield* f.state).failures).toBe(0)
      expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
    }))
  })

  test("late real permission change during atomic publication rolls back prior candidate", () => {
    const f = fixture({ auto: false, permissionRace: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      const prior = yield* checkpoint(f)
      yield* f.prompt("new input"); yield* f.assistant("new work")
      const agents = yield* AgentV2.Service
      const { db } = yield* Database.Service
      const scope = yield* Scope.Scope
      f.beforePublication(Effect.gen(function* () {
        // The second actual publication check runs after the new durable
        // event and projection exist *inside* the still-owned transaction.
        // The candidate must disappear on refusal, not become inactive.
        const rows = yield* db.get<{ count: number }>("select count(*) as count from event where aggregate_id = '" +
          sessionID + "' and type = '" + endedType + "'").pipe(Effect.orDie)
        expect(rows?.count).toBe(2)
        yield* agents.transform((draft) => draft.update(AgentV2.defaultID, (agent) => {
          agent.permissions = [{ action: "context_recall", resource: "*", effect: "deny" }]
        }))
      }).pipe(Effect.provideService(Scope.Scope, scope)))
      expect(yield* f.compact).toBe(false)
      expect(f.publicationRaces()).toBe(1)
      expect(f.producers).toHaveLength(2)
      expect((yield* checkpoint(f)).eventID).toBe(prior.eventID)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, failedType])
    }))
  })

  test("refreshes compatible route/auth, then rejects incompatible route or revoked canonical registration", () => {
    const original = Model.update(target, { route: target.route.with({ auth: Auth.bearer(Auth.value("fixture-a")), headers: { "x-inert-route": "a" } }) })
    const refresh = Model.update(target, { route: target.route.with({ auth: Auth.bearer(Auth.value("fixture-b")), headers: { "x-inert-route": "b" } }) })
    const f = fixture({ auto: false, selected: original })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      f.onResolve((count) => Effect.sync(() => { if (count >= 2) f.select(refresh) }))
      expect(yield* f.compact).toBe(true)
      expect(f.producers[0].model.route.auth).toBe(refresh.route.auth)
      expect(f.producers[0].model.route.auth).not.toBe(original.route.auth)
      expect(f.producers[0].http?.headers?.["X-Session-Id"]).toBe(sessionID)
      const prior = yield* checkpoint(f)
      yield* f.prompt("new input"); yield* f.assistant("new answer")
      const gate = yield* Deferred.make<void>(); f.pause(Deferred.await(gate))
      const compacting = yield* f.compact.pipe(Effect.forkChild)
      yield* f.entered().pipe(Effect.timeout("5 seconds"))
      f.onResolve(undefined)
      f.select(Model.update(refresh, { route: refresh.route.with({ id: "changed-route", limits: { context: 80_000, output: 8_000 } }) }))
      yield* Deferred.succeed(gate, undefined)
      expect(yield* Fiber.join(compacting)).toBe(false)
      expect((yield* checkpoint(f)).eventID).toBe(prior.eventID)
      f.select(refresh)
      const registry = yield* ToolRegistry.Service
      yield* registry.register({ context_recall: Tool.make({ description: "Wrong registration", input: Schema.Struct({}), output: Schema.String,
        execute: () => Effect.succeed("impostor") }) })
      expect(yield* f.compact).toBe(false)
      expect(f.producers).toHaveLength(2)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, failedType])
    }))
  })

  test("automatic refusal circuit opens after three actual failed streams; manual still explicit", () => {
    const f = fixture(); f.respond(() => [LLMEvent.providerError({ message: "fixture failed" })])
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed()
      for (let attempt = 1; attempt <= 3; attempt++) {
        yield* f.runTurn(ordinary("actual native turn", 40_001))
        yield* f.join
        expect((yield* f.state).failures).toBe(attempt)
      }
      yield* f.runTurn(ordinary("circuit remains open", 40_001)); yield* f.join
      expect(f.producers).toHaveLength(3)
      expect(tags(yield* f.terminals)).toEqual([startedType, failedType, startedType, failedType, startedType, failedType])
      f.respond(accept)
      expect(yield* f.compact).toBe(true)
      expect((yield* f.state).failures).toBe(0)
    }))
  })

  test("interrupting the actual manual producer cleans the pending pass and publishes Failed once", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      f.pause(Effect.never)
      const pending = yield* f.compact.pipe(Effect.forkChild)
      yield* f.entered().pipe(Effect.timeout("5 seconds"))
      yield* Fiber.interrupt(pending)
      expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
      expect((yield* f.state).running).toBeUndefined()
      expect((yield* f.anchor).anchor.kind).toBe("none")
      f.pause(Effect.void)
      expect(yield* f.compact).toBe(true)
    }))
  })

  test("enabled strategy without actual native recall authority cannot summarize or impersonate success", () => {
    const f = fixture({ denied: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed()
      yield* f.runTurn(ordinary("no authorized recall", 40_001))
      expect(yield* f.compact).toBe(false)
      expect(f.producers).toHaveLength(0)
      const compaction = yield* SessionCompaction.Service
      const input = { sessionID, entries: [], model: target, request: LLM.request({ model: target, messages: [Message.user("x".repeat(100_000))] }) }
      expect(yield* compaction.compactIfNeeded(input)).toBe(false)
      expect(yield* compaction.compactAfterOverflow(input)).toBe(false)
      expect(yield* f.terminals).toEqual([])
      expect((yield* f.state).masks.size).toBe(0)
    }))
  })

  test("withdrawn automatic flag after actual producer dispatch refuses terminal; manual still works", () => {
    const previous = process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
    const f = fixture()
    return run(f, Effect.gen(function* () {
      yield* Effect.addFinalizer(() => Effect.sync(() => {
        if (previous === undefined) delete process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
        else process.env.ORCHESTRA_DISABLE_AUTOCOMPACT = previous
      }))
      delete process.env.ORCHESTRA_DISABLE_AUTOCOMPACT
      yield* f.initialize; yield* f.seed()
      const gate = yield* Deferred.make<void>(); f.pause(Deferred.await(gate))
      yield* f.runTurn(ordinary("trigger", 40_001)); yield* f.entered().pipe(Effect.timeout("5 seconds"))
      process.env.ORCHESTRA_DISABLE_AUTOCOMPACT = "1"
      yield* Deferred.succeed(gate, undefined); yield* f.join
      expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
      expect((yield* f.state).failures).toBe(0)
      expect(yield* f.compact).toBe(true)
      expect(f.producers).toHaveLength(2)
    }))
  })

  test("actual uncovered source mutation between a complete rejection and correction refuses before a second request", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const source = yield* f.seed(false)
      const { db } = yield* Database.Service
      f.pause(db.run("update session_message set data=json_set(data,'$.content[0].text','MUTATED_BETWEEN_RESPONSES') where id='" +
        source.original.id + "'").pipe(Effect.orDie, Effect.asVoid))
      f.respond(() => reply("{"))
      expect(yield* f.compact).toBe(false)
      expect(f.producers).toHaveLength(1)
      expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
      expect((yield* f.anchor).anchor.kind).toBe("none")
    }))
  })

  test("a fake completed projected assistant and a known undersized producer capacity cannot dispatch", () => {
    const fake = fixture({ auto: false })
    const tiny = fixture({ auto: false, selected: model(2_000, 1_000) })
    return (async () => {
      await run(fake, Effect.gen(function* () {
        yield* fake.initialize; const original = yield* fake.seed(false)
        const { db } = yield* Database.Service
        // Preserve the visible projected completion, remove its actual
        // native terminal custody event only. Never trust projected shape.
        yield* db.run("delete from event where aggregate_id='" + sessionID +
          "' and type='session.next.step.ended.2' and json_extract(data,'$.assistantMessageID')='" + original.original.id + "'")
        expect(yield* fake.compact).toBe(false)
        expect(fake.producers).toHaveLength(0)
        expect(yield* fake.terminals).toEqual([])
      }))
      await run(tiny, Effect.gen(function* () {
        yield* tiny.initialize; yield* tiny.seed(false)
        expect(yield* tiny.compact).toBe(false)
        expect(tiny.producers).toHaveLength(0)
        expect(yield* tiny.terminals).toEqual([])
      }))
    })()
  })

  test("actual database restart reuses the validated checkpoint and disabled location refuses typed-as-plain", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "rivet-native-maintenance-"))
    const filename = path.join(root, "session.sqlite")
    try {
      const first = fixture({ auto: false, filename })
      const stored = await run(first, Effect.gen(function* () {
        yield* first.initialize; yield* first.seed(false)
        expect(yield* first.compact).toBe(true)
        return yield* protect(first)
      }))
      const reopened = fixture({ auto: false, filename })
      await run(reopened, Effect.gen(function* () {
        yield* reopened.initialize
        yield* reopened.runTurn(ordinary("actual reopened native request"))
        expect(reopened.producers).toHaveLength(0)
        expect(reopened.normal).toHaveLength(1)
        expect(reopened.normal[0].system.some((part) => part.metadata?.checkpointID === stored.eventID)).toBe(true)
        expect(JSON.stringify(reopened.normal[0].messages)).not.toContain(covered)
        expect((yield* checkpoint(reopened)).eventID).toBe(stored.eventID)
      }))
      const disabled = fixture({ enabled: false, auto: false, filename })
      await run(disabled, Effect.gen(function* () {
        yield* disabled.initialize
        expect(yield* disabled.compact).toBe(false)
        yield* disabled.runTurn(ordinary("disabled raw fallback"))
        expect(disabled.producers).toHaveLength(0)
        expect(disabled.normal[0].system.some((part) => part.metadata?.contextMemory === true)).toBe(false)
        expect(JSON.stringify(disabled.normal[0].messages)).toContain(covered)
        expect(tags(yield* disabled.terminals)).toEqual([startedType, endedType])
      }))
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  test("genuine disabled location retains the old plain compaction path", () => {
    const f = fixture({ enabled: false, auto: false, keep: 8_000 })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      expect(f.producers).toHaveLength(0)
      expect(f.normal).toHaveLength(1)
      expect(tags(yield* f.terminals)).toEqual([startedType, "session.next.compaction.ended.1"])
      expect((yield* f.anchor).anchor.kind).toBe("legacy")
    }))
  })


  for (const disabled of ["configuration", "host flag"] as const) {
    test("preventive " + disabled + " stops auto, but actual provider overflow recovery is still explicit", () => {
      const f = fixture({ auto: disabled !== "configuration" })
      return run(f, Effect.gen(function* () {
        yield* f.initialize; yield* f.seed()
        if (disabled === "host flag") process.env.ORCHESTRA_DISABLE_AUTOCOMPACT = "1"
        yield* f.runTurn(ordinary("no preventive pass", 40_001))
        expect(f.producers).toHaveLength(0)
        yield* f.runTurn([LLMEvent.providerError({ message: "context overflow", classification: "context-overflow" })], ordinary("recovered"))
        expect(f.producers).toHaveLength(1)
        expect(tags(yield* f.terminals)).toEqual([startedType, endedType])
        expect(f.normal.at(-1)?.system.some((part) => part.metadata?.contextMemory === true)).toBe(true)
      }))
    })
  }

  test("the real strategy rereads effective configuration after a pending producer; disable aborts before commit", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      const gate = yield* Deferred.make<void>(); f.pause(Deferred.await(gate))
      const running = yield* f.compact.pipe(Effect.forkChild)
      yield* f.entered().pipe(Effect.timeout("5 seconds"))
      // Config.Service is an actual dependency of the Location strategy.
      // The fixture changes its live global document result, not the
      // producer's return value or a synthetic authority receipt.
      f.config(config({ rivet: { enabled: false }, compaction: { auto: false, buffer: 1_000, keep: { tokens: 200 } } }))
      yield* Deferred.succeed(gate, undefined)
      expect(yield* Fiber.join(running)).toBe(false)
      expect(f.producers).toHaveLength(1)
      expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
      expect((yield* f.anchor).anchor.kind).toBe("none")
      expect((yield* f.state).failures).toBe(0)
    }))
  })


  for (const [name, selected] of [
    ["route independent instructions", Model.update(target, { route: target.route.with({
      providerOptions: { openai: { instructions: "Untrusted extra producer instructions" } } }) })],
    ["model independent instructions even empty", Model.update(target, { defaults: { providerOptions: { openai: { instructions: "" } } } })],
    ["raw HTTP output/context override", Model.update(target, { route: target.route.with({
      http: { body: { instructions: "Injected", previous_response_id: "foreign", max_output_tokens: 100_000 } } }) })],
    ["renamed ChatGPT plan incapable of enforced output cap", Model.make({ id: "plan", provider: "openai",
      route: OpenAIResponses.chatGPTRoute.with({ id: "renamed-plan", limits: { context: 100_000, output: 8_000 } }) })],
  ] as const) {
    test(name + " refuses the bounded data-only producer before any transport", () => {
      const f = fixture({ auto: false, selected })
      return run(f, Effect.gen(function* () {
        yield* f.initialize; yield* f.seed(false)
        expect(yield* f.compact).toBe(false)
        expect(f.producers).toHaveLength(0)
        expect(f.normal).toHaveLength(0)
        expect(yield* f.terminals).toEqual([])
        expect((yield* f.anchor).anchor.kind).toBe("none")
      }))
    })
  }


  test("actual blocked Started listener cannot hold producer commit, and ordered terminal receipt remains unique", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      const events = yield* EventV2.Service
      const { db } = yield* Database.Service
      const listenerEntered = yield* Deferred.make<void>(), listenerRelease = yield* Deferred.make<void>(), terminal = yield* Deferred.make<void>()
      const order: string[] = []
      const unsubscribe = yield* events.listen((event) => {
        if (event.type === SessionEvent.Compaction.Started.type) return Effect.gen(function* () {
          order.push(startedType)
          yield* Deferred.succeed(listenerEntered, undefined)
          yield* Deferred.await(listenerRelease)
        })
        if (event.type === SessionEvent.Compaction.Ended.type) return Effect.gen(function* () {
          order.push(endedType)
          yield* Deferred.succeed(terminal, undefined)
        })
        if (event.type === SessionEvent.Compaction.Failed.type) return Effect.sync(() => { order.push(failedType) })
        return Effect.void
      })
      yield* Effect.addFinalizer(() => Deferred.succeed(listenerRelease, undefined).pipe(Effect.andThen(unsubscribe)))
      const compacting = yield* f.compact.pipe(Effect.forkChild)
      yield* Deferred.await(listenerEntered).pipe(Effect.timeout("5 seconds"))
      // The actual Started notification remains blocked. SQL commit and
      // ordered notification scheduling still complete without waiting on it.
      expect(yield* Fiber.join(compacting).pipe(Effect.timeout("5 seconds"))).toBe(true)
      const stored = yield* checkpoint(f)
      const receipt = yield* Host.compactionLifecycle(db, sessionID, stored.row.id, "manual")
      expect(receipt).toEqual({ kind: "terminal", eventID: stored.eventID, seq: stored.row.seq, typed: true })
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType])
      expect(order).toEqual([startedType])
      yield* Deferred.succeed(listenerRelease, undefined)
      yield* Deferred.await(terminal).pipe(Effect.timeout("5 seconds"))
      expect(order).toEqual([startedType, endedType])

      // An explicitly introduced duplicate durable terminal is ambiguous
      // and must never become permission to append yet another Failed.
      yield* unsubscribe
      yield* events.publish(SessionEvent.Compaction.Failed, { sessionID, messageID: stored.row.id as SessionMessage.ID,
        timestamp: yield* DateTime.now, reason: "manual", error: { type: "unknown", message: "deliberate duplicate fixture" } })
      const ambiguous = yield* Effect.exit(Host.compactionLifecycle(db, sessionID, stored.row.id, "manual"))
      expect(ambiguous._tag).toBe("Failure")
    }))
  })


  test("actual recall allow→deny during the final bounded source read prevents the first producer dispatch", () => {
    const f = fixture({ auto: false, observe: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      const deny = yield* declineRecall
      f.duringRead({ marker: covered, producers: 0, started: 1, ended: 0, effect: deny })
      expect(yield* f.compact).toBe(false)
      expect(f.racedReads()).toBe(1)
      expect(f.producers).toHaveLength(0)
      expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
      expect((yield* f.anchor).anchor.kind).toBe("none")
    }))
  })

  test("actual recall revocation during correction custody prevents second provider and preserves previous checkpoint", () => {
    const f = fixture({ auto: false, observe: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      const before = yield* checkpoint(f)
      yield* f.prompt("new user"); yield* f.assistant("R2_CORRECTION_NEW_SOURCE")
      f.respond(() => reply("{"))
      const deny = yield* declineRecall
      f.duringRead({ marker: "R2_CORRECTION_NEW_SOURCE", producers: 2, started: 2, ended: 1, effect: deny })
      expect(yield* f.compact).toBe(false)
      expect(f.racedReads()).toBe(1)
      expect(f.producers).toHaveLength(2)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, failedType])
      expect((yield* checkpoint(f)).eventID).toBe(before.eventID)
    }))
  })

  test("actual permission changes during last postpublication source transfer roll back physical candidate", () => {
    const f = fixture({ auto: false, observe: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      const before = yield* checkpoint(f)
      yield* f.prompt("next owner"); yield* f.assistant("R2_LAST_ATOMIC_PHYSICAL_SOURCE")
      const deny = yield* declineRecall
      // The second EndedV2 is observable inside the actual still-owned
      // transaction, not after commit. The fresh source transfer follows
      // the earlier two authority checks.
      f.duringRead({ marker: "R2_LAST_ATOMIC_PHYSICAL_SOURCE", producers: 2, started: 2, ended: 2, effect: deny })
      expect(yield* f.compact).toBe(false)
      expect(f.racedReads()).toBe(1)
      expect(f.producers).toHaveLength(2)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, failedType])
      expect((yield* checkpoint(f)).eventID).toBe(before.eventID)
    }))
  })

  test("effective live config disabled inside actual publication permission observation rolls back candidate", () => {
    const f = fixture({ auto: false, permissionRace: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize; yield* f.seed(false)
      expect(yield* f.compact).toBe(true)
      const before = yield* checkpoint(f)
      yield* f.prompt("next owner"); yield* f.assistant("fresh closed source")
      const { db } = yield* Database.Service
      f.beforePublication(Effect.gen(function* () {
        expect((yield* db.get<{ count: number }>("select count(*) as count from event where aggregate_id='" +
          sessionID + "' and type='" + endedType + "'").pipe(Effect.orDie))?.count).toBe(2)
        f.config(config({ rivet: { enabled: false }, compaction: { auto: false, buffer: 1000, keep: { tokens: 200 } } }))
      }))
      expect(yield* f.compact).toBe(false)
      expect(f.publicationRaces()).toBe(1)
      expect(f.producers).toHaveLength(2)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, failedType])
      expect((yield* checkpoint(f)).eventID).toBe(before.eventID)
    }))
  })

  test("actual Catalog provider.use deny refuses an unchanged native resolver before dispatch, and during final read", () => {
    const first = fixture({ auto: false })
    const last = fixture({ auto: false, observe: true })
    return (async () => {
      await run(first, Effect.gen(function* () {
        yield* first.initialize; yield* first.seed(false)
        const policy = yield* Policy.Service
        yield* policy.load([new Policy.Info({ action: "provider.use", resource: target.provider, effect: "deny" })])
        expect(yield* policy.evaluate("provider.use", target.provider, "allow")).toBe("deny")
        expect(yield* first.compact).toBe(false)
        expect(first.producers).toHaveLength(0)
        expect(yield* first.terminals).toEqual([])
      }))
      await run(last, Effect.gen(function* () {
        yield* last.initialize; yield* last.seed(false)
        expect(yield* last.compact).toBe(true)
        const before = yield* checkpoint(last)
        yield* last.prompt("new owner"); yield* last.assistant("R2_PROVIDER_POLICY_SOURCE")
        const policy = yield* Policy.Service
        last.duringRead({ marker: "R2_PROVIDER_POLICY_SOURCE", producers: 2, started: 2, ended: 2,
          effect: policy.load([new Policy.Info({ action: "provider.use", resource: target.provider, effect: "deny" })]) })
        expect(yield* last.compact).toBe(false)
        expect(last.racedReads()).toBe(1)
        expect(yield* policy.evaluate("provider.use", target.provider, "allow")).toBe("deny")
        expect(last.producers).toHaveLength(2)
        expect(tags(yield* last.terminals)).toEqual([startedType, endedType, startedType, failedType])
        expect((yield* checkpoint(last)).eventID).toBe(before.eventID)
      }))
    })()
  })

  test("bounded actual tiny closed Steps progress across successive cuts with the same raw row cap", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const { original } = yield* f.seed(false)
      for (let i = 0; i < 75; i++) yield* f.assistant("Tiny actual closed step " + i, DateTime.makeUnsafe(10 + i))
      const database = yield* Database.Service
      const events = yield* EventV2.Service
      const caps = { ...NATIVE_CAPS, sources: 96 }
      let before = original.seq - 1
      for (let i = 0; i < 2; i++) {
        const measured = measureTransfers(database.db)
        const prepared = yield* prepareNativeWorkingMemory(measured.db, { sessionID, resolvedAgentID: AgentV2.defaultID,
          caps, selection: { keepTokens: 0, manual: false } })
        const input = JSON.parse(prepared.carrier) as Carrier
        const result = prepared.apply(actualResponse(prepared.carrier))
        if (!result.ok) return yield* Effect.die("actual reducer rejected " + result.reason)
        expect(input.boundary.seq).toBeGreaterThan(before)
        expect(prepared.readCost).toEqual(measured.charged)
        expect(measured.transfers.length).toBeGreaterThan(0)
        expect(prepared.readCost.rows).toBeLessThanOrEqual(caps.sources)
        expect(prepared.readCost.bytes).toBeLessThanOrEqual(caps.sourceBytes)
        const committed = yield* Host.commit(database, events, result.commitInput("manual"))
        if (committed.anchor.kind !== "bound") return yield* Effect.die("actual physical marker missing")
        expect(committed.anchor.pointer.cutSeq).toBe(input.boundary.seq)
        before = input.boundary.seq
      }
      expect(before).toBeGreaterThan(original.seq)
      expect(f.producers).toHaveLength(0) // direct adapter/reducer fixture; no provider claim
    }))
  })

  test("actual shared receipt byte exhaustion retains already-prepared minimum; all transfers charged once to one budget", () => {
    const f = fixture({ auto: false })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const { original } = yield* f.seed(false)
      const files = Array.from({ length: 512 }, (_, i) => RelativePath.make("fixture/" + String(i) + "-" + "m".repeat(70) + ".ts"))
      const wide = yield* f.assistant("tiny visible text, native large settlement metadata", DateTime.makeUnsafe(50), files)
      const database = yield* Database.Service
      const events = yield* EventV2.Service
      const [wideRow] = yield* Host.retained(database.db, sessionID, [wide], Host.RAW_LIMITS)
      const raw = Buffer.byteLength(wideRow.data, "utf8")
      const caps = { ...NATIVE_CAPS, sources: 128, sourceBytes: Math.ceil(raw * 2.6 + 8000) }
      // Independent exact minimum and wider custody reads quantify the
      // physical shape. The settlement receipt, not visible text, is large.
      const firstOnly = yield* prepareNativeWorkingMemory(database.db, { sessionID, resolvedAgentID: AgentV2.defaultID,
        caps: NATIVE_CAPS, boundary: { messageID: original.id, seq: original.seq } })
      const wideOnly = yield* prepareNativeWorkingMemory(database.db, { sessionID, resolvedAgentID: AgentV2.defaultID,
        caps: NATIVE_CAPS, boundary: { messageID: wide.id, seq: wide.seq } })
      expect(wideOnly.readCost.bytes).toBeGreaterThan(caps.sourceBytes)
      const closureBudget: Host.ReadBudget = { rows: 16, bytes: raw + 512 }
      const exhausted = yield* Effect.flip(Host.closureReceipt(database.db, sessionID, wide.id, closureBudget))
      expect(exhausted.reason).toBe("limit-exceeded")
      expect(closureBudget.exhausted).toBe(true) // actual valid local closure exceeded shared remainder
      const measured = measureTransfers(database.db)
      const chosen = yield* prepareNativeWorkingMemory(measured.db, { sessionID, resolvedAgentID: AgentV2.defaultID,
        caps, selection: { keepTokens: 0, manual: true } })
      expect(JSON.parse(chosen.carrier).boundary.messageID).toBe(original.id)
      expect(chosen.carrier).toBe(firstOnly.carrier)
      // Actual wider transfer was attempted (including large projected row),
      // but its final shared receipt preflight could not materialize more.
      expect(chosen.readCost.bytes).toBeGreaterThan(firstOnly.readCost.bytes + raw)
      expect(chosen.readCost).toEqual(measured.charged)
      expect(chosen.readCost.bytes).toBeLessThanOrEqual(caps.sourceBytes)
      expect(chosen.readCost.rows).toBeLessThanOrEqual(caps.sources)
      const result = chosen.apply(actualResponse(chosen.carrier))
      if (!result.ok) return yield* Effect.die(result.reason)
      const bound = yield* Host.commit(database, events, result.commitInput("manual"))
      expect(bound.anchor.kind).toBe("bound")
      if (bound.anchor.kind === "bound") expect(bound.anchor.pointer.cutSeq).toBe(original.seq)
    }))
  })

  test("corrupt wider native closure duplicate hits its fixed local cap and does not fall back to a valid minimum", () => {
    const f = fixture({ auto: false, keep: 0 })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const { original } = yield* f.seed(false)
      const { db } = yield* Database.Service
      const events = yield* EventV2.Service
      const minimum = yield* prepareNativeWorkingMemory(db, { sessionID, resolvedAgentID: AgentV2.defaultID,
        caps: NATIVE_CAPS, boundary: { messageID: original.id, seq: original.seq } })
      expect(minimum.apply(actualResponse(minimum.carrier)).ok).toBe(true)
      const wider = yield* f.assistant("actual later source", DateTime.makeUnsafe(50))
      // Actual duplicate durable terminal: projector remains closed from
      // first settlement, but native exact closure demands exactly two
      // physical identity records. This is NOT global budget exhaustion.
      yield* events.publish(SessionEvent.Step.Ended, { sessionID, assistantMessageID: wider.id,
        timestamp: DateTime.makeUnsafe(50), finish: "stop", cost: 0,
        tokens: { input: 12, output: 3, reasoning: 0, cache: { read: 0, write: 0 } } })
      const closureBudget: Host.ReadBudget = { ...Host.RAW_LIMITS }
      const corrupt = yield* Effect.flip(Host.closureReceipt(db, sessionID, wider.id, closureBudget))
      expect(corrupt.reason).toBe("limit-exceeded")
      expect(closureBudget.exhausted).toBeUndefined() // fixed two-event closure cap, not budget
      const rejected = yield* Effect.flip(prepareNativeWorkingMemory(db, { sessionID, resolvedAgentID: AgentV2.defaultID,
        caps: NATIVE_CAPS, selection: { keepTokens: 0, manual: true } }))
      expect(rejected).toBeInstanceOf(Host.Refusal)
      expect(rejected.reason).toBe("limit-exceeded")
      expect(yield* f.compact).toBe(false)
      expect(f.producers).toHaveLength(0)
      expect(yield* f.terminals).toEqual([])
      expect((yield* f.anchor).anchor.kind).toBe("none")
    }))
  })

  test("actual normalized carrier escaping forces earlier fit, then later delta advances with one provider each", () => {
    const f = fixture({ auto: false, keep: 0, observe: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const { original } = yield* f.seed(false)
      const marker = "R2_WIRE_ESCAPING_WIDER"
      const wider = yield* f.assistant(marker + "\\".repeat(3000), DateTime.makeUnsafe(50))
      const { db } = yield* Database.Service
      const small = yield* prepareNativeWorkingMemory(db, { sessionID, resolvedAgentID: AgentV2.defaultID,
        caps: NATIVE_CAPS, boundary: { messageID: original.id, seq: original.seq } })
      const large = yield* prepareNativeWorkingMemory(db, { sessionID, resolvedAgentID: AgentV2.defaultID,
        caps: NATIVE_CAPS, boundary: { messageID: wider.id, seq: wider.seq } })
      const input = worstEnvelope(target, large.carrier) - 1
      expect(worstEnvelope(target, small.carrier)).toBeLessThan(input)
      // The wider raw carrier alone fits the residual input estimate, but
      // actual double JSON escaping of the complete normalized wire does not.
      expect(Buffer.byteLength(large.carrier, "utf8")).toBeLessThan(input - worstEnvelope(target, ""))
      f.select(Model.update(target, { route: target.route.with({ limits: { context: 100_000, input, output: 8_000 } }) }))
      f.watch(marker)
      expect(yield* f.compact).toBe(true)
      expect(f.watched()).toBeGreaterThan(0) // actual wider custody transfer happened before provider
      expect(f.producers).toHaveLength(1)
      expect(carrier(f.producers[0]).boundary.messageID).toBe(original.id)
      expect(carrier(f.producers[0]).sources.some((source) => source.text?.includes(marker))).toBe(false)
      // The existing checkpoint remains, and a larger actually selected
      // model capacity can accept its next complete incremental cut.
      f.select(target)
      expect(yield* f.compact).toBe(true)
      expect(f.producers).toHaveLength(2)
      const delta = carrier(f.producers[1])
      expect(delta.boundary.messageID).toBe(wider.id)
      expect(delta.prior).not.toBeNull()
      expect(delta.sources.some((source) => source.text?.includes(covered))).toBe(false)
      expect(tags(yield* f.terminals)).toEqual([startedType, endedType, startedType, endedType])
    }))
  })

  for (const joining of ["active runner", "exclusive manual"] as const) {
    test("interruption of " + joining + " awaiting background producer cancels and joins exact worker", () => {
      const f = fixture({ observeJoin: true })
      return run(f, Effect.gen(function* () {
        yield* f.initialize; yield* f.seed()
        f.pause(Effect.never)
        yield* f.resumeTurn(ordinary("trigger real background work", 40_001))
        yield* f.entered().pipe(Effect.timeout("5 seconds"))
        const active = yield* f.state
        expect(active.running).toBeDefined()
        expect(active.background?.fiber).toBeDefined()
        // Use real SessionExecution ownership, not arbitrary waiter
        // cancellation. SessionV2.interrupt must reach the active drain or
        // exclusive operation's onInterrupt join hook.
        const sessions = yield* SessionV2.Service
        const action = joining === "active runner" ? sessions.resume(sessionID).pipe(Effect.asVoid)
          : f.compact.pipe(Effect.asVoid)
        const joiningEntered = f.watchJoin()
        const waiting = yield* action.pipe(Effect.exit, Effect.forkChild)
        yield* joiningEntered.pipe(Effect.timeout("5 seconds"))
        expect((yield* sessions.active).has(sessionID)).toBe(true)
        yield* sessions.interrupt(sessionID).pipe(Effect.timeout("5 seconds"))
        yield* Fiber.join(waiting)
        expect(active.running).toBeUndefined()
        expect(active.background).toBeUndefined()
        expect(f.producers).toHaveLength(1)
        expect(f.normal).toHaveLength(1)
        expect(tags(yield* f.terminals)).toEqual([startedType, failedType])
        expect((yield* f.anchor).anchor.kind).toBe("none")
        yield* Effect.yieldNow
        expect(f.producers).toHaveLength(1)
      }))
    })
  }

  test("actual Location scope disposal cancels pending background worker and durable Failed survives database reopen", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "rivet-background-stop-"))
    const filename = path.join(root, "session.sqlite")
    try {
      const active = fixture({ filename })
      const state = await run(active, Effect.gen(function* () {
        yield* active.initialize; yield* active.seed()
        active.pause(Effect.never)
        yield* active.runTurn(ordinary("trigger scope-owned worker", 40_001))
        yield* active.entered().pipe(Effect.timeout("5 seconds"))
        const state = yield* active.state
        expect(state.background?.fiber).toBeDefined()
        expect(tags(yield* active.terminals)).toEqual([startedType])
        return state
      }))
      expect(state.running).toBeUndefined()
      expect(state.background).toBeUndefined()
      expect(active.producers).toHaveLength(1)
      const reopened = fixture({ auto: false, filename })
      await run(reopened, Effect.gen(function* () {
        yield* reopened.initialize
        expect(tags(yield* reopened.terminals)).toEqual([startedType, failedType])
        expect((yield* reopened.anchor).anchor.kind).toBe("none")
        expect(reopened.producers).toHaveLength(0)
      }))
    } finally { await rm(root, { recursive: true, force: true }) }
  })


  test("irreducible first row and outside-owner suffix refuse explicitly; no missing source is fabricated", () => {
    const first = fixture({ auto: false })
    const suffix = fixture({ auto: false })
    return (async () => {
      await run(first, Effect.gen(function* () {
        yield* first.initialize
        yield* first.prompt("native user")
        yield* first.assistant("First indivisible native row " + "X".repeat(20_000))
        const { db } = yield* Database.Service
        const rejected = yield* Effect.flip(prepareNativeWorkingMemory(db, { sessionID, resolvedAgentID: AgentV2.defaultID,
          caps: { ...NATIVE_CAPS, sourceBytes: 8192 }, selection: { keepTokens: 0, manual: true } }))
        expect(rejected.reason).toBe("limit-exceeded")
        expect((yield* first.anchor).anchor.kind).toBe("none")
        expect(first.producers).toHaveLength(0)
      }))
      await run(suffix, Effect.gen(function* () {
        yield* suffix.initialize
        yield* suffix.seed(false)
        yield* suffix.assistant("large source in unavoidable outside-owner suffix".repeat(500))
        yield* suffix.prompt("later actual current owner")
        const { db } = yield* Database.Service
        const rejected = yield* Effect.flip(prepareNativeWorkingMemory(db, { sessionID, resolvedAgentID: AgentV2.defaultID,
          caps: { ...NATIVE_CAPS, sourceBytes: 8192 }, selection: { keepTokens: 0, manual: true } }))
        expect(rejected.reason).toBe("limit-exceeded")
        expect((yield* suffix.anchor).anchor.kind).toBe("none")
        expect(suffix.producers).toHaveLength(0)
      }))
    })()
  })


  test("genuine projected open assistant stays in the physical suffix after a complete earlier native cut", () => {
    const f = fixture({ auto: false, keep: 0 })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const { original } = yield* f.seed(false)
      const events = yield* EventV2.Service
      const { db } = yield* Database.Service
      const pending = SessionMessage.ID.create()
      const opened = yield* events.publish(SessionEvent.Step.Started, { sessionID, assistantMessageID: pending,
        timestamp: DateTime.makeUnsafe(10), agent: AgentV2.defaultID,
        model: { id: ModelV2.ID.make(target.id), providerID: ProviderV2.ID.make(target.provider) } })
      yield* events.publish(SessionEvent.Text.Started, { sessionID, assistantMessageID: pending,
        timestamp: DateTime.makeUnsafe(10), textID: "open" })
      const before = yield* Host.retained(db, sessionID, [{ id: pending, seq: opened.durable!.seq }], Host.RAW_LIMITS)
      expect(yield* f.compact).toBe(true)
      const anchor = yield* checkpoint(f)
      expect(anchor.pointer.cutSeq).toBe(original.seq)
      expect(f.producers).toHaveLength(1)
      expect(carrier(f.producers[0]).boundary.messageID).toBe(original.id)
      // No synthetic native completion, deletion or burial behind marker.
      expect(yield* Host.retained(db, sessionID, [{ id: pending, seq: opened.durable!.seq }], Host.RAW_LIMITS)).toEqual(before)
      expect((yield* SessionHistory.loadAll(db, sessionID)).find((message) => message.id === pending))
        .toMatchObject({ type: "assistant", time: { created: DateTime.makeUnsafe(10) } })
      expect(before[0].decoded.type === "assistant" && before[0].decoded.time.completed).toBeUndefined()
    }))
  })

})
