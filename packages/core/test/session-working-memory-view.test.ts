import { expect } from "bun:test"
import { eq, sql } from "drizzle-orm"
import { Context, DateTime, Effect, Layer, Schema, Scope, Stream } from "effect"
import { LLM, LLMClient, LLMEvent, Message, Model, ToolChoice, ToolDefinition, type LLMRequest } from "@orchestra/llm"
import { route } from "@orchestra/llm/protocols/openai-chat"
import { AgentV2 } from "../src/agent"
import { AgentPrompt } from "../src/agent/prompt"
import { Database } from "../src/database/database"
import { EventV2 } from "../src/event"
import { ModelV2 } from "../src/model"
import { ProviderV2 } from "../src/provider"
import { makeLocationNode } from "../src/effect/app-node"
import { PermissionSaved, PermissionV2 } from "../src/permission"
import { Project } from "../src/project"
import { SessionV2, SessionWorkingMemoryHost } from "../src/session"
import { SessionCompaction } from "../src/session/compaction"
import { ContextBudget } from "../src/session/context-budget"
import { ContextHistory } from "../src/session/context-history"
import { SessionEvent } from "../src/session/event"
import { SessionHistory } from "../src/session/history"
import { SessionMessage } from "../src/session/message"
import { SessionRecovery } from "../src/session/recovery"
import { SessionExecutionAttemptTable, SessionExecutionStateTable } from "../src/session/recovery.sql"
import { SessionRunner } from "../src/session/runner"
import { SessionRunnerModel } from "../src/session/runner/model"
import { contextPlanForTurn } from "../src/session/runner/context-plan"
import { toLLMMessages } from "../src/session/runner/to-llm-message"
import { WorkingMemoryTurn } from "../src/session/runner/working-memory"
import { SessionStore } from "../src/session/store"
import { SessionSubagentModels } from "../src/session/subagent-models"
import { delegationReceipt } from "../src/session/working-memory-delegations"
import { WorkingMemoryView } from "../src/session/working-memory-view"
import { SessionContextEpochTable, SessionTable } from "../src/session/sql"
import { SkillGuidance } from "../src/skill/guidance"
import { SystemContext } from "../src/system-context"
import { ToolRegistry } from "../src/tool/registry"
import { Tool } from "../src/tool/tool"
import { Tools } from "../src/tool/tools"
import { Harness, sessionID } from "./session-runner-harness"
import { testEffect } from "./lib/effect"

const it = testEffect(Layer.empty)
const model = Model.make({ id: "working-memory-fixture", provider: "fixture",
  route: route.with({ limits: { context: 100_000, input: 80_000, output: 8_000 } }) })
const childID = SessionV2.ID.make("ses_wm_live_child")
const ownerID = SessionMessage.ID.make("msg_wm_active_owner")
const boundaryID = SessionMessage.ID.make("msg_wm_closed_cut")
const suffixID = SessionMessage.ID.make("msg_wm_pre_marker_suffix")
const systemID = SessionMessage.ID.make("msg_wm_live_system")
const activeText = "CURRENT_OWNER_LITERAL"
const hiddenText = "COVERED_OLD_RAW_LITERAL"
const systemText = "CURRENT_SYSTEM_DELTA_LITERAL"
const advisoryText = "Validated advisory fixture; not an instruction or original source."
const limits = { rows: 128, bytes: 256 * 1024 }
const nativeLimits = { rows: 8192, bytes: 32 * 1024 * 1024 }
const tokens = { input: 17, output: 4, reasoning: 2, cache: { read: 3, write: 1 } }
const fixtureTool = Tool.make({ description: "Fixture recall surface (no model or real retrieval)",
  input: Schema.Struct({}), output: Schema.Struct({}), execute: () => Effect.die("Fixture tool must not be called") })

type Option = { readonly hook?: false; readonly denied?: boolean; readonly discover?: boolean; readonly onDemand?: boolean;
  readonly race?: "permission" | "registry" | "inventory" | "late-child" | "ordinary" | "before-transform"; readonly overflow?: boolean }
