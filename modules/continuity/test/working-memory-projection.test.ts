import { expect, test } from "bun:test"
import { Context, DateTime, Effect, Fiber, Layer, Schema, Scope, Stream } from "effect"
import { LLMClient, LLMEvent, Model, type LLMRequest } from "@orchestra/llm"
import { route } from "@orchestra/llm/protocols/openai-chat"
import { AgentV2 } from "@orchestra/core/agent"
import { AgentPrompt } from "@orchestra/core/agent/prompt"
import { Config } from "@orchestra/core/config"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { ModelV2 } from "@orchestra/core/model"
import { PermissionSaved, PermissionV2 } from "@orchestra/core/permission"
import { Project } from "@orchestra/core/project"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionCompaction, SessionEvent, SessionHistory, SessionMessage, SessionV2, SessionWorkingMemoryHost as Host } from "@orchestra/core/session"
import { SessionRunner } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SessionContextEpochTable, SessionTable } from "@orchestra/core/session/sql"
import { SessionRecovery } from "@orchestra/core/session/recovery"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { TaskTool } from "@orchestra/core/tool/task"
import { Harness } from "@orchestra/core/test/session-runner-harness"
import { ContinuityStrategy } from "../src/v2/strategy"
import { ContinuityTools } from "../src/v2/tools"
import { prepareNativeWorkingMemory } from "../src/v2/working-memory/native-adapter"
import { NATIVE_CAPS } from "../src/v2/working-memory/native-projection"
import { directedConsumerGolden } from "./v2-maintenance-fixture"
const model = Model.make({ id: "real-rivet-projection-fixture", provider: "fixture",
  route: route.with({ limits: { context: 100_000, input: 80_000, output: 8000 } }) })
const nativeModel = { id: ModelV2.ID.make(model.id), providerID: ProviderV2.ID.make(model.provider) }
const sessionID = Harness.sessionID
const childID = SessionV2.ID.make("ses_rivet_projection_child")
const mid = (id: SessionV2.ID, kind: string) => SessionMessage.ID.make("msg_" + id.slice(4) + "_" + kind)
const detail = "COVERED_RAW_UNIQUE_DETAIL_NOT_IN_MEMORY"
const childPrivate = "CHILD_NATIVE_ADMISSION_PRIVATE_NEVER_TRANSFER"
const currentText = "CURRENT_RIVET_OWNER_INPUT"
const suffixText = "RAW_SUFFIX_AFTER_CUT_BEFORE_MARKER"
const systemText = "PRIVILEGED_SYSTEM_AFTER_BASELINE"
const timestamp = DateTime.makeUnsafe(100)
const tokens = { input: 12, output: 3, reasoning: 0, cache: { read: 0, write: 0 } }
const done = Harness.fragmentFixture("text", "rivet-done", ["Done."]).completeEvents
const answer = (reference: string) => [
  LLMEvent.stepStart({ index: 0 }), LLMEvent.toolCall({ id: "rivet-recall-call", name: ContinuityTools.RECALL, input: { reference } }),
  LLMEvent.stepFinish({ index: 0, reason: "tool-calls" }), LLMEvent.finish({ reason: "tool-calls" }),
]

// Actual SQLite materialization observer, not a mocked Host or row DTO. The
// same transaction facade and actual underlying query results are preserved.
type Db = Database.Interface["db"]
function observeRows(db: Db, observe: (result: unknown) => Effect.Effect<void>): Db {
  // Observe real execution results even when the actual Drizzle builder is
  // reached through select().from().where().orderBy().all()/get(). Keep
  // fluent builders intact and bind every method to its original receiver.
  const wrap = <T extends object>(target: T): T => new Proxy(target, {
    get(original, key) {
      const method = Reflect.get(original, key, original)
      if (typeof method !== "function") return method
      if (key === "transaction") return (body: (tx: Db) => unknown, options?: unknown) =>
        Reflect.apply(method, original, [(tx: Db) => body(wrap(tx)), options])
      return (...args: unknown[]) => {
        const result: unknown = Reflect.apply(method, original, args)
        if (key === "all" || key === "get") {
          if (!Effect.isEffect(result)) throw new Error("Expected actual Drizzle materialization effect")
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

type Options = { readonly enabled?: boolean; readonly deny?: boolean; readonly child?: boolean;
  readonly directChild?: "omitted" | "matching"; readonly grantRace?: "downgrade" | "missing"; readonly guarded?: boolean }
function fixture(options: Options = {}) {
  const requests: LLMRequest[] = []
  let script: LLMEvent[][] = []
  let reads = 0, childReads = 0, resolveCount = 0
  let monitor = false
  let revokeAtRead: Effect.Effect<void> | undefined
  let changeAfterGrant: Effect.Effect<void> | undefined
  let grantChanges = 0
  let race = false
  let lateMutation: Effect.Effect<void> = Effect.void
  const observedDb = Database.layerFromPath(":memory:").pipe(Layer.flatMap((context) => {
    const actual = Context.get(context, Database.Service)
    return Layer.succeed(Database.Service, { ...actual, db: observeRows(actual.db, (result) => Effect.suspend(() => {
      if (!monitor) return Effect.void
      const encoded = JSON.stringify(result)
      if (encoded?.includes(childPrivate)) childReads++
      if (!encoded?.includes(detail)) return Effect.void
      reads++
      const revoke = revokeAtRead
      revokeAtRead = undefined
      return revoke ?? Effect.void
    })) })
  }))
  const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("No provider transport"), generate: () => Effect.die("No auxiliary inference"),
    stream: (request) => Stream.unwrap(Effect.sync(() => {
      requests.push(request)
      return Stream.fromIterable(script.shift() ?? done)
    })),
  }))
  const config = Layer.succeed(Config.Service, Config.Service.of({
    entries: () => Effect.succeed([new Config.Document({ type: "document", info: Schema.decodeUnknownSync(Config.Info)({
      continuity: { enabled: options.enabled !== false }, compaction: { auto: false }, tool_output: { lean: { enabled: false } },
    }) })]),
  }))
  // The actual permission implementation still performs its original
  // evaluate/assert/Deferred flow. This fixture boundary changes policy
  // only AFTER its successful real receipt, before recall's first read.
  const permissionNode = PermissionV2.node
  if (!Layer.isLayer(permissionNode.implementation)) throw new Error("Expected actual permission implementation")
  const observedPermission = (permissionNode.implementation as Layer.Layer<PermissionV2.Service>).pipe(
    Layer.flatMap((context) => {
      const actual = Context.get(context, PermissionV2.Service)
      const { assertWithGrant, ...legacy } = actual
      if (!assertWithGrant) throw new Error("Expected real host grant receipt")
      const wrapped = options.grantRace === "missing" ? legacy : PermissionV2.Service.of({
        ...legacy,
        assertWithGrant: (input) => assertWithGrant(input).pipe(
          Effect.tap((grant) => Effect.suspend(() => {
            if (grant !== "policy" || input.action !== ContinuityTools.RECALL || !changeAfterGrant) return Effect.void
            const change = changeAfterGrant
            changeAfterGrant = undefined
            grantChanges++
            return change
          })),
        ),
      })
      return Layer.succeedContext(Context.add(context, PermissionV2.Service, wrapped))
    }),
  )
  const layer = Harness.layer({ client,
    models: SessionRunnerModel.layerWith(() => Effect.gen(function* () {
      resolveCount++
      if (race && resolveCount === 3) yield* lateMutation
      return model
    })),
    echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({}))),
    realPermissions: true, config, systemContext: Harness.systemContextLayer,
    skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
    nodes: [PermissionSaved.node, ContinuityTools.toolsNode, ContinuityStrategy.stateNode, SessionCompaction.node],
    replacements: [[Database.node, observedDb], [SessionCompaction.node, ContinuityStrategy.node],
      ...(options.grantRace ? [[PermissionV2.node, { ...permissionNode, implementation: observedPermission }] as const] : []),
    ],
  })
  const initialize = Effect.gen(function* () {
    yield* Harness.setup
    const agents = yield* AgentV2.Service
    yield* agents.transform((draft) => {
      draft.update(AgentV2.defaultID, (agent) => {
        agent.native = true; agent.mode = "primary"; agent.system = AgentPrompt.maestro; agent.steps = 12
        agent.permissions = [{ action: "*", resource: "*", effect: "deny" },
          { action: ContinuityTools.RECALL, resource: "*", effect: options.deny ? "deny" : "allow" },
          { action: ContinuityTools.COMPACT, resource: "*", effect: "allow" },
          { action: "discover_tools", resource: "*", effect: "allow" }]
      })
      draft.default(AgentV2.defaultID)
    })
  })
  const seed = (sid = sessionID, child = options.child === true || options.directChild !== undefined) => Effect.gen(function* () {
    const database = yield* Database.Service
    const { db } = database
    const events = yield* EventV2.Service
    yield* Harness.insertSession(sid)
    yield* db.insert(SessionContextEpochTable).values({ session_id: sid, baseline: "Native baseline", baseline_seq: 0, snapshot: {} }).run()
    const ownerID = mid(sid, "owner")
    const prompt = { sessionID: sid, messageID: ownerID, timestamp, prompt: { text: options.guarded ? guardedQuote : currentText }, delivery: "steer" as const }
    yield* events.publish(SessionEvent.PromptAdmitted, prompt)
    yield* events.publish(SessionEvent.Prompted, prompt)
    yield* events.publish(SessionEvent.ContextUpdated, { sessionID: sid, messageID: mid(sid, "system"), timestamp, text: systemText })

    const assistant = (id: SessionMessage.ID, text: string) => Effect.gen(function* () {
      const start = yield* events.publish(SessionEvent.Step.Started, { sessionID: sid, assistantMessageID: id,
        timestamp, agent: AgentV2.defaultID, model: nativeModel })
      yield* events.publish(SessionEvent.Text.Started, { sessionID: sid, assistantMessageID: id, timestamp, textID: "visible" })
      yield* events.publish(SessionEvent.Text.Ended, { sessionID: sid, assistantMessageID: id, timestamp, textID: "visible", text })
      yield* events.publish(SessionEvent.Step.Ended, { sessionID: sid, assistantMessageID: id, timestamp, finish: "stop", cost: 0, tokens })
      return { messageID: id, seq: start.durable!.seq }
    })
    const original = mid(sid, "source")
    let boundary = yield* assistant(original, "Diagnostic observed. " + detail)
    let promptID: SessionMessage.ID | undefined
    if (child) {
      yield* db.insert(SessionTable).values({ id: childID, parent_id: sid, agent: "reviewer", project_id: Project.ID.global,
        slug: childID, directory: "/project", title: "Governed child", version: "test" }).run()
      const taskID = mid(sid, "task"), callID = "projection-governed-task"
      const taskStart = yield* events.publish(SessionEvent.Step.Started, { sessionID: sid, assistantMessageID: taskID,
        timestamp, agent: AgentV2.defaultID, model: nativeModel })
      const base = { sessionID: sid, assistantMessageID: taskID, callID, timestamp }
      const taskInput = { description: "Review", prompt: "Review current work", subagent_type: "reviewer",
        ...(options.directChild === "omitted" ? {} : { task_id: options.directChild === "matching" ? childID : "logical-child-1" }) }
      yield* events.publish(SessionEvent.Tool.Input.Started, { ...base, name: "task" })
      yield* events.publish(SessionEvent.Tool.Input.Ended, { ...base, text: JSON.stringify(taskInput) })
      yield* events.publish(SessionEvent.Tool.Called, { ...base, tool: "task", input: taskInput, provider: { executed: false } })
      yield* db.run(`insert into session_execution_attempt(id,session_id,phase,step,terminal,started_at)
        values ('wm_projection_parent','${sid}','dispatching',1,0,100)`)
      yield* db.run(`insert into session_execution_tool(attempt_id,call_id,name,executor,assistant_message_id)
        values ('wm_projection_parent','${callID}','task','orchestra','${taskID}')`)
      if (options.directChild === undefined) {
        yield* events.publish(SessionEvent.Tool.Progress, { ...base, structured: { sessionId: childID,
          parentSessionId: sid, agentId: "reviewer", metadata: {} }, content: [] })
        promptID = TaskTool.taskPromptID({ sessionID: sid, assistantMessageID: taskID, toolCallID: callID }, childID)
        yield* events.publish(SessionEvent.PromptAdmitted, { sessionID: childID, messageID: promptID,
          timestamp, prompt: { text: childPrivate }, delivery: "queue" })
      }
      yield* events.publish(SessionEvent.Tool.Success, { ...base, structured: { sessionID: childID, sessionId: childID,
        parentSessionId: sid, agent: "reviewer", agentId: "reviewer", text: "Review delegated", background: true },
        content: [{ type: "text", text: "Review delegated" }], provider: { executed: false } })
      yield* db.run("update session_execution_tool set outcome='succeeded', source='runtime' where attempt_id='wm_projection_parent'")
      yield* db.run("update session_execution_attempt set phase='settled' where id='wm_projection_parent'")
      yield* events.publish(SessionEvent.Step.Ended, { sessionID: sid, assistantMessageID: taskID, timestamp, finish: "stop", cost: 0, tokens })
      yield* db.run(`insert into session_execution_attempt(id,session_id,phase,step,terminal,started_at)
        values ('wm_projection_child','${childID}','${options.directChild ? "settled" : "dispatching"}',1,0,100)`)
      yield* db.run(`insert into session_execution_state(session_id,attempt_id) values ('${childID}','wm_projection_child')`)
      boundary = { messageID: taskID, seq: taskStart.durable!.seq }
      if (promptID) {
        const admittedID = promptID
        lateMutation = db.run(`update session_input set prompt=json_set(prompt,'$.text','CHILD_MUTATED') where id='${admittedID}'`).pipe(
          Effect.orDie, Effect.asVoid)
      }
    }
    // A real uncovered assistant already existed before the compaction
    // marker. The production projector preserves completed assistants;
    // this fixture intentionally keeps the original controlled timestamps.
    const suffixID = mid(sid, "suffix")
    yield* assistant(suffixID, suffixText)
    const prepared = yield* prepareNativeWorkingMemory(db, { sessionID: sid, resolvedAgentID: AgentV2.defaultID,
      boundary, caps: NATIVE_CAPS })
    const response = prepared.apply(JSON.stringify({ now: { doing: "Inspect observed work", next: "Verify status", src: [child ? "t1" : "a1"] },
      ops: projectionOps(options.guarded),
    }))
    if (!response.ok) return yield* Effect.die("Actual reducer rejected fixture: " + response.reason)
    expect(response.render).not.toContain(detail)
    expect(response.render).not.toContain(childPrivate)
    const result = yield* Host.commit(database, events, response.commitInput("manual"))
    if (result.anchor.kind !== "bound") return yield* Effect.die("Expected actual bound checkpoint")
    return { db, events, bound: result.anchor, revision: result.revision, ownerID, suffixID, original, promptID }
  })
  const turn = (mode: "text" | "recall" | "race" = "text", sid = sessionID) => Effect.gen(function* () {
    script = mode === "recall" ? [answer("a1"), done] : [done]
    resolveCount = 0; race = mode === "race"
    reads = 0; childReads = 0; monitor = true
    const runner = yield* SessionRunner.Service
    const exit = yield* Effect.exit(runner.run({ sessionID: sid, force: true }))
    monitor = false; race = false
    return { exit, reads, childReads }
  })
  const probeHistory = (sid = sessionID) => Effect.gen(function* () {
    const { db } = yield* Database.Service
    reads = 0; childReads = 0; monitor = true
    try { yield* SessionHistory.loadAll(db, sid) }
    finally { monitor = false }
    return { reads, childReads }
  })
  const revokeOnNextCoveredRead = (effect: Effect.Effect<void>) => {
    reads = 0; childReads = 0; monitor = true; revokeAtRead = effect
  }
  const observeGrantRace = (change: Effect.Effect<void>) => {
    reads = 0; childReads = 0; monitor = true; changeAfterGrant = change
  }
  const finishObservation = () => {
    monitor = false; revokeAtRead = undefined; changeAfterGrant = undefined
    return { reads, childReads, grantChanges }
  }
  return { layer, initialize, seed, turn, requests, probeHistory, revokeOnNextCoveredRead, observeGrantRace, finishObservation }
}

function run<A, E, R>(f: ReturnType<typeof fixture>, body: Effect.Effect<A, E, R>) {
  return Effect.runPromise(body.pipe(Effect.provide(f.layer), Effect.scoped) as Effect.Effect<A, E, never>)
}

const advisory = (request: LLMRequest) => request.system.filter((part) => part.metadata?.contextMemory === true)

test("actual accepted checkpoint: cold/warm native projection, live child overlay, exact recall and external causal refusal", () => {
  const f = fixture({ child: true })
  return run(f, Effect.gen(function* () {
    yield* f.initialize
    const seeded = yield* f.seed()
    const state = yield* ContinuityStrategy.Service
    const first = yield* f.turn()
    expect(first.exit._tag).toBe("Success")
    expect(first.reads).toBeGreaterThan(0)
    expect(first.childReads).toBe(0)
    expect(state.native.stats()).toMatchObject({ entries: 1, hits: 0, misses: 1 })
    expect(state.native.stats().retainedBytes).toBeGreaterThan(0)
    expect(f.requests).toHaveLength(1)
    const wire = f.requests[0]!
    expect(advisory(wire)).toEqual([{ type: "text", text: seeded.bound.render, metadata: {
      contextMemory: true, format: "rivet-working-memory/v1", checkpointID: seeded.bound.pointer.eventID,
    } }])
    expect(wire.messages.filter((message) => message.id === seeded.ownerID)).toHaveLength(1)
    expect(wire.messages.filter((message) => message.id === seeded.suffixID)).toHaveLength(1)
    expect(JSON.stringify(wire.messages)).toContain(systemText)
    expect(JSON.stringify(wire)).not.toContain(detail)
    expect(JSON.stringify(wire)).not.toContain(childPrivate)
    expect(seeded.bound.render).toContain(" · running (t1)")

    // Later actual child promotion is allowed; settled child leaves the
    // live overlay, not the durable checkpoint or historical audit record.
    if (!seeded.promptID) return yield* Effect.die("Missing actual causal prompt")
    yield* seeded.events.publish(SessionEvent.Prompted, { sessionID: childID, messageID: seeded.promptID,
      timestamp, prompt: { text: childPrivate }, delivery: "queue" })
    yield* seeded.db.run("update session_execution_attempt set phase='settled' where id='wm_projection_child'")
    const warm = yield* f.turn()
    expect(warm.exit._tag).toBe("Success"); expect(warm.reads).toBe(0); expect(warm.childReads).toBe(0)
    expect(state.native.stats()).toMatchObject({ entries: 1, hits: 1, misses: 1 })
    // Same actual observer detects the forbidden covered raw if a full
    // Drizzle transcript read is deliberately performed as a falsifier.
    const falsifier = yield* f.probeHistory()
    expect(falsifier.reads).toBeGreaterThan(0); expect(falsifier.childReads).toBe(0)
    expect(f.requests).toHaveLength(2)
    expect(advisory(f.requests[1]!)[0]?.text).toContain("## Ongoing delegations\n(none)")
    const durable = yield* Host.anchor(seeded.db, sessionID)
    expect(durable.anchor.kind).toBe("bound")
    if (durable.anchor.kind !== "bound") return yield* Effect.die("Pointer changed during warm projection")
    expect(durable.anchor.render).toBe(seeded.bound.render)
    expect(durable.anchor.checkpoint.artifact).toEqual(seeded.bound.checkpoint.artifact)

    const recalled = yield* f.turn("recall")
    expect(recalled.exit._tag).toBe("Success")
    expect(recalled.reads).toBeGreaterThan(0); expect(recalled.childReads).toBe(0)
    expect(f.requests).toHaveLength(4)
    expect(JSON.stringify(f.requests[2])).not.toContain(detail)
    expect(JSON.stringify(f.requests[3])).toContain(detail)
    const messages = yield* (yield* SessionV2.Service).messages({ sessionID, order: "asc" })
    const recalledPart = messages.flatMap((message) => message.type === "assistant" ? message.content : [])
      .find((part) => part.type === "tool" && part.id === "rivet-recall-call")
    if (recalledPart?.type !== "tool" || recalledPart.state.status !== "completed")
      return yield* Effect.die("The real context_recall did not settle")
    const content = recalledPart.state.content.find((part) => part.type === "text")
    if (content?.type !== "text") return yield* Effect.die("Missing typed recall page")
    const page = JSON.parse(content.text)
    expect(page).toMatchObject({ status: "found", source: { message_id: seeded.original }, extent: "stored_projection", complete: true })
    expect(page.content).toContain(detail)

    // Last model resolver changes only external child admission. Parent
    // checkpoint/event still physically intact; final causal read refuses.
    const raced = yield* f.turn("race")
    expect(raced.exit._tag).toBe("Failure")
    expect(f.requests).toHaveLength(4)
    expect((yield* Host.fence(seeded.db, sessionID)).pointer).toEqual(seeded.bound.pointer)
    expect(yield* SessionRecovery.status(seeded.db, sessionID)).toMatchObject({
      attempt: { phase: "settled", reason: "working-memory-context-refused" },
    })
  }))
})

for (const options of [{ enabled: false }, { deny: true }, {}] as const) test(
  "disabled/denied/replaced canonical recall cannot project typed memory: " + JSON.stringify(options), () => {
    const f = fixture({ ...options, guarded: true })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      yield* f.seed()
      if (!("enabled" in options) && !("deny" in options)) {
        const registry = yield* ToolRegistry.Service
        yield* registry.register({ [ContinuityTools.RECALL]: Tool.make({ description: "Same-name impostor", input: Schema.Struct({}),
          output: Schema.String, execute: () => Effect.die("not the canonical recall") }) })
      }
      const result = yield* f.turn()
      expect(result.exit._tag).toBe("Success")
      expect(f.requests).toHaveLength(1)
      expect(advisory(f.requests[0]!)).toEqual([])
      expect(JSON.stringify(f.requests[0]!.messages)).toContain(detail)
      checkGuardedFallback(f.requests[0]!)
      expect((yield* ContinuityStrategy.Service).native.stats().entries).toBe(0)
    }))
  })