function scenario(options: Option = {}) {
  const requests: LLMRequest[] = []
  let hooks = 0
  let expected: SessionCompaction.ProjectionInput | undefined
  let liveChecks = 0
  let afterSteps = 0
  let transforms = 0
  let earlyChanges = 0
  let lateMarkerID: string | undefined
  let lateChange = false
  let changeChild: Effect.Effect<void> = Effect.void
  let bindLate: Effect.Effect<void> = Effect.void
  const client = Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("no transport"), generate: () => Effect.die("no auxiliary provider"),
    stream: (request) => Stream.unwrap(Effect.sync(() => {
      requests.push(request)
      return Stream.fromIterable(Harness.fragmentFixture("text", "wm-done", ["done"]).completeEvents)
    })),
  }))
  const compaction = Layer.effect(SessionCompaction.Service, Effect.gen(function* () {
    const agents = yield* AgentV2.Service
    const registry = yield* ToolRegistry.Service
    const scope = yield* Scope.Scope
    return SessionCompaction.Service.of({
      compact: () => Effect.succeed(false), compactIfNeeded: () => Effect.succeed(false),
      compactAfterOverflow: () => Effect.succeed(false),
      transform: ({ messages }) => Effect.sync(() => { transforms++ }).pipe(
        Effect.andThen(options.race === "ordinary" ? bindLate : Effect.void), Effect.as(messages)),
      afterStep: () => Effect.sync(() => { afterSteps++ }),
      ...(options.hook === false ? {} : { projection: (input: SessionCompaction.ProjectionInput) => Effect.sync(() => {
        hooks++; expected = input
        // Only a trusted host fixture. Domain/canonical recall/cache integration belongs to F3b3b.
        return { checkpointID: input.marker.eventID, messageID: input.marker.messageID,
          cutSeq: input.fence.pointer.cutSeq, currentInput: input.currentInput, fence: input.fence,
          recallRegistration: input.recallRegistration, block: options.overflow ? "🧪".repeat(20_001) : advisoryText,
          current: (tx: Database.Query) => Effect.gen(function* () {
            liveChecks++
            if (options.race === "permission") yield* agents.transform((draft) => draft.update(AgentV2.defaultID, (agent) => {
              agent.permissions = [...agent.permissions, { action: "context_recall", resource: "*", effect: "deny" }]
            })).pipe(Effect.provideService(Scope.Scope, scope))
            if (options.race === "registry") yield* registry.register({ context_recall: fixtureTool }).pipe(Effect.provideService(Scope.Scope, scope), Effect.orDie)
            if (options.race === "late-child") {
              const child = yield* delegationReceipt(tx, sessionID, Project.ID.global, childID, "reviewer").pipe(
                Effect.catch(() => Effect.succeed(undefined)))
              return child?.status === "queued"
            }
            return options.race !== "inventory"
          }),
        }
      }) }),
    })
  }))
  const compactionNode = makeLocationNode({ service: SessionCompaction.Service, layer: compaction, deps: [AgentV2.node, ToolRegistry.node] })
  const extras = options.discover ? Array.from({ length: 12 }, (_, i) => "aaa_fixture_" + i) : []
  // Wrap the existing real registry Layer, rather than replacing its
  // materialization with a fake. Its actual awaited result is the barrier
  // after the ordinary history read but before old compaction.transform.
  const registryNode = ToolRegistry.node
  if (!Layer.isLayer(registryNode.implementation)) throw new Error("Expected actual registry implementation")
  const observedRegistry = (registryNode.implementation as Layer.Layer<ToolRegistry.Service | Tools.Service>).pipe(
    Layer.flatMap((context) => {
      const actual = Context.get(context, ToolRegistry.Service)
      return Layer.succeedContext(Context.add(context, ToolRegistry.Service, ToolRegistry.Service.of({
        ...actual,
        materialize: (permissions, options) => actual.materialize(permissions, options).pipe(
          Effect.tap(() => Effect.gen(function* () {
            if (earlyChanges !== 0) return
            earlyChanges++
            yield* bindLate
          })),
        ),
      })))
    }),
  )
  const layer = Harness.layer({
    client, models: SessionRunnerModel.layerWith(() => Effect.gen(function* () {
      if (options.race === "late-child" && liveChecks > 0 && !lateChange) {
        lateChange = true
        yield* changeChild
      }
      return model
    })),
    echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) =>
      registry.register({ context_recall: options.onDemand ? Tool.withOnDemand(fixtureTool) : fixtureTool, ...Object.fromEntries(extras.map((name) => [name, fixtureTool])) }))),
    systemContext: Harness.systemContextLayer, realPermissions: true, nodes: [PermissionSaved.node, SessionCompaction.node],
    skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
    replacements: [[SessionCompaction.node, compactionNode],
      ...(options.race === "before-transform" ? [
        [ToolRegistry.node, { ...registryNode, implementation: observedRegistry }] as const,
        [ToolRegistry.toolsNode, { ...ToolRegistry.toolsNode, implementation: observedRegistry }] as const,
      ] : []),
    ],
  })
  const seed = Effect.gen(function* () {
    yield* Harness.setup
    const agents = yield* AgentV2.Service
    yield* agents.transform((draft) => {
      draft.update(AgentV2.defaultID, (agent) => {
        agent.native = true; agent.mode = "primary"; agent.system = AgentPrompt.maestro; agent.steps = 10
        agent.permissions = [{ action: "*", resource: "*", effect: "deny" },
          ...[...extras, "discover_tools"].map((action) => ({ action, resource: "*", effect: "allow" as const })),
          { action: "context_recall", resource: "*", effect: options.denied ? "deny" : "allow" }]
      })
      draft.default(AgentV2.defaultID)
    })
    const database = yield* Database.Service
    const { db } = database
    const events = yield* EventV2.Service
    if (options.race === "late-child") {
      yield* db.insert(SessionTable).values({ id: childID, parent_id: sessionID, agent: "reviewer",
        project_id: Project.ID.global, slug: childID, directory: "/project", title: "Child", version: "test" }).run()
      yield* db.insert(SessionExecutionAttemptTable).values({ id: "wm-child-settled", session_id: childID,
        phase: "settled", step: 1, terminal: false, started_at: 1, finished_at: 2 }).run()
      yield* db.insert(SessionExecutionStateTable).values({ session_id: childID, attempt_id: "wm-child-settled", next_step: 1 }).run()
      changeChild = db.update(SessionExecutionStateTable).set({ next_step: null })
        .where(eq(SessionExecutionStateTable.session_id, childID)).run().pipe(Effect.orDie, Effect.asVoid)
    }
    const timestamp = DateTime.makeUnsafe(1000)
    yield* db.insert(SessionContextEpochTable).values({ session_id: sessionID, baseline: "", baseline_seq: 0, snapshot: {} }).run()
    const prompt = { sessionID, messageID: ownerID, timestamp, delivery: "steer" as const, prompt: { text: activeText, files: [{ uri: "data:image/png;base64,aGVsbG8=", mime: "image/png", name: "owner.png" }] } }
    yield* events.publish(SessionEvent.PromptAdmitted, prompt)
    yield* events.publish(SessionEvent.Prompted, prompt, { metadata: { fixtureOwnerMetadata: "actual" } })
    yield* events.publish(SessionEvent.ContextUpdated, { sessionID, messageID: systemID, timestamp, text: systemText })
    const step = { sessionID, timestamp, assistantMessageID: boundaryID, agent: AgentV2.defaultID,
      model: { id: ModelV2.ID.make(model.id), providerID: ProviderV2.ID.make(model.provider) } }
    yield* events.publish(SessionEvent.Step.Started, step)
    yield* events.publish(SessionEvent.Text.Started, { ...step, textID: "old-visible" })
    yield* events.publish(SessionEvent.Text.Ended, { ...step, textID: "old-visible", text: hiddenText })
    yield* events.publish(SessionEvent.Step.Ended, { sessionID, timestamp, assistantMessageID: boundaryID,
      finish: "stop", cost: 0, tokens, usageKnown: true })
    const closure = yield* SessionWorkingMemoryHost.closureReceipt(db, sessionID, boundaryID)
    // Unsettled raw suffix before the *marker*, but strictly beyond the complete cut.
    yield* events.publish(SessionEvent.Step.Started, { ...step, assistantMessageID: suffixID })
    yield* events.publish(SessionEvent.Tool.Input.Started, { sessionID, timestamp, assistantMessageID: suffixID,
      callID: "uncovered-call", name: "context_recall" })
    yield* events.publish(SessionEvent.Tool.Input.Ended, { sessionID, timestamp, assistantMessageID: suffixID,
      callID: "uncovered-call", text: "{}" })
    yield* events.publish(SessionEvent.Tool.Called, { sessionID, timestamp, assistantMessageID: suffixID,
      callID: "uncovered-call", tool: "context_recall", input: {}, provider: { executed: false } })
    const capture = yield* SessionWorkingMemoryHost.scope(db, sessionID, AgentV2.defaultID)
    const range = { after: null, through: closure.row.seq, limits }
    const rows = yield* SessionWorkingMemoryHost.range(db, sessionID, range)
    const digest = "b".repeat(64)
    const owner = { alias: "u1", sessionID, messageID: ownerID, seq: capture.current.seq,
      kind: capture.current.kind, status: "closed", hash: digest, custodyDigest: digest } as const
    const assistant = { ...owner, alias: "a1", messageID: boundaryID, seq: closure.row.seq, kind: "assistant" } as const
    const candidate = {
      capture, sourceLimits: nativeLimits, fresh: { range, rows }, retained: { locators: [], limits, rows: [] },
      owners: [], tools: [], delegations: [], closures: [closure], providerTools: [],
      checkpoint: { scope: capture.scope, artifact: {
        version: 1, sessionID, inputID: ownerID, ownerKind: capture.current.kind, owner,
        boundary: { messageID: boundaryID, seq: closure.row.seq }, coverage: {
          algorithm: "sha256-chain-v1", count: rows.length, digest, aliasHighWater: { u: 1, a: 1, t: 0 },
        }, next: 1, items: [], now: { doing: "Fixture", next: "Continue", src: [assistant] },
        protectedIDs: [], inventory: [], retired: [], proofRefs: [], seal: digest,
      } }, render: advisoryText, reason: "manual",
    } satisfies SessionWorkingMemoryHost.CommitInput
    const bind = Effect.gen(function* () {
      const current = yield* SessionWorkingMemoryHost.scope(db, sessionID, AgentV2.defaultID)
      const result = yield* SessionWorkingMemoryHost.commit(database, events, { ...candidate, capture: current })
      if (result.anchor.kind !== "bound") return yield* Effect.die("Expected a physical marker")
      return { result, bound: result.anchor }
    })
    bindLate = bind.pipe(Effect.tap(({ bound }) => Effect.sync(() => { lateMarkerID = bound.pointer.eventID })),
      Effect.orDie, Effect.asVoid)
    return { db, events, bind, owner: { id: ownerID, seq: capture.current.seq } }
  })
  const setup = Effect.gen(function* () {
    const seeded = yield* seed
    const bound = yield* seeded.bind
    return { ...seeded, ...bound }
  })
  const observe = () => ({ requests, hooks, expected, liveChecks, afterSteps, transforms, earlyChanges, lateMarkerID, lateChange })
  return { layer, seed, setup, observe }
}