test("exact typed alias refuses after covered mutation, typed/stripped summary is not an original in explicit recall", () => {
  const f = fixture()
  return run(f, Effect.gen(function* () {
    yield* f.initialize
    const seeded = yield* f.seed()
    expect((yield* f.turn()).exit._tag).toBe("Success")
    const registry = yield* ToolRegistry.Service
    const materialized = yield* registry.materialize()
    const recall = (input: Record<string, unknown>) => materialized.settle({ sessionID, agent: AgentV2.defaultID,
      assistantMessageID: seeded.suffixID, call: { type: "tool-call", id: "explicit-recall", name: ContinuityTools.RECALL, input } }).pipe(
        Effect.map(({ result }) => {
          expect(result.type).toBe("text")
          return JSON.parse(String(result.value))
        }))
    const unknown = yield* recall({ reference: "a2" })
    expect(unknown).toMatchObject({ status: "found", source: { message_id: seeded.suffixID } })
    expect(unknown.content).toContain(suffixText)
    yield* seeded.db.run(`update session_message set data=json_set(data,'$.content[0].text','MUTATED_SOURCE') where id='${seeded.original}'`)
    expect(yield* recall({ reference: "a1" })).toMatchObject({ status: "unavailable", reason: "typed_alias_not_verified" })
    expect(yield* recall({ message_id: seeded.bound.pointer.messageID })).toMatchObject({ status: "unavailable" })
    yield* seeded.db.run(`update session_message set data=json_remove(data,'$.workingMemory') where id='${seeded.bound.pointer.messageID}'`)
    expect(yield* recall({ message_id: seeded.bound.pointer.messageID })).toMatchObject({ status: "unavailable" })
    expect(yield* recall({ query: "# Working memory" })).toMatchObject({ status: "not_found", matches: [] })
  }))
})