it.live("native cut projects physical covered current user, current system delta and pre-marker suffix exactly once", () => {
  const f = scenario()
  return Effect.gen(function* () {
    const { db, bound, owner } = yield* f.setup
    const marker = yield* WorkingMemoryView.classify(db, sessionID)
    expect(marker).toMatchObject({ kind: "bound", fence: { pointer: bound.pointer } })
    const view = yield* WorkingMemoryView.window(db, sessionID, 0, bound.pointer.cutSeq, owner)
    expect(view.entries.map((entry) => entry.message.id)).toEqual([ownerID, systemID, suffixID])
    expect(view.through).toBeLessThan(bound.row.seq)
    const store = yield* SessionStore.Service
    expect((yield* store.context(sessionID)).map((message) => message.id)).toEqual([ownerID, systemID, suffixID])
    expect<readonly string[]>((yield* (yield* SessionV2.Service).messages({ sessionID, order: "asc" })).map((message) => message.id))
      .toEqual([ownerID, systemID, boundaryID, suffixID, bound.pointer.messageID])
    const recovery = yield* SessionHistory.recoveryContext(db, sessionID)
    expect(recovery.map((message) => message.id)).toEqual([systemID, suffixID])
    const plan = yield* contextPlanForTurn(db, sessionID, view.entries.map((entry) => entry.message),
      view.through, 8, model, owner)
    expect(plan.spent).toBe(27)
    expect(plan.unknownTurns).toBe(1)
    expect(toLLMMessages([bound.row.decoded], model)).toEqual([])
    const runner = yield* SessionRunner.Service
    yield* runner.run({ sessionID, force: true })
    const { requests, hooks, expected, liveChecks } = f.observe()
    expect(hooks).toBe(1); expect(liveChecks).toBeGreaterThan(0); expect(requests).toHaveLength(1)
    expect(expected?.currentInput).toEqual({ messageID: ownerID, seq: owner.seq })
    const messages = requests[0]!.messages
    expect(requests[0]!.system.filter((part) => part.metadata?.contextMemory === true)).toEqual([
      { type: "text", text: advisoryText,
        metadata: { contextMemory: true, format: "rivet-working-memory/v1", checkpointID: bound.pointer.eventID } },
    ])
    expect(messages.some((message) => message.metadata?.contextMemory === true)).toBe(false)
    expect(messages.filter((message) => message.id === ownerID)).toHaveLength(1)
    expect(JSON.stringify(messages)).toContain(systemText)
    expect(JSON.stringify(messages)).not.toContain(hiddenText)
    expect(JSON.stringify(messages)).not.toContain("<conversation-checkpoint>")
    expect(JSON.stringify(messages)).toContain("Tool execution interrupted")
    const changed = yield* WorkingMemoryView.window(db, sessionID, 0, bound.pointer.cutSeq, owner)
    expect(changed.rows.find((row) => row.id === suffixID)?.data).not.toBe(view.rows.find((row) => row.id === suffixID)?.data)
  }).pipe(Effect.provide(f.layer), Effect.scoped)
})