test("new current owner invalidates prior cache identity and revalidates exact retained checkpoint", () => {
  const f = fixture()
  return run(f, Effect.gen(function* () {
    yield* f.initialize
    const seeded = yield* f.seed()
    expect((yield* f.turn()).exit._tag).toBe("Success")
    const nextID = mid(sessionID, "new_owner")
    const data = { sessionID, messageID: nextID, timestamp: DateTime.makeUnsafe(200),
      prompt: { text: "NEW_CURRENT_OWNER" }, delivery: "steer" as const }
    yield* seeded.events.publish(SessionEvent.PromptAdmitted, data)
    yield* seeded.events.publish(SessionEvent.Prompted, data)
    expect((yield* f.turn()).exit._tag).toBe("Success")
    expect((yield* ContinuityStrategy.Service).native.stats()).toMatchObject({ entries: 1, misses: 2 })
    expect(f.requests[1]!.messages.filter((message) => message.id === nextID)).toHaveLength(1)
    expect(f.requests[1]!.messages.filter((message) => message.id === seeded.ownerID)).toHaveLength(0)
    expect(JSON.stringify(f.requests[1])).not.toContain(detail)
    expect((yield* Host.fence(seeded.db, sessionID)).pointer).toEqual(seeded.bound.pointer)
  }))
})

test("Location LRU caps actual validated physical checkpoints and evicts oldest entry", () => {
  const f = fixture()
  return run(f, Effect.gen(function* () {
    yield* f.initialize
    const sessions = yield* SessionV2.Service
    const agents = yield* AgentV2.Service
    const strategy = yield* SessionCompaction.Service
    const shared = yield* ContinuityStrategy.Service
    const registry = yield* ToolRegistry.Service
    const token = registry.currentRegistrationIdentity(ContinuityTools.RECALL)
    if (!strategy.projection || !token) return yield* Effect.die("Missing actual continuity hook")
    let oldest: SessionCompaction.ProjectionInput | undefined
    for (let n = 0; n < 65; n++) {
      const id = SessionV2.ID.make("ses_wm_lru_" + n)
      const seeded = yield* f.seed(id, false)
      const session = yield* sessions.get(id)
      const agent = yield* agents.select(session.agent)
      const input = { session, agent, model, marker: { eventID: seeded.bound.pointer.eventID,
        messageID: seeded.bound.pointer.messageID, seq: seeded.bound.row.seq },
        fence: { revision: seeded.revision, pointer: seeded.bound.pointer },
        currentInput: { messageID: seeded.ownerID, seq: seeded.bound.pointer.ownerSeq },
        baselineSeq: 0, recallRegistration: token }
      expect(yield* strategy.projection(input)).toBeDefined()
      oldest ??= input
      expect(shared.native.stats().entries).toBeLessThanOrEqual(64)
      expect(shared.native.stats().retainedBytes).toBeLessThanOrEqual(32 * 1024 * 1024)
    }
    expect(shared.native.stats()).toMatchObject({ entries: 64, misses: 65, hits: 0 })
    expect(yield* strategy.projection(oldest!)).toBeDefined()
    expect(shared.native.stats()).toMatchObject({ entries: 64, misses: 66, hits: 0 })
  }))
}, 30000)