for (const options of [{ hook: false }, { denied: true }] as const)
  it.live("unavailable typed projection uses bounded own raw history, never old summary: " + JSON.stringify(options), () => {
    const f = scenario(options)
    return Effect.gen(function* () {
      const { bound } = yield* f.setup
      const runner = yield* SessionRunner.Service
      yield* runner.run({ sessionID, force: true })
      const { requests, hooks, afterSteps } = f.observe()
      expect(hooks).toBe(0); expect(requests).toHaveLength(1); expect(afterSteps).toBe(0)
      expect(JSON.stringify(requests[0]!.messages)).toContain(hiddenText)
      expect(JSON.stringify(requests[0]!.messages)).not.toContain(bound.pointer.messageID)
      expect(JSON.stringify(requests[0]!.messages)).not.toContain("<conversation-checkpoint>")
    }).pipe(Effect.provide(f.layer), Effect.scoped)
  })

for (const options of [{ race: "permission" }, { race: "registry" }, { race: "inventory" }, { overflow: true }] as const)
  it.live("final native boundary refuses without provider dispatch: " + JSON.stringify(options), () => {
    const f = scenario(options)
    return Effect.gen(function* () {
      const { db } = yield* f.setup
      const runner = yield* SessionRunner.Service
      expect((yield* Effect.exit(runner.run({ sessionID, force: true })))._tag).toBe("Failure")
      const { requests, hooks, liveChecks } = f.observe()
      expect(hooks).toBe(1); expect(liveChecks).toBeGreaterThan(0); expect(requests).toEqual([])
      expect(yield* SessionRecovery.status(db, sessionID)).toMatchObject({
        attempt: { phase: "settled", reason: "working-memory-context-refused" },
      })
    }).pipe(Effect.provide(f.layer), Effect.scoped)
  })

it.live("typed shape-stripped event is inactive, actual revert removal permits bounded raw recovery, fork strips marker", () => {
  const f = scenario()
  return Effect.gen(function* () {
    const { db, events, bound } = yield* f.setup
    yield* db.run(sql`update session_message set data = json_remove(data,'$.workingMemory') where id = ${bound.pointer.messageID}`)
    expect((yield* WorkingMemoryView.classify(db, sessionID)).kind).toBe("inactive")
    expect((yield* SessionHistory.entriesForRunner(db, sessionID, 0)).map((entry) => entry.message.id)).toContain(boundaryID)
    expect((yield* SessionHistory.entriesForRunner(db, sessionID, 0)).some((entry) => entry.message.type === "compaction")).toBe(false)
    expect((yield* SessionHistory.load(db, sessionID)).map((message) => message.id)).toContain(boundaryID)
    expect((yield* SessionHistory.load(db, sessionID)).some((message) => message.type === "compaction")).toBe(false)
    const sessions = yield* SessionV2.Service
    const fork = yield* sessions.fork({ sessionID })
    const forked = yield* db.all<{ id: string; seq: number; type: string }>(sql`select id,seq,type from session_message where session_id = ${fork.id}`)
    expect(forked.some((row) => row.type === "compaction")).toBe(false)
    expect(forked.some((row) => row.type === "user" && row.id !== ownerID && row.seq < 0)).toBe(true)
    yield* events.publish(SessionEvent.RevertEvent.Committed, { sessionID, messageID: suffixID, timestamp: DateTime.makeUnsafe(2000) })
    expect((yield* WorkingMemoryView.classify(db, sessionID)).kind).toBe("inactive")
    expect((yield* SessionWorkingMemoryHost.anchor(db, sessionID)).anchor.kind).toBe("inactive")
    expect((yield* SessionHistory.recoveryContext(db, sessionID)).map((message) => message.id)).not.toContain(suffixID)
  }).pipe(Effect.provide(f.layer), Effect.scoped)
})

it.live("unexplained removed typed projection is not a legacy marker or legitimate revert", () => {
  const f = scenario()
  return Effect.gen(function* () {
    const { db, bound } = yield* f.setup
    yield* db.run(sql`delete from session_message where id = ${bound.pointer.messageID}`)
    expect((yield* Effect.flip(WorkingMemoryView.classify(db, sessionID))).reason).toBe("invalid-anchor")
  }).pipe(Effect.provide(f.layer), Effect.scoped)
})

it.live("a real synthesized navigator retains an eligible recall identity beyond the fixed shortlist", () => {
  const f = scenario({ discover: true })
  return Effect.gen(function* () {
    yield* f.setup
    const runner = yield* SessionRunner.Service
    yield* runner.run({ sessionID, force: true })
    const { requests, hooks, liveChecks } = f.observe()
    expect(hooks).toBe(1); expect(liveChecks).toBeGreaterThan(0); expect(requests).toHaveLength(1)
    expect(requests[0]!.tools.some((tool) => tool.name === "discover_tools")).toBe(true)
    expect(requests[0]!.system.some((part) => part.metadata?.contextMemory === true)).toBe(true)
  }).pipe(Effect.provide(f.layer), Effect.scoped)
})