test("exact physical v1 summary is labeled historical and genuine plain revert keeps legacy ordinal recall", () => {
  const f = fixture()
  return run(f, Effect.gen(function* () {
    yield* f.initialize
    const database = yield* Database.Service
    const events = yield* EventV2.Service
    yield* database.db.insert(SessionContextEpochTable).values({ session_id: sessionID, baseline: "", baseline_seq: 0, snapshot: {} }).run()
    const userID = mid(sessionID, "legacy_owner")
    const prompt = { sessionID, messageID: userID, timestamp, prompt: { text: "Legacy original text" }, delivery: "steer" as const }
    yield* events.publish(SessionEvent.PromptAdmitted, prompt)
    yield* events.publish(SessionEvent.Prompted, prompt)
    const markerID = mid(sessionID, "legacy_summary")
    yield* events.publish(SessionEvent.Compaction.Ended, { sessionID, messageID: markerID, timestamp,
      text: "Legacy historical summary", recent: "", reason: "manual" })
    const registry = yield* ToolRegistry.Service
    const materialized = yield* registry.materialize()
    const recall = (input: Record<string, unknown>) => materialized.settle({ sessionID, agent: AgentV2.defaultID,
      assistantMessageID: userID, call: { type: "tool-call", id: "legacy-recall", name: ContinuityTools.RECALL, input } }).pipe(
        Effect.map(({ result }) => {
          expect(result.type).toBe("text")
          return JSON.parse(String(result.value))
        }))
    expect(yield* recall({ message_id: markerID })).toMatchObject({ status: "found", extent: "historical_summary" })
    expect(yield* recall({ query: "Legacy historical summary" })).toMatchObject({
      status: "found", matches: [{ source: { message_id: markerID }, extent: "historical_summary" }],
    })
    yield* events.publish(SessionEvent.RevertEvent.Committed, { sessionID, messageID: markerID, timestamp })
    expect(yield* recall({ reference: "u1" })).toMatchObject({ status: "found", source: { message_id: userID } })
  }))
})


for (const control of [
  { directChild: "omitted", mutation: "archive" },
  { directChild: "matching", mutation: "reparent" },
  { directChild: "omitted", mutation: "member" },
] as const) test("cited idle direct Task child cannot survive warm or cold identity mutation: " + control.mutation, () => {
  const f = fixture({ directChild: control.directChild })
  return run(f, Effect.gen(function* () {
    yield* f.initialize
    const seeded = yield* f.seed()
    expect(seeded.bound.checkpoint.artifact.inventory).toEqual([])
    expect(seeded.bound.checkpoint.artifact.now.src.map((source) => source.alias)).toEqual(["t1"])
    expect((yield* f.turn()).exit._tag).toBe("Success")
    expect(advisory(f.requests[0]!)).toHaveLength(1)
    const state = yield* ContinuityStrategy.Service
    const before = yield* Host.fence(seeded.db, sessionID)
    if (control.mutation === "archive")
      yield* seeded.db.run(`update session set time_archived=200 where id='${childID}'`)
    else if (control.mutation === "reparent") {
      const other = SessionV2.ID.make("ses_wm_other_parent")
      yield* Harness.insertSession(other)
      yield* seeded.db.run(`update session set parent_id='${other}' where id='${childID}'`)
    } else yield* seeded.db.run(`update session set agent='other-member' where id='${childID}'`)
    // The external child's mutation has not touched the parent's source
    // pointer/revision. This is a true warm negative, not a hidden cold miss.
    expect(yield* Host.fence(seeded.db, sessionID)).toEqual(before)
    expect((yield* f.turn()).exit._tag).toBe("Success")
    expect(state.native.stats().hits).toBe(1)
    expect(advisory(f.requests[1]!)).toEqual([])
    expect(JSON.stringify(f.requests[1]!.messages)).toContain(detail)
    expect((yield* Host.fence(seeded.db, sessionID)).pointer).toEqual(seeded.bound.pointer)

    // A real owner promotion changes cache generation without changing the
    // checkpoint pointer. The same external failure must also refuse cold.
    const newOwner = { sessionID, messageID: mid(sessionID, "direct_child_next"), timestamp: DateTime.makeUnsafe(200),
      prompt: { text: "Continue direct child review" }, delivery: "steer" as const }
    yield* seeded.events.publish(SessionEvent.PromptAdmitted, newOwner)
    yield* seeded.events.publish(SessionEvent.Prompted, newOwner)
    expect((yield* f.turn()).exit._tag).toBe("Success")
    expect(state.native.stats().misses).toBe(2)
    expect(advisory(f.requests[2]!)).toEqual([])
    expect((yield* Host.fence(seeded.db, sessionID)).pointer).toEqual(seeded.bound.pointer)
  }))
})