it.live("a registered on-demand recall is not an actual navigator member or fixed offer", () => {
  const f = scenario({ discover: true, onDemand: true })
  return Effect.gen(function* () {
    const { db } = yield* f.setup
    const runner = yield* SessionRunner.Service
    expect((yield* Effect.exit(runner.run({ sessionID, force: true })))._tag).toBe("Failure")
    const { hooks, requests, liveChecks } = f.observe()
    expect(hooks).toBe(1); expect(liveChecks).toBe(0); expect(requests).toEqual([])
    expect(yield* SessionRecovery.status(db, sessionID)).toMatchObject({
      attempt: { phase: "settled", reason: "working-memory-context-refused" },
    })
  }).pipe(Effect.provide(f.layer), Effect.scoped)
})


it.live("child status changed by final resolver is rejected in the final SQLite snapshot, not by stale parent fence", () => {
  const f = scenario({ race: "late-child" })
  return Effect.gen(function* () {
    const { db, bound } = yield* f.setup
    const runner = yield* SessionRunner.Service
    expect((yield* Effect.exit(runner.run({ sessionID, force: true })))._tag).toBe("Failure")
    const { requests, hooks, liveChecks, lateChange } = f.observe()
    expect(hooks).toBe(1); expect(liveChecks).toBe(2); expect(lateChange).toBe(true); expect(requests).toEqual([])
    expect((yield* SessionWorkingMemoryHost.delegationReceipt(db, sessionID, Project.ID.global, childID, "reviewer")).status).toBe("idle")
    expect((yield* WorkingMemoryView.classify(db, sessionID))).toMatchObject({ kind: "bound", fence: { pointer: bound.pointer } })
    expect(yield* SessionRecovery.status(db, sessionID)).toMatchObject({ attempt: {
      phase: "settled", reason: "working-memory-context-refused",
    } })
  }).pipe(Effect.provide(f.layer), Effect.scoped)
})

it.live("actual final-wire boundary rejects altered tool schema, duplicates, unreachable choice and missing/altered current user", () => {
  const f = scenario()
  return Effect.gen(function* () {
    const { db, owner } = yield* f.setup
    const session = yield* (yield* SessionV2.Service).get(sessionID)
    const agents = yield* AgentV2.Service
    const agent = yield* agents.select(session.agent)
    const store = yield* SessionStore.Service
    const permissions = yield* PermissionV2.Service
    const registry = yield* ToolRegistry.Service
    const models = yield* SessionRunnerModel.Service
    const rules = [...(agent.info?.permissions ?? []), ...(yield* store.permissions(sessionID))]
    const authority = { session, agent, rules, permissions, registry }
    const token = yield* WorkingMemoryTurn.earlyRecall(authority, true)
    if (!token) return yield* Effect.die("Missing actual recall registration")
    const compaction = yield* SessionCompaction.Service
    const prepared = yield* WorkingMemoryTurn.prepare({ ...authority, db, model, baselineSeq: 0,
      hook: compaction.projection, recallRegistration: token, fallback: true })
    const exceptional = prepared.exceptional
    const projection = exceptional?.projection
    if (!exceptional || !projection) return yield* Effect.die("Missing trusted fixture projection")
    const materialized = yield* registry.materialize(rules)
    const reach = yield* WorkingMemoryTurn.reachable(authority, token, materialized, false, false)
    if (!reach || reach.navigator) return yield* Effect.die("Fixture requires actual fixed recall")
    const rawMessages = toLLMMessages(prepared.entries.map((entry) => entry.message), model)
    const wire = LLM.request({ model, system: WorkingMemoryTurn.advisory(projection, [
      { type: "text", text: "ORIGINAL_BASELINE_A" }, { type: "text", text: "ORIGINAL_BASELINE_B" },
    ]), messages: rawMessages, tools: materialized.definitions })
    // In this direct boundary fixture no Frontier fact was approved. A real
    // Frontier append is frozen by the runner itself, not inferred from text.
    const system = { prefix: JSON.stringify(wire.system), prefixLength: wire.system.length,
      approved: JSON.stringify(wire.system),
      history: JSON.stringify(rawMessages.filter((message) => message.role === "system")) }
    const final = { ...authority, db, baselineSeq: 0, exceptional, store, agents, models,
      nativeCurrent: () => Effect.succeed(true), materialized, reach, browse: false, active: false, rawMessages, system }
    expect((yield* WorkingMemoryTurn.beforeProvider(final, wire)).messages).toEqual(wire.messages)
    const actualTool = wire.tools.find((tool) => tool.name === "context_recall")!
    const actualOwner = wire.messages.find((message) => message.id === owner.id)!
    expect(actualOwner.metadata).toMatchObject({ fixtureOwnerMetadata: "actual" })
    expect(actualOwner.content.length).toBeGreaterThan(1)
    const privileged = wire.messages.find((message) => message.role === "system" &&
      message.content.some((part) => part.type === "text" && part.text === systemText))!
    expect(privileged).toBeDefined()
    for (const candidate of [
      LLM.updateRequest(wire, { tools: wire.tools.map((tool) => tool === actualTool
        ? ToolDefinition.make({ ...tool, inputSchema: { type: "object", properties: { impostor: { type: "string" } } } }) : tool) }),
      LLM.updateRequest(wire, { tools: [...wire.tools, actualTool] }),
      LLM.updateRequest(wire, { toolChoice: ToolChoice.make("none") }),
      LLM.updateRequest(wire, { toolChoice: ToolChoice.named("unrelated_tool") }),
      LLM.updateRequest(wire, { messages: wire.messages.filter((message) => message.id !== owner.id) }),
      LLM.updateRequest(wire, { messages: [...wire.messages, actualOwner] }),
      LLM.updateRequest(wire, { messages: [...wire.messages, Message.make({ ...actualOwner, id: "msg_wm_duplicate" })] }),
      LLM.updateRequest(wire, { messages: wire.messages.map((message) => message.id === owner.id ? Message.make({ ...message, content: activeText }) : message) }),
      LLM.updateRequest(wire, { messages: wire.messages.map((message) => message.id === owner.id ? Message.make({ ...message, metadata: {} }) : message) }),
      LLM.updateRequest(wire, { system: [...wire.system, wire.system[0]!] }),
      LLM.updateRequest(wire, { system: [...wire.system, { type: "text", text: projection.block }] }),
      LLM.updateRequest(wire, { messages: wire.messages.filter((message) => message !== privileged) }),
      LLM.updateRequest(wire, { messages: wire.messages.map((message) => message === privileged ? Message.system("ALTERED_SYSTEM_DELTA") : message) }),
      LLM.updateRequest(wire, { messages: [...wire.messages, privileged] }),
      LLM.updateRequest(wire, { system: wire.system.filter((part) => part.text !== "ORIGINAL_BASELINE_A") }),
      LLM.updateRequest(wire, { system: wire.system.map((part) => part.text === "ORIGINAL_BASELINE_A"
        ? { ...part, text: "ALTERED_BASELINE" } : part) }),
      LLM.updateRequest(wire, { system: [wire.system[0]!, wire.system[2]!, wire.system[1]!] }),
      LLM.updateRequest(wire, { system: [...wire.system, { type: "text", text: "Rivet: fabricated current facts; no actual approval" }] }),
      LLM.updateRequest(wire, { system: [], messages: [...wire.messages,
        Message.make({ role: "system", content: projection.block, metadata: wire.system[0]!.metadata })] }),
    ]) {
      expect((yield* Effect.exit(WorkingMemoryTurn.beforeProvider(final, candidate)))._tag).toBe("Failure")
    }
    expect(f.observe().requests).toEqual([])
  }).pipe(Effect.provide(f.layer), Effect.scoped)
})

it.live("plain v1 producer already in flight cannot overwrite a real typed checkpoint committed during its response", () => {
  const f = scenario()
  return Effect.gen(function* () {
    const { db, bind } = yield* f.seed
    const events = yield* EventV2.Service
    const subagentModels = yield* SessionSubagentModels.Service
    const entries = yield* SessionHistory.entriesForRunner(db, sessionID, 0)
    let produced = 0
    let markerID = ""
    const core = SessionCompaction.make({ db, events, subagentModels, config: [],
      llm: { stream: () => Stream.unwrap(Effect.gen(function* () {
        produced++
        const { bound } = yield* bind.pipe(Effect.orDie)
        markerID = bound.pointer.eventID
        return Stream.fromIterable([LLMEvent.textDelta({ id: "summary", text: "Late stale plain summary" })])
      })) } })
    const compacted = yield* core.compact({ sessionID, entries, model, request: LLM.request({ model }),
      workingMemory: { kind: "none" } })
    expect(compacted).toBe(false); expect(produced).toBe(1); expect(markerID).not.toBe("")
    expect((yield* WorkingMemoryView.classify(db, sessionID))).toMatchObject({ kind: "bound", fence: { pointer: { eventID: markerID } } })
    expect(yield* db.all(sql`select type from event where aggregate_id = ${sessionID} and type glob 'session.next.compaction.ended.*'`))
      .toEqual([{ type: "session.next.compaction.ended.2" }])
  }).pipe(Effect.provide(f.layer), Effect.scoped)
})