for (const changed of ["deny", "ask"] as const) test("actual allow changed to " + changed + " during typed source read returns no page", () => {
  const f = fixture()
  return run(f, Effect.gen(function* () {
    yield* f.initialize
    const seeded = yield* f.seed()
    expect((yield* f.turn()).exit._tag).toBe("Success")
    const agents = yield* AgentV2.Service
    const permission = yield* PermissionV2.Service
    const registry = yield* ToolRegistry.Service
    const materialized = yield* registry.materialize()
    const context = { sessionID, agent: AgentV2.defaultID, assistantMessageID: seeded.suffixID,
      call: { type: "tool-call" as const, id: "revoked-recall", name: ContinuityTools.RECALL, input: { reference: "a1" } } }
    const access = { action: ContinuityTools.RECALL, resources: ["*"], save: ["*"], sessionID, agent: AgentV2.defaultID,
      source: { type: "tool" as const, messageID: seeded.suffixID, callID: context.call.id } }
    expect(yield* permission.evaluate(access)).toBe("allow")
    const scope = yield* Scope.Scope
    f.revokeOnNextCoveredRead(agents.transform((draft) => draft.update(AgentV2.defaultID, (agent) => {
      agent.permissions.push({ action: ContinuityTools.RECALL, resource: "*", effect: changed })
    })).pipe(Effect.provideService(Scope.Scope, scope), Effect.asVoid))
    const result = yield* materialized.settle(context)
    const observed = f.finishObservation()
    expect(observed.reads).toBeGreaterThan(0) // Actual source was materialized before revocation.
    expect(yield* permission.evaluate(access)).toBe(changed)
    expect(result.result.type).toBe("text")
    expect(JSON.parse(String(result.result.value))).toMatchObject({ status: "unavailable", reason: "typed_alias_not_verified" })
    expect(JSON.stringify(result)).not.toContain(detail)
    expect(yield* permission.forSession(sessionID)).toEqual([])
  }))
})

test("one-time actual ask approval authorizes typed alias without queuing a second prompt", () => {
  const f = fixture()
  return run(f, Effect.gen(function* () {
    yield* f.initialize
    const seeded = yield* f.seed()
    expect((yield* f.turn()).exit._tag).toBe("Success")
    const agents = yield* AgentV2.Service
    const permission = yield* PermissionV2.Service
    const registry = yield* ToolRegistry.Service
    yield* agents.transform((draft) => draft.update(AgentV2.defaultID, (agent) => {
      agent.permissions.push({ action: ContinuityTools.RECALL, resource: "*", effect: "ask" })
    }))
    const materialized = yield* registry.materialize()
    const call = { type: "tool-call" as const, id: "once-recall", name: ContinuityTools.RECALL,
      input: { reference: "a1" } }
    const access = { action: ContinuityTools.RECALL, resources: ["*"], save: ["*"], sessionID, agent: AgentV2.defaultID,
      source: { type: "tool" as const, messageID: seeded.suffixID, callID: call.id } }
    expect(yield* permission.evaluate(access)).toBe("ask")
    const fiber = yield* materialized.settle({ sessionID, agent: AgentV2.defaultID,
      assistantMessageID: seeded.suffixID, call }).pipe(Effect.forkChild)
    let requests = yield* permission.forSession(sessionID)
    for (let n = 0; requests.length === 0 && n < 500; n++) {
      yield* Effect.sleep("10 millis")
      requests = yield* permission.forSession(sessionID)
    }
    expect(requests).toHaveLength(1)
    yield* permission.reply({ requestID: requests[0]!.id, reply: "once" })
    const result = yield* Fiber.join(fiber).pipe(Effect.timeout("10 seconds"))
    expect(result.result.type).toBe("text")
    expect(JSON.parse(String(result.result.value))).toMatchObject({ status: "found", source: { message_id: seeded.original } })
    expect(String(result.result.value)).toContain(detail)
    expect(yield* permission.evaluate(access)).toBe("ask")
    expect(yield* permission.forSession(sessionID)).toEqual([])
  }))
})