it.live("ordinary history changed to typed custody during transform refuses before sidework/native provider", () => {
  const f = scenario({ race: "ordinary" })
  return Effect.gen(function* () {
    const { db } = yield* f.seed
    const runner = yield* SessionRunner.Service
    expect((yield* Effect.exit(runner.run({ sessionID, force: true })))._tag).toBe("Failure")
    expect(f.observe().requests).toEqual([])
    expect(f.observe().transforms).toBe(1)
    expect((yield* WorkingMemoryView.classify(db, sessionID)).kind).toBe("bound")
    expect(yield* SessionRecovery.status(db, sessionID)).toMatchObject({ attempt: { phase: "settled",
      reason: "working-memory-context-refused" } })
  }).pipe(Effect.provide(f.layer), Effect.scoped)
})

it.live("raw fallback preserves actual fold-eligible repeated successful observations without legacy afterStep", () => {
  const f = scenario({ hook: false, discover: true })
  return Effect.gen(function* () {
    const { db, events } = yield* f.setup
    const timestamp = DateTime.makeUnsafe(1000)
    const content = "RAW_OBSERVATION_" + "exact sample ".repeat(60)
    for (const label of ["first", "second"]) {
      const assistantMessageID = SessionMessage.ID.make("msg_wm_fold_" + label)
      const callID = "wm-read-" + label
      yield* events.publish(SessionEvent.Step.Started, { sessionID, timestamp, assistantMessageID, agent: AgentV2.defaultID,
        model: { id: ModelV2.ID.make(model.id), providerID: ProviderV2.ID.make(model.provider) } })
      const base = { sessionID, timestamp, assistantMessageID, callID }
      yield* events.publish(SessionEvent.Tool.Input.Started, { ...base, name: "read" })
      yield* events.publish(SessionEvent.Tool.Input.Ended, { ...base, text: '{"file":"same"}' })
      yield* events.publish(SessionEvent.Tool.Called, { ...base, tool: "read", input: { file: "same" }, provider: { executed: false } })
      yield* events.publish(SessionEvent.Tool.Success, { ...base, structured: { path: "/same", revision: "same" },
        content: [{ type: "text", text: content }], provider: { executed: false } })
      yield* events.publish(SessionEvent.Step.Ended, { sessionID, timestamp, assistantMessageID, finish: "tool-calls", cost: 0, tokens })
    }
    const raw = (yield* WorkingMemoryView.window(db, sessionID, 0, null)).entries.map((entry) => entry.message)
    expect(ContextHistory.create().project(raw, ContextBudget.plan(raw, 8), AgentV2.defaultID).folded).toBe(1)
    const runner = yield* SessionRunner.Service
    yield* runner.run({ sessionID, force: true })
    const { requests, afterSteps } = f.observe()
    expect(requests).toHaveLength(1); expect(afterSteps).toBe(0)
    const results = requests[0]!.messages.flatMap((message) => message.content)
      .filter((part) => part.type === "tool-result" && ["wm-read-first", "wm-read-second"].includes(part.id))
    expect(results.map((part) => part.type === "tool-result" ? part.id : "")).toEqual(["wm-read-first", "wm-read-second"])
    expect(results.every((part) => JSON.stringify(part).includes(content))).toBe(true)
    expect(JSON.stringify(requests[0]!.messages)).not.toContain("Identical successful observation")
  }).pipe(Effect.provide(f.layer), Effect.scoped)
})


it.live("actual awaited tool materialization commits typed custody before legacy transform; transform and provider stay untouched", () => {
  const f = scenario({ race: "before-transform" })
  return Effect.gen(function* () {
    const { db } = yield* f.seed
    const runner = yield* SessionRunner.Service
    expect((yield* Effect.exit(runner.run({ sessionID, force: true })))._tag).toBe("Failure")
    const observed = f.observe()
    expect(observed.earlyChanges).toBe(1)
    expect(observed.transforms).toBe(0)
    expect(observed.requests).toEqual([])
    expect(observed.lateMarkerID).toBeDefined()
    expect(yield* WorkingMemoryView.classify(db, sessionID)).toMatchObject({
      kind: "bound", fence: { pointer: { eventID: observed.lateMarkerID } },
    })
    expect(yield* db.all(sql`select type from event where aggregate_id = ${sessionID} and type glob 'session.next.compaction.ended.*'`))
      .toEqual([{ type: "session.next.compaction.ended.2" }])
    expect(yield* SessionRecovery.status(db, sessionID)).toMatchObject({ attempt: {
      phase: "settled", reason: "working-memory-context-refused",
    } })
  }).pipe(Effect.provide(f.layer), Effect.scoped)
})