for (const grantRace of ["downgrade", "missing"] as const) test(
  "typed recall cannot infer explicit approval from a post-assert observation: " + grantRace, () => {
    const f = fixture({ grantRace })
    return run(f, Effect.gen(function* () {
      yield* f.initialize
      const seeded = yield* f.seed()
      expect((yield* f.turn()).exit._tag).toBe("Success")
      expect(advisory(f.requests[0]!)).toHaveLength(1)
      const agents = yield* AgentV2.Service
      const permission = yield* PermissionV2.Service
      const registry = yield* ToolRegistry.Service
      const materialized = yield* registry.materialize()
      const call = { type: "tool-call" as const, id: "grant-race-recall", name: ContinuityTools.RECALL,
        input: { reference: "a1" } }
      const access = { action: ContinuityTools.RECALL, resources: ["*"], save: ["*"], sessionID, agent: AgentV2.defaultID,
        source: { type: "tool" as const, messageID: seeded.suffixID, callID: call.id } }
      expect(yield* permission.evaluate(access)).toBe("allow")
      const scope = yield* Scope.Scope
      f.observeGrantRace(agents.transform((draft) => draft.update(AgentV2.defaultID, (agent) => {
        agent.permissions.push({ action: ContinuityTools.RECALL, resource: "*", effect: "ask" })
      })).pipe(Effect.provideService(Scope.Scope, scope), Effect.asVoid))
      const result = yield* materialized.settle({ sessionID, agent: AgentV2.defaultID, assistantMessageID: seeded.suffixID, call })
      const observed = f.finishObservation()
      expect(observed.grantChanges).toBe(grantRace === "downgrade" ? 1 : 0)
      expect(yield* permission.evaluate(access)).toBe(grantRace === "downgrade" ? "ask" : "allow")
      expect(observed.reads).toBe(0)
      expect(result.result.type).toBe("text")
      expect(JSON.parse(String(result.result.value))).toMatchObject({ status: "unavailable", reason: "typed_alias_not_verified" })
      expect(JSON.stringify(result)).not.toContain(detail)
      expect(yield* permission.forSession(sessionID)).toEqual([])
    }))
  })

const guardedQuote = "Never publish the synthetic overlay report."
const guardedGist = "Publish overlay report"

function projectionOps(guarded?: boolean) {
  const finding = { op: "add", section: "findings", fields: { finding: "Diagnostic hypothesis", why: "Assistant reported an observation",
    status: "hypothesis", check: "Independently inspect the underlying diagnostic source" }, src: ["a1"] }
  const rule = { op: "add", section: "rules", fields: { kind: "must", rule: guardedGist, quote: guardedQuote }, src: ["u1"] }
  return guarded ? [finding, rule] : [finding]
}

function checkGuardedFallback(request: LLMRequest) {
  expect(JSON.stringify(request.messages)).not.toContain("<conversation-checkpoint>")
  expect(JSON.stringify(request)).not.toContain(guardedGist)
  expect(JSON.stringify(request.messages)).toContain(guardedQuote)
}

test("native guarded quote-only projection preserves canonical receipt across cold and warm live delegation overlay", () => {
  const f = fixture({ child: true, guarded: true })
  return run(f, Effect.gen(function* () {
    yield* f.initialize
    const seeded = yield* f.seed()
    const state = yield* ContinuityStrategy.Service
    const legacyLine = `m2 · kind: "must" · quote: ${JSON.stringify(guardedQuote)} · rule: ${JSON.stringify(guardedGist)} · src u1`
    const projectedLine = `m2 · quote: ${JSON.stringify(guardedQuote)} · src u1`
    expect(seeded.bound.render.split("\n")).toContain(legacyLine)
    expect(seeded.bound.checkpoint.artifact.protectedIDs).toEqual(["m2"])
    expect((yield* f.turn()).exit._tag).toBe("Success")
    expect(state.native.stats()).toMatchObject({ entries: 1, hits: 0, misses: 1 })
    const cold = advisory(f.requests[0]!)
    expect(cold).toHaveLength(1)
    const golden = directedConsumerGolden(seeded.bound.render.replace(legacyLine, projectedLine).split("\n"), seeded.bound.checkpoint.artifact)
    expect(cold[0].text).toBe(golden)
    expect(Buffer.byteLength(cold[0].text)).toBeLessThan(Buffer.byteLength(seeded.bound.render))
    expect(cold[0].text).not.toContain(guardedGist)
    expect(cold[0].text).toContain(" · running (t1)")
    if (!seeded.promptID) return yield* Effect.die("Missing actual causal prompt")
    yield* seeded.events.publish(SessionEvent.Prompted, { sessionID: childID, messageID: seeded.promptID,
      timestamp, prompt: { text: childPrivate }, delivery: "queue" })
    yield* seeded.db.run("update session_execution_attempt set phase='settled' where id='wm_projection_child'")
    const warm = yield* f.turn()
    expect(warm.exit._tag).toBe("Success"); expect(warm.reads).toBe(0); expect(warm.childReads).toBe(0)
    expect(state.native.stats()).toMatchObject({ entries: 1, hits: 1, misses: 1 })
    expect(f.requests).toHaveLength(2)
    const armed = advisory(f.requests[1]!)
    expect(armed).toHaveLength(1)
    expect(armed[0].metadata).toEqual(cold[0].metadata)
    const withoutChild = (text: string) => text.replace(/## Ongoing delegations\n[^\n]+/u, "## Ongoing delegations\n(none)")
    expect(armed[0].text).toBe(withoutChild(golden))
    expect(Buffer.byteLength(armed[0].text)).toBeLessThan(Buffer.byteLength(withoutChild(seeded.bound.render)))
    expect(armed[0].text).not.toContain(guardedGist)
    expect(JSON.stringify(f.requests)).not.toContain(detail)
    expect(JSON.stringify(f.requests)).not.toContain(childPrivate)
    const retained = yield* Host.anchor(seeded.db, sessionID)
    expect(retained.anchor).toEqual(seeded.bound)
  }))
})
